import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import {
  db,
  listeningEvents,
  localTracks,
  rankingAlbumCatalog,
  rankingReviews,
  trackRatings,
  userState,
} from './db.ts';
import type { SpotifyServerGateway } from './spotifyGateway.ts';
import { getUserStateSummary, parseJsonSafe } from './userData.ts';
import {
  computeArtistRankings,
  computeRankingsStatistics,
} from '../src/utils/rankingsExtendedLogic.ts';
import {
  computeAlbumRankings,
  normalizeCompareText,
  parseReleaseYear,
  resolveCanonicalTrackIdentity,
  tenthsToScore,
  type RankingAlbumCatalogEntry,
  type TrackRatingArtistRef,
  type TrackRatingRecord,
} from '../src/utils/rankingsLogic.ts';
import type {
  AppLanguage,
  Playlist,
  Track,
  VyboClientAction,
  VyboConversationContext,
  VyboPendingClarification,
  VyboResultCard,
} from '../src/types/music.ts';

export type VyboSearchCriteria = {
  query?: string;
  artist?: string;
  album?: string;
  genre?: string;
  mood?: string;
  year?: number;
  yearFrom?: number;
  yearTo?: number;
  minRating?: number;
  maxRating?: number;
  source?: 'any' | 'spotify' | 'local' | 'library' | 'rated';
  excludeSaved?: boolean;
  notListenedSinceDays?: number;
  sortBy?:
    | 'relevance'
    | 'rating'
    | 'popularity'
    | 'release_date'
    | 'least_recent'
    | 'random';
  limit?: number;
};

export interface VyboQueueItemSummary {
  index: number;
  trackId: string;
  title: string;
  artistName: string;
  albumTitle?: string;
  source: 'manual' | 'upcoming';
}

export interface VyboToolContextSummary {
  language?: AppLanguage;
  activeView?: string;
  visualMode?: string;
  layoutPreset?: string;
  isPlaying?: boolean;
  volumePct?: number;
  isMuted?: boolean;
  shuffle?: boolean;
  repeat?: string;
  podcastPlaybackSpeed?: number;
  podcastMediaMode?: string;
  spotifyAuthenticated?: boolean;
  activeRoomId?: string | null;
  currentTrack?: {
    id: string;
    title: string;
    artist: string;
    album: string;
    sourceType?: string;
    releaseDate?: string;
    spotifyId?: string;
    isrc?: string;
    artwork?: string;
    duration?: number;
    podcastTitle?: string;
    positionSec?: number;
    durationSec?: number;
  } | null;
  playlistNames?: string[];
  localTrackCount?: number;
  queueSnapshot?: {
    manualQueue: VyboQueueItemSummary[];
    upcomingQueue: VyboQueueItemSummary[];
    totalCount: number;
  } | null;
  conversationContext?: VyboConversationContext | null;
}

export interface VyboUserSessionMemory {
  userId: string;
  activePlaylistId: string | null;
  activePlaylistName: string | null;
  lastCriteria: VyboSearchCriteria | null;
  lastTrackIds: string[];
  resolvedTracksById: Map<string, Track>;
  lastInteractionId: string | null;
  updatedAt: number;
}

const userSessionMemories = new Map<string, VyboUserSessionMemory>();

export function getVyboUserSessionMemory(userId: string): VyboUserSessionMemory {
  let mem = userSessionMemories.get(userId);
  if (!mem) {
    mem = {
      userId,
      activePlaylistId: null,
      activePlaylistName: null,
      lastCriteria: null,
      lastTrackIds: [],
      resolvedTracksById: new Map(),
      lastInteractionId: null,
      updatedAt: Date.now(),
    };
    userSessionMemories.set(userId, mem);
    if (userSessionMemories.size > 500) {
      let oldestKey: string | null = null;
      let oldestTs = Infinity;
      for (const [k, v] of userSessionMemories.entries()) {
        if (v.updatedAt < oldestTs) {
          oldestTs = v.updatedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) userSessionMemories.delete(oldestKey);
    }
  }
  mem.updatedAt = Date.now();
  return mem;
}

export function clearVyboUserSessionMemory(userId: string): void {
  userSessionMemories.delete(userId);
}

function cacheTracksInSession(mem: VyboUserSessionMemory, tracks: Track[]): void {
  for (const t of tracks) {
    if (!t?.id) continue;
    mem.resolvedTracksById.set(t.id, t);
  }
  if (mem.resolvedTracksById.size > 400) {
    const keys = Array.from(mem.resolvedTracksById.keys());
    for (const k of keys.slice(0, keys.length - 300)) {
      mem.resolvedTracksById.delete(k);
    }
  }
}

function buildCanonicalTrackDedupKey(track: {
  id?: string;
  isrc?: string | null;
  spotifyId?: string | null;
  title?: string | null;
  artistName?: string | null;
  duration?: number | null;
  sourceType?: string | null;
}): string {
  const ident = resolveCanonicalTrackIdentity({
    id: track.id || '',
    sourceType: track.sourceType === 'local' ? 'local' : 'spotify',
    spotifyId: track.spotifyId || undefined,
    isrc: track.isrc || undefined,
    title: track.title || '',
    artistName: track.artistName || '',
    duration: track.duration || undefined,
  });
  return ident.canonicalTrackKey;
}

function normalizeTrackIsrcKey(isrc?: string | null): string {
  const clean = String(isrc || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return clean.length >= 10 ? `isrc:${clean}` : '';
}

function deduplicateTracksCanonically(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (!t?.id || !t.title) continue;
    if (seenIds.has(t.id)) continue;
    const canon = buildCanonicalTrackDedupKey(t);
    const isrcKey = normalizeTrackIsrcKey(t.isrc);
    const titleArtistKey = `${normalizeCompareText(t.title)}::${normalizeCompareText(t.artistName)}`;
    if (
      seen.has(canon) ||
      (isrcKey && seen.has(isrcKey)) ||
      seen.has(titleArtistKey)
    ) {
      continue;
    }
    seenIds.add(t.id);
    seen.add(canon);
    if (isrcKey) seen.add(isrcKey);
    seen.add(titleArtistKey);
    out.push(t);
  }
  return out;
}

function ratingRowToTrackRatingRecord(row: typeof trackRatings.$inferSelect): TrackRatingRecord {
  const artists = parseJsonSafe<TrackRatingArtistRef[]>(row.artistsJson, []);
  const trackSnapshot = parseJsonSafe<Record<string, unknown> | null>(
    row.trackSnapshotJson,
    null
  );
  const ratingTenths = Number(row.ratingTenths || 0);
  return {
    id: row.id,
    canonicalTrackKey: row.canonicalTrackKey,
    providerSource: row.providerSource === 'local' ? 'local' : 'spotify',
    spotifyTrackId: row.spotifyTrackId ?? null,
    isrc: row.isrc ?? null,
    trackTitle: row.trackTitle,
    artistId: row.artistId || '',
    artistName: row.artistName,
    artists:
      artists.length > 0
        ? artists
        : [{ id: row.artistId || '', name: row.artistName }],
    canonicalAlbumKey: row.canonicalAlbumKey,
    spotifyAlbumId: row.spotifyAlbumId ?? null,
    albumTitle: row.albumTitle,
    albumArtwork: row.albumArtwork || '',
    albumReleaseDate: row.albumReleaseDate || '',
    albumTotalTracks: row.albumTotalTracks ?? null,
    discNumber: Number(row.discNumber || 1),
    trackNumber: Number(row.trackNumber || 1),
    durationSec: Number(row.durationSec || 0),
    ratingTenths,
    score: tenthsToScore(ratingTenths),
    trackSnapshot,
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  };
}

function ratingRecordToTrack(
  rec: TrackRatingRecord,
  trackCache: Record<string, Track>
): Track {
  const snap =
    rec.trackSnapshot && typeof rec.trackSnapshot === 'object'
      ? (rec.trackSnapshot as Partial<Track>)
      : null;
  const fallbackId = rec.spotifyTrackId
    ? `sp-trk-${rec.spotifyTrackId}`
    : rec.canonicalTrackKey;
  const resolvedId =
    typeof snap?.id === 'string' && snap.id ? snap.id : fallbackId;
  const cached = trackCache[resolvedId] || trackCache[fallbackId];

  return {
    id: resolvedId,
    title: snap?.title || rec.trackTitle,
    artistId: snap?.artistId ?? rec.artistId ?? '',
    artistName: snap?.artistName || rec.artistName,
    artists:
      Array.isArray(snap?.artists) && snap.artists.length > 0
        ? snap.artists
        : rec.artists.map((a) => ({
            id: a.id,
            spotifyId: a.spotifyId || '',
            name: a.name,
          })),
    albumId:
      snap?.albumId ||
      (rec.spotifyAlbumId ? `sp-alb-${rec.spotifyAlbumId}` : rec.canonicalAlbumKey || ''),
    albumTitle: snap?.albumTitle || rec.albumTitle,
    artwork: snap?.artwork || cached?.artwork || rec.albumArtwork || '',
    duration: snap?.duration || rec.durationSec || cached?.duration || 0,
    audioUrl: snap?.audioUrl || cached?.audioUrl || '',
    sourceType: rec.providerSource === 'local' ? 'local' : 'spotify',
    sourceLabel:
      snap?.sourceLabel || (rec.providerSource === 'local' ? 'Local MP3' : 'Spotify'),
    spotifyId: snap?.spotifyId || rec.spotifyTrackId || undefined,
    spotifyUri:
      snap?.spotifyUri ||
      (rec.spotifyTrackId ? `spotify:track:${rec.spotifyTrackId}` : undefined),
    isrc: snap?.isrc || rec.isrc || undefined,
    releaseDate: snap?.releaseDate || rec.albumReleaseDate || undefined,
    discNumber: snap?.discNumber || rec.discNumber || 1,
    trackNumber: snap?.trackNumber || rec.trackNumber || 1,
    externalUrl: snap?.externalUrl || cached?.externalUrl,
    previewUrl: snap?.previewUrl || cached?.previewUrl,
    sha256: snap?.sha256 || cached?.sha256,
    isPlayable: snap?.isPlayable ?? true,
    genre: snap?.genre || '',
    popularity: snap?.popularity ?? cached?.popularity,
    lyrics: null,
  };
}

function localRowToTrack(row: typeof localTracks.$inferSelect): Track {
  return {
    id: row.id,
    sourceType: 'local',
    title: row.title,
    artistId: `local-art-${normalizeCompareText(row.artistName).replace(/\s+/g, '-')}`,
    artistName: row.artistName,
    albumId: `local-alb-${normalizeCompareText(row.albumTitle).replace(/\s+/g, '-')}`,
    albumTitle: row.albumTitle,
    trackNumber: Number(row.trackNumber || 1),
    discNumber: 1,
    duration: Number(row.durationSec || 0),
    artwork: row.artworkStorageKey
      ? `/api/local-tracks/${encodeURIComponent(row.id)}/artwork`
      : '',
    genre: row.genre || 'Local',
    sourceLabel: 'Local',
    audioUrl: `/api/local-tracks/${encodeURIComponent(row.id)}/stream`,
    sha256: row.sha256 || undefined,
    releaseDate: row.releaseYear ? String(row.releaseYear) : undefined,
    isPlayable: true,
    lyrics: null,
  };
}

async function loadUserRankingsData(userId: string) {
  const [ratingRows, catalogRows, reviewRows] = await Promise.all([
    db
      .select()
      .from(trackRatings)
      .where(eq(trackRatings.userId, userId))
      .orderBy(desc(trackRatings.updatedAt))
      .limit(3000),
    db
      .select()
      .from(rankingAlbumCatalog)
      .where(eq(rankingAlbumCatalog.userId, userId))
      .limit(1000),
    db
      .select()
      .from(rankingReviews)
      .where(eq(rankingReviews.userId, userId))
      .limit(1000),
  ]);

  const ratings = ratingRows.map(ratingRowToTrackRatingRecord);
  const catalogEntries: RankingAlbumCatalogEntry[] = catalogRows.map((c) => ({
    canonicalAlbumKey: c.canonicalAlbumKey,
    spotifyAlbumId: c.spotifyAlbumId ?? null,
    title: c.title,
    editionLabel: c.editionLabel || '',
    artistId: c.artistId || '',
    artistName: c.artistName,
    artwork: c.artwork || '',
    releaseDate: c.releaseDate || '',
    totalTracks: c.totalTracks,
    trackKeys: parseJsonSafe<string[]>(c.trackKeysJson, []),
    updatedAt: Number(c.updatedAt || 0),
  }));
  const reviewsByAlbumKey: Record<string, string> = {};
  for (const r of reviewRows) {
    const note = r.shortReview || r.longNotes;
    if (note && r.entityType === 'album') {
      reviewsByAlbumKey[r.canonicalEntityKey] = note;
    }
  }
  const computed = computeAlbumRankings(ratings, catalogEntries);
  return { ratings, catalogEntries, reviewsByAlbumKey, computed };
}

async function loadUserLibraryAndPlaylists(userId: string) {
  const [stateSummary, localRows] = await Promise.all([
    getUserStateSummary(userId),
    db
      .select()
      .from(localTracks)
      .where(eq(localTracks.userId, userId))
      .orderBy(desc(localTracks.createdAt))
      .limit(500),
  ]);

  const playlists = parseJsonSafe<Playlist[]>(stateSummary.rawPlaylists, []);
  const favorites = parseJsonSafe<string[]>(stateSummary.rawFavorites, []);
  const savedAlbums = parseJsonSafe<string[]>(stateSummary.rawSavedAlbums, []);
  const trackCache = parseJsonSafe<Record<string, Track>>(stateSummary.rawTrackCache, {});
  const localTrackList = localRows.map(localRowToTrack);

  const normalizedPlaylists: Playlist[] = (Array.isArray(playlists) ? playlists : []).map(
    (p: any) => ({
      id: String(p?.id || ''),
      name: String(p?.name || ''),
      description: String(p?.description || ''),
      trackIds: Array.isArray(p?.trackIds)
        ? p.trackIds
        : Array.isArray(p?.tracks)
          ? p.tracks
          : [],
      createdAt: Number(p?.createdAt || Date.now()),
      ...(typeof p?.updatedAt === 'number' ? { updatedAt: p.updatedAt } : {}),
      customArtwork: p?.customArtwork ?? p?.coverArtwork ?? null,
    })
  );

  return {
    playlists: normalizedPlaylists,
    favorites: Array.isArray(favorites) ? favorites : [],
    savedAlbums: Array.isArray(savedAlbums) ? savedAlbums : [],
    trackCache: trackCache && typeof trackCache === 'object' ? trackCache : {},
    localTrackList,
    stateVersion: stateSummary.stateVersion,
  };
}

async function loadUserListeningStats(userId: string) {
  const rows = await db
    .select()
    .from(listeningEvents)
    .where(eq(listeningEvents.userId, userId))
    .orderBy(desc(listeningEvents.endedAt))
    .limit(2000);

  const lastPlayedByTrackId = new Map<string, number>();
  const lastPlayedByCanonKey = new Map<string, number>();
  const lastPlayedByAlbumKey = new Map<string, number>();
  const playCountByTrackId = new Map<string, number>();

  for (const r of rows) {
    const endedAt = Number(r.endedAt || 0);
    if (r.trackId) {
      playCountByTrackId.set(
        r.trackId,
        (playCountByTrackId.get(r.trackId) || 0) + 1
      );
      const prev = lastPlayedByTrackId.get(r.trackId) || 0;
      if (endedAt > prev) lastPlayedByTrackId.set(r.trackId, endedAt);
    }
    const canon = buildCanonicalTrackDedupKey({
      id: r.trackId,
      title: r.trackTitle,
      artistName: r.artistName,
      sourceType: r.sourceType,
    });
    const prevC = lastPlayedByCanonKey.get(canon) || 0;
    if (endedAt > prevC) lastPlayedByCanonKey.set(canon, endedAt);
    if (r.albumTitle) {
      const albKey = `${normalizeCompareText(r.albumTitle)}::${normalizeCompareText(r.artistName)}`;
      const prevA = lastPlayedByAlbumKey.get(albKey) || 0;
      if (endedAt > prevA) lastPlayedByAlbumKey.set(albKey, endedAt);
    }
  }

  return {
    events: rows,
    lastPlayedByTrackId,
    lastPlayedByCanonKey,
    lastPlayedByAlbumKey,
    playCountByTrackId,
  };
}

async function savePlaylistsAtomically(
  userId: string,
  mutator: (ctx: {
    playlists: Playlist[];
    trackCache: Record<string, Track>;
  }) => {
    playlists: Playlist[];
    newTracks: Track[];
  }
): Promise<{
  playlists: Playlist[];
  trackCache: Record<string, Track>;
  stateVersion: number;
}> {
  const now = Date.now();
  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(userState)
      .where(eq(userState.userId, userId))
      .limit(1);
    const existing = existingRows[0];
    const currentVersion = Number(existing?.stateVersion ?? 0);
    const curPlaylists = parseJsonSafe<Playlist[]>(existing?.playlistsJson, []);
    const curTrackCache = parseJsonSafe<Record<string, Track>>(
      existing?.trackCacheJson,
      {}
    );

    const { playlists: nextPlaylists, newTracks } = mutator({
      playlists: Array.isArray(curPlaylists) ? curPlaylists : [],
      trackCache:
        curTrackCache && typeof curTrackCache === 'object' ? { ...curTrackCache } : {},
    });

    const nextCache: Record<string, Track> =
      curTrackCache && typeof curTrackCache === 'object' ? { ...curTrackCache } : {};
    for (const tr of newTracks) {
      if (tr?.id) {
        nextCache[tr.id] = tr;
      }
    }
    const cacheKeys = Object.keys(nextCache);
    if (cacheKeys.length > 1400) {
      for (const dropKey of cacheKeys.slice(0, cacheKeys.length - 1200)) {
        delete nextCache[dropKey];
      }
    }

    const playlistsJson = JSON.stringify(nextPlaylists.slice(0, 250));
    const trackCacheJson = JSON.stringify(nextCache);
    const nextVersion = currentVersion + 1;

    if (!existing) {
      await tx.insert(userState).values({
        userId,
        playlistsJson,
        trackCacheJson,
        stateVersion: nextVersion,
        updatedAt: now,
      });
    } else {
      await tx
        .update(userState)
        .set({
          playlistsJson,
          trackCacheJson,
          stateVersion: nextVersion,
          updatedAt: now,
        })
        .where(eq(userState.userId, userId));
    }

    return {
      playlists: nextPlaylists,
      trackCache: nextCache,
      stateVersion: nextVersion,
    };
  });
}

function summarizeTrackForAi(
  track: Track,
  extras?: {
    ratingScore?: number | null;
    playCount?: number;
    lastPlayedAt?: number | null;
    isSaved?: boolean;
  }
) {
  return {
    id: track.id,
    title: track.title,
    artistName: track.artistName,
    albumTitle: track.albumTitle,
    releaseDate: track.releaseDate || '',
    year: parseReleaseYear(track.releaseDate),
    sourceType: track.sourceType,
    popularity: typeof track.popularity === 'number' ? track.popularity : null,
    ratingScore:
      typeof extras?.ratingScore === 'number' ? extras.ratingScore : null,
    playCount: extras?.playCount ?? 0,
    lastPlayedDaysAgo:
      extras?.lastPlayedAt && extras.lastPlayedAt > 0
        ? Math.round((Date.now() - extras.lastPlayedAt) / (24 * 3600 * 1000))
        : null,
    isSaved: Boolean(extras?.isSaved),
  };
}

function matchTrackFilter(
  track: Track,
  criteria: VyboSearchCriteria,
  ratingMapByKey: Map<string, TrackRatingRecord>,
  savedCanonKeys: Set<string>,
  lastPlayedMap: {
    lastPlayedByTrackId: Map<string, number>;
    lastPlayedByCanonKey: Map<string, number>;
  }
): {
  matches: boolean;
  ratingScore: number | null;
  lastPlayedAt: number | null;
  isSaved: boolean;
} {
  const canon = buildCanonicalTrackDedupKey(track);
  const titleArtistKey = `${normalizeCompareText(track.title)}::${normalizeCompareText(track.artistName)}`;
  const ratingRec = ratingMapByKey.get(canon) || ratingMapByKey.get(titleArtistKey);
  const ratingScore = ratingRec ? tenthsToScore(ratingRec.ratingTenths) : null;
  const isSaved =
    savedCanonKeys.has(canon) || savedCanonKeys.has(titleArtistKey);
  const lastPlayedAt =
    lastPlayedMap.lastPlayedByTrackId.get(track.id) ??
    lastPlayedMap.lastPlayedByCanonKey.get(canon) ??
    null;

  if (criteria.excludeSaved && isSaved) {
    return { matches: false, ratingScore, lastPlayedAt, isSaved };
  }

  if (criteria.artist) {
    const aNorm = normalizeCompareText(criteria.artist);
    const trArtistNorm = normalizeCompareText(track.artistName);
    const featNorm = (track.artists || [])
      .map((a) => normalizeCompareText(a.name))
      .join(' ');
    if (
      aNorm &&
      !trArtistNorm.includes(aNorm) &&
      !featNorm.includes(aNorm) &&
      !aNorm.includes(trArtistNorm)
    ) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  if (criteria.album) {
    const albNorm = normalizeCompareText(criteria.album);
    const trAlbNorm = normalizeCompareText(track.albumTitle);
    if (albNorm && !trAlbNorm.includes(albNorm) && !albNorm.includes(trAlbNorm)) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  const yr = parseReleaseYear(track.releaseDate);
  const yFrom = criteria.year ?? criteria.yearFrom;
  const yTo = criteria.year ?? criteria.yearTo;
  if (typeof yFrom === 'number' || typeof yTo === 'number') {
    if (yr === null) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
    if (typeof yFrom === 'number' && yr < yFrom) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
    if (typeof yTo === 'number' && yr > yTo) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  if (typeof criteria.minRating === 'number') {
    if (ratingScore === null || ratingScore < criteria.minRating) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  if (typeof criteria.maxRating === 'number') {
    if (ratingScore === null || ratingScore > criteria.maxRating) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  if (
    typeof criteria.notListenedSinceDays === 'number' &&
    criteria.notListenedSinceDays > 0
  ) {
    const cutoff =
      Date.now() - criteria.notListenedSinceDays * 24 * 3600 * 1000;
    if (lastPlayedAt !== null && lastPlayedAt > cutoff) {
      return { matches: false, ratingScore, lastPlayedAt, isSaved };
    }
  }

  return { matches: true, ratingScore, lastPlayedAt, isSaved };
}

function isThisMonth(ts: number): boolean {
  if (!ts || !Number.isFinite(ts)) return false;
  const d = new Date(ts);
  const now = new Date();
  return (
    d.getUTCFullYear() === now.getUTCFullYear() &&
    d.getUTCMonth() === now.getUTCMonth()
  );
}

function resolvePlaylistByNameOrId(
  playlists: Playlist[],
  playlistId?: string | null,
  playlistName?: string | null,
  activePlaylistId?: string | null
): { match: Playlist | null; ambiguous: Playlist[] } {
  if (playlistId && playlistId !== 'active') {
    const exact = playlists.find((p) => p.id === playlistId);
    if (exact) return { match: exact, ambiguous: [] };
  }
  if (
    (playlistId === 'active' ||
      (playlistName &&
        /^(this|current|active|mi playlist|esta playlist|esa playlist|esta lista)$/i.test(
          playlistName.trim()
        ))) &&
    activePlaylistId
  ) {
    const active = playlists.find((p) => p.id === activePlaylistId);
    if (active) return { match: active, ambiguous: [] };
  }
  const needle = normalizeCompareText(playlistName || '');
  if (!needle) {
    if (activePlaylistId) {
      const active = playlists.find((p) => p.id === activePlaylistId);
      if (active) return { match: active, ambiguous: [] };
    }
    return { match: null, ambiguous: [] };
  }
  const exactName = playlists.filter(
    (p) => normalizeCompareText(p.name) === needle
  );
  if (exactName.length === 1) return { match: exactName[0], ambiguous: [] };
  if (exactName.length > 1) return { match: null, ambiguous: exactName };

  const partial = playlists.filter((p) => {
    const pn = normalizeCompareText(p.name);
    return pn.includes(needle) || needle.includes(pn);
  });
  if (partial.length === 1) return { match: partial[0], ambiguous: [] };
  if (partial.length > 1) return { match: null, ambiguous: partial };
  return { match: null, ambiguous: [] };
}

export const VYBO_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_playback_and_context',
    description:
      'Inspect current VYBE playback state, active track, current queue, active playlist in session memory, and last search criteria/results.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'search_tracks',
    description:
      'Search real music tracks across Spotify catalog, user ratings, saved library, and local uploaded tracks. Supports year ranges, artist, album, genre, mood, minimum/maximum rating, excluding saved songs, tracks not listened to recently, and sorting. Never fabricate tracks; only return verified results from this tool.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free-text search query (song title, style, vibe, or keywords).' },
        artist: { type: 'string', description: 'Filter by artist name.' },
        album: { type: 'string', description: 'Filter by album name.' },
        genre: { type: 'string', description: 'Genre filter such as melodic rap, rap, synthwave, r&b, rock, pop, electronic.' },
        mood: { type: 'string', description: 'Mood or musical style description.' },
        year: { type: 'integer', description: 'Exact release year (e.g. 2018).' },
        yearFrom: { type: 'integer', description: 'Start release year inclusive (e.g. 2017).' },
        yearTo: { type: 'integer', description: 'End release year inclusive (e.g. 2020).' },
        minRating: { type: 'number', description: 'Minimum user score from 0 to 10 (e.g. 8 or 8.5).' },
        maxRating: { type: 'number', description: 'Maximum user score from 0 to 10.' },
        source: {
          type: 'string',
          enum: ['any', 'spotify', 'local', 'library', 'rated'],
          description: 'Where to search: any (all sources), spotify, local files, user saved library/favorites, or user rated tracks.',
        },
        excludeSaved: { type: 'boolean', description: 'Exclude songs already in user favorites, playlists, or Spotify saved library.' },
        notListenedSinceDays: { type: 'integer', description: 'Keep only tracks not played in the last N days (e.g. 30).' },
        sortBy: {
          type: 'string',
          enum: ['relevance', 'rating', 'popularity', 'release_date', 'least_recent', 'random'],
        },
        limit: { type: 'integer', description: 'Max tracks to return (1 to 50).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'play_tracks',
    description:
      'Start playing tracks on VYBE immediately. Can play explicit trackIds from previous tool calls, or reuse last search results, user favorites, or a named playlist/album.',
    parameters: {
      type: 'object',
      properties: {
        trackIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered track IDs returned from search_tracks or get_user_ratings.',
        },
        useLastSearchResults: { type: 'boolean', description: 'Play the tracks found in the most recent search_tracks/get_user_ratings call.' },
        playlistName: { type: 'string', description: 'Optional playlist name to play.' },
        shuffle: { type: 'boolean', description: 'Play in shuffled order.' },
        contextLabel: { type: 'string', description: 'Label shown in queue context.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'queue_manage',
    description:
      'Inspect or modify the playback queue: inspect current queue, add tracks to end of queue, insert tracks to play next, remove specific tracks or positions, reorder tracks, shuffle queue, clear upcoming queue, or replace queue.',
    parameters: {
      type: 'object',
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['inspect', 'add', 'play_next', 'remove', 'reorder', 'clear', 'shuffle', 'replace'],
        },
        trackIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Track IDs to add, insert next, remove, or replace queue with.',
        },
        useLastSearchResults: { type: 'boolean' },
        albumQuery: { type: 'string', description: 'Add all tracks from matching album.' },
        playlistName: { type: 'string', description: 'Add tracks from matching playlist.' },
        trackQuery: { type: 'string', description: 'Track title/artist to add or remove from queue.' },
        indices: {
          type: 'array',
          items: { type: 'integer' },
          description: '1-based positions in the queue to remove.',
        },
        fromPosition: { type: 'integer', description: '1-based position in queue to move.' },
        toPosition: { type: 'integer', description: '1-based destination position in queue.' },
        openQueueDrawer: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_user_playlists',
    description:
      'List all user VYBE playlists and connected Spotify playlists, or inspect tracks inside a specific playlist.',
    parameters: {
      type: 'object',
      properties: {
        playlistName: { type: 'string', description: 'Optional playlist name or "active" to inspect tracks.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_playlist',
    description:
      'Create a new persistent playlist in PostgreSQL (or Spotify if target="spotify") with optional initial tracks from trackIds or last search results, deduplicated cleanly.',
    parameters: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'Playlist title.' },
        description: { type: 'string', description: 'Optional playlist description.' },
        trackIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Verified track IDs to include.',
        },
        useLastSearchResults: { type: 'boolean', description: 'Populate with tracks from recent search/rating/discovery call.' },
        target: { type: 'string', enum: ['vybe', 'spotify'] },
        allowDuplicates: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'update_playlist_tracks',
    description:
      'Add, remove, move, or copy tracks in an existing VYBE or editable Spotify playlist. Supports active/this playlist, current playing song, removing saved tracks, removing duplicates, or removing specific tracks. Destructive multi-track removals require confirmation unless confirmed=true.',
    parameters: {
      type: 'object',
      required: ['operation'],
      properties: {
        operation: { type: 'string', enum: ['add', 'remove', 'move', 'copy'] },
        playlistId: { type: 'string' },
        playlistName: { type: 'string', description: 'Playlist name or "active" for the active playlist from conversation.' },
        destinationPlaylistName: { type: 'string', description: 'For copy operation: destination playlist name.' },
        trackIds: { type: 'array', items: { type: 'string' } },
        useCurrentTrack: { type: 'boolean', description: 'Use the currently playing track.' },
        useLastSearchResults: { type: 'boolean', description: 'Use tracks from the previous search/rating tool result.' },
        trackQuery: { type: 'string', description: 'Search/match a specific track title to add or remove.' },
        removeSaved: { type: 'boolean', description: 'Remove songs already saved in favorites/library from the playlist.' },
        removeDuplicates: { type: 'boolean', description: 'Deduplicate canonical songs inside the playlist.' },
        fromPosition: { type: 'integer', description: '1-based index for move operation.' },
        toPosition: { type: 'integer', description: '1-based target index for move operation.' },
        allowDuplicates: { type: 'boolean' },
        confirmed: { type: 'boolean', description: 'Set true only after user explicitly confirmed bulk/ambiguous removal.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'rename_playlist',
    description: 'Rename an existing VYBE or editable Spotify playlist.',
    parameters: {
      type: 'object',
      required: ['newName'],
      properties: {
        playlistId: { type: 'string' },
        playlistName: { type: 'string', description: 'Current playlist name or "active".' },
        newName: { type: 'string' },
        description: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'merge_playlists',
    description: 'Merge two or more VYBE playlists into a new or existing playlist with canonical deduplication.',
    parameters: {
      type: 'object',
      required: ['sourcePlaylistNames', 'targetPlaylistName'],
      properties: {
        sourcePlaylistNames: { type: 'array', items: { type: 'string' } },
        targetPlaylistName: { type: 'string' },
        allowDuplicates: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_user_ratings',
    description:
      'Query authenticated user song ratings from VYBE Rankings database. Supports filtering by minScore, maxScore, artist, year, ratedThisMonth, and sorting by highest, lowest, or recent.',
    parameters: {
      type: 'object',
      properties: {
        minScore: { type: 'number' },
        maxScore: { type: 'number' },
        artist: { type: 'string' },
        year: { type: 'integer' },
        ratedThisMonth: { type: 'boolean' },
        sortBy: { type: 'string', enum: ['highest', 'lowest', 'recent'] },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_album_rankings',
    description:
      'Compute real album rankings using VYBE exact album rating averages (50% threshold enforced). Supports top albums, specific year, artist, albums rated this month, rated albums not listened to recently, and sorting.',
    parameters: {
      type: 'object',
      properties: {
        artist: { type: 'string' },
        year: { type: 'integer' },
        eligibleOnly: { type: 'boolean', description: 'Default true: only albums meeting the 50% minimum rated tracks threshold.' },
        ratedThisMonth: { type: 'boolean' },
        notListenedSinceDays: { type: 'integer' },
        sortBy: { type: 'string', enum: ['highest', 'lowest', 'recent'] },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_artist_rankings',
    description:
      'Inspect real artist ranking averages across all rated tracks & eligible albums, or compare two artists head-to-head.',
    parameters: {
      type: 'object',
      properties: {
        artist: { type: 'string' },
        compareWithArtist: { type: 'string', description: 'Second artist name to compare against the first.' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_listening_statistics',
    description:
      'Query real listening history (VYBE Replay events) and favorites: total plays, listening minutes, top tracks/artists for a time range, and favorites or rated tracks not listened to recently.',
    parameters: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', '7d', '30d', 'year', 'all'] },
        focus: {
          type: 'string',
          enum: ['summary', 'top_artists', 'top_tracks', 'not_listened_recently'],
        },
        notListenedSinceDays: { type: 'integer' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_library_tracks',
    description:
      'Inspect user favorites, playlists tracks, local uploaded tracks, and Spotify saved tracks.',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['favorites', 'local', 'spotify_saved', 'all'] },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'discover_recommendations',
    description:
      'Personalized AI music discovery: analyzes user top ratings, Replay listening history, and Spotify taste to search real new tracks matching mood/style/era while optionally excluding saved/rated tracks, ranking by relevance, and optionally saving into a playlist.',
    parameters: {
      type: 'object',
      properties: {
        mood: { type: 'string' },
        genre: { type: 'string' },
        referenceArtist: { type: 'string' },
        referenceTrack: { type: 'string' },
        yearFrom: { type: 'integer' },
        yearTo: { type: 'integer' },
        excludeLibrary: { type: 'boolean', description: 'Default true: exclude tracks already in user library, playlists, favorites, or ratings.' },
        limit: { type: 'integer' },
        saveAsPlaylistName: { type: 'string', description: 'If provided, creates and persists a VYBE playlist with the discovered tracks.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'open_vybe_view',
    description:
      'Open a specific VYBE view, Rankings section (albums, songs, tierlist, compare, stats, album showcase, or artist rankings modal), playlist, album, artist, Replay, Queue, Library, Discover, Search, Podcasts, Rooms, or Settings.',
    parameters: {
      type: 'object',
      required: ['view'],
      properties: {
        view: {
          type: 'string',
          enum: [
            'home',
            'discover',
            'search',
            'library',
            'rankings',
            'podcasts',
            'replay',
            'rooms',
            'settings',
            'album',
            'artist',
            'playlist',
            'queue',
          ],
        },
        rankingsTab: { type: 'string', enum: ['albums', 'songs'] },
        rankingsSubmode: {
          type: 'string',
          enum: ['rankings', 'tierlist', 'compare', 'stats', 'pending', 'history'],
        },
        canonicalAlbumKey: { type: 'string' },
        artistName: { type: 'string' },
        artistId: { type: 'string' },
        albumId: { type: 'string' },
        playlistId: { type: 'string' },
        libraryTab: {
          type: 'string',
          enum: ['favorites', 'playlists', 'albums', 'history', 'local', 'podcasts'],
        },
        searchQuery: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'control_playback_or_app',
    description:
      'Control basic playback state or app appearance: pause, resume, next, previous, restart, seek relative seconds, set/change volume, toggle/set shuffle, repeat mode, favorite current track, or change visual mode.',
    parameters: {
      type: 'object',
      required: ['command'],
      properties: {
        command: {
          type: 'string',
          enum: [
            'pause',
            'resume',
            'next',
            'previous',
            'restart',
            'seek_relative',
            'set_volume',
            'mute',
            'unmute',
            'shuffle_on',
            'shuffle_off',
            'repeat_off',
            'repeat_all',
            'repeat_one',
            'favorite_like',
            'favorite_unlike',
            'visual_mode',
          ],
        },
        value: { type: 'number', description: 'Seconds for seek_relative, or 0-100 for set_volume.' },
        visualMode: {
          type: 'string',
          enum: ['normal', 'canvas-lyrics', 'lyrics-only', 'cinema'],
        },
      },
    },
  },
];

export interface VyboToolExecutionEnv {
  req: Request;
  userId: string;
  language: AppLanguage;
  contextSummary?: VyboToolContextSummary;
  spotifyGateway?: SpotifyServerGateway;
  collectedActions: VyboClientAction[];
  collectedCards: VyboResultCard[];
  pendingClarification: VyboPendingClarification | null;
}

function buildSearchStringFromCriteria(
  criteria: VyboSearchCriteria,
  includeGenreAndYear: boolean
): string {
  const parts: string[] = [];
  if (criteria.query) parts.push(criteria.query);
  if (criteria.mood && !criteria.query) parts.push(criteria.mood);
  if (criteria.artist) parts.push(`artist:"${criteria.artist}"`);
  if (criteria.album && !criteria.query) parts.push(`album:"${criteria.album}"`);
  if (includeGenreAndYear && criteria.genre) {
    parts.push(`genre:"${criteria.genre}"`);
  } else if (criteria.genre && !criteria.query) {
    parts.push(criteria.genre);
  }
  if (includeGenreAndYear) {
    if (typeof criteria.year === 'number') {
      parts.push(`year:${criteria.year}`);
    } else if (
      typeof criteria.yearFrom === 'number' &&
      typeof criteria.yearTo === 'number'
    ) {
      parts.push(`year:${criteria.yearFrom}-${criteria.yearTo}`);
    } else if (typeof criteria.yearFrom === 'number') {
      parts.push(`year:${criteria.yearFrom}-2026`);
    } else if (typeof criteria.yearTo === 'number') {
      parts.push(`year:1950-${criteria.yearTo}`);
    }
  }
  return parts.join(' ').trim() || 'top hits';
}

async function resolveTracksFromIdsOrContext(
  args: {
    trackIds?: string[];
    useLastSearchResults?: boolean;
  },
  mem: VyboUserSessionMemory,
  userId: string
): Promise<Track[]> {
  const lib = await loadUserLibraryAndPlaylists(userId);
  const byId = new Map<string, Track>();
  for (const [id, tr] of mem.resolvedTracksById.entries()) byId.set(id, tr);
  for (const tr of lib.localTrackList) byId.set(tr.id, tr);
  for (const [id, tr] of Object.entries(lib.trackCache)) {
    if (tr?.id) byId.set(id, tr);
  }

  let requestedIds = Array.isArray(args.trackIds)
    ? args.trackIds.map((s) => String(s).trim()).filter(Boolean)
    : [];
  if (requestedIds.length === 0 && args.useLastSearchResults) {
    requestedIds = [...mem.lastTrackIds];
  }
  const out: Track[] = [];
  for (const id of requestedIds) {
    const tr = byId.get(id);
    if (tr) out.push(tr);
  }
  if (out.length === 0 && requestedIds.length > 0) {
    // Fallback: match against ratings table
    const { ratings } = await loadUserRankingsData(userId);
    for (const r of ratings) {
      const tr = ratingRecordToTrack(r, lib.trackCache);
      if (requestedIds.includes(tr.id) || requestedIds.includes(r.canonicalTrackKey)) {
        out.push(tr);
      }
    }
  }
  return deduplicateTracksCanonically(out);
}

function resolveCurrentTrackObject(env: VyboToolExecutionEnv): Track | null {
  const cur = env.contextSummary?.currentTrack;
  if (!cur?.id || !cur?.title) return null;
  return {
    id: cur.id,
    title: cur.title,
    artistId: '',
    artistName: cur.artist || 'Artist',
    albumId: '',
    albumTitle: cur.album || '',
    trackNumber: 1,
    duration: cur.duration || cur.durationSec || 0,
    artwork: cur.artwork || '',
    genre: '',
    sourceType: cur.sourceType === 'local' ? 'local' : 'spotify',
    sourceLabel: cur.sourceType === 'local' ? 'Local' : 'Spotify',
    spotifyId: cur.spotifyId || (cur.id.startsWith('sp-trk-') ? cur.id.slice(7) : undefined),
    spotifyUri:
      cur.spotifyId || cur.id.startsWith('sp-trk-')
        ? `spotify:track:${cur.spotifyId || cur.id.slice(7)}`
        : undefined,
    isrc: cur.isrc,
    releaseDate: cur.releaseDate,
    isPlayable: true,
    lyrics: null,
  };
}

export async function executeVyboToolCall(
  name: string,
  rawArgs: Record<string, unknown>,
  env: VyboToolExecutionEnv
): Promise<Record<string, unknown>> {
  const mem = getVyboUserSessionMemory(env.userId);
  const lang = env.language;

  try {
    switch (name) {
      case 'get_playback_and_context': {
        const spConnected = env.spotifyGateway
          ? await env.spotifyGateway.isConnected(env.req).catch(() => false)
          : Boolean(env.contextSummary?.spotifyAuthenticated);
        return {
          ok: true,
          spotifyConnected: spConnected,
          activeView: env.contextSummary?.activeView || 'home',
          isPlaying: Boolean(env.contextSummary?.isPlaying),
          shuffle: Boolean(env.contextSummary?.shuffle),
          repeat: env.contextSummary?.repeat || 'off',
          currentTrack: env.contextSummary?.currentTrack || null,
          queueSnapshot: env.contextSummary?.queueSnapshot || null,
          activePlaylistId:
            mem.activePlaylistId ||
            env.contextSummary?.conversationContext?.activePlaylistId ||
            null,
          activePlaylistName:
            mem.activePlaylistName ||
            env.contextSummary?.conversationContext?.activePlaylistName ||
            null,
          lastCriteria:
            mem.lastCriteria ||
            env.contextSummary?.conversationContext?.lastCriteria ||
            null,
          lastSearchTracksCount: mem.lastTrackIds.length,
          lastSearchTracks: mem.lastTrackIds
            .slice(0, 15)
            .map((id) => mem.resolvedTracksById.get(id))
            .filter((t): t is Track => Boolean(t))
            .map((t) => summarizeTrackForAi(t)),
        };
      }

      case 'search_tracks': {
        const criteria: VyboSearchCriteria = {
          query: typeof rawArgs.query === 'string' ? rawArgs.query.trim() : undefined,
          artist: typeof rawArgs.artist === 'string' ? rawArgs.artist.trim() : undefined,
          album: typeof rawArgs.album === 'string' ? rawArgs.album.trim() : undefined,
          genre: typeof rawArgs.genre === 'string' ? rawArgs.genre.trim() : undefined,
          mood: typeof rawArgs.mood === 'string' ? rawArgs.mood.trim() : undefined,
          year: typeof rawArgs.year === 'number' ? Math.trunc(rawArgs.year) : undefined,
          yearFrom:
            typeof rawArgs.yearFrom === 'number'
              ? Math.trunc(rawArgs.yearFrom)
              : undefined,
          yearTo:
            typeof rawArgs.yearTo === 'number' ? Math.trunc(rawArgs.yearTo) : undefined,
          minRating:
            typeof rawArgs.minRating === 'number' ? rawArgs.minRating : undefined,
          maxRating:
            typeof rawArgs.maxRating === 'number' ? rawArgs.maxRating : undefined,
          source:
            typeof rawArgs.source === 'string'
              ? (rawArgs.source as VyboSearchCriteria['source'])
              : 'any',
          excludeSaved: rawArgs.excludeSaved === true,
          notListenedSinceDays:
            typeof rawArgs.notListenedSinceDays === 'number'
              ? Math.max(1, Math.trunc(rawArgs.notListenedSinceDays))
              : undefined,
          sortBy:
            typeof rawArgs.sortBy === 'string'
              ? (rawArgs.sortBy as VyboSearchCriteria['sortBy'])
              : 'relevance',
          limit:
            typeof rawArgs.limit === 'number'
              ? Math.max(1, Math.min(50, Math.round(rawArgs.limit)))
              : 20,
        };

        const [lib, rankingsData, listeningStats] = await Promise.all([
          loadUserLibraryAndPlaylists(env.userId),
          loadUserRankingsData(env.userId),
          loadUserListeningStats(env.userId),
        ]);

        const ratingMapByKey = new Map<string, TrackRatingRecord>();
        for (const r of rankingsData.ratings) {
          ratingMapByKey.set(r.canonicalTrackKey, r);
          const tk = `${normalizeCompareText(r.trackTitle)}::${normalizeCompareText(r.artistName)}`;
          ratingMapByKey.set(tk, r);
        }

        const savedCanonKeys = new Set<string>();
        const registerSavedId = (tid: string) => {
          const cached =
            lib.trackCache[tid] ||
            lib.localTrackList.find((t) => t.id === tid);
          if (cached) {
            savedCanonKeys.add(buildCanonicalTrackDedupKey(cached));
            savedCanonKeys.add(
              `${normalizeCompareText(cached.title)}::${normalizeCompareText(cached.artistName)}`
            );
          } else {
            savedCanonKeys.add(tid);
          }
        };
        for (const fid of lib.favorites) registerSavedId(fid);
        for (const pl of lib.playlists) {
          for (const tid of pl.trackIds || []) registerSavedId(tid);
        }
        for (const lt of lib.localTrackList) {
          savedCanonKeys.add(buildCanonicalTrackDedupKey(lt));
        }

        const pool: Track[] = [];
        const needRatedOnly =
          criteria.source === 'rated' || typeof criteria.minRating === 'number';
        const needLibraryOnly = criteria.source === 'library';

        // 1. Add user's rated tracks
        if (
          criteria.source === 'any' ||
          criteria.source === 'rated' ||
          typeof criteria.minRating === 'number' ||
          typeof criteria.maxRating === 'number'
        ) {
          for (const r of rankingsData.ratings) {
            pool.push(ratingRecordToTrack(r, lib.trackCache));
          }
        }

        // 2. Add user's favorites & playlist tracks & local files
        if (
          criteria.source === 'any' ||
          criteria.source === 'library' ||
          criteria.source === 'local'
        ) {
          pool.push(...lib.localTrackList);
          for (const fid of lib.favorites) {
            const tr = lib.trackCache[fid];
            if (tr) pool.push(tr);
          }
          for (const pl of lib.playlists) {
            for (const tid of pl.trackIds || []) {
              const tr = lib.trackCache[tid];
              if (tr) pool.push(tr);
            }
          }
        }

        // 3. Query live Spotify catalog if needed
        let spConnected = false;
        let spLibraryLoaded = false;
        if (env.spotifyGateway && !needRatedOnly) {
          spConnected = await env.spotifyGateway.isConnected(env.req).catch(() => false);
          if (spConnected) {
            if (criteria.excludeSaved || needLibraryOnly) {
              const spLib = await env.spotifyGateway
                .getUserLibrary(env.req)
                .catch(() => null);
              if (spLib) {
                spLibraryLoaded = true;
                for (const st of spLib.savedTracks) {
                  savedCanonKeys.add(buildCanonicalTrackDedupKey(st));
                  savedCanonKeys.add(
                    `${normalizeCompareText(st.title)}::${normalizeCompareText(st.artistName)}`
                  );
                }
                if (needLibraryOnly) {
                  pool.push(...spLib.savedTracks, ...spLib.topTracks);
                }
              }
            }

            if (!needLibraryOnly && criteria.source !== 'local') {
              const queries: string[] = [];
              const primaryQ = buildSearchStringFromCriteria(criteria, true);
              queries.push(primaryQ);
              if (criteria.genre || criteria.year || criteria.yearFrom) {
                const relaxedQ = buildSearchStringFromCriteria(criteria, false);
                if (relaxedQ && relaxedQ !== primaryQ) queries.push(relaxedQ);
              }
              if (criteria.artist && !criteria.album && !criteria.query) {
                const artistsFound = await env.spotifyGateway
                  .searchArtists(env.req, criteria.artist, 3)
                  .catch(() => []);
                const bestArtist = artistsFound.find(
                  (a) =>
                    normalizeCompareText(a.name) ===
                      normalizeCompareText(criteria.artist) ||
                    normalizeCompareText(a.name).includes(
                      normalizeCompareText(criteria.artist)
                    )
                );
                if (bestArtist) {
                  const cat = await env.spotifyGateway
                    .getArtistCatalogTracks(env.req, bestArtist.id, { limit: 60 })
                    .catch(() => null);
                  if (cat?.tracks) pool.push(...cat.tracks);
                }
              }
              if (criteria.album) {
                const albumsFound = await env.spotifyGateway
                  .searchAlbums(
                    env.req,
                    [criteria.album, criteria.artist].filter(Boolean).join(' '),
                    3
                  )
                  .catch(() => []);
                if (albumsFound[0]) {
                  const albData = await env.spotifyGateway
                    .getAlbumTracks(env.req, albumsFound[0].id)
                    .catch(() => null);
                  if (albData?.tracks) pool.push(...albData.tracks);
                }
              }

              for (const qStr of queries.slice(0, 2)) {
                const [page1, page2] = await Promise.all([
                  env.spotifyGateway
                    .searchTracks(env.req, { query: qStr, limit: 50, offset: 0 })
                    .catch(() => []),
                  (criteria.limit || 20) > 15 ||
                  criteria.yearFrom ||
                  criteria.year ||
                  criteria.excludeSaved
                    ? env.spotifyGateway
                        .searchTracks(env.req, { query: qStr, limit: 50, offset: 50 })
                        .catch(() => [])
                    : Promise.resolve([]),
                ]);
                pool.push(...page1, ...page2);
              }
            }
          }
        }
        void spLibraryLoaded;

        const deduped = deduplicateTracksCanonically(pool);
        const filteredWithMeta = deduped
          .map((track) => {
            const evalRes = matchTrackFilter(
              track,
              criteria,
              ratingMapByKey,
              savedCanonKeys,
              listeningStats
            );
            return {
              track,
              ...evalRes,
              playCount:
                listeningStats.playCountByTrackId.get(track.id) || 0,
            };
          })
          .filter((item) => item.matches);

        // Sort strictly according to criteria.sortBy
        if (criteria.sortBy === 'rating') {
          filteredWithMeta.sort(
            (a, b) => (b.ratingScore ?? -1) - (a.ratingScore ?? -1)
          );
        } else if (criteria.sortBy === 'popularity') {
          filteredWithMeta.sort(
            (a, b) => (b.track.popularity ?? 0) - (a.track.popularity ?? 0)
          );
        } else if (criteria.sortBy === 'release_date') {
          filteredWithMeta.sort((a, b) =>
            (b.track.releaseDate || '').localeCompare(a.track.releaseDate || '')
          );
        } else if (criteria.sortBy === 'least_recent') {
          filteredWithMeta.sort(
            (a, b) => (a.lastPlayedAt ?? 0) - (b.lastPlayedAt ?? 0)
          );
        } else if (criteria.sortBy === 'random') {
          filteredWithMeta.sort(() => Math.random() - 0.5);
        } else if (criteria.query || criteria.mood || criteria.genre) {
          // Relevance + rating/popularity boost
          const qNorm = normalizeCompareText(
            criteria.query || criteria.mood || criteria.genre || ''
          );
          filteredWithMeta.sort((a, b) => {
            const aHit = normalizeCompareText(
              `${a.track.title} ${a.track.artistName} ${a.track.genre || ''}`
            ).includes(qNorm)
              ? 20
              : 0;
            const bHit = normalizeCompareText(
              `${b.track.title} ${b.track.artistName} ${b.track.genre || ''}`
            ).includes(qNorm)
              ? 20
              : 0;
            const aScore = aHit + (a.ratingScore ?? 0) + (a.track.popularity ?? 0) * 0.1;
            const bScore = bHit + (b.ratingScore ?? 0) + (b.track.popularity ?? 0) * 0.1;
            return bScore - aScore;
          });
        }

        const limit = criteria.limit || 20;
        const finalSlice = filteredWithMeta.slice(0, limit);
        const tracks = finalSlice.map((s) => s.track);

        cacheTracksInSession(mem, tracks);
        mem.lastCriteria = criteria;
        mem.lastTrackIds = tracks.map((t) => t.id);

        return {
          ok: true,
          spotifyConnected: spConnected,
          totalMatched: filteredWithMeta.length,
          returnedCount: tracks.length,
          criteria,
          tracks: finalSlice.map((item) =>
            summarizeTrackForAi(item.track, {
              ratingScore: item.ratingScore,
              playCount: item.playCount,
              lastPlayedAt: item.lastPlayedAt,
              isSaved: item.isSaved,
            })
          ),
        };
      }

      case 'play_tracks': {
        let tracksToPlay = await resolveTracksFromIdsOrContext(
          {
            trackIds: Array.isArray(rawArgs.trackIds)
              ? (rawArgs.trackIds as string[])
              : undefined,
            useLastSearchResults: rawArgs.useLastSearchResults !== false,
          },
          mem,
          env.userId
        );

        if (
          tracksToPlay.length === 0 &&
          typeof rawArgs.playlistName === 'string' &&
          rawArgs.playlistName.trim()
        ) {
          const lib = await loadUserLibraryAndPlaylists(env.userId);
          const plRes = resolvePlaylistByNameOrId(
            lib.playlists,
            null,
            rawArgs.playlistName,
            mem.activePlaylistId
          );
          if (plRes.match) {
            tracksToPlay = plRes.match.trackIds
              .map((tid) => lib.trackCache[tid] || lib.localTrackList.find((t) => t.id === tid))
              .filter((t): t is Track => Boolean(t));
          }
        }

        if (tracksToPlay.length === 0) {
          return {
            ok: false,
            error: 'NO_PLAYABLE_TRACKS',
            message:
              'No verified tracks matched to play. Try searching tracks first.',
          };
        }

        const shuffle = rawArgs.shuffle === true;
        const label =
          typeof rawArgs.contextLabel === 'string'
            ? rawArgs.contextLabel.trim()
            : undefined;

        cacheTracksInSession(mem, tracksToPlay);
        mem.lastTrackIds = tracksToPlay.map((t) => t.id);

        env.collectedActions.push({
          type: 'play_tracks',
          tracks: tracksToPlay,
          startIndex: 0,
          shuffle,
          contextLabel: label || null,
        });

        for (const t of tracksToPlay.slice(0, 6)) {
          env.collectedCards.push({
            kind: 'track',
            id: `trk-${t.id}`,
            title: t.title,
            subtitle: t.artistName,
            albumTitle: t.albumTitle,
            artwork: t.officialArtwork || t.artwork,
            sourceLabel:
              t.sourceLabel || (t.sourceType === 'local' ? 'Local' : 'Spotify'),
            track: t,
            trackId: t.id,
          });
        }

        return {
          ok: true,
          startedCount: tracksToPlay.length,
          shuffle,
          tracks: tracksToPlay.slice(0, 10).map((t) => summarizeTrackForAi(t)),
        };
      }

      case 'queue_manage': {
        const action = String(rawArgs.action || 'inspect') as
          | 'inspect'
          | 'add'
          | 'play_next'
          | 'remove'
          | 'reorder'
          | 'clear'
          | 'shuffle'
          | 'replace';
        const qSnap = env.contextSummary?.queueSnapshot;

        if (action === 'inspect') {
          return {
            ok: true,
            currentTrack: env.contextSummary?.currentTrack || null,
            manualQueue: qSnap?.manualQueue || [],
            upcomingQueue: qSnap?.upcomingQueue || [],
            totalQueuedCount: qSnap?.totalCount || 0,
          };
        }

        if (action === 'clear') {
          env.collectedActions.push({ type: 'queue_manage', mode: 'clear' });
          return {
            ok: true,
            cleared: true,
            previousCount: qSnap?.totalCount || 0,
          };
        }

        if (action === 'shuffle') {
          env.collectedActions.push({ type: 'queue_manage', mode: 'shuffle' });
          return {
            ok: true,
            shuffled: true,
            queuedCount: qSnap?.totalCount || 0,
          };
        }

        if (action === 'reorder') {
          const fromPos = Number(rawArgs.fromPosition);
          const toPos = Number(rawArgs.toPosition);
          if (!Number.isInteger(fromPos) || !Number.isInteger(toPos) || fromPos < 1 || toPos < 1) {
            return {
              ok: false,
              error: 'INVALID_POSITIONS',
              message: 'Provide valid 1-based queue positions fromPosition and toPosition.',
            };
          }
          env.collectedActions.push({
            type: 'queue_manage',
            mode: 'reorder',
            fromIndex: fromPos - 1,
            toIndex: toPos - 1,
          });
          return { ok: true, movedFrom: fromPos, movedTo: toPos };
        }

        if (action === 'remove') {
          const indices = Array.isArray(rawArgs.indices)
            ? rawArgs.indices
                .map((n) => Number(n) - 1)
                .filter((n) => Number.isInteger(n) && n >= 0)
            : [];
          const targetIds = Array.isArray(rawArgs.trackIds)
            ? rawArgs.trackIds.map((s) => String(s))
            : [];
          if (typeof rawArgs.trackQuery === 'string' && rawArgs.trackQuery.trim() && qSnap) {
            const needle = normalizeCompareText(rawArgs.trackQuery);
            for (const item of [...qSnap.manualQueue, ...qSnap.upcomingQueue]) {
              const hay = normalizeCompareText(`${item.title} ${item.artistName}`);
              if (hay.includes(needle) || needle.includes(normalizeCompareText(item.title))) {
                targetIds.push(item.trackId);
              }
            }
          }
          if (indices.length === 0 && targetIds.length === 0) {
            return {
              ok: false,
              error: 'NO_QUEUE_MATCH',
              message: 'Could not identify which track or position to remove from queue.',
              queueSnapshot: qSnap || null,
            };
          }
          env.collectedActions.push({
            type: 'queue_manage',
            mode: 'remove',
            indices,
            targetIds,
          });
          return {
            ok: true,
            removedTrackIds: targetIds,
            removedIndices: indices.map((i) => i + 1),
          };
        }

        // add, play_next, or replace
        let resolvedTracks = await resolveTracksFromIdsOrContext(
          {
            trackIds: Array.isArray(rawArgs.trackIds)
              ? (rawArgs.trackIds as string[])
              : undefined,
            useLastSearchResults: rawArgs.useLastSearchResults === true,
          },
          mem,
          env.userId
        );

        if (
          resolvedTracks.length === 0 &&
          typeof rawArgs.playlistName === 'string' &&
          rawArgs.playlistName.trim()
        ) {
          const lib = await loadUserLibraryAndPlaylists(env.userId);
          const plRes = resolvePlaylistByNameOrId(
            lib.playlists,
            null,
            rawArgs.playlistName,
            mem.activePlaylistId
          );
          if (plRes.match) {
            resolvedTracks = plRes.match.trackIds
              .map((tid) => lib.trackCache[tid] || lib.localTrackList.find((t) => t.id === tid))
              .filter((t): t is Track => Boolean(t));
          }
        }

        if (
          resolvedTracks.length === 0 &&
          typeof rawArgs.albumQuery === 'string' &&
          rawArgs.albumQuery.trim() &&
          env.spotifyGateway
        ) {
          const albums = await env.spotifyGateway
            .searchAlbums(env.req, rawArgs.albumQuery.trim(), 3)
            .catch(() => []);
          if (albums[0]) {
            const albData = await env.spotifyGateway
              .getAlbumTracks(env.req, albums[0].id)
              .catch(() => null);
            if (albData?.tracks) resolvedTracks = albData.tracks;
          }
        }

        if (
          resolvedTracks.length === 0 &&
          typeof rawArgs.trackQuery === 'string' &&
          rawArgs.trackQuery.trim()
        ) {
          const lib = await loadUserLibraryAndPlaylists(env.userId);
          const needle = normalizeCompareText(rawArgs.trackQuery);
          for (const lt of lib.localTrackList) {
            if (normalizeCompareText(`${lt.title} ${lt.artistName}`).includes(needle)) {
              resolvedTracks.push(lt);
            }
          }
          if (resolvedTracks.length === 0 && env.spotifyGateway) {
            const sp = await env.spotifyGateway
              .searchTracks(env.req, { query: rawArgs.trackQuery.trim(), limit: 5 })
              .catch(() => []);
            if (sp[0]) resolvedTracks.push(sp[0]);
          }
        }

        if (resolvedTracks.length === 0) {
          return {
            ok: false,
            error: 'NO_TRACKS_FOUND',
            message: 'No verified tracks found for queue operation.',
          };
        }

        cacheTracksInSession(mem, resolvedTracks);
        env.collectedActions.push({
          type: 'queue_manage',
          mode: action,
          tracks: resolvedTracks,
          openQueue: rawArgs.openQueueDrawer === true,
        });

        return {
          ok: true,
          mode: action,
          affectedCount: resolvedTracks.length,
          tracks: resolvedTracks.slice(0, 10).map((t) => summarizeTrackForAi(t)),
        };
      }

      case 'get_user_playlists': {
        const lib = await loadUserLibraryAndPlaylists(env.userId);
        let spotifyPlaylists: Array<{
          id: string;
          title: string;
          totalTracks: number;
          canEdit: boolean;
        }> = [];
        if (env.spotifyGateway) {
          const connected = await env.spotifyGateway
            .isConnected(env.req)
            .catch(() => false);
          if (connected) {
            const spLib = await env.spotifyGateway
              .getUserLibrary(env.req)
              .catch(() => null);
            if (spLib) {
              spotifyPlaylists = spLib.playlists.map((p) => ({
                id: p.id,
                title: p.title,
                totalTracks: p.trackCount,
                canEdit: Boolean(p.canEdit ?? p.ownerId),
              }));
            }
          }
        }

        if (typeof rawArgs.playlistName === 'string' && rawArgs.playlistName.trim()) {
          const resPl = resolvePlaylistByNameOrId(
            lib.playlists,
            null,
            rawArgs.playlistName,
            mem.activePlaylistId
          );
          if (resPl.match) {
            const tracks = resPl.match.trackIds
              .map(
                (tid) =>
                  lib.trackCache[tid] ||
                  lib.localTrackList.find((t) => t.id === tid)
              )
              .filter((t): t is Track => Boolean(t));
            mem.activePlaylistId = resPl.match.id;
            mem.activePlaylistName = resPl.match.name;
            cacheTracksInSession(mem, tracks);
            return {
              ok: true,
              playlist: {
                id: resPl.match.id,
                name: resPl.match.name,
                description: resPl.match.description,
                trackCount: resPl.match.trackIds.length,
                tracks: tracks.slice(0, 40).map((t) => summarizeTrackForAi(t)),
              },
            };
          }
        }

        return {
          ok: true,
          vybePlaylists: lib.playlists.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            trackCount: p.trackIds.length,
            artwork: p.customArtwork ?? null,
          })),
          spotifyPlaylists,
        };
      }

      case 'create_playlist': {
        const name = String(rawArgs.name || '').trim().slice(0, 120);
        if (!name) {
          return {
            ok: false,
            error: 'INVALID_NAME',
            message: 'Playlist name is required.',
          };
        }
        const description =
          typeof rawArgs.description === 'string'
            ? rawArgs.description.trim().slice(0, 300)
            : '';
        const target = rawArgs.target === 'spotify' ? 'spotify' : 'vybe';
        const allowDuplicates = rawArgs.allowDuplicates === true;

        const initialTracks = await resolveTracksFromIdsOrContext(
          {
            trackIds: Array.isArray(rawArgs.trackIds)
              ? (rawArgs.trackIds as string[])
              : undefined,
            useLastSearchResults: rawArgs.useLastSearchResults !== false,
          },
          mem,
          env.userId
        );

        const finalTracks = allowDuplicates
          ? initialTracks
          : deduplicateTracksCanonically(initialTracks);

        if (target === 'spotify' && env.spotifyGateway) {
          const connected = await env.spotifyGateway
            .isConnected(env.req)
            .catch(() => false);
          if (!connected) {
            return {
              ok: false,
              error: 'SPOTIFY_UNAUTHENTICATED',
              message: 'Connect Spotify first to create a Spotify playlist.',
            };
          }
          const created = await env.spotifyGateway.createPlaylist(
            env.req,
            name,
            description,
            false
          );
          const uris = finalTracks
            .map(
              (t) =>
                t.spotifyUri ||
                (t.spotifyId ? `spotify:track:${t.spotifyId}` : '')
            )
            .filter((u) => /^spotify:track:[A-Za-z0-9]{10,40}$/.test(u));
          if (uris.length > 0) {
            await env.spotifyGateway.addTracksToPlaylist(
              env.req,
              created.id,
              uris.slice(0, 100)
            );
          }
          mem.activePlaylistId = created.id;
          mem.activePlaylistName = created.title;
          env.collectedCards.push({
            kind: 'playlist',
            id: created.id,
            title: created.title,
            subtitle: `${uris.length} ${lang === 'es' ? 'canciones en Spotify' : 'tracks on Spotify'}`,
            artwork: created.artwork || finalTracks[0]?.artwork,
            playlistId: created.id,
            isSpotifyPlaylist: true,
          });
          return {
            ok: true,
            createdPlaylist: {
              id: created.id,
              name: created.title,
              target: 'spotify',
              trackCount: uris.length,
            },
          };
        }

        // Persist VYBE playlist atomically in PostgreSQL/SQLite
        const playlistId = `pl-${crypto.randomUUID().slice(0, 12)}`;
        const now = Date.now();
        const savedState = await savePlaylistsAtomically(
          env.userId,
          ({ playlists }) => {
            const newPlaylist: Playlist = {
              id: playlistId,
              name,
              description,
              customArtwork:
                finalTracks[0]?.officialArtwork ||
                finalTracks[0]?.artwork ||
                null,
              trackIds: finalTracks.map((t) => t.id),
              createdAt: now,
              updatedAt: now,
            };
            return {
              playlists: [newPlaylist, ...playlists],
              newTracks: finalTracks,
            };
          }
        );

        mem.activePlaylistId = playlistId;
        mem.activePlaylistName = name;
        cacheTracksInSession(mem, finalTracks);

        env.collectedActions.push({
          type: 'apply_playlist_sync',
          playlists: savedState.playlists,
          trackCache: savedState.trackCache,
          stateVersion: savedState.stateVersion,
        });

        env.collectedCards.push({
          kind: 'playlist',
          id: playlistId,
          title: name,
          subtitle: `${finalTracks.length} ${lang === 'es' ? 'canciones' : 'tracks'}`,
          artwork: finalTracks[0]?.officialArtwork || finalTracks[0]?.artwork,
          playlistId,
          tracks: finalTracks,
        });

        return {
          ok: true,
          createdPlaylist: {
            id: playlistId,
            name,
            description,
            trackCount: finalTracks.length,
            stateVersion: savedState.stateVersion,
            tracks: finalTracks.slice(0, 15).map((t) => summarizeTrackForAi(t)),
          },
        };
      }

      case 'update_playlist_tracks': {
        const operation = String(rawArgs.operation || 'add') as
          | 'add'
          | 'remove'
          | 'move'
          | 'copy';
        const allowDuplicates = rawArgs.allowDuplicates === true;
        const confirmed = rawArgs.confirmed === true;

        const lib = await loadUserLibraryAndPlaylists(env.userId);
        const targetLookup = resolvePlaylistByNameOrId(
          lib.playlists,
          typeof rawArgs.playlistId === 'string' ? rawArgs.playlistId : null,
          typeof rawArgs.playlistName === 'string' ? rawArgs.playlistName : null,
          mem.activePlaylistId ||
            env.contextSummary?.conversationContext?.activePlaylistId ||
            env.contextSummary?.conversationContext?.lastPlaylistId ||
            null
        );

        // Check Spotify playlist fallback if not in VYBE local playlists
        if (
          !targetLookup.match &&
          targetLookup.ambiguous.length === 0 &&
          typeof rawArgs.playlistId === 'string' &&
          rawArgs.playlistId.startsWith('sp-pl-') &&
          env.spotifyGateway
        ) {
          const spPl = await env.spotifyGateway
            .getPlaylist(env.req, rawArgs.playlistId)
            .catch(() => null);
          if (spPl && spPl.canEdit) {
            if (operation === 'add') {
              const tracksToAdd = await resolveTracksFromIdsOrContext(
                {
                  trackIds: Array.isArray(rawArgs.trackIds)
                    ? (rawArgs.trackIds as string[])
                    : undefined,
                  useLastSearchResults: rawArgs.useLastSearchResults === true,
                },
                mem,
                env.userId
              );
              const uris = tracksToAdd
                .map(
                  (t) =>
                    t.spotifyUri ||
                    (t.spotifyId ? `spotify:track:${t.spotifyId}` : '')
                )
                .filter((u) => /^spotify:track:[A-Za-z0-9]{10,40}$/.test(u));
              if (uris.length > 0) {
                await env.spotifyGateway.addTracksToPlaylist(
                  env.req,
                  spPl.id,
                  uris
                );
                return {
                  ok: true,
                  target: 'spotify',
                  playlistId: spPl.id,
                  playlistName: spPl.title,
                  addedCount: uris.length,
                };
              }
            }
          }
        }

        if (targetLookup.ambiguous.length > 1) {
          return {
            ok: false,
            error: 'AMBIGUOUS_PLAYLIST',
            candidates: targetLookup.ambiguous.map((p) => ({
              id: p.id,
              name: p.name,
              trackCount: p.trackIds.length,
            })),
            message: 'Multiple playlists matched that name. Ask user which one.',
          };
        }

        const playlist = targetLookup.match;
        if (!playlist) {
          return {
            ok: false,
            error: 'PLAYLIST_NOT_FOUND',
            availablePlaylists: lib.playlists.map((p) => p.name),
            message: 'Could not find that playlist in user library.',
          };
        }

        mem.activePlaylistId = playlist.id;
        mem.activePlaylistName = playlist.name;

        const currentTrackObj = resolveCurrentTrackObject(env);

        if (operation === 'add') {
          let incoming: Track[] = [];
          if (rawArgs.useCurrentTrack === true && currentTrackObj) {
            incoming = [currentTrackObj];
          } else {
            incoming = await resolveTracksFromIdsOrContext(
              {
                trackIds: Array.isArray(rawArgs.trackIds)
                  ? (rawArgs.trackIds as string[])
                  : undefined,
                useLastSearchResults: rawArgs.useLastSearchResults === true,
              },
              mem,
              env.userId
            );
          }

          if (
            incoming.length === 0 &&
            typeof rawArgs.trackQuery === 'string' &&
            rawArgs.trackQuery.trim()
          ) {
            const needle = normalizeCompareText(rawArgs.trackQuery);
            for (const lt of lib.localTrackList) {
              if (
                normalizeCompareText(`${lt.title} ${lt.artistName}`).includes(
                  needle
                )
              ) {
                incoming.push(lt);
                break;
              }
            }
            if (incoming.length === 0 && env.spotifyGateway) {
              const sp = await env.spotifyGateway
                .searchTracks(env.req, {
                  query: rawArgs.trackQuery.trim(),
                  limit: 5,
                })
                .catch(() => []);
              if (sp[0]) incoming.push(sp[0]);
            }
          }

          if (incoming.length === 0) {
            return {
              ok: false,
              error: 'NO_TRACKS_TO_ADD',
              message: 'No tracks resolved to add to the playlist.',
            };
          }

          let addedCount = 0;
          let skippedDuplicates = 0;
          const savedState = await savePlaylistsAtomically(
            env.userId,
            ({ playlists, trackCache }) => {
              const existingCanonSet = new Set<string>();
              const nextPlaylists = playlists.map((p) => {
                if (p.id !== playlist.id) return p;
                for (const tid of p.trackIds) {
                  existingCanonSet.add(tid);
                  const cached = trackCache[tid] || lib.localTrackList.find((t) => t.id === tid);
                  if (cached) {
                    existingCanonSet.add(buildCanonicalTrackDedupKey(cached));
                    const cachedIsrc = normalizeTrackIsrcKey(cached.isrc);
                    if (cachedIsrc) existingCanonSet.add(cachedIsrc);
                    existingCanonSet.add(
                      `${normalizeCompareText(cached.title)}::${normalizeCompareText(cached.artistName)}`
                    );
                  }
                }
                const nextTrackIds = [...p.trackIds];
                for (const tr of incoming) {
                  const ck = buildCanonicalTrackDedupKey(tr);
                  const isrcKey = normalizeTrackIsrcKey(tr.isrc);
                  const tk = `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`;
                  if (
                    !allowDuplicates &&
                    (existingCanonSet.has(tr.id) ||
                      existingCanonSet.has(ck) ||
                      (isrcKey && existingCanonSet.has(isrcKey)) ||
                      existingCanonSet.has(tk))
                  ) {
                    skippedDuplicates += 1;
                    continue;
                  }
                  existingCanonSet.add(tr.id);
                  existingCanonSet.add(ck);
                  if (isrcKey) existingCanonSet.add(isrcKey);
                  existingCanonSet.add(tk);
                  nextTrackIds.push(tr.id);
                  addedCount += 1;
                }
                return {
                  ...p,
                  trackIds: nextTrackIds,
                  customArtwork:
                    p.customArtwork ||
                    incoming[0]?.officialArtwork ||
                    incoming[0]?.artwork ||
                    null,
                  updatedAt: Date.now(),
                };
              });
              return { playlists: nextPlaylists, newTracks: incoming };
            }
          );

          cacheTracksInSession(mem, incoming);
          env.collectedActions.push({
            type: 'apply_playlist_sync',
            playlists: savedState.playlists,
            trackCache: savedState.trackCache,
            stateVersion: savedState.stateVersion,
          });
          const updatedPl = savedState.playlists.find((p) => p.id === playlist.id)!;
          env.collectedCards.push({
            kind: 'playlist',
            id: updatedPl.id,
            title: updatedPl.name,
            subtitle: `${updatedPl.trackIds.length} ${lang === 'es' ? 'canciones' : 'tracks'}`,
            artwork: updatedPl.customArtwork || undefined,
            playlistId: updatedPl.id,
          });

          return {
            ok: true,
            operation: 'add',
            playlistId: updatedPl.id,
            playlistName: updatedPl.name,
            addedCount,
            skippedDuplicates,
            totalTracksAfter: updatedPl.trackIds.length,
            stateVersion: savedState.stateVersion,
          };
        }

        if (operation === 'remove') {
          const resolveCachedTrack = (tid: string): Track | undefined =>
            lib.trackCache[tid] ||
            mem.resolvedTracksById.get(tid) ||
            lib.localTrackList.find((t) => t.id === tid);

          const removeSaved = rawArgs.removeSaved === true;
          const removeDuplicates = rawArgs.removeDuplicates === true;
          const removeIds = new Set<string>(
            Array.isArray(rawArgs.trackIds)
              ? rawArgs.trackIds.map((s) => String(s))
              : []
          );
          if (rawArgs.useCurrentTrack === true && currentTrackObj) {
            removeIds.add(currentTrackObj.id);
          }

          const savedCanonSet = new Set<string>();
          if (removeSaved) {
            for (const fid of lib.favorites) {
              savedCanonSet.add(fid);
              const tr = resolveCachedTrack(fid);
              if (tr) {
                savedCanonSet.add(buildCanonicalTrackDedupKey(tr));
                savedCanonSet.add(
                  `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`
                );
              }
            }
            for (const pl of lib.playlists) {
              if (pl.id === playlist.id) continue;
              for (const tid of pl.trackIds) {
                savedCanonSet.add(tid);
                const tr = resolveCachedTrack(tid);
                if (tr) {
                  savedCanonSet.add(buildCanonicalTrackDedupKey(tr));
                  savedCanonSet.add(
                    `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`
                  );
                }
              }
            }
            if (env.spotifyGateway) {
              const connected = await env.spotifyGateway
                .isConnected(env.req)
                .catch(() => false);
              if (connected) {
                const spLib = await env.spotifyGateway
                  .getUserLibrary(env.req)
                  .catch(() => null);
                for (const st of spLib?.savedTracks || []) {
                  savedCanonSet.add(st.id);
                  savedCanonSet.add(buildCanonicalTrackDedupKey(st));
                  savedCanonSet.add(
                    `${normalizeCompareText(st.title)}::${normalizeCompareText(st.artistName)}`
                  );
                }
              }
            }
          }

          const queryNeedle =
            typeof rawArgs.trackQuery === 'string'
              ? normalizeCompareText(rawArgs.trackQuery)
              : '';

          const seenCanonInPl = new Set<string>();
          const indicesToRemove = new Set<number>();

          playlist.trackIds.forEach((tid, idx) => {
            const tr = resolveCachedTrack(tid);
            const ck = tr ? buildCanonicalTrackDedupKey(tr) : tid;
            const isrcKey = tr ? normalizeTrackIsrcKey(tr.isrc) : '';
            const tk = tr
              ? `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`
              : '';

            if (removeIds.has(tid)) {
              indicesToRemove.add(idx);
              return;
            }
            if (queryNeedle && tr) {
              const hay = normalizeCompareText(`${tr.title} ${tr.artistName}`);
              if (hay.includes(queryNeedle)) {
                indicesToRemove.add(idx);
                return;
              }
            }
            if (
              removeSaved &&
              (savedCanonSet.has(tid) ||
                savedCanonSet.has(ck) ||
                (isrcKey && savedCanonSet.has(isrcKey)) ||
                (tk && savedCanonSet.has(tk)))
            ) {
              indicesToRemove.add(idx);
              return;
            }
            if (removeDuplicates) {
              if (
                seenCanonInPl.has(ck) ||
                (isrcKey && seenCanonInPl.has(isrcKey)) ||
                (tk && seenCanonInPl.has(tk))
              ) {
                indicesToRemove.add(idx);
                return;
              }
              seenCanonInPl.add(ck);
              if (isrcKey) seenCanonInPl.add(isrcKey);
              if (tk) seenCanonInPl.add(tk);
            }
          });

          if (indicesToRemove.size === 0) {
            return {
              ok: true,
              operation: 'remove',
              playlistId: playlist.id,
              playlistName: playlist.name,
              removedCount: 0,
              totalTracksAfter: playlist.trackIds.length,
              message: 'No matching tracks needed to be removed.',
            };
          }

          // Require explicit confirmation before bulk removal (> 3 tracks) unless user already confirmed
          if (indicesToRemove.size > 3 && !confirmed && !removeDuplicates) {
            const confirmMsg =
              lang === 'es'
                ? `Voy a quitar ${indicesToRemove.size} canciones de «${playlist.name}». ¿Confirmas que quieres continuar?`
                : `I'm ready to remove ${indicesToRemove.size} tracks from "${playlist.name}". Should I proceed?`;
            env.pendingClarification = {
              kind: 'confirm_action',
              prompt: confirmMsg,
              options: [
                {
                  id: 'confirm-remove-yes',
                  label: lang === 'es' ? 'Sí, quitarlas' : 'Yes, remove them',
                  itemType: 'action',
                  payload: {
                    confirmUtterance:
                      lang === 'es'
                        ? `Confirmo quitar esas ${indicesToRemove.size} canciones de ${playlist.name}`
                        : `Confirmed, remove those ${indicesToRemove.size} tracks from ${playlist.name}`,
                  },
                },
                {
                  id: 'confirm-remove-no',
                  label: lang === 'es' ? 'Cancelar' : 'Cancel',
                  itemType: 'action',
                  payload: { rejectRetry: true },
                },
              ],
            };
            return {
              ok: false,
              needsConfirmation: true,
              pendingRemoveCount: indicesToRemove.size,
              playlistName: playlist.name,
              message: confirmMsg,
            };
          }

          const savedState = await savePlaylistsAtomically(
            env.userId,
            ({ playlists }) => ({
              playlists: playlists.map((p) => {
                if (p.id !== playlist.id) return p;
                return {
                  ...p,
                  trackIds: p.trackIds.filter((_, idx) => !indicesToRemove.has(idx)),
                  updatedAt: Date.now(),
                };
              }),
              newTracks: [],
            })
          );

          env.collectedActions.push({
            type: 'apply_playlist_sync',
            playlists: savedState.playlists,
            trackCache: savedState.trackCache,
            stateVersion: savedState.stateVersion,
          });
          const updatedPl = savedState.playlists.find((p) => p.id === playlist.id)!;
          return {
            ok: true,
            operation: 'remove',
            playlistId: updatedPl.id,
            playlistName: updatedPl.name,
            removedCount: indicesToRemove.size,
            totalTracksAfter: updatedPl.trackIds.length,
            stateVersion: savedState.stateVersion,
          };
        }

        if (operation === 'move') {
          const fromPos = Number(rawArgs.fromPosition);
          const toPos = Number(rawArgs.toPosition);
          const fromIdx = fromPos - 1;
          const toIdx = toPos - 1;
          if (
            !Number.isInteger(fromIdx) ||
            !Number.isInteger(toIdx) ||
            fromIdx < 0 ||
            toIdx < 0 ||
            fromIdx >= playlist.trackIds.length ||
            toIdx >= playlist.trackIds.length
          ) {
            return {
              ok: false,
              error: 'INVALID_POSITIONS',
              message: 'Track positions out of playlist bounds.',
            };
          }
          const savedState = await savePlaylistsAtomically(
            env.userId,
            ({ playlists }) => ({
              playlists: playlists.map((p) => {
                if (p.id !== playlist.id) return p;
                const copy = [...p.trackIds];
                const [moved] = copy.splice(fromIdx, 1);
                copy.splice(toIdx, 0, moved);
                return { ...p, trackIds: copy, updatedAt: Date.now() };
              }),
              newTracks: [],
            })
          );
          env.collectedActions.push({
            type: 'apply_playlist_sync',
            playlists: savedState.playlists,
            trackCache: savedState.trackCache,
            stateVersion: savedState.stateVersion,
          });
          return {
            ok: true,
            operation: 'move',
            playlistName: playlist.name,
            fromPosition: fromPos,
            toPosition: toPos,
          };
        }

        if (operation === 'copy') {
          const destName = String(rawArgs.destinationPlaylistName || '').trim();
          const destLookup = resolvePlaylistByNameOrId(
            lib.playlists,
            null,
            destName,
            null
          );
          if (!destLookup.match) {
            return {
              ok: false,
              error: 'DEST_PLAYLIST_NOT_FOUND',
              message: `Could not find destination playlist "${destName}".`,
            };
          }
          const tracksToCopy = await resolveTracksFromIdsOrContext(
            {
              trackIds: Array.isArray(rawArgs.trackIds)
                ? (rawArgs.trackIds as string[])
                : undefined,
            },
            mem,
            env.userId
          );
          const fallbackIds =
            tracksToCopy.length > 0
              ? tracksToCopy.map((t) => t.id)
              : rawArgs.useCurrentTrack && currentTrackObj
                ? [currentTrackObj.id]
                : [];
          if (fallbackIds.length === 0) {
            return {
              ok: false,
              error: 'NO_TRACKS_TO_COPY',
              message: 'Specify tracks to copy to destination playlist.',
            };
          }
          let copiedCount = 0;
          const savedState = await savePlaylistsAtomically(
            env.userId,
            ({ playlists }) => ({
              playlists: playlists.map((p) => {
                if (p.id !== destLookup.match!.id) return p;
                const existingSet = new Set(p.trackIds);
                const nextIds = [...p.trackIds];
                for (const id of fallbackIds) {
                  if (!existingSet.has(id)) {
                    existingSet.add(id);
                    nextIds.push(id);
                    copiedCount += 1;
                  }
                }
                return { ...p, trackIds: nextIds, updatedAt: Date.now() };
              }),
              newTracks: tracksToCopy,
            })
          );
          env.collectedActions.push({
            type: 'apply_playlist_sync',
            playlists: savedState.playlists,
            trackCache: savedState.trackCache,
            stateVersion: savedState.stateVersion,
          });
          return {
            ok: true,
            operation: 'copy',
            destinationPlaylist: destLookup.match.name,
            copiedCount,
          };
        }

        return { ok: false, error: 'UNSUPPORTED_OP' };
      }

      case 'rename_playlist': {
        const newName = String(rawArgs.newName || '').trim().slice(0, 120);
        if (!newName) {
          return { ok: false, error: 'INVALID_NAME', message: 'New playlist name is required.' };
        }
        const lib = await loadUserLibraryAndPlaylists(env.userId);
        const targetLookup = resolvePlaylistByNameOrId(
          lib.playlists,
          typeof rawArgs.playlistId === 'string' ? rawArgs.playlistId : null,
          typeof rawArgs.playlistName === 'string' ? rawArgs.playlistName : null,
          mem.activePlaylistId ||
            env.contextSummary?.conversationContext?.activePlaylistId ||
            null
        );
        if (!targetLookup.match) {
          return {
            ok: false,
            error: 'PLAYLIST_NOT_FOUND',
            availablePlaylists: lib.playlists.map((p) => p.name),
          };
        }
        const oldName = targetLookup.match.name;
        const savedState = await savePlaylistsAtomically(
          env.userId,
          ({ playlists }) => ({
            playlists: playlists.map((p) =>
              p.id === targetLookup.match!.id
                ? {
                    ...p,
                    name: newName,
                    ...(typeof rawArgs.description === 'string'
                      ? { description: rawArgs.description.trim().slice(0, 300) }
                      : {}),
                    updatedAt: Date.now(),
                  }
                : p
            ),
            newTracks: [],
          })
        );
        mem.activePlaylistId = targetLookup.match.id;
        mem.activePlaylistName = newName;
        env.collectedActions.push({
          type: 'apply_playlist_sync',
          playlists: savedState.playlists,
          trackCache: savedState.trackCache,
          stateVersion: savedState.stateVersion,
        });
        return {
          ok: true,
          playlistId: targetLookup.match.id,
          oldName,
          newName,
          stateVersion: savedState.stateVersion,
        };
      }

      case 'merge_playlists': {
        const sourceNames = Array.isArray(rawArgs.sourcePlaylistNames)
          ? rawArgs.sourcePlaylistNames.map((s) => String(s).trim()).filter(Boolean)
          : [];
        const targetName = String(rawArgs.targetPlaylistName || '').trim().slice(0, 120);
        const allowDuplicates = rawArgs.allowDuplicates === true;
        if (sourceNames.length < 2 || !targetName) {
          return {
            ok: false,
            error: 'INVALID_ARGS',
            message: 'Provide at least 2 source playlists and a target playlist name.',
          };
        }

        const lib = await loadUserLibraryAndPlaylists(env.userId);
        const matchedSources: Playlist[] = [];
        for (const sn of sourceNames) {
          const resPl = resolvePlaylistByNameOrId(lib.playlists, null, sn, null);
          if (resPl.match) matchedSources.push(resPl.match);
        }
        if (matchedSources.length < 2) {
          return {
            ok: false,
            error: 'PLAYLIST_NOT_FOUND',
            availablePlaylists: lib.playlists.map((p) => p.name),
          };
        }

        const mergedTrackIds: string[] = [];
        const seenCanon = new Set<string>();
        const newTracks: Track[] = [];
        for (const pl of matchedSources) {
          for (const tid of pl.trackIds) {
            const tr =
              lib.trackCache[tid] ||
              lib.localTrackList.find((t) => t.id === tid);
            const ck = tr ? buildCanonicalTrackDedupKey(tr) : tid;
            const isrcKey = tr ? normalizeTrackIsrcKey(tr.isrc) : '';
            const tk = tr
              ? `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`
              : '';
            if (
              !allowDuplicates &&
              (seenCanon.has(tid) ||
                seenCanon.has(ck) ||
                (isrcKey && seenCanon.has(isrcKey)) ||
                (tk && seenCanon.has(tk)))
            ) {
              continue;
            }
            seenCanon.add(tid);
            seenCanon.add(ck);
            if (isrcKey) seenCanon.add(isrcKey);
            if (tk) seenCanon.add(tk);
            mergedTrackIds.push(tid);
            if (tr) newTracks.push(tr);
          }
        }

        const existingTarget = resolvePlaylistByNameOrId(
          lib.playlists,
          null,
          targetName,
          null
        ).match;
        const targetId = existingTarget?.id || `pl-${crypto.randomUUID().slice(0, 12)}`;
        const now = Date.now();

        const savedState = await savePlaylistsAtomically(
          env.userId,
          ({ playlists }) => {
            if (existingTarget) {
              return {
                playlists: playlists.map((p) =>
                  p.id === existingTarget.id
                    ? { ...p, trackIds: mergedTrackIds, updatedAt: now }
                    : p
                ),
                newTracks,
              };
            }
            const created: Playlist = {
              id: targetId,
              name: targetName,
              description: `Merged from ${matchedSources.map((s) => s.name).join(' + ')}`,
              customArtwork:
                newTracks[0]?.officialArtwork || newTracks[0]?.artwork || null,
              trackIds: mergedTrackIds,
              createdAt: now,
              updatedAt: now,
            };
            return { playlists: [created, ...playlists], newTracks };
          }
        );

        mem.activePlaylistId = targetId;
        mem.activePlaylistName = targetName;
        cacheTracksInSession(mem, newTracks);
        env.collectedActions.push({
          type: 'apply_playlist_sync',
          playlists: savedState.playlists,
          trackCache: savedState.trackCache,
          stateVersion: savedState.stateVersion,
        });
        env.collectedCards.push({
          kind: 'playlist',
          id: targetId,
          title: targetName,
          subtitle: `${mergedTrackIds.length} ${lang === 'es' ? 'canciones' : 'tracks'}`,
          artwork: newTracks[0]?.officialArtwork || newTracks[0]?.artwork,
          playlistId: targetId,
        });

        return {
          ok: true,
          playlistId: targetId,
          targetPlaylistName: targetName,
          mergedSources: matchedSources.map((p) => p.name),
          trackCount: mergedTrackIds.length,
        };
      }

      case 'get_user_ratings': {
        const minScore =
          typeof rawArgs.minScore === 'number' ? rawArgs.minScore : undefined;
        const maxScore =
          typeof rawArgs.maxScore === 'number' ? rawArgs.maxScore : undefined;
        const artistFilter =
          typeof rawArgs.artist === 'string'
            ? normalizeCompareText(rawArgs.artist)
            : '';
        const yearFilter =
          typeof rawArgs.year === 'number' ? Math.trunc(rawArgs.year) : undefined;
        const ratedThisMonth = rawArgs.ratedThisMonth === true;
        const sortBy = String(rawArgs.sortBy || 'highest');
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(50, Math.round(rawArgs.limit)))
            : 15;

        const [rankingsData, lib] = await Promise.all([
          loadUserRankingsData(env.userId),
          loadUserLibraryAndPlaylists(env.userId),
        ]);

        let list = rankingsData.ratings.filter((r) => {
          const score = tenthsToScore(r.ratingTenths);
          if (typeof minScore === 'number' && score < minScore) return false;
          if (typeof maxScore === 'number' && score > maxScore) return false;
          if (artistFilter) {
            const artNorm = normalizeCompareText(r.artistName);
            const feat = r.artists.map((a) => normalizeCompareText(a.name)).join(' ');
            if (!artNorm.includes(artistFilter) && !feat.includes(artistFilter)) {
              return false;
            }
          }
          if (typeof yearFilter === 'number') {
            const yr = parseReleaseYear(r.albumReleaseDate);
            if (yr !== yearFilter) return false;
          }
          if (ratedThisMonth && !isThisMonth(r.updatedAt || r.createdAt)) {
            return false;
          }
          return true;
        });

        list = [...list].sort((a, b) => {
          if (sortBy === 'lowest') return a.ratingTenths - b.ratingTenths;
          if (sortBy === 'recent') return (b.updatedAt || 0) - (a.updatedAt || 0);
          return b.ratingTenths - a.ratingTenths;
        });

        const sliced = list.slice(0, limit);
        const tracks = sliced.map((r) => ratingRecordToTrack(r, lib.trackCache));
        cacheTracksInSession(mem, tracks);
        mem.lastTrackIds = tracks.map((t) => t.id);

        for (let i = 0; i < Math.min(6, sliced.length); i++) {
          const r = sliced[i];
          const tr = tracks[i];
          const score = tenthsToScore(r.ratingTenths);
          env.collectedCards.push({
            kind: 'track',
            id: `rate-trk-${r.canonicalTrackKey}`,
            title: r.trackTitle,
            subtitle: `${r.artistName} · ${score.toFixed(1)}/10`,
            albumTitle: r.albumTitle,
            artwork: tr.artwork || r.albumArtwork,
            ratingScore: score,
            track: tr,
            trackId: tr.id,
          });
        }

        return {
          ok: true,
          totalMatched: list.length,
          tracks: sliced.map((r, i) => ({
            id: tracks[i].id,
            title: r.trackTitle,
            artistName: r.artistName,
            albumTitle: r.albumTitle,
            releaseYear: parseReleaseYear(r.albumReleaseDate),
            score: tenthsToScore(r.ratingTenths),
            ratedAt: r.updatedAt || r.createdAt,
          })),
        };
      }

      case 'get_album_rankings': {
        const eligibleOnly = rawArgs.eligibleOnly !== false;
        const artistFilter =
          typeof rawArgs.artist === 'string'
            ? normalizeCompareText(rawArgs.artist)
            : '';
        const yearFilter =
          typeof rawArgs.year === 'number' ? Math.trunc(rawArgs.year) : undefined;
        const ratedThisMonth = rawArgs.ratedThisMonth === true;
        const notListenedSinceDays =
          typeof rawArgs.notListenedSinceDays === 'number'
            ? Math.max(1, Math.trunc(rawArgs.notListenedSinceDays))
            : undefined;
        const sortBy = String(rawArgs.sortBy || 'highest');
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(30, Math.round(rawArgs.limit)))
            : 10;

        const [rankingsData, listeningStats] = await Promise.all([
          loadUserRankingsData(env.userId),
          loadUserListeningStats(env.userId),
        ]);

        let list = eligibleOnly
          ? rankingsData.computed.eligibleAlbums
          : rankingsData.computed.allAlbums;

        list = list.filter((alb) => {
          if (artistFilter) {
            const artNorm = normalizeCompareText(alb.artistName);
            if (!artNorm.includes(artistFilter) && !artistFilter.includes(artNorm)) {
              return false;
            }
          }
          if (typeof yearFilter === 'number') {
            if (alb.releaseYear !== yearFilter) return false;
          }
          if (ratedThisMonth && !isThisMonth(alb.latestRatedAt)) {
            return false;
          }
          if (typeof notListenedSinceDays === 'number') {
            const cutoff = Date.now() - notListenedSinceDays * 24 * 3600 * 1000;
            const albKey = `${normalizeCompareText(alb.title)}::${normalizeCompareText(alb.artistName)}`;
            const lastPlayed = listeningStats.lastPlayedByAlbumKey.get(albKey) || 0;
            if (lastPlayed > cutoff) return false;
          }
          return true;
        });

        list = [...list].sort((a, b) => {
          if (sortBy === 'lowest') {
            return (a.averageScore ?? 99) - (b.averageScore ?? 99);
          }
          if (sortBy === 'recent') {
            return (b.latestRatedAt || 0) - (a.latestRatedAt || 0);
          }
          return (b.averageScore ?? -1) - (a.averageScore ?? -1);
        });

        const sliced = list.slice(0, limit);
        sliced.slice(0, 6).forEach((alb, idx) => {
          env.collectedCards.push({
            kind: 'album',
            id: `rank-alb-${alb.canonicalAlbumKey}`,
            title: alb.title,
            subtitle: `${alb.artistName} · ${
              alb.averageScore !== null ? `${alb.averageScore.toFixed(2)}/10` : '—'
            }`,
            artwork: alb.artwork,
            averageScore: alb.averageScore,
            rankPosition: idx + 1,
            year: alb.releaseYear ? String(alb.releaseYear) : undefined,
            canonicalAlbumKey: alb.canonicalAlbumKey,
            albumId: alb.navigableAlbumId || undefined,
            rankingsTarget: {
              tab: 'albums',
              submode: 'rankings',
              canonicalAlbumKey: alb.canonicalAlbumKey,
            },
          });
        });

        return {
          ok: true,
          totalMatched: list.length,
          albums: sliced.map((alb, idx) => ({
            rank: idx + 1,
            canonicalAlbumKey: alb.canonicalAlbumKey,
            title: alb.title,
            artistName: alb.artistName,
            releaseYear: alb.releaseYear,
            averageScore: alb.averageScore,
            formattedAverage: alb.formattedAverage,
            ratedTracksCount: alb.ratedTracksCount,
            totalTracks: alb.totalTracks,
            status: alb.status,
            latestRatedAt: alb.latestRatedAt,
          })),
        };
      }

      case 'get_artist_rankings': {
        const rankingsData = await loadUserRankingsData(env.userId);
        const artistA =
          typeof rawArgs.artist === 'string' ? rawArgs.artist.trim() : '';
        const artistB =
          typeof rawArgs.compareWithArtist === 'string'
            ? rawArgs.compareWithArtist.trim()
            : '';

        if (artistA && artistB) {
          const sumA = computeArtistRankings({
            artistName: artistA,
            songRatings: rankingsData.ratings,
            eligibleAlbums: rankingsData.computed.eligibleAlbums,
          });
          const sumB = computeArtistRankings({
            artistName: artistB,
            songRatings: rankingsData.ratings,
            eligibleAlbums: rankingsData.computed.eligibleAlbums,
          });

          for (const sum of [sumA, sumB]) {
            if (sum.ratedSongsCount > 0) {
              env.collectedCards.push({
                kind: 'artist',
                id: `rank-art-${sum.canonicalArtistKey}`,
                title: sum.artistName,
                subtitle: `${sum.averageSongScore?.toFixed(2) || '—'}/10 · ${sum.ratedSongsCount} ${lang === 'es' ? 'canciones' : 'songs'} · ${sum.eligibleAlbumsCount} ${lang === 'es' ? 'álbumes' : 'albums'}`,
                artwork: sum.artwork,
                artistId: sum.artistId,
                artistName: sum.artistName,
                averageScore: sum.averageSongScore,
                rankingsTarget: {
                  tab: 'albums',
                  artistName: sum.artistName,
                  artistId: sum.artistId,
                },
              });
            }
          }

          return {
            ok: true,
            comparison: {
              artistA: {
                artistName: sumA.artistName,
                averageScore: sumA.averageSongScore,
                ratedSongsCount: sumA.ratedSongsCount,
                eligibleAlbumsCount: sumA.eligibleAlbumsCount,
                completedAlbumsCount: sumA.completedAlbumsCount,
                topAlbum: sumA.albums[0]
                  ? {
                      title: sumA.albums[0].title,
                      averageScore: sumA.albums[0].averageScore,
                    }
                  : null,
                topSong: sumA.songs[0]
                  ? {
                      title: sumA.songs[0].trackTitle,
                      score: tenthsToScore(sumA.songs[0].ratingTenths),
                    }
                  : null,
              },
              artistB: {
                artistName: sumB.artistName,
                averageScore: sumB.averageSongScore,
                ratedSongsCount: sumB.ratedSongsCount,
                eligibleAlbumsCount: sumB.eligibleAlbumsCount,
                completedAlbumsCount: sumB.completedAlbumsCount,
                topAlbum: sumB.albums[0]
                  ? {
                      title: sumB.albums[0].title,
                      averageScore: sumB.albums[0].averageScore,
                    }
                  : null,
                topSong: sumB.songs[0]
                  ? {
                      title: sumB.songs[0].trackTitle,
                      score: tenthsToScore(sumB.songs[0].ratingTenths),
                    }
                  : null,
              },
            },
          };
        }

        if (artistA) {
          const sum = computeArtistRankings({
            artistName: artistA,
            songRatings: rankingsData.ratings,
            eligibleAlbums: rankingsData.computed.eligibleAlbums,
          });
          if (sum.ratedSongsCount > 0) {
            env.collectedCards.push({
              kind: 'artist',
              id: `rank-art-${sum.canonicalArtistKey}`,
              title: sum.artistName,
              subtitle: `${sum.averageSongScore?.toFixed(2) || '—'}/10 · ${sum.ratedSongsCount} ${lang === 'es' ? 'canciones' : 'songs'}`,
              artwork: sum.artwork,
              artistId: sum.artistId,
              artistName: sum.artistName,
              averageScore: sum.averageSongScore,
              rankingsTarget: {
                tab: 'albums',
                artistName: sum.artistName,
                artistId: sum.artistId,
              },
            });
          }
          return {
            ok: true,
            artist: {
              artistName: sum.artistName,
              averageScore: sum.averageSongScore,
              ratedSongsCount: sum.ratedSongsCount,
              eligibleAlbumsCount: sum.eligibleAlbumsCount,
              completedAlbumsCount: sum.completedAlbumsCount,
              albums: sum.albums.slice(0, 8).map((a) => ({
                title: a.title,
                averageScore: a.averageScore,
                releaseYear: a.releaseYear,
              })),
              topSongs: sum.songs.slice(0, 8).map((s) => ({
                title: s.trackTitle,
                score: tenthsToScore(s.ratingTenths),
              })),
            },
          };
        }

        const stats = computeRankingsStatistics(rankingsData.ratings, {
          eligibleAlbums: rankingsData.computed.eligibleAlbums,
          allAlbums: rankingsData.computed.allAlbums,
        });
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(20, Math.round(rawArgs.limit)))
            : 10;
        const artists = stats.mostRatedArtists.slice(0, limit);
        artists.slice(0, 5).forEach((a, idx) => {
          env.collectedCards.push({
            kind: 'artist',
            id: `top-art-${idx}-${a.canonicalArtistKey}`,
            title: a.artistName,
            subtitle: `${a.averageSongScore.toFixed(2)}/10 · ${a.ratedSongsCount} ${lang === 'es' ? 'canciones' : 'songs'}`,
            artwork: a.artwork,
            artistId: a.artistId,
            artistName: a.artistName,
            averageScore: a.averageSongScore,
            rankPosition: idx + 1,
            rankingsTarget: {
              tab: 'albums',
              artistName: a.artistName,
              artistId: a.artistId,
            },
          });
        });

        return {
          ok: true,
          totalArtists: stats.mostRatedArtists.length,
          artists: artists.map((a, idx) => ({
            rank: idx + 1,
            artistName: a.artistName,
            averageScore: a.averageSongScore,
            ratedSongsCount: a.ratedSongsCount,
            eligibleAlbumsCount: a.eligibleAlbumsCount,
          })),
        };
      }

      case 'get_listening_statistics': {
        const range = String(rawArgs.range || 'all');
        const focus = String(rawArgs.focus || 'summary');
        const notListenedDays =
          typeof rawArgs.notListenedSinceDays === 'number'
            ? Math.max(1, Math.trunc(rawArgs.notListenedSinceDays))
            : 30;
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(30, Math.round(rawArgs.limit)))
            : 10;

        const [listeningStats, lib, rankingsData] = await Promise.all([
          loadUserListeningStats(env.userId),
          loadUserLibraryAndPlaylists(env.userId),
          loadUserRankingsData(env.userId),
        ]);

        const now = Date.now();
        const rangeCutoff =
          range === 'today'
            ? now - 24 * 3600 * 1000
            : range === '7d'
              ? now - 7 * 24 * 3600 * 1000
              : range === '30d'
                ? now - 30 * 24 * 3600 * 1000
                : range === 'year'
                  ? now - 365 * 24 * 3600 * 1000
                  : 0;

        const eventsInRange = listeningStats.events.filter(
          (e) => Number(e.endedAt || 0) >= rangeCutoff
        );

        const trackAgg = new Map<
          string,
          { id: string; title: string; artist: string; plays: number; sec: number; artwork: string }
        >();
        const artistAgg = new Map<
          string,
          { artist: string; plays: number; sec: number }
        >();
        let totalMs = 0;

        for (const e of eventsInRange) {
          totalMs += Number(e.listenedMs || 0);
          const tk = e.trackId || `${e.trackTitle}::${e.artistName}`;
          const curT = trackAgg.get(tk) || {
            id: e.trackId,
            title: e.trackTitle,
            artist: e.artistName,
            plays: 0,
            sec: 0,
            artwork: e.artwork || '',
          };
          curT.plays += 1;
          curT.sec += Math.round(Number(e.listenedMs || 0) / 1000);
          trackAgg.set(tk, curT);

          const ak = normalizeCompareText(e.artistName);
          const curA = artistAgg.get(ak) || {
            artist: e.artistName,
            plays: 0,
            sec: 0,
          };
          curA.plays += 1;
          curA.sec += Math.round(Number(e.listenedMs || 0) / 1000);
          artistAgg.set(ak, curA);
        }

        const topTracks = Array.from(trackAgg.values())
          .sort((a, b) => b.plays - a.plays || b.sec - a.sec)
          .slice(0, limit);
        const topArtists = Array.from(artistAgg.values())
          .sort((a, b) => b.plays - a.plays || b.sec - a.sec)
          .slice(0, limit);

        let neglectedTracks: Track[] = [];
        if (focus === 'not_listened_recently') {
          const cutoff = now - notListenedDays * 24 * 3600 * 1000;
          const candidates: Array<{ track: Track; rating: number; lastPlayed: number }> = [];
          for (const fid of lib.favorites) {
            const tr = lib.trackCache[fid] || lib.localTrackList.find((t) => t.id === fid);
            if (!tr) continue;
            const lp =
              listeningStats.lastPlayedByTrackId.get(tr.id) ??
              listeningStats.lastPlayedByCanonKey.get(buildCanonicalTrackDedupKey(tr)) ??
              0;
            if (lp <= cutoff) {
              candidates.push({ track: tr, rating: 7, lastPlayed: lp });
            }
          }
          for (const r of rankingsData.ratings) {
            if (tenthsToScore(r.ratingTenths) < 7) continue;
            const tr = ratingRecordToTrack(r, lib.trackCache);
            const lp =
              listeningStats.lastPlayedByTrackId.get(tr.id) ??
              listeningStats.lastPlayedByCanonKey.get(r.canonicalTrackKey) ??
              0;
            if (lp <= cutoff) {
              candidates.push({
                track: tr,
                rating: tenthsToScore(r.ratingTenths),
                lastPlayed: lp,
              });
            }
          }
          candidates.sort((a, b) => b.rating - a.rating || a.lastPlayed - b.lastPlayed);
          neglectedTracks = deduplicateTracksCanonically(
            candidates.map((c) => c.track)
          ).slice(0, limit);
          cacheTracksInSession(mem, neglectedTracks);
          mem.lastTrackIds = neglectedTracks.map((t) => t.id);
        }

        return {
          ok: true,
          range,
          totalPlays: eventsInRange.length,
          totalMinutes: Math.round(totalMs / 60000),
          topArtists,
          topTracks,
          neglectedTracks: neglectedTracks.map((t) => summarizeTrackForAi(t)),
        };
      }

      case 'get_library_tracks': {
        const scope = String(rawArgs.scope || 'all');
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(50, Math.round(rawArgs.limit)))
            : 25;
        const lib = await loadUserLibraryAndPlaylists(env.userId);
        const collected: Track[] = [];
        if (scope === 'favorites' || scope === 'all') {
          for (const fid of lib.favorites) {
            const tr = lib.trackCache[fid] || lib.localTrackList.find((t) => t.id === fid);
            if (tr) collected.push(tr);
          }
        }
        if (scope === 'local' || scope === 'all') {
          collected.push(...lib.localTrackList);
        }
        if (
          (scope === 'spotify_saved' || scope === 'all') &&
          env.spotifyGateway
        ) {
          const connected = await env.spotifyGateway
            .isConnected(env.req)
            .catch(() => false);
          if (connected) {
            const spLib = await env.spotifyGateway
              .getUserLibrary(env.req)
              .catch(() => null);
            if (spLib) collected.push(...spLib.savedTracks);
          }
        }
        const deduped = deduplicateTracksCanonically(collected).slice(0, limit);
        cacheTracksInSession(mem, deduped);
        mem.lastTrackIds = deduped.map((t) => t.id);
        return {
          ok: true,
          scope,
          count: deduped.length,
          tracks: deduped.map((t) => summarizeTrackForAi(t, { isSaved: true })),
        };
      }

      case 'discover_recommendations': {
        const mood = typeof rawArgs.mood === 'string' ? rawArgs.mood.trim() : '';
        const genre = typeof rawArgs.genre === 'string' ? rawArgs.genre.trim() : '';
        const referenceArtist =
          typeof rawArgs.referenceArtist === 'string'
            ? rawArgs.referenceArtist.trim()
            : '';
        const referenceTrack =
          typeof rawArgs.referenceTrack === 'string'
            ? rawArgs.referenceTrack.trim()
            : '';
        const yearFrom =
          typeof rawArgs.yearFrom === 'number' ? Math.trunc(rawArgs.yearFrom) : undefined;
        const yearTo =
          typeof rawArgs.yearTo === 'number' ? Math.trunc(rawArgs.yearTo) : undefined;
        const excludeLibrary = rawArgs.excludeLibrary !== false;
        const limit =
          typeof rawArgs.limit === 'number'
            ? Math.max(1, Math.min(30, Math.round(rawArgs.limit)))
            : 15;

        const [rankingsData, lib, listeningStats] = await Promise.all([
          loadUserRankingsData(env.userId),
          loadUserLibraryAndPlaylists(env.userId),
          loadUserListeningStats(env.userId),
        ]);

        // Build seed taste profile from top ratings & top replay artists
        const topRatedArtists: string[] = [];
        const sortedRatings = [...rankingsData.ratings].sort(
          (a, b) => b.ratingTenths - a.ratingTenths
        );
        for (const r of sortedRatings) {
          if (tenthsToScore(r.ratingTenths) >= 7.5 && !topRatedArtists.includes(r.artistName)) {
            topRatedArtists.push(r.artistName);
            if (topRatedArtists.length >= 5) break;
          }
        }
        const replayArtistCounts = new Map<string, { name: string; count: number }>();
        for (const e of listeningStats.events) {
          const k = normalizeCompareText(e.artistName);
          const prev = replayArtistCounts.get(k) || { name: e.artistName, count: 0 };
          prev.count += 1;
          replayArtistCounts.set(k, prev);
        }
        const topReplayArtists = Array.from(replayArtistCounts.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 4)
          .map((a) => a.name);

        const knownKeys = new Set<string>();
        const addKnownTrack = (tr?: Track | null) => {
          if (!tr) return;
          knownKeys.add(buildCanonicalTrackDedupKey(tr));
          const isrcKey = normalizeTrackIsrcKey(tr.isrc);
          if (isrcKey) knownKeys.add(isrcKey);
          knownKeys.add(
            `${normalizeCompareText(tr.title)}::${normalizeCompareText(tr.artistName)}`
          );
        };
        if (excludeLibrary) {
          for (const r of rankingsData.ratings) {
            knownKeys.add(r.canonicalTrackKey);
            const isrcKey = normalizeTrackIsrcKey(r.isrc);
            if (isrcKey) knownKeys.add(isrcKey);
            knownKeys.add(
              `${normalizeCompareText(r.trackTitle)}::${normalizeCompareText(r.artistName)}`
            );
          }
          for (const fid of lib.favorites) {
            addKnownTrack(
              lib.trackCache[fid] || lib.localTrackList.find((t) => t.id === fid)
            );
          }
          for (const pl of lib.playlists) {
            for (const tid of pl.trackIds) {
              addKnownTrack(
                lib.trackCache[tid] || lib.localTrackList.find((t) => t.id === tid)
              );
            }
          }
        }

        const candidateTracks: Track[] = [];
        const spConnected = env.spotifyGateway
          ? await env.spotifyGateway.isConnected(env.req).catch(() => false)
          : false;

        if (spConnected && env.spotifyGateway) {
          const spLib = await env.spotifyGateway
            .getUserLibrary(env.req)
            .catch(() => null);
          if (spLib && excludeLibrary) {
            for (const st of spLib.savedTracks) {
              addKnownTrack(st);
            }
          }

          const seedArtists = [
            referenceArtist,
            ...topRatedArtists,
            ...topReplayArtists,
            ...(spLib?.topArtists.slice(0, 3).map((a) => a.name) || []),
          ]
            .filter(Boolean)
            .filter((v, idx, arr) => arr.indexOf(v) === idx)
            .slice(0, 3);

          const seedGenres = [
            genre,
            ...(spLib?.topArtists.flatMap((a) => a.genres || []) || []),
            ...Object.values(lib.trackCache)
              .map((t) => t?.genre || '')
              .filter(Boolean),
          ]
            .map((g) => g.trim())
            .filter(Boolean)
            .filter((v, idx, arr) => arr.indexOf(v) === idx)
            .slice(0, 2);

          const yearClause =
            typeof yearFrom === 'number' && typeof yearTo === 'number'
              ? ` year:${yearFrom}-${yearTo}`
              : typeof yearFrom === 'number'
                ? ` year:${yearFrom}-2026`
                : '';

          const searchQueries: string[] = [];
          if (genre || mood) {
            searchQueries.push(`${[mood, genre].filter(Boolean).join(' ')}${yearClause}`);
          } else if (seedGenres[0]) {
            searchQueries.push(`${seedGenres[0]}${yearClause}`);
          }
          if (referenceTrack) {
            searchQueries.push(`${referenceTrack} ${referenceArtist || ''}${yearClause}`.trim());
          }
          for (const art of seedArtists) {
            searchQueries.push(
              `${[art, mood, genre].filter(Boolean).join(' ')}${yearClause}`
            );
          }
          if (searchQueries.length === 0) {
            searchQueries.push(`indie electronic alt r&b${yearClause}`);
          }

          for (const q of searchQueries.slice(0, 4)) {
            const found = await env.spotifyGateway
              .searchTracks(env.req, { query: q, limit: 25 })
              .catch(() => []);
            candidateTracks.push(...found);
          }

          // Also explore albums/top tracks of top taste artists
          if (spLib?.topArtists?.[0]) {
            const cat = await env.spotifyGateway
              .getArtistCatalogTracks(env.req, spLib.topArtists[0].id, { limit: 20 })
              .catch(() => null);
            if (cat?.tracks) candidateTracks.push(...cat.tracks);
          }
        }

        const deduped = deduplicateTracksCanonically(candidateTracks).filter((t) => {
          if (excludeLibrary) {
            const ck = buildCanonicalTrackDedupKey(t);
            const isrcKey = normalizeTrackIsrcKey(t.isrc);
            const tk = `${normalizeCompareText(t.title)}::${normalizeCompareText(t.artistName)}`;
            if (knownKeys.has(ck) || (isrcKey && knownKeys.has(isrcKey)) || knownKeys.has(tk)) {
              return false;
            }
          }
          if (typeof yearFrom === 'number' || typeof yearTo === 'number') {
            const yr = parseReleaseYear(t.releaseDate);
            if (yr === null) return false;
            if (typeof yearFrom === 'number' && yr < yearFrom) return false;
            if (typeof yearTo === 'number' && yr > yearTo) return false;
          }
          return true;
        });

        const ranked = deduped
          .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
          .slice(0, limit);

        cacheTracksInSession(mem, ranked);
        mem.lastTrackIds = ranked.map((t) => t.id);

        let savedPlaylist: { id: string; name: string; count: number } | null = null;
        if (
          typeof rawArgs.saveAsPlaylistName === 'string' &&
          rawArgs.saveAsPlaylistName.trim() &&
          ranked.length > 0
        ) {
          const plName = rawArgs.saveAsPlaylistName.trim().slice(0, 120);
          const plId = `pl-${crypto.randomUUID().slice(0, 12)}`;
          const now = Date.now();
          const savedState = await savePlaylistsAtomically(
            env.userId,
            ({ playlists }) => ({
              playlists: [
                {
                  id: plId,
                  name: plName,
                  description: `Discovered for you${mood ? ` · ${mood}` : ''}${genre ? ` · ${genre}` : ''}`,
                  customArtwork:
                    ranked[0]?.officialArtwork || ranked[0]?.artwork || null,
                  trackIds: ranked.map((t) => t.id),
                  createdAt: now,
                  updatedAt: now,
                },
                ...playlists,
              ],
              newTracks: ranked,
            })
          );
          mem.activePlaylistId = plId;
          mem.activePlaylistName = plName;
          savedPlaylist = { id: plId, name: plName, count: ranked.length };
          env.collectedActions.push({
            type: 'apply_playlist_sync',
            playlists: savedState.playlists,
            trackCache: savedState.trackCache,
            stateVersion: savedState.stateVersion,
          });
          env.collectedCards.push({
            kind: 'playlist',
            id: plId,
            title: plName,
            subtitle: `${ranked.length} ${lang === 'es' ? 'canciones descubiertas' : 'discovered tracks'}`,
            artwork: ranked[0]?.officialArtwork || ranked[0]?.artwork,
            playlistId: plId,
          });
        } else {
          for (const tr of ranked.slice(0, 6)) {
            env.collectedCards.push({
              kind: 'track',
              id: `disc-${tr.id}`,
              title: tr.title,
              subtitle: tr.artistName,
              albumTitle: tr.albumTitle,
              artwork: tr.officialArtwork || tr.artwork,
              track: tr,
              trackId: tr.id,
            });
          }
        }

        return {
          ok: true,
          spotifyConnected: spConnected,
          tasteSignals: {
            topRatedArtists,
            topReplayArtists,
          },
          discoveredCount: ranked.length,
          savedPlaylist,
          tracks: ranked.map((t) => summarizeTrackForAi(t)),
        };
      }

      case 'open_vybe_view': {
        const viewArg = String(rawArgs.view || 'home');
        if (viewArg === 'queue') {
          env.collectedActions.push({
            type: 'queue_manage',
            mode: 'add',
            tracks: [],
            openQueue: true,
          });
          return { ok: true, opened: 'queue' };
        }

        if (viewArg === 'rankings') {
          const target = {
            tab:
              rawArgs.rankingsTab === 'songs'
                ? ('songs' as const)
                : ('albums' as const),
            submode:
              typeof rawArgs.rankingsSubmode === 'string'
                ? (rawArgs.rankingsSubmode as
                    | 'rankings'
                    | 'tierlist'
                    | 'compare'
                    | 'stats'
                    | 'pending'
                    | 'history')
                : undefined,
            canonicalAlbumKey:
              typeof rawArgs.canonicalAlbumKey === 'string'
                ? rawArgs.canonicalAlbumKey
                : undefined,
            artistName:
              typeof rawArgs.artistName === 'string'
                ? rawArgs.artistName
                : undefined,
            artistId:
              typeof rawArgs.artistId === 'string' ? rawArgs.artistId : undefined,
          };
          env.collectedActions.push({
            type: 'navigate_view',
            view: 'rankings',
            rankingsTarget: target,
          });
          return { ok: true, opened: 'rankings', target };
        }

        let resolvedPlaylistId =
          typeof rawArgs.playlistId === 'string' ? rawArgs.playlistId : undefined;
        if (viewArg === 'playlist' && !resolvedPlaylistId && mem.activePlaylistId) {
          resolvedPlaylistId = mem.activePlaylistId;
        }

        env.collectedActions.push({
          type: 'navigate_view',
          view: viewArg as VyboClientAction extends { type: 'navigate_view' }
            ? never
            : any,
          params: {
            albumId:
              typeof rawArgs.albumId === 'string' ? rawArgs.albumId : undefined,
            artistId:
              typeof rawArgs.artistId === 'string' ? rawArgs.artistId : undefined,
            artistName:
              typeof rawArgs.artistName === 'string'
                ? rawArgs.artistName
                : undefined,
            playlistId: resolvedPlaylistId,
            libraryTab:
              typeof rawArgs.libraryTab === 'string'
                ? (rawArgs.libraryTab as any)
                : undefined,
          },
        });
        return { ok: true, opened: viewArg };
      }

      case 'control_playback_or_app': {
        const cmd = String(rawArgs.command || '');
        const val = typeof rawArgs.value === 'number' ? rawArgs.value : undefined;
        const langVal = env.language;

        const mapCmd = () => {
          switch (cmd) {
            case 'pause':
              return { action: 'playback_control' as const, playbackCommand: 'pause' as const };
            case 'resume':
              return { action: 'playback_control' as const, playbackCommand: 'resume' as const };
            case 'next':
              return { action: 'playback_control' as const, playbackCommand: 'next' as const };
            case 'previous':
              return { action: 'playback_control' as const, playbackCommand: 'previous' as const };
            case 'restart':
              return { action: 'playback_control' as const, playbackCommand: 'restart' as const };
            case 'seek_relative':
              return {
                action: 'playback_control' as const,
                playbackCommand: 'seek_relative' as const,
                seekSeconds: val ?? 15,
              };
            case 'set_volume':
              return {
                action: 'set_volume' as const,
                volumeMode: 'set' as const,
                volumeValue: Math.max(0, Math.min(100, val ?? 50)),
              };
            case 'mute':
              return { action: 'set_volume' as const, volumeMode: 'mute' as const };
            case 'unmute':
              return { action: 'set_volume' as const, volumeMode: 'unmute' as const };
            case 'shuffle_on':
              return { action: 'toggle_shuffle' as const, shuffleEnabled: true };
            case 'shuffle_off':
              return { action: 'toggle_shuffle' as const, shuffleEnabled: false };
            case 'repeat_off':
              return { action: 'set_repeat' as const, repeatMode: 'off' as const };
            case 'repeat_all':
              return { action: 'set_repeat' as const, repeatMode: 'all' as const };
            case 'repeat_one':
              return { action: 'set_repeat' as const, repeatMode: 'one' as const };
            case 'favorite_like':
              return { action: 'toggle_favorite' as const, favoriteAction: 'like' as const };
            case 'favorite_unlike':
              return { action: 'toggle_favorite' as const, favoriteAction: 'unlike' as const };
            case 'visual_mode':
              return {
                action: 'set_visual_mode' as const,
                visualMode: (rawArgs.visualMode as any) || 'normal',
              };
            default:
              return null;
          }
        };

        const mapped = mapCmd();
        if (!mapped) {
          return { ok: false, error: 'UNKNOWN_COMMAND' };
        }
        env.collectedActions.push({
          type: 'playback_control',
          intent: {
            ...mapped,
            language: langVal,
            confidence: 1,
          },
        });
        return { ok: true, executed: cmd };
      }

      default:
        return { ok: false, error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Tool execution error.',
    };
  }
}

export { sql };
