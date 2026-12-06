import express, { type Express, type Request, type Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import { decryptSecretToken, encryptSecretToken } from './crypto.ts';
import {
  getDb,
  type DbPlaylistUsageRow,
  type DbSpotifyConnectionRow,
  type DbSpotifyPendingRow,
  type DbUserStateRow,
} from './db.ts';

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getUserStateSummary(userId: string) {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM user_state WHERE user_id = ?')
    .get(userId) as DbUserStateRow | undefined;
  return {
    rawSettings: row?.settings_json ?? null,
    rawFavorites: row?.favorites_json ?? null,
    rawSavedAlbums: row?.saved_albums_json ?? null,
    rawPlaylists: row?.playlists_json ?? null,
    rawLyricsOverrides: row?.lyrics_overrides_json ?? null,
    rawMetadataOverrides: row?.metadata_overrides_json ?? null,
    rawTrackCache: row?.track_cache_json ?? null,
    updatedAt: row?.updated_at ?? 0,
  };
}

export interface PlaylistUsageRecordServer {
  playlistId: string;
  kind: 'local' | 'spotify';
  playCount: number;
  lastPlayedAt: number;
}

export function getPlaylistUsageMapForUser(
  userId: string
): Record<string, PlaylistUsageRecordServer> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT user_id, playlist_id, kind, play_count, last_played_at
       FROM playlist_usage
       WHERE user_id = ?
       ORDER BY last_played_at DESC
       LIMIT 500`
    )
    .all(userId) as unknown as DbPlaylistUsageRow[];
  const out: Record<string, PlaylistUsageRecordServer> = {};
  for (const r of rows) {
    if (!r?.playlist_id) continue;
    out[r.playlist_id] = {
      playlistId: r.playlist_id,
      kind: r.kind === 'local' ? 'local' : 'spotify',
      playCount: Math.max(1, Number(r.play_count || 1)),
      lastPlayedAt: Number(r.last_played_at || 0),
    };
  }
  return out;
}

export function recordPlaylistUsageForUser(
  userId: string,
  playlistId: string,
  kind: 'local' | 'spotify'
): PlaylistUsageRecordServer {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO playlist_usage (user_id, playlist_id, kind, play_count, last_played_at)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(user_id, playlist_id) DO UPDATE SET
       kind = excluded.kind,
       play_count = playlist_usage.play_count + 1,
       last_played_at = excluded.last_played_at`
  ).run(userId, playlistId, kind, now);
  const row = db
    .prepare(
      'SELECT user_id, playlist_id, kind, play_count, last_played_at FROM playlist_usage WHERE user_id = ? AND playlist_id = ?'
    )
    .get(userId, playlistId) as unknown as DbPlaylistUsageRow | undefined;
  return {
    playlistId,
    kind,
    playCount: Math.max(1, Number(row?.play_count || 1)),
    lastPlayedAt: Number(row?.last_played_at || now),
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
    if (typeof k === 'string' && k.length > 0 && k.length <= 160 && v && typeof v === 'object') {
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

  app.get('/api/user/data', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authUser = getReqAuthUser(req)!;
      const db = getDb();
      const row = db
        .prepare('SELECT * FROM user_state WHERE user_id = ?')
        .get(authUser.id) as DbUserStateRow | undefined;

      const playlistUsage = getPlaylistUsageMapForUser(authUser.id);
      const hasSavedState = Boolean(
        (row &&
          (row.settings_json ||
            row.favorites_json ||
            row.saved_albums_json ||
            row.playlists_json ||
            row.lyrics_overrides_json ||
            row.metadata_overrides_json)) ||
          Object.keys(playlistUsage).length > 0
      );

      res.json({
        hasSavedState,
        settings: parseJsonSafe(row?.settings_json, null),
        favorites: parseJsonSafe<string[]>(row?.favorites_json, []),
        savedAlbums: parseJsonSafe<string[]>(row?.saved_albums_json, []),
        playlists: parseJsonSafe<unknown[]>(row?.playlists_json, []),
        lyricsOverrides: parseJsonSafe<Record<string, unknown>>(
          row?.lyrics_overrides_json,
          {}
        ),
        metadataOverrides: parseJsonSafe<Record<string, unknown>>(
          row?.metadata_overrides_json,
          {}
        ),
        trackCache: parseJsonSafe<Record<string, unknown>>(row?.track_cache_json, {}),
        playlistUsage,
        updatedAt: row?.updated_at ?? 0,
      });
    } catch (err) {
      console.error(
        '[VYBE UserData] GET /api/user/data failed:',
        err instanceof Error ? err.message : String(err)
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
    (req: Request, res: Response) => {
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

      const db = getDb();
      let txOpen = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        txOpen = true;

        const existing = db
          .prepare('SELECT * FROM user_state WHERE user_id = ?')
          .get(authUser.id) as DbUserStateRow | undefined;

        const settingsJson = settingsValidation.provided
          ? settingsValidation.json
          : existing?.settings_json ?? null;

        const favs = sanitizeStringArray(body.favorites, 2000);
        const favoritesJson = favs ? JSON.stringify(favs) : existing?.favorites_json ?? null;

        const albs = sanitizeStringArray(body.savedAlbums, 1000);
        const savedAlbumsJson = albs ? JSON.stringify(albs) : existing?.saved_albums_json ?? null;

        const playlistsJson = Array.isArray(body.playlists)
          ? JSON.stringify(body.playlists.slice(0, 250))
          : existing?.playlists_json ?? null;

        const lyricsOv = sanitizePlainRecord(body.lyricsOverrides, 500);
        const lyricsOverridesJson = lyricsOv
          ? JSON.stringify(lyricsOv)
          : existing?.lyrics_overrides_json ?? null;

        const metaOv = sanitizePlainRecord(body.metadataOverrides, 500);
        const metadataOverridesJson = metaOv
          ? JSON.stringify(metaOv)
          : existing?.metadata_overrides_json ?? null;

        const trackCache = sanitizePlainRecord(body.trackCache, 400);
        const trackCacheJson = trackCache
          ? JSON.stringify(trackCache)
          : existing?.track_cache_json ?? null;

        const now = Date.now();
        db.prepare(
          `INSERT INTO user_state (
             user_id, settings_json, favorites_json, saved_albums_json,
             playlists_json, lyrics_overrides_json, metadata_overrides_json,
             track_cache_json, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             settings_json = excluded.settings_json,
             favorites_json = excluded.favorites_json,
             saved_albums_json = excluded.saved_albums_json,
             playlists_json = excluded.playlists_json,
             lyrics_overrides_json = excluded.lyrics_overrides_json,
             metadata_overrides_json = excluded.metadata_overrides_json,
             track_cache_json = excluded.track_cache_json,
             updated_at = excluded.updated_at`
        ).run(
          authUser.id,
          settingsJson,
          favoritesJson,
          savedAlbumsJson,
          playlistsJson,
          lyricsOverridesJson,
          metadataOverridesJson,
          trackCacheJson,
          now
        );

        db.exec('COMMIT');
        txOpen = false;

        res.json({
          ok: true,
          updatedAt: now,
          clientWriteSeq:
            typeof body.clientWriteSeq === 'number' && Number.isFinite(body.clientWriteSeq)
              ? body.clientWriteSeq
              : undefined,
        });
      } catch (err) {
        if (txOpen) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // Ignore rollback error
          }
        }
        console.error(
          `[VYBE UserData] PUT /api/user/data failed for user=${authUser.id}:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to persist user settings to the database.',
        });
      }
    }
  );

  // Safe local data merge import (preserves existing account items, dedupes cleanly)
  app.post(
    '/api/user/data/import',
    largeJson,
    handleBodyParserError,
    requireAuth,
    (req: Request, res: Response) => {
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

      const db = getDb();
      let txOpen = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        txOpen = true;

        const existing = db
          .prepare('SELECT * FROM user_state WHERE user_id = ?')
          .get(authUser.id) as DbUserStateRow | undefined;

        const curFavs = parseJsonSafe<string[]>(existing?.favorites_json, []);
        const incFavs = sanitizeStringArray(body.favorites, 2000) || [];
        const mergedFavs = Array.from(new Set([...curFavs, ...incFavs])).slice(0, 2000);

        const curAlbums = parseJsonSafe<string[]>(existing?.saved_albums_json, []);
        const incAlbums = sanitizeStringArray(body.savedAlbums, 1000) || [];
        const mergedAlbums = Array.from(new Set([...curAlbums, ...incAlbums])).slice(0, 1000);

        type PlLike = { id?: string; name?: string; [k: string]: unknown };
        const curPlaylists = parseJsonSafe<PlLike[]>(existing?.playlists_json, []);
        const incPlaylists = Array.isArray(body.playlists)
          ? (body.playlists as PlLike[])
          : [];
        const existingPlIds = new Set(curPlaylists.map((p) => p.id).filter(Boolean));
        const mergedPlaylists = [...curPlaylists];
        for (const pl of incPlaylists) {
          if (pl && typeof pl === 'object' && pl.id && !existingPlIds.has(pl.id)) {
            existingPlIds.add(pl.id);
            mergedPlaylists.push(pl);
            if (mergedPlaylists.length >= 250) break;
          }
        }

        const curLyricsOv = parseJsonSafe<Record<string, unknown>>(
          existing?.lyrics_overrides_json,
          {}
        );
        const incLyricsOv = sanitizePlainRecord(body.lyricsOverrides, 500) || {};
        const mergedLyricsOv = { ...incLyricsOv, ...curLyricsOv };

        const curMetaOv = parseJsonSafe<Record<string, unknown>>(
          existing?.metadata_overrides_json,
          {}
        );
        const incMetaOv = sanitizePlainRecord(body.metadataOverrides, 500) || {};
        const mergedMetaOv = { ...incMetaOv, ...curMetaOv };

        const curCache = parseJsonSafe<Record<string, unknown>>(
          existing?.track_cache_json,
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
          : existing?.settings_json ?? null;

        const now = Date.now();
        db.prepare(
          `INSERT INTO user_state (
             user_id, settings_json, favorites_json, saved_albums_json,
             playlists_json, lyrics_overrides_json, metadata_overrides_json,
             track_cache_json, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             settings_json = excluded.settings_json,
             favorites_json = excluded.favorites_json,
             saved_albums_json = excluded.saved_albums_json,
             playlists_json = excluded.playlists_json,
             lyrics_overrides_json = excluded.lyrics_overrides_json,
             metadata_overrides_json = excluded.metadata_overrides_json,
             track_cache_json = excluded.track_cache_json,
             updated_at = excluded.updated_at`
        ).run(
          authUser.id,
          settingsJson,
          JSON.stringify(mergedFavs),
          JSON.stringify(mergedAlbums),
          JSON.stringify(mergedPlaylists),
          JSON.stringify(mergedLyricsOv),
          JSON.stringify(mergedMetaOv),
          JSON.stringify(mergedCache),
          now
        );

        db.exec('COMMIT');
        txOpen = false;

        res.json({
          ok: true,
          settings: parseJsonSafe(settingsJson, null),
          favorites: mergedFavs,
          savedAlbums: mergedAlbums,
          playlists: mergedPlaylists,
          lyricsOverrides: mergedLyricsOv,
          metadataOverrides: mergedMetaOv,
          trackCache: mergedCache,
          updatedAt: now,
        });
      } catch (err) {
        if (txOpen) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // Ignore rollback error
          }
        }
        console.error(
          `[VYBE UserData] POST /api/user/data/import failed for user=${authUser.id}:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to import account data.',
        });
      }
    }
  );

  app.get('/api/user/playlist-usage', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const usage = getPlaylistUsageMapForUser(authUser.id);
      res.json({ playlistUsage: usage });
    } catch (err) {
      console.error(
        '[VYBE UserData] GET /api/user/playlist-usage failed:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load playlist playback usage.',
      });
    }
  });

  app.post('/api/user/playlist-usage', requireAuth, (req: Request, res: Response) => {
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
    const kind = body.kind === 'local' ? 'local' : body.kind === 'spotify' ? 'spotify' : null;
    if (!playlistId || playlistId.length > 160 || !kind) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Valid playlistId and kind ("local" or "spotify") are required.',
      });
      return;
    }
    try {
      const record = recordPlaylistUsageForUser(authUser.id, playlistId, kind);
      res.json({ ok: true, record });
    } catch (err) {
      console.error(
        `[VYBE UserData] POST /api/user/playlist-usage failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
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

export function getUserSpotifyConnection(
  vybeUserId: string
): StoredSpotifySession | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM spotify_connections WHERE user_id = ?')
    .get(vybeUserId) as DbSpotifyConnectionRow | undefined;
  if (!row) return null;

  const accessDec = decryptSecretToken(row.access_token);
  const refreshDec = decryptSecretToken(row.refresh_token);

  if (accessDec.decryptFailed || refreshDec.decryptFailed) {
    console.warn(
      `[VYBE Spotify] Stored token ciphertext for user=${vybeUserId} could not be decrypted (check VYBE_TOKEN_ENCRYPTION_KEY consistency). Clearing stale record.`
    );
    db.prepare('DELETE FROM spotify_connections WHERE user_id = ?').run(vybeUserId);
    return null;
  }

  const now = Date.now();
  if (now >= row.expires_at && !refreshDec.value) {
    db.prepare('DELETE FROM spotify_connections WHERE user_id = ?').run(vybeUserId);
    return null;
  }

  // Transparently migrate legacy plaintext rows to encrypted-at-rest format
  if (
    (accessDec.wasPlaintext && accessDec.value) ||
    (refreshDec.wasPlaintext && refreshDec.value)
  ) {
    const encAccess = encryptSecretToken(accessDec.value) || row.access_token;
    const encRefresh = refreshDec.value
      ? encryptSecretToken(refreshDec.value)
      : row.refresh_token;
    db.prepare(
      'UPDATE spotify_connections SET access_token = ?, refresh_token = ? WHERE user_id = ?'
    ).run(encAccess, encRefresh ?? null, vybeUserId);
  }

  return {
    accessToken: accessDec.value || '',
    refreshToken: refreshDec.value ?? undefined,
    expiresAt: row.expires_at,
    scope: row.scope || '',
    userId: row.spotify_user_id ?? undefined,
    displayName: row.display_name ?? undefined,
    product: row.product ?? undefined,
    country: row.country ?? undefined,
    avatarUrl: row.avatar_url ?? null,
  };
}

export function upsertUserSpotifyConnection(
  vybeUserId: string,
  session: StoredSpotifySession,
  options?: { replaceProfile?: boolean }
): void {
  const db = getDb();
  const now = Date.now();
  const encryptedAccess = encryptSecretToken(session.accessToken) || '';
  const encryptedRefresh = session.refreshToken
    ? encryptSecretToken(session.refreshToken)
    : null;
  const replaceProfile = options?.replaceProfile === true;

  if (replaceProfile) {
    db.prepare(
      `INSERT INTO spotify_connections (
         user_id, access_token, refresh_token, expires_at, scope,
         spotify_user_id, display_name, product, country, avatar_url, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         access_token = excluded.access_token,
         refresh_token = COALESCE(
           excluded.refresh_token,
           CASE
             WHEN spotify_connections.spotify_user_id IS NOT NULL
              AND excluded.spotify_user_id IS NOT NULL
              AND spotify_connections.spotify_user_id = excluded.spotify_user_id
             THEN spotify_connections.refresh_token
             ELSE NULL
           END
         ),
         expires_at = excluded.expires_at,
         scope = excluded.scope,
         spotify_user_id = excluded.spotify_user_id,
         display_name = excluded.display_name,
         product = excluded.product,
         country = excluded.country,
         avatar_url = excluded.avatar_url,
         updated_at = excluded.updated_at`
    ).run(
      vybeUserId,
      encryptedAccess,
      encryptedRefresh,
      session.expiresAt,
      session.scope || '',
      session.userId ?? null,
      session.displayName ?? null,
      session.product ?? null,
      session.country ?? null,
      session.avatarUrl ?? null,
      now
    );
    return;
  }

  db.prepare(
    `INSERT INTO spotify_connections (
       user_id, access_token, refresh_token, expires_at, scope,
       spotify_user_id, display_name, product, country, avatar_url, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       access_token = excluded.access_token,
       refresh_token = COALESCE(excluded.refresh_token, spotify_connections.refresh_token),
       expires_at = excluded.expires_at,
       scope = excluded.scope,
       spotify_user_id = COALESCE(excluded.spotify_user_id, spotify_connections.spotify_user_id),
       display_name = COALESCE(excluded.display_name, spotify_connections.display_name),
       product = COALESCE(excluded.product, spotify_connections.product),
       country = COALESCE(excluded.country, spotify_connections.country),
       avatar_url = COALESCE(excluded.avatar_url, spotify_connections.avatar_url),
       updated_at = excluded.updated_at`
  ).run(
    vybeUserId,
    encryptedAccess,
    encryptedRefresh,
    session.expiresAt,
    session.scope || '',
    session.userId ?? null,
    session.displayName ?? null,
    session.product ?? null,
    session.country ?? null,
    session.avatarUrl ?? null,
    now
  );
}

export function deleteUserSpotifyConnection(vybeUserId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM spotify_connections WHERE user_id = ?').run(vybeUserId);
}

export function savePendingSpotifyAuth(params: {
  state: string;
  vybeUserId: string;
  codeVerifier: string;
  redirectUri: string;
  openerOrigin: string;
  createdAt: number;
}): void {
  const db = getDb();
  db.prepare('DELETE FROM spotify_pending_auth WHERE created_at <= ?').run(
    params.createdAt - 10 * 60 * 1000
  );
  db.prepare(
    `INSERT INTO spotify_pending_auth (state, user_id, code_verifier, redirect_uri, opener_origin, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    params.state,
    params.vybeUserId,
    params.codeVerifier,
    params.redirectUri,
    params.openerOrigin,
    params.createdAt
  );
}

export function consumePendingSpotifyAuth(
  state: string
): (DbSpotifyPendingRow & { vybeUserId: string }) | null {
  if (!state) return null;
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM spotify_pending_auth WHERE state = ?')
    .get(state) as DbSpotifyPendingRow | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM spotify_pending_auth WHERE state = ?').run(state);
  return { ...row, vybeUserId: row.user_id };
}
