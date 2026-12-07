import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import { getDb, type DbListeningEventRow } from './db.ts';
import { getUserSpotifyConnection, parseJsonSafe } from './userData.ts';

export type ReplayRange = 'today' | '7d' | '30d' | 'year' | 'all';

const MAX_HEARTBEAT_LISTEND_MS = 65_000;
const MIN_HEARTBEAT_LISTEND_MS = 1_000;

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function sanitizeDayKey(raw: unknown, fallbackTs: number): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  const d = new Date(fallbackTs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function sanitizeHour(raw: unknown, fallbackTs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const h = Math.floor(raw);
    if (h >= 0 && h <= 23) return h;
  }
  return new Date(fallbackTs).getHours();
}

function sanitizeGenres(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const g of raw) {
    if (typeof g === 'string' && g.trim()) {
      const clean = g.trim().toLowerCase().slice(0, 48);
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
        if (out.length >= 6) break;
      }
    }
  }
  return out;
}

function computeRangeStartMs(range: ReplayRange, now: number): number {
  const d = new Date(now);
  if (range === 'today') {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  if (range === '7d') {
    return now - 7 * 24 * 60 * 60 * 1000;
  }
  if (range === '30d') {
    return now - 30 * 24 * 60 * 60 * 1000;
  }
  if (range === 'year') {
    return new Date(d.getFullYear(), 0, 1).getTime();
  }
  return 0;
}

function computeStreakDays(dayKeysDesc: string[], todayKey: string): number {
  if (dayKeysDesc.length === 0) return 0;
  const set = new Set(dayKeysDesc);
  const parseKey = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  const fmtUtc = (ms: number) => {
    const dt = new Date(ms);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
  };

  let cursorMs = parseKey(todayKey);
  if (!set.has(todayKey)) {
    const yestKey = fmtUtc(cursorMs - 86_400_000);
    if (!set.has(yestKey)) return 0;
    cursorMs -= 86_400_000;
  }
  let streak = 0;
  while (set.has(fmtUtc(cursorMs))) {
    streak += 1;
    cursorMs -= 86_400_000;
    if (streak > 1095) break;
  }
  return streak;
}

export interface ReplayHeartbeatResult {
  recorded: boolean;
  deduplicated?: boolean;
  listenedMs: number;
}

export function recordListeningHeartbeat(
  userId: string,
  payload: {
    sessionNonce?: unknown;
    spotifyUserId?: unknown;
    trackId?: unknown;
    trackTitle?: unknown;
    artistId?: unknown;
    artistName?: unknown;
    albumId?: unknown;
    albumTitle?: unknown;
    artwork?: unknown;
    genres?: unknown;
    sourceType?: unknown;
    listenedMs?: unknown;
    trackDurationMs?: unknown;
    startedAt?: unknown;
    endedAt?: unknown;
    dayKey?: unknown;
    hourOfDay?: unknown;
    roomId?: unknown;
    isNewPlay?: unknown;
  }
): { ok: true; result: ReplayHeartbeatResult } | { ok: false; message: string } {
  const sessionNonce = sanitizeText(payload.sessionNonce, 128);
  const trackId = sanitizeText(payload.trackId, 160);
  const trackTitle = sanitizeText(payload.trackTitle, 200);
  const artistName = sanitizeText(payload.artistName, 160);

  if (!sessionNonce || sessionNonce.length < 8) {
    return { ok: false, message: 'Valid sessionNonce is required.' };
  }
  if (!trackId || !trackTitle || !artistName) {
    return { ok: false, message: 'Track id, title, and artistName are required.' };
  }

  const rawMs =
    typeof payload.listenedMs === 'number' && Number.isFinite(payload.listenedMs)
      ? Math.round(payload.listenedMs)
      : 0;

  if (rawMs < MIN_HEARTBEAT_LISTEND_MS) {
    return {
      ok: true,
      result: { recorded: false, listenedMs: 0 },
    };
  }

  const listenedMs = Math.min(MAX_HEARTBEAT_LISTEND_MS, rawMs);
  const now = Date.now();
  const endedAt =
    typeof payload.endedAt === 'number' &&
    Number.isFinite(payload.endedAt) &&
    payload.endedAt > now - 7 * 86_400_000 &&
    payload.endedAt <= now + 60_000
      ? Math.round(payload.endedAt)
      : now;
  const startedAt =
    typeof payload.startedAt === 'number' &&
    Number.isFinite(payload.startedAt) &&
    payload.startedAt <= endedAt
      ? Math.max(endedAt - listenedMs - 10_000, Math.round(payload.startedAt))
      : endedAt - listenedMs;

  const sourceType = payload.sourceType === 'local' ? 'local' : 'spotify';
  const spConn = getUserSpotifyConnection(userId);
  const requestedSpId = sanitizeText(payload.spotifyUserId, 120);
  const spotifyUserId =
    sourceType === 'local'
      ? 'local'
      : requestedSpId || spConn?.userId || 'spotify_connected';

  const artistId = sanitizeText(payload.artistId, 160);
  const albumId = sanitizeText(payload.albumId, 160);
  const albumTitle = sanitizeText(payload.albumTitle, 200);
  const artwork = sanitizeText(payload.artwork, 500);
  const genresJson = JSON.stringify(sanitizeGenres(payload.genres));
  const trackDurationMs =
    typeof payload.trackDurationMs === 'number' &&
    Number.isFinite(payload.trackDurationMs) &&
    payload.trackDurationMs >= 0
      ? Math.min(86_400_000, Math.round(payload.trackDurationMs))
      : 0;
  const dayKey = sanitizeDayKey(payload.dayKey, endedAt);
  const hourOfDay = sanitizeHour(payload.hourOfDay, endedAt);
  const roomId = sanitizeText(payload.roomId, 120) || null;
  const isNewPlay = payload.isNewPlay === false ? 0 : 1;

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM listening_events WHERE user_id = ? AND session_nonce = ?')
    .get(userId, sessionNonce) as { id: string } | undefined;
  if (existing) {
    return {
      ok: true,
      result: { recorded: false, deduplicated: true, listenedMs: 0 },
    };
  }

  db.prepare(
    `INSERT INTO listening_events (
       id, user_id, spotify_user_id, track_id, track_title, artist_id, artist_name,
       album_id, album_title, artwork, genres_json, source_type,
       listened_ms, track_duration_ms, started_at, ended_at,
       day_key, hour_of_day, room_id, session_nonce, is_new_play
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    spotifyUserId,
    trackId,
    trackTitle,
    artistId,
    artistName,
    albumId,
    albumTitle,
    artwork,
    genresJson,
    sourceType,
    listenedMs,
    trackDurationMs,
    startedAt,
    endedAt,
    dayKey,
    hourOfDay,
    roomId,
    sessionNonce,
    isNewPlay
  );

  return {
    ok: true,
    result: { recorded: true, listenedMs },
  };
}

export function buildReplaySummaryForUser(
  userId: string,
  options: {
    range?: ReplayRange;
    accountScope?: string;
    todayKey?: string;
  } = {}
) {
  const range: ReplayRange =
    options.range === 'today' ||
    options.range === '7d' ||
    options.range === '30d' ||
    options.range === 'year'
      ? options.range
      : 'all';

  const db = getDb();
  const now = Date.now();
  const rangeStartMs = computeRangeStartMs(range, now);
  const todayKey = sanitizeDayKey(options.todayKey, now);

  const spConn = getUserSpotifyConnection(userId);
  const accountScopesRows = db
    .prepare(
      `SELECT spotify_user_id, COUNT(*) AS events_count, SUM(listened_ms) AS total_ms
       FROM listening_events
       WHERE user_id = ?
       GROUP BY spotify_user_id
       ORDER BY total_ms DESC`
    )
    .all(userId) as Array<{
    spotify_user_id: string;
    events_count: number;
    total_ms: number;
  }>;

  const requestedScope = sanitizeText(options.accountScope, 120);
  const activeScope =
    requestedScope && requestedScope !== 'all'
      ? requestedScope
      : spConn?.userId && requestedScope === 'current'
        ? spConn.userId
        : 'all';

  const allTimeRows = (
    activeScope === 'all'
      ? db
          .prepare(
            `SELECT * FROM listening_events WHERE user_id = ? ORDER BY ended_at ASC`
          )
          .all(userId)
      : db
          .prepare(
            `SELECT * FROM listening_events
             WHERE user_id = ? AND spotify_user_id = ?
             ORDER BY ended_at ASC`
          )
          .all(userId, activeScope)
  ) as unknown as DbListeningEventRow[];

  const trackingStartedAt = allTimeRows.length > 0 ? allTimeRows[0].started_at : null;

  // Determine first-ever artist observation timestamp across user's scoped history
  const artistFirstSeen = new Map<string, number>();
  for (const row of allTimeRows) {
    const artistKey = row.artist_id || row.artist_name.toLowerCase();
    const prev = artistFirstSeen.get(artistKey);
    if (prev === undefined || row.started_at < prev) {
      artistFirstSeen.set(artistKey, row.started_at);
    }
  }

  const rows = allTimeRows.filter((r) => r.ended_at >= rangeStartMs);

  let totalListenedMs = 0;
  let totalPlays = 0;

  const trackAgg = new Map<
    string,
    {
      trackId: string;
      title: string;
      artistId: string;
      artistName: string;
      albumId: string;
      albumTitle: string;
      artwork: string;
      sourceType: string;
      listenedMs: number;
      plays: number;
      lastPlayedAt: number;
    }
  >();

  const artistAgg = new Map<
    string,
    {
      artistKey: string;
      artistId: string;
      artistName: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      trackIds: Set<string>;
      genres: Set<string>;
      firstSeenAt: number;
    }
  >();

  const albumAgg = new Map<
    string,
    {
      albumKey: string;
      albumId: string;
      albumTitle: string;
      artistName: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      trackIds: Set<string>;
    }
  >();

  const hourlyMs = new Array<number>(24).fill(0);
  const dailyMap = new Map<string, { dayKey: string; listenedMs: number; plays: number }>();
  const genreMs = new Map<string, number>();
  const discoveredArtistsInRange = new Set<string>();

  for (const row of rows) {
    const ms = Math.max(0, Number(row.listened_ms || 0));
    const playInc = Number(row.is_new_play || 0) > 0 ? 1 : 0;
    totalListenedMs += ms;
    totalPlays += playInc;

    const hour = Math.max(0, Math.min(23, Number(row.hour_of_day || 0)));
    hourlyMs[hour] += ms;

    const dEntry = dailyMap.get(row.day_key) || {
      dayKey: row.day_key,
      listenedMs: 0,
      plays: 0,
    };
    dEntry.listenedMs += ms;
    dEntry.plays += playInc;
    dailyMap.set(row.day_key, dEntry);

    const tEntry = trackAgg.get(row.track_id) || {
      trackId: row.track_id,
      title: row.track_title,
      artistId: row.artist_id,
      artistName: row.artist_name,
      albumId: row.album_id,
      albumTitle: row.album_title,
      artwork: row.artwork,
      sourceType: row.source_type,
      listenedMs: 0,
      plays: 0,
      lastPlayedAt: 0,
    };
    tEntry.listenedMs += ms;
    tEntry.plays += playInc;
    if (row.ended_at > tEntry.lastPlayedAt) {
      tEntry.lastPlayedAt = row.ended_at;
      if (row.artwork) tEntry.artwork = row.artwork;
    }
    trackAgg.set(row.track_id, tEntry);

    const artistKey = row.artist_id || row.artist_name.toLowerCase();
    const firstSeenAt = artistFirstSeen.get(artistKey) ?? row.started_at;
    if (firstSeenAt >= rangeStartMs) {
      discoveredArtistsInRange.add(artistKey);
    }
    const aEntry = artistAgg.get(artistKey) || {
      artistKey,
      artistId: row.artist_id,
      artistName: row.artist_name,
      artwork: row.artwork,
      listenedMs: 0,
      plays: 0,
      trackIds: new Set<string>(),
      genres: new Set<string>(),
      firstSeenAt,
    };
    aEntry.listenedMs += ms;
    aEntry.plays += playInc;
    aEntry.trackIds.add(row.track_id);
    if (!aEntry.artwork && row.artwork) aEntry.artwork = row.artwork;
    const genres = parseJsonSafe<string[]>(row.genres_json, []);
    for (const g of genres) {
      aEntry.genres.add(g);
      genreMs.set(g, (genreMs.get(g) || 0) + ms);
    }
    artistAgg.set(artistKey, aEntry);

    if (row.album_title) {
      const albumKey =
        row.album_id || `${row.album_title.toLowerCase()}::${row.artist_name.toLowerCase()}`;
      const albEntry = albumAgg.get(albumKey) || {
        albumKey,
        albumId: row.album_id,
        albumTitle: row.album_title,
        artistName: row.artist_name,
        artwork: row.artwork,
        listenedMs: 0,
        plays: 0,
        trackIds: new Set<string>(),
      };
      albEntry.listenedMs += ms;
      albEntry.plays += playInc;
      albEntry.trackIds.add(row.track_id);
      if (!albEntry.artwork && row.artwork) albEntry.artwork = row.artwork;
      albumAgg.set(albumKey, albEntry);
    }
  }

  const topTracks = Array.from(trackAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 20);

  const topArtists = Array.from(artistAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 15)
    .map((a) => ({
      artistId: a.artistId,
      artistName: a.artistName,
      artwork: a.artwork,
      listenedMs: a.listenedMs,
      plays: a.plays,
      uniqueTracks: a.trackIds.size,
      genres: Array.from(a.genres).slice(0, 3),
    }));

  const topAlbums = Array.from(albumAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 12)
    .map((al) => ({
      albumId: al.albumId,
      albumTitle: al.albumTitle,
      artistName: al.artistName,
      artwork: al.artwork,
      listenedMs: al.listenedMs,
      plays: al.plays,
      uniqueTracks: al.trackIds.size,
    }));

  const dailySeries = Array.from(dailyMap.values()).sort((a, b) =>
    a.dayKey.localeCompare(b.dayKey)
  );

  // Favorite listening window: morning (6-11), afternoon (12-17), evening (18-22), night (23-5)
  const periodTotals = {
    morning: hourlyMs.slice(6, 12).reduce((s, n) => s + n, 0),
    afternoon: hourlyMs.slice(12, 18).reduce((s, n) => s + n, 0),
    evening: hourlyMs.slice(18, 23).reduce((s, n) => s + n, 0),
    night: hourlyMs[23] + hourlyMs.slice(0, 6).reduce((s, n) => s + n, 0),
  };
  let peakPeriod: 'morning' | 'afternoon' | 'evening' | 'night' | null = null;
  let maxPeriodMs = 0;
  for (const [k, val] of Object.entries(periodTotals) as Array<
    ['morning' | 'afternoon' | 'evening' | 'night', number]
  >) {
    if (val > maxPeriodMs) {
      maxPeriodMs = val;
      peakPeriod = k;
    }
  }

  let peakHour: number | null = null;
  let maxHourMs = 0;
  hourlyMs.forEach((ms, hr) => {
    if (ms > maxHourMs) {
      maxHourMs = ms;
      peakHour = hr;
    }
  });

  const allDayKeysDesc = Array.from(new Set(allTimeRows.map((r) => r.day_key))).sort(
    (a, b) => b.localeCompare(a)
  );
  const streakDays = computeStreakDays(allDayKeysDesc, todayKey);

  const topGenres = Array.from(genreMs.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([genre, listenedMs]) => ({ genre, listenedMs }));

  const recentEvents = [...rows]
    .sort((a, b) => b.ended_at - a.ended_at)
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      trackId: r.track_id,
      title: r.track_title,
      artistName: r.artist_name,
      albumTitle: r.album_title,
      artwork: r.artwork,
      listenedMs: r.listened_ms,
      endedAt: r.ended_at,
      sourceType: r.source_type,
      roomId: r.room_id,
    }));

  return {
    range,
    activeScope,
    trackingStartedAt,
    availableScopes: accountScopesRows.map((r) => ({
      scopeId: r.spotify_user_id,
      eventsCount: Number(r.events_count || 0),
      totalMs: Number(r.total_ms || 0),
      isCurrentSpotify: Boolean(spConn?.userId && spConn.userId === r.spotify_user_id),
    })),
    totals: {
      listenedMs: totalListenedMs,
      plays: totalPlays,
      uniqueTracks: trackAgg.size,
      uniqueArtists: artistAgg.size,
      uniqueAlbums: albumAgg.size,
      discoveredArtists: discoveredArtistsInRange.size,
      activeDays: dailyMap.size,
      streakDays,
    },
    patterns: {
      peakPeriod,
      peakHour,
      hourlyMs,
      periodTotals,
      dailySeries,
    },
    topTracks,
    topArtists,
    topAlbums,
    topGenres,
    recentEvents,
  };
}

export function registerReplayRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.post('/api/replay/heartbeat', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const outcome = recordListeningHeartbeat(authUser.id, (req.body || {}) as Record<string, unknown>);
    if (!outcome.ok) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: outcome.message });
      return;
    }
    res.json({ ok: true, ...outcome.result });
  });

  app.get('/api/replay/summary', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const rangeParam = String(req.query.range || 'all') as ReplayRange;
    const scopeParam = typeof req.query.scope === 'string' ? req.query.scope : undefined;
    const todayParam = typeof req.query.todayKey === 'string' ? req.query.todayKey : undefined;

    const summary = buildReplaySummaryForUser(authUser.id, {
      range: rangeParam,
      accountScope: scopeParam,
      todayKey: todayParam,
    });
    res.json(summary);
  });
}
