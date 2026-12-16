import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import express, { type Express, type Request, type Response } from 'express';
import {
  computeAlbumRankings,
  createDefaultRankingsPreferences,
  deduplicateTrackKeys,
  extractEditionLabel,
  normalizeIsrc,
  resolveCanonicalAlbumKey,
  resolveCanonicalTrackIdentity,
  sanitizeRankingsPreferences,
  scoreToTenths,
  tenthsToScore,
  type RankingAlbumCatalogEntry,
  type RankingReviewRecord,
  type RankingsPreferencesState,
  type TrackRatingArtistRef,
  type TrackRatingHistoryEntry,
  type TrackRatingRecord,
} from '../src/utils/rankingsLogic.ts';
import { getReqAuthUser, requireAuth } from './auth.ts';
import {
  db,
  ensureDatabaseReady,
  formatSafeDbError,
  rankingAlbumCatalog,
  rankingPreferences,
  rankingReviews,
  trackRatingHistory,
  trackRatings,
  type DbRankingAlbumCatalogRow,
  type DbRankingPreferencesRow,
  type DbRankingReviewRow,
  type DbTrackRatingHistoryRow,
  type DbTrackRatingRow,
} from './db.ts';
import { notifyUserRankingsChanged } from './playbackSync.ts';
import { parseJsonSafe } from './userData.ts';

function logRankingsDev(op: string, details: Record<string, string | number | boolean | null>): void {
  if (process.env.NODE_ENV === 'production') return;
  console.info(`[Rankings Dev] ${op}`, details);
}

function sanitizeArtworkUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^(?:https?:\/\/|\/api\/|data:image\/)/i.test(s)) {
    return s.slice(0, 1200);
  }
  return '';
}

function sanitizeArtistsList(
  rawArtists: unknown,
  fallbackArtistId: string,
  fallbackArtistName: string
): TrackRatingArtistRef[] {
  const out: TrackRatingArtistRef[] = [];
  if (Array.isArray(rawArtists)) {
    for (const item of rawArtists.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const name = String(obj.name ?? '').trim().slice(0, 180);
      if (!name) continue;
      const id = String(obj.id ?? '').trim().slice(0, 120);
      const spotifyId = String(obj.spotifyId ?? '').trim().slice(0, 80);
      out.push({
        id,
        ...(spotifyId ? { spotifyId } : {}),
        name,
      });
    }
  }
  if (out.length === 0 && fallbackArtistName) {
    out.push({
      id: fallbackArtistId,
      name: fallbackArtistName,
    });
  }
  return out;
}

function sanitizeTrackSnapshot(
  raw: unknown,
  fallback: {
    id: string;
    sourceType: 'spotify' | 'local';
    spotifyTrackId: string | null;
    isrc: string | null;
    trackTitle: string;
    artistId: string;
    artistName: string;
    artists: TrackRatingArtistRef[];
    albumId: string;
    albumTitle: string;
    albumArtwork: string;
    albumReleaseDate: string;
    discNumber: number;
    trackNumber: number;
    durationSec: number;
  }
): Record<string, unknown> {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    id: String(obj.id || fallback.id).slice(0, 200),
    sourceType: fallback.sourceType,
    ...(fallback.spotifyTrackId
      ? {
          spotifyId: fallback.spotifyTrackId,
          spotifyUri: `spotify:track:${fallback.spotifyTrackId}`,
        }
      : {}),
    ...(fallback.isrc ? { isrc: fallback.isrc } : {}),
    title: fallback.trackTitle,
    artistId: fallback.artistId,
    artistName: fallback.artistName,
    artists: fallback.artists,
    albumId: fallback.albumId,
    albumTitle: fallback.albumTitle,
    ...(typeof obj.albumTotalTracks === 'number' && obj.albumTotalTracks > 0
      ? { albumTotalTracks: Math.min(500, Math.round(obj.albumTotalTracks)) }
      : {}),
    ...(fallback.albumReleaseDate
      ? { releaseDate: fallback.albumReleaseDate }
      : {}),
    discNumber: fallback.discNumber,
    trackNumber: fallback.trackNumber,
    duration: fallback.durationSec,
    artwork: fallback.albumArtwork,
    isPlayable: obj.isPlayable !== false,
    ...(fallback.sourceType === 'local' &&
    typeof obj.audioUrl === 'string' &&
    /^\/api\/local-tracks\/[A-Za-z0-9._-]+\/stream$/.test(obj.audioUrl.trim())
      ? { audioUrl: obj.audioUrl.trim() }
      : {}),
    ...(fallback.sourceType === 'local' && typeof obj.localTrackId === 'string'
      ? { localTrackId: obj.localTrackId.trim().slice(0, 120) }
      : {}),
    ...(fallback.sourceType === 'local' && typeof obj.sha256 === 'string'
      ? { sha256: obj.sha256.trim().slice(0, 80) }
      : {}),
    ...(typeof obj.previewUrl === 'string' && /^https?:\/\//i.test(obj.previewUrl)
      ? { previewUrl: obj.previewUrl.slice(0, 800) }
      : {}),
    ...(typeof obj.externalUrl === 'string' && /^https?:\/\//i.test(obj.externalUrl)
      ? { externalUrl: obj.externalUrl.slice(0, 800) }
      : {}),
  };
}

function mapTrackRatingRow(row: DbTrackRatingRow): TrackRatingRecord {
  const tenths = Math.max(0, Math.min(100, Math.round(Number(row.ratingTenths || 0))));
  const artists = parseJsonSafe<TrackRatingArtistRef[]>(row.artistsJson, []);
  const trackSnapshot = parseJsonSafe<Record<string, unknown> | null>(
    row.trackSnapshotJson,
    null
  );
  return {
    id: row.id,
    canonicalTrackKey: row.canonicalTrackKey,
    providerSource: row.providerSource === 'local' ? 'local' : 'spotify',
    spotifyTrackId: row.spotifyTrackId ?? null,
    isrc: row.isrc ?? null,
    trackTitle: row.trackTitle,
    artistId: row.artistId,
    artistName: row.artistName,
    artists,
    canonicalAlbumKey: row.canonicalAlbumKey ?? null,
    spotifyAlbumId: row.spotifyAlbumId ?? null,
    albumTitle: row.albumTitle,
    albumArtwork: row.albumArtwork,
    albumReleaseDate: row.albumReleaseDate,
    albumTotalTracks:
      typeof row.albumTotalTracks === 'number' && row.albumTotalTracks > 0
        ? row.albumTotalTracks
        : null,
    discNumber: Number(row.discNumber || 1),
    trackNumber: Number(row.trackNumber || 1),
    durationSec: Number(row.durationSec || 0),
    ratingTenths: tenths,
    score: tenthsToScore(tenths),
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
    trackSnapshot,
  };
}

function mapCatalogRow(row: DbRankingAlbumCatalogRow): RankingAlbumCatalogEntry {
  const trackKeys = deduplicateTrackKeys(
    parseJsonSafe<string[]>(row.trackKeysJson, [])
  );
  return {
    canonicalAlbumKey: row.canonicalAlbumKey,
    spotifyAlbumId: row.spotifyAlbumId ?? null,
    title: row.title,
    editionLabel: row.editionLabel,
    artistId: row.artistId,
    artistName: row.artistName,
    artwork: row.artwork,
    releaseDate: row.releaseDate,
    totalTracks: Math.max(0, Math.round(Number(row.totalTracks || 0))),
    trackKeys,
    updatedAt: Number(row.updatedAt || 0),
  };
}

function mapPreferencesRow(
  row: DbRankingPreferencesRow | undefined
): RankingsPreferencesState {
  if (!row) return createDefaultRankingsPreferences();
  const albums = parseJsonSafe<Record<string, unknown>>(row.albumsPrefsJson, {});
  const songs = parseJsonSafe<Record<string, unknown>>(row.songsPrefsJson, {});
  const extended = parseJsonSafe<Record<string, unknown>>(
    row.extendedPrefsJson,
    {}
  );
  return sanitizeRankingsPreferences({
    activeTab: row.activeTab,
    albumsLayout: row.albumsLayout,
    albums,
    songs,
    extended,
    updatedAt: Number(row.updatedAt || 0),
  });
}

function mapHistoryRow(row: DbTrackRatingHistoryRow): TrackRatingHistoryEntry {
  return {
    id: row.id,
    canonicalTrackKey: row.canonicalTrackKey,
    canonicalAlbumKey: row.canonicalAlbumKey ?? null,
    trackTitle: row.trackTitle,
    artistName: row.artistName,
    albumTitle: row.albumTitle,
    albumArtwork: row.albumArtwork,
    previousTenths:
      typeof row.previousTenths === 'number' ? row.previousTenths : null,
    newTenths: typeof row.newTenths === 'number' ? row.newTenths : null,
    actionType:
      row.actionType === 'create' || row.actionType === 'delete'
        ? row.actionType
        : 'update',
    changedAt: Number(row.changedAt || 0),
  };
}

function mapReviewRow(row: DbRankingReviewRow): RankingReviewRecord {
  return {
    entityType: row.entityType === 'album' ? 'album' : 'song',
    canonicalEntityKey: row.canonicalEntityKey,
    title: row.title,
    artistName: row.artistName,
    artwork: row.artwork,
    shortReview: row.shortReview,
    longNotes: row.longNotes,
    favoriteMoments: row.favoriteMoments,
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  };
}

export async function loadUserRankingsBundle(userId: string) {
  await ensureDatabaseReady();
  const [ratingRows, catalogRows, prefRows, historyRows, reviewRows] =
    await Promise.all([
      db
        .select()
        .from(trackRatings)
        .where(eq(trackRatings.userId, userId))
        .orderBy(desc(trackRatings.updatedAt)),
      db
        .select()
        .from(rankingAlbumCatalog)
        .where(eq(rankingAlbumCatalog.userId, userId))
        .orderBy(desc(rankingAlbumCatalog.updatedAt)),
      db
        .select()
        .from(rankingPreferences)
        .where(eq(rankingPreferences.userId, userId))
        .limit(1),
      db
        .select()
        .from(trackRatingHistory)
        .where(eq(trackRatingHistory.userId, userId))
        .orderBy(desc(trackRatingHistory.changedAt))
        .limit(500),
      db
        .select()
        .from(rankingReviews)
        .where(eq(rankingReviews.userId, userId))
        .orderBy(desc(rankingReviews.updatedAt)),
    ]);

  const songRatings = ratingRows.map(mapTrackRatingRow);
  const albumCatalog = catalogRows.map(mapCatalogRow);
  const preferences = mapPreferencesRow(prefRows[0]);
  const ratingHistory = historyRows.map(mapHistoryRow);
  const reviews = reviewRows.map(mapReviewRow);
  const computed = computeAlbumRankings(songRatings, albumCatalog);

  return {
    songRatings,
    albumCatalog,
    preferences,
    ratingHistory,
    reviews,
    eligibleAlbums: computed.eligibleAlbums,
    allAlbums: computed.allAlbums,
    serverSyncedAt: Date.now(),
  };
}

export function registerRankingsRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
) {
  const rankingsJson = express.json({ limit: '512kb' });
  const handleRankingsBodyError = (
    err: unknown,
    _req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj.type === 'entity.too.large' || errObj.status === 413) {
      res.status(413).json({
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Rankings payload exceeds the maximum allowed request size.',
      });
      return;
    }
    if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'Malformed JSON in rankings request.',
      });
      return;
    }
    next(err);
  };

  // Fetch authenticated user's complete isolated rankings bundle
  app.get('/api/rankings', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const bundle = await loadUserRankingsBundle(authUser.id);
      logRankingsDev('GET /api/rankings', {
        userId: authUser.id,
        songRatingsCount: bundle.songRatings.length,
        albumCatalogCount: bundle.albumCatalog.length,
        eligibleAlbumsCount: bundle.eligibleAlbums.length,
      });
      res.json(bundle);
    } catch (err) {
      console.error('[Rankings] Failed to load rankings:', formatSafeDbError(err));
      res.status(500).json({
        error: 'RANKINGS_LOAD_FAILED',
        message: 'Unable to load personal rankings right now.',
      });
    }
  });

  // Save or update an individual song rating (0.0 to 10.0, step 0.1)
  app.put(
    '/api/rankings/songs',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const body = (req.body || {}) as {
        score?: unknown;
        ratingTenths?: unknown;
        expectedUpdatedAt?: unknown;
        forceOverwrite?: unknown;
        track?: Record<string, unknown>;
        albumMetadata?: {
          albumId?: unknown;
          spotifyAlbumId?: unknown;
          title?: unknown;
          artistId?: unknown;
          artistName?: unknown;
          artwork?: unknown;
          releaseDate?: unknown;
          totalTracks?: unknown;
          trackKeys?: unknown;
        };
      };

    let validatedTenths: number | null = null;
    if (
      typeof body.ratingTenths === 'number' &&
      Number.isInteger(body.ratingTenths) &&
      body.ratingTenths >= 0 &&
      body.ratingTenths <= 100
    ) {
      validatedTenths = body.ratingTenths;
    } else if (body.score !== undefined) {
      validatedTenths = scoreToTenths(Number(body.score));
    }

    if (validatedTenths === null) {
      res.status(400).json({
        error: 'INVALID_RATING_SCORE',
        message: 'Song rating must be between 0.0 and 10.0 in 0.1 increments.',
      });
      return;
    }

    const rawTrack =
      body.track && typeof body.track === 'object' ? body.track : null;
    if (!rawTrack) {
      res.status(400).json({
        error: 'INVALID_TRACK_PAYLOAD',
        message: 'Valid track metadata is required to save a song rating.',
      });
      return;
    }

    if (rawTrack.sourceType === 'podcast') {
      res.status(400).json({
        error: 'PODCAST_NOT_RATEABLE',
        message: 'Only music tracks can be rated in Rankings.',
      });
      return;
    }

    const trackTitle = String(rawTrack.title ?? '').trim().slice(0, 260);
    const artistName = String(rawTrack.artistName ?? '').trim().slice(0, 220);
    if (!trackTitle || !artistName) {
      res.status(400).json({
        error: 'INVALID_TRACK_METADATA',
        message: 'Track title and artist name are required.',
      });
      return;
    }

    const artistId = String(rawTrack.artistId ?? '').trim().slice(0, 120);
    const artists = sanitizeArtistsList(rawTrack.artists, artistId, artistName);
    const albumTitle = String(
      body.albumMetadata?.title ?? rawTrack.albumTitle ?? ''
    )
      .trim()
      .slice(0, 260);
    const albumId = String(
      body.albumMetadata?.albumId ?? rawTrack.albumId ?? ''
    )
      .trim()
      .slice(0, 160);
    const spotifyAlbumIdInput = String(
      body.albumMetadata?.spotifyAlbumId ?? ''
    )
      .trim()
      .slice(0, 80);

    const identity = resolveCanonicalTrackIdentity({
      id: typeof rawTrack.id === 'string' ? rawTrack.id : null,
      sourceType: typeof rawTrack.sourceType === 'string' ? rawTrack.sourceType : null,
      spotifyId: typeof rawTrack.spotifyId === 'string' ? rawTrack.spotifyId : null,
      isrc: typeof rawTrack.isrc === 'string' ? rawTrack.isrc : null,
      localSha256: typeof rawTrack.sha256 === 'string' ? rawTrack.sha256 : null,
      localTrackId:
        typeof rawTrack.localTrackId === 'string' ? rawTrack.localTrackId : null,
      title: trackTitle,
      artistName,
      albumId,
      albumTitle,
      duration: typeof rawTrack.duration === 'number' ? rawTrack.duration : null,
      discNumber:
        typeof rawTrack.discNumber === 'number' ? rawTrack.discNumber : null,
      trackNumber:
        typeof rawTrack.trackNumber === 'number' ? rawTrack.trackNumber : null,
    });

    const albumIdentity = resolveCanonicalAlbumKey({
      albumId,
      spotifyAlbumId: spotifyAlbumIdInput,
      albumTitle,
      artistName: String(body.albumMetadata?.artistName ?? artistName),
      sourceType: identity.providerSource,
    });

    const albumArtwork = sanitizeArtworkUrl(
      body.albumMetadata?.artwork ?? rawTrack.artwork ?? rawTrack.officialArtwork
    );
    const albumReleaseDate = String(
      body.albumMetadata?.releaseDate ?? rawTrack.releaseDate ?? ''
    )
      .trim()
      .slice(0, 32);

    const rawTotalTracks =
      typeof body.albumMetadata?.totalTracks === 'number'
        ? body.albumMetadata.totalTracks
        : typeof rawTrack.albumTotalTracks === 'number'
          ? rawTrack.albumTotalTracks
          : typeof rawTrack.totalTracks === 'number'
            ? rawTrack.totalTracks
            : null;
    const albumTotalTracks =
      typeof rawTotalTracks === 'number' &&
      Number.isFinite(rawTotalTracks) &&
      rawTotalTracks > 0
        ? Math.min(500, Math.round(rawTotalTracks))
        : null;

    const discNumber =
      typeof rawTrack.discNumber === 'number' &&
      Number.isFinite(rawTrack.discNumber) &&
      rawTrack.discNumber > 0
        ? Math.min(99, Math.round(rawTrack.discNumber))
        : 1;
    const trackNumber =
      typeof rawTrack.trackNumber === 'number' &&
      Number.isFinite(rawTrack.trackNumber) &&
      rawTrack.trackNumber > 0
        ? Math.min(999, Math.round(rawTrack.trackNumber))
        : 1;
    const durationSec =
      typeof rawTrack.duration === 'number' &&
      Number.isFinite(rawTrack.duration) &&
      rawTrack.duration >= 0
        ? Math.min(86_400, Math.round(rawTrack.duration))
        : 0;

    const snapshot = sanitizeTrackSnapshot(rawTrack, {
      id: typeof rawTrack.id === 'string' && rawTrack.id ? rawTrack.id : identity.canonicalTrackKey,
      sourceType: identity.providerSource,
      spotifyTrackId: identity.spotifyTrackId,
      isrc: identity.isrc,
      trackTitle,
      artistId,
      artistName,
      artists,
      albumId: albumIdentity.canonicalAlbumKey || albumId,
      albumTitle,
      albumArtwork,
      albumReleaseDate,
      discNumber,
      trackNumber,
      durationSec,
    });

      const expectedUpdatedAt =
        typeof body.expectedUpdatedAt === 'number' &&
        Number.isFinite(body.expectedUpdatedAt) &&
        body.expectedUpdatedAt > 0
          ? Math.trunc(body.expectedUpdatedAt)
          : null;
      const forceOverwrite = body.forceOverwrite === true;

      try {
        await ensureDatabaseReady();

        const txResult = await db.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(trackRatings)
            .where(
              and(
                eq(trackRatings.userId, authUser.id),
                eq(trackRatings.canonicalTrackKey, identity.canonicalTrackKey)
              )
            )
            .limit(1);
          const existingRow = existingRows[0];

          if (
            !forceOverwrite &&
            expectedUpdatedAt !== null &&
            existingRow &&
            Number(existingRow.updatedAt || 0) > expectedUpdatedAt
          ) {
            return {
              conflict: true as const,
              latestRating: mapTrackRatingRow(existingRow),
              currentUpdatedAt: Number(existingRow.updatedAt || 0),
            };
          }

          const now = Math.max(
            Date.now(),
            existingRow ? Number(existingRow.updatedAt || 0) + 1 : 0
          );
          const newId = `rat_${crypto.randomUUID()}`;
          const prevTenths =
            existingRow && typeof existingRow.ratingTenths === 'number'
              ? existingRow.ratingTenths
              : null;

          const [savedRow] = await tx
            .insert(trackRatings)
            .values({
              id: newId,
              userId: authUser.id,
              canonicalTrackKey: identity.canonicalTrackKey,
              providerSource: identity.providerSource,
              spotifyTrackId: identity.spotifyTrackId,
              isrc: identity.isrc,
              trackTitle,
              artistId,
              artistName,
              artistsJson: JSON.stringify(artists),
              canonicalAlbumKey: albumIdentity.canonicalAlbumKey,
              spotifyAlbumId: albumIdentity.spotifyAlbumId,
              albumTitle,
              albumArtwork,
              albumReleaseDate,
              albumTotalTracks,
              discNumber,
              trackNumber,
              durationSec,
              ratingTenths: validatedTenths,
              trackSnapshotJson: JSON.stringify(snapshot),
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [trackRatings.userId, trackRatings.canonicalTrackKey],
              set: {
                providerSource: identity.providerSource,
                spotifyTrackId: identity.spotifyTrackId,
                ...(identity.isrc ? { isrc: identity.isrc } : {}),
                trackTitle,
                artistId,
                artistName,
                artistsJson: JSON.stringify(artists),
                canonicalAlbumKey: albumIdentity.canonicalAlbumKey,
                spotifyAlbumId: albumIdentity.spotifyAlbumId,
                albumTitle,
                albumArtwork,
                albumReleaseDate,
                ...(albumTotalTracks !== null ? { albumTotalTracks } : {}),
                discNumber,
                trackNumber,
                durationSec,
                ratingTenths: validatedTenths,
                trackSnapshotJson: JSON.stringify(snapshot),
                updatedAt: now,
              },
            })
            .returning();

          let historyEntry: TrackRatingHistoryEntry | null = null;
          if (prevTenths === null || prevTenths !== validatedTenths) {
            const histId = `rhist_${crypto.randomUUID()}`;
            const actionType: 'create' | 'update' =
              prevTenths === null ? 'create' : 'update';
            const [histRow] = await tx
              .insert(trackRatingHistory)
              .values({
                id: histId,
                userId: authUser.id,
                canonicalTrackKey: identity.canonicalTrackKey,
                canonicalAlbumKey: albumIdentity.canonicalAlbumKey,
                trackTitle,
                artistName,
                albumTitle,
                albumArtwork,
                previousTenths: prevTenths,
                newTenths: validatedTenths,
                actionType,
                changedAt: now,
              })
              .returning();
            if (histRow) historyEntry = mapHistoryRow(histRow);
          }

          let savedCatalogEntry: RankingAlbumCatalogEntry | null = null;
          if (
            albumIdentity.canonicalAlbumKey &&
            albumTitle &&
            (albumTotalTracks !== null ||
              (Array.isArray(body.albumMetadata?.trackKeys) &&
                body.albumMetadata!.trackKeys.length > 0))
          ) {
            const incomingKeys = Array.isArray(body.albumMetadata?.trackKeys)
              ? deduplicateTrackKeys(
                  body.albumMetadata!.trackKeys
                    .map((k) => String(k ?? '').trim())
                    .filter(Boolean)
                ).slice(0, 500)
              : [];
            const existingCatRows = await tx
              .select()
              .from(rankingAlbumCatalog)
              .where(
                and(
                  eq(rankingAlbumCatalog.userId, authUser.id),
                  eq(
                    rankingAlbumCatalog.canonicalAlbumKey,
                    albumIdentity.canonicalAlbumKey
                  )
                )
              )
              .limit(1);
            const existingCat = existingCatRows[0];
            const existingKeys = existingCat
              ? parseJsonSafe<string[]>(existingCat.trackKeysJson, [])
              : [];
            const mergedKeys = deduplicateTrackKeys([
              ...existingKeys,
              ...incomingKeys,
            ]);
            const reportedTotal = Math.max(
              albumTotalTracks ?? 0,
              existingCat?.totalTracks ?? 0
            );
            const effectiveTotal =
              reportedTotal > 0
                ? Math.max(reportedTotal, mergedKeys.length)
                : mergedKeys.length >= 2
                  ? mergedKeys.length
                  : 0;
            const [catRow] = await tx
              .insert(rankingAlbumCatalog)
              .values({
                userId: authUser.id,
                canonicalAlbumKey: albumIdentity.canonicalAlbumKey,
                spotifyAlbumId: albumIdentity.spotifyAlbumId,
                title: albumTitle,
                editionLabel: extractEditionLabel(albumTitle),
                artistId: String(body.albumMetadata?.artistId ?? artistId)
                  .trim()
                  .slice(0, 120),
                artistName: String(body.albumMetadata?.artistName ?? artistName)
                  .trim()
                  .slice(0, 220),
                artwork: albumArtwork,
                releaseDate: albumReleaseDate,
                totalTracks: effectiveTotal,
                trackKeysJson: JSON.stringify(mergedKeys),
                updatedAt: now,
              })
              .onConflictDoUpdate({
                target: [
                  rankingAlbumCatalog.userId,
                  rankingAlbumCatalog.canonicalAlbumKey,
                ],
                set: {
                  spotifyAlbumId:
                    albumIdentity.spotifyAlbumId ??
                    existingCat?.spotifyAlbumId ??
                    null,
                  title: albumTitle || existingCat?.title || 'Album',
                  editionLabel: extractEditionLabel(
                    albumTitle || existingCat?.title || ''
                  ),
                  artistId:
                    String(body.albumMetadata?.artistId ?? artistId).trim() ||
                    existingCat?.artistId ||
                    '',
                  artistName:
                    String(body.albumMetadata?.artistName ?? artistName).trim() ||
                    existingCat?.artistName ||
                    'Artist',
                  artwork: albumArtwork || existingCat?.artwork || '',
                  releaseDate:
                    albumReleaseDate || existingCat?.releaseDate || '',
                  totalTracks: effectiveTotal,
                  trackKeysJson: JSON.stringify(mergedKeys),
                  updatedAt: now,
                },
              })
              .returning();
            if (catRow) savedCatalogEntry = mapCatalogRow(catRow);
          }

          return {
            conflict: false as const,
            now,
            rating: mapTrackRatingRow(savedRow),
            albumCatalogEntry: savedCatalogEntry,
            historyEntry,
          };
        });

        if (txResult.conflict) {
          logRankingsDev('PUT /api/rankings/songs conflict', {
            userId: authUser.id,
            canonicalTrackKey: identity.canonicalTrackKey,
            expectedUpdatedAt,
            currentUpdatedAt: txResult.currentUpdatedAt,
          });
          res.status(409).json({
            error: 'RANKING_CONFLICT',
            message: 'A newer rating for this song was saved from another session.',
            latestRating: txResult.latestRating,
            currentUpdatedAt: txResult.currentUpdatedAt,
          });
          return;
        }

        notifyUserRankingsChanged(authUser.id, {
          reason: 'song_saved',
          updatedAt: txResult.now,
          canonicalTrackKey: txResult.rating.canonicalTrackKey,
          canonicalAlbumKey: txResult.rating.canonicalAlbumKey,
        });
        logRankingsDev('PUT /api/rankings/songs ok', {
          userId: authUser.id,
          canonicalTrackKey: txResult.rating.canonicalTrackKey,
          score: txResult.rating.score,
          updatedAt: txResult.now,
        });

        res.json({
          ok: true,
          rating: txResult.rating,
          albumCatalogEntry: txResult.albumCatalogEntry,
          historyEntry: txResult.historyEntry,
        });
      } catch (err) {
        console.error('[Rankings] Failed to save song rating:', formatSafeDbError(err));
        res.status(500).json({
          error: 'RANKING_SAVE_FAILED',
          message: 'Could not save song rating.',
        });
      }
    }
  );

  // Delete an individual song rating cleanly without removing other album songs
  app.delete(
    '/api/rankings/songs',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const bodyObj = (req.body || {}) as {
        canonicalTrackKey?: unknown;
        expectedUpdatedAt?: unknown;
        forceOverwrite?: unknown;
      };
      const rawKey = String(req.query.key ?? bodyObj.canonicalTrackKey ?? '')
        .trim()
        .slice(0, 260);
      if (!rawKey) {
        res.status(400).json({
          error: 'MISSING_TRACK_KEY',
          message: 'canonicalTrackKey is required.',
        });
        return;
      }
      const rawExpected =
        req.query.expectedUpdatedAt !== undefined
          ? Number(req.query.expectedUpdatedAt)
          : typeof bodyObj.expectedUpdatedAt === 'number'
            ? bodyObj.expectedUpdatedAt
            : NaN;
      const expectedUpdatedAt =
        Number.isFinite(rawExpected) && rawExpected > 0
          ? Math.trunc(rawExpected)
          : null;
      const forceOverwrite =
        req.query.forceOverwrite === '1' || bodyObj.forceOverwrite === true;

      try {
        await ensureDatabaseReady();
        const txRes = await db.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(trackRatings)
            .where(
              and(
                eq(trackRatings.userId, authUser.id),
                eq(trackRatings.canonicalTrackKey, rawKey)
              )
            )
            .limit(1);
          const existing = existingRows[0];

          if (
            !forceOverwrite &&
            expectedUpdatedAt !== null &&
            existing &&
            Number(existing.updatedAt || 0) > expectedUpdatedAt
          ) {
            return {
              conflict: true as const,
              latestRating: mapTrackRatingRow(existing),
              currentUpdatedAt: Number(existing.updatedAt || 0),
            };
          }

          const deletedRows = await tx
            .delete(trackRatings)
            .where(
              and(
                eq(trackRatings.userId, authUser.id),
                eq(trackRatings.canonicalTrackKey, rawKey)
              )
            )
            .returning({ canonicalTrackKey: trackRatings.canonicalTrackKey });

          const now = Date.now();
          let historyEntry: TrackRatingHistoryEntry | null = null;
          if (deletedRows.length > 0 && existing) {
            const [histRow] = await tx
              .insert(trackRatingHistory)
              .values({
                id: `rhist_${crypto.randomUUID()}`,
                userId: authUser.id,
                canonicalTrackKey: rawKey,
                canonicalAlbumKey: existing.canonicalAlbumKey ?? null,
                trackTitle: existing.trackTitle,
                artistName: existing.artistName,
                albumTitle: existing.albumTitle,
                albumArtwork: existing.albumArtwork,
                previousTenths: existing.ratingTenths,
                newTenths: null,
                actionType: 'delete',
                changedAt: now,
              })
              .returning();
            if (histRow) historyEntry = mapHistoryRow(histRow);
          }

          return {
            conflict: false as const,
            deleted: deletedRows.length > 0,
            canonicalAlbumKey: existing?.canonicalAlbumKey ?? null,
            now,
            historyEntry,
          };
        });

        if (txRes.conflict) {
          res.status(409).json({
            error: 'RANKING_CONFLICT',
            message: 'A newer rating for this song was saved from another session.',
            latestRating: txRes.latestRating,
            currentUpdatedAt: txRes.currentUpdatedAt,
          });
          return;
        }

        if (txRes.deleted) {
          notifyUserRankingsChanged(authUser.id, {
            reason: 'song_deleted',
            updatedAt: txRes.now,
            canonicalTrackKey: rawKey,
            canonicalAlbumKey: txRes.canonicalAlbumKey,
          });
        }
        logRankingsDev('DELETE /api/rankings/songs ok', {
          userId: authUser.id,
          canonicalTrackKey: rawKey,
          deleted: txRes.deleted,
        });

        res.json({
          ok: true,
          deleted: txRes.deleted,
          canonicalTrackKey: rawKey,
          historyEntry: txRes.historyEntry,
        });
      } catch (err) {
        console.error('[Rankings] Failed to delete song rating:', formatSafeDbError(err));
        res.status(500).json({
          error: 'RANKING_DELETE_FAILED',
          message: 'Could not remove song rating.',
        });
      }
    }
  );

  // Cache canonical album edition tracklist metadata (NEVER accepts manual album scores)
  app.put(
    '/api/rankings/album-metadata',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const body = (req.body || {}) as Record<string, unknown>;

      // Explicit guard: albums may never be manually rated
      if (
        'rating' in body ||
        'score' in body ||
        'manualRating' in body ||
        'ratingTenths' in body ||
        'averageScore' in body
      ) {
        res.status(400).json({
          error: 'MANUAL_ALBUM_RATING_FORBIDDEN',
          message: 'Albums cannot receive manual ratings; scores derive exclusively from song ratings.',
        });
        return;
      }

      const title = String(body.title ?? '').trim().slice(0, 260);
      const artistName = String(body.artistName ?? '').trim().slice(0, 220);
      const artistId = String(body.artistId ?? '').trim().slice(0, 120);
      const albumIdentity = resolveCanonicalAlbumKey({
        albumId: typeof body.albumId === 'string' ? body.albumId : null,
        spotifyAlbumId:
          typeof body.spotifyAlbumId === 'string' ? body.spotifyAlbumId : null,
        albumTitle: title,
        artistName,
      });

      if (!albumIdentity.canonicalAlbumKey || !title) {
        res.status(400).json({
          error: 'INVALID_ALBUM_METADATA',
          message: 'Canonical album identifier and title are required.',
        });
        return;
      }

      const incomingTrackKeys = Array.isArray(body.trackKeys)
        ? deduplicateTrackKeys(
            body.trackKeys.map((k) => String(k ?? '').trim()).filter(Boolean)
          ).slice(0, 500)
        : [];
      const totalTracksRaw = Number(body.totalTracks ?? 0);
      const explicitTotalTracks =
        Number.isFinite(totalTracksRaw) && totalTracksRaw > 0
          ? Math.min(500, Math.round(totalTracksRaw))
          : 0;
      const requestedTotalTracks =
        explicitTotalTracks > 0
          ? Math.max(explicitTotalTracks, incomingTrackKeys.length)
          : incomingTrackKeys.length >= 2
            ? incomingTrackKeys.length
            : 0;
      if (requestedTotalTracks <= 0) {
        res.status(400).json({
          error: 'MISSING_TOTAL_TRACKS',
          message: 'Canonical album totalTracks must be greater than zero.',
        });
        return;
      }

      const canonicalAlbumKey: string = albumIdentity.canonicalAlbumKey;
      const artwork = sanitizeArtworkUrl(body.artwork);
      const releaseDate = String(body.releaseDate ?? '').trim().slice(0, 32);
      const editionLabel = extractEditionLabel(title);

      try {
        await ensureDatabaseReady();
        const { saved, now } = await db.transaction(async (tx) => {
          const existingCatRows = await tx
            .select()
            .from(rankingAlbumCatalog)
            .where(
              and(
                eq(rankingAlbumCatalog.userId, authUser.id),
                eq(
                  rankingAlbumCatalog.canonicalAlbumKey,
                  canonicalAlbumKey
                )
              )
            )
            .limit(1);
          const existingCat = existingCatRows[0];
          const existingKeys = existingCat
            ? parseJsonSafe<string[]>(existingCat.trackKeysJson, [])
            : [];
          const mergedKeys = deduplicateTrackKeys([
            ...existingKeys,
            ...incomingTrackKeys,
          ]).slice(0, 500);
          const effectiveTotal = Math.max(
            requestedTotalTracks,
            existingCat?.totalTracks ?? 0,
            mergedKeys.length
          );
          const txNow = Math.max(
            Date.now(),
            existingCat ? Number(existingCat.updatedAt || 0) + 1 : 0
          );
          const [row] = await tx
            .insert(rankingAlbumCatalog)
            .values({
              userId: authUser.id,
              canonicalAlbumKey,
              spotifyAlbumId: albumIdentity.spotifyAlbumId,
              title,
              editionLabel,
              artistId,
              artistName: artistName || 'Artist',
              artwork,
              releaseDate,
              totalTracks: effectiveTotal,
              trackKeysJson: JSON.stringify(mergedKeys),
              updatedAt: txNow,
            })
            .onConflictDoUpdate({
              target: [
                rankingAlbumCatalog.userId,
                rankingAlbumCatalog.canonicalAlbumKey,
              ],
              set: {
                spotifyAlbumId:
                  albumIdentity.spotifyAlbumId ??
                  existingCat?.spotifyAlbumId ??
                  null,
                title: title || existingCat?.title || 'Album',
                editionLabel: extractEditionLabel(title || existingCat?.title || ''),
                artistId: artistId || existingCat?.artistId || '',
                artistName: artistName || existingCat?.artistName || 'Artist',
                artwork: artwork || existingCat?.artwork || '',
                releaseDate: releaseDate || existingCat?.releaseDate || '',
                totalTracks: effectiveTotal,
                trackKeysJson: JSON.stringify(mergedKeys),
                updatedAt: txNow,
              },
            })
            .returning();
          return { saved: row, now: txNow };
        });

        const entry = mapCatalogRow(saved);
        notifyUserRankingsChanged(authUser.id, {
          reason: 'album_metadata',
          updatedAt: now,
          canonicalAlbumKey: entry.canonicalAlbumKey,
        });
        logRankingsDev('PUT /api/rankings/album-metadata ok', {
          userId: authUser.id,
          canonicalAlbumKey: entry.canonicalAlbumKey,
          totalTracks: entry.totalTracks,
        });
        res.json({ ok: true, entry });
      } catch (err) {
        console.error('[Rankings] Failed to save album metadata:', formatSafeDbError(err));
        res.status(500).json({
          error: 'ALBUM_METADATA_SAVE_FAILED',
          message: 'Could not save album metadata.',
        });
      }
    }
  );

  // Persist user's independent Rankings tab, layout, filters, and sort preferences
  app.put(
    '/api/rankings/preferences',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      try {
        await ensureDatabaseReady();
        const merged = await db.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(rankingPreferences)
            .where(eq(rankingPreferences.userId, authUser.id))
            .limit(1);
          const existing = existingRows[0];
          const current = mapPreferencesRow(existing);
          const body = (req.body || {}) as Partial<RankingsPreferencesState>;
          const nextUpdatedAt = Math.max(
            Date.now(),
            existing ? Number(existing.updatedAt || 0) + 1 : 0
          );
          const nextMerged = sanitizeRankingsPreferences({
            activeTab: body.activeTab ?? current.activeTab,
            albumsLayout: body.albumsLayout ?? current.albumsLayout,
            albums: body.albums
              ? { ...current.albums, ...body.albums }
              : current.albums,
            songs: body.songs
              ? { ...current.songs, ...body.songs }
              : current.songs,
            extended: body.extended
              ? {
                  ...current.extended,
                  ...body.extended,
                  tierThresholds: body.extended.tierThresholds
                    ? {
                        ...current.extended.tierThresholds,
                        ...body.extended.tierThresholds,
                      }
                    : current.extended.tierThresholds,
                }
              : current.extended,
            updatedAt: nextUpdatedAt,
          });

          await tx
            .insert(rankingPreferences)
            .values({
              userId: authUser.id,
              activeTab: nextMerged.activeTab,
              albumsLayout: nextMerged.albumsLayout,
              albumsPrefsJson: JSON.stringify(nextMerged.albums),
              songsPrefsJson: JSON.stringify(nextMerged.songs),
              extendedPrefsJson: JSON.stringify(nextMerged.extended),
              updatedAt: nextMerged.updatedAt,
            })
            .onConflictDoUpdate({
              target: rankingPreferences.userId,
              set: {
                activeTab: nextMerged.activeTab,
                albumsLayout: nextMerged.albumsLayout,
                albumsPrefsJson: JSON.stringify(nextMerged.albums),
                songsPrefsJson: JSON.stringify(nextMerged.songs),
                extendedPrefsJson: JSON.stringify(nextMerged.extended),
                updatedAt: nextMerged.updatedAt,
              },
            });
          return nextMerged;
        });

        notifyUserRankingsChanged(authUser.id, {
          reason: 'preferences',
          updatedAt: merged.updatedAt,
        });
        res.json({ ok: true, preferences: merged });
      } catch (err) {
        console.error('[Rankings] Failed to save preferences:', formatSafeDbError(err));
        res.status(500).json({
          error: 'PREFERENCES_SAVE_FAILED',
          message: 'Could not save ranking preferences.',
        });
      }
    }
  );

  // Save or update personal song or album review notes (NEVER accepts numeric album scores)
  app.put(
    '/api/rankings/reviews',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const body = (req.body || {}) as Record<string, unknown>;

      if (
        'rating' in body ||
        'score' in body ||
        'manualRating' in body ||
        'ratingTenths' in body ||
        'averageScore' in body
      ) {
        res.status(400).json({
          error: 'MANUAL_ALBUM_RATING_FORBIDDEN',
          message: 'Reviews never set or override numeric ratings.',
        });
        return;
      }

      const entityType = body.entityType === 'album' ? 'album' : body.entityType === 'song' ? 'song' : null;
      const canonicalEntityKey = String(body.canonicalEntityKey ?? '')
        .trim()
        .slice(0, 260);
      if (!entityType || !canonicalEntityKey) {
        res.status(400).json({
          error: 'INVALID_REVIEW_TARGET',
          message: 'Valid entityType and canonicalEntityKey are required.',
        });
        return;
      }

      const title = String(body.title ?? '').trim().slice(0, 260);
      const artistName = String(body.artistName ?? '').trim().slice(0, 220);
      const artwork = sanitizeArtworkUrl(body.artwork);
      const shortReview = String(body.shortReview ?? '').trim().slice(0, 500);
      const longNotes = String(body.longNotes ?? '').trim().slice(0, 4000);
      const favoriteMoments = String(body.favoriteMoments ?? '').trim().slice(0, 1200);

      if (!shortReview && !longNotes && !favoriteMoments) {
        res.status(400).json({
          error: 'EMPTY_REVIEW',
          message: 'Write a note or review before saving.',
        });
        return;
      }

      try {
        await ensureDatabaseReady();
        const { saved, now } = await db.transaction(async (tx) => {
          const existingRows = await tx
            .select({ updatedAt: rankingReviews.updatedAt })
            .from(rankingReviews)
            .where(
              and(
                eq(rankingReviews.userId, authUser.id),
                eq(rankingReviews.entityType, entityType),
                eq(rankingReviews.canonicalEntityKey, canonicalEntityKey)
              )
            )
            .limit(1);
          const txNow = Math.max(
            Date.now(),
            existingRows[0] ? Number(existingRows[0].updatedAt || 0) + 1 : 0
          );
          const [row] = await tx
            .insert(rankingReviews)
            .values({
              userId: authUser.id,
              entityType,
              canonicalEntityKey,
              title,
              artistName,
              artwork,
              shortReview,
              longNotes,
              favoriteMoments,
              createdAt: txNow,
              updatedAt: txNow,
            })
            .onConflictDoUpdate({
              target: [
                rankingReviews.userId,
                rankingReviews.entityType,
                rankingReviews.canonicalEntityKey,
              ],
              set: {
                title: title || undefined,
                artistName: artistName || undefined,
                artwork: artwork || undefined,
                shortReview,
                longNotes,
                favoriteMoments,
                updatedAt: txNow,
              },
            })
            .returning();
          return { saved: row, now: txNow };
        });

        notifyUserRankingsChanged(authUser.id, {
          reason: 'review_saved',
          updatedAt: now,
          canonicalTrackKey: entityType === 'song' ? canonicalEntityKey : null,
          canonicalAlbumKey: entityType === 'album' ? canonicalEntityKey : null,
        });
        res.json({ ok: true, review: mapReviewRow(saved) });
      } catch (err) {
        console.error('[Rankings] Failed to save review:', formatSafeDbError(err));
        res.status(500).json({
          error: 'REVIEW_SAVE_FAILED',
          message: 'Could not save personal review.',
        });
      }
    }
  );

  // Delete personal song or album review
  app.delete(
    '/api/rankings/reviews',
    rankingsJson,
    handleRankingsBodyError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const entityType =
        req.query.entityType === 'album'
          ? 'album'
          : req.query.entityType === 'song'
            ? 'song'
            : null;
      const canonicalEntityKey = String(req.query.key ?? '')
        .trim()
        .slice(0, 260);
      if (!entityType || !canonicalEntityKey) {
        res.status(400).json({
          error: 'INVALID_REVIEW_TARGET',
          message: 'entityType and key query params are required.',
        });
        return;
      }

      try {
        await ensureDatabaseReady();
        const deleted = await db.transaction(async (tx) => {
          return tx
            .delete(rankingReviews)
            .where(
              and(
                eq(rankingReviews.userId, authUser.id),
                eq(rankingReviews.entityType, entityType),
                eq(rankingReviews.canonicalEntityKey, canonicalEntityKey)
              )
            )
            .returning({ canonicalEntityKey: rankingReviews.canonicalEntityKey });
        });

        if (deleted.length > 0) {
          notifyUserRankingsChanged(authUser.id, {
            reason: 'review_deleted',
            updatedAt: Date.now(),
            canonicalTrackKey: entityType === 'song' ? canonicalEntityKey : null,
            canonicalAlbumKey: entityType === 'album' ? canonicalEntityKey : null,
          });
        }

        res.json({
          ok: true,
          deleted: deleted.length > 0,
          entityType,
          canonicalEntityKey,
        });
      } catch (err) {
        console.error('[Rankings] Failed to delete review:', formatSafeDbError(err));
        res.status(500).json({
          error: 'REVIEW_DELETE_FAILED',
          message: 'Could not delete review.',
        });
      }
    }
  );
}
