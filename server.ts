import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const MB_USER_AGENT =
  'VYBE-Music-Player/1.0 (https://musicbrainz.org; contact@vybe-player.local)';
const LRCLIB_USER_AGENT = 'VYBE-Music-Player/1.0 (https://lrclib.net)';

// -----------------------------------------------------------------------------
// Persistent Multi-Layer Cache (In-Memory + Disk Store) & Telemetry
// -----------------------------------------------------------------------------
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: number;
}

const CACHE_DIR = path.resolve(__dirname, '.vybe-cache');
const CACHE_FILE = path.resolve(CACHE_DIR, 'store.json');
if (!CACHE_FILE.startsWith(`${CACHE_DIR}${path.sep}`)) {
  throw new Error('Invalid cache path configuration');
}

const apiCache = new Map<string, CacheEntry<unknown>>();
const staleApiCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

type YouTubeEndpointKind =
  | 'search'
  | 'videos'
  | 'playlistItems'
  | 'channels'
  | 'playlists';

const YOUTUBE_ENDPOINT_COSTS: Record<YouTubeEndpointKind, number> = {
  search: 100,
  videos: 1,
  playlistItems: 1,
  channels: 1,
  playlists: 1,
};

function getPacificDateKey(nowMs = Date.now()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

const ytDiagnostics = {
  dateKeyPT: getPacificDateKey(),
  quotaExhaustedUntil: 0,
  rateLimitCooldownUntil: 0,
  lastErrorCode: null as string | null,
  lastErrorMessage: null as string | null,
  lastErrorAt: null as number | null,
  requestsMade: 0,
  estimatedUnitsUsed: 0,
  requestsByEndpoint: {
    search: 0,
    videos: 0,
    playlistItems: 0,
    channels: 0,
    playlists: 0,
  } as Record<YouTubeEndpointKind, number>,
  cacheHits: 0,
  cacheMisses: 0,
  staleHits: 0,
  negativeHits: 0,
  duplicatesPrevented: 0,
  retriesPerformed: 0,
};

function resetDailyQuotaCountersIfNewDay(): void {
  const today = getPacificDateKey();
  if (ytDiagnostics.dateKeyPT !== today) {
    ytDiagnostics.dateKeyPT = today;
    ytDiagnostics.quotaExhaustedUntil = 0;
    ytDiagnostics.requestsMade = 0;
    ytDiagnostics.estimatedUnitsUsed = 0;
    ytDiagnostics.requestsByEndpoint = {
      search: 0,
      videos: 0,
      playlistItems: 0,
      channels: 0,
      playlists: 0,
    };
  }
}

const PERSISTABLE_PREFIXES = [
  'yt:resolved:',
  'yt:vid:',
  'yt:search:',
  'yt:discover:',
  'yt:playlist:',
  'yt:channel:',
  'yt:neg:',
  'artist:profile:',
  'mb:',
];

function isPersistableKey(key: string): boolean {
  return PERSISTABLE_PREFIXES.some((p) => key.startsWith(p));
}

let persistFlushTimer: ReturnType<typeof setTimeout> | null = null;

function savePersistentStoreNow(): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const now = Date.now();
    const persistedEntries: Record<string, CacheEntry<unknown>> = {};
    let kept = 0;

    // Prioritize resolved video mappings & profiles first
    for (const [key, entry] of staleApiCache.entries()) {
      if (!isPersistableKey(key)) continue;
      if (now - entry.cachedAt > 30 * 24 * 60 * 60 * 1000) continue;
      persistedEntries[key] = entry;
      kept += 1;
      if (kept >= 1500) break;
    }

    const payload = {
      version: 1,
      savedAt: now,
      quota: {
        dateKeyPT: ytDiagnostics.dateKeyPT,
        quotaExhaustedUntil: ytDiagnostics.quotaExhaustedUntil,
        requestsMade: ytDiagnostics.requestsMade,
        estimatedUnitsUsed: ytDiagnostics.estimatedUnitsUsed,
        requestsByEndpoint: ytDiagnostics.requestsByEndpoint,
      },
      entries: persistedEntries,
    };

    const tmpFile = path.resolve(CACHE_DIR, 'store.json.tmp');
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, CACHE_FILE);
  } catch {
    // Non-fatal in ephemeral or read-only containers
  }
}

function schedulePersistentSave(immediate = false): void {
  if (immediate) {
    if (persistFlushTimer) {
      clearTimeout(persistFlushTimer);
      persistFlushTimer = null;
    }
    savePersistentStoreNow();
    return;
  }
  if (persistFlushTimer) return;
  persistFlushTimer = setTimeout(() => {
    persistFlushTimer = null;
    savePersistentStoreNow();
  }, 1500);
}

function loadPersistentStore(): void {
  try {
    if (!fs.existsSync(CACHE_FILE)) return;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      quota?: {
        dateKeyPT?: string;
        quotaExhaustedUntil?: number;
        requestsMade?: number;
        estimatedUnitsUsed?: number;
        requestsByEndpoint?: Partial<Record<YouTubeEndpointKind, number>>;
      };
      entries?: Record<string, CacheEntry<unknown>>;
    };

    const now = Date.now();
    if (parsed.quota && parsed.quota.dateKeyPT === getPacificDateKey(now)) {
      ytDiagnostics.quotaExhaustedUntil = Number(parsed.quota.quotaExhaustedUntil || 0);
      ytDiagnostics.requestsMade = Number(parsed.quota.requestsMade || 0);
      ytDiagnostics.estimatedUnitsUsed = Number(parsed.quota.estimatedUnitsUsed || 0);
      if (parsed.quota.requestsByEndpoint) {
        for (const k of Object.keys(YOUTUBE_ENDPOINT_COSTS) as YouTubeEndpointKind[]) {
          ytDiagnostics.requestsByEndpoint[k] = Number(
            parsed.quota.requestsByEndpoint[k] || 0
          );
        }
      }
    }

    if (parsed.entries) {
      for (const [key, entry] of Object.entries(parsed.entries)) {
        if (!entry || typeof entry.cachedAt !== 'number') continue;
        staleApiCache.set(key, entry);
        if (entry.expiresAt > now) {
          apiCache.set(key, entry);
        }
      }
    }
  } catch {
    // Ignore corrupted cache file cleanly
  }
}

loadPersistentStore();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function getStaleCached<T>(key: string, maxStaleMs = 24 * 60 * 60 * 1000): T | null {
  const entry = staleApiCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > maxStaleMs) {
    staleApiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number, immediateFlush = false): void {
  const now = Date.now();
  if (apiCache.size > 1400) {
    const oldestKey = apiCache.keys().next().value;
    if (oldestKey) apiCache.delete(oldestKey);
  }
  if (staleApiCache.size > 1800) {
    const oldestKey = staleApiCache.keys().next().value;
    if (oldestKey) staleApiCache.delete(oldestKey);
  }
  const entry = { value, expiresAt: now + ttlMs, cachedAt: now };
  apiCache.set(key, entry);
  staleApiCache.set(key, entry);
  if (isPersistableKey(key)) {
    schedulePersistentSave(immediateFlush);
  }
}

function deleteCachedByKey(key: string): void {
  apiCache.delete(key);
  staleApiCache.delete(key);
}

async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  allowStaleFallback = false
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) {
    ytDiagnostics.cacheHits += 1;
    return hit;
  }

  const inflight = inflightRequests.get(key);
  if (inflight) {
    ytDiagnostics.duplicatesPrevented += 1;
    return inflight as Promise<T>;
  }

  ytDiagnostics.cacheMisses += 1;

  const promise = fetcher()
    .then((result) => {
      setCached(key, result, ttlMs);
      inflightRequests.delete(key);
      return result;
    })
    .catch((err) => {
      inflightRequests.delete(key);
      if (allowStaleFallback) {
        const stale = getStaleCached<T>(key);
        if (stale !== null) {
          ytDiagnostics.staleHits += 1;
          if (typeof stale === 'object' && stale !== null && !Array.isArray(stale)) {
            return { ...(stale as Record<string, unknown>), stale: true } as T;
          }
          return stale;
        }
      }
      throw err;
    });

  inflightRequests.set(key, promise);
  return promise;
}

// -----------------------------------------------------------------------------
// MusicBrainz Polite Sequential Rate Limiter (max ~1 req / 1.25s + 503 retry)
// -----------------------------------------------------------------------------
let mbQueueTail: Promise<void> = Promise.resolve();
let mbLastCallMs = 0;

async function mbFetchJson<T>(url: URL): Promise<T> {
  const task = async (): Promise<T> => {
    let lastStatus = 502;
    for (let attempt = 0; attempt < 3; attempt++) {
      const minGap = attempt === 0 ? 1250 : 1750 * attempt;
      const now = Date.now();
      const waitMs = Math.max(0, minGap - (now - mbLastCallMs));
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      mbLastCallMs = Date.now();

      const res = await fetch(url.toString(), {
        headers: {
          'User-Agent': MB_USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (res.ok) {
        return (await res.json()) as T;
      }

      lastStatus = res.status;
      if ((res.status === 503 || res.status === 429) && attempt < 2) {
        continue;
      }

      throw new HttpError(
        res.status >= 400 && res.status < 600 ? res.status : 502,
        'MUSICBRAINZ_ERROR',
        `MusicBrainz responded with HTTP ${res.status}`
      );
    }

    throw new HttpError(
      lastStatus,
      'MUSICBRAINZ_ERROR',
      `MusicBrainz responded with HTTP ${lastStatus}`
    );
  };

  const run = mbQueueTail.then(task, task);
  mbQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

// -----------------------------------------------------------------------------
// Helpers: YouTube ISO-8601 Duration, Host Allowlist & Title Normalization
// -----------------------------------------------------------------------------
function parseIsoDuration(iso: string | undefined): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  return hours * 3600 + mins * 60 + secs;
}

function getYouTubeKey(): string {
  return (process.env.YOUTUBE_API_KEY || '').trim();
}

function getThumbnailUrl(
  thumbnails: Record<string, { url?: string }> | undefined,
  fallbackId?: string
): string {
  return (
    thumbnails?.maxres?.url ||
    thumbnails?.standard?.url ||
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url ||
    (fallbackId ? `https://i.ytimg.com/vi/${fallbackId}/hqdefault.jpg` : '')
  );
}

const EXACT_ALLOWED_THUMB_HOSTS = new Set([
  'i.ytimg.com',
  'i1.ytimg.com',
  'i2.ytimg.com',
  'i3.ytimg.com',
  'i4.ytimg.com',
  'i9.ytimg.com',
  'yt3.ggpht.com',
  'lh3.googleusercontent.com',
  'coverartarchive.org',
  'archive.org',
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'i.scdn.co',
  'mosaic.scdn.co',
]);

function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (EXACT_ALLOWED_THUMB_HOSTS.has(host)) return true;
  if (
    host.endsWith('.archive.org') ||
    host.endsWith('.coverartarchive.org') ||
    host.endsWith('.ytimg.com') ||
    host.endsWith('.googleusercontent.com') ||
    host.endsWith('.mzstatic.com') ||
    host.endsWith('.scdn.co') ||
    host.endsWith('.spotifycdn.com')
  ) {
    return true;
  }
  return false;
}

interface ParsedMusicTitle {
  title: string;
  artist: string;
  featuredArtists: string[];
  cleanedChannel: string;
}

const VIDEO_NOISE_REGEX =
  /[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|official\s*lyric\s*video|official\s*visualizer|lyric\s*video|lyrics?|audio|visualizer|music\s*video|mv|hd|4k|uhd|explicit|clean|prod\.?[^)\]]*|dir(?:ected)?\.?\s*by[^)\]]*|shot\s*by[^)\]]*)\s*[\)\]]/gi;

const TRUSTED_MUSIC_PUBLISHER_REGEX =
  /\b(lyrical\s*lemonade|worldstarhiphop|colors|colorsxstudios|genius|pitchfork|npr\s*music|tiny\s*desk|elevtrtrax|no\s*jumper|the\s*fader|complex|atlantic\s*records|republic\s*records|interscope|warner\s*records|sony\s*music|universal\s*music|capitol\s*records|columbia\s*records|rca\s*records|def\s*jam|island\s*records|elektra|300\s*entertainment|10k\s*projects|empire|quality\s*control|cactus\s*jack|top\s*dawg|ovo\s*sound|alamo\s*records|internet\s*money|monstercat|ultra\s*music|spinnin|fueled\s*by\s*ramen|roadrunner\s*records|epitaph|sub\s*pop|matador|domino|xl\s*recordings|warp\s*records|ninja\s*tune|dirty\s*hit|dreamville|aftermath|shady\s*records|roc\s*nation|cash\s*money|young\s*money|motown|geffen|polydor|parlophone|virgin\s*records|epic\s*records|arista|bmg|concord|awal)\b/i;

function isTrustedMusicPublisherChannel(rawChannel: string): boolean {
  const ch = rawChannel.trim();
  if (!ch) return false;
  return (
    /-\s*Topic$/i.test(ch) ||
    /VEVO$/i.test(ch) ||
    /\bOfficial\b/i.test(ch) ||
    TRUSTED_MUSIC_PUBLISHER_REGEX.test(ch)
  );
}

function extractFeaturedArtists(text: string): {
  base: string;
  featured: string[];
} {
  const featured: string[] = [];
  let base = text;

  const parenFeat =
    /\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^\)\]]+)\s*[\)\]]/gi;
  base = base.replace(parenFeat, (_m, names: string) => {
    for (const part of names.split(/,|&|\band\b/i)) {
      const clean = part.trim();
      if (clean && !featured.includes(clean)) featured.push(clean);
    }
    return '';
  });

  const inlineFeat = /\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;
  const inlineMatch = base.match(inlineFeat);
  if (inlineMatch) {
    for (const part of inlineMatch[1].split(/,|&|\band\b/i)) {
      const clean = part.trim();
      if (clean && !featured.includes(clean)) featured.push(clean);
    }
    base = base.slice(0, inlineMatch.index).trim();
  }

  return { base: base.replace(/\s+/g, ' ').trim(), featured };
}

function cleanChannelAsArtist(rawChannel: string): string {
  return rawChannel
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/Official$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseYouTubeMusicTitle(
  rawTitle: string,
  rawChannel: string
): ParsedMusicTitle {
  const nfkcTitle = rawTitle.normalize('NFKC');
  const nfkcChannel = rawChannel.normalize('NFKC');
  const cleanedChannel = cleanChannelAsArtist(nfkcChannel);

  // Strip trailing pipe metadata (e.g. "| COLORS" or "| Lyrical Lemonade") & noise tags
  let working = nfkcTitle
    .replace(/\|.*$/g, '')
    .replace(VIDEO_NOISE_REGEX, '')
    .replace(/\s+(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|visualizer)\s*$/gi, '')
    .replace(/^["“]|["”]$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const featuredSet: string[] = [];
  let parsedArtist = '';
  let parsedTitle = working;

  const dashParts = working.split(/\s+[-–—]\s+/);
  if (dashParts.length >= 2) {
    const leftRaw = dashParts[0].trim();
    const rightRaw = dashParts.slice(1).join(' - ').trim();

    const leftFeat = extractFeaturedArtists(leftRaw);
    const rightFeat = extractFeaturedArtists(rightRaw);

    for (const f of [...leftFeat.featured, ...rightFeat.featured]) {
      if (!featuredSet.includes(f)) featuredSet.push(f);
    }

    parsedArtist = leftFeat.base.replace(/\s+[x×]\s+.*$/i, '').trim() || leftFeat.base;
    // Also capture "Artist1 x Artist2 - Song" second artist as co/featured if separated by ' x '
    const collabMatch = leftFeat.base.match(/^(.+?)\s+(?:[x×]|&|,)\s+(.+)$/i);
    if (collabMatch) {
      parsedArtist = collabMatch[1].trim();
      const extra = collabMatch[2].trim();
      if (extra && !featuredSet.includes(extra)) featuredSet.push(extra);
    }

    parsedTitle = rightFeat.base;
  } else {
    const titleFeat = extractFeaturedArtists(working);
    parsedTitle = titleFeat.base;
    for (const f of titleFeat.featured) {
      if (!featuredSet.includes(f)) featuredSet.push(f);
    }
    parsedArtist = cleanedChannel;
  }

  return {
    title: parsedTitle || rawTitle.trim(),
    artist: parsedArtist || cleanedChannel,
    featuredArtists: featuredSet,
    cleanedChannel,
  };
}

function normalizeCompare(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  const na = normalizeCompare(a);
  const nb = normalizeCompare(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.75, ratio);
  }
  const ta = new Set(na.split(' ').filter((w) => w.length >= 2));
  const tb = new Set(nb.split(' ').filter((w) => w.length >= 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const w of ta) {
    if (tb.has(w)) overlap += 1;
  }
  return (2 * overlap) / (ta.size + tb.size);
}

// -----------------------------------------------------------------------------
// Cover Art Archive Verification (returns verified HTTPS URL or null)
// -----------------------------------------------------------------------------
async function verifyCoverArtUrl(url: string): Promise<string | null> {
  return cachedFetch(`caa:${url}`, 24 * 60 * 60 * 1000, async () => {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      });
      if (res.status === 200 || res.status === 307 || res.status === 302) {
        return url;
      }
      return null;
    } catch {
      return null;
    }
  });
}

async function resolveCoverArtForRelease(
  releaseGroupId?: string,
  releaseId?: string
): Promise<string | null> {
  if (releaseGroupId) {
    const rgUrl = `https://coverartarchive.org/release-group/${encodeURIComponent(releaseGroupId)}/front-500`;
    const ok = await verifyCoverArtUrl(rgUrl);
    if (ok) return ok;
  }
  if (releaseId) {
    const rUrl = `https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-500`;
    const ok = await verifyCoverArtUrl(rUrl);
    if (ok) return ok;
  }
  return null;
}

// -----------------------------------------------------------------------------
// MusicBrainz Recording & Artist Resolution
// -----------------------------------------------------------------------------
interface MbArtistCredit {
  name?: string;
  joinphrase?: string;
  artist?: {
    id?: string;
    name?: string;
  };
}

interface MbReleaseItem {
  id?: string;
  title?: string;
  date?: string;
  status?: string;
  'release-group'?: {
    id?: string;
    title?: string;
    'primary-type'?: string;
    'secondary-types'?: string[];
  };
}

interface MbRecordingItem {
  id: string;
  score?: number;
  title?: string;
  length?: number; // milliseconds
  'artist-credit'?: MbArtistCredit[];
  releases?: MbReleaseItem[];
}

interface ResolvedMusicMetadata {
  normalizedTitle: string;
  resolvedArtist: string;
  featuredArtists: string[];
  albumTitle: string;
  releaseType: string;
  releaseDate: string;
  musicBrainz: {
    recordingId?: string;
    artistId?: string;
    releaseGroupId?: string;
    releaseId?: string;
    confidence: 'high' | 'medium' | 'low';
  };
  officialArtwork: string | null;
}

function escapeMbTerm(val: string): string {
  return val.replace(/["\\+~!*?:()\[\]{}^-]/g, ' ').replace(/\s+/g, ' ').trim();
}

async function resolveMusicBrainzMetadata(
  rawTitle: string,
  rawArtist: string,
  rawChannel: string,
  targetDurationSec: number
): Promise<ResolvedMusicMetadata> {
  const parsed = parseYouTubeMusicTitle(rawTitle, rawChannel || rawArtist);
  const candidateTitle = parsed.title;
  const candidateArtist =
    rawArtist &&
    normalizeCompare(rawArtist) !== normalizeCompare(rawChannel) &&
    !rawArtist.toLowerCase().includes('topic')
      ? rawArtist
      : parsed.artist;

  const cacheKey = `mb:resolve:${normalizeCompare(candidateArtist)}:${normalizeCompare(candidateTitle)}:${Math.round(targetDurationSec)}`;

  return cachedFetch(cacheKey, 60 * 60 * 1000, async () => {
    const cleanQTitle = escapeMbTerm(candidateTitle);
    const cleanQArtist = escapeMbTerm(candidateArtist);

    if (!cleanQTitle) {
      return {
        normalizedTitle: candidateTitle,
        resolvedArtist: candidateArtist,
        featuredArtists: parsed.featuredArtists,
        albumTitle: '',
        releaseType: '',
        releaseDate: '',
        musicBrainz: { confidence: 'low' },
        officialArtwork: null,
      };
    }

    let recordings: MbRecordingItem[] = [];
    try {
      const url = new URL('https://musicbrainz.org/ws/2/recording');
      const luceneQuery = cleanQArtist
        ? `recording:"${cleanQTitle}" AND artist:"${cleanQArtist}"`
        : `recording:"${cleanQTitle}"`;
      url.searchParams.set('query', luceneQuery);
      url.searchParams.set('limit', '8');
      url.searchParams.set('fmt', 'json');

      const data = await mbFetchJson<{ recordings?: MbRecordingItem[] }>(url);
      recordings = data.recordings || [];

      // Relaxed MusicBrainz query if strict AND missed
      if (recordings.length === 0 && cleanQArtist) {
        const relaxedUrl = new URL('https://musicbrainz.org/ws/2/recording');
        relaxedUrl.searchParams.set('query', `${cleanQTitle} ${cleanQArtist}`);
        relaxedUrl.searchParams.set('limit', '8');
        relaxedUrl.searchParams.set('fmt', 'json');
        const relaxedData = await mbFetchJson<{
          recordings?: MbRecordingItem[];
        }>(relaxedUrl);
        recordings = relaxedData.recordings || [];
      }
    } catch {
      recordings = [];
    }

    let bestRec: MbRecordingItem | null = null;
    let bestScore = 0;

    const wantsRemix = /\bremix\b/i.test(candidateTitle);
    const wantsLive = /\blive\b/i.test(candidateTitle);

    for (const rec of recordings) {
      const recTitle = rec.title || '';
      const credits = rec['artist-credit'] || [];
      const primaryArtistName =
        credits[0]?.artist?.name || credits[0]?.name || '';
      const allCreditNames = credits
        .map((c) => c.artist?.name || c.name || '')
        .join(' ');

      const titleSim = tokenSimilarity(candidateTitle, recTitle);
      const artistSim = cleanQArtist
        ? Math.max(
            tokenSimilarity(candidateArtist, primaryArtistName),
            tokenSimilarity(candidateArtist, allCreditNames) * 0.92
          )
        : 0.6;

      if (titleSim < 0.55 || artistSim < 0.5) continue;

      let durScore = 0.7;
      if (targetDurationSec > 0 && rec.length && rec.length > 0) {
        const diff = Math.abs(rec.length / 1000 - targetDurationSec);
        durScore = diff <= 12 ? 1 : diff <= 35 ? 0.85 : diff <= 75 ? 0.65 : 0.4;
      }

      const featuredMatchBonus =
        parsed.featuredArtists.length > 0 &&
        parsed.featuredArtists.some((f) =>
          allCreditNames.toLowerCase().includes(f.toLowerCase())
        )
          ? 0.08
          : 0;

      const recReleases = rec.releases || [];
      const hasPrimaryStudioRelease = recReleases.some((r) => {
        const pType = r['release-group']?.['primary-type'];
        const sec = r['release-group']?.['secondary-types'] || [];
        const isCompOrRemix =
          sec.includes('Compilation') ||
          sec.includes('DJ-mix') ||
          (!wantsRemix && sec.includes('Remix')) ||
          (!wantsLive && sec.includes('Live'));
        return (
          r.status === 'Official' &&
          (pType === 'Album' || pType === 'EP' || pType === 'Single') &&
          !isCompOrRemix
        );
      });

      const allCompOrRemix =
        recReleases.length > 0 &&
        recReleases.every((r) => {
          const sec = r['release-group']?.['secondary-types'] || [];
          return (
            sec.includes('Compilation') ||
            sec.includes('DJ-mix') ||
            (!wantsRemix && sec.includes('Remix'))
          );
        });

      const mbBonus = ((rec.score || 60) / 100) * 0.08;
      const releaseQualityBonus = hasPrimaryStudioRelease
        ? 0.16
        : allCompOrRemix
          ? -0.14
          : 0.04;

      const total =
        titleSim * 0.44 +
        artistSim * 0.32 +
        durScore * 0.12 +
        featuredMatchBonus +
        mbBonus +
        releaseQualityBonus;

      if (total > bestScore) {
        bestScore = total;
        bestRec = rec;
      }
    }

    if (!bestRec || bestScore < 0.62) {
      return {
        normalizedTitle: candidateTitle,
        resolvedArtist: candidateArtist,
        featuredArtists: parsed.featuredArtists,
        albumTitle: '',
        releaseType: '',
        releaseDate: '',
        musicBrainz: { confidence: 'low' },
        officialArtwork: null,
      };
    }

    const credits = bestRec['artist-credit'] || [];
    const primaryCredit = credits[0];
    const resolvedArtist =
      primaryCredit?.artist?.name || primaryCredit?.name || candidateArtist;
    const artistId = primaryCredit?.artist?.id;

    const featuredFromMb = credits
      .slice(1)
      .map((c) => (c.artist?.name || c.name || '').trim())
      .filter(Boolean);
    const mergedFeatured = Array.from(
      new Set([...parsed.featuredArtists, ...featuredFromMb])
    );

    // Pick best canonical release (prefer official Album / Mixtape / EP / Single over compilations & remixes)
    const releases = [...(bestRec.releases || [])].sort((a, b) => {
      const scoreRel = (r: MbReleaseItem) => {
        let s = 0;
        if (r.status === 'Official') s += 40;
        const pType = r['release-group']?.['primary-type'];
        const secTypes = r['release-group']?.['secondary-types'] || [];
        const isPureOrMixtape =
          secTypes.length === 0 ||
          (secTypes.length === 1 && secTypes[0] === 'Mixtape/Street');

        if (pType === 'Album' && isPureOrMixtape) s += 34;
        else if (pType === 'EP' && isPureOrMixtape) s += 26;
        else if (pType === 'Single' && isPureOrMixtape) s += 24;
        else if (pType === 'Album') s += 12;

        if (secTypes.includes('Compilation')) s -= 45;
        if (secTypes.includes('DJ-mix')) s -= 40;
        if (!wantsRemix && secTypes.includes('Remix')) s -= 35;
        if (!wantsLive && secTypes.includes('Live')) s -= 30;
        if (r.date) s += 5;
        return s;
      };
      return scoreRel(b) - scoreRel(a);
    });

    const chosenRel = releases[0];
    const rgId = chosenRel?.['release-group']?.id;
    const relId = chosenRel?.id;

    // Verify official album/single artwork via Cover Art Archive, fallback to alternate releases for same recording
    let officialArtwork = await resolveCoverArtForRelease(rgId, relId);
    if (!officialArtwork && releases.length > 1) {
      for (const altRel of releases.slice(1, 4)) {
        officialArtwork = await resolveCoverArtForRelease(
          altRel['release-group']?.id,
          altRel.id
        );
        if (officialArtwork) break;
      }
    }

    const confidence: 'high' | 'medium' | 'low' =
      bestScore >= 0.84 ? 'high' : 'medium';

    return {
      normalizedTitle: bestRec.title || candidateTitle,
      resolvedArtist,
      featuredArtists: mergedFeatured,
      albumTitle:
        chosenRel?.['release-group']?.title || chosenRel?.title || '',
      releaseType: chosenRel?.['release-group']?.['primary-type'] || '',
      releaseDate: chosenRel?.date || '',
      musicBrainz: {
        recordingId: bestRec.id,
        artistId,
        releaseGroupId: rgId,
        releaseId: relId,
        confidence,
      },
      officialArtwork,
    };
  });
}

// -----------------------------------------------------------------------------
// LRCLIB Cleaning, Parsing & Multi-Stage Ranked Search
// -----------------------------------------------------------------------------
interface ParsedLyricLine {
  time: number;
  text: string;
}

function parseLrc(lrc: string): ParsedLyricLine[] {
  const lines: ParsedLyricLine[] = [];
  const rows = lrc.split(/\r?\n/);

  for (const row of rows) {
    const matches = [...row.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (matches.length === 0) continue;
    const text = row
      .replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '')
      .trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracRaw = m[3] || '0';
      const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
      lines.push({ time: Number((mins * 60 + secs + frac).toFixed(2)), text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

interface LrcLibRecord {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

interface RankedLyricsCandidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration: number;
  synced: boolean;
  instrumental: boolean;
  lines: ParsedLyricLine[] | null;
  plainLyrics: string | null;
  score: number;
}

function scoreLrcCandidate(
  candidate: LrcLibRecord,
  cleanTitle: string,
  cleanArtist: string,
  featuredArtists: string[],
  albumName: string,
  targetDuration: number
): number {
  if (candidate.instrumental && !candidate.syncedLyrics && !candidate.plainLyrics) {
    return 0.45;
  }
  if (!candidate.syncedLyrics && !candidate.plainLyrics) return 0;

  const candTitle = candidate.trackName || '';
  const candArtist = candidate.artistName || '';
  const titleSim = tokenSimilarity(cleanTitle, candTitle);
  const artistSim = cleanArtist ? tokenSimilarity(cleanArtist, candArtist) : 0.6;

  // Reject clearly unrelated titles or artists
  if (titleSim < 0.45) return 0;
  if (cleanArtist && artistSim < 0.35) {
    // Check if candidate credits match featured artist
    const featMatch = featuredArtists.some(
      (f) => tokenSimilarity(f, candArtist) >= 0.65
    );
    if (!featMatch && titleSim < 0.92) return 0;
  }

  // Soft duration similarity: YouTube videos often have intros/outros (+15..55s),
  // so NEVER reject solely on duration when title + artist are strong!
  let durationScore = 0.65;
  if (
    targetDuration > 0 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 0
  ) {
    const diff = Math.abs(candidate.duration - targetDuration);
    if (diff <= 10) durationScore = 1;
    else if (diff <= 30) durationScore = 0.88;
    else if (diff <= 65) durationScore = 0.72;
    else if (diff <= 110) durationScore = 0.5;
    else durationScore = 0.25;
  }

  const albumBonus =
    albumName && candidate.albumName
      ? tokenSimilarity(albumName, candidate.albumName) * 0.08
      : 0;
  const syncedBonus = candidate.syncedLyrics ? 0.14 : 0;

  return (
    titleSim * 0.48 +
    artistSim * 0.32 +
    durationScore * 0.12 +
    albumBonus +
    syncedBonus
  );
}

function formatCandidate(
  rec: LrcLibRecord,
  score: number
): RankedLyricsCandidate {
  const lines = rec.syncedLyrics ? parseLrc(rec.syncedLyrics) : [];
  return {
    id: rec.id,
    trackName: rec.trackName || 'Unknown Track',
    artistName: rec.artistName || 'Unknown Artist',
    albumName: rec.albumName || undefined,
    duration: typeof rec.duration === 'number' ? Math.round(rec.duration) : 0,
    synced: lines.length > 0,
    instrumental: Boolean(rec.instrumental),
    lines: lines.length > 0 ? lines : null,
    plainLyrics: rec.plainLyrics || null,
    score: Number(score.toFixed(3)),
  };
}

// -----------------------------------------------------------------------------
// Express App & API Routes
// -----------------------------------------------------------------------------
class HttpError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  constructor(
    status: number,
    code: string,
    message: string,
    retryable = false
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function detectYouTubeEndpointKind(url: URL): YouTubeEndpointKind {
  const p = url.pathname;
  if (p.endsWith('/search')) return 'search';
  if (p.endsWith('/playlistItems')) return 'playlistItems';
  if (p.endsWith('/channels')) return 'channels';
  if (p.endsWith('/playlists')) return 'playlists';
  return 'videos';
}

function isYouTubeQuotaBlocked(): boolean {
  resetDailyQuotaCountersIfNewDay();
  return Date.now() < ytDiagnostics.quotaExhaustedUntil;
}

function isYouTubeRateLimitedCooldown(): boolean {
  return Date.now() < ytDiagnostics.rateLimitCooldownUntil;
}

async function fetchYouTubeJson<T>(
  url: URL,
  endpointOverride?: YouTubeEndpointKind
): Promise<T> {
  resetDailyQuotaCountersIfNewDay();

  // Fail fast when daily quota is exhausted — never spend outbound calls or retries
  if (isYouTubeQuotaBlocked()) {
    throw new HttpError(
      429,
      'YOUTUBE_QUOTA_EXCEEDED',
      'YouTube Data API daily quota is in cooldown until midnight Pacific Time. Cached, MusicBrainz, and local tracks remain playable.',
      false
    );
  }

  // Respect transient rate-limit cooldown window to prevent burst retry storms
  if (isYouTubeRateLimitedCooldown()) {
    throw new HttpError(
      429,
      'YOUTUBE_RATE_LIMITED',
      'YouTube API is in a short rate-limit cooldown. Using cached and MusicBrainz data automatically.',
      true
    );
  }

  const endpoint = endpointOverride || detectYouTubeEndpointKind(url);
  const maxAttempts = 2; // Strictly bounded: 1 initial + at most 1 backoff retry for transient 429/5xx

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    ytDiagnostics.requestsMade += 1;
    ytDiagnostics.requestsByEndpoint[endpoint] =
      (ytDiagnostics.requestsByEndpoint[endpoint] || 0) + 1;
    ytDiagnostics.estimatedUnitsUsed += YOUTUBE_ENDPOINT_COSTS[endpoint] || 1;
    schedulePersistentSave(false);

    let res: globalThis.Response;
    try {
      res = await fetch(url.toString(), {
        signal: AbortSignal.timeout(8000),
      });
    } catch (networkErr) {
      if (attempt < maxAttempts - 1) {
        ytDiagnostics.retriesPerformed += 1;
        const delayMs = 450 + Math.round(Math.random() * 250);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      ytDiagnostics.lastErrorCode = 'YOUTUBE_UPSTREAM_ERROR';
      ytDiagnostics.lastErrorMessage =
        networkErr instanceof Error && networkErr.name === 'TimeoutError'
          ? 'YouTube Data API request timed out.'
          : 'Temporary network error contacting YouTube Data API.';
      ytDiagnostics.lastErrorAt = Date.now();
      throw new HttpError(
        504,
        'YOUTUBE_UPSTREAM_ERROR',
        ytDiagnostics.lastErrorMessage,
        true
      );
    }

    let data: (T & {
      error?: {
        code?: number;
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    }) | null = null;

    try {
      data = (await res.json()) as T & {
        error?: {
          code?: number;
          message?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };
    } catch {
      data = null;
    }

    if (res.ok && data) {
      return data;
    }

    const reasons = (data?.error?.errors || [])
      .map((e) => e.reason || '')
      .filter(Boolean);
    const primaryReason = reasons[0] || '';

    // 1. Permanent Daily Quota Exceeded (zero retries; enter cooldown)
    if (
      reasons.some((r) =>
        [
          'quotaExceeded',
          'dailyLimitExceeded',
          'dailyLimitExceededUnreg',
        ].includes(r)
      )
    ) {
      ytDiagnostics.quotaExhaustedUntil = Date.now() + 6 * 60 * 60 * 1000;
      ytDiagnostics.lastErrorCode = 'YOUTUBE_QUOTA_EXCEEDED';
      ytDiagnostics.lastErrorMessage =
        'YouTube Data API daily quota reached (resets at midnight Pacific Time).';
      ytDiagnostics.lastErrorAt = Date.now();
      schedulePersistentSave(true);
      throw new HttpError(
        429,
        'YOUTUBE_QUOTA_EXCEEDED',
        'YouTube Data API daily quota has been reached (resets at midnight Pacific Time). Cached and local catalog tracks remain playable.',
        false
      );
    }

    // 2. Permanent API Key / Configuration Error (zero retries)
    if (
      reasons.some((r) =>
        ['keyInvalid', 'accessNotConfigured', 'ipRefererBlocked'].includes(r)
      )
    ) {
      ytDiagnostics.lastErrorCode = 'YOUTUBE_AUTH_ERROR';
      ytDiagnostics.lastErrorMessage =
        data?.error?.message || 'YouTube Data API key is invalid or restricted.';
      ytDiagnostics.lastErrorAt = Date.now();
      throw new HttpError(
        403,
        'YOUTUBE_AUTH_ERROR',
        ytDiagnostics.lastErrorMessage,
        false
      );
    }

    // 3. Transient Rate Limits or Upstream 5xx (single bounded backoff + short cooldown)
    const isTransientRateOrUpstream =
      res.status === 429 ||
      res.status === 503 ||
      res.status === 500 ||
      res.status === 502 ||
      reasons.some((r) =>
        [
          'rateLimitExceeded',
          'userRateLimitExceeded',
          'servingLimitExceeded',
          'backendError',
        ].includes(r)
      );

    if (isTransientRateOrUpstream) {
      const retryAfterSec = Number(res.headers.get('retry-after') || '0');
      if (attempt < maxAttempts - 1 && retryAfterSec <= 3) {
        ytDiagnostics.retriesPerformed += 1;
        const backoffMs =
          retryAfterSec > 0
            ? retryAfterSec * 1000
            : 550 + Math.round(Math.random() * 250);
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      const cooldownSec = Math.max(8, Math.min(30, retryAfterSec || 12));
      ytDiagnostics.rateLimitCooldownUntil = Date.now() + cooldownSec * 1000;
      const code =
        res.status === 429 || primaryReason.toLowerCase().includes('ratelimit')
          ? 'YOUTUBE_RATE_LIMITED'
          : 'YOUTUBE_UPSTREAM_ERROR';
      ytDiagnostics.lastErrorCode = code;
      ytDiagnostics.lastErrorMessage =
        code === 'YOUTUBE_RATE_LIMITED'
          ? 'YouTube API is temporarily rate-limiting requests. Wait a few seconds and retry.'
          : data?.error?.message || 'YouTube Data API is temporarily unavailable.';
      ytDiagnostics.lastErrorAt = Date.now();
      throw new HttpError(
        code === 'YOUTUBE_RATE_LIMITED' ? 429 : 503,
        code,
        ytDiagnostics.lastErrorMessage,
        true
      );
    }

    ytDiagnostics.lastErrorCode = 'YOUTUBE_API_ERROR';
    ytDiagnostics.lastErrorMessage =
      data?.error?.message || 'YouTube Data API request failed.';
    ytDiagnostics.lastErrorAt = Date.now();
    throw new HttpError(
      res.status >= 400 && res.status < 600 ? res.status : 502,
      'YOUTUBE_API_ERROR',
      ytDiagnostics.lastErrorMessage,
      false
    );
  }

  throw new HttpError(
    503,
    'YOUTUBE_UPSTREAM_ERROR',
    'YouTube Data API request failed after retries.',
    true
  );
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      retryable: err.retryable,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(500).json({ error: 'INTERNAL_ERROR', message: msg, retryable: false });
}

interface YouTubeVideoApiItem {
  id: string;
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    categoryId?: string;
    liveBroadcastContent?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
  contentDetails?: {
    duration?: string;
  };
  status?: {
    embeddable?: boolean;
  };
  statistics?: {
    viewCount?: string;
  };
}

const NON_MUSIC_NOISE_REGEX =
  /\b(gameplay|walkthrough|playthrough|let'?s\s*play|speedrun|boss\s*fight|gaming|fortnite|minecraft|roblox|valorant|elden\s*ring|gta|reaction|reacts\s*to|first\s*time\s*hearing|interview|podcast|full\s*episode|tutorial|guitar\s*lesson|piano\s*lesson|drum\s*cover|chord\s*lesson|how\s*to\s*play|movie\s*clip|scene\s*from|official\s*trailer|teaser\s*trailer|unboxing|vlog|review|10\s*hours|1\s*hour\s*loop|8d\s*audio|nightcore|chipmunk|type\s*beat|free\s*beat|karaoke|instrumental\s*cover)\b/i;

function scoreMusicSearchItem(
  item: ReturnType<typeof mapVideoItem>,
  query: string
): number {
  if (!item.embeddable) return -99;
  if (item.duration > 0 && item.duration < 32) return -99;

  const qLower = query.toLowerCase();
  const combined = `${item.originalTitle} ${item.originalChannel}`;
  const lower = combined.toLowerCase();

  // Exclude live streams unless user explicitly asked for live
  if (
    item.liveBroadcastContent === 'live' &&
    !/\b(live|radio|stream|concert|session)\b/i.test(qLower)
  ) {
    return -50;
  }

  // Exclude/heavily penalize obvious non-music content unless query specifically requested it
  if (NON_MUSIC_NOISE_REGEX.test(lower)) {
    const queryAsksForIt =
      /\b(remix|live|cover|karaoke|instrumental|reaction|interview|lesson|tutorial|beat|trailer)\b/i.test(
        qLower
      );
    if (!queryAsksForIt) {
      return -40;
    }
  }

  // Unlikely long compilations (>45 min) unless album/mix/concert requested
  if (
    item.duration > 2700 &&
    !/\b(album|mix|playlist|concert|set|symphony|full)\b/i.test(qLower)
  ) {
    return -25;
  }

  let score = 0;

  // YouTube Music category (10)
  if (item.categoryId === '10') {
    score += 4.5;
  } else if (item.categoryId && !item.isOfficialHint) {
    score -= 5.0;
  }

  // Prioritize official artist uploads, Topic, VEVO, and trusted publishers
  if (/-\s*Topic$/i.test(item.originalChannel)) score += 4.2;
  if (/VEVO$/i.test(item.originalChannel)) score += 4.0;
  if (TRUSTED_MUSIC_PUBLISHER_REGEX.test(item.originalChannel)) score += 3.6;
  if (/\bOfficial\b/i.test(item.originalChannel)) score += 2.6;
  if (
    /\bofficial\s*(music\s*video|audio|video|lyric\s*video|visualizer)\b/i.test(
      item.originalTitle
    )
  ) {
    score += 2.5;
  }
  if (item.isOfficialHint) score += 1.5;

  // Query relevance against cleaned music title + artist
  const sim = Math.max(
    tokenSimilarity(query, `${item.artistName} ${item.title}`),
    tokenSimilarity(query, item.originalTitle) * 0.92,
    tokenSimilarity(query, item.artistName) * 0.85
  );
  score += sim * 4.0;

  // Plausible track duration (1m .. 10m)
  if (item.duration >= 70 && item.duration <= 600) {
    score += 1.0;
  }

  return score;
}

function mapVideoItem(item: YouTubeVideoApiItem) {
  const rawTitle = item.snippet?.title || 'Untitled Track';
  const rawChannel = item.snippet?.channelTitle || 'YouTube';
  const parsed = parseYouTubeMusicTitle(rawTitle, rawChannel);
  const duration = parseIsoDuration(item.contentDetails?.duration);
  const youtubeArtwork = getThumbnailUrl(item.snippet?.thumbnails, item.id);
  const isOfficial =
    /-\s*Topic$/i.test(rawChannel) ||
    /VEVO$/i.test(rawChannel) ||
    /official/i.test(rawTitle) ||
    isTrustedMusicPublisherChannel(rawChannel);
  const viewCountRaw = Number(item.statistics?.viewCount);
  const youtubeViewCount =
    Number.isFinite(viewCountRaw) && viewCountRaw > 0 ? viewCountRaw : null;

  return {
    id: `yt-${item.id}`,
    youtubeVideoId: item.id,
    title: parsed.title,
    originalTitle: rawTitle,
    originalChannel: rawChannel,
    featuredArtists: parsed.featuredArtists,
    artistId: item.snippet?.channelId || `yt-ch-${rawChannel}`,
    artistName: parsed.artist || parsed.cleanedChannel,
    channelTitle: rawChannel,
    duration,
    artwork: youtubeArtwork,
    youtubeArtwork,
    publishedAt: item.snippet?.publishedAt || '',
    categoryId: item.snippet?.categoryId || '',
    liveBroadcastContent: item.snippet?.liveBroadcastContent || 'none',
    embeddable: item.status?.embeddable !== false,
    isOfficialHint: isOfficial,
    youtubeViewCount,
  };
}

async function hydrateVideosByIds(
  videoIds: string[],
  apiKey: string
): Promise<Map<string, ReturnType<typeof mapVideoItem>>> {
  const unique = Array.from(new Set(videoIds.filter(Boolean))).slice(0, 25);
  const result = new Map<string, ReturnType<typeof mapVideoItem>>();
  if (unique.length === 0) return result;

  const missing: string[] = [];
  for (const id of unique) {
    const cachedVideo = getCached<ReturnType<typeof mapVideoItem>>(`yt:vid:${id}`);
    if (cachedVideo) {
      ytDiagnostics.cacheHits += 1;
      result.set(id, cachedVideo);
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0) return result;

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,contentDetails,status,statistics');
  url.searchParams.set('id', missing.join(','));
  url.searchParams.set('key', apiKey);

  const data = await fetchYouTubeJson<{ items?: YouTubeVideoApiItem[] }>(
    url,
    'videos'
  );
  for (const item of data.items || []) {
    const mapped = mapVideoItem(item);
    setCached(`yt:vid:${item.id}`, mapped, 24 * 60 * 60 * 1000);
    result.set(item.id, mapped);
  }
  return result;
}

// -----------------------------------------------------------------------------
// Spotify OAuth 2.0 PKCE Configuration & Persistent Session Store (No Secrets Exposed)
// -----------------------------------------------------------------------------
interface SpotifyPendingAuth {
  codeVerifier: string;
  redirectUri: string;
  openerOrigin: string;
  createdAt: number;
}

interface SpotifySession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope: string;
  displayName?: string;
  product?: string;
  country?: string;
}

interface SpotifyClaimEntry {
  sid: string;
  openerOrigin: string;
  createdAt: number;
}

const SPOTIFY_SESSION_FILE = path.resolve(CACHE_DIR, 'spotify-sessions.json');
if (!SPOTIFY_SESSION_FILE.startsWith(`${CACHE_DIR}${path.sep}`)) {
  throw new Error('Invalid Spotify session store path configuration');
}

const spotifyPendingAuth = new Map<string, SpotifyPendingAuth>();
const spotifySessions = new Map<string, SpotifySession>();
const spotifyClaimCodes = new Map<string, SpotifyClaimEntry>();

function cleanEnvSecret(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function saveSpotifySessionStore(): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const now = Date.now();
    const pendingObj: Record<string, SpotifyPendingAuth> = {};
    for (const [k, v] of spotifyPendingAuth.entries()) {
      if (now - v.createdAt <= 10 * 60 * 1000) {
        pendingObj[k] = v;
      } else {
        spotifyPendingAuth.delete(k);
      }
    }

    const sessionsObj: Record<string, SpotifySession> = {};
    for (const [sid, sess] of spotifySessions.entries()) {
      if (now < sess.expiresAt || Boolean(sess.refreshToken)) {
        sessionsObj[sid] = sess;
      } else {
        spotifySessions.delete(sid);
      }
    }

    const tmpFile = path.resolve(CACHE_DIR, 'spotify-sessions.json.tmp');
    fs.writeFileSync(
      tmpFile,
      JSON.stringify({
        version: 1,
        savedAt: now,
        pendingAuth: pendingObj,
        sessions: sessionsObj,
      }),
      { encoding: 'utf8', mode: 0o600 }
    );
    fs.renameSync(tmpFile, SPOTIFY_SESSION_FILE);
  } catch {
    // Non-fatal on ephemeral or read-only filesystems
  }
}

function loadSpotifySessionStore(): void {
  try {
    if (!fs.existsSync(SPOTIFY_SESSION_FILE)) return;
    const raw = fs.readFileSync(SPOTIFY_SESSION_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      pendingAuth?: Record<string, SpotifyPendingAuth>;
      sessions?: Record<string, SpotifySession>;
    };
    const now = Date.now();
    if (parsed.pendingAuth && typeof parsed.pendingAuth === 'object') {
      for (const [k, v] of Object.entries(parsed.pendingAuth)) {
        if (
          v &&
          typeof v.codeVerifier === 'string' &&
          typeof v.redirectUri === 'string' &&
          typeof v.createdAt === 'number' &&
          now - v.createdAt <= 10 * 60 * 1000
        ) {
          spotifyPendingAuth.set(k, v);
        }
      }
    }
    if (parsed.sessions && typeof parsed.sessions === 'object') {
      for (const [sid, sess] of Object.entries(parsed.sessions)) {
        if (
          sess &&
          typeof sess.accessToken === 'string' &&
          typeof sess.expiresAt === 'number' &&
          (now < sess.expiresAt || typeof sess.refreshToken === 'string')
        ) {
          spotifySessions.set(sid, sess);
        }
      }
    }
  } catch {
    // Ignore corrupted session file cleanly
  }
}

loadSpotifySessionStore();

function getSpotifyConfig() {
  const clientId = cleanEnvSecret(process.env.SPOTIFY_CLIENT_ID);
  const clientSecret = cleanEnvSecret(process.env.SPOTIFY_CLIENT_SECRET);
  const redirectUriRaw = cleanEnvSecret(process.env.SPOTIFY_REDIRECT_URI);

  let validRedirectUri = '';
  let redirectOrigin: string | null = null;
  let callbackPath = '/auth/spotify/callback';
  let redirectError: string | null = null;

  if (redirectUriRaw) {
    try {
      const parsed = new URL(redirectUriRaw);
      const isHttps = parsed.protocol === 'https:';
      const isLocal =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (isHttps || isLocal) {
        validRedirectUri = parsed.toString();
        redirectOrigin = parsed.origin;
        callbackPath = parsed.pathname || '/auth/spotify/callback';
      } else {
        redirectError =
          'SPOTIFY_REDIRECT_URI must use HTTPS (or http://localhost for local development).';
      }
    } catch {
      redirectError = 'SPOTIFY_REDIRECT_URI is not a valid URL.';
    }
  }

  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push('SPOTIFY_CLIENT_ID');
  if (!redirectUriRaw) missingEnvVars.push('SPOTIFY_REDIRECT_URI');

  // PKCE flow only requires SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI.
  const configured = Boolean(clientId && validRedirectUri);
  let reason: string | null = null;
  if (missingEnvVars.length === 2) {
    reason =
      'Missing SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI environment variables on the server.';
  } else if (!clientId) {
    reason = 'Missing SPOTIFY_CLIENT_ID environment variable on the server.';
  } else if (!redirectUriRaw) {
    reason = 'Missing SPOTIFY_REDIRECT_URI environment variable on the server.';
  } else if (redirectError) {
    reason = redirectError;
  }

  return {
    clientId,
    clientSecret,
    redirectUri: validRedirectUri,
    redirectOrigin,
    callbackPath,
    configured,
    hasClientId: Boolean(clientId),
    hasRedirectUri: Boolean(validRedirectUri),
    missingEnvVars,
    reason,
  };
}

function getRequestOrigin(req: Request): string | null {
  const fwdHost = String(req.get('x-forwarded-host') || '')
    .split(',')[0]
    .trim();
  const host = fwdHost || String(req.get('host') || '').trim();
  if (!host) return null;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isLocalHost =
    host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto =
    fwdProto === 'https' || req.secure
      ? 'https'
      : isLocalHost
        ? 'http'
        : 'https';
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

function isAllowedAppOrigin(
  candidateOrigin: string,
  redirectOrigin: string | null,
  req?: Request
): boolean {
  if (!candidateOrigin) return false;
  let parsed: URL;
  try {
    parsed = new URL(candidateOrigin);
  } catch {
    return false;
  }
  if (parsed.origin !== candidateOrigin) return false;

  const isLocal =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocal) return false;

  if (redirectOrigin && parsed.origin === redirectOrigin) return true;

  const appUrlRaw = cleanEnvSecret(process.env.APP_URL);
  if (appUrlRaw) {
    try {
      if (new URL(appUrlRaw).origin === parsed.origin) return true;
    } catch {
      // Ignore malformed APP_URL
    }
  }

  if (req) {
    const reqOrigin = getRequestOrigin(req);
    if (reqOrigin && reqOrigin === parsed.origin) return true;
  }

  const h = parsed.hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === 'ai.studio' ||
    h.endsWith('.ai.studio') ||
    h.endsWith('.run.app')
  ) {
    return true;
  }

  return false;
}

function isHttpsRequest(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || fwdProto === 'https';
}

function buildSpotifySessionCookie(
  sid: string,
  req: Request,
  options: { maxAge: number; partitioned?: boolean }
): string {
  const encoded = encodeURIComponent(sid);
  if (isHttpsRequest(req)) {
    const part = options.partitioned ? '; Partitioned' : '';
    return `vybe_sp_sid=${encoded}; Path=/; HttpOnly; Secure; SameSite=None${part}; Max-Age=${options.maxAge}`;
  }
  return `vybe_sp_sid=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${options.maxAge}`;
}

function assertAllowedPostOrigin(
  req: Request,
  cfgRedirectOrigin: string | null
): boolean {
  const originHeader = String(req.get('origin') || '').trim();
  if (originHeader) {
    return isAllowedAppOrigin(originHeader, cfgRedirectOrigin, req);
  }
  const refererHeader = String(req.get('referer') || '').trim();
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      return isAllowedAppOrigin(refOrigin, cfgRedirectOrigin, req);
    } catch {
      return false;
    }
  }
  // Allow same-host direct API calls without Origin/Referer only on localhost tests
  const host = String(req.get('host') || '').trim().toLowerCase();
  return host.startsWith('localhost') || host.startsWith('127.0.0.1');
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function getSpotifySessionFromReq(req: Request): {
  sid: string | null;
  session: SpotifySession | null;
} {
  const cookies = parseCookies(req);
  const sid = cookies.vybe_sp_sid || null;
  if (!sid) return { sid: null, session: null };
  const sess = spotifySessions.get(sid) || null;
  return { sid, session: sess };
}

function getSpotifyPublicStatus(req?: Request) {
  const cfg = getSpotifyConfig();
  const sessInfo = req ? getSpotifySessionFromReq(req) : { sid: null, session: null };
  const authenticated = Boolean(
    sessInfo.session &&
      (Date.now() < sessInfo.session.expiresAt || sessInfo.session.refreshToken)
  );
  return {
    configured: cfg.configured,
    hasClientId: cfg.hasClientId,
    hasRedirectUri: cfg.hasRedirectUri,
    authenticated,
    displayName: authenticated ? sessInfo.session?.displayName || null : null,
    product: authenticated ? sessInfo.session?.product || null : null,
    expiresAt: authenticated ? sessInfo.session?.expiresAt || null : null,
    callbackPath: cfg.callbackPath,
    redirectOrigin: cfg.redirectOrigin,
    missingEnvVars: cfg.missingEnvVars,
    reason: cfg.reason,
    requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
  };
}

function renderOAuthPopupHtml(payload: {
  type: 'SPOTIFY_AUTH_SUCCESS' | 'SPOTIFY_AUTH_ERROR';
  message: string;
  targetOrigin: string;
  claimCode?: string;
}): string {
  const safeMsg = payload.message.replace(/[<>&"']/g, '');
  const safeTargetOrigin = payload.targetOrigin || '';
  const serializedPayload = JSON.stringify({
    type: payload.type,
    message: payload.message,
    ...(payload.claimCode ? { claimCode: payload.claimCode } : {}),
  }).replace(/</g, '\\u003c');
  const serializedTargetOrigin = JSON.stringify(safeTargetOrigin).replace(
    /</g,
    '\\u003c'
  );
  const isSuccess = payload.type === 'SPOTIFY_AUTH_SUCCESS';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>VYBE Spotify Authorization</title>
</head>
<body style="background:#090b10;color:#e4e4e7;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
  <div style="text-align:center;padding:28px;max-width:380px;border:1px solid rgba(255,255,255,0.1);border-radius:20px;background:rgba(255,255,255,0.04)">
    <div style="font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:${isSuccess ? '#6ee7b7' : '#fda4af'};margin-bottom:10px">
      ${isSuccess ? 'Spotify Connected' : 'Spotify Authorization'}
    </div>
    <p style="font-size:14px;line-height:1.55;margin:0 0 16px 0">${safeMsg}</p>
    <button type="button" onclick="window.close()" style="background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:10px;padding:8px 14px;font-size:12px;cursor:pointer">
      Close Window
    </button>
  </div>
  <script>
    (function () {
      var msg = ${serializedPayload};
      var targetOrigin = ${serializedTargetOrigin} || window.location.origin;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(msg, targetOrigin);
        }
      } catch (e) {}
      setTimeout(function () {
        try { window.close(); } catch (e) {}
      }, ${isSuccess ? '220' : '1800'});
    })();
  </script>
</body>
</html>`;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Health & configuration status (never exposes secret values)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      youtubeConfigured: Boolean(getYouTubeKey()),
      spotifyConfigured: getSpotifyConfig().configured,
    });
  });

  app.get('/api/youtube/status', (_req: Request, res: Response) => {
    res.json({ configured: Boolean(getYouTubeKey()) });
  });

  function buildYouTubeDiagnosticsSnapshot() {
    resetDailyQuotaCountersIfNewDay();
    const configured = Boolean(getYouTubeKey());
    const now = Date.now();
    const quotaExhausted = now < ytDiagnostics.quotaExhaustedUntil;
    const cooldownActive = now < ytDiagnostics.rateLimitCooldownUntil;
    return {
      configured,
      quotaExhausted,
      quotaExhaustedUntil: quotaExhausted ? ytDiagnostics.quotaExhaustedUntil : null,
      cooldownActive,
      cooldownUntil: cooldownActive ? ytDiagnostics.rateLimitCooldownUntil : null,
      quotaResetHint: quotaExhausted
        ? 'Daily YouTube Data API quota resets at midnight Pacific Time.'
        : null,
      dateKeyPT: ytDiagnostics.dateKeyPT,
      requestsMade: ytDiagnostics.requestsMade,
      estimatedUnitsUsed: ytDiagnostics.estimatedUnitsUsed,
      dailyLimitReference: 10000,
      requestsByEndpoint: { ...ytDiagnostics.requestsByEndpoint },
      cacheHits: ytDiagnostics.cacheHits,
      cacheMisses: ytDiagnostics.cacheMisses,
      staleHits: ytDiagnostics.staleHits,
      negativeHits: ytDiagnostics.negativeHits,
      duplicatesPrevented: ytDiagnostics.duplicatesPrevented,
      retriesPerformed: ytDiagnostics.retriesPerformed,
      lastErrorCode: ytDiagnostics.lastErrorCode,
      lastErrorMessage: ytDiagnostics.lastErrorMessage,
      lastErrorAt: ytDiagnostics.lastErrorAt,
      cacheEntries: apiCache.size,
      staleEntries: staleApiCache.size,
      timestamp: now,
    };
  }

  app.get('/api/youtube/diagnostics', (_req: Request, res: Response) => {
    res.json(buildYouTubeDiagnosticsSnapshot());
  });

  app.get('/api/diagnostics', (req: Request, res: Response) => {
    res.json({
      youtube: buildYouTubeDiagnosticsSnapshot(),
      spotify: getSpotifyPublicStatus(req),
      cache: {
        memoryEntries: apiCache.size,
        persistentEntries: Array.from(staleApiCache.keys()).filter(isPersistableKey)
          .length,
        inflightRequests: inflightRequests.size,
      },
      timestamp: Date.now(),
    });
  });

  // 1. Low-cost Music Discovery (chart=mostPopular costs 1 quota unit, cached 1h)
  app.get('/api/youtube/discover', async (req: Request, res: Response) => {
    const apiKey = getYouTubeKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
      });
      return;
    }

    const regionRaw = String(req.query.region || 'US').toUpperCase();
    const region = /^[A-Z]{2}$/.test(regionRaw) ? regionRaw : 'US';

    try {
      const payload = await cachedFetch(
        `yt:discover:${region}`,
        60 * 60 * 1000,
        async () => {
          const url = new URL('https://www.googleapis.com/youtube/v3/videos');
          url.searchParams.set('part', 'snippet,contentDetails,status');
          url.searchParams.set('chart', 'mostPopular');
          url.searchParams.set('videoCategoryId', '10');
          url.searchParams.set('regionCode', region);
          url.searchParams.set('maxResults', '12');
          url.searchParams.set('key', apiKey);

          const data = await fetchYouTubeJson<{
            items?: YouTubeVideoApiItem[];
          }>(url, 'videos');

          const tracks = (data.items || [])
            .map(mapVideoItem)
            .filter((t) => t.embeddable && t.duration > 30);

          return { tracks };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 2. Real YouTube Music Search (single search call + persistent cache + negative cache)
  app.get('/api/youtube/search', async (req: Request, res: Response) => {
    const apiKey = getYouTubeKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
      });
      return;
    }

    const rawQ = String(req.query.q || '').trim();
    if (!rawQ || rawQ.length > 120) {
      res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Search query must be between 1 and 120 characters.',
      });
      return;
    }

    const filterRaw = String(req.query.filter || 'all');
    const filter = ['all', 'songs', 'playlists', 'channels'].includes(filterRaw)
      ? filterRaw
      : 'all';

    const pageTokenRaw = String(req.query.pageToken || '').trim();
    const pageToken = /^[A-Za-z0-9_-]{1,64}$/.test(pageTokenRaw)
      ? pageTokenRaw
      : '';

    const normalizedQ = normalizeCompare(rawQ) || rawQ.toLowerCase();
    const cacheKey = `yt:search:${filter}:${normalizedQ}:${pageToken}`;
    const negKey = `yt:neg:search:${filter}:${normalizedQ}:${pageToken}`;

    const negHit = getCached<{
      videos: [];
      playlists: [];
      channels: [];
      nextPageToken: null;
      negativeCached: true;
    }>(negKey);
    if (negHit) {
      ytDiagnostics.negativeHits += 1;
      res.json(negHit);
      return;
    }

    try {
      const payload = await cachedFetch(
        cacheKey,
        30 * 60 * 1000,
        async () => {
          const searchUrl = new URL(
            'https://www.googleapis.com/youtube/v3/search'
          );
          searchUrl.searchParams.set('part', 'snippet');
          searchUrl.searchParams.set('q', rawQ);
          searchUrl.searchParams.set('maxResults', '12');
          searchUrl.searchParams.set('safeSearch', 'moderate');
          searchUrl.searchParams.set('key', apiKey);
          if (pageToken) searchUrl.searchParams.set('pageToken', pageToken);

          if (filter === 'songs') {
            searchUrl.searchParams.set('type', 'video');
            searchUrl.searchParams.set('videoCategoryId', '10');
            searchUrl.searchParams.set('videoEmbeddable', 'true');
          } else if (filter === 'playlists') {
            searchUrl.searchParams.set('type', 'playlist');
          } else if (filter === 'channels') {
            searchUrl.searchParams.set('type', 'channel');
          } else {
            searchUrl.searchParams.set('type', 'video,playlist,channel');
          }

          interface SearchApiItem {
            id?: {
              kind?: string;
              videoId?: string;
              playlistId?: string;
              channelId?: string;
            };
            snippet?: {
              title?: string;
              description?: string;
              channelId?: string;
              channelTitle?: string;
              publishedAt?: string;
              thumbnails?: Record<string, { url?: string }>;
            };
          }

          const data = await fetchYouTubeJson<{
            nextPageToken?: string;
            items?: SearchApiItem[];
          }>(searchUrl, 'search');

          const items = data.items || [];
          const videoIds = items
            .map((i) => i.id?.videoId)
            .filter((id): id is string => Boolean(id));

          const hydratedMap = await hydrateVideosByIds(videoIds, apiKey);

          const scoredVideos = videoIds
            .map((id) => hydratedMap.get(id))
            .filter((v): v is NonNullable<typeof v> => Boolean(v))
            .map((item) => ({ item, score: scoreMusicSearchItem(item, rawQ) }));

          const musicOnly = scoredVideos
            .filter((entry) => entry.score > 0.5)
            .sort((a, b) => b.score - a.score)
            .map((entry) => entry.item);

          // Never trigger a second 100-unit search call automatically; keep best plausible items
          const videos =
            musicOnly.length > 0
              ? musicOnly
              : scoredVideos
                  .filter((entry) => entry.score > -30)
                  .sort((a, b) => b.score - a.score)
                  .map((entry) => entry.item);

          const playlists = items
            .filter((i) => Boolean(i.id?.playlistId))
            .map((i) => ({
              id: i.id!.playlistId!,
              title: i.snippet?.title || 'YouTube Playlist',
              channelTitle: i.snippet?.channelTitle || '',
              description: i.snippet?.description || '',
              artwork: getThumbnailUrl(i.snippet?.thumbnails),
            }));

          const channels = items
            .filter((i) => Boolean(i.id?.channelId))
            .map((i) => ({
              id: i.id!.channelId!,
              name: (i.snippet?.title || 'Artist Channel').replace(
                /\s*-\s*Topic$/i,
                ''
              ),
              description: i.snippet?.description || '',
              artwork: getThumbnailUrl(i.snippet?.thumbnails),
            }));

          const result = {
            videos,
            playlists,
            channels,
            nextPageToken: data.nextPageToken || null,
          };

          if (
            videos.length === 0 &&
            playlists.length === 0 &&
            channels.length === 0
          ) {
            setCached(
              negKey,
              {
                videos: [],
                playlists: [],
                channels: [],
                nextPageToken: null,
                negativeCached: true,
              },
              10 * 60 * 1000
            );
          }

          return result;
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 3. Match a specific recording/track to a verified playable YouTube video
  // Checks persistent resolved-video cache + negative cache BEFORE calling YouTube Search!
  app.get('/api/youtube/match-track', async (req: Request, res: Response) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const album = String(req.query.album || '').trim();
    const featuredRaw = String(req.query.featured || '').trim();
    const excludeRaw = String(req.query.excludeIds || '').trim();
    const recordingIdRaw = String(req.query.recordingId || '').trim();
    const softMode = req.query.soft === '1' || req.query.soft === 'true';
    const targetDur = Number(req.query.duration || 0);

    if (!title || !artist) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Title and artist are required.',
      });
      return;
    }

    const mbUuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const recordingId = mbUuidRegex.test(recordingIdRaw) ? recordingIdRaw : '';

    const excludeIds = Array.from(
      new Set(
        excludeRaw
          .split(',')
          .map((id) => id.trim())
          .filter((id) => /^[A-Za-z0-9_-]{6,32}$/.test(id))
      )
    ).sort();
    const excludeSet = new Set(excludeIds);

    const parsedTrack = extractFeaturedArtists(title);
    const cleanTitle = parsedTrack.base || title;
    const parsedArtist = extractFeaturedArtists(artist);
    const primaryArtist =
      parsedArtist.base
        .split(/\s*(?:,|&|\s+and\s+|\s+[x×]\s+)\s*/i)[0]
        ?.trim() || artist;
    const featuredList = Array.from(
      new Set([
        ...featuredRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...parsedTrack.featured,
        ...parsedArtist.featured,
      ])
    );

    const externalSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${primaryArtist} ${cleanTitle}`
    )}`;

    const resolvedRecKey = recordingId ? `yt:resolved:rec:${recordingId}` : '';
    const resolvedTrackKey = `yt:resolved:track:${normalizeCompare(primaryArtist)}::${normalizeCompare(cleanTitle)}`;

    // Step 0: Check long-lived persistent resolved video mapping (0 quota cost if video metadata cached)
    const apiKey = getYouTubeKey();
    const candidateResolvedIds = [
      resolvedRecKey ? getCached<string>(resolvedRecKey) : null,
      getCached<string>(resolvedTrackKey),
    ].filter((vid): vid is string => Boolean(vid && !excludeSet.has(vid)));

    for (const resolvedVid of candidateResolvedIds) {
      const cachedVideo = getCached<ReturnType<typeof mapVideoItem>>(
        `yt:vid:${resolvedVid}`
      );
      if (cachedVideo && cachedVideo.embeddable) {
        ytDiagnostics.cacheHits += 1;
        res.json({ matched: true, track: cachedVideo, cached: true });
        return;
      }
      if (apiKey && !isYouTubeQuotaBlocked() && !isYouTubeRateLimitedCooldown()) {
        try {
          const hydrated = await hydrateVideosByIds([resolvedVid], apiKey);
          const item = hydrated.get(resolvedVid);
          if (item && item.embeddable) {
            res.json({ matched: true, track: item, cached: true });
            return;
          }
        } catch {
          // Fall through gracefully
        }
      }
    }

    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
        externalSearchUrl,
      });
      return;
    }

    const cacheKey = `yt:match:v3:${normalizeCompare(primaryArtist)}:${normalizeCompare(cleanTitle)}:${normalizeCompare(album)}:${excludeIds.join(',')}:${Math.round(targetDur)}`;
    const negKey = `yt:neg:match:${normalizeCompare(primaryArtist)}:${normalizeCompare(cleanTitle)}:${excludeIds.join(',')}`;

    const negHit = getCached<{ externalSearchUrl: string }>(negKey);
    if (negHit) {
      ytDiagnostics.negativeHits += 1;
      if (softMode) {
        res.json({
          matched: false,
          status: 'not_found',
          track: null,
          externalSearchUrl: negHit.externalSearchUrl || externalSearchUrl,
          message: `No embeddable YouTube recording found for "${title}" by ${artist}.`,
        });
      } else {
        res.status(404).json({
          error: 'MATCH_NOT_FOUND',
          message: `No embeddable YouTube recording found for "${title}" by ${artist}.`,
          externalSearchUrl: negHit.externalSearchUrl || externalSearchUrl,
        });
      }
      return;
    }

    try {
      const payload = await cachedFetch(
        cacheKey,
        6 * 60 * 60 * 1000,
        async () => {
          const queries: Array<{ q: string; category: string | null }> = [
            { q: `${primaryArtist} ${cleanTitle}`, category: '10' },
            { q: `${primaryArtist} ${cleanTitle} official audio`, category: '10' },
          ];

          if (featuredList.length > 0) {
            queries[0] = {
              q: `${primaryArtist} ${cleanTitle} ${featuredList[0]}`,
              category: '10',
            };
          }

          // Strict cap of at most 2 search queries per uncached track match
          const seenQueries = new Set<string>();
          const uniqueQueries = queries
            .filter((entry) => {
              const key = `${entry.category || 'any'}:${normalizeCompare(entry.q)}`;
              if (seenQueries.has(key)) return false;
              seenQueries.add(key);
              return true;
            })
            .slice(0, 2);

          const wantsRemix = /\bremix\b/i.test(title);
          const wantsLive = /\b(live|concert|unplugged|tiny\s*desk|colors)\b/i.test(
            title
          );
          const wantsCover =
            /\b(cover|karaoke|instrumental|slowed|reverb|nightcore|acoustic)\b/i.test(
              title
            );

          const candidatePool = new Map<string, ReturnType<typeof mapVideoItem>>();
          let bestTrack: ReturnType<typeof mapVideoItem> | null = null;
          let bestScore = 0;

          const scoreCandidate = (item: ReturnType<typeof mapVideoItem>): number => {
            if (!item.embeddable || excludeSet.has(item.youtubeVideoId)) {
              return -1;
            }
            if (item.duration > 0 && item.duration < 30) {
              return -1;
            }

            const rawCombined = `${item.originalTitle} ${item.originalChannel}`;
            const lower = rawCombined.toLowerCase();

            if (
              /\b(cover|karaoke|reaction|nightcore|slowed|reverb|8d\s*audio|1\s*hour|10\s*hours|tutorial|guitar\s*lesson|piano\s*lesson|drum\s*cover|type\s*beat|chipmunk|mashup|fancam|interview)\b/i.test(
                lower
              ) &&
              !wantsCover
            ) {
              return -1;
            }
            if (/\bremix\b/i.test(item.originalTitle) && !wantsRemix) {
              return -1;
            }

            const titleSim = Math.max(
              tokenSimilarity(title, item.title),
              tokenSimilarity(cleanTitle, item.title),
              tokenSimilarity(cleanTitle, item.originalTitle) * 0.9
            );

            const normPrimaryArtist = normalizeCompare(primaryArtist);
            const normFullArtist = normalizeCompare(artist);
            const normRawCombined = normalizeCompare(rawCombined);

            const artistSim = Math.max(
              tokenSimilarity(artist, item.artistName),
              tokenSimilarity(primaryArtist, item.artistName),
              tokenSimilarity(primaryArtist, cleanChannelAsArtist(item.originalChannel)),
              item.featuredArtists.some(
                (f) => tokenSimilarity(primaryArtist, f) >= 0.72
              )
                ? 0.86
                : 0,
              normPrimaryArtist && normRawCombined.includes(normPrimaryArtist)
                ? 0.85
                : 0,
              normFullArtist && normRawCombined.includes(normFullArtist) ? 0.9 : 0
            );

            if (titleSim < 0.5 || artistSim < 0.45) {
              return -1;
            }

            let score = titleSim * 0.48 + artistSim * 0.34;

            if (/-\s*Topic$/i.test(item.originalChannel) || /VEVO$/i.test(item.originalChannel)) {
              score += 0.14;
            } else if (
              item.isOfficialHint ||
              isTrustedMusicPublisherChannel(item.originalChannel)
            ) {
              score += 0.11;
            }

            if (
              /\bofficial\s*(audio|music\s*video|video|visualizer)\b/i.test(
                item.originalTitle
              )
            ) {
              score += 0.05;
            }

            if (
              !wantsLive &&
              /\b(live\s*(at|from|in|concert|performance|session)|concert)\b/i.test(
                item.originalTitle
              )
            ) {
              score -= 0.22;
            }

            if (targetDur > 0 && item.duration > 0) {
              const diff = Math.abs(item.duration - targetDur);
              if (diff <= 10) score += 0.1;
              else if (diff <= 25) score += 0.06;
              else if (diff > 180) score -= 0.28;
              else if (diff > 90) score -= 0.12;
            }

            return score;
          };

          for (const query of uniqueQueries) {
            const searchUrl = new URL(
              'https://www.googleapis.com/youtube/v3/search'
            );
            searchUrl.searchParams.set('part', 'snippet');
            searchUrl.searchParams.set('q', query.q);
            searchUrl.searchParams.set('type', 'video');
            if (query.category) {
              searchUrl.searchParams.set('videoCategoryId', query.category);
            }
            searchUrl.searchParams.set('videoEmbeddable', 'true');
            searchUrl.searchParams.set('maxResults', '8');
            searchUrl.searchParams.set('key', apiKey);

            let videoIds: string[] = [];
            try {
              const data = await fetchYouTubeJson<{
                items?: Array<{ id?: { videoId?: string } }>;
              }>(searchUrl, 'search');
              videoIds = (data.items || [])
                .map((i) => i.id?.videoId)
                .filter(
                  (id): id is string =>
                    typeof id === 'string' &&
                    id.length > 0 &&
                    !excludeSet.has(id) &&
                    !candidatePool.has(id)
                );
            } catch (err) {
              if (
                err instanceof HttpError &&
                (err.code === 'YOUTUBE_QUOTA_EXCEEDED' ||
                  err.code === 'YOUTUBE_AUTH_ERROR' ||
                  err.code === 'YOUTUBE_RATE_LIMITED')
              ) {
                throw err;
              }
              continue;
            }

            if (videoIds.length > 0) {
              const hydrated = await hydrateVideosByIds(videoIds, apiKey);
              for (const vid of videoIds) {
                const item = hydrated.get(vid);
                if (!item) continue;
                candidatePool.set(vid, item);
                const score = scoreCandidate(item);
                if (score > bestScore) {
                  bestScore = score;
                  bestTrack = item;
                }
              }
            }

            // Stop early on any confident embeddable match
            if (bestTrack && bestScore >= 0.65) {
              break;
            }
          }

          const matchedTrack = bestScore >= 0.56 ? bestTrack : null;
          if (matchedTrack) {
            const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
            if (resolvedRecKey) {
              setCached(resolvedRecKey, matchedTrack.youtubeVideoId, THIRTY_DAYS, true);
            }
            setCached(resolvedTrackKey, matchedTrack.youtubeVideoId, THIRTY_DAYS, true);
          }

          return {
            track: matchedTrack,
            externalSearchUrl,
          };
        },
        true
      );

      if (!payload.track) {
        setCached(negKey, { externalSearchUrl }, 12 * 60 * 1000);
        if (softMode) {
          res.json({
            matched: false,
            status: 'not_found',
            track: null,
            externalSearchUrl: payload.externalSearchUrl || externalSearchUrl,
            message: `No embeddable YouTube recording found for "${title}" by ${artist}.`,
          });
        } else {
          res.status(404).json({
            error: 'MATCH_NOT_FOUND',
            message: `No embeddable YouTube recording found for "${title}" by ${artist}.`,
            externalSearchUrl: payload.externalSearchUrl || externalSearchUrl,
          });
        }
        return;
      }

      res.json({ matched: true, track: payload.track });
    } catch (err) {
      if (softMode && err instanceof HttpError) {
        res.status(err.status).json({
          matched: false,
          status:
            err.code === 'YOUTUBE_QUOTA_EXCEEDED'
              ? 'quota_exhausted'
              : err.code === 'YOUTUBE_RATE_LIMITED'
                ? 'rate_limited'
                : 'error',
          error: err.code,
          message: err.message,
          retryable: err.retryable,
          track: null,
          externalSearchUrl,
        });
        return;
      }
      handleApiError(res, err);
    }
  });

  // 3b. Invalidate a broken/removed/unembeddable cached YouTube video ID
  app.post('/api/youtube/invalidate', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      videoId?: unknown;
      recordingId?: unknown;
      artist?: unknown;
      title?: unknown;
    };
    const videoId = typeof body.videoId === 'string' ? body.videoId.trim() : '';
    if (!/^[A-Za-z0-9_-]{6,32}$/.test(videoId)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Valid videoId is required.' });
      return;
    }

    deleteCachedByKey(`yt:vid:${videoId}`);

    for (const [k, entry] of staleApiCache.entries()) {
      if (k.startsWith('yt:resolved:') && entry.value === videoId) {
        deleteCachedByKey(k);
      } else if (k.startsWith('yt:match:')) {
        const val = entry.value as { track?: { youtubeVideoId?: string } | null } | null;
        if (val?.track?.youtubeVideoId === videoId) {
          deleteCachedByKey(k);
        }
      }
    }

    schedulePersistentSave(true);
    res.json({ ok: true, invalidatedVideoId: videoId });
  });

  // 4. YouTube Playlist Items
  app.get('/api/youtube/playlist', async (req: Request, res: Response) => {
    const apiKey = getYouTubeKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
      });
      return;
    }

    const id = String(req.query.id || '').trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) {
      res
        .status(400)
        .json({ error: 'INVALID_ID', message: 'Invalid playlist ID.' });
      return;
    }

    try {
      const payload = await cachedFetch(
        `yt:playlist:${id}`,
        30 * 60 * 1000,
        async () => {
          const metaUrl = new URL(
            'https://www.googleapis.com/youtube/v3/playlists'
          );
          metaUrl.searchParams.set('part', 'snippet');
          metaUrl.searchParams.set('id', id);
          metaUrl.searchParams.set('key', apiKey);

          const itemsUrl = new URL(
            'https://www.googleapis.com/youtube/v3/playlistItems'
          );
          itemsUrl.searchParams.set('part', 'snippet,contentDetails');
          itemsUrl.searchParams.set('playlistId', id);
          itemsUrl.searchParams.set('maxResults', '25');
          itemsUrl.searchParams.set('key', apiKey);

          const [metaData, itemsData] = await Promise.all([
            fetchYouTubeJson<{
              items?: Array<{
                snippet?: {
                  title?: string;
                  description?: string;
                  channelTitle?: string;
                  thumbnails?: Record<string, { url?: string }>;
                };
              }>;
            }>(metaUrl),
            fetchYouTubeJson<{
              items?: Array<{
                contentDetails?: { videoId?: string };
              }>;
            }>(itemsUrl),
          ]);

          const videoIds = (itemsData.items || [])
            .map((i) => i.contentDetails?.videoId)
            .filter((vid): vid is string => Boolean(vid));

          const hydrated = await hydrateVideosByIds(videoIds, apiKey);
          const tracks = videoIds
            .map((vid) => hydrated.get(vid))
            .filter((t): t is NonNullable<typeof t> => Boolean(t));

          const plSnippet = metaData.items?.[0]?.snippet;
          return {
            id,
            title: plSnippet?.title || 'YouTube Playlist',
            description: plSnippet?.description || '',
            channelTitle: plSnippet?.channelTitle || '',
            artwork:
              getThumbnailUrl(plSnippet?.thumbnails) ||
              tracks[0]?.artwork ||
              '',
            tracks,
          };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5. YouTube Channel / Artist Videos (2-unit channels + playlistItems uploads instead of 100-unit search!)
  app.get('/api/youtube/channel', async (req: Request, res: Response) => {
    const apiKey = getYouTubeKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
      });
      return;
    }

    const id = String(req.query.id || '').trim();
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      res
        .status(400)
        .json({ error: 'INVALID_ID', message: 'Invalid channel ID.' });
      return;
    }

    try {
      const payload = await cachedFetch(
        `yt:channel:${id}`,
        60 * 60 * 1000,
        async () => {
          const chUrl = new URL(
            'https://www.googleapis.com/youtube/v3/channels'
          );
          chUrl.searchParams.set('part', 'snippet,statistics,contentDetails');
          chUrl.searchParams.set('id', id);
          chUrl.searchParams.set('key', apiKey);

          const chData = await fetchYouTubeJson<{
            items?: Array<{
              snippet?: {
                title?: string;
                description?: string;
                country?: string;
                thumbnails?: Record<string, { url?: string }>;
              };
              statistics?: { subscriberCount?: string };
              contentDetails?: {
                relatedPlaylists?: { uploads?: string };
              };
            }>;
          }>(chUrl, 'channels');

          const ch = chData.items?.[0];
          const uploadsId = ch?.contentDetails?.relatedPlaylists?.uploads;
          let videoIds: string[] = [];

          if (uploadsId) {
            const plUrl = new URL(
              'https://www.googleapis.com/youtube/v3/playlistItems'
            );
            plUrl.searchParams.set('part', 'contentDetails');
            plUrl.searchParams.set('playlistId', uploadsId);
            plUrl.searchParams.set('maxResults', '15');
            plUrl.searchParams.set('key', apiKey);

            const plData = await fetchYouTubeJson<{
              items?: Array<{ contentDetails?: { videoId?: string } }>;
            }>(plUrl, 'playlistItems');
            videoIds = (plData.items || [])
              .map((v) => v.contentDetails?.videoId)
              .filter((vid): vid is string => Boolean(vid));
          }

          const hydrated = await hydrateVideosByIds(videoIds, apiKey);
          const tracks = videoIds
            .map((vid) => hydrated.get(vid))
            .filter((t): t is NonNullable<typeof t> => Boolean(t && t.embeddable))
            .sort((a, b) => (b.youtubeViewCount || 0) - (a.youtubeViewCount || 0));

          return {
            id,
            name: (ch?.snippet?.title || 'Artist Channel').replace(
              /\s*-\s*Topic$/i,
              ''
            ),
            description: ch?.snippet?.description || '',
            country: ch?.snippet?.country || '',
            subscriberCount: ch?.statistics?.subscriberCount || null,
            artwork:
              getThumbnailUrl(ch?.snippet?.thumbnails) ||
              tracks[0]?.artwork ||
              '',
            tracks,
          };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 6. MusicBrainz + Cover Art Archive Metadata Resolution
  app.get('/api/metadata/resolve', async (req: Request, res: Response) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const rawChannel = String(req.query.channel || '').trim();
    const duration = Number(req.query.duration || 0);

    if (!rawTitle || rawTitle.length > 220) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Title is required.',
      });
      return;
    }

    try {
      const resolved = await resolveMusicBrainzMetadata(
        rawTitle,
        rawArtist,
        rawChannel,
        duration
      );
      res.json(resolved);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 7. MusicBrainz Verified Artist Releases (Albums, EPs, Singles) + Cover Art
  app.get(
    '/api/musicbrainz/artist-releases',
    async (req: Request, res: Response) => {
      const rawArtistId = String(req.query.artistId || '').trim();
      const artistName = String(req.query.artistName || '').trim();

      if (!rawArtistId && !artistName) {
        res.status(400).json({
          error: 'INVALID_PARAMS',
          message: 'artistId or artistName is required.',
        });
        return;
      }

      const mbUuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validArtistId = mbUuidRegex.test(rawArtistId) ? rawArtistId : '';

      const cacheKey = `mb:artist-releases:${validArtistId || normalizeCompare(artistName)}`;

      try {
        const payload = await cachedFetch(
          cacheKey,
          60 * 60 * 1000,
          async () => {
            let mbArtistId = validArtistId;
            let resolvedArtistName = artistName;

            if (!mbArtistId && artistName) {
              const searchUrl = new URL(
                'https://musicbrainz.org/ws/2/artist'
              );
              searchUrl.searchParams.set(
                'query',
                `artist:"${escapeMbTerm(artistName)}"`
              );
              searchUrl.searchParams.set('limit', '5');
              searchUrl.searchParams.set('fmt', 'json');

              const aData = await mbFetchJson<{
                artists?: Array<{ id: string; name: string; score?: number }>;
              }>(searchUrl);

              const candidates = aData.artists || [];
              const best =
                candidates.find(
                  (a) => tokenSimilarity(artistName, a.name) >= 0.72
                ) || candidates[0];

              if (best && tokenSimilarity(artistName, best.name) >= 0.65) {
                mbArtistId = best.id;
                resolvedArtistName = best.name;
              }
            }

            if (!mbArtistId) {
              return {
                artistId: null,
                artistName: resolvedArtistName,
                releases: [],
              };
            }

            const rgUrl = new URL(
              'https://musicbrainz.org/ws/2/release-group'
            );
            rgUrl.searchParams.set('artist', mbArtistId);
            rgUrl.searchParams.set('type', 'album|ep|single');
            rgUrl.searchParams.set('limit', '35');
            rgUrl.searchParams.set('fmt', 'json');

            const rgData = await mbFetchJson<{
              'release-groups'?: Array<{
                id: string;
                title: string;
                'primary-type'?: string;
                'secondary-types'?: string[];
                'first-release-date'?: string;
              }>;
            }>(rgUrl);

            const seenTitles = new Set<string>();
            const filtered = (rgData['release-groups'] || [])
              .filter((rg) => {
                const sec = rg['secondary-types'] || [];
                // Prefer core official studio Albums, EPs & Singles over interviews/compilations
                if (
                  sec.includes('Interview') ||
                  sec.includes('Spokenword') ||
                  sec.includes('Audiobook') ||
                  sec.includes('Bootleg')
                ) {
                  return false;
                }
                const norm = normalizeCompare(rg.title);
                if (!norm || seenTitles.has(norm)) return false;
                seenTitles.add(norm);
                return true;
              })
              .sort((a, b) => {
                const rankType = (t?: string, sec?: string[]) => {
                  const cleanSec = (sec || []).filter(
                    (s) => s !== 'Mixtape/Street'
                  );
                  const hasSec = cleanSec.length > 0;
                  if (t === 'Album' && !hasSec) return 0;
                  if (t === 'EP' && !hasSec) return 1;
                  if (t === 'Single' && !hasSec) return 2;
                  return 3;
                };
                const rDiff =
                  rankType(a['primary-type'], a['secondary-types']) -
                  rankType(b['primary-type'], b['secondary-types']);
                if (rDiff !== 0) return rDiff;
                return (b['first-release-date'] || '').localeCompare(
                  a['first-release-date'] || ''
                );
              })
              .slice(0, 12);

            // Verify Cover Art Archive images concurrently (small cap of 12 fast HEAD checks)
            const withArtwork = await Promise.all(
              filtered.map(async (rg) => {
                const art = await resolveCoverArtForRelease(rg.id);
                return {
                  id: rg.id,
                  title: rg.title,
                  artistId: mbArtistId,
                  artistName: resolvedArtistName,
                  primaryType: rg['primary-type'] || 'Release',
                  releaseDate: rg['first-release-date'] || '',
                  artwork: art,
                };
              })
            );

            return {
              artistId: mbArtistId,
              artistName: resolvedArtistName,
              releases: withArtwork,
            };
          }
        );

        res.json(payload);
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // 8. MusicBrainz Release-Group Tracklist
  app.get(
    '/api/musicbrainz/release-tracks',
    async (req: Request, res: Response) => {
      const releaseGroupId = String(req.query.releaseGroupId || '').trim();
      const mbUuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      if (!mbUuidRegex.test(releaseGroupId)) {
        res.status(400).json({
          error: 'INVALID_ID',
          message: 'Valid MusicBrainz releaseGroupId is required.',
        });
        return;
      }

      const cacheKey = `mb:release-tracks:${releaseGroupId}`;

      try {
        const payload = await cachedFetch(
          cacheKey,
          60 * 60 * 1000,
          async () => {
            const listUrl = new URL('https://musicbrainz.org/ws/2/release');
            listUrl.searchParams.set('release-group', releaseGroupId);
            listUrl.searchParams.set(
              'inc',
              'recordings+artist-credits+release-groups'
            );
            listUrl.searchParams.set('limit', '10');
            listUrl.searchParams.set('fmt', 'json');

            interface MbDetailedRelease {
              id: string;
              title?: string;
              date?: string;
              status?: string;
              country?: string;
              'artist-credit'?: MbArtistCredit[];
              'release-group'?: {
                id?: string;
                title?: string;
                'primary-type'?: string;
                'first-release-date'?: string;
              };
              media?: Array<{
                position?: number;
                tracks?: Array<{
                  id: string;
                  number?: string;
                  position?: number;
                  title?: string;
                  length?: number;
                  recording?: {
                    id: string;
                    title?: string;
                    length?: number;
                    'artist-credit'?: MbArtistCredit[];
                  };
                }>;
              }>;
            }

            const data = await mbFetchJson<{ releases?: MbDetailedRelease[] }>(
              listUrl
            );
            const releases = data.releases || [];
            if (releases.length === 0) {
              return {
                releaseGroupId,
                title: '',
                artistName: '',
                primaryType: 'Release',
                releaseDate: '',
                artwork: null,
                tracks: [],
              };
            }

            // Pick best canonical official release with tracks
            const sorted = [...releases].sort((a, b) => {
              const score = (r: MbDetailedRelease) => {
                const trackCount = (r.media || []).reduce(
                  (acc, m) => acc + (m.tracks?.length || 0),
                  0
                );
                let s = trackCount > 0 ? 50 : 0;
                if (r.status === 'Official') s += 40;
                if (r.country === 'US' || r.country === 'XW') s += 12;
                s += Math.min(20, trackCount);
                return s;
              };
              return score(b) - score(a);
            });

            const chosen = sorted[0];
            const artwork = await resolveCoverArtForRelease(
              releaseGroupId,
              chosen.id
            );

            const releaseArtist =
              chosen['artist-credit']
                ?.map((c) => `${c.artist?.name || c.name || ''}${c.joinphrase || ''}`)
                .join('')
                .trim() || '';

            const tracks: Array<{
              id: string;
              recordingId: string;
              trackNumber: number;
              title: string;
              artistName: string;
              duration: number;
            }> = [];

            let runningNum = 1;
            for (const media of chosen.media || []) {
              for (const tr of media.tracks || []) {
                const rec = tr.recording;
                const credits = rec?.['artist-credit'] || chosen['artist-credit'];
                const trArtist =
                  credits
                    ?.map(
                      (c) =>
                        `${c.artist?.name || c.name || ''}${c.joinphrase || ''}`
                    )
                    .join('')
                    .trim() || releaseArtist;
                const ms = tr.length || rec?.length || 0;
                tracks.push({
                  id: tr.id || rec?.id || `mb-trk-${runningNum}`,
                  recordingId: rec?.id || tr.id,
                  trackNumber: tr.position || runningNum,
                  title: tr.title || rec?.title || `Track ${runningNum}`,
                  artistName: trArtist,
                  duration: ms > 0 ? Math.round(ms / 1000) : 0,
                });
                runningNum += 1;
              }
            }

            return {
              releaseGroupId,
              title:
                chosen['release-group']?.title || chosen.title || 'Release',
              artistName: releaseArtist,
              primaryType: chosen['release-group']?.['primary-type'] || 'Release',
              releaseDate:
                chosen['release-group']?.['first-release-date'] ||
                chosen.date ||
                '',
              artwork,
              tracks,
            };
          }
        );

        res.json(payload);
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // 8b. Verified Artist Profile (MusicBrainz + optional Wikipedia bio + Cover Art + YouTube Popular Tracks)
  app.get('/api/artist/profile', async (req: Request, res: Response) => {
    const rawArtistId = String(req.query.artistId || '').trim();
    const rawArtistName = String(req.query.artistName || '').trim();
    const mbUuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validMbId = mbUuidRegex.test(rawArtistId) ? rawArtistId : '';

    if (!validMbId && !rawArtistName) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'artistId or artistName is required.',
      });
      return;
    }

    const cacheKey = `artist:profile:v2:${validMbId || normalizeCompare(rawArtistName)}`;

    try {
      const payload = await cachedFetch(cacheKey, 60 * 60 * 1000, async () => {
        let mbArtistId = validMbId;
        let artistName = rawArtistName;

        if (!mbArtistId && artistName) {
          const searchUrl = new URL('https://musicbrainz.org/ws/2/artist');
          searchUrl.searchParams.set(
            'query',
            `artist:"${escapeMbTerm(artistName)}"`
          );
          searchUrl.searchParams.set('limit', '5');
          searchUrl.searchParams.set('fmt', 'json');

          try {
            const aData = await mbFetchJson<{
              artists?: Array<{ id: string; name: string }>;
            }>(searchUrl);
            const candidates = aData.artists || [];
            const best =
              candidates.find(
                (a) => tokenSimilarity(artistName, a.name) >= 0.72
              ) || candidates[0];
            if (best && tokenSimilarity(artistName, best.name) >= 0.62) {
              mbArtistId = best.id;
              artistName = best.name;
            }
          } catch {
            // Continue gracefully with YouTube-only discovery if MB lookup fails
          }
        }

        interface MbArtistDetails {
          id: string;
          name?: string;
          country?: string;
          disambiguation?: string;
          area?: { name?: string };
          'life-span'?: { begin?: string; end?: string; ended?: boolean };
          tags?: Array<{ name: string; count?: number }>;
          genres?: Array<{ name: string; count?: number }>;
          relations?: Array<{
            type?: string;
            url?: { resource?: string };
          }>;
        }

        let origin = '';
        let activeYears = '';
        let disambiguation = '';
        let genres: string[] = [];
        let bio: string | null = null;
        let bioSource: string | null = null;
        let artistImage: string | null = null;
        let imageSource: string | null = null;

        let albums: Array<{
          id: string;
          title: string;
          artistId: string;
          artistName: string;
          primaryType: string;
          releaseDate: string;
          artwork: string | null;
        }> = [];
        let eps: typeof albums = [];
        let singles: typeof albums = [];
        let singlesAndEps: typeof albums = [];
        let collaborations: Array<{
          id: string;
          recordingId: string;
          title: string;
          artistCredit: string;
          partnerArtists: string[];
          duration: number;
          releaseDate: string;
        }> = [];

        if (mbArtistId) {
          try {
            const detailUrl = new URL(
              `https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbArtistId)}`
            );
            detailUrl.searchParams.set('inc', 'url-rels+tags+genres');
            detailUrl.searchParams.set('fmt', 'json');

            const detail = await mbFetchJson<MbArtistDetails>(detailUrl);
            if (detail.name) artistName = detail.name;
            origin = detail.area?.name || detail.country || '';
            disambiguation = detail.disambiguation || '';

            const begin = detail['life-span']?.begin?.slice(0, 4) || '';
            const end = detail['life-span']?.end?.slice(0, 4) || '';
            if (begin) {
              activeYears = end
                ? `${begin}–${end}`
                : detail['life-span']?.ended
                  ? begin
                  : `${begin}–Present`;
            }

            const combinedTags = [
              ...(detail.genres || []),
              ...(detail.tags || []),
            ]
              .sort((a, b) => (b.count || 0) - (a.count || 0))
              .map((t) => t.name.trim())
              .filter(Boolean);
            genres = Array.from(new Set(combinedTags)).slice(0, 5);

            // Resolve verified English Wikipedia summary/portrait via direct MB relation or Wikidata sitelink
            let wikiTitleSlug: string | null = null;
            const wikiRel = (detail.relations || []).find(
              (r) =>
                r.url?.resource &&
                /en\.wikipedia\.org\/wiki\//i.test(r.url.resource)
            );
            if (wikiRel?.url?.resource) {
              wikiTitleSlug = wikiRel.url.resource.split('/wiki/')[1] || null;
            } else {
              const wikidataRel = (detail.relations || []).find(
                (r) =>
                  r.url?.resource &&
                  /wikidata\.org\/wiki\/(Q\d+)/i.test(r.url.resource)
              );
              const qMatch = wikidataRel?.url?.resource?.match(/(Q\d+)/i);
              if (qMatch?.[1]) {
                try {
                  const wdUrl = new URL('https://www.wikidata.org/w/api.php');
                  wdUrl.searchParams.set('action', 'wbgetentities');
                  wdUrl.searchParams.set('ids', qMatch[1]);
                  wdUrl.searchParams.set('props', 'sitelinks');
                  wdUrl.searchParams.set('sitefilter', 'enwiki');
                  wdUrl.searchParams.set('format', 'json');
                  const wdRes = await fetch(wdUrl.toString(), {
                    headers: {
                      'User-Agent': MB_USER_AGENT,
                      Accept: 'application/json',
                    },
                    signal: AbortSignal.timeout(4000),
                  });
                  if (wdRes.ok) {
                    const wdData = (await wdRes.json()) as {
                      entities?: Record<
                        string,
                        { sitelinks?: { enwiki?: { title?: string } } }
                      >;
                    };
                    const title =
                      wdData.entities?.[qMatch[1]]?.sitelinks?.enwiki?.title;
                    if (title) {
                      wikiTitleSlug = encodeURIComponent(
                        title.replace(/\s+/g, '_')
                      );
                    }
                  }
                } catch {
                  // Optional Wikidata lookup
                }
              }
            }

            if (wikiTitleSlug) {
              try {
                const wikiRes = await fetch(
                  `https://en.wikipedia.org/api/rest_v1/page/summary/${wikiTitleSlug}`,
                  {
                    headers: {
                      'User-Agent': MB_USER_AGENT,
                      Accept: 'application/json',
                    },
                    signal: AbortSignal.timeout(4000),
                  }
                );
                if (wikiRes.ok) {
                  const wiki = (await wikiRes.json()) as {
                    extract?: string;
                    thumbnail?: { source?: string };
                  };
                  if (wiki.extract && wiki.extract.trim().length > 20) {
                    const cleanExtract = wiki.extract.trim();
                    bio =
                      cleanExtract.length > 420
                        ? `${cleanExtract.slice(0, 417).trimEnd()}...`
                        : cleanExtract;
                    bioSource = 'Wikipedia';
                  }
                  if (
                    wiki.thumbnail?.source &&
                    wiki.thumbnail.source.startsWith('https://upload.wikimedia.org/')
                  ) {
                    artistImage = wiki.thumbnail.source;
                    imageSource = 'Wikimedia';
                  }
                }
              } catch {
                // Wikipedia summary optional; never invent biography
              }
            }
          } catch {
            // Continue gracefully
          }

          // Fetch MusicBrainz release groups separated into Albums, EPs, and Singles
          try {
            const rgUrl = new URL('https://musicbrainz.org/ws/2/release-group');
            rgUrl.searchParams.set('artist', mbArtistId);
            rgUrl.searchParams.set('type', 'album|ep|single');
            rgUrl.searchParams.set('limit', '60');
            rgUrl.searchParams.set('fmt', 'json');

            const rgData = await mbFetchJson<{
              'release-groups'?: Array<{
                id: string;
                title: string;
                'primary-type'?: string;
                'secondary-types'?: string[];
                'first-release-date'?: string;
              }>;
            }>(rgUrl);

            const seenTitles = new Set<string>();
            const cleanGroups = (rgData['release-groups'] || []).filter((rg) => {
              const sec = rg['secondary-types'] || [];
              if (
                sec.includes('Interview') ||
                sec.includes('Spokenword') ||
                sec.includes('Audiobook') ||
                sec.includes('Bootleg')
              ) {
                return false;
              }
              const norm = `${rg['primary-type'] || ''}:${normalizeCompare(rg.title)}`;
              if (!normalizeCompare(rg.title) || seenTitles.has(norm)) return false;
              seenTitles.add(norm);
              return true;
            });

            const sortNewest = (a: (typeof cleanGroups)[number], b: (typeof cleanGroups)[number]) =>
              (b['first-release-date'] || '').localeCompare(
                a['first-release-date'] || ''
              );

            const rawAlbums = cleanGroups
              .filter(
                (rg) =>
                  rg['primary-type'] === 'Album' &&
                  !(rg['secondary-types'] || []).includes('Compilation')
              )
              .sort(sortNewest)
              .slice(0, 10);

            const rawEps = cleanGroups
              .filter((rg) => rg['primary-type'] === 'EP')
              .sort(sortNewest)
              .slice(0, 10);

            const rawSingles = cleanGroups
              .filter((rg) => rg['primary-type'] === 'Single')
              .sort(sortNewest)
              .slice(0, 10);

            const verifyRgList = async (list: typeof rawAlbums) =>
              Promise.all(
                list.map(async (rg) => ({
                  id: rg.id,
                  title: rg.title,
                  artistId: mbArtistId,
                  artistName,
                  primaryType: rg['primary-type'] || 'Release',
                  releaseDate: rg['first-release-date'] || '',
                  artwork: await resolveCoverArtForRelease(rg.id),
                }))
              );

            [albums, eps, singles] = await Promise.all([
              verifyRgList(rawAlbums),
              verifyRgList(rawEps),
              verifyRgList(rawSingles),
            ]);
            singlesAndEps = [...eps, ...singles];
          } catch {
            albums = [];
            eps = [];
            singles = [];
            singlesAndEps = [];
          }

          // Fetch verified Collaborations (recordings with multiple credited artists)
          try {
            const recUrl = new URL('https://musicbrainz.org/ws/2/recording');
            recUrl.searchParams.set('query', `arid:${mbArtistId}`);
            recUrl.searchParams.set('limit', '50');
            recUrl.searchParams.set('fmt', 'json');
            const recData = await mbFetchJson<{ recordings?: MbRecordingItem[] }>(
              recUrl
            );
            const seenCollab = new Set<string>();
            for (const rec of recData.recordings || []) {
              const credits = rec['artist-credit'] || [];
              if (credits.length <= 1) continue;
              const recTitle = (rec.title || '').trim();
              const norm = normalizeCompare(recTitle);
              if (!norm || seenCollab.has(norm)) continue;
              seenCollab.add(norm);

              const partnerArtists = credits
                .map((c) => (c.artist?.name || c.name || '').trim())
                .filter(
                  (n) =>
                    n &&
                    normalizeCompare(n) !== normalizeCompare(artistName)
                );
              if (partnerArtists.length === 0) continue;

              const artistCredit = credits
                .map(
                  (c) =>
                    `${c.artist?.name || c.name || ''}${c.joinphrase || ''}`
                )
                .join('')
                .trim();

              collaborations.push({
                id: rec.id,
                recordingId: rec.id,
                title: recTitle,
                artistCredit,
                partnerArtists: Array.from(new Set(partnerArtists)),
                duration: rec.length ? Math.round(rec.length / 1000) : 0,
                releaseDate: rec.releases?.[0]?.date || '',
              });
              if (collaborations.length >= 10) break;
            }
          } catch {
            collaborations = [];
          }
        }

        // MusicBrainz-first Popular Tracks (ZERO automatic YouTube search quota spent!).
        // Attach cached YouTube video IDs if previously resolved; otherwise mark unresolved for lazy playback.
        const popularTracks: Array<Record<string, unknown>> = [];
        const musicVideos: Array<ReturnType<typeof mapVideoItem>> = [];
        let popularityBasis: 'youtube-views' | 'discovery-order' | 'musicbrainz-recordings' =
          'musicbrainz-recordings';

        const defaultArtistArtwork =
          artistImage ||
          albums.find((a) => a.artwork)?.artwork ||
          eps.find((e) => e.artwork)?.artwork ||
          singles.find((s) => s.artwork)?.artwork ||
          '';

        const seenPopTitles = new Set<string>();
        const releaseArtMap = new Map<string, string>();
        for (const rel of [...albums, ...eps, ...singles]) {
          if (rel.artwork) releaseArtMap.set(normalizeCompare(rel.title), rel.artwork);
        }

        if (mbArtistId) {
          try {
            const topRecUrl = new URL('https://musicbrainz.org/ws/2/recording');
            topRecUrl.searchParams.set('query', `arid:${mbArtistId}`);
            topRecUrl.searchParams.set('limit', '35');
            topRecUrl.searchParams.set('fmt', 'json');
            const topRecData = await mbFetchJson<{ recordings?: MbRecordingItem[] }>(
              topRecUrl
            );

            for (const rec of topRecData.recordings || []) {
              const recTitle = (rec.title || '').trim();
              const normTitle = normalizeCompare(recTitle);
              if (!normTitle || seenPopTitles.has(normTitle)) continue;
              if (/\b(instrumental|karaoke|interview|commentary|sped\s*up|slowed)\b/i.test(recTitle)) {
                continue;
              }
              seenPopTitles.add(normTitle);

              const credits = rec['artist-credit'] || [];
              const feat = credits
                .slice(1)
                .map((c) => (c.artist?.name || c.name || '').trim())
                .filter(
                  (n) => n && normalizeCompare(n) !== normalizeCompare(artistName)
                );

              const relTitle = rec.releases?.[0]?.title || '';
              const relArtwork =
                releaseArtMap.get(normalizeCompare(relTitle)) || defaultArtistArtwork;
              const durSec = rec.length ? Math.round(rec.length / 1000) : 0;

              // Check persistent resolved-video cache (0 quota cost)
              const resolvedVid =
                getCached<string>(`yt:resolved:rec:${rec.id}`) ||
                getCached<string>(
                  `yt:resolved:track:${normalizeCompare(artistName)}::${normTitle}`
                );
              const cachedVideo = resolvedVid
                ? getCached<ReturnType<typeof mapVideoItem>>(`yt:vid:${resolvedVid}`)
                : null;

              popularTracks.push({
                id: cachedVideo ? cachedVideo.id : `mb-rec-${rec.id}`,
                youtubeVideoId: cachedVideo?.youtubeVideoId || undefined,
                embeddable: cachedVideo ? cachedVideo.embeddable : true,
                isOfficialHint: cachedVideo ? cachedVideo.isOfficialHint : true,
                title: recTitle,
                originalTitle: cachedVideo?.originalTitle || recTitle,
                originalChannel: cachedVideo?.originalChannel || artistName,
                featuredArtists: feat,
                artistId: mbArtistId,
                artistName,
                channelTitle: artistName,
                albumTitle: relTitle || 'Recording',
                duration: cachedVideo?.duration || durSec || 180,
                artwork: relArtwork || cachedVideo?.artwork || '',
                youtubeArtwork: cachedVideo?.youtubeArtwork || '',
                publishedAt: rec.releases?.[0]?.date || '',
                youtubeViewCount: cachedVideo?.youtubeViewCount ?? null,
                recordingId: rec.id,
                resolutionStatus: cachedVideo ? 'resolved' : 'unresolved',
              });

              if (popularTracks.length >= 10) break;
            }
          } catch {
            // Non-fatal: discography & bio still render
          }
        }

        // Include any already-cached YouTube music videos for this artist (0 quota cost)
        const normArtistName = normalizeCompare(artistName);
        if (normArtistName) {
          for (const [k, entry] of staleApiCache.entries()) {
            if (!k.startsWith('yt:vid:')) continue;
            const v = entry.value as ReturnType<typeof mapVideoItem> | undefined;
            if (!v || !v.embeddable || v.duration <= 35) continue;
            if (/-\s*Topic$/i.test(v.originalChannel)) continue;
            const matches =
              tokenSimilarity(v.artistName, artistName) >= 0.72 ||
              tokenSimilarity(cleanChannelAsArtist(v.originalChannel), artistName) >=
                0.72;
            const looksMv = /\b(official\s*(music\s*)?video|visualizer|mv)\b/i.test(
              v.originalTitle
            );
            if (matches && looksMv) {
              musicVideos.push(v);
              if (musicVideos.length >= 6) break;
            }
          }
          if (popularTracks.some((t) => typeof t.youtubeViewCount === 'number')) {
            popularityBasis = 'youtube-views';
          }
        }

        if (!artistImage) {
          const fallbackArt =
            albums.find((a) => a.artwork)?.artwork ||
            eps.find((e) => e.artwork)?.artwork ||
            singles.find((s) => s.artwork)?.artwork ||
            (typeof popularTracks[0]?.artwork === 'string'
              ? popularTracks[0].artwork
              : null) ||
            musicVideos[0]?.artwork ||
            null;
          if (fallbackArt) {
            artistImage = fallbackArt;
            imageSource = fallbackArt.includes('coverartarchive.org')
              ? 'Cover Art Archive'
              : 'YouTube';
          }
        }

        return {
          artistId: mbArtistId || null,
          name: artistName,
          origin,
          activeYears,
          disambiguation,
          genres,
          bio,
          bioSource,
          image: artistImage,
          imageSource,
          popularityBasis,
          popularTracks,
          musicVideos,
          albums,
          eps,
          singles,
          singlesAndEps,
          collaborations,
        };
      }, true);

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 8c. Explicit User-Triggered Artist Music Videos Lookup (never runs automatically)
  app.get('/api/artist/music-videos', async (req: Request, res: Response) => {
    const artistName = String(req.query.artistName || '').trim();
    if (!artistName || artistName.length > 120) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'artistName is required.',
      });
      return;
    }

    const apiKey = getYouTubeKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: 'Server YOUTUBE_API_KEY secret is not configured.',
      });
      return;
    }

    const cacheKey = `yt:artist-mvs:${normalizeCompare(artistName)}`;
    try {
      const payload = await cachedFetch(
        cacheKey,
        6 * 60 * 60 * 1000,
        async () => {
          const mvUrl = new URL('https://www.googleapis.com/youtube/v3/search');
          mvUrl.searchParams.set('part', 'snippet');
          mvUrl.searchParams.set('q', `${artistName} official music video`);
          mvUrl.searchParams.set('type', 'video');
          mvUrl.searchParams.set('videoCategoryId', '10');
          mvUrl.searchParams.set('videoEmbeddable', 'true');
          mvUrl.searchParams.set('maxResults', '12');
          mvUrl.searchParams.set('key', apiKey);

          const mvData = await fetchYouTubeJson<{
            items?: Array<{ id?: { videoId?: string } }>;
          }>(mvUrl, 'search');

          const ids = (mvData.items || [])
            .map((i) => i.id?.videoId)
            .filter((id): id is string => Boolean(id));
          const hydrated = await hydrateVideosByIds(ids, apiKey);

          const musicVideos = ids
            .map((id) => hydrated.get(id))
            .filter((v): v is NonNullable<typeof v> => {
              if (!v || !v.embeddable || v.duration <= 35) return false;
              if (/-\s*Topic$/i.test(v.originalChannel)) return false;
              return (
                tokenSimilarity(v.artistName, artistName) >= 0.6 ||
                tokenSimilarity(
                  cleanChannelAsArtist(v.originalChannel),
                  artistName
                ) >= 0.6
              );
            })
            .slice(0, 9);

          return { musicVideos };
        },
        true
      );
      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 9. Multi-Stage LRCLIB Synchronized Lyrics Lookup & Ranking
  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const rawChannel = String(req.query.channel || '').trim();
    const rawAlbum = String(req.query.album || '').trim();
    const durationNum = Number(req.query.duration || 0);

    if (!rawTitle || rawTitle.length > 220) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Track title is required.',
      });
      return;
    }

    const parsed = parseYouTubeMusicTitle(rawTitle, rawChannel || rawArtist);
    const cleanTitle = parsed.title;
    const cleanArtist =
      rawArtist &&
      normalizeCompare(rawArtist) !== normalizeCompare(rawChannel) &&
      !rawArtist.toLowerCase().includes('topic')
        ? rawArtist
        : parsed.artist;

    const cacheKey = `lrclib:v2:${normalizeCompare(cleanArtist)}:${normalizeCompare(cleanTitle)}:${normalizeCompare(rawAlbum)}:${Math.round(durationNum)}`;

    try {
      const payload = await cachedFetch(cacheKey, 20 * 60 * 1000, async () => {
        const headers = { 'User-Agent': LRCLIB_USER_AGENT };
        const candidateMap = new Map<number, RankedLyricsCandidate>();

        const addCandidates = (items: LrcLibRecord[]) => {
          for (const rec of items) {
            const score = scoreLrcCandidate(
              rec,
              cleanTitle,
              cleanArtist,
              parsed.featuredArtists,
              rawAlbum,
              durationNum
            );
            if (score > 0.42) {
              const existing = candidateMap.get(rec.id);
              if (!existing || score > existing.score) {
                candidateMap.set(rec.id, formatCandidate(rec, score));
              }
            }
          }
        };

        // STEP 3: Exact /api/get first (preserves existing working exact songs!)
        if (cleanArtist) {
          try {
            const getUrl = new URL('https://lrclib.net/api/get');
            getUrl.searchParams.set('track_name', cleanTitle);
            getUrl.searchParams.set('artist_name', cleanArtist);
            if (rawAlbum) getUrl.searchParams.set('album_name', rawAlbum);
            if (durationNum > 0) {
              getUrl.searchParams.set(
                'duration',
                String(Math.round(durationNum))
              );
            }

            const exactRes = await fetch(getUrl.toString(), {
              headers,
              signal: AbortSignal.timeout(6000),
            });
            if (exactRes.ok) {
              const rec = (await exactRes.json()) as LrcLibRecord;
              addCandidates([rec]);
            }
          } catch {
            // Continue gracefully to relaxed search
          }
        }

        const hasSyncedHit = () =>
          Array.from(candidateMap.values()).some(
            (c) => c.synced && c.score >= 0.72
          );

        // STEP 4: Relaxed LRCLIB search (structured track_name + artist_name, no duration gate)
        if (!hasSyncedHit() && cleanArtist) {
          try {
            const relUrl = new URL('https://lrclib.net/api/search');
            relUrl.searchParams.set('track_name', cleanTitle);
            relUrl.searchParams.set('artist_name', cleanArtist);

            const relRes = await fetch(relUrl.toString(), {
              headers,
              signal: AbortSignal.timeout(6000),
            });
            if (relRes.ok) {
              addCandidates((await relRes.json()) as LrcLibRecord[]);
            }
          } catch {
            // Continue to broader search
          }
        }

        // STEP 5: Broader search (q = artist + simplified title, or title + featured artist)
        if (!hasSyncedHit()) {
          const simplifiedTitle = cleanTitle
            .replace(/\([^\)]*\)|\[[^\]]*\]/g, '')
            .replace(/[^\w\s']/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

          const queries: string[] = [];
          queries.push(
            cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle
          );
          if (simplifiedTitle && simplifiedTitle !== cleanTitle) {
            queries.push(
              cleanArtist
                ? `${cleanArtist} ${simplifiedTitle}`
                : simplifiedTitle
            );
          }

          for (const qStr of queries.slice(0, 2)) {
            try {
              const sUrl = new URL('https://lrclib.net/api/search');
              sUrl.searchParams.set('q', qStr);
              const sRes = await fetch(sUrl.toString(), {
                headers,
                signal: AbortSignal.timeout(6000),
              });
              if (sRes.ok) {
                addCandidates((await sRes.json()) as LrcLibRecord[]);
              }
            } catch {
              // Ignore individual query timeouts
            }
            if (hasSyncedHit()) break;
          }
        }

        // STEP 6: Rank candidates (prioritize high confidence + synced)
        const ranked = Array.from(candidateMap.values()).sort(
          (a, b) => b.score - a.score
        );

        const best = ranked[0];
        if (!best || best.score < 0.56) {
          return {
            found: false,
            synced: false,
            instrumental: false,
            lines: null,
            plainLyrics: null,
            source: 'LRCLIB',
            candidates: ranked.slice(0, 6),
          };
        }

        return {
          found: true,
          synced: best.synced,
          instrumental: best.instrumental,
          lines: best.lines,
          plainLyrics: best.plainLyrics,
          matchedTrack: best.trackName,
          matchedArtist: best.artistName,
          matchedAlbum: best.albumName,
          duration: best.duration,
          source: 'LRCLIB',
          candidates: ranked.slice(0, 6),
        };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 10. Manual LRCLIB Search (powers "Find different lyrics")
  app.get('/api/lyrics/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const trackName = String(req.query.trackName || '').trim();
    const artistName = String(req.query.artistName || '').trim();

    if (!q && !trackName) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Search query or trackName is required.',
      });
      return;
    }

    const cacheKey = `lrclib:manual:${normalizeCompare(q)}:${normalizeCompare(trackName)}:${normalizeCompare(artistName)}`;

    try {
      const payload = await cachedFetch(cacheKey, 10 * 60 * 1000, async () => {
        const searchUrl = new URL('https://lrclib.net/api/search');
        if (trackName && artistName) {
          searchUrl.searchParams.set('track_name', trackName);
          searchUrl.searchParams.set('artist_name', artistName);
        } else {
          searchUrl.searchParams.set(
            'q',
            q || `${artistName} ${trackName}`.trim()
          );
        }

        const r = await fetch(searchUrl.toString(), {
          headers: { 'User-Agent': LRCLIB_USER_AGENT },
          signal: AbortSignal.timeout(7000),
        });

        if (!r.ok) {
          return { candidates: [] };
        }

        const list = (await r.json()) as LrcLibRecord[];
        const candidates = list
          .filter((item) => item.syncedLyrics || item.plainLyrics || item.instrumental)
          .slice(0, 14)
          .map((item) => formatCandidate(item, item.syncedLyrics ? 1 : 0.7));

        return { candidates };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 10b. MusicBrainz Music-First Entity Discovery (Artists & Albums/EPs/Singles)
  app.get('/api/music/entities', async (req: Request, res: Response) => {
    const rawQ = String(req.query.q || '').trim();
    if (!rawQ || rawQ.length > 120) {
      res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Query must be between 1 and 120 characters.',
      });
      return;
    }

    const escaped = escapeMbTerm(rawQ);
    if (!escaped) {
      res.json({ artists: [], releases: [] });
      return;
    }

    const cacheKey = `mb:entities:${normalizeCompare(escaped)}`;
    try {
      const payload = await cachedFetch(cacheKey, 20 * 60 * 1000, async () => {
        const artistUrl = new URL('https://musicbrainz.org/ws/2/artist');
        artistUrl.searchParams.set('query', escaped);
        artistUrl.searchParams.set('limit', '4');
        artistUrl.searchParams.set('fmt', 'json');

        const rgUrl = new URL('https://musicbrainz.org/ws/2/release-group');
        rgUrl.searchParams.set('query', `${escaped} AND (primarytype:album OR primarytype:ep OR primarytype:single)`);
        rgUrl.searchParams.set('limit', '6');
        rgUrl.searchParams.set('fmt', 'json');

        const [artistData, rgData] = await Promise.all([
          mbFetchJson<{
            artists?: Array<{
              id: string;
              name: string;
              disambiguation?: string;
              country?: string;
              tags?: Array<{ name: string }>;
            }>;
          }>(artistUrl).catch(() => ({ artists: [] })),
          mbFetchJson<{
            'release-groups'?: Array<{
              id: string;
              title: string;
              'primary-type'?: string;
              'first-release-date'?: string;
              'artist-credit'?: MbArtistCredit[];
            }>;
          }>(rgUrl).catch(() => ({ 'release-groups': [] })),
        ]);

        const artists = (artistData.artists || []).slice(0, 4).map((a) => ({
          id: a.id,
          name: a.name,
          disambiguation: a.disambiguation || a.country || '',
          genres: (a.tags || []).slice(0, 3).map((t) => t.name),
        }));

        const releases = await Promise.all(
          (rgData['release-groups'] || []).slice(0, 5).map(async (rg) => {
            const ac = rg['artist-credit']?.[0];
            const art = await resolveCoverArtForRelease(rg.id);
            return {
              id: rg.id,
              title: rg.title,
              artistId: ac?.artist?.id || '',
              artistName: ac?.artist?.name || ac?.name || 'Artist',
              primaryType: rg['primary-type'] || 'Album',
              releaseDate: rg['first-release-date'] || '',
              artwork: art,
            };
          })
        );

        return { artists, releases };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 11. Strict Allowlisted Image Proxy (SSRF-safe manual redirect verification for YouTube & Cover Art Archive)
  app.get('/api/thumbnail', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }

    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      res.status(400).send('Invalid url');
      return;
    }

    if (
      currentUrl.protocol !== 'https:' ||
      !isAllowedImageHost(currentUrl.hostname)
    ) {
      res.status(403).send('Host not allowed');
      return;
    }

    try {
      let upstream: globalThis.Response | null = null;
      let target = currentUrl;

      for (let hop = 0; hop < 4; hop++) {
        if (
          target.protocol !== 'https:' ||
          !isAllowedImageHost(target.hostname)
        ) {
          res.status(403).send('Redirect host not allowed');
          return;
        }

        const attempt = await fetch(target.toString(), {
          redirect: 'manual',
          signal: AbortSignal.timeout(6000),
        });

        if (
          attempt.status >= 300 &&
          attempt.status < 400 &&
          attempt.headers.get('location')
        ) {
          const next = new URL(attempt.headers.get('location')!, target);
          target = next;
          continue;
        }

        upstream = attempt;
        break;
      }

      if (!upstream || !upstream.ok) {
        res.status(upstream?.status || 502).send('Upstream error');
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Unsupported media type');
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 3 * 1024 * 1024) {
        res.status(413).send('Image too large');
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).send('Thumbnail fetch failed');
    }
  });

  // 12. Modular Spotify OAuth 2.0 PKCE + Web API Proxy Routes
  // Strictly disabled until SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI are explicitly configured.
  async function refreshSpotifySessionBySid(
    sid: string,
    session: SpotifySession
  ): Promise<string | null> {
    if (!session.refreshToken) {
      spotifySessions.delete(sid);
      saveSpotifySessionStore();
      return null;
    }
    const cfg = getSpotifyConfig();
    if (!cfg.clientId) return null;

    try {
      // Pure PKCE refresh request (client_id + refresh_token, no client_secret required)
      const params = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        client_id: cfg.clientId,
      });
      const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        spotifySessions.delete(sid);
        saveSpotifySessionStore();
        return null;
      }
      const data = (await r.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
      };
      session.accessToken = data.access_token;
      if (data.refresh_token) session.refreshToken = data.refresh_token;
      if (data.scope) session.scope = data.scope;
      session.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
      saveSpotifySessionStore();
      return session.accessToken;
    } catch {
      return null;
    }
  }

  async function ensureFreshSpotifyToken(req: Request): Promise<string | null> {
    const { sid, session } = getSpotifySessionFromReq(req);
    if (!sid || !session) return null;
    if (Date.now() < session.expiresAt - 60_000) {
      return session.accessToken;
    }
    return refreshSpotifySessionBySid(sid, session);
  }

  app.get('/api/spotify/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = getSpotifySessionFromReq(req);
    if (sid && session && Date.now() >= session.expiresAt - 60_000) {
      await refreshSpotifySessionBySid(sid, session);
    }
    res.json(getSpotifyPublicStatus(req));
  });

  app.get('/api/spotify/auth/url', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error: 'SPOTIFY_NOT_CONFIGURED',
        missingEnvVars: cfg.missingEnvVars,
        message:
          cfg.reason ||
          'Spotify OAuth requires SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI.',
      });
      return;
    }

    // Prune expired pending auth states
    const now = Date.now();
    for (const [k, v] of spotifyPendingAuth.entries()) {
      if (now - v.createdAt > 10 * 60 * 1000) spotifyPendingAuth.delete(k);
    }

    const requestedOpenerOrigin = String(
      req.query.openerOrigin || req.get('origin') || ''
    ).trim();
    const fallbackOrigin =
      cfg.redirectOrigin || getRequestOrigin(req) || 'https://vybe-music-player.ai.studio';
    const openerOrigin = isAllowedAppOrigin(
      requestedOpenerOrigin,
      cfg.redirectOrigin,
      req
    )
      ? requestedOpenerOrigin
      : fallbackOrigin;

    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(48).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    spotifyPendingAuth.set(state, {
      codeVerifier,
      redirectUri: cfg.redirectUri,
      openerOrigin,
      createdAt: now,
    });
    saveSpotifySessionStore();

    const scopes = [
      'streaming',
      'user-read-email',
      'user-read-private',
      'user-read-playback-state',
      'user-modify-playback-state',
    ].join(' ');

    const authUrl = new URL('https://accounts.spotify.com/authorize');
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', cfg.clientId);
    authUrl.searchParams.set('redirect_uri', cfg.redirectUri);
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('code_challenge', codeChallenge);

    res.json({
      url: authUrl.toString(),
      state,
      callbackOrigin: cfg.redirectOrigin,
      openerOrigin,
    });
  });

  const handleSpotifyCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    const cfg = getSpotifyConfig();
    const fallbackTargetOrigin =
      cfg.redirectOrigin || getRequestOrigin(req) || '';

    const errParam = String(req.query.error || '').trim();
    const code = String(req.query.code || '').trim();
    const state = String(req.query.state || '').trim();

    const pending = state ? spotifyPendingAuth.get(state) : undefined;
    if (state && pending) {
      spotifyPendingAuth.delete(state);
      saveSpotifySessionStore();
    }

    const targetOrigin =
      pending?.openerOrigin &&
      isAllowedAppOrigin(pending.openerOrigin, cfg.redirectOrigin, req)
        ? pending.openerOrigin
        : fallbackTargetOrigin;

    if (errParam) {
      res.status(400).send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_ERROR',
          message: `Spotify authorization denied: ${errParam}`,
          targetOrigin,
        })
      );
      return;
    }

    if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1000) {
      res.status(400).send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_ERROR',
          message: 'Spotify authorization state expired or invalid. Please retry.',
          targetOrigin,
        })
      );
      return;
    }

    if (!cfg.configured || !code) {
      res.status(400).send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_ERROR',
          message:
            cfg.reason ||
            'Spotify OAuth configuration or authorization code missing.',
          targetOrigin,
        })
      );
      return;
    }

    try {
      // Standard Spotify OAuth 2.0 PKCE token exchange (client_id + code_verifier, no client_secret needed)
      const params = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: pending.redirectUri,
        client_id: cfg.clientId,
        code_verifier: pending.codeVerifier,
      });

      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(8000),
      });

      if (!tokenRes.ok) {
        const errBody = (await tokenRes.json().catch(() => null)) as {
          error?: string;
          error_description?: string;
        } | null;
        const safeErrDesc =
          errBody?.error_description ||
          errBody?.error ||
          'Verify redirect URI & Client ID match Spotify Developer Dashboard.';
        res.status(400).send(
          renderOAuthPopupHtml({
            type: 'SPOTIFY_AUTH_ERROR',
            message: `Spotify token exchange failed: ${safeErrDesc}`,
            targetOrigin,
          })
        );
        return;
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
      };

      let displayName: string | undefined;
      let product: string | undefined;
      let country: string | undefined;
      try {
        const meRes = await fetch('https://api.spotify.com/v1/me', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
          signal: AbortSignal.timeout(5000),
        });
        if (meRes.ok) {
          const me = (await meRes.json()) as {
            display_name?: string;
            product?: string;
            country?: string;
          };
          displayName = me.display_name;
          product = me.product;
          country = me.country;
        }
      } catch {
        // Optional profile hydration
      }

      const sid = crypto.randomBytes(24).toString('base64url');
      spotifySessions.set(sid, {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
        scope: tokenJson.scope || '',
        displayName,
        product,
        country,
      });
      saveSpotifySessionStore();

      // Prune stale claim codes and create one-time handoff code (60s TTL) for iframe/cross-partition cookie sync
      const now = Date.now();
      for (const [ck, cv] of spotifyClaimCodes.entries()) {
        if (now - cv.createdAt > 60_000) spotifyClaimCodes.delete(ck);
      }
      const claimCode = crypto.randomBytes(24).toString('base64url');
      spotifyClaimCodes.set(claimCode, {
        sid,
        openerOrigin: targetOrigin,
        createdAt: now,
      });

      res.setHeader(
        'Set-Cookie',
        buildSpotifySessionCookie(sid, req, { maxAge: 2592000, partitioned: false })
      );
      res.send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_SUCCESS',
          message: displayName
            ? `Connected to Spotify as ${displayName}. Returning to VYBE...`
            : 'Spotify connected cleanly. Returning to VYBE...',
          targetOrigin,
          claimCode,
        })
      );
    } catch {
      res.status(502).send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_ERROR',
          message: 'Network error completing Spotify authorization.',
          targetOrigin,
        })
      );
    }
  };

  app.get(
    [
      '/auth/spotify/callback',
      '/auth/spotify/callback/',
      '/api/spotify/callback',
      '/api/spotify/callback/',
    ],
    handleSpotifyCallback
  );

  // One-time claim endpoint so both top-level and cross-site iframe contexts receive the HttpOnly cookie
  app.post('/api/spotify/claim', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const body = (req.body || {}) as { claimCode?: unknown };
    const claimCode = typeof body.claimCode === 'string' ? body.claimCode.trim() : '';
    const entry = claimCode ? spotifyClaimCodes.get(claimCode) : undefined;
    if (claimCode) spotifyClaimCodes.delete(claimCode);

    if (!entry || Date.now() - entry.createdAt > 60_000) {
      // Fallback: if caller already holds a valid HttpOnly cookie from same-origin popup, return success
      const existing = getSpotifySessionFromReq(req);
      if (existing.session) {
        res.json({ ok: true, status: getSpotifyPublicStatus(req) });
        return;
      }
      res.status(400).json({
        error: 'INVALID_CLAIM_CODE',
        message: 'Spotify session claim code expired or invalid.',
      });
      return;
    }

    const session = spotifySessions.get(entry.sid);
    if (!session) {
      res.status(404).json({
        error: 'SESSION_NOT_FOUND',
        message: 'Spotify session no longer active.',
      });
      return;
    }

    const isCrossSiteIframe =
      String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site';
    res.setHeader(
      'Set-Cookie',
      buildSpotifySessionCookie(entry.sid, req, {
        maxAge: 2592000,
        partitioned: isCrossSiteIframe,
      })
    );
    const status = {
      ...getSpotifyPublicStatus(req),
      authenticated: true,
      displayName: session.displayName || null,
      product: session.product || null,
      expiresAt: session.expiresAt,
    };
    res.json({ ok: true, status });
  });

  app.post('/api/spotify/refresh', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = getSpotifySessionFromReq(req);
    if (!sid || !session) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'No active Spotify session to refresh.',
      });
      return;
    }
    const token = await refreshSpotifySessionBySid(sid, session);
    if (!token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Spotify session expired or revoked. Please reconnect.',
      });
      return;
    }
    res.json({ ok: true, status: getSpotifyPublicStatus(req) });
  });

  app.post('/api/spotify/disconnect', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid } = getSpotifySessionFromReq(req);
    if (sid) {
      spotifySessions.delete(sid);
      saveSpotifySessionStore();
    }
    const isCrossSiteIframe =
      String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site';
    res.setHeader(
      'Set-Cookie',
      buildSpotifySessionCookie('', req, {
        maxAge: 0,
        partitioned: isCrossSiteIframe,
      })
    );
    res.json({ ok: true });
  });

  app.get('/api/spotify/token', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = await ensureFreshSpotifyToken(req);
    if (!token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Spotify session is not connected.',
      });
      return;
    }
    const { session } = getSpotifySessionFromReq(req);
    res.json({
      accessToken: token,
      expiresAt: session?.expiresAt || Date.now() + 3600_000,
    });
  });

  async function fetchSpotifyWithAuth<T>(
    req: Request,
    url: string,
    timeoutMs = 7000
  ): Promise<T> {
    const { sid, session } = getSpotifySessionFromReq(req);
    let token = await ensureFreshSpotifyToken(req);
    if (!sid || !session || !token) {
      throw new HttpError(
        401,
        'SPOTIFY_UNAUTHENTICATED',
        'Connect a Spotify account to access Spotify catalog.'
      );
    }

    let r = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (r.status === 401 && session.refreshToken) {
      token = await refreshSpotifySessionBySid(sid, session);
      if (token) {
        r = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(timeoutMs),
        });
      }
    }

    if (r.status === 401) {
      spotifySessions.delete(sid);
      saveSpotifySessionStore();
      throw new HttpError(
        401,
        'SPOTIFY_UNAUTHENTICATED',
        'Spotify session expired. Please reconnect your Spotify account.'
      );
    }

    if (!r.ok) {
      throw new HttpError(
        r.status,
        r.status === 429 ? 'SPOTIFY_RATE_LIMITED' : 'SPOTIFY_API_ERROR',
        r.status === 429
          ? 'Spotify API rate limit reached. Try again shortly.'
          : 'Spotify catalog request failed.',
        r.status === 429
      );
    }

    return (await r.json()) as T;
  }

  interface SpotifyApiImage {
    url?: string;
    width?: number;
  }
  interface SpotifyApiArtist {
    id?: string;
    name?: string;
    genres?: string[];
    followers?: { total?: number };
    images?: SpotifyApiImage[];
    external_urls?: { spotify?: string };
  }
  interface SpotifyApiAlbum {
    id?: string;
    name?: string;
    album_type?: string;
    release_date?: string;
    total_tracks?: number;
    images?: SpotifyApiImage[];
    artists?: SpotifyApiArtist[];
    external_urls?: { spotify?: string };
  }
  interface SpotifyApiTrack {
    id?: string;
    name?: string;
    uri?: string;
    duration_ms?: number;
    track_number?: number;
    preview_url?: string | null;
    is_playable?: boolean;
    external_urls?: { spotify?: string };
    artists?: SpotifyApiArtist[];
    album?: SpotifyApiAlbum;
  }
  interface SpotifyApiPlaylist {
    id?: string;
    name?: string;
    description?: string;
    images?: SpotifyApiImage[];
    owner?: { display_name?: string };
    tracks?: { total?: number };
    external_urls?: { spotify?: string };
  }

  function mapSpotifyTrack(
    t: SpotifyApiTrack,
    albumFallback?: SpotifyApiAlbum
  ) {
    const artists = t.artists || [];
    const primaryArtist = artists[0]?.name || 'Unknown Artist';
    const featuredArtists = artists
      .slice(1)
      .map((a) => a.name || '')
      .filter(Boolean);
    const albumObj = t.album || albumFallback;
    const artwork =
      albumObj?.images?.[0]?.url || albumObj?.images?.[1]?.url || '';
    return {
      id: `sp-trk-${t.id}`,
      sourceType: 'spotify' as const,
      spotifyId: t.id || '',
      spotifyUri: t.uri || (t.id ? `spotify:track:${t.id}` : ''),
      previewUrl: t.preview_url || null,
      externalUrl: t.external_urls?.spotify || null,
      title: t.name || 'Untitled Track',
      artistId: artists[0]?.id ? `sp-art-${artists[0].id}` : 'sp-art',
      artistName: primaryArtist,
      featuredArtists,
      albumId: albumObj?.id ? `sp-alb-${albumObj.id}` : 'sp-alb',
      albumTitle: albumObj?.name || 'Spotify Release',
      releaseType: albumObj?.album_type || undefined,
      releaseDate: albumObj?.release_date || undefined,
      trackNumber: t.track_number || 1,
      duration: t.duration_ms ? Math.round(t.duration_ms / 1000) : 180,
      artwork,
      officialArtwork: artwork || null,
      genre: 'Spotify',
      sourceLabel: 'Spotify',
      isOfficialHint: true,
      resolutionStatus: 'unresolved' as const,
      metadataStatus: 'verified' as const,
      lyrics: null,
    };
  }

  app.get('/api/spotify/search', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const tokenCheck = await ensureFreshSpotifyToken(req);
    if (!tokenCheck) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect a Spotify account before searching Spotify catalog.',
      });
      return;
    }

    const q = String(req.query.q || '').trim();
    if (!q || q.length > 120) {
      res.status(400).json({ error: 'INVALID_QUERY', message: 'Valid query required.' });
      return;
    }

    const filterRaw = String(req.query.filter || 'all');
    const filter = ['all', 'songs', 'playlists', 'channels'].includes(filterRaw)
      ? filterRaw
      : 'all';
    const spotifyType =
      filter === 'songs'
        ? 'track'
        : filter === 'playlists'
          ? 'playlist'
          : filter === 'channels'
            ? 'artist'
            : 'track,artist,album,playlist';

    const offsetRaw = Number(req.query.offset || 0);
    const offset = Number.isFinite(offsetRaw)
      ? Math.max(0, Math.min(200, Math.floor(offsetRaw)))
      : 0;

    try {
      const spUrl = new URL('https://api.spotify.com/v1/search');
      spUrl.searchParams.set('q', q);
      spUrl.searchParams.set('type', spotifyType);
      spUrl.searchParams.set('limit', '10');
      if (offset > 0) spUrl.searchParams.set('offset', String(offset));

      const data = await fetchSpotifyWithAuth<{
        tracks?: { items?: (SpotifyApiTrack | null)[]; next?: string | null };
        artists?: { items?: (SpotifyApiArtist | null)[] };
        albums?: { items?: (SpotifyApiAlbum | null)[] };
        playlists?: { items?: (SpotifyApiPlaylist | null)[] };
      }>(req, spUrl.toString());

      const tracks = (data.tracks?.items || [])
        .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
        .map((t) => mapSpotifyTrack(t));

      const artists = (data.artists?.items || [])
        .filter((a): a is SpotifyApiArtist => Boolean(a && a.id && a.name))
        .map((a) => ({
          id: a.id!,
          name: a.name!,
          artwork: a.images?.[0]?.url || a.images?.[1]?.url || '',
          genres: (a.genres || []).slice(0, 3),
          followers: a.followers?.total ?? null,
          externalUrl: a.external_urls?.spotify || null,
        }));

      const albums = (data.albums?.items || [])
        .filter((alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name))
        .map((alb) => ({
          id: alb.id!,
          title: alb.name!,
          artistId: alb.artists?.[0]?.id || '',
          artistName: alb.artists?.[0]?.name || 'Artist',
          primaryType:
            alb.album_type === 'single'
              ? 'Single'
              : alb.album_type === 'compilation'
                ? 'Compilation'
                : 'Album',
          releaseDate: alb.release_date || '',
          artwork: alb.images?.[0]?.url || alb.images?.[1]?.url || '',
          totalTracks: alb.total_tracks || 0,
          externalUrl: alb.external_urls?.spotify || null,
        }));

      const playlists = (data.playlists?.items || [])
        .filter((pl): pl is SpotifyApiPlaylist => Boolean(pl && pl.id && pl.name))
        .map((pl) => ({
          id: pl.id!,
          title: pl.name!,
          ownerName: pl.owner?.display_name || 'Spotify',
          description: pl.description || '',
          artwork: pl.images?.[0]?.url || '',
          trackCount: pl.tracks?.total ?? 0,
          externalUrl: pl.external_urls?.spotify || null,
        }));

      res.json({
        tracks,
        artists,
        albums,
        playlists,
        hasMore: Boolean(data.tracks?.next),
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/spotify/album', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.query.id || '').trim();
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify album ID.' });
      return;
    }
    try {
      const alb = await fetchSpotifyWithAuth<
        SpotifyApiAlbum & { tracks?: { items?: SpotifyApiTrack[] } }
      >(req, `https://api.spotify.com/v1/albums/${encodeURIComponent(id)}`);
      const tracks = (alb.tracks?.items || [])
        .filter((t) => Boolean(t && t.id && t.name))
        .map((t) => mapSpotifyTrack(t, alb));
      res.json({
        id: alb.id || id,
        title: alb.name || 'Spotify Album',
        artistName: alb.artists?.[0]?.name || 'Artist',
        releaseDate: alb.release_date || '',
        artwork: alb.images?.[0]?.url || '',
        tracks,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/spotify/playlist', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.query.id || '').trim();
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }
    try {
      const pl = await fetchSpotifyWithAuth<
        SpotifyApiPlaylist & {
          tracks?: {
            total?: number;
            items?: Array<{ track?: SpotifyApiTrack | null } | null>;
          };
        }
      >(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}?limit=30`
      );
      const tracks = (pl.tracks?.items || [])
        .map((entry) => entry?.track)
        .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
        .map((t) => mapSpotifyTrack(t));
      res.json({
        id: pl.id || id,
        title: pl.name || 'Spotify Playlist',
        ownerName: pl.owner?.display_name || 'Spotify',
        description: pl.description || '',
        artwork: pl.images?.[0]?.url || tracks[0]?.artwork || '',
        tracks,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Vite dev middleware or static production build
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VYBE server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VYBE server:', err);
  process.exit(1);
});
