import { and, desc, eq, lte, sql } from 'drizzle-orm';
import express, { type Express, type Request, type Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import {
  decryptSecretToken,
  encryptSecretToken,
  ensureTokenEncryptionReady,
} from './crypto.ts';
import {
  db,
  ensureDatabaseReady,
  formatSafeDbError,
  playlistUsage,
  spotifyConnections,
  spotifyPendingAuth,
  userState,
  type DbSpotifyPendingRow,
} from './db.ts';

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getUserStateSummary(userId: string) {
  const rows = await db
    .select()
    .from(userState)
    .where(eq(userState.userId, userId))
    .limit(1);
  const row = rows[0];
  return {
    rawSettings: row?.settingsJson ?? null,
    rawFavorites: row?.favoritesJson ?? null,
    rawSavedAlbums: row?.savedAlbumsJson ?? null,
    rawPlaylists: row?.playlistsJson ?? null,
    rawLyricsOverrides: row?.lyricsOverridesJson ?? null,
    rawMetadataOverrides: row?.metadataOverridesJson ?? null,
    rawTrackCache: row?.trackCacheJson ?? null,
    updatedAt: row?.updatedAt ?? 0,
  };
}

export interface PlaylistUsageRecordServer {
  playlistId: string;
  kind: 'local' | 'spotify';
  playCount: number;
  lastPlayedAt: number;
}

export async function getPlaylistUsageMapForUser(
  userId: string
): Promise<Record<string, PlaylistUsageRecordServer>> {
  const rows = await db
    .select()
    .from(playlistUsage)
    .where(eq(playlistUsage.userId, userId))
    .orderBy(desc(playlistUsage.lastPlayedAt))
    .limit(500);

  const out: Record<string, PlaylistUsageRecordServer> = {};
  for (const r of rows) {
    if (!r?.playlistId) continue;
    out[r.playlistId] = {
      playlistId: r.playlistId,
      kind: r.kind === 'local' ? 'local' : 'spotify',
      playCount: Math.max(1, Number(r.playCount || 1)),
      lastPlayedAt: Number(r.lastPlayedAt || 0),
    };
  }
  return out;
}

export async function recordPlaylistUsageForUser(
  userId: string,
  playlistId: string,
  kind: 'local' | 'spotify'
): Promise<PlaylistUsageRecordServer> {
  const now = Date.now();
  const [row] = await db
    .insert(playlistUsage)
    .values({
      userId,
      playlistId,
      kind,
      playCount: 1,
      lastPlayedAt: now,
    })
    .onConflictDoUpdate({
      target: [playlistUsage.userId, playlistUsage.playlistId],
      set: {
        kind,
        playCount: sql`${playlistUsage.playCount} + 1`,
        lastPlayedAt: now,
      },
    })
    .returning();

  return {
    playlistId,
    kind,
    playCount: Math.max(1, Number(row?.playCount || 1)),
    lastPlayedAt: Number(row?.lastPlayedAt || now),
  };
}

function sanitizeStringArray(raw: unknown, maxLen: number): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && item.length <= 160) {
      const v = item.trim();
      if (!seen.has(v)) {
        seen.add(v);
        out.push(v);
        if (out.length >= maxLen) break;
      }
    }
  }
  return out;
}

function sanitizePlainRecord(
  raw: unknown,
  maxEntries: number
): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (
      typeof k === 'string' &&
      k.length > 0 &&
      k.length <= 160 &&
      v &&
      typeof v === 'object'
    ) {
      out[k] = v;
      count++;
      if (count >= maxEntries) break;
    }
  }
  return out;
}

const MAX_SETTINGS_JSON_BYTES = 512 * 1024;

function validateSettingsPayload(raw: unknown):
  | { ok: true; provided: false }
  | { ok: true; provided: true; json: string }
  | { ok: false; message: string } {
  if (raw === undefined) {
    return { ok: true, provided: false };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'Settings payload must be a JSON object.' };
  }
  const candidate = raw as Record<string, unknown>;
  if (
    candidate.language !== undefined &&
    candidate.language !== 'es' &&
    candidate.language !== 'en'
  ) {
    return { ok: false, message: 'Invalid language preference in settings.' };
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(candidate);
  } catch {
    return { ok: false, message: 'Settings payload could not be serialized.' };
  }
  if (!serialized || Buffer.byteLength(serialized, 'utf8') > MAX_SETTINGS_JSON_BYTES) {
    return {
      ok: false,
      message: 'Settings payload exceeds the maximum allowed size.',
    };
  }
  return { ok: true, provided: true, json: serialized };
}

export function registerUserDataRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  const largeJson = express.json({ limit: '4mb' });
  const handleBodyParserError = (
    err: unknown,
    _req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    const errObj = err as { type?: string; status?: number; message?: string };
    if (errObj.type === 'entity.too.large' || errObj.status === 413) {
      res.status(413).json({
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Account data payload exceeds the maximum allowed request size.',
      });
      return;
    }
    if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'Invalid JSON settings payload.',
      });
      return;
    }
    next(err);
  };

  app.get('/api/user/data', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authUser = getReqAuthUser(req)!;
      const [rows, playlistUsageMap] = await Promise.all([
        db
          .select()
          .from(userState)
          .where(eq(userState.userId, authUser.id))
          .limit(1),
        getPlaylistUsageMapForUser(authUser.id),
      ]);
      const row = rows[0];

      const hasSavedState = Boolean(
        (row &&
          (row.settingsJson ||
            row.favoritesJson ||
            row.savedAlbumsJson ||
            row.playlistsJson ||
            row.lyricsOverridesJson ||
            row.metadataOverridesJson)) ||
          Object.keys(playlistUsageMap).length > 0
      );

      res.json({
        hasSavedState,
        settings: parseJsonSafe(row?.settingsJson, null),
        favorites: parseJsonSafe<string[]>(row?.favoritesJson, []),
        savedAlbums: parseJsonSafe<string[]>(row?.savedAlbumsJson, []),
        playlists: parseJsonSafe<unknown[]>(row?.playlistsJson, []),
        lyricsOverrides: parseJsonSafe<Record<string, unknown>>(
          row?.lyricsOverridesJson,
          {}
        ),
        metadataOverrides: parseJsonSafe<Record<string, unknown>>(
          row?.metadataOverridesJson,
          {}
        ),
        trackCache: parseJsonSafe<Record<string, unknown>>(row?.trackCacheJson, {}),
        playlistUsage: playlistUsageMap,
        updatedAt: row?.updatedAt ?? 0,
      });
    } catch (err) {
      console.error(
        '[VYBE UserData] GET /api/user/data failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Unable to load saved user settings right now.',
      });
    }
  });

  app.put(
    '/api/user/data',
    largeJson,
    handleBodyParserError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Request origin is not permitted for saving settings.',
        });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const body = (req.body || {}) as {
        settings?: unknown;
        favorites?: unknown;
        savedAlbums?: unknown;
        playlists?: unknown;
        lyricsOverrides?: unknown;
        metadataOverrides?: unknown;
        trackCache?: unknown;
        clientWriteSeq?: unknown;
      };

      const settingsValidation = validateSettingsPayload(body.settings);
      if (!settingsValidation.ok) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: settingsValidation.message,
        });
        return;
      }

      if (body.favorites !== undefined && !Array.isArray(body.favorites)) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Favorites must be an array.',
        });
        return;
      }
      if (body.savedAlbums !== undefined && !Array.isArray(body.savedAlbums)) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Saved albums must be an array.',
        });
        return;
      }
      if (body.playlists !== undefined && !Array.isArray(body.playlists)) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Playlists must be an array.',
        });
        return;
      }

      try {
        const now = Date.now();
        await db.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(userState)
            .where(eq(userState.userId, authUser.id))
            .limit(1);
          const existing = existingRows[0];

          const settingsJson = settingsValidation.provided
            ? settingsValidation.json
            : existing?.settingsJson ?? null;

          const favs = sanitizeStringArray(body.favorites, 2000);
          const favoritesJson = favs
            ? JSON.stringify(favs)
            : existing?.favoritesJson ?? null;

          const albs = sanitizeStringArray(body.savedAlbums, 1000);
          const savedAlbumsJson = albs
            ? JSON.stringify(albs)
            : existing?.savedAlbumsJson ?? null;

          const playlistsJson = Array.isArray(body.playlists)
            ? JSON.stringify(body.playlists.slice(0, 250))
            : existing?.playlistsJson ?? null;

          const lyricsOv = sanitizePlainRecord(body.lyricsOverrides, 500);
          const lyricsOverridesJson = lyricsOv
            ? JSON.stringify(lyricsOv)
            : existing?.lyricsOverridesJson ?? null;

          const metaOv = sanitizePlainRecord(body.metadataOverrides, 500);
          const metadataOverridesJson = metaOv
            ? JSON.stringify(metaOv)
            : existing?.metadataOverridesJson ?? null;

          const trackCache = sanitizePlainRecord(body.trackCache, 400);
          const trackCacheJson = trackCache
            ? JSON.stringify(trackCache)
            : existing?.trackCacheJson ?? null;

          await tx
            .insert(userState)
            .values({
              userId: authUser.id,
              settingsJson,
              favoritesJson,
              savedAlbumsJson,
              playlistsJson,
              lyricsOverridesJson,
              metadataOverridesJson,
              trackCacheJson,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: userState.userId,
              set: {
                settingsJson,
                favoritesJson,
                savedAlbumsJson,
                playlistsJson,
                lyricsOverridesJson,
                metadataOverridesJson,
                trackCacheJson,
                updatedAt: now,
              },
            });
        });

        res.json({
          ok: true,
          updatedAt: now,
          clientWriteSeq:
            typeof body.clientWriteSeq === 'number' &&
            Number.isFinite(body.clientWriteSeq)
              ? body.clientWriteSeq
              : undefined,
        });
      } catch (err) {
        console.error(
          `[VYBE UserData] PUT /api/user/data failed for user=${authUser.id}:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to persist user settings to the database.',
        });
      }
    }
  );

  app.post(
    '/api/user/data/import',
    largeJson,
    handleBodyParserError,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Request origin is not permitted.',
        });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const body = (req.body || {}) as {
        settings?: unknown;
        favorites?: unknown;
        savedAlbums?: unknown;
        playlists?: unknown;
        lyricsOverrides?: unknown;
        metadataOverrides?: unknown;
        trackCache?: unknown;
        includeSettings?: boolean;
      };

      const settingsValidation = body.includeSettings
        ? validateSettingsPayload(body.settings)
        : ({ ok: true, provided: false } as const);
      if (!settingsValidation.ok) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: settingsValidation.message,
        });
        return;
      }

      try {
        const now = Date.now();
        const result = await db.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(userState)
            .where(eq(userState.userId, authUser.id))
            .limit(1);
          const existing = existingRows[0];

          const curFavs = parseJsonSafe<string[]>(existing?.favoritesJson, []);
          const incFavs = sanitizeStringArray(body.favorites, 2000) || [];
          const mergedFavs = Array.from(new Set([...curFavs, ...incFavs])).slice(
            0,
            2000
          );

          const curAlbums = parseJsonSafe<string[]>(existing?.savedAlbumsJson, []);
          const incAlbums = sanitizeStringArray(body.savedAlbums, 1000) || [];
          const mergedAlbums = Array.from(
            new Set([...curAlbums, ...incAlbums])
          ).slice(0, 1000);

          type PlLike = { id?: string; name?: string; [k: string]: unknown };
          const curPlaylists = parseJsonSafe<PlLike[]>(existing?.playlistsJson, []);
          const incPlaylists = Array.isArray(body.playlists)
            ? (body.playlists as PlLike[])
            : [];
          const existingPlIds = new Set(
            curPlaylists.map((p) => p.id).filter(Boolean)
          );
          const mergedPlaylists = [...curPlaylists];
          for (const pl of incPlaylists) {
            if (pl && typeof pl === 'object' && pl.id && !existingPlIds.has(pl.id)) {
              existingPlIds.add(pl.id);
              mergedPlaylists.push(pl);
              if (mergedPlaylists.length >= 250) break;
            }
          }

          const curLyricsOv = parseJsonSafe<Record<string, unknown>>(
            existing?.lyricsOverridesJson,
            {}
          );
          const incLyricsOv = sanitizePlainRecord(body.lyricsOverrides, 500) || {};
          const mergedLyricsOv = { ...incLyricsOv, ...curLyricsOv };

          const curMetaOv = parseJsonSafe<Record<string, unknown>>(
            existing?.metadataOverridesJson,
            {}
          );
          const incMetaOv = sanitizePlainRecord(body.metadataOverrides, 500) || {};
          const mergedMetaOv = { ...incMetaOv, ...curMetaOv };

          const curCache = parseJsonSafe<Record<string, unknown>>(
            existing?.trackCacheJson,
            {}
          );
          const incCache = sanitizePlainRecord(body.trackCache, 400) || {};
          const mergedCacheEntries = Object.entries({ ...incCache, ...curCache }).slice(
            0,
            400
          );
          const mergedCache = Object.fromEntries(mergedCacheEntries);

          const settingsJson = settingsValidation.provided
            ? settingsValidation.json
            : existing?.settingsJson ?? null;

          await tx
            .insert(userState)
            .values({
              userId: authUser.id,
              settingsJson,
              favoritesJson: JSON.stringify(mergedFavs),
              savedAlbumsJson: JSON.stringify(mergedAlbums),
              playlistsJson: JSON.stringify(mergedPlaylists),
              lyricsOverridesJson: JSON.stringify(mergedLyricsOv),
              metadataOverridesJson: JSON.stringify(mergedMetaOv),
              trackCacheJson: JSON.stringify(mergedCache),
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: userState.userId,
              set: {
                settingsJson,
                favoritesJson: JSON.stringify(mergedFavs),
                savedAlbumsJson: JSON.stringify(mergedAlbums),
                playlistsJson: JSON.stringify(mergedPlaylists),
                lyricsOverridesJson: JSON.stringify(mergedLyricsOv),
                metadataOverridesJson: JSON.stringify(mergedMetaOv),
                trackCacheJson: JSON.stringify(mergedCache),
                updatedAt: now,
              },
            });

          return {
            settingsJson,
            mergedFavs,
            mergedAlbums,
            mergedPlaylists,
            mergedLyricsOv,
            mergedMetaOv,
            mergedCache,
          };
        });

        res.json({
          ok: true,
          settings: parseJsonSafe(result.settingsJson, null),
          favorites: result.mergedFavs,
          savedAlbums: result.mergedAlbums,
          playlists: result.mergedPlaylists,
          lyricsOverrides: result.mergedLyricsOv,
          metadataOverrides: result.mergedMetaOv,
          trackCache: result.mergedCache,
          updatedAt: now,
        });
      } catch (err) {
        console.error(
          `[VYBE UserData] POST /api/user/data/import failed for user=${authUser.id}:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to import account data.',
        });
      }
    }
  );

  app.get('/api/user/playlist-usage', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const usage = await getPlaylistUsageMapForUser(authUser.id);
      res.json({ playlistUsage: usage });
    } catch (err) {
      console.error(
        '[VYBE UserData] GET /api/user/playlist-usage failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load playlist playback usage.',
      });
    }
  });

  app.post('/api/user/playlist-usage', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({
        error: 'FORBIDDEN_ORIGIN',
        message: 'Request origin is not permitted.',
      });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as { playlistId?: unknown; kind?: unknown };
    const playlistId =
      typeof body.playlistId === 'string' ? body.playlistId.trim() : '';
    const kind =
      body.kind === 'local'
        ? 'local'
        : body.kind === 'spotify'
          ? 'spotify'
          : null;
    if (!playlistId || playlistId.length > 160 || !kind) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Valid playlistId and kind ("local" or "spotify") are required.',
      });
      return;
    }
    try {
      const record = await recordPlaylistUsageForUser(authUser.id, playlistId, kind);
      res.json({ ok: true, record });
    } catch (err) {
      console.error(
        `[VYBE UserData] POST /api/user/playlist-usage failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to record playlist playback usage.',
      });
    }
  });
}

// Per-user Spotify OAuth & token storage helpers
export interface StoredSpotifySession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope: string;
  userId?: string;
  displayName?: string;
  product?: string;
  country?: string;
  avatarUrl?: string | null;
}

export async function getUserSpotifyConnection(
  vybeUserId: string
): Promise<StoredSpotifySession | null> {
  await ensureTokenEncryptionReady();
  const rows = await db
    .select()
    .from(spotifyConnections)
    .where(eq(spotifyConnections.userId, vybeUserId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const accessDec = decryptSecretToken(row.accessToken);
  const refreshDec = decryptSecretToken(row.refreshToken);

  if (accessDec.decryptFailed || refreshDec.decryptFailed) {
    console.warn(
      `[VYBE Spotify] Stored token ciphertext for user=${vybeUserId} could not be decrypted (check VYBE_TOKEN_ENCRYPTION_KEY consistency). Clearing stale record.`
    );
    await db
      .delete(spotifyConnections)
      .where(eq(spotifyConnections.userId, vybeUserId));
    return null;
  }

  const now = Date.now();
  if (now >= row.expiresAt && !refreshDec.value) {
    await db
      .delete(spotifyConnections)
      .where(eq(spotifyConnections.userId, vybeUserId));
    return null;
  }

  if (
    (accessDec.wasPlaintext && accessDec.value) ||
    (refreshDec.wasPlaintext && refreshDec.value)
  ) {
    const encAccess = encryptSecretToken(accessDec.value) || row.accessToken;
    const encRefresh = refreshDec.value
      ? encryptSecretToken(refreshDec.value)
      : row.refreshToken;
    await db
      .update(spotifyConnections)
      .set({
        accessToken: encAccess,
        refreshToken: encRefresh ?? null,
      })
      .where(eq(spotifyConnections.userId, vybeUserId));
  }

  return {
    accessToken: accessDec.value || '',
    refreshToken: refreshDec.value ?? undefined,
    expiresAt: row.expiresAt,
    scope: row.scope || '',
    userId: row.spotifyUserId ?? undefined,
    displayName: row.displayName ?? undefined,
    product: row.product ?? undefined,
    country: row.country ?? undefined,
    avatarUrl: row.avatarUrl ?? null,
  };
}

export async function upsertUserSpotifyConnection(
  vybeUserId: string,
  session: StoredSpotifySession,
  options?: { replaceProfile?: boolean }
): Promise<void> {
  await ensureDatabaseReady();
  await ensureTokenEncryptionReady();
  const now = Date.now();
  const encryptedAccess = encryptSecretToken(session.accessToken) || '';
  const encryptedRefresh = session.refreshToken
    ? encryptSecretToken(session.refreshToken)
    : null;
  const replaceProfile = options?.replaceProfile === true;

  if (replaceProfile) {
    await db
      .insert(spotifyConnections)
      .values({
        userId: vybeUserId,
        accessToken: encryptedAccess,
        refreshToken: encryptedRefresh,
        expiresAt: session.expiresAt,
        scope: session.scope || '',
        spotifyUserId: session.userId ?? null,
        displayName: session.displayName ?? null,
        product: session.product ?? null,
        country: session.country ?? null,
        avatarUrl: session.avatarUrl ?? null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: spotifyConnections.userId,
        set: {
          accessToken: encryptedAccess,
          refreshToken: sql`COALESCE(
            ${encryptedRefresh},
            CASE
              WHEN ${spotifyConnections.spotifyUserId} IS NOT NULL
               AND CAST(${session.userId ?? null} AS TEXT) IS NOT NULL
               AND ${spotifyConnections.spotifyUserId} = CAST(${session.userId ?? null} AS TEXT)
              THEN ${spotifyConnections.refreshToken}
              ELSE NULL
            END
          )`,
          expiresAt: session.expiresAt,
          scope: session.scope || '',
          spotifyUserId: session.userId ?? null,
          displayName: session.displayName ?? null,
          product: session.product ?? null,
          country: session.country ?? null,
          avatarUrl: session.avatarUrl ?? null,
          updatedAt: now,
        },
      });
    return;
  }

  await db
    .insert(spotifyConnections)
    .values({
      userId: vybeUserId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt: session.expiresAt,
      scope: session.scope || '',
      spotifyUserId: session.userId ?? null,
      displayName: session.displayName ?? null,
      product: session.product ?? null,
      country: session.country ?? null,
      avatarUrl: session.avatarUrl ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: spotifyConnections.userId,
      set: {
        accessToken: encryptedAccess,
        refreshToken: sql`COALESCE(${encryptedRefresh}, ${spotifyConnections.refreshToken})`,
        expiresAt: session.expiresAt,
        scope: session.scope || '',
        spotifyUserId: sql`COALESCE(${session.userId ?? null}, ${spotifyConnections.spotifyUserId})`,
        displayName: sql`COALESCE(${session.displayName ?? null}, ${spotifyConnections.displayName})`,
        product: sql`COALESCE(${session.product ?? null}, ${spotifyConnections.product})`,
        country: sql`COALESCE(${session.country ?? null}, ${spotifyConnections.country})`,
        avatarUrl: sql`COALESCE(${session.avatarUrl ?? null}, ${spotifyConnections.avatarUrl})`,
        updatedAt: now,
      },
    });
}

export async function deleteUserSpotifyConnection(vybeUserId: string): Promise<void> {
  await ensureDatabaseReady();
  await db
    .delete(spotifyConnections)
    .where(eq(spotifyConnections.userId, vybeUserId));
}

export async function savePendingSpotifyAuth(params: {
  state: string;
  vybeUserId: string;
  codeVerifier: string;
  redirectUri: string;
  openerOrigin: string;
  createdAt: number;
}): Promise<void> {
  await ensureDatabaseReady();
  await db
    .delete(spotifyPendingAuth)
    .where(lte(spotifyPendingAuth.createdAt, params.createdAt - 10 * 60 * 1000));
  await db.insert(spotifyPendingAuth).values({
    state: params.state,
    userId: params.vybeUserId,
    codeVerifier: params.codeVerifier,
    redirectUri: params.redirectUri,
    openerOrigin: params.openerOrigin,
    createdAt: params.createdAt,
  });
}

export async function consumePendingSpotifyAuth(
  state: string
): Promise<(DbSpotifyPendingRow & { vybeUserId: string }) | null> {
  if (!state) return null;
  await ensureDatabaseReady();
  const rows = await db
    .select()
    .from(spotifyPendingAuth)
    .where(eq(spotifyPendingAuth.state, state))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  await db
    .delete(spotifyPendingAuth)
    .where(and(eq(spotifyPendingAuth.state, state)));
  return { ...row, vybeUserId: row.userId };
}
