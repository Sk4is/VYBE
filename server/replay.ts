import crypto from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import {
  db,
  episodeProgress,
  formatSafeDbError,
  listeningEvents,
  podcastListeningEvents,
  type DbListeningEventRow,
} from './db.ts';
import { getUserSpotifyConnection, parseJsonSafe } from './userData.ts';

export type ReplayRange = 'today' | '7d' | '30d' | 'year' | 'all';

const MAX_HEARTBEAT_LISTEND_MS = 65_000;
const MIN_HEARTBEAT_LISTEND_MS = 1_000;

const EXCLUDED_GENRES = new Set([
  'spotify',
  'local',
  'vybe',
  'unknown',
  'music',
  'none',
  'n/a',
  'other',
]);

// Lightweight per-user SSE subscribers for live Replay 2.0 updates
const replaySubscribers = new Map<string, Set<Response>>();

export function notifyReplayListeners(
  userId: string,
  payload: { listenedMs: number; trackId: string; endedAt: number; kind?: 'music' | 'podcast' }
): void {
  const subs = replaySubscribers.get(userId);
  if (!subs || subs.size === 0) return;
  const dataStr = JSON.stringify(payload);
  for (const res of Array.from(subs)) {
    try {
      res.write(`event: replay-update\ndata: ${dataStr}\n\n`);
    } catch {
      subs.delete(res);
    }
  }
}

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

export function sanitizeGenres(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const g of raw) {
    if (typeof g === 'string' && g.trim()) {
      const clean = g.trim().toLowerCase().slice(0, 48);
      if (EXCLUDED_GENRES.has(clean)) continue;
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
        if (out.length >= 6) break;
      }
    }
  }
  return out;
}

function computeRangeBounds(
  range: ReplayRange,
  now: number
): { startMs: number; prevStartMs: number | null; prevEndMs: number | null } {
  const d = new Date(now);
  if (range === 'today') {
    const startMs = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return {
      startMs,
      prevStartMs: startMs - 24 * 60 * 60 * 1000,
      prevEndMs: startMs,
    };
  }
  if (range === '7d') {
    const span = 7 * 24 * 60 * 60 * 1000;
    return {
      startMs: now - span,
      prevStartMs: now - span * 2,
      prevEndMs: now - span,
    };
  }
  if (range === '30d') {
    const span = 30 * 24 * 60 * 60 * 1000;
    return {
      startMs: now - span,
      prevStartMs: now - span * 2,
      prevEndMs: now - span,
    };
  }
  if (range === 'year') {
    const startMs = new Date(d.getFullYear(), 0, 1).getTime();
    const prevStartMs = new Date(d.getFullYear() - 1, 0, 1).getTime();
    return {
      startMs,
      prevStartMs,
      prevEndMs: startMs,
    };
  }
  return { startMs: 0, prevStartMs: null, prevEndMs: null };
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

// Mon=0 .. Sun=6 from YYYY-MM-DD
function dayKeyToWeekdayIndex(dayKey: string): number {
  const parts = dayKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const utcDay = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return (utcDay + 6) % 7;
}

export interface ReplayHeartbeatResult {
  recorded: boolean;
  deduplicated?: boolean;
  listenedMs: number;
}

export async function recordListeningHeartbeat(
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
): Promise<
  { ok: true; result: ReplayHeartbeatResult } | { ok: false; message: string }
> {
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
  const spConn = await getUserSpotifyConnection(userId);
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

  const inserted = await db
    .insert(listeningEvents)
    .values({
      id: crypto.randomUUID(),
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
      isNewPlay,
    })
    .onConflictDoNothing({
      target: [listeningEvents.userId, listeningEvents.sessionNonce],
    })
    .returning({ id: listeningEvents.id });

  if (!inserted[0]) {
    return {
      ok: true,
      result: { recorded: false, deduplicated: true, listenedMs: 0 },
    };
  }

  notifyReplayListeners(userId, { listenedMs, trackId, endedAt });

  return {
    ok: true,
    result: { recorded: true, listenedMs },
  };
}

export type ReplayMusicArchetype =
  | 'night_explorer'
  | 'morning_ritual'
  | 'deep_loyalist'
  | 'genre_nomad'
  | 'marathon_listener'
  | 'steady_curator';

export type ReplayIdentityCriteriaKey =
  | 'night_share'
  | 'morning_share'
  | 'artist_loyalty'
  | 'streak_or_daily'
  | 'artist_variety'
  | 'balanced';

const ARTIST_PORTRAIT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const artistPortraitCache = new Map<string, { url: string; expiresAt: number }>();

function extractRawSpotifyArtistId(artistId: string): string | null {
  const clean = artistId.replace(/^sp-art-/, '').trim();
  return /^[A-Za-z0-9]{22}$/.test(clean) ? clean : null;
}

async function resolveArtistPortraits(
  artistIds: string[],
  accessToken: string | undefined,
  expiresAt: number | undefined
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const now = Date.now();
  const missingRawIds: string[] = [];

  for (const id of artistIds) {
    const rawId = extractRawSpotifyArtistId(id);
    if (!rawId) continue;
    const cached = artistPortraitCache.get(rawId);
    if (cached && cached.expiresAt > now) {
      if (cached.url) result.set(rawId, cached.url);
    } else if (!missingRawIds.includes(rawId)) {
      missingRawIds.push(rawId);
    }
  }

  if (
    missingRawIds.length > 0 &&
    accessToken &&
    typeof expiresAt === 'number' &&
    expiresAt > now + 10_000
  ) {
    const batch = missingRawIds.slice(0, 20);
    try {
      const resp = await fetch(
        `https://api.spotify.com/v1/artists?ids=${encodeURIComponent(batch.join(','))}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(2500),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          artists?: Array<{ id?: string; images?: Array<{ url?: string }> } | null>;
        };
        for (const art of json.artists || []) {
          if (!art?.id) continue;
          const portrait = art.images?.[0]?.url || '';
          artistPortraitCache.set(art.id, {
            url: portrait,
            expiresAt: now + ARTIST_PORTRAIT_CACHE_TTL_MS,
          });
          if (portrait) result.set(art.id, portrait);
        }
      }
    } catch {
      // Non-fatal: keep album/track artwork fallback cleanly
    }
  }

  return result;
}

export function determineMusicalIdentity(params: {
  totalListenedMs: number;
  totalPlays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  activeDays: number;
  streakDays: number;
  topArtistName: string | null;
  topArtistSharePct: number;
  dominantGenre: string | null;
  peakPeriod: 'morning' | 'afternoon' | 'evening' | 'night' | null;
  periodTotals: {
    morning: number;
    afternoon: number;
    evening: number;
    night: number;
  };
  weekdayMs: number[];
}) {
  const {
    totalListenedMs,
    totalPlays,
    uniqueTracks,
    uniqueArtists,
    activeDays,
    streakDays,
    topArtistName,
    topArtistSharePct,
    dominantGenre,
    peakPeriod,
    periodTotals,
    weekdayMs,
  } = params;

  if (totalListenedMs < 180_000 && totalPlays < 3) {
    return null;
  }

  const avgDailyMinutes = Math.max(
    1,
    Math.round(totalListenedMs / Math.max(1, activeDays) / 60_000)
  );
  const repeatRatio =
    uniqueTracks > 0 ? Number((totalPlays / uniqueTracks).toFixed(2)) : 1;

  const safeTotal = Math.max(1, totalListenedMs);
  const nightShare = periodTotals.night / safeTotal;
  const morningShare = periodTotals.morning / safeTotal;
  const afternoonShare = periodTotals.afternoon / safeTotal;
  const eveningShare = periodTotals.evening / safeTotal;
  const weekendMs = (weekdayMs[5] || 0) + (weekdayMs[6] || 0);
  const weekendSharePct = Math.round((weekendMs / safeTotal) * 100);

  let archetype: ReplayMusicArchetype = 'steady_curator';
  let criteriaKey: ReplayIdentityCriteriaKey = 'balanced';

  if (nightShare >= 0.42) {
    archetype = 'night_explorer';
    criteriaKey = 'night_share';
  } else if (morningShare >= 0.42) {
    archetype = 'morning_ritual';
    criteriaKey = 'morning_share';
  } else if (topArtistSharePct >= 38 && uniqueArtists >= 2) {
    archetype = 'deep_loyalist';
    criteriaKey = 'artist_loyalty';
  } else if (avgDailyMinutes >= 60 || streakDays >= 5) {
    archetype = 'marathon_listener';
    criteriaKey = 'streak_or_daily';
  } else if (uniqueArtists >= 8 && topArtistSharePct <= 24) {
    archetype = 'genre_nomad';
    criteriaKey = 'artist_variety';
  }

  return {
    archetype,
    topArtistName,
    topArtistSharePct,
    dominantGenre,
    peakPeriod,
    avgDailyMinutes,
    repeatRatio,
    criteriaKey,
    metrics: {
      nightSharePct: Math.round(nightShare * 100),
      morningSharePct: Math.round(morningShare * 100),
      afternoonSharePct: Math.round(afternoonShare * 100),
      eveningSharePct: Math.round(eveningShare * 100),
      weekendSharePct,
      uniqueArtists,
      uniqueTracks,
      streakDays,
    },
  };
}

export function aggregateRankingsWindow(
  windowRows: DbListeningEventRow[],
  prevWindowRows: DbListeningEventRow[] = []
) {
  let totalMs = 0;
  let totalPlays = 0;

  const trackMap = new Map<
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

  const artistMap = new Map<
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
    }
  >();

  const artistTrackMap = new Map<
    string,
    Map<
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
      }
    >
  >();

  for (const row of windowRows) {
    const ms = Math.max(0, Number(row.listenedMs || 0));
    const playInc = Number(row.isNewPlay || 0) > 0 ? 1 : 0;
    const endedAt = Number(row.endedAt || 0);
    totalMs += ms;
    totalPlays += playInc;

    const tEntry = trackMap.get(row.trackId) || {
      trackId: row.trackId,
      title: row.trackTitle,
      artistId: row.artistId,
      artistName: row.artistName,
      albumId: row.albumId,
      albumTitle: row.albumTitle,
      artwork: row.artwork,
      sourceType: row.sourceType,
      listenedMs: 0,
      plays: 0,
      lastPlayedAt: 0,
    };
    tEntry.listenedMs += ms;
    tEntry.plays += playInc;
    if (endedAt >= tEntry.lastPlayedAt) {
      tEntry.lastPlayedAt = endedAt;
      if (row.artwork) tEntry.artwork = row.artwork;
    }
    trackMap.set(row.trackId, tEntry);

    const artistKey = row.artistId || row.artistName.toLowerCase();
    const aEntry = artistMap.get(artistKey) || {
      artistKey,
      artistId: row.artistId,
      artistName: row.artistName,
      artwork: row.artwork,
      listenedMs: 0,
      plays: 0,
      trackIds: new Set<string>(),
      genres: new Set<string>(),
    };
    aEntry.listenedMs += ms;
    aEntry.plays += playInc;
    aEntry.trackIds.add(row.trackId);
    if (!aEntry.artwork && row.artwork) aEntry.artwork = row.artwork;
    const rawGenres = parseJsonSafe<string[]>(row.genresJson, []);
    for (const g of rawGenres) {
      const clean = String(g || '').trim().toLowerCase();
      if (clean && !EXCLUDED_GENRES.has(clean)) aEntry.genres.add(clean);
    }
    artistMap.set(artistKey, aEntry);

    const perArtistTracks = artistTrackMap.get(artistKey) || new Map();
    const atEntry = perArtistTracks.get(row.trackId) || {
      trackId: row.trackId,
      title: row.trackTitle,
      artistId: row.artistId,
      artistName: row.artistName,
      albumId: row.albumId,
      albumTitle: row.albumTitle,
      artwork: row.artwork,
      sourceType: row.sourceType,
      listenedMs: 0,
      plays: 0,
    };
    atEntry.listenedMs += ms;
    atEntry.plays += playInc;
    if (!atEntry.artwork && row.artwork) atEntry.artwork = row.artwork;
    perArtistTracks.set(row.trackId, atEntry);
    artistTrackMap.set(artistKey, perArtistTracks);
  }

  const prevArtistMs = new Map<string, number>();
  const prevTrackMs = new Map<string, number>();
  let prevTotalMs = 0;
  for (const row of prevWindowRows) {
    const ms = Math.max(0, Number(row.listenedMs || 0));
    prevTotalMs += ms;
    const artistKey = row.artistId || row.artistName.toLowerCase();
    prevArtistMs.set(artistKey, (prevArtistMs.get(artistKey) || 0) + ms);
    prevTrackMs.set(row.trackId, (prevTrackMs.get(row.trackId) || 0) + ms);
  }
  const hasPreviousData = prevTotalMs > 0;

  const artists = Array.from(artistMap.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 12)
    .map((a) => {
      const prevMs = prevArtistMs.get(a.artistKey) || 0;
      return {
        artistKey: a.artistKey,
        artistId: a.artistId,
        artistName: a.artistName,
        artwork: a.artwork,
        listenedMs: a.listenedMs,
        plays: a.plays,
        uniqueTracks: a.trackIds.size,
        genres: Array.from(a.genres).slice(0, 3),
        sharePct:
          totalMs > 0 ? Math.max(1, Math.round((a.listenedMs / totalMs) * 100)) : 0,
        previousWeekMs: prevMs,
        deltaPct:
          hasPreviousData && prevMs > 0
            ? Math.round(((a.listenedMs - prevMs) / prevMs) * 100)
            : null,
      };
    });

  const tracks = Array.from(trackMap.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 12)
    .map((t) => {
      const prevMs = prevTrackMs.get(t.trackId) || 0;
      return {
        ...t,
        sharePct:
          totalMs > 0 ? Math.max(1, Math.round((t.listenedMs / totalMs) * 100)) : 0,
        previousWeekMs: prevMs,
        deltaPct:
          hasPreviousData && prevMs > 0
            ? Math.round(((t.listenedMs - prevMs) / prevMs) * 100)
            : null,
      };
    });

  const artistTopTracks: Record<
    string,
    Array<{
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
    }>
  > = {};

  for (const [artistKey, tMap] of artistTrackMap.entries()) {
    const sorted = Array.from(tMap.values())
      .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
      .slice(0, 5);
    artistTopTracks[artistKey] = sorted;
    const first = sorted[0];
    if (first?.artistName) {
      const nameKey = first.artistName.toLowerCase();
      if (!artistTopTracks[nameKey]) artistTopTracks[nameKey] = sorted;
    }
  }

  return {
    totalMs,
    totalPlays,
    hasPreviousData,
    artists,
    tracks,
    artistTopTracks,
  };
}

export async function buildReplaySummaryForUser(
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

  const now = Date.now();
  const { startMs: rangeStartMs, prevStartMs, prevEndMs } = computeRangeBounds(
    range,
    now
  );
  const todayKey = sanitizeDayKey(options.todayKey, now);

  const [spConn, accountScopesRows] = await Promise.all([
    getUserSpotifyConnection(userId),
    db
      .select({
        spotifyUserId: listeningEvents.spotifyUserId,
        eventsCount: sql<number>`CAST(count(*) AS INTEGER)`,
        totalMs: sql<number>`CAST(coalesce(sum(${listeningEvents.listenedMs}), 0) AS BIGINT)`,
      })
      .from(listeningEvents)
      .where(eq(listeningEvents.userId, userId))
      .groupBy(listeningEvents.spotifyUserId)
      .orderBy(
        sql`coalesce(sum(${listeningEvents.listenedMs}), 0) DESC`
      ),
  ]);

  const requestedScope = sanitizeText(options.accountScope, 120);
  const activeScope =
    requestedScope && requestedScope !== 'all'
      ? requestedScope
      : spConn?.userId && requestedScope === 'current'
        ? spConn.userId
        : 'all';

  const allTimeRows: DbListeningEventRow[] =
    activeScope === 'all'
      ? await db
          .select()
          .from(listeningEvents)
          .where(eq(listeningEvents.userId, userId))
          .orderBy(asc(listeningEvents.endedAt))
      : await db
          .select()
          .from(listeningEvents)
          .where(
            and(
              eq(listeningEvents.userId, userId),
              eq(listeningEvents.spotifyUserId, activeScope)
            )
          )
          .orderBy(asc(listeningEvents.endedAt));

  const trackingStartedAt =
    allTimeRows.length > 0 ? Number(allTimeRows[0].startedAt) : null;

  const artistFirstSeen = new Map<string, number>();
  const allTimeDailyMap = new Map<
    string,
    { dayKey: string; listenedMs: number; plays: number }
  >();
  for (const row of allTimeRows) {
    const artistKey = row.artistId || row.artistName.toLowerCase();
    const prev = artistFirstSeen.get(artistKey);
    const st = Number(row.startedAt);
    if (prev === undefined || st < prev) {
      artistFirstSeen.set(artistKey, st);
    }
    const ms = Math.max(0, Number(row.listenedMs || 0));
    const playInc = Number(row.isNewPlay || 0) > 0 ? 1 : 0;
    const dEntry = allTimeDailyMap.get(row.dayKey) || {
      dayKey: row.dayKey,
      listenedMs: 0,
      plays: 0,
    };
    dEntry.listenedMs += ms;
    dEntry.plays += playInc;
    allTimeDailyMap.set(row.dayKey, dEntry);
  }

  const rows = allTimeRows.filter((r) => Number(r.endedAt) >= rangeStartMs);

  let prevListenedMs = 0;
  let prevPlays = 0;
  if (prevStartMs !== null && prevEndMs !== null) {
    for (const r of allTimeRows) {
      const e = Number(r.endedAt);
      if (e >= prevStartMs && e < prevEndMs) {
        prevListenedMs += Math.max(0, Number(r.listenedMs || 0));
        prevPlays += Number(r.isNewPlay || 0) > 0 ? 1 : 0;
      }
    }
  }

  let totalListenedMs = 0;
  let totalPlays = 0;
  let spotifyMs = 0;
  let spotifyPlays = 0;
  let localMs = 0;
  let localPlays = 0;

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
  const weekdayMs = new Array<number>(7).fill(0);
  const dailyMap = new Map<
    string,
    { dayKey: string; listenedMs: number; plays: number }
  >();
  const monthlyMap = new Map<
    string,
    { monthKey: string; listenedMs: number; plays: number }
  >();
  const genreMs = new Map<string, number>();
  const discoveredArtistsInRange = new Set<string>();

  for (const row of rows) {
    const ms = Math.max(0, Number(row.listenedMs || 0));
    const playInc = Number(row.isNewPlay || 0) > 0 ? 1 : 0;
    const endedAt = Number(row.endedAt);
    const startedAt = Number(row.startedAt);
    totalListenedMs += ms;
    totalPlays += playInc;
    if (row.sourceType === 'local') {
      localMs += ms;
      localPlays += playInc;
    } else {
      spotifyMs += ms;
      spotifyPlays += playInc;
    }

    const hour = Math.max(0, Math.min(23, Number(row.hourOfDay || 0)));
    hourlyMs[hour] += ms;
    weekdayMs[dayKeyToWeekdayIndex(row.dayKey)] += ms;

    const dEntry = dailyMap.get(row.dayKey) || {
      dayKey: row.dayKey,
      listenedMs: 0,
      plays: 0,
    };
    dEntry.listenedMs += ms;
    dEntry.plays += playInc;
    dailyMap.set(row.dayKey, dEntry);

    const monthKey = row.dayKey.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      const mEntry = monthlyMap.get(monthKey) || {
        monthKey,
        listenedMs: 0,
        plays: 0,
      };
      mEntry.listenedMs += ms;
      mEntry.plays += playInc;
      monthlyMap.set(monthKey, mEntry);
    }

    const tEntry = trackAgg.get(row.trackId) || {
      trackId: row.trackId,
      title: row.trackTitle,
      artistId: row.artistId,
      artistName: row.artistName,
      albumId: row.albumId,
      albumTitle: row.albumTitle,
      artwork: row.artwork,
      sourceType: row.sourceType,
      listenedMs: 0,
      plays: 0,
      lastPlayedAt: 0,
    };
    tEntry.listenedMs += ms;
    tEntry.plays += playInc;
    if (endedAt > tEntry.lastPlayedAt) {
      tEntry.lastPlayedAt = endedAt;
      if (row.artwork) tEntry.artwork = row.artwork;
    }
    trackAgg.set(row.trackId, tEntry);

    const artistKey = row.artistId || row.artistName.toLowerCase();
    const firstSeenAt = artistFirstSeen.get(artistKey) ?? startedAt;
    if (firstSeenAt >= rangeStartMs) {
      discoveredArtistsInRange.add(artistKey);
    }
    const aEntry = artistAgg.get(artistKey) || {
      artistKey,
      artistId: row.artistId,
      artistName: row.artistName,
      artwork: row.artwork,
      listenedMs: 0,
      plays: 0,
      trackIds: new Set<string>(),
      genres: new Set<string>(),
      firstSeenAt,
    };
    aEntry.listenedMs += ms;
    aEntry.plays += playInc;
    aEntry.trackIds.add(row.trackId);
    if (!aEntry.artwork && row.artwork) aEntry.artwork = row.artwork;

    const rawGenres = parseJsonSafe<string[]>(row.genresJson, []);
    for (const g of rawGenres) {
      const clean = String(g || '').trim().toLowerCase();
      if (!clean || EXCLUDED_GENRES.has(clean)) continue;
      aEntry.genres.add(clean);
      genreMs.set(clean, (genreMs.get(clean) || 0) + ms);
    }
    artistAgg.set(artistKey, aEntry);

    if (row.albumTitle) {
      const albumKey =
        row.albumId ||
        `${row.albumTitle.toLowerCase()}::${row.artistName.toLowerCase()}`;
      const albEntry = albumAgg.get(albumKey) || {
        albumKey,
        albumId: row.albumId,
        albumTitle: row.albumTitle,
        artistName: row.artistName,
        artwork: row.artwork,
        listenedMs: 0,
        plays: 0,
        trackIds: new Set<string>(),
      };
      albEntry.listenedMs += ms;
      albEntry.plays += playInc;
      albEntry.trackIds.add(row.trackId);
      if (!albEntry.artwork && row.artwork) albEntry.artwork = row.artwork;
      albumAgg.set(albumKey, albEntry);
    }
  }

  const topTracks = Array.from(trackAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 20)
    .map((tr) => ({
      ...tr,
      sharePct:
        totalListenedMs > 0
          ? Math.max(1, Math.round((tr.listenedMs / totalListenedMs) * 100))
          : 0,
    }));

  const rawTopArtists = Array.from(artistAgg.values())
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
      sharePct:
        totalListenedMs > 0
          ? Math.max(1, Math.round((a.listenedMs / totalListenedMs) * 100))
          : 0,
    }));

  // Compute genuine All-Time & This-Week rankings from persisted user rows
  const weekSpanMs = 7 * 24 * 60 * 60 * 1000;
  const weekStartMs = now - weekSpanMs;
  const prevWeekStartMs = now - weekSpanMs * 2;
  const thisWeekRows = allTimeRows.filter((r) => Number(r.endedAt) >= weekStartMs);
  const prevWeekRows = allTimeRows.filter((r) => {
    const e = Number(r.endedAt);
    return e >= prevWeekStartMs && e < weekStartMs;
  });

  const allTimeRankAgg = aggregateRankingsWindow(allTimeRows);
  const thisWeekRankAgg = aggregateRankingsWindow(thisWeekRows, prevWeekRows);

  // Best-effort cached Spotify artist portrait enrichment (falls back gracefully to existing artwork)
  const candidateArtistIds = Array.from(
    new Set([
      ...rawTopArtists.map((a) => a.artistId),
      ...allTimeRankAgg.artists.map((a) => a.artistId),
      ...thisWeekRankAgg.artists.map((a) => a.artistId),
    ])
  ).filter(Boolean);
  const artistPortraits = await resolveArtistPortraits(
    candidateArtistIds,
    spConn?.accessToken,
    spConn?.expiresAt
  );
  const resolvePortrait = (artistId: string, fallbackArtwork: string) => {
    const rawId = extractRawSpotifyArtistId(artistId);
    return (rawId ? artistPortraits.get(rawId) : undefined) || fallbackArtwork;
  };

  const topArtists = rawTopArtists.map((a) => ({
    ...a,
    artwork: resolvePortrait(a.artistId, a.artwork),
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
  const monthlySeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-12);
  const heatmapDays = Array.from(allTimeDailyMap.values())
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
    .slice(-182);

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

  const allDayKeysDesc = Array.from(new Set(allTimeRows.map((r) => r.dayKey))).sort(
    (a, b) => b.localeCompare(a)
  );
  const streakDays = computeStreakDays(allDayKeysDesc, todayKey);

  const topGenres = Array.from(genreMs.entries())
    .filter(([g]) => !EXCLUDED_GENRES.has(g))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([genre, listenedMs]) => ({ genre, listenedMs }));

  const recentEvents = [...rows]
    .sort((a, b) => Number(b.endedAt) - Number(a.endedAt))
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      trackId: r.trackId,
      title: r.trackTitle,
      artistName: r.artistName,
      albumTitle: r.albumTitle,
      artwork: r.artwork,
      listenedMs: Number(r.listenedMs),
      endedAt: Number(r.endedAt),
      sourceType: r.sourceType,
      roomId: r.roomId,
    }));

  const hasPreviousData =
    prevStartMs !== null && (prevListenedMs > 0 || prevPlays > 0);
  const deltaListenedPct =
    hasPreviousData && prevListenedMs > 0
      ? Math.round(((totalListenedMs - prevListenedMs) / prevListenedMs) * 100)
      : null;
  const deltaPlaysPct =
    hasPreviousData && prevPlays > 0
      ? Math.round(((totalPlays - prevPlays) / prevPlays) * 100)
      : null;

  // Deterministic "Tu identidad musical" derived strictly from real persisted listening patterns
  const topArt = topArtists[0];
  const identity = determineMusicalIdentity({
    totalListenedMs,
    totalPlays,
    uniqueTracks: trackAgg.size,
    uniqueArtists: artistAgg.size,
    activeDays: dailyMap.size,
    streakDays,
    topArtistName: topArt?.artistName ?? null,
    topArtistSharePct: topArt?.sharePct ?? 0,
    dominantGenre: topGenres[0]?.genre ?? null,
    peakPeriod,
    periodTotals,
    weekdayMs,
  });

  // Aggregate separate podcast stats from podcast_listening_events & episode_progress
  const [allPodcastEvents, userEpisodeProgressRows] = await Promise.all([
    db
      .select()
      .from(podcastListeningEvents)
      .where(eq(podcastListeningEvents.userId, userId))
      .orderBy(asc(podcastListeningEvents.endedAt)),
    db
      .select()
      .from(episodeProgress)
      .where(eq(episodeProgress.userId, userId)),
  ]);

  const completedEpisodeSet = new Set<string>();
  const progressByEpisodeMap = new Map<
    string,
    {
      feedUrl: string;
      enclosureUrl: string;
      durationSec: number;
      positionSec: number;
      completed: boolean;
    }
  >();
  for (const epProg of userEpisodeProgressRows) {
    const isComp = Number(epProg.completed || 0) > 0;
    if (isComp) {
      completedEpisodeSet.add(epProg.episodeId);
    }
    progressByEpisodeMap.set(epProg.episodeId, {
      feedUrl: epProg.feedUrl || '',
      enclosureUrl: epProg.enclosureUrl || '',
      durationSec: Number(epProg.durationSec || 0),
      positionSec: Number(epProg.positionSec || 0),
      completed: isComp,
    });
  }

  const rangedPodcastEvents = allPodcastEvents.filter(
    (ev) => Number(ev.endedAt) >= rangeStartMs
  );
  let podcastTotalMs = 0;
  let podcastPlays = 0;
  let podcastWeeklyMs = 0;
  let podcastMonthlyMs = 0;
  const monthStartMs = now - 30 * 24 * 60 * 60 * 1000;
  const podcastDailyMap = new Map<
    string,
    { dayKey: string; listenedMs: number; plays: number }
  >();

  const podcastAgg = new Map<
    string,
    {
      podcastId: string;
      podcastTitle: string;
      publisher: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      episodeIds: Set<string>;
    }
  >();

  const episodeAgg = new Map<
    string,
    {
      episodeId: string;
      podcastId: string;
      podcastTitle: string;
      title: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      completed: boolean;
      lastPlayedAt: number;
      feedUrl: string;
      enclosureUrl: string;
      durationSec: number;
      positionSec: number;
      playable: boolean;
    }
  >();

  for (const ev of allPodcastEvents) {
    const ended = Number(ev.endedAt || 0);
    const ms = Math.max(0, Number(ev.listenedMs || 0));
    if (ended >= weekStartMs) {
      podcastWeeklyMs += ms;
    }
    if (ended >= monthStartMs) {
      podcastMonthlyMs += ms;
    }
  }

  for (const ev of rangedPodcastEvents) {
    const ms = Math.max(0, Number(ev.listenedMs || 0));
    const playInc = Number(ev.isNewPlay || 0) > 0 ? 1 : 0;
    const endedAt = Number(ev.endedAt || 0);
    podcastTotalMs += ms;
    podcastPlays += playInc;

    if (ev.dayKey) {
      const dEntry = podcastDailyMap.get(ev.dayKey) || {
        dayKey: ev.dayKey,
        listenedMs: 0,
        plays: 0,
      };
      dEntry.listenedMs += ms;
      dEntry.plays += playInc;
      podcastDailyMap.set(ev.dayKey, dEntry);
    }

    const pEntry = podcastAgg.get(ev.podcastId) || {
      podcastId: ev.podcastId,
      podcastTitle: ev.podcastTitle,
      publisher: ev.publisher,
      artwork: ev.artwork,
      listenedMs: 0,
      plays: 0,
      episodeIds: new Set<string>(),
    };
    pEntry.listenedMs += ms;
    pEntry.plays += playInc;
    pEntry.episodeIds.add(ev.episodeId);
    if (!pEntry.artwork && ev.artwork) pEntry.artwork = ev.artwork;
    if (!pEntry.publisher && ev.publisher) pEntry.publisher = ev.publisher;
    podcastAgg.set(ev.podcastId, pEntry);

    const epProgInfo = progressByEpisodeMap.get(ev.episodeId);
    const eEntry = episodeAgg.get(ev.episodeId) || {
      episodeId: ev.episodeId,
      podcastId: ev.podcastId,
      podcastTitle: ev.podcastTitle,
      title: ev.episodeTitle,
      artwork: ev.artwork,
      listenedMs: 0,
      plays: 0,
      completed: completedEpisodeSet.has(ev.episodeId),
      lastPlayedAt: 0,
      feedUrl: epProgInfo?.feedUrl || '',
      enclosureUrl: epProgInfo?.enclosureUrl || '',
      durationSec:
        epProgInfo?.durationSec ||
        Math.round(Number(ev.episodeDurationMs || 0) / 1000),
      positionSec: epProgInfo?.positionSec || 0,
      playable: Boolean(epProgInfo?.enclosureUrl),
    };
    eEntry.listenedMs += ms;
    eEntry.plays += playInc;
    if (endedAt >= eEntry.lastPlayedAt) {
      eEntry.lastPlayedAt = endedAt;
      if (ev.artwork) eEntry.artwork = ev.artwork;
    }
    episodeAgg.set(ev.episodeId, eEntry);
  }

  const podcastDailySeries = Array.from(podcastDailyMap.values())
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
    .slice(-30);

  const topPodcasts = Array.from(podcastAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 12)
    .map((p) => ({
      podcastId: p.podcastId,
      podcastTitle: p.podcastTitle,
      publisher: p.publisher,
      artwork: p.artwork,
      listenedMs: p.listenedMs,
      plays: p.plays,
      uniqueEpisodes: p.episodeIds.size,
    }));

  const topEpisodes = Array.from(episodeAgg.values())
    .sort((a, b) => b.listenedMs - a.listenedMs || b.plays - a.plays)
    .slice(0, 12);

  return {
    range,
    activeScope,
    trackingStartedAt,
    availableScopes: accountScopesRows.map((r) => ({
      scopeId: r.spotifyUserId,
      eventsCount: Number(r.eventsCount || 0),
      totalMs: Number(r.totalMs || 0),
      isCurrentSpotify: Boolean(
        spConn?.userId && spConn.userId === r.spotifyUserId
      ),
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
    sourceBreakdown: {
      spotifyMs,
      spotifyPlays,
      localMs,
      localPlays,
    },
    previousTotals:
      prevStartMs !== null
        ? {
            listenedMs: prevListenedMs,
            plays: prevPlays,
            deltaListenedPct,
            deltaPlaysPct,
            hasPreviousData,
          }
        : null,
    identity,
    patterns: {
      peakPeriod,
      peakHour,
      hourlyMs,
      weekdayMs,
      periodTotals,
      dailySeries,
      monthlySeries,
      heatmapDays,
    },
    topTracks,
    topArtists,
    topAlbums,
    topGenres,
    recentEvents,
    rankings: {
      hasPreviousWeekData: thisWeekRankAgg.hasPreviousData,
      artistsAllTime: allTimeRankAgg.artists.map(
        ({ artistKey: _k, previousWeekMs: _p, deltaPct: _d, ...rest }) => ({
          ...rest,
          artwork: resolvePortrait(rest.artistId, rest.artwork),
        })
      ),
      artistsThisWeek: thisWeekRankAgg.artists.map(
        ({ artistKey: _k, ...rest }) => ({
          ...rest,
          artwork: resolvePortrait(rest.artistId, rest.artwork),
        })
      ),
      tracksAllTime: allTimeRankAgg.tracks.map(
        ({ previousWeekMs: _p, deltaPct: _d, ...rest }) => rest
      ),
      tracksThisWeek: thisWeekRankAgg.tracks,
    },
    artistTopTracks: allTimeRankAgg.artistTopTracks,
    podcastStats: {
      totalListenedMs: podcastTotalMs,
      weeklyListenedMs: podcastWeeklyMs,
      monthlyListenedMs: podcastMonthlyMs,
      totalPlays: podcastPlays,
      completedEpisodes: completedEpisodeSet.size,
      uniquePodcasts: podcastAgg.size,
      dailySeries: podcastDailySeries,
      topPodcasts,
      topEpisodes,
    },
  };
}

export function registerReplayRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.post('/api/replay/heartbeat', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    try {
      const outcome = await recordListeningHeartbeat(
        authUser.id,
        (req.body || {}) as Record<string, unknown>
      );
      if (!outcome.ok) {
        res
          .status(400)
          .json({ error: 'VALIDATION_ERROR', message: outcome.message });
        return;
      }
      res.json({ ok: true, ...outcome.result });
    } catch (err) {
      console.error(
        `[VYBE Replay] POST /api/replay/heartbeat failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to persist listening heartbeat.',
      });
    }
  });

  app.get('/api/replay/summary', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const rangeParam = String(req.query.range || 'all') as ReplayRange;
      const scopeParam =
        typeof req.query.scope === 'string' ? req.query.scope : undefined;
      const todayParam =
        typeof req.query.todayKey === 'string' ? req.query.todayKey : undefined;

      const summary = await buildReplaySummaryForUser(authUser.id, {
        range: rangeParam,
        accountScope: scopeParam,
        todayKey: todayParam,
      });
      res.json(summary);
    } catch (err) {
      console.error(
        `[VYBE Replay] GET /api/replay/summary failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to build listening summary.',
      });
    }
  });

  app.get('/api/replay/stream', requireAuth, (req: Request, res: Response) => {
    const authUser = getReqAuthUser(req)!;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let subs = replaySubscribers.get(authUser.id);
    if (!subs) {
      subs = new Set();
      replaySubscribers.set(authUser.id, subs);
    }
    subs.add(res);
    res.write(`event: connected\ndata: {"ok":true}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const cur = replaySubscribers.get(authUser.id);
      if (cur) {
        cur.delete(res);
        if (cur.size === 0) replaySubscribers.delete(authUser.id);
      }
    });
  });
}
