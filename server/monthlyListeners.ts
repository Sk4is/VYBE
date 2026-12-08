/**
 * Verified Spotify Monthly Listeners Resolver (Server-Side Only)
 *
 * Spotify's Official Web API (`/v1/artists/{id}`) only exposes `followers.total`
 * and `popularity`—never `monthly_listeners`. To avoid brittle scraping or
 * misleading follower substitution, this module resolves real monthly listener
 * metrics strictly through legitimate, operator-configured analytics providers
 * keyed by Spotify Artist ID, backed by TTL caching and rate-limit cooldowns.
 *
 * Supported env-configured providers (checked in priority order):
 * 1. VYBE_MONTHLY_LISTENERS_LOOKUP_URL (+ optional VYBE_MONTHLY_LISTENERS_API_TOKEN)
 * 2. Soundcharts API (SOUNDCHARTS_APP_ID + SOUNDCHARTS_API_KEY)
 * 3. Songstats Enterprise API (SONGSTATS_API_KEY)
 */

export interface MonthlyListenersResult {
  monthlyListeners: number | null;
  source: 'custom' | 'soundcharts' | 'songstats' | null;
}

export interface MonthlyListenersLookupEnv {
  VYBE_MONTHLY_LISTENERS_LOOKUP_URL?: string;
  VYBE_MONTHLY_LISTENERS_API_TOKEN?: string;
  SOUNDCHARTS_APP_ID?: string;
  SOUNDCHARTS_API_KEY?: string;
  SONGSTATS_API_KEY?: string;
}

interface CacheRecord {
  result: MonthlyListenersResult;
  expiresAtMs: number;
}

const SUCCESS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const UNAVAILABLE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes per provider on 429/5xx
const REQUEST_TIMEOUT_MS = 4500;
const MAX_CACHE_ENTRIES = 1000;

const artistMonthlyCache = new Map<string, CacheRecord>();
const inflightRequests = new Map<string, Promise<MonthlyListenersResult>>();
const providerCooldownUntilMs = new Map<string, number>();

export function parsePositiveIntCount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw > 0) {
      return Math.round(raw);
    }
    return null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/,/g, '');
    if (/^\d+$/.test(cleaned)) {
      const parsed = Number(cleaned);
      if (Number.isSafeInteger(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return null;
}

function normalizeSpotifyArtistId(rawId: string): string | null {
  const cleaned = (rawId || '').trim().replace(/^sp-art-/, '');
  return /^[A-Za-z0-9]{10,40}$/.test(cleaned) ? cleaned : null;
}

function trimCacheIfNeeded(): void {
  if (artistMonthlyCache.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of artistMonthlyCache.entries()) {
    if (entry.expiresAtMs <= now || artistMonthlyCache.size > MAX_CACHE_ENTRIES) {
      artistMonthlyCache.delete(key);
    }
    if (artistMonthlyCache.size <= Math.floor(MAX_CACHE_ENTRIES * 0.85)) {
      break;
    }
  }
}

function isProviderOnCooldown(provider: string): boolean {
  const until = providerCooldownUntilMs.get(provider) ?? 0;
  return Date.now() < until;
}

function markProviderCooldown(provider: string, durationMs = RATE_LIMIT_COOLDOWN_MS): void {
  providerCooldownUntilMs.set(provider, Date.now() + durationMs);
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  fetchImpl: typeof fetch
): Promise<{ status: number; data: unknown } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });
    if (response.status === 429 || response.status >= 500) {
      return { status: response.status, data: null };
    }
    if (!response.ok) {
      return { status: response.status, data: null };
    }
    const data = await response.json().catch(() => null);
    return { status: response.status, data };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractMonthlyListenersFromCustomPayload(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.monthlyListeners,
    obj.monthly_listeners,
    (obj.data as Record<string, unknown> | undefined)?.monthlyListeners,
    (obj.data as Record<string, unknown> | undefined)?.monthly_listeners,
    (obj.stats as Record<string, unknown> | undefined)?.monthlyListeners,
    (obj.stats as Record<string, unknown> | undefined)?.monthly_listeners,
  ];
  for (const candidate of candidates) {
    const parsed = parsePositiveIntCount(candidate);
    if (parsed !== null) return parsed;
  }
  return null;
}

async function queryCustomMonthlyListeners(
  spotifyArtistId: string,
  env: MonthlyListenersLookupEnv,
  fetchImpl: typeof fetch
): Promise<number | null> {
  const baseUrl = (env.VYBE_MONTHLY_LISTENERS_LOOKUP_URL || '').trim();
  if (!baseUrl || isProviderOnCooldown('custom')) return null;

  let targetUrl: URL;
  try {
    targetUrl = new URL(baseUrl);
  } catch {
    return null;
  }
  if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') {
    return null;
  }
  targetUrl.searchParams.set('spotifyArtistId', spotifyArtistId);
  targetUrl.searchParams.set('artistId', spotifyArtistId);

  const headers: Record<string, string> = {};
  const token = (env.VYBE_MONTHLY_LISTENERS_API_TOKEN || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetchJsonWithTimeout(targetUrl.toString(), headers, fetchImpl);
  if (!res) return null;
  if (res.status === 429 || res.status >= 500) {
    markProviderCooldown('custom');
    return null;
  }
  return extractMonthlyListenersFromCustomPayload(res.data);
}

function extractLatestSoundchartsValue(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const items = Array.isArray(obj.items)
    ? obj.items
    : Array.isArray((obj.object as Record<string, unknown> | undefined)?.items)
      ? ((obj.object as Record<string, unknown>).items as unknown[])
      : [];

  let latestDate = '';
  let latestVal: number | null = null;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const count =
      parsePositiveIntCount(rec.value) ??
      parsePositiveIntCount(rec.monthlyListeners) ??
      parsePositiveIntCount(rec.listeners);
    if (count === null) continue;
    const dateStr = typeof rec.date === 'string' ? rec.date : '';
    if (latestVal === null || dateStr >= latestDate) {
      latestDate = dateStr;
      latestVal = count;
    }
  }
  if (latestVal !== null) return latestVal;

  return (
    parsePositiveIntCount(obj.value) ??
    parsePositiveIntCount((obj.latest as Record<string, unknown> | undefined)?.value)
  );
}

async function querySoundchartsMonthlyListeners(
  spotifyArtistId: string,
  env: MonthlyListenersLookupEnv,
  fetchImpl: typeof fetch
): Promise<number | null> {
  const appId = (env.SOUNDCHARTS_APP_ID || '').trim();
  const apiKey = (env.SOUNDCHARTS_API_KEY || '').trim();
  if (!appId || !apiKey || isProviderOnCooldown('soundcharts')) return null;

  const authHeaders = {
    'x-app-id': appId,
    'x-api-key': apiKey,
  };

  const artistRes = await fetchJsonWithTimeout(
    `https://customer.api.soundcharts.com/api/v2/artist/by-platform/spotify/${encodeURIComponent(spotifyArtistId)}`,
    authHeaders,
    fetchImpl
  );
  if (!artistRes) return null;
  if (artistRes.status === 429 || artistRes.status >= 500) {
    markProviderCooldown('soundcharts');
    return null;
  }

  const artistObj = (artistRes.data as Record<string, unknown> | null)?.object as
    | Record<string, unknown>
    | undefined;
  const uuid =
    typeof artistObj?.uuid === 'string'
      ? artistObj.uuid
      : typeof (artistRes.data as Record<string, unknown> | null)?.uuid === 'string'
        ? String((artistRes.data as Record<string, unknown>).uuid)
        : '';
  if (!uuid) return null;

  const listenRes = await fetchJsonWithTimeout(
    `https://customer.api.soundcharts.com/api/v2/artist/${encodeURIComponent(uuid)}/streaming/spotify/listening`,
    authHeaders,
    fetchImpl
  );
  if (!listenRes) return null;
  if (listenRes.status === 429 || listenRes.status >= 500) {
    markProviderCooldown('soundcharts');
    return null;
  }
  return extractLatestSoundchartsValue(listenRes.data);
}

function extractSongstatsMonthlyListeners(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const statsArr = Array.isArray(obj.stats) ? obj.stats : [];
  for (const entry of statsArr) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    if (String(item.source || '').toLowerCase() !== 'spotify') continue;
    const dataObj = item.data as Record<string, unknown> | undefined;
    const count =
      parsePositiveIntCount(dataObj?.monthly_listeners_current) ??
      parsePositiveIntCount(dataObj?.monthly_listeners);
    if (count !== null) return count;
  }
  return null;
}

async function querySongstatsMonthlyListeners(
  spotifyArtistId: string,
  env: MonthlyListenersLookupEnv,
  fetchImpl: typeof fetch
): Promise<number | null> {
  const apiKey = (env.SONGSTATS_API_KEY || '').trim();
  if (!apiKey || isProviderOnCooldown('songstats')) return null;

  const url = `https://api.songstats.com/enterprise/v1/artists/stats?spotify_artist_id=${encodeURIComponent(spotifyArtistId)}&source=spotify`;
  const res = await fetchJsonWithTimeout(url, { apikey: apiKey }, fetchImpl);
  if (!res) return null;
  if (res.status === 429 || res.status >= 500) {
    markProviderCooldown('songstats');
    return null;
  }
  return extractSongstatsMonthlyListeners(res.data);
}

export async function lookupVerifiedSpotifyMonthlyListeners(
  rawArtistId: string,
  options?: {
    env?: MonthlyListenersLookupEnv;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  }
): Promise<MonthlyListenersResult> {
  const artistId = normalizeSpotifyArtistId(rawArtistId);
  if (!artistId) {
    return { monthlyListeners: null, source: null };
  }

  const env = options?.env ?? (process.env as MonthlyListenersLookupEnv);
  const fetchImpl = options?.fetchImpl ?? fetch;

  if (!options?.bypassCache) {
    const cached = artistMonthlyCache.get(artistId);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.result;
    }
    const existingInflight = inflightRequests.get(artistId);
    if (existingInflight) {
      return existingInflight;
    }
  }

  const run = (async (): Promise<MonthlyListenersResult> => {
    let result: MonthlyListenersResult = {
      monthlyListeners: null,
      source: null,
    };

    const customCount = await queryCustomMonthlyListeners(artistId, env, fetchImpl);
    if (customCount !== null) {
      result = { monthlyListeners: customCount, source: 'custom' };
    } else {
      const soundchartsCount = await querySoundchartsMonthlyListeners(
        artistId,
        env,
        fetchImpl
      );
      if (soundchartsCount !== null) {
        result = { monthlyListeners: soundchartsCount, source: 'soundcharts' };
      } else {
        const songstatsCount = await querySongstatsMonthlyListeners(
          artistId,
          env,
          fetchImpl
        );
        if (songstatsCount !== null) {
          result = { monthlyListeners: songstatsCount, source: 'songstats' };
        }
      }
    }

    if (!options?.bypassCache) {
      const ttl =
        result.monthlyListeners !== null
          ? SUCCESS_CACHE_TTL_MS
          : UNAVAILABLE_CACHE_TTL_MS;
      artistMonthlyCache.set(artistId, {
        result,
        expiresAtMs: Date.now() + ttl,
      });
      trimCacheIfNeeded();
    }

    return result;
  })();

  if (!options?.bypassCache) {
    inflightRequests.set(artistId, run);
  }
  try {
    return await run;
  } finally {
    if (!options?.bypassCache) {
      inflightRequests.delete(artistId);
    }
  }
}

export function resetMonthlyListenersCacheForTests(): void {
  artistMonthlyCache.clear();
  inflightRequests.clear();
  providerCooldownUntilMs.clear();
}
