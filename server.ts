import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getAuthenticatedUser,
  getReqAuthUser,
  registerAuthAndAccountRoutes,
  requireAuth,
} from './server/auth.ts';
import { desc, eq, sql } from 'drizzle-orm';
import {
  db,
  ensureDatabaseReady,
  getDatabaseStatusInfo,
  isPostgresConfigured,
  listeningEvents,
  probePostgresReadOnly,
} from './server/db.ts';
import { getGoogleOAuthConfig } from './server/googleOAuth.ts';
import {
  MOOD_CATALOG,
  VALID_MOOD_IDS,
  rankMoodCandidates,
  registerMoodPreferenceRoutes,
  upsertMoodPreferences,
  type MoodId,
  type MoodTrackCandidate,
} from './server/moods.ts';
import { registerReplayRoutes, sanitizeGenres } from './server/replay.ts';
import { fetchProxiedImage } from './server/imageProxy.ts';
import { registerLocalTrackRoutes } from './server/localAudio.ts';
import { attachPlaybackSyncWebSocketServer } from './server/playbackSync.ts';
import { registerPodcastRoutes } from './server/podcasts.ts';
import { registerRankingsRoutes } from './server/rankings.ts';
import { attachRoomWebSocketServer, registerRoomRoutes } from './server/rooms.ts';
import { getStorageDiagnostics } from './server/storage.ts';
import type { SpotifyServerGateway } from './server/spotifyGateway.ts';
import type { Track } from './src/types/music.ts';
import { getVyboServerStatus, registerVyboRoutes } from './server/vybo.ts';
import {
  consumePendingSpotifyAuth,
  deleteUserSpotifyConnection,
  getUserSpotifyConnection,
  getUserStateSummary,
  parseJsonSafe,
  registerUserDataRoutes,
  savePendingSpotifyAuth,
  upsertUserSpotifyConnection,
  type StoredSpotifySession,
} from './server/userData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const LRCLIB_USER_AGENT = 'VYBE-Music-Player/1.0 (https://lrclib.net)';

// -----------------------------------------------------------------------------
// In-Memory Response Cache & Request Deduplication
// -----------------------------------------------------------------------------
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: number;
}

const CACHE_DIR = path.resolve(__dirname, '.vybe-cache');
const apiCache = new Map<string, CacheEntry<unknown>>();
const staleApiCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

const cacheStats = {
  hits: 0,
  misses: 0,
  staleHits: 0,
  duplicatesPrevented: 0,
};

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function getStaleCached<T>(key: string, maxStaleMs = 6 * 60 * 60 * 1000): T | null {
  const entry = staleApiCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > maxStaleMs) {
    staleApiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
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
}

function deleteCachedByPrefix(prefix: string): void {
  for (const key of Array.from(apiCache.keys())) {
    if (key.startsWith(prefix)) apiCache.delete(key);
  }
  for (const key of Array.from(staleApiCache.keys())) {
    if (key.startsWith(prefix)) staleApiCache.delete(key);
  }
}

async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  allowStaleFallback = false
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) {
    cacheStats.hits += 1;
    return hit;
  }

  const inflight = inflightRequests.get(key);
  if (inflight) {
    cacheStats.duplicatesPrevented += 1;
    return inflight as Promise<T>;
  }

  cacheStats.misses += 1;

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
          cacheStats.staleHits += 1;
          return stale;
        }
      }
      throw err;
    });

  inflightRequests.set(key, promise);
  return promise;
}

// -----------------------------------------------------------------------------
// Image Proxy Allowlist & Title/Similarity Helpers (for Lyrics & Color Engine)
// -----------------------------------------------------------------------------
const EXACT_ALLOWED_THUMB_HOSTS = new Set([
  'i.scdn.co',
  'mosaic.scdn.co',
  'image-cdn-ak.spotifycdn.com',
  'image-cdn-fa.spotifycdn.com',
  'seed-mix-image.spotifycdn.com',
  'charts-images.scdn.co',
  'blend-playlist-covers.spotifycdn.com',
  'wrapped-images.spotifycdn.com',
  'dailymix-images.scdn.co',
  'newjams-images.scdn.co',
  'thisis-images.spotifycdn.com',
  'coverartarchive.org',
  'archive.org',
  'lh3.googleusercontent.com',
]);

function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (EXACT_ALLOWED_THUMB_HOSTS.has(host)) return true;
  if (
    host.endsWith('.scdn.co') ||
    host.endsWith('.spotifycdn.com') ||
    host.endsWith('.archive.org') ||
    host.endsWith('.coverartarchive.org') ||
    host.endsWith('.mzstatic.com') ||
    host.endsWith('.googleusercontent.com')
  ) {
    return true;
  }
  return false;
}

interface ParsedMusicTitle {
  title: string;
  artist: string;
  featuredArtists: string[];
}

const TITLE_NOISE_REGEX =
  /[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|official\s*lyric\s*video|official\s*visualizer|lyric\s*video|lyrics?|audio|visualizer|remaster(?:ed)?(?:\s*\d{4})?|explicit|clean|radio\s*edit|single\s*version|album\s*version)\s*[\)\]]/gi;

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

function parseMusicTitle(rawTitle: string, rawArtist: string): ParsedMusicTitle {
  const nfkcTitle = rawTitle.normalize('NFKC');
  const nfkcArtist = rawArtist.normalize('NFKC').trim();
  const working = nfkcTitle
    .replace(TITLE_NOISE_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();

  const titleFeat = extractFeaturedArtists(working);
  return {
    title: titleFeat.base || rawTitle.trim(),
    artist: nfkcArtist,
    featuredArtists: titleFeat.featured,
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

  if (titleSim < 0.45) return 0;
  if (cleanArtist && artistSim < 0.35) {
    const featMatch = featuredArtists.some(
      (f) => tokenSimilarity(f, candArtist) >= 0.65
    );
    if (!featMatch && titleSim < 0.92) return 0;
  }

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
// Express Error Handling
// -----------------------------------------------------------------------------
class HttpError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  retryAfterSec?: number;
  constructor(
    status: number,
    code: string,
    message: string,
    retryable = false,
    retryAfterSec?: number
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSec = retryAfterSec;
  }
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      retryable: err.retryable,
      ...(typeof err.retryAfterSec === 'number'
        ? { retryAfterSec: err.retryAfterSec }
        : {}),
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(500).json({ error: 'INTERNAL_ERROR', message: msg, retryable: false });
}

// -----------------------------------------------------------------------------
// Spotify OAuth 2.0 PKCE Configuration & Per-User SQLite Session Store
// -----------------------------------------------------------------------------
type SpotifySession = StoredSpotifySession;

interface SpotifyClaimEntry {
  vybeUserId: string;
  openerOrigin: string;
  createdAt: number;
}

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

function clearSpotifyCachesForUser(vybeUserId: string): void {
  if (!vybeUserId) return;
  deleteCachedByPrefix(`sp:home:${vybeUserId}`);
  deleteCachedByPrefix(`sp:discover:${vybeUserId}`);
  deleteCachedByPrefix(`sp:carousel-pool:${vybeUserId}`);
  deleteCachedByPrefix(`sp:recent:${vybeUserId}`);
  deleteCachedByPrefix(`sp:playlist:v2:${vybeUserId}`);
  deleteCachedByPrefix(`sp:pl-albums:${vybeUserId}`);
  deleteCachedByPrefix(`sp:search:${vybeUserId}`);
  deleteCachedByPrefix(`sp:mood:${vybeUserId}`);
  deleteCachedByPrefix(`sp:track:${vybeUserId}`);
  deleteCachedByPrefix(`sp:artist:v1:${vybeUserId}`);
  deleteCachedByPrefix(`sp:artist:catalog:v1:${vybeUserId}`);
  deleteCachedByPrefix(`sp:album:v1:${vybeUserId}`);
  deleteCachedByPrefix(`sp:art-disc:${vybeUserId}`);
  deleteCachedByPrefix(`sp:art-toptr:${vybeUserId}`);
}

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
  // Fallback when proxy/privacy policy strips Origin and Referer headers
  const xrw = String(req.get('x-requested-with') || '').trim();
  if (xrw === 'XMLHttpRequest') {
    return true;
  }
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

async function getSpotifySessionFromReq(req: Request): Promise<{
  sid: string | null;
  session: SpotifySession | null;
}> {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return { sid: null, session: null };
  const sess = await getUserSpotifyConnection(authUser.id);
  return { sid: authUser.id, session: sess };
}

const SPOTIFY_REQUIRED_SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-recently-played',
  'user-top-read',
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'ugc-image-upload',
  'user-follow-read',
  'user-follow-modify',
];

function getSessionScopeSet(session: SpotifySession | null): Set<string> {
  if (!session?.scope) return new Set();
  return new Set(
    session.scope
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

type SpotifySubscriptionTier = 'premium' | 'free' | 'unknown';

function normalizeSpotifySubscriptionTier(
  product?: string | null
): SpotifySubscriptionTier {
  const normalized = (product || '').trim().toLowerCase();
  if (!normalized) return 'unknown';
  if (normalized === 'premium') return 'premium';
  if (normalized === 'free' || normalized === 'open') return 'free';
  return 'unknown';
}

const spotifyAccessErrors = new Map<
  string,
  { code: string; message: string; updatedAt: number }
>();

function getSpotifyPublicStatusForSession(
  session: SpotifySession | null,
  vybeUserId?: string | null
) {
  const cfg = getSpotifyConfig();
  const authenticated = Boolean(
    session && (Date.now() < session.expiresAt || session.refreshToken)
  );
  const scopeSet = authenticated ? getSessionScopeSet(session) : new Set<string>();
  const grantedScopes = Array.from(scopeSet);
  const subscriptionTier = authenticated
    ? normalizeSpotifySubscriptionTier(session?.product)
    : 'unknown';
  const isPremium = authenticated && subscriptionTier === 'premium';
  const canPersonalize =
    authenticated &&
    (scopeSet.has('user-read-recently-played') ||
      scopeSet.has('user-top-read') ||
      scopeSet.has('playlist-read-private') ||
      scopeSet.has('user-library-read'));
  const canModifyLibrary =
    authenticated &&
    scopeSet.has('user-library-read') &&
    scopeSet.has('user-library-modify');
  const canFollow =
    authenticated &&
    scopeSet.has('user-follow-read') &&
    scopeSet.has('user-follow-modify');
  const canModifyPlaylists =
    authenticated &&
    (scopeSet.has('playlist-modify-public') ||
      scopeSet.has('playlist-modify-private'));
  const canUploadPlaylistImage =
    authenticated && scopeSet.has('ugc-image-upload');
  const needsScopeReconnect =
    authenticated &&
    (!scopeSet.has('user-read-recently-played') ||
      !scopeSet.has('user-top-read') ||
      !scopeSet.has('user-library-read') ||
      !scopeSet.has('playlist-read-private') ||
      !scopeSet.has('playlist-modify-public') ||
      !scopeSet.has('playlist-modify-private') ||
      !scopeSet.has('ugc-image-upload') ||
      !scopeSet.has('user-follow-read') ||
      !scopeSet.has('user-follow-modify'));
  const apiAccessError = vybeUserId
    ? spotifyAccessErrors.get(vybeUserId) || null
    : null;
  const devModeBlocked = Boolean(
    apiAccessError && apiAccessError.code === 'SPOTIFY_DEV_MODE_RESTRICTED'
  );

  return {
    configured: cfg.configured,
    hasClientId: cfg.hasClientId,
    hasRedirectUri: cfg.hasRedirectUri,
    authenticated,
    userId: authenticated ? session?.userId || null : null,
    displayName: authenticated ? session?.displayName || null : null,
    product: authenticated ? session?.product || null : null,
    subscriptionTier,
    avatarUrl: authenticated ? session?.avatarUrl || null : null,
    expiresAt: authenticated ? session?.expiresAt || null : null,
    grantedScopes,
    canPersonalize,
    canModifyLibrary,
    canFollow,
    canModifyPlaylists,
    canUploadPlaylistImage,
    needsScopeReconnect,
    capabilities: {
      canSearchCatalog: authenticated && !devModeBlocked,
      canBrowseLibrary: authenticated && canPersonalize && !devModeBlocked,
      canStreamFullTracks: isPremium && !devModeBlocked,
      canUseWebPlaybackSdk: isPremium && !devModeBlocked,
      canUseConnectPlayback: isPremium && !devModeBlocked,
      canPlayTrackPreviews: authenticated && !devModeBlocked,
    },
    apiAccessError: apiAccessError
      ? {
          code: apiAccessError.code,
          message: apiAccessError.message,
          updatedAt: apiAccessError.updatedAt,
        }
      : null,
    developerModeLimited: devModeBlocked,
    callbackPath: cfg.callbackPath,
    redirectOrigin: cfg.redirectOrigin,
    missingEnvVars: cfg.missingEnvVars,
    reason: cfg.reason,
    requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
  };
}

async function getSpotifyPublicStatus(req?: Request) {
  const sessInfo = req
    ? await getSpotifySessionFromReq(req)
    : { sid: null, session: null };
  return getSpotifyPublicStatusForSession(sessInfo.session, sessInfo.sid);
}

function renderOAuthPopupHtml(payload: {
  type: 'SPOTIFY_AUTH_SUCCESS' | 'SPOTIFY_AUTH_ERROR';
  message: string;
  targetOrigin: string;
  claimCode?: string;
}): string {
  const safeMsg = payload.message.replace(/[<>&"']/g, '');
  const safeTargetOrigin = payload.targetOrigin || '';
  const isSuccess = payload.type === 'SPOTIFY_AUTH_SUCCESS';
  let returnUrl = `/?spotify_auth=${isSuccess ? 'success' : 'error'}`;
  if (safeTargetOrigin) {
    try {
      const parsed = new URL(safeTargetOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        returnUrl = `${parsed.origin}/?spotify_auth=${isSuccess ? 'success' : 'error'}`;
      }
    } catch {
      // Fall back to relative root path
    }
  }
  const serializedPayload = JSON.stringify({
    type: payload.type,
    message: payload.message,
    ...(payload.claimCode ? { claimCode: payload.claimCode } : {}),
  }).replace(/</g, '\\u003c');
  const serializedTargetOrigin = JSON.stringify(safeTargetOrigin).replace(
    /</g,
    '\\u003c'
  );
  const serializedReturnUrl = JSON.stringify(returnUrl).replace(/</g, '\\u003c');
  const safeHref = returnUrl.replace(/[<>"']/g, '');
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#08070D">
  <title>VYBE · Spotify</title>
</head>
<body style="background:#08070D;color:#F8F7FF;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100dvh;margin:0;padding:16px">
  <div style="text-align:center;padding:28px;max-width:380px;width:100%;border:1px solid rgba(185,174,255,0.16);border-radius:20px;background:#14111F">
    <div style="font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:${isSuccess ? '#6ee7b7' : '#fda4af'};margin-bottom:10px">
      ${isSuccess ? 'Spotify Connected' : 'Spotify Authorization'}
    </div>
    <p style="font-size:14px;line-height:1.55;margin:0 0 18px 0;color:#e4e4e7">${safeMsg}</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <a id="vybe-return-link" href="${safeHref}" style="display:inline-flex;align-items:center;justify-content:center;background:#4A3BD1;color:#F8F7FF;text-decoration:none;border-radius:12px;padding:10px 18px;font-size:13px;font-weight:600">
        Volver a VYBE · Return to VYBE
      </a>
      <button id="vybe-close-btn" type="button" onclick="window.close()" style="background:rgba(255,255,255,0.1);color:#F8F7FF;border:1px solid rgba(255,255,255,0.16);border-radius:12px;padding:10px 16px;font-size:12px;cursor:pointer">
        Cerrar
      </button>
    </div>
  </div>
  <script>
    (function () {
      var msg = ${serializedPayload};
      var targetOrigin = ${serializedTargetOrigin} || window.location.origin;
      var returnUrl = ${serializedReturnUrl};
      var hasOpener = false;
      try {
        if (window.opener && !window.opener.closed) {
          hasOpener = true;
          window.opener.postMessage(msg, targetOrigin);
        }
      } catch (e) {}
      if (hasOpener) {
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, ${isSuccess ? '220' : '1800'});
      } else {
        var closeBtn = document.getElementById('vybe-close-btn');
        if (closeBtn) closeBtn.style.display = 'none';
        ${
          isSuccess
            ? 'setTimeout(function () { window.location.replace(returnUrl); }, 240);'
            : ''
        }
      }
    })();
  </script>
</body>
</html>`;
}

async function createServer() {
  if (IS_PROD && !isPostgresConfigured()) {
    console.warn(
      '[VYBE DB] PostgreSQL is not configured in production; falling back to local SQLite (ephemeral until DATABASE_URL or Cloud SQL is provisioned).'
    );
  }
  await ensureDatabaseReady().catch((err) => {
    console.error('[VYBE DB] Startup schema initialization failed:', err instanceof Error ? err.message : err);
  });
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('Permissions-Policy', 'microphone=(self), autoplay=(self)');
    next();
  });
  const defaultJsonParser = express.json({ limit: '32kb' });
  app.use((req: Request, res: Response, next) => {
    // Allow large-payload routes to use their dedicated parsers without 32kb early rejection
    if (
      req.path === '/api/user/data' ||
      req.path === '/api/user/playback-state' ||
      req.path === '/api/user/data/import' ||
      req.path === '/api/local-tracks' ||
      req.path.startsWith('/api/rankings') ||
      req.path.startsWith('/api/podcasts') ||
      req.path === '/api/vybo/interpret' ||
      req.path === '/api/vybo/transcribe' ||
      req.path === '/api/vybo/speak' ||
      (req.path.startsWith('/api/local-tracks/') && req.path.endsWith('/artwork')) ||
      (req.path.startsWith('/api/spotify/playlists/') && req.path.endsWith('/images'))
    ) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      next: express.NextFunction
    ) => {
      if (!err || !req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      const errObj = err as { type?: string; status?: number };
      if (errObj.type === 'entity.too.large' || errObj.status === 413) {
        res.status(413).json({
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds the allowed size limit.',
        });
        return;
      }
      if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
        res.status(400).json({
          error: 'INVALID_JSON',
          message: 'Malformed JSON request body.',
        });
        return;
      }
      next(err);
    }
  );

  const checkPostOrigin = (req: Request) =>
    assertAllowedPostOrigin(req, getSpotifyConfig().redirectOrigin);

  registerAuthAndAccountRoutes(app, {
    assertAllowedPostOrigin: checkPostOrigin,
    clearSpotifyCachesForUser,
    clearLegacySpotifyCookie: (req: Request, res: Response) => {
      const existingCookies = parseCookies(req);
      if (existingCookies.vybe_sp_sid) {
        res.append(
          'Set-Cookie',
          buildSpotifySessionCookie('', req, {
            maxAge: 0,
            partitioned: isHttpsRequest(req),
          })
        );
      }
    },
  });
  registerUserDataRoutes(app, checkPostOrigin);
  registerReplayRoutes(app, checkPostOrigin);
  registerMoodPreferenceRoutes(app, checkPostOrigin);
  registerRoomRoutes(app, checkPostOrigin);
  registerLocalTrackRoutes(app, checkPostOrigin);
  registerRankingsRoutes(app, checkPostOrigin);
  let resolveUserSpotifyToken: ((req: Request) => Promise<string | null>) | null = null;
  let vyboSpotifyGatewayRef: SpotifyServerGateway | null = null;
  const vyboSpotifyGatewayProxy: SpotifyServerGateway = {
    isConnected: (req) =>
      vyboSpotifyGatewayRef ? vyboSpotifyGatewayRef.isConnected(req) : Promise.resolve(false),
    searchTracks: (req, opts) =>
      vyboSpotifyGatewayRef ? vyboSpotifyGatewayRef.searchTracks(req, opts) : Promise.resolve([]),
    searchArtists: (req, q, limit) =>
      vyboSpotifyGatewayRef ? vyboSpotifyGatewayRef.searchArtists(req, q, limit) : Promise.resolve([]),
    searchAlbums: (req, q, limit) =>
      vyboSpotifyGatewayRef ? vyboSpotifyGatewayRef.searchAlbums(req, q, limit) : Promise.resolve([]),
    getArtistCatalogTracks: (req, artistId, opts) =>
      vyboSpotifyGatewayRef
        ? vyboSpotifyGatewayRef.getArtistCatalogTracks(req, artistId, opts)
        : Promise.resolve({ artist: null, tracks: [], albums: [] }),
    getAlbumTracks: (req, albumId) =>
      vyboSpotifyGatewayRef
        ? vyboSpotifyGatewayRef.getAlbumTracks(req, albumId)
        : Promise.resolve({ album: null, tracks: [] }),
    getUserLibrary: (req) =>
      vyboSpotifyGatewayRef
        ? vyboSpotifyGatewayRef.getUserLibrary(req)
        : Promise.resolve({
            savedTracks: [],
            topTracks: [],
            topArtists: [],
            recentlyPlayed: [],
            playlists: [],
          }),
    getPlaylist: (req, playlistId) =>
      vyboSpotifyGatewayRef ? vyboSpotifyGatewayRef.getPlaylist(req, playlistId) : Promise.resolve(null),
    createPlaylist: (req, name, description, isPublic) => {
      if (!vyboSpotifyGatewayRef) throw new Error('Spotify gateway unavailable.');
      return vyboSpotifyGatewayRef.createPlaylist(req, name, description, isPublic);
    },
    addTracksToPlaylist: (req, playlistId, uris) => {
      if (!vyboSpotifyGatewayRef) throw new Error('Spotify gateway unavailable.');
      return vyboSpotifyGatewayRef.addTracksToPlaylist(req, playlistId, uris);
    },
    removeTracksFromPlaylist: (req, playlistId, uris) => {
      if (!vyboSpotifyGatewayRef) throw new Error('Spotify gateway unavailable.');
      return vyboSpotifyGatewayRef.removeTracksFromPlaylist(req, playlistId, uris);
    },
    updatePlaylistDetails: (req, playlistId, patch) => {
      if (!vyboSpotifyGatewayRef) throw new Error('Spotify gateway unavailable.');
      return vyboSpotifyGatewayRef.updatePlaylistDetails(req, playlistId, patch);
    },
  };
  registerPodcastRoutes(app, checkPostOrigin, {
    getSpotifyAccessToken: async (req) =>
      resolveUserSpotifyToken ? resolveUserSpotifyToken(req) : null,
  });
  registerVyboRoutes(app, checkPostOrigin, {
    spotifyGateway: vyboSpotifyGatewayProxy,
  });

  // Curated, authorized music-video catalogue. Only add clips with permission
  // to reproduce as a muted looping background; no scraping or third-party previews.
  app.get('/api/canvas/lookup', async (req: Request, res: Response) => {
    const trackId = String(req.query.trackId || '').trim();
    const isrc = String(req.query.isrc || '').trim().toUpperCase();
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const album = String(req.query.album || '').trim();
    if (!title || !artist || title.length > 220 || artist.length > 220 ||
        album.length > 220 || (trackId && !/^[a-zA-Z0-9]{22}$/.test(trackId)) ||
        (isrc && !/^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(isrc))) {
      res.status(400).json({ candidates: [] });
      return;
    }
    const normalized = (value: string) => value.normalize('NFKD')
      .replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const matches = (entry: unknown): boolean => {
      if (!entry || typeof entry !== 'object') return false;
      const item = entry as Record<string, unknown>;
      if (typeof item.videoUrl !== 'string') return false;
      try { if (new URL(item.videoUrl).protocol !== 'https:') return false; }
      catch { return false; }
      // Never trust a provider's ID alone when its available metadata contradicts the song.
      if (typeof item.title === 'string' && normalized(item.title) !== normalized(title)) return false;
      if (typeof item.artist === 'string' && normalized(item.artist) !== normalized(artist)) return false;
      if (album && typeof item.album === 'string' && normalized(item.album) !== normalized(album)) return false;
      return Boolean((trackId && item.trackId === trackId) ||
        (isrc && typeof item.isrc === 'string' && item.isrc.toUpperCase() === isrc) ||
        (typeof item.title === 'string' && typeof item.artist === 'string' &&
          normalized(item.title) === normalized(title) && normalized(item.artist) === normalized(artist)));
    };
    const candidates: unknown[] = [];
    // Local-only visual smoke test: CC0 flower footage, NOT a Spotify Canvas.
    // Requires explicit opt-in and a request originating from localhost.
    // Never serve this demo for the public deployment.
    const demoEnabled = process.env.VYBE_CANVAS_DEMO_ENABLED === 'true';
    const requestHost = String(req.headers.host || '').split(':')[0].toLowerCase();
    const isLocalRequest = requestHost === '127.0.0.1' || requestHost === 'localhost';
    if (demoEnabled && isLocalRequest &&
        trackId === '7ms3VzLTfr7fXNOqA4Mkx9') {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ candidates: [{
        trackId,
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        title,
        artist,
      }], demo: true });
      return;
    }
    try {
      const file = path.resolve(__dirname, 'data/authorized-canvas-catalog.json');
      const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) candidates.push(...parsed.filter(matches).slice(0, 20));
    } catch { /* Optional local catalogue */ }

    // Optional licensed partner endpoint. Server-side only: no partner token in the browser.
    // Configure only with a provider contract permitting ambient background video playback.
    const providerUrl = process.env.VYBE_LICENSED_VIDEO_LOOKUP_URL;
    const providerToken = process.env.VYBE_LICENSED_VIDEO_API_TOKEN;
    if (providerUrl) {
      try {
        const upstream = new URL(providerUrl);
        if (upstream.protocol === 'https:') {
          if (trackId) upstream.searchParams.set('trackId', trackId);
          if (isrc) upstream.searchParams.set('isrc', isrc);
          upstream.searchParams.set('title', title);
          upstream.searchParams.set('artist', artist);
          if (album) upstream.searchParams.set('album', album);
          const response = await fetch(upstream, {
            headers: providerToken ? { Authorization: `Bearer ${providerToken}` } : {},
            signal: AbortSignal.timeout(6000),
            redirect: 'error',
          });
          if (response.ok) {
            const payload: unknown = await response.json();
            const body = payload as { candidates?: unknown };
            if (body && Array.isArray(body.candidates)) {
              candidates.push(...body.candidates.filter(matches).slice(0, 20));
            }
          }
        }
      } catch { /* Unavailable provider: preserve animated artwork fallback */ }
    }
    // Experimental Canvas Downloader HTML lookup, explicitly enabled by the instance owner.
    // Works on any host running this Express backend, including private deployments.
    // The browser never contacts the third-party service directly.
    // Enable only on a private, access-controlled instance after checking provider terms.
    if (trackId && process.env.VYBE_CANVAS_DOWNLOADER_ENABLED === 'true' &&
        !candidates.length) {
      try {
        const cacheKey = `canvas-downloader:${trackId}`;
        const discovered = await cachedFetch<string | null>(
          cacheKey, 60 * 60 * 1000, async () => {
            const page = new URL('https://www.canvasdownloader.com/canvas');
            page.searchParams.set('link', `https://open.spotify.com/track/${trackId}`);
            const response = await fetch(page, {
              headers: { Accept: 'text/html', 'User-Agent': 'VYBE/1.0 (Canvas lookup)' },
              signal: AbortSignal.timeout(6000),
              redirect: 'error',
            });
            if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) return null;
            const html = (await response.text()).slice(0, 250_000)
              .replaceAll('\\\\/', '/').replaceAll('&amp;', '&');
            const links = [...html.matchAll(/https:\/\/canvaz[.]scdn[.]co\/[^\s"'<>]+?[.]mp4/g)]
              .map(match => match[0]);
            const unique = [...new Set(links)];
            // Reject ambiguous pages rather than attach another track's video.
            return unique.length === 1 ? unique[0] : null;
          }
        );
        if (discovered) candidates.push({ videoUrl: discovered, trackId });
      } catch { /* Network failure: fall back to actual album artwork */ }
    }
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.json({ candidates: candidates.slice(0, 20) });
  });

  // Health & configuration status (never exposes secret values)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      spotifyConfigured: getSpotifyConfig().configured,
    });
  });

  app.get('/api/diagnostics', async (req: Request, res: Response) => {
    try {
      const googleCfg = getGoogleOAuthConfig();
      const dbStatus = getDatabaseStatusInfo();
      const readOnlyProbe = await probePostgresReadOnly();
      res.json({
        spotify: await getSpotifyPublicStatus(req),
        googleOAuth: {
          configured: googleCfg.configured,
          missingEnvVars: googleCfg.missingEnvVars,
        },
        database: {
          mode: dbStatus.mode,
          provider: dbStatus.provider,
          tlsEnabled: dbStatus.tlsEnabled,
          persistentAcrossRedeploys: dbStatus.persistentAcrossRedeploys,
          readOnlyProbe,
        },
        storage: getStorageDiagnostics(),
        vybo: getVyboServerStatus(),
        cache: {
          memoryEntries: apiCache.size,
          inflightRequests: inflightRequests.size,
        },
        timestamp: Date.now(),
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Multi-Stage LRCLIB Synchronized Lyrics Lookup & Ranking
  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const rawAlbum = String(req.query.album || '').trim();
    const durationNum = Number(req.query.duration || 0);

    if (!rawTitle || rawTitle.length > 220) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Track title is required.',
      });
      return;
    }

    const parsed = parseMusicTitle(rawTitle, rawArtist);
    const cleanTitle = parsed.title;
    const cleanArtist = rawArtist || parsed.artist;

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

  // Personalized 3D Carousel Discovery Pool (respects granted scopes & gracefully adapts)
  app.get('/api/spotify/carousel-pool', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    if (tokenRes.transientError) {
      res.status(503).json({
        error: 'SPOTIFY_TEMP_UNAVAILABLE',
        retryable: true,
        message: 'Spotify is temporarily unreachable. Please retry.',
      });
      return;
    }
    const { sid, session, accessToken: token } = tokenRes;
    if (!sid || !session || !token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect a Spotify account to personalize the album carousel.',
      });
      return;
    }

    const scopeSet = getSessionScopeSet(session);
    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    const forceRefresh = req.query.refresh === '1';
    const spAccountKey = session.userId || 'sp';
    const cacheKey = `sp:carousel-pool:${sid}:${spAccountKey}:${market}`;
    if (forceRefresh) deleteCachedByPrefix(`sp:carousel-pool:${sid}`);

    try {
      const payload = await cachedFetch(
        cacheKey,
        5 * 60 * 1000,
        async () => {
          await ensureSessionUserId(req, sid, session);

          const [
            recentRes,
            topArtistsShortRes,
            topTracksRes,
            followedArtistsRes,
            savedAlbumsRes,
            savedTracksRes,
            playlistsRes,
            newReleasesRes,
          ] = await Promise.all([
            scopeSet.has('user-read-recently-played')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null; played_at?: string }>;
                }>(req, 'https://api.spotify.com/v1/me/player/recently-played?limit=40').catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiArtist | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/artists?limit=15&time_range=short_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiTrack | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/tracks?limit=25&time_range=medium_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-follow-read')
              ? fetchSpotifyWithAuth<{
                  artists?: { items?: (SpotifyApiArtist | null)[] };
                }>(req, 'https://api.spotify.com/v1/me/following?type=artist&limit=20').catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-library-read')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ album?: SpotifyApiAlbum | null }>;
                }>(req, `https://api.spotify.com/v1/me/albums?limit=30&market=${market}`).catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-library-read')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null }>;
                }>(req, `https://api.spotify.com/v1/me/tracks?limit=30&market=${market}`).catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('playlist-read-private') ||
            scopeSet.has('playlist-read-collaborative')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiPlaylist | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/playlists?limit=12'
                ).catch(() => null)
              : Promise.resolve(null),
            fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/browse/new-releases?limit=16&country=${market}`
            ).catch(() => null),
          ]);

          const preferenceAlbums: ReturnType<typeof mapSpotifyAlbumSummary>[] = [];
          const libraryAlbums: ReturnType<typeof mapSpotifyAlbumSummary>[] = [];
          const discoveryAlbums: ReturnType<typeof mapSpotifyAlbumSummary>[] = [];
          const preferenceTracks: ReturnType<typeof mapSpotifyTrack>[] = [];
          const libraryTracks: ReturnType<typeof mapSpotifyTrack>[] = [];
          const discoveryTracks: ReturnType<typeof mapSpotifyTrack>[] = [];

          const pushAlbum = (
            target: ReturnType<typeof mapSpotifyAlbumSummary>[],
            rawAlb: SpotifyApiAlbum | null | undefined,
            seenTarget: Set<string>
          ) => {
            if (!rawAlb || !rawAlb.id || !rawAlb.name) return;
            const summary = mapSpotifyAlbumSummary(rawAlb);
            if (!summary.artwork || seenTarget.has(summary.id)) return;
            seenTarget.add(summary.id);
            target.push(summary);
          };

          const pushTrack = (
            target: ReturnType<typeof mapSpotifyTrack>[],
            rawTr: SpotifyApiTrack | null | undefined,
            seenTarget: Set<string>
          ) => {
            if (!rawTr || !rawTr.id || !rawTr.name) return;
            const mapped = mapSpotifyTrack(rawTr);
            if (!mapped.artwork || mapped.isPlayable === false || seenTarget.has(mapped.id)) {
              return;
            }
            seenTarget.add(mapped.id);
            target.push(mapped);
          };

          const seenPref = new Set<string>();
          const seenPrefTracks = new Set<string>();
          for (const item of recentRes?.items || []) {
            pushAlbum(preferenceAlbums, item?.track?.album, seenPref);
            pushTrack(preferenceTracks, item?.track, seenPrefTracks);
          }
          for (const tr of topTracksRes?.items || []) {
            pushAlbum(preferenceAlbums, tr?.album, seenPref);
            pushTrack(preferenceTracks, tr, seenPrefTracks);
          }

          const seenLib = new Set<string>();
          const seenLibTracks = new Set<string>();
          for (const entry of savedAlbumsRes?.items || []) {
            pushAlbum(libraryAlbums, entry?.album, seenLib);
          }
          for (const entry of savedTracksRes?.items || []) {
            pushAlbum(libraryAlbums, entry?.track?.album, seenLib);
            pushTrack(libraryTracks, entry?.track, seenLibTracks);
          }

          // Sample albums & tracks from up to 2 user playlists (if accessible)
          const validPlaylists = (playlistsRes?.items || []).filter(
            (pl): pl is SpotifyApiPlaylist =>
              Boolean(pl && pl.id && (pl.tracks?.total ?? 0) > 0)
          );
          if (validPlaylists.length > 0) {
            const hourBucket = Math.floor(Date.now() / (10 * 60 * 1000));
            const pickedPlaylists = [
              validPlaylists[hourBucket % validPlaylists.length],
              validPlaylists[(hourBucket + 1) % validPlaylists.length],
            ].filter(
              (pl, idx, arr) => Boolean(pl?.id) && arr.findIndex((p) => p?.id === pl?.id) === idx
            );

            await Promise.all(
              pickedPlaylists.map(async (pl) => {
                const plTracks = await cachedFetch(
                  `sp:pl-albums:${sid}:${spAccountKey}:${pl.id}`,
                  10 * 60 * 1000,
                  () =>
                    fetchSpotifyWithAuth<{
                      items?: Array<{ track?: SpotifyApiTrack | null }>;
                    }>(
                      req,
                      `https://api.spotify.com/v1/playlists/${encodeURIComponent(
                        pl.id!
                      )}/tracks?limit=25`
                    ).catch(() => null),
                  true
                );
                for (const item of plTracks?.items || []) {
                  pushAlbum(libraryAlbums, item?.track?.album, seenLib);
                  pushTrack(libraryTracks, item?.track, seenLibTracks);
                }
              })
            );
          }

          // Sample varied releases & top tracks from user's top + followed + recently-played artists
          const artistIdsPool: string[] = [];
          const seenArtists = new Set<string>();
          for (const a of [
            ...(topArtistsShortRes?.items || []),
            ...(followedArtistsRes?.artists?.items || []),
            ...(topTracksRes?.items || []).flatMap((t) => t?.artists || []),
            ...(recentRes?.items || []).flatMap((it) => it?.track?.artists || []),
          ]) {
            if (a?.id && !seenArtists.has(a.id)) {
              seenArtists.add(a.id);
              artistIdsPool.push(a.id);
            }
          }

          const seenDisc = new Set<string>();
          const seenDiscTracks = new Set<string>();
          if (artistIdsPool.length > 0) {
            const rotationBucket = Math.floor(Date.now() / (5 * 60 * 1000));
            const chosenArtistIds: string[] = [];
            for (let i = 0; i < Math.min(4, artistIdsPool.length); i++) {
              const idx = (rotationBucket + i * 3) % artistIdsPool.length;
              const aid = artistIdsPool[idx];
              if (aid && !chosenArtistIds.includes(aid)) chosenArtistIds.push(aid);
            }

            await Promise.all(
              chosenArtistIds.map(async (aid, idx) => {
                const [albRes, topTrRes] = await Promise.all([
                  cachedFetch(
                    `sp:art-disc:${sid}:${spAccountKey}:${aid}:${market}`,
                    30 * 60 * 1000,
                    () =>
                      fetchSpotifyWithAuth<{ items?: (SpotifyApiAlbum | null)[] }>(
                        req,
                        `https://api.spotify.com/v1/artists/${encodeURIComponent(
                          aid
                        )}/albums?include_groups=album,single&limit=8&market=${market}`
                      ).catch(() => null),
                    true
                  ),
                  idx < 3
                    ? cachedFetch(
                        `sp:art-toptr:${sid}:${spAccountKey}:${aid}:${market}`,
                        20 * 60 * 1000,
                        () =>
                          fetchSpotifyWithAuth<{ tracks?: (SpotifyApiTrack | null)[] }>(
                            req,
                            `https://api.spotify.com/v1/artists/${encodeURIComponent(
                              aid
                            )}/top-tracks?market=${market}`
                          ).catch(() => null),
                        true
                      )
                    : Promise.resolve(null),
                ]);
                const items = (albRes?.items || []).filter(
                  (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
                );
                items.forEach((alb, j) => {
                  // Mix earliest top/preferred release into preferenceAlbums, deeper cuts into discoveryAlbums
                  if (idx < 2 && j < 2) {
                    pushAlbum(preferenceAlbums, alb, seenPref);
                  } else {
                    pushAlbum(discoveryAlbums, alb, seenDisc);
                  }
                });
                (topTrRes?.tracks || []).forEach((tr, j) => {
                  if (idx < 2 && j < 3) {
                    pushTrack(preferenceTracks, tr, seenPrefTracks);
                  } else {
                    pushTrack(discoveryTracks, tr, seenDiscTracks);
                  }
                });
              })
            );
          }

          // Add new releases / tag:new catalog discoveries gracefully
          let rawDiscoveries = (newReleasesRes?.albums?.items || []).filter(
            (alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name)
          );
          if (rawDiscoveries.length === 0) {
            const fallbackNew = await fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/search?q=${encodeURIComponent('tag:new')}&type=album&limit=16&market=${market}`
            ).catch(() => null);
            rawDiscoveries = (fallbackNew?.albums?.items || []).filter(
              (alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name)
            );
          }
          for (const alb of rawDiscoveries) {
            pushAlbum(discoveryAlbums, alb, seenDisc);
          }

          // Ensure discoveryTracks is populated even for newer Spotify accounts via tag:new / top genre search
          if (discoveryTracks.length < 10) {
            const topGenre = topArtistsShortRes?.items?.find((a) => (a?.genres || []).length > 0)
              ?.genres?.[0];
            const trackSeedQuery = topGenre ? `genre:"${topGenre}"` : 'tag:new';
            const discTrackSearch = await fetchSpotifyWithAuth<{
              tracks?: { items?: (SpotifyApiTrack | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/search?q=${encodeURIComponent(trackSeedQuery)}&type=track&limit=16&market=${market}`
            ).catch(() => null);
            for (const tr of discTrackSearch?.tracks?.items || []) {
              pushTrack(discoveryTracks, tr, seenDiscTracks);
            }
          }

          if (
            preferenceAlbums.length === 0 &&
            libraryAlbums.length === 0 &&
            discoveryAlbums.length === 0 &&
            preferenceTracks.length === 0 &&
            libraryTracks.length === 0 &&
            discoveryTracks.length === 0
          ) {
            const accessErr = spotifyAccessErrors.get(sid);
            if (accessErr) {
              throw new HttpError(403, accessErr.code, accessErr.message, false);
            }
          }

          return {
            preferenceAlbums,
            libraryAlbums,
            discoveryAlbums,
            preferenceTracks,
            libraryTracks,
            discoveryTracks,
            spotifyUserId: session.userId || null,
            fetchedAt: Date.now(),
          };
        },
        true
      );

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

  // 11. Strict Allowlisted Image Proxy (SSRF-safe manual redirect & DNS IP verification for Spotify CDN, Replay Share Cards & Color Engine)
  const handleImageProxy = async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }

    const result = await fetchProxiedImage(rawUrl, { allowPublicHttps: true });
    if (!result.ok) {
      res.status(result.status).send(result.message);
      return;
    }

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(result.buffer);
  };

  app.get('/api/thumbnail', handleImageProxy);
  app.get('/api/artwork', handleImageProxy);

  // 12. Modular Spotify OAuth 2.0 PKCE + Web API Proxy Routes
  // Strictly isolated per authenticated VYBE user account in SQLite.
  interface SpotifyRefreshResult {
    ok: boolean;
    accessToken: string | null;
    revoked: boolean;
    transientError: boolean;
    message?: string;
  }

  const inflightSpotifyRefreshes = new Map<string, Promise<SpotifyRefreshResult>>();
  const hydratedSpotifyProfileAt = new Map<string, number>();

  type SpotifyMeProfileResult =
    | {
        ok: true;
        profile: {
          userId?: string;
          displayName?: string;
          product?: string;
          country?: string;
          avatarUrl?: string;
        };
      }
    | {
        ok: false;
        status: number;
        errorCode: string;
        message: string;
      };

  function classifySpotifyHttpError(
    status: number,
    rawBodyText: string,
    requestUrl: string
  ): { errorCode: string; message: string } {
    let apiReason = '';
    let apiMsg = '';
    if (rawBodyText) {
      try {
        const parsed = JSON.parse(rawBodyText) as {
          error?: { status?: number; message?: string; reason?: string } | string;
          error_description?: string;
        };
        if (parsed && typeof parsed.error === 'object' && parsed.error) {
          apiReason = String(parsed.error.reason || '').trim();
          apiMsg = String(parsed.error.message || '').trim();
        } else if (typeof parsed?.error === 'string') {
          apiMsg = String(parsed.error_description || parsed.error).trim();
        }
      } catch {
        apiMsg = rawBodyText.slice(0, 240).trim();
      }
    }

    const combined = `${apiReason} ${apiMsg}`.toLowerCase();

    if (status === 401) {
      return {
        errorCode: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Spotify session expired. Please reconnect your Spotify account.',
      };
    }

    if (status === 403) {
      if (
        apiReason.toUpperCase() === 'PREMIUM_REQUIRED' ||
        /premium\s*required|requires?\s*premium|spotify\s*premium/i.test(combined)
      ) {
        return {
          errorCode: 'SPOTIFY_PREMIUM_REQUIRED',
          message:
            'This playback control requires Spotify Premium. On Spotify Free you can browse the catalog, search, and play available 30-second previews.',
        };
      }

      if (/insufficient\s*client\s*scope|missing\s*scope|scope/i.test(combined)) {
        return {
          errorCode: 'SPOTIFY_INSUFFICIENT_SCOPE',
          message:
            'Additional Spotify permissions are needed for this action. Reconnect Spotify in Settings to grant access.',
        };
      }

      if (
        /developer|dashboard|not\s*registered|allowlist|whitelist|development\s*mode|quota/i.test(
          combined
        ) ||
        (requestUrl.includes('/v1/me') && !requestUrl.includes('/v1/me/player/'))
      ) {
        return {
          errorCode: 'SPOTIFY_DEV_MODE_RESTRICTED',
          message:
            'Spotify rejected API access for this account (HTTP 403). This Spotify app is in Developer Mode, which restricts API access to up to 25 pre-registered accounts in the Spotify Developer Dashboard Users & Access allowlist.',
        };
      }

      return {
        errorCode: 'SPOTIFY_FORBIDDEN',
        message: apiMsg
          ? `Spotify rejected this request (HTTP 403): ${apiMsg}`
          : 'Spotify rejected this request (HTTP 403). Check account permissions or Spotify Developer Mode allowlist access.',
      };
    }

    return {
      errorCode: 'SPOTIFY_API_ERROR',
      message: apiMsg || 'Spotify catalog request failed.',
    };
  }

  async function fetchSpotifyMeProfile(
    accessToken: string
  ): Promise<SpotifyMeProfileResult> {
    try {
      const meRes = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!meRes.ok) {
        const rawText = await meRes.text().catch(() => '');
        const classified = classifySpotifyHttpError(
          meRes.status,
          rawText,
          'https://api.spotify.com/v1/me'
        );
        return {
          ok: false,
          status: meRes.status,
          errorCode: classified.errorCode,
          message: classified.message,
        };
      }
      const me = (await meRes.json()) as {
        id?: string;
        display_name?: string;
        product?: string;
        country?: string;
        images?: Array<{ url?: string; width?: number | null }>;
      };
      const imgs = Array.isArray(me.images)
        ? [...me.images].filter((img) => typeof img?.url === 'string' && img.url)
        : [];
      imgs.sort((a, b) => (b.width || 0) - (a.width || 0));
      return {
        ok: true,
        profile: {
          userId: me.id,
          displayName: me.display_name,
          product: me.product,
          country: me.country,
          avatarUrl: imgs[0]?.url || undefined,
        },
      };
    } catch {
      return {
        ok: false,
        status: 503,
        errorCode: 'SPOTIFY_TEMP_UNAVAILABLE',
        message: 'Temporary error communicating with Spotify.',
      };
    }
  }

  async function hydrateSpotifyProfileIfNeeded(
    sid: string,
    session: SpotifySession,
    force = false
  ): Promise<void> {
    if (!session.accessToken || Date.now() >= session.expiresAt) return;
    const lastChecked = hydratedSpotifyProfileAt.get(sid) || 0;
    const hasCoreProfile = Boolean(
      session.userId &&
        session.displayName &&
        session.product &&
        session.avatarUrl
    );
    if (!force && hasCoreProfile && Date.now() - lastChecked < 15 * 60 * 1000) {
      return;
    }
    if (!force && Date.now() - lastChecked < 60 * 1000 && session.userId) {
      return;
    }
    hydratedSpotifyProfileAt.set(sid, Date.now());
    const meResult = await fetchSpotifyMeProfile(session.accessToken);
    if (!meResult.ok) {
      if (meResult.status === 403) {
        spotifyAccessErrors.set(sid, {
          code: meResult.errorCode,
          message: meResult.message,
          updatedAt: Date.now(),
        });
      }
      return;
    }
    spotifyAccessErrors.delete(sid);
    const me = meResult.profile;
    const updated: SpotifySession = {
      ...session,
      userId: me.userId ?? session.userId,
      displayName: me.displayName ?? session.displayName,
      product: me.product ?? session.product,
      country: me.country ?? session.country,
      avatarUrl: me.avatarUrl ?? session.avatarUrl ?? null,
    };
    await upsertUserSpotifyConnection(sid, updated);
  }

  async function refreshSpotifySessionBySidResult(
    sid: string,
    sessionHint?: SpotifySession | null,
    force = false
  ): Promise<SpotifyRefreshResult> {
    const existingInflight = inflightSpotifyRefreshes.get(sid);
    if (existingInflight) {
      return existingInflight;
    }

    const promise = (async (): Promise<SpotifyRefreshResult> => {
      const latest = (await getUserSpotifyConnection(sid)) || sessionHint || null;
      if (!latest) {
        return {
          ok: false,
          accessToken: null,
          revoked: false,
          transientError: false,
          message: 'Spotify session not found.',
        };
      }

      if (
        !force &&
        latest.accessToken &&
        Date.now() < latest.expiresAt - 90_000
      ) {
        return {
          ok: true,
          accessToken: latest.accessToken,
          revoked: false,
          transientError: false,
        };
      }

      if (!latest.refreshToken) {
        if (latest.accessToken && Date.now() < latest.expiresAt) {
          return {
            ok: true,
            accessToken: latest.accessToken,
            revoked: false,
            transientError: false,
          };
        }
        await deleteUserSpotifyConnection(sid);
        clearSpotifyCachesForUser(sid);
        return {
          ok: false,
          accessToken: null,
          revoked: true,
          transientError: false,
          message: 'Spotify refresh token missing.',
        };
      }

      const cfg = getSpotifyConfig();
      if (!cfg.clientId) {
        return {
          ok: false,
          accessToken: null,
          revoked: false,
          transientError: true,
          message: 'Spotify client configuration unavailable.',
        };
      }

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const params = new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: latest.refreshToken,
            client_id: cfg.clientId,
          });
          const r = await fetch('https://accounts.spotify.com/api/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
            signal: AbortSignal.timeout(8000),
          });

          if (r.ok) {
            const data = (await r.json()) as {
              access_token: string;
              refresh_token?: string;
              expires_in?: number;
              scope?: string;
            };
            const updated: SpotifySession = {
              ...latest,
              accessToken: data.access_token,
              refreshToken: data.refresh_token || latest.refreshToken,
              scope: data.scope || latest.scope,
              expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
            };
            const meResult = await fetchSpotifyMeProfile(updated.accessToken);
            if (meResult.ok) {
              spotifyAccessErrors.delete(sid);
              const me = meResult.profile;
              updated.userId = me.userId ?? updated.userId;
              updated.displayName = me.displayName ?? updated.displayName;
              updated.product = me.product ?? updated.product;
              updated.country = me.country ?? updated.country;
              updated.avatarUrl = me.avatarUrl ?? updated.avatarUrl ?? null;
              hydratedSpotifyProfileAt.set(sid, Date.now());
            } else if (meResult.status === 403) {
              spotifyAccessErrors.set(sid, {
                code: meResult.errorCode,
                message: meResult.message,
                updatedAt: Date.now(),
              });
            }
            await upsertUserSpotifyConnection(sid, updated);
            return {
              ok: true,
              accessToken: updated.accessToken,
              revoked: false,
              transientError: false,
            };
          }

          const errBody = (await r.json().catch(() => null)) as {
            error?: string;
            error_description?: string;
          } | null;
          const errCode = (errBody?.error || '').toLowerCase();
          const isRevoked =
            (r.status === 400 || r.status === 401) &&
            (errCode === 'invalid_grant' ||
              errCode === 'invalid_client' ||
              errCode === 'unauthorized_client');

          if (isRevoked) {
            await deleteUserSpotifyConnection(sid);
            clearSpotifyCachesForUser(sid);
            return {
              ok: false,
              accessToken: null,
              revoked: true,
              transientError: false,
              message:
                errBody?.error_description ||
                'Spotify authorization was revoked. Please reconnect.',
            };
          }

          if (attempt === 0 && (r.status === 429 || r.status >= 500)) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            continue;
          }

          return {
            ok: false,
            accessToken: null,
            revoked: false,
            transientError: true,
            message:
              errBody?.error_description ||
              'Temporary issue communicating with Spotify authentication.',
          };
        } catch {
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            continue;
          }
          return {
            ok: false,
            accessToken: null,
            revoked: false,
            transientError: true,
            message: 'Network timeout refreshing Spotify session.',
          };
        }
      }

      return {
        ok: false,
        accessToken: null,
        revoked: false,
        transientError: true,
      };
    })().finally(() => {
      inflightSpotifyRefreshes.delete(sid);
    });

    inflightSpotifyRefreshes.set(sid, promise);
    return promise;
  }

  async function refreshSpotifySessionBySid(
    sid: string,
    session: SpotifySession,
    force = false
  ): Promise<string | null> {
    const result = await refreshSpotifySessionBySidResult(sid, session, force);
    return result.accessToken;
  }

  async function ensureFreshSpotifyTokenResult(req: Request): Promise<{
    sid: string | null;
    session: SpotifySession | null;
    accessToken: string | null;
    transientError: boolean;
    revoked: boolean;
  }> {
    const { sid, session } = await getSpotifySessionFromReq(req);
    if (!sid || !session) {
      return {
        sid: null,
        session: null,
        accessToken: null,
        transientError: false,
        revoked: false,
      };
    }
    if (session.accessToken && Date.now() < session.expiresAt - 90_000) {
      return {
        sid,
        session,
        accessToken: session.accessToken,
        transientError: false,
        revoked: false,
      };
    }
    const refreshed = await refreshSpotifySessionBySidResult(sid, session);
    return {
      sid,
      session: (await getUserSpotifyConnection(sid)) || session,
      accessToken: refreshed.accessToken,
      transientError: refreshed.transientError,
      revoked: refreshed.revoked,
    };
  }

  async function ensureFreshSpotifyToken(req: Request): Promise<string | null> {
    const res = await ensureFreshSpotifyTokenResult(req);
    return res.accessToken;
  }
  resolveUserSpotifyToken = ensureFreshSpotifyToken;

  app.get('/api/spotify/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const forceProfileRefresh = req.query.refresh === '1';
      const { sid, session } = await getSpotifySessionFromReq(req);
      if (sid && session) {
        if (Date.now() >= session.expiresAt - 90_000) {
          await refreshSpotifySessionBySidResult(sid, session);
        }
        const latest = await getUserSpotifyConnection(sid);
        if (latest) {
          await hydrateSpotifyProfileIfNeeded(sid, latest, forceProfileRefresh);
        }
      }
      res.json(await getSpotifyPublicStatus(req));
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/spotify/auth/url', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        res.status(401).json({
          error: 'AUTH_REQUIRED',
          message: 'Sign in to VYBE before connecting Spotify.',
        });
        return;
      }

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

      const now = Date.now();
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

      await savePendingSpotifyAuth({
        state,
        vybeUserId: authUser.id,
        codeVerifier,
        redirectUri: cfg.redirectUri,
        openerOrigin,
        createdAt: now,
      });

    const scopes = SPOTIFY_REQUIRED_SCOPES.join(' ');
    // Always set show_dialog=true so Spotify never silently auto-approves an existing
    // browser session belonging to another user (e.g. app owner) on shared devices/browsers.
    const authUrl = new URL('https://accounts.spotify.com/authorize');
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', cfg.clientId);
    authUrl.searchParams.set('redirect_uri', cfg.redirectUri);
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('show_dialog', 'true');

      res.json({
        url: authUrl.toString(),
        state,
        callbackOrigin: cfg.redirectOrigin,
        openerOrigin,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  interface SpotifyAuthAttemptOutcome {
    vybeUserId: string;
    status: 'success' | 'error';
    message: string;
    displayName?: string | null;
    createdAt: number;
  }
  const spotifyAuthOutcomes = new Map<string, SpotifyAuthAttemptOutcome>();

  const recordAuthOutcome = (
    state: string,
    vybeUserId: string,
    status: 'success' | 'error',
    message: string,
    displayName?: string | null
  ) => {
    if (!state || !vybeUserId) return;
    const now = Date.now();
    for (const [k, v] of spotifyAuthOutcomes.entries()) {
      if (now - v.createdAt > 5 * 60_000) spotifyAuthOutcomes.delete(k);
    }
    spotifyAuthOutcomes.set(state, {
      vybeUserId,
      status,
      message,
      displayName: displayName ?? null,
      createdAt: now,
    });
  };

  app.get('/api/spotify/auth/check', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'AUTH_REQUIRED' });
      return;
    }
    const state = String(req.query.state || '').trim();
    const outcome = state ? spotifyAuthOutcomes.get(state) : undefined;
    if (!outcome || outcome.vybeUserId !== authUser.id) {
      res.json({ status: 'pending' });
      return;
    }
    spotifyAuthOutcomes.delete(state);
    res.json({
      status: outcome.status,
      message: outcome.message,
      displayName: outcome.displayName,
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

    const pending = state ? await consumePendingSpotifyAuth(state) : null;

    const targetOrigin =
      pending?.openerOrigin &&
      isAllowedAppOrigin(pending.openerOrigin, cfg.redirectOrigin, req)
        ? pending.openerOrigin
        : fallbackTargetOrigin;

    if (errParam) {
      if (pending) {
        recordAuthOutcome(
          state,
          pending.vybeUserId,
          'error',
          `Spotify authorization denied: ${errParam}`
        );
      }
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
        const errMsg = `Spotify token exchange failed: ${safeErrDesc}`;
        recordAuthOutcome(state, pending.vybeUserId, 'error', errMsg);
        res.status(400).send(
          renderOAuthPopupHtml({
            type: 'SPOTIFY_AUTH_ERROR',
            message: errMsg,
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

      const meResult = await fetchSpotifyMeProfile(tokenJson.access_token);
      if (!meResult.ok) {
        if (meResult.status === 403 || meResult.status === 401) {
          clearSpotifyCachesForUser(pending.vybeUserId);
          await deleteUserSpotifyConnection(pending.vybeUserId).catch(() => {});
          spotifyAccessErrors.set(pending.vybeUserId, {
            code: meResult.errorCode,
            message: meResult.message,
            updatedAt: Date.now(),
          });
          recordAuthOutcome(
            state,
            pending.vybeUserId,
            'error',
            meResult.message
          );
          res.status(meResult.status).send(
            renderOAuthPopupHtml({
              type: 'SPOTIFY_AUTH_ERROR',
              message: meResult.message,
              targetOrigin,
            })
          );
          return;
        }
      }

      const me = meResult.ok ? meResult.profile : null;
      const userId = me?.userId;
      const displayName = me?.displayName;
      const product = me?.product;
      const country = me?.country;
      const avatarUrl = me?.avatarUrl ?? null;

      spotifyAccessErrors.delete(pending.vybeUserId);
      clearSpotifyCachesForUser(pending.vybeUserId);
      hydratedSpotifyProfileAt.set(pending.vybeUserId, Date.now());
      await upsertUserSpotifyConnection(
        pending.vybeUserId,
        {
          accessToken: tokenJson.access_token,
          refreshToken: tokenJson.refresh_token,
          expiresAt: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
          scope: tokenJson.scope || '',
          userId,
          displayName,
          product,
          country,
          avatarUrl,
        },
        { replaceProfile: true }
      );

      const now = Date.now();
      for (const [ck, cv] of spotifyClaimCodes.entries()) {
        if (now - cv.createdAt > 60_000) spotifyClaimCodes.delete(ck);
      }
      const claimCode = crypto.randomBytes(24).toString('base64url');
      spotifyClaimCodes.set(claimCode, {
        vybeUserId: pending.vybeUserId,
        openerOrigin: targetOrigin,
        createdAt: now,
      });

      const successMsg = displayName
        ? `Connected to Spotify as ${displayName}. Returning to VYBE...`
        : 'Spotify connected cleanly. Returning to VYBE...';
      recordAuthOutcome(
        state,
        pending.vybeUserId,
        'success',
        successMsg,
        displayName ?? null
      );

      res.send(
        renderOAuthPopupHtml({
          type: 'SPOTIFY_AUTH_SUCCESS',
          message: successMsg,
          targetOrigin,
          claimCode,
        })
      );
    } catch {
      recordAuthOutcome(
        state,
        pending.vybeUserId,
        'error',
        'Network error completing Spotify authorization.'
      );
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

  // One-time claim verification bound to authenticated VYBE user
  app.post('/api/spotify/claim', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const cfg = getSpotifyConfig();
      if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Sign in required.' });
        return;
      }

      const body = (req.body || {}) as { claimCode?: unknown };
      const claimCode = typeof body.claimCode === 'string' ? body.claimCode.trim() : '';
      const entry = claimCode ? spotifyClaimCodes.get(claimCode) : undefined;
      if (claimCode) spotifyClaimCodes.delete(claimCode);

      if (entry && (entry.vybeUserId !== authUser.id || Date.now() - entry.createdAt > 60_000)) {
        res.status(403).json({
          error: 'INVALID_CLAIM_CODE',
          message: 'Spotify session claim code expired or belongs to another account.',
        });
        return;
      }

      const session = await getUserSpotifyConnection(authUser.id);
      if (!session) {
        res.status(404).json({
          error: 'SESSION_NOT_FOUND',
          message: 'Spotify session no longer active.',
        });
        return;
      }

      res.json({
        ok: true,
        status: getSpotifyPublicStatusForSession(session, authUser.id),
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/refresh', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const cfg = getSpotifyConfig();
      if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const { sid, session } = await getSpotifySessionFromReq(req);
      if (!sid || !session) {
        res.status(401).json({
          error: 'SPOTIFY_UNAUTHENTICATED',
          message: 'No active Spotify session to refresh.',
        });
        return;
      }
      const refreshResult = await refreshSpotifySessionBySidResult(
        sid,
        session,
        true
      );
      if (!refreshResult.ok) {
        if (refreshResult.transientError) {
          res.status(503).json({
            error: 'SPOTIFY_TEMP_UNAVAILABLE',
            retryable: true,
            message:
              refreshResult.message ||
              'Temporary Spotify error while refreshing session.',
          });
          return;
        }
        res.status(401).json({
          error: 'SPOTIFY_UNAUTHENTICATED',
          message:
            refreshResult.message ||
            'Spotify session expired or revoked. Please reconnect.',
        });
        return;
      }
      res.json({ ok: true, status: await getSpotifyPublicStatus(req) });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/disconnect', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const cfg = getSpotifyConfig();
      if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const { sid } = await getSpotifySessionFromReq(req);
      if (sid) {
        clearSpotifyCachesForUser(sid);
        hydratedSpotifyProfileAt.delete(sid);
        spotifyAccessErrors.delete(sid);
        await deleteUserSpotifyConnection(sid);
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/spotify/token', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    if (tokenRes.transientError) {
      res.status(503).json({
        error: 'SPOTIFY_TEMP_UNAVAILABLE',
        retryable: true,
        message: 'Temporary error refreshing Spotify access token.',
      });
      return;
    }
    if (!tokenRes.accessToken) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Spotify session is not connected.',
      });
      return;
    }
    res.json({
      accessToken: tokenRes.accessToken,
      expiresAt: tokenRes.session?.expiresAt || Date.now() + 3600_000,
    });
  });

  async function fetchSpotifyWithAuth<T>(
    req: Request,
    url: string,
    options: {
      method?: 'GET' | 'PUT' | 'DELETE' | 'POST';
      body?: string;
      contentType?: string;
      timeoutMs?: number;
      allowEmpty?: boolean;
    } = {}
  ): Promise<T> {
    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    const { sid, session } = tokenRes;
    let token = tokenRes.accessToken;

    if (tokenRes.transientError) {
      throw new HttpError(
        503,
        'SPOTIFY_TEMP_UNAVAILABLE',
        'Spotify is temporarily unreachable. Your connection remains active.',
        true
      );
    }
    if (!sid || !session || !token) {
      throw new HttpError(
        401,
        'SPOTIFY_UNAUTHENTICATED',
        'Connect your Spotify account to browse and play music.'
      );
    }

    const method = options.method || 'GET';
    const timeoutMs = options.timeoutMs ?? 8000;

    const doFetch = (bearer: string) =>
      fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${bearer}`,
          ...(options.body
            ? { 'Content-Type': options.contentType || 'application/json' }
            : {}),
        },
        ...(options.body ? { body: options.body } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });

    let r = await doFetch(token);

    if (r.status === 401 && session.refreshToken) {
      const refreshed = await refreshSpotifySessionBySidResult(sid, session, true);
      if (refreshed.ok && refreshed.accessToken) {
        token = refreshed.accessToken;
        r = await doFetch(token);
      } else if (refreshed.transientError) {
        throw new HttpError(
          503,
          'SPOTIFY_TEMP_UNAVAILABLE',
          'Spotify is temporarily unreachable while refreshing access. Your session stays connected.',
          true
        );
      } else if (refreshed.revoked) {
        throw new HttpError(
          401,
          'SPOTIFY_UNAUTHENTICATED',
          refreshed.message ||
            'Spotify session expired or was revoked. Please reconnect.'
        );
      }
    }

    if (r.status === 401) {
      if (!session.refreshToken) {
        await deleteUserSpotifyConnection(sid);
        clearSpotifyCachesForUser(sid);
      }
      throw new HttpError(
        401,
        'SPOTIFY_UNAUTHENTICATED',
        'Spotify session expired. Please reconnect your Spotify account.'
      );
    }

    if (r.status === 429) {
      const retryAfterRaw = Number(r.headers.get('retry-after') || '0');
      const retryAfterSec = Number.isFinite(retryAfterRaw) ? retryAfterRaw : 2;
      if (retryAfterSec >= 0 && retryAfterSec <= 3) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(400, retryAfterSec * 1000 + 120))
        );
        r = await doFetch(token);
      } else {
        throw new HttpError(
          429,
          'SPOTIFY_RATE_LIMITED',
          `Spotify API rate limit reached. Try again in ${Math.ceil(retryAfterSec)}s.`,
          true,
          Math.ceil(retryAfterSec)
        );
      }
    }

    if (r.status >= 500 && r.status < 600) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      r = await doFetch(token);
    }

    if (r.status === 403) {
      const errText = await r.text().catch(() => '');
      const classified = classifySpotifyHttpError(403, errText, url);
      if (classified.errorCode === 'SPOTIFY_DEV_MODE_RESTRICTED') {
        spotifyAccessErrors.set(sid, {
          code: classified.errorCode,
          message: classified.message,
          updatedAt: Date.now(),
        });
      }
      throw new HttpError(
        403,
        classified.errorCode,
        classified.message,
        false
      );
    }

    if (!r.ok) {
      const retrySec =
        r.status === 429
          ? Math.max(1, Math.ceil(Number(r.headers.get('retry-after') || '3')))
          : undefined;
      throw new HttpError(
        r.status,
        r.status === 429 ? 'SPOTIFY_RATE_LIMITED' : 'SPOTIFY_API_ERROR',
        r.status === 429
          ? 'Spotify API rate limit reached. Try again shortly.'
          : 'Spotify catalog request failed.',
        r.status === 429 || r.status >= 500,
        retrySec
      );
    }

    if (options.allowEmpty || r.status === 204) {
      return undefined as T;
    }

    const text = await r.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  interface SpotifyApiImage {
    url?: string;
    width?: number | null;
    height?: number | null;
  }
  interface SpotifyApiArtist {
    id?: string;
    name?: string;
    genres?: string[];
    popularity?: number;
    followers?: { total?: number };
    images?: SpotifyApiImage[];
    external_urls?: { spotify?: string };
  }
  interface SpotifyApiAlbum {
    id?: string;
    name?: string;
    album_type?: string;
    album_group?: string;
    release_date?: string;
    total_tracks?: number;
    label?: string;
    copyrights?: Array<{ text?: string; type?: string }>;
    images?: SpotifyApiImage[];
    artists?: SpotifyApiArtist[];
    external_urls?: { spotify?: string };
  }
  interface SpotifyApiTrack {
    id?: string;
    type?: string;
    name?: string;
    uri?: string;
    duration_ms?: number;
    disc_number?: number;
    track_number?: number;
    explicit?: boolean;
    popularity?: number;
    preview_url?: string | null;
    is_playable?: boolean;
    external_urls?: { spotify?: string };
    external_ids?: { isrc?: string };
    artists?: SpotifyApiArtist[];
    album?: SpotifyApiAlbum;
  }
  interface SpotifyApiPlaylist {
    id?: string;
    name?: string;
    description?: string;
    collaborative?: boolean;
    public?: boolean | null;
    snapshot_id?: string;
    images?: SpotifyApiImage[];
    owner?: { display_name?: string; id?: string };
    tracks?: { total?: number; next?: string | null };
    external_urls?: { spotify?: string };
  }

  async function ensureSessionUserId(
    req: Request,
    sid: string | null,
    session: SpotifySession | null
  ): Promise<string | null> {
    if (!sid || !session) return null;
    if (session.userId) return session.userId;
    try {
      const me = await fetchSpotifyWithAuth<{
        id?: string;
        display_name?: string;
        product?: string;
        country?: string;
      }>(req, 'https://api.spotify.com/v1/me');
      if (me?.id) {
        session.userId = me.id;
        if (me.display_name) session.displayName = me.display_name;
        if (me.product) session.product = me.product;
        if (me.country) session.country = me.country;
        await upsertUserSpotifyConnection(sid, session);
        return me.id;
      }
    } catch {
      // Optional user id hydration
    }
    return null;
  }

  function pickBestSpotifyImage(images?: SpotifyApiImage[] | null): string {
    if (!images || images.length === 0) return '';
    const valid = images.filter((img) => Boolean(img?.url));
    if (valid.length === 0) return '';
    const sorted = [...valid].sort((a, b) => (b.width || 0) - (a.width || 0));
    return sorted[0]?.url || valid[0]?.url || '';
  }

  function stripSpotifyPrefix(rawId: string, prefix: string): string {
    const trimmed = rawId.trim();
    return trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed;
  }

  function formatAlbumPrimaryType(
    albumType?: string
  ): 'Album' | 'Single' | 'EP' | 'Compilation' {
    const t = (albumType || '').toLowerCase();
    if (t === 'single') return 'Single';
    if (t === 'ep') return 'EP';
    if (t === 'compilation') return 'Compilation';
    return 'Album';
  }

  function cleanHtmlEntities(input: string): string {
    return input
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
  }

  function mapSpotifyArtistSummary(a: SpotifyApiArtist) {
    return {
      id: `sp-art-${a.id}`,
      spotifyId: a.id || '',
      name: a.name || 'Artist',
      artwork: pickBestSpotifyImage(a.images),
      genres: (a.genres || []).slice(0, 4),
      followers: typeof a.followers?.total === 'number' ? a.followers.total : null,
      externalUrl: a.external_urls?.spotify || null,
    };
  }

  function mapSpotifyAlbumSummary(alb: SpotifyApiAlbum) {
    const artists = (alb.artists || [])
      .filter((a) => Boolean(a?.name))
      .map((a) => ({
        id: a.id ? `sp-art-${a.id}` : '',
        spotifyId: a.id || '',
        name: a.name || '',
      }));
    return {
      id: `sp-alb-${alb.id}`,
      spotifyId: alb.id || '',
      title: alb.name || 'Spotify Release',
      artistId: artists[0]?.id || '',
      artistName: artists[0]?.name || 'Artist',
      artists,
      primaryType: formatAlbumPrimaryType(alb.album_type),
      albumGroup: alb.album_group || alb.album_type || 'album',
      releaseDate: alb.release_date || '',
      artwork: pickBestSpotifyImage(alb.images),
      totalTracks: alb.total_tracks || 0,
      externalUrl: alb.external_urls?.spotify || null,
    };
  }

  function mapSpotifyPlaylistSummary(
    pl: SpotifyApiPlaylist,
    currentUserId?: string | null
  ) {
    const ownerId = pl.owner?.id || undefined;
    const collaborative = Boolean(pl.collaborative);
    const canEdit = Boolean(
      currentUserId && ((ownerId && ownerId === currentUserId) || collaborative)
    );
    return {
      id: `sp-pl-${pl.id}`,
      spotifyId: pl.id || '',
      title: pl.name || 'Spotify Playlist',
      ownerName: pl.owner?.display_name || 'Spotify',
      ownerId,
      collaborative,
      public: typeof pl.public === 'boolean' ? pl.public : null,
      canEdit,
      snapshotId: pl.snapshot_id || undefined,
      description: cleanHtmlEntities(pl.description || ''),
      artwork: pickBestSpotifyImage(pl.images),
      trackCount: pl.tracks?.total ?? 0,
      externalUrl: pl.external_urls?.spotify || null,
    };
  }

  function mapSpotifyTrack(
    t: SpotifyApiTrack,
    albumFallback?: SpotifyApiAlbum,
    playedAt?: string,
    addedAt?: string
  ) {
    const rawArtists = (t.artists || []).filter((a) => Boolean(a?.name));
    const artists = rawArtists.map((a) => ({
      id: a.id ? `sp-art-${a.id}` : '',
      spotifyId: a.id || '',
      name: a.name || 'Artist',
    }));
    const primaryArtist = artists[0]?.name || 'Unknown Artist';
    const featuredArtists = artists.slice(1).map((a) => a.name);
    const albumObj = t.album || albumFallback;
    const artwork = pickBestSpotifyImage(
      albumObj?.images?.length ? albumObj.images : albumFallback?.images
    );
    return {
      id: `sp-trk-${t.id}`,
      sourceType: 'spotify' as const,
      spotifyId: t.id || '',
      spotifyUri: t.uri || (t.id ? `spotify:track:${t.id}` : ''),
      isPlayable: t.is_playable !== false,
      explicit: Boolean(t.explicit),
      previewUrl: t.preview_url || null,
      externalUrl: t.external_urls?.spotify || null,
      title: t.name || 'Untitled Track',
      artistId: artists[0]?.id || '',
      artistName: primaryArtist,
      artists,
      featuredArtists,
      albumId: albumObj?.id ? `sp-alb-${albumObj.id}` : '',
      albumTitle: albumObj?.name || 'Spotify Release',
      ...(typeof albumObj?.total_tracks === 'number' && albumObj.total_tracks > 0
        ? { albumTotalTracks: albumObj.total_tracks }
        : {}),
      releaseType: albumObj?.album_type || undefined,
      releaseDate: albumObj?.release_date || undefined,
      discNumber: t.disc_number || 1,
      trackNumber: t.track_number || 1,
      duration: t.duration_ms ? Math.round(t.duration_ms / 1000) : 0,
      artwork,
      officialArtwork: artwork || null,
      genre: 'Spotify',
      sourceLabel: 'Spotify',
      isOfficialHint: true,
      resolutionStatus: 'resolved' as const,
      metadataStatus: 'verified' as const,
      lyrics: null,
      ...(t.external_ids?.isrc ? { isrc: t.external_ids.isrc } : {}),
      ...(addedAt ? { addedAt } : {}),
      ...(playedAt ? { playedAt } : {}),
      ...(typeof t.popularity === 'number' ? { popularity: t.popularity } : {}),
    };
  }

  function scoreSearchEntity(query: string, primaryText: string, secondaryText = '', popularity = 0): number {
    const qNorm = normalizeCompare(query);
    const pNorm = normalizeCompare(primaryText);
    if (!pNorm) return 0;
    let score = 0;
    if (pNorm === qNorm) score += 120;
    else if (pNorm.startsWith(qNorm)) score += 80;
    else if (pNorm.includes(qNorm)) score += 55;
    else score += tokenSimilarity(qNorm, pNorm) * 65;

    if (secondaryText) {
      const sNorm = normalizeCompare(secondaryText);
      if (sNorm && qNorm.includes(sNorm)) score += 28;
      else if (sNorm) score += tokenSimilarity(qNorm, sNorm) * 20;
    }

    score += Math.min(25, (popularity || 0) * 0.25);
    return score;
  }

  function deduplicateSpotifyAlbums(rawAlbums: SpotifyApiAlbum[]): SpotifyApiAlbum[] {
    const seen = new Map<string, SpotifyApiAlbum>();
    const editionNoiseReplaceRegex =
      /(?:\s*[\(\[]\s*(?:deluxe|expanded|complete|super\s*deluxe|anniversary|collector'?s|bonus\s*track|special|platinum|remaster(?:ed)?|clean|explicit|edition|version)[^)\]]*[\)\]]|\s+[-–—]\s*(?:\d{4}\s*)?(?:remaster(?:ed)?|deluxe|expanded|anniversary|special|bonus\s*track)(?:\s+(?:edition|version))?.*)$/gi;
    const editionNoiseTestRegex =
      /(?:[\(\[]\s*(?:deluxe|expanded|complete|super\s*deluxe|anniversary|collector'?s|bonus\s*track|special|platinum|remaster(?:ed)?|clean|explicit|edition|version)[^)\]]*[\)\]]|\s+[-–—]\s*(?:\d{4}\s*)?(?:remaster(?:ed)?|deluxe|expanded|anniversary|special|bonus\s*track)(?:\s+(?:edition|version))?.*)$/i;

    for (const alb of rawAlbums) {
      if (!alb.id || !alb.name) continue;
      const baseTitle = normalizeCompare(alb.name.replace(editionNoiseReplaceRegex, ''));
      const year = (alb.release_date || '').slice(0, 4);
      const key = `${alb.album_group || alb.album_type || 'alb'}:${baseTitle || normalizeCompare(alb.name)}:${year}`;
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, alb);
        continue;
      }
      // Prefer the canonical non-deluxe/non-clean edition or the one with higher track count
      const existingHasNoise = editionNoiseTestRegex.test(existing.name || '');
      const currHasNoise = editionNoiseTestRegex.test(alb.name);
      if (existingHasNoise && !currHasNoise) {
        seen.set(key, alb);
      } else if (existingHasNoise === currHasNoise && (alb.total_tracks || 0) > (existing.total_tracks || 0)) {
        seen.set(key, alb);
      }
    }
    return Array.from(seen.values());
  }

  vyboSpotifyGatewayRef = {
    async isConnected(req) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      return Boolean(tokenRes.sid && tokenRes.session && tokenRes.accessToken && !tokenRes.transientError);
    },
    async searchTracks(req, opts) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) return [];
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'from_token';
      const limit = Math.max(1, Math.min(50, Math.round(opts.limit || 25)));
      const offset = Math.max(0, Math.min(200, Math.round(opts.offset || 0)));
      const spUrl = new URL('https://api.spotify.com/v1/search');
      spUrl.searchParams.set('q', opts.query.slice(0, 140));
      spUrl.searchParams.set('type', 'track');
      spUrl.searchParams.set('limit', String(limit));
      spUrl.searchParams.set('market', market);
      if (offset > 0) spUrl.searchParams.set('offset', String(offset));
      const data = await fetchSpotifyWithAuth<{
        tracks?: { items?: (SpotifyApiTrack | null)[] };
      }>(req, spUrl.toString());
      return (data.tracks?.items || [])
        .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
        .map((t) => mapSpotifyTrack(t));
    },
    async searchArtists(req, query, limit = 8) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) return [];
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'from_token';
      const spUrl = new URL('https://api.spotify.com/v1/search');
      spUrl.searchParams.set('q', query.slice(0, 120));
      spUrl.searchParams.set('type', 'artist');
      spUrl.searchParams.set('limit', String(Math.max(1, Math.min(20, limit))));
      spUrl.searchParams.set('market', market);
      const data = await fetchSpotifyWithAuth<{
        artists?: { items?: (SpotifyApiArtist | null)[] };
      }>(req, spUrl.toString());
      return (data.artists?.items || [])
        .filter((a): a is SpotifyApiArtist => Boolean(a && a.id && a.name))
        .map(mapSpotifyArtistSummary);
    },
    async searchAlbums(req, query, limit = 10) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) return [];
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'from_token';
      const spUrl = new URL('https://api.spotify.com/v1/search');
      spUrl.searchParams.set('q', query.slice(0, 120));
      spUrl.searchParams.set('type', 'album');
      spUrl.searchParams.set('limit', String(Math.max(1, Math.min(20, limit))));
      spUrl.searchParams.set('market', market);
      const data = await fetchSpotifyWithAuth<{
        albums?: { items?: (SpotifyApiAlbum | null)[] };
      }>(req, spUrl.toString());
      return deduplicateSpotifyAlbums(
        (data.albums?.items || []).filter(
          (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
        )
      ).map(mapSpotifyAlbumSummary);
    },
    async getArtistCatalogTracks(req, artistId, opts = {}) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) {
        return { artist: null, tracks: [], albums: [] };
      }
      const id = stripSpotifyPrefix(artistId, 'sp-art-');
      if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
        return { artist: null, tracks: [], albums: [] };
      }
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'US';
      const [artistRes, topTracksRes, albumsRes] = await Promise.all([
        fetchSpotifyWithAuth<SpotifyApiArtist>(
          req,
          `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}`
        ).catch(() => null),
        fetchSpotifyWithAuth<{ tracks?: (SpotifyApiTrack | null)[] }>(
          req,
          `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/top-tracks?market=${market}`
        ).catch(() => null),
        fetchSpotifyWithAuth<{ items?: (SpotifyApiAlbum | null)[] }>(
          req,
          `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=album,single&limit=15&market=${market}`
        ).catch(() => null),
      ]);
      const albums = deduplicateSpotifyAlbums(
        (albumsRes?.items || []).filter(
          (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
        )
      ).map(mapSpotifyAlbumSummary);
      const tracks: Track[] = (topTracksRes?.tracks || [])
        .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
        .map((t) => mapSpotifyTrack(t));

      // Optionally pull tracks from up to 4 top albums when deeper discography filtering is needed
      if ((opts.limit || 20) > 10 && albums.length > 0) {
        const albumSubset = albums.slice(0, 4);
        const albumIds = albumSubset.map((a) => a.spotifyId).filter(Boolean);
        if (albumIds.length > 0) {
          const fullAlbums = await fetchSpotifyWithAuth<{
            albums?: Array<
              (SpotifyApiAlbum & { tracks?: { items?: (SpotifyApiTrack | null)[] } }) | null
            >;
          }>(
            req,
            `https://api.spotify.com/v1/albums?ids=${encodeURIComponent(albumIds.join(','))}&market=${market}`
          ).catch(() => null);
          const seenIds = new Set(tracks.map((t) => t.id));
          for (const alb of fullAlbums?.albums || []) {
            if (!alb) continue;
            for (const tr of alb.tracks?.items || []) {
              if (!tr?.id || !tr.name) continue;
              const mapped = mapSpotifyTrack(tr, alb);
              if (!seenIds.has(mapped.id)) {
                seenIds.add(mapped.id);
                tracks.push(mapped);
              }
            }
          }
        }
      }
      return {
        artist: artistRes ? mapSpotifyArtistSummary(artistRes) : null,
        tracks: tracks.slice(0, Math.max(10, Math.min(80, opts.limit || 40))),
        albums,
      };
    },
    async getAlbumTracks(req, albumId) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) {
        return { album: null, tracks: [] };
      }
      const id = stripSpotifyPrefix(albumId, 'sp-alb-');
      if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return { album: null, tracks: [] };
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'US';
      const alb = await fetchSpotifyWithAuth<
        SpotifyApiAlbum & {
          tracks?: { items?: (SpotifyApiTrack | null)[]; next?: string | null };
        }
      >(req, `https://api.spotify.com/v1/albums/${encodeURIComponent(id)}?market=${market}`);
      const rawTracks = (alb.tracks?.items || []).filter(
        (t): t is SpotifyApiTrack => Boolean(t && t.id && t.name)
      );
      return {
        album: mapSpotifyAlbumSummary(alb),
        tracks: rawTracks.map((t) => mapSpotifyTrack(t, alb)),
      };
    },
    async getUserLibrary(req) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) {
        return {
          savedTracks: [],
          topTracks: [],
          topArtists: [],
          recentlyPlayed: [],
          playlists: [],
        };
      }
      const scopeSet = getSessionScopeSet(tokenRes.session);
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'US';
      const [savedRes, topTracksRes, topArtistsRes, recentRes, playlistsRes] =
        await Promise.all([
          scopeSet.has('user-library-read')
            ? fetchSpotifyWithAuth<{
                items?: Array<{ added_at?: string; track?: SpotifyApiTrack | null }>;
              }>(
                req,
                `https://api.spotify.com/v1/me/tracks?limit=50&market=${market}`
              ).catch(() => null)
            : Promise.resolve(null),
          scopeSet.has('user-top-read')
            ? fetchSpotifyWithAuth<{ items?: (SpotifyApiTrack | null)[] }>(
                req,
                'https://api.spotify.com/v1/me/top/tracks?limit=30&time_range=medium_term'
              ).catch(() => null)
            : Promise.resolve(null),
          scopeSet.has('user-top-read')
            ? fetchSpotifyWithAuth<{ items?: (SpotifyApiArtist | null)[] }>(
                req,
                'https://api.spotify.com/v1/me/top/artists?limit=16&time_range=medium_term'
              ).catch(() => null)
            : Promise.resolve(null),
          scopeSet.has('user-read-recently-played')
            ? fetchSpotifyWithAuth<{
                items?: Array<{ played_at?: string; track?: SpotifyApiTrack | null }>;
              }>(req, 'https://api.spotify.com/v1/me/player/recently-played?limit=30').catch(
                () => null
              )
            : Promise.resolve(null),
          scopeSet.has('playlist-read-private') ||
          scopeSet.has('playlist-read-collaborative')
            ? fetchSpotifyWithAuth<{ items?: (SpotifyApiPlaylist | null)[] }>(
                req,
                'https://api.spotify.com/v1/me/playlists?limit=30'
              ).catch(() => null)
            : Promise.resolve(null),
        ]);
      return {
        savedTracks: (savedRes?.items || [])
          .filter((i): i is { added_at?: string; track: SpotifyApiTrack } =>
            Boolean(i?.track?.id && i.track.name)
          )
          .map((i) => mapSpotifyTrack(i.track, undefined, undefined, i.added_at)),
        topTracks: (topTracksRes?.items || [])
          .filter((t): t is SpotifyApiTrack => Boolean(t?.id && t.name))
          .map((t) => mapSpotifyTrack(t)),
        topArtists: (topArtistsRes?.items || [])
          .filter((a): a is SpotifyApiArtist => Boolean(a?.id && a.name))
          .map(mapSpotifyArtistSummary),
        recentlyPlayed: (recentRes?.items || [])
          .filter((i): i is { played_at?: string; track: SpotifyApiTrack } =>
            Boolean(i?.track?.id && i.track.name)
          )
          .map((i) => mapSpotifyTrack(i.track, undefined, i.played_at)),
        playlists: (playlistsRes?.items || [])
          .filter((pl): pl is SpotifyApiPlaylist => Boolean(pl?.id && pl.name))
          .map((pl) => mapSpotifyPlaylistSummary(pl, tokenRes.session!.userId)),
      };
    },
    async getPlaylist(req, playlistId) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) return null;
      const id = stripSpotifyPrefix(playlistId, 'sp-pl-');
      if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return null;
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'US';
      const currentUserId = await ensureSessionUserId(req, tokenRes.sid, tokenRes.session);
      const pl = await fetchSpotifyWithAuth<
        SpotifyApiPlaylist & {
          tracks?: {
            total?: number;
            items?: Array<{ added_at?: string | null; track?: SpotifyApiTrack | null } | null>;
          };
        }
      >(req, `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}?market=${market}`);
      const tracks = (pl.tracks?.items || [])
        .map((e) => (e?.track?.id && e.track.name && e.track.type !== 'episode' ? mapSpotifyTrack(e.track, undefined, undefined, e.added_at || undefined) : null))
        .filter((t): t is ReturnType<typeof mapSpotifyTrack> => Boolean(t));
      const canEdit = Boolean(
        currentUserId && ((pl.owner?.id && pl.owner.id === currentUserId) || pl.collaborative)
      );
      return {
        id: `sp-pl-${pl.id || id}`,
        spotifyId: pl.id || id,
        title: pl.name || 'Spotify Playlist',
        ownerName: pl.owner?.display_name || 'Spotify',
        ownerId: pl.owner?.id || undefined,
        canEdit,
        snapshotId: pl.snapshot_id || undefined,
        artwork: pickBestSpotifyImage(pl.images) || tracks[0]?.artwork || '',
        totalTracks: pl.tracks?.total ?? tracks.length,
        tracks,
      };
    },
    async createPlaylist(req, name, description = '', isPublic = false) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      if (!tokenRes.sid || !tokenRes.session || !tokenRes.accessToken) {
        throw new Error('Spotify session is not connected.');
      }
      const scopeSet = getSessionScopeSet(tokenRes.session);
      if (!scopeSet.has('playlist-modify-public') && !scopeSet.has('playlist-modify-private')) {
        throw new Error('Spotify playlist write scope is missing.');
      }
      const userId = await ensureSessionUserId(req, tokenRes.sid, tokenRes.session);
      const targetUrl = userId
        ? `https://api.spotify.com/v1/users/${encodeURIComponent(userId)}/playlists`
        : 'https://api.spotify.com/v1/me/playlists';
      const created = await fetchSpotifyWithAuth<SpotifyApiPlaylist>(req, targetUrl, {
        method: 'POST',
        body: JSON.stringify({ name, description, public: isPublic }),
      });
      deleteCachedByPrefix(`sp:home:${tokenRes.sid}`);
      return mapSpotifyPlaylistSummary(created, userId);
    },
    async addTracksToPlaylist(req, playlistId, uris) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      const id = stripSpotifyPrefix(playlistId, 'sp-pl-');
      const result = await fetchSpotifyWithAuth<{ snapshot_id?: string }>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/tracks`,
        {
          method: 'POST',
          body: JSON.stringify({ uris: uris.slice(0, 100) }),
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (tokenRes.sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${tokenRes.sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${tokenRes.sid}`);
      }
      return { snapshotId: result?.snapshot_id || null };
    },
    async removeTracksFromPlaylist(req, playlistId, uris) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      const id = stripSpotifyPrefix(playlistId, 'sp-pl-');
      const result = await fetchSpotifyWithAuth<{ snapshot_id?: string }>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/tracks`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            tracks: uris.slice(0, 100).map((uri) => ({ uri })),
          }),
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (tokenRes.sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${tokenRes.sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${tokenRes.sid}`);
      }
      return { snapshotId: result?.snapshot_id || null };
    },
    async updatePlaylistDetails(req, playlistId, patch) {
      const tokenRes = await ensureFreshSpotifyTokenResult(req);
      const id = stripSpotifyPrefix(playlistId, 'sp-pl-');
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(patch),
          allowEmpty: true,
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (tokenRes.sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${tokenRes.sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${tokenRes.sid}`);
      }
    },
  };

  // Dynamic Personalized Spotify Home Feed
  app.get('/api/spotify/home', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    if (tokenRes.transientError) {
      res.status(503).json({
        error: 'SPOTIFY_TEMP_UNAVAILABLE',
        retryable: true,
        message: 'Spotify is temporarily unreachable. Please retry.',
      });
      return;
    }
    const { sid, session, accessToken: token } = tokenRes;
    if (!sid || !session || !token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect a Spotify account to load your personalized home feed.',
      });
      return;
    }

    const statusInfo = getSpotifyPublicStatusForSession(session, sid);
    const scopeSet = getSessionScopeSet(session);
    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    const forceRefresh = req.query.refresh === '1';
    const spAccountKey = session.userId || 'sp';
    const cacheKey = `sp:home:${sid}:${spAccountKey}:${market}`;
    if (forceRefresh) deleteCachedByPrefix(`sp:home:${sid}`);

    try {
      const payload = await cachedFetch(
        cacheKey,
        2 * 60 * 1000,
        async () => {
          await ensureSessionUserId(req, sid, session);

          const [
            recentRes,
            playlistsRes,
            topArtistsRes,
            topTracksRes,
            savedAlbumsRes,
            newReleasesRes,
          ] = await Promise.all([
            scopeSet.has('user-read-recently-played')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null; played_at?: string }>;
                }>(req, 'https://api.spotify.com/v1/me/player/recently-played?limit=15').catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('playlist-read-private') ||
            scopeSet.has('playlist-read-collaborative')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiPlaylist | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/playlists?limit=30'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiArtist | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/artists?limit=12&time_range=medium_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiTrack | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/tracks?limit=15&time_range=medium_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-library-read')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ album?: SpotifyApiAlbum | null }>;
                }>(req, `https://api.spotify.com/v1/me/albums?limit=12&market=${market}`).catch(
                  () => null
                )
              : Promise.resolve(null),
            fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/browse/new-releases?limit=12&country=${market}`
            ).catch(() => null),
          ]);

          const seenRecent = new Set<string>();
          const recentlyPlayed = (recentRes?.items || [])
            .filter(
              (
                item
              ): item is { track: SpotifyApiTrack; played_at?: string } =>
                Boolean(item?.track && item.track.id && item.track.name)
            )
            .filter((item) => {
              const tid = item.track.id!;
              if (seenRecent.has(tid)) return false;
              seenRecent.add(tid);
              return true;
            })
            .map((item) => mapSpotifyTrack(item.track, undefined, item.played_at));

          const playlists = (playlistsRes?.items || [])
            .filter((pl): pl is SpotifyApiPlaylist => Boolean(pl && pl.id && pl.name))
            .map((pl) => mapSpotifyPlaylistSummary(pl, session.userId));

          const topArtists = (topArtistsRes?.items || [])
            .filter((a): a is SpotifyApiArtist => Boolean(a && a.id && a.name))
            .map(mapSpotifyArtistSummary);

          const topTracks = (topTracksRes?.items || [])
            .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
            .map((t) => mapSpotifyTrack(t));

          const savedAlbums = (savedAlbumsRes?.items || [])
            .map((entry) => entry?.album)
            .filter((alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name))
            .map(mapSpotifyAlbumSummary);

          let newReleases = (newReleasesRes?.albums?.items || [])
            .filter((alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name))
            .map(mapSpotifyAlbumSummary);

          // Graceful fallback if browse/new-releases is restricted on a dev-mode Client ID
          if (newReleases.length === 0) {
            const fallbackNew = await fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/search?q=${encodeURIComponent('tag:new')}&type=album&limit=10&market=${market}`
            ).catch(() => null);
            newReleases = (fallbackNew?.albums?.items || [])
              .filter((alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name))
              .map(mapSpotifyAlbumSummary);
          }

          if (
            recentlyPlayed.length === 0 &&
            playlists.length === 0 &&
            topArtists.length === 0 &&
            topTracks.length === 0 &&
            savedAlbums.length === 0 &&
            newReleases.length === 0
          ) {
            const accessErr = spotifyAccessErrors.get(sid);
            if (accessErr) {
              throw new HttpError(403, accessErr.code, accessErr.message, false);
            }
          }

          return {
            recentlyPlayed,
            playlists,
            topArtists,
            topTracks,
            savedAlbums,
            newReleases,
            needsScopeReconnect: statusInfo.needsScopeReconnect,
            grantedScopes: statusInfo.grantedScopes,
          };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Dedicated Personalized Discovery Endpoint (uses ONLY supported Spotify Web APIs)
  app.get('/api/spotify/discover', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    if (tokenRes.transientError) {
      res.status(503).json({
        error: 'SPOTIFY_TEMP_UNAVAILABLE',
        retryable: true,
        message: 'Spotify is temporarily unreachable. Please retry.',
      });
      return;
    }
    const { sid, session, accessToken: token } = tokenRes;
    if (!sid || !session || !token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect Spotify to unlock personalized music discovery.',
      });
      return;
    }

    const scopeSet = getSessionScopeSet(session);
    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    const forceRefresh = req.query.refresh === '1';
    const spAccountKey = session.userId || 'sp';
    const rotationBucket = forceRefresh
      ? Math.floor(Date.now() / 1000)
      : Math.floor(Date.now() / (4 * 60 * 1000));
    const cacheKey = `sp:discover:${sid}:${spAccountKey}:${market}`;
    if (forceRefresh) deleteCachedByPrefix(`sp:discover:${sid}`);

    try {
      const payload = await cachedFetch(
        cacheKey,
        3 * 60 * 1000,
        async () => {
          await ensureSessionUserId(req, sid, session);

          const [
            topArtistsRes,
            topTracksRes,
            followedRes,
            recentRes,
            savedTracksRes,
            savedAlbumsRes,
            newReleasesRes,
          ] = await Promise.all([
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiArtist | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/artists?limit=16&time_range=medium_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-top-read')
              ? fetchSpotifyWithAuth<{ items?: (SpotifyApiTrack | null)[] }>(
                  req,
                  'https://api.spotify.com/v1/me/top/tracks?limit=20&time_range=short_term'
                ).catch(() => null)
              : Promise.resolve(null),
            scopeSet.has('user-follow-read')
              ? fetchSpotifyWithAuth<{
                  artists?: { items?: (SpotifyApiArtist | null)[] };
                }>(req, 'https://api.spotify.com/v1/me/following?type=artist&limit=16').catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-read-recently-played')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null }>;
                }>(req, 'https://api.spotify.com/v1/me/player/recently-played?limit=25').catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-library-read')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null }>;
                }>(req, `https://api.spotify.com/v1/me/tracks?limit=50&market=${market}`).catch(
                  () => null
                )
              : Promise.resolve(null),
            scopeSet.has('user-library-read')
              ? fetchSpotifyWithAuth<{
                  items?: Array<{ album?: SpotifyApiAlbum | null }>;
                }>(req, `https://api.spotify.com/v1/me/albums?limit=30&market=${market}`).catch(
                  () => null
                )
              : Promise.resolve(null),
            fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/browse/new-releases?limit=18&country=${market}`
            ).catch(() => null),
          ]);

          const savedTrackIds = new Set<string>(
            (savedTracksRes?.items || [])
              .map((it) => it?.track?.id)
              .filter((id): id is string => Boolean(id))
          );
          const savedAlbumIds = new Set<string>(
            (savedAlbumsRes?.items || [])
              .map((it) => it?.album?.id)
              .filter((id): id is string => Boolean(id))
          );

          const artistMap = new Map<string, ReturnType<typeof mapSpotifyArtistSummary>>();
          for (const a of [
            ...(topArtistsRes?.items || []),
            ...(followedRes?.artists?.items || []),
          ]) {
            if (!a?.id || !a.name || artistMap.has(a.id)) continue;
            artistMap.set(a.id, mapSpotifyArtistSummary(a));
          }
          const topArtists = Array.from(artistMap.values());

          const seedArtistIds = [...topArtists.map((a) => a.spotifyId)];
          for (const tr of [
            ...(topTracksRes?.items || []),
            ...(recentRes?.items || []).map((r) => r?.track),
          ]) {
            const aid = tr?.artists?.[0]?.id;
            if (aid && !seedArtistIds.includes(aid)) seedArtistIds.push(aid);
          }

          // Collect genres from top artists for fresh catalog search
          const genreCounts = new Map<string, number>();
          for (const a of topArtists) {
            for (const g of a.genres || []) {
              genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
            }
          }
          const topGenres = Array.from(genreCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([g]) => g)
            .slice(0, 6);

          // Rotate chosen seed artists so refreshes uncover new releases & artists
          const pickedArtists: ReturnType<typeof mapSpotifyArtistSummary>[] = [];
          const pickedArtistIds: string[] = [];
          if (seedArtistIds.length > 0) {
            const count = Math.min(4, seedArtistIds.length);
            for (let i = 0; i < count; i++) {
              const idx = (rotationBucket + i * 2) % seedArtistIds.length;
              const aid = seedArtistIds[idx];
              if (aid && !pickedArtistIds.includes(aid)) {
                pickedArtistIds.push(aid);
                const summary = artistMap.get(aid);
                if (summary) pickedArtists.push(summary);
              }
            }
          }

          const relatedAlbumBucket: SpotifyApiAlbum[] = [];
          const freshTrackCandidates: SpotifyApiTrack[] = [];
          const curatedShelves: Array<{
            id: string;
            title: string;
            subtitle: string;
            artist: ReturnType<typeof mapSpotifyArtistSummary> | null;
            albums: ReturnType<typeof mapSpotifyAlbumSummary>[];
            tracks: ReturnType<typeof mapSpotifyTrack>[];
          }> = [];

          await Promise.all(
            pickedArtistIds.map(async (aid, idx) => {
              const [albRes, topTrRes] = await Promise.all([
                fetchSpotifyWithAuth<{ items?: (SpotifyApiAlbum | null)[] }>(
                  req,
                  `https://api.spotify.com/v1/artists/${encodeURIComponent(
                    aid
                  )}/albums?include_groups=album,single&limit=8&market=${market}`
                ).catch(() => null),
                fetchSpotifyWithAuth<{ tracks?: (SpotifyApiTrack | null)[] }>(
                  req,
                  `https://api.spotify.com/v1/artists/${encodeURIComponent(
                    aid
                  )}/top-tracks?market=${market}`
                ).catch(() => null),
              ]);
              const rawAlbums = deduplicateSpotifyAlbums(
                (albRes?.items || []).filter(
                  (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
                )
              );
              const rawTracks = (topTrRes?.tracks || []).filter(
                (t): t is SpotifyApiTrack => Boolean(t && t.id && t.name)
              );
              for (const alb of rawAlbums) {
                if (!savedAlbumIds.has(alb.id!)) {
                  relatedAlbumBucket.push(alb);
                }
              }
              for (const tr of rawTracks) {
                if (!savedTrackIds.has(tr.id!)) {
                  freshTrackCandidates.push(tr);
                }
              }

              const artistMeta =
                artistMap.get(aid) ||
                pickedArtists[idx] ||
                (rawAlbums[0]?.artists?.[0]
                  ? {
                      id: `sp-art-${aid}`,
                      spotifyId: aid,
                      name: rawAlbums[0].artists[0].name || 'Artist',
                      artwork: rawAlbums[0].images?.[0]?.url || '',
                      genres: [],
                      followers: null,
                      externalUrl: null,
                    }
                  : null);

              if (artistMeta && (rawAlbums.length > 0 || rawTracks.length > 0)) {
                curatedShelves.push({
                  id: `shelf-art-${aid}`,
                  title: artistMeta.name,
                  subtitle: artistMeta.genres[0] || '',
                  artist: artistMeta,
                  albums: rawAlbums.slice(0, 6).map(mapSpotifyAlbumSummary),
                  tracks: rawTracks.slice(0, 5).map((t) => mapSpotifyTrack(t)),
                });
              }
            })
          );

          // Genre & Mood Discovery via supported /v1/search endpoint (never deprecated /v1/recommendations)
          const moodFallbacks = ['indie electronic', 'chill synth', 'night drive', 'alt r&b', 'neo soul'];
          const chosenQueries: string[] = [];
          if (topGenres.length > 0) {
            chosenQueries.push(`genre:"${topGenres[rotationBucket % topGenres.length]}"`);
            if (topGenres.length > 1) {
              chosenQueries.push(
                `genre:"${topGenres[(rotationBucket + 1) % topGenres.length]}"`
              );
            }
          } else {
            chosenQueries.push(moodFallbacks[rotationBucket % moodFallbacks.length]);
            chosenQueries.push(moodFallbacks[(rotationBucket + 2) % moodFallbacks.length]);
          }

          await Promise.all(
            chosenQueries.map(async (queryStr, qIdx) => {
              const offset = ((rotationBucket + qIdx) % 3) * 10;
              const sRes = await fetchSpotifyWithAuth<{
                tracks?: { items?: (SpotifyApiTrack | null)[] };
                albums?: { items?: (SpotifyApiAlbum | null)[] };
              }>(
                req,
                `https://api.spotify.com/v1/search?q=${encodeURIComponent(
                  queryStr
                )}&type=track,album&limit=14&offset=${offset}&market=${market}`
              ).catch(() => null);
              const sTracks = (sRes?.tracks?.items || []).filter(
                (t): t is SpotifyApiTrack => Boolean(t && t.id && t.name)
              );
              const sAlbums = deduplicateSpotifyAlbums(
                (sRes?.albums?.items || []).filter(
                  (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
                )
              );
              for (const tr of sTracks) {
                if (!savedTrackIds.has(tr.id!)) {
                  freshTrackCandidates.push(tr);
                }
              }
              for (const alb of sAlbums) {
                if (!savedAlbumIds.has(alb.id!)) {
                  relatedAlbumBucket.push(alb);
                }
              }
            })
          );

          let newReleases = deduplicateSpotifyAlbums(
            (newReleasesRes?.albums?.items || []).filter(
              (alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name)
            )
          ).map(mapSpotifyAlbumSummary);

          if (newReleases.length === 0) {
            const fallbackNew = await fetchSpotifyWithAuth<{
              albums?: { items?: (SpotifyApiAlbum | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/search?q=${encodeURIComponent('tag:new')}&type=album&limit=14&market=${market}`
            ).catch(() => null);
            newReleases = deduplicateSpotifyAlbums(
              (fallbackNew?.albums?.items || []).filter(
                (alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name)
              )
            ).map(mapSpotifyAlbumSummary);
          }

          const seenAlbIds = new Set<string>();
          const relatedArtistAlbums = deduplicateSpotifyAlbums(relatedAlbumBucket)
            .map(mapSpotifyAlbumSummary)
            .filter((a) => {
              if (!a.artwork || seenAlbIds.has(a.id)) return false;
              seenAlbIds.add(a.id);
              return true;
            })
            .slice(0, 18);

          const seenFreshIds = new Set<string>();
          const freshTracks = freshTrackCandidates
            .map((t) => mapSpotifyTrack(t))
            .filter((tr) => {
              if (!tr.artwork || tr.isPlayable === false || seenFreshIds.has(tr.id)) {
                return false;
              }
              seenFreshIds.add(tr.id);
              return true;
            })
            .slice(0, 24);

          if (
            relatedArtistAlbums.length === 0 &&
            freshTracks.length === 0 &&
            newReleases.length === 0 &&
            curatedShelves.length === 0 &&
            topArtists.length === 0
          ) {
            const accessErr = spotifyAccessErrors.get(sid);
            if (accessErr) {
              throw new HttpError(403, accessErr.code, accessErr.message, false);
            }
          }

          return {
            relatedArtistAlbums,
            freshTracks,
            newReleases: newReleases.slice(0, 16),
            curatedShelves: curatedShelves.slice(0, 4),
            topArtists: topArtists.slice(0, 12),
            fetchedAt: Date.now(),
          };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Personalized Mood Engine Endpoint (strictly uses supported Spotify APIs, VYBE Replay history, & user feedback)
  app.get('/api/moods/generate', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const rawMood = String(req.query.mood || 'chill').trim() as MoodId;
    if (!VALID_MOOD_IDS.has(rawMood)) {
      res.status(400).json({ error: 'INVALID_MOOD', message: 'Unknown mood selected.' });
      return;
    }

    const moodDef = MOOD_CATALOG.find((m) => m.id === rawMood) || MOOD_CATALOG[0];
    const forceRefresh = req.query.refresh === '1';
    const seedOffset =
      typeof req.query.seed === 'string' && /^\d+$/.test(req.query.seed)
        ? Number(req.query.seed) % 997
        : forceRefresh
          ? Math.floor(Date.now() / 1000) % 997
          : Math.floor(Date.now() / (3 * 60 * 1000)) % 997;

    try {
      if (req.query.recordRecent !== '0') {
        await upsertMoodPreferences(authUser.id, { recordRecentMood: rawMood });
      }

      const stateSummary = await getUserStateSummary(authUser.id);
      const favoriteTrackIds = new Set<string>(
        parseJsonSafe<string[]>(stateSummary.rawFavorites, [])
      );

      // Count plays from VYBE Replay history
      const replayCountRows = await db
        .select({
          trackId: listeningEvents.trackId,
          playsCnt: sql<number>`count(*)::int`,
        })
        .from(listeningEvents)
        .where(eq(listeningEvents.userId, authUser.id))
        .groupBy(listeningEvents.trackId)
        .limit(500);
      const replayCountsByTrack = new Map<string, number>();
      for (const r of replayCountRows) {
        replayCountsByTrack.set(r.trackId, Number(r.playsCnt || 0));
      }

      const candidates: MoodTrackCandidate[] = [];

      // Seed with user's recent VYBE Replay events
      const replayRows = await db
        .select({
          trackId: listeningEvents.trackId,
          trackTitle: listeningEvents.trackTitle,
          artistId: listeningEvents.artistId,
          artistName: listeningEvents.artistName,
          albumId: listeningEvents.albumId,
          albumTitle: listeningEvents.albumTitle,
          artwork: listeningEvents.artwork,
          genresJson: listeningEvents.genresJson,
          sourceType: listeningEvents.sourceType,
        })
        .from(listeningEvents)
        .where(eq(listeningEvents.userId, authUser.id))
        .orderBy(desc(listeningEvents.endedAt))
        .limit(60);

      for (const r of replayRows) {
        candidates.push({
          id: r.trackId,
          spotifyId: r.trackId.startsWith('sp-trk-') ? r.trackId.slice(7) : undefined,
          spotifyUri: r.trackId.startsWith('sp-trk-')
            ? `spotify:track:${r.trackId.slice(7)}`
            : undefined,
          title: r.trackTitle,
          artistId: r.artistId || undefined,
          artistName: r.artistName,
          albumId: r.albumId || undefined,
          albumTitle: r.albumTitle || undefined,
          duration: 180,
          artwork: r.artwork,
          genres: sanitizeGenres(parseJsonSafe<string[]>(r.genresJson, [])),
          sourceType: r.sourceType === 'local' ? 'local' : 'spotify',
          sourceLabel: r.sourceType === 'local' ? 'Local' : 'Spotify',
          isPlayable: true,
          fromRecent: true,
          fromFavorite: favoriteTrackIds.has(r.trackId),
        });
      }

    const tokenRes = await ensureFreshSpotifyTokenResult(req);
    let spotifyConnected = false;

    if (!tokenRes.transientError && tokenRes.sid && tokenRes.session && tokenRes.accessToken) {
      spotifyConnected = true;
      const scopeSet = getSessionScopeSet(tokenRes.session);
      const market =
        tokenRes.session.country && /^[A-Z]{2}$/.test(tokenRes.session.country)
          ? tokenRes.session.country
          : 'US';
      const cacheKey = `sp:mood:${tokenRes.sid}:${rawMood}:${seedOffset % 7}`;
      if (forceRefresh) deleteCachedByPrefix(`sp:mood:${tokenRes.sid}:${rawMood}`);

      try {
        const spCandidates = await cachedFetch(
          cacheKey,
          3 * 60 * 1000,
          async () => {
            const [topArtistsRes, topTracksRes, recentRes, savedRes, playlistsRes] =
              await Promise.all([
                scopeSet.has('user-top-read')
                  ? fetchSpotifyWithAuth<{ items?: (SpotifyApiArtist | null)[] }>(
                      req,
                      'https://api.spotify.com/v1/me/top/artists?limit=16&time_range=medium_term'
                    ).catch(() => null)
                  : Promise.resolve(null),
                scopeSet.has('user-top-read')
                  ? fetchSpotifyWithAuth<{ items?: (SpotifyApiTrack | null)[] }>(
                      req,
                      'https://api.spotify.com/v1/me/top/tracks?limit=25&time_range=short_term'
                    ).catch(() => null)
                  : Promise.resolve(null),
                scopeSet.has('user-read-recently-played')
                  ? fetchSpotifyWithAuth<{
                      items?: Array<{ track?: SpotifyApiTrack | null }>;
                    }>(req, 'https://api.spotify.com/v1/me/player/recently-played?limit=25').catch(
                      () => null
                    )
                  : Promise.resolve(null),
                scopeSet.has('user-library-read')
                  ? fetchSpotifyWithAuth<{
                      items?: Array<{ track?: SpotifyApiTrack | null }>;
                    }>(
                      req,
                      `https://api.spotify.com/v1/me/tracks?limit=40&market=${market}`
                    ).catch(() => null)
                  : Promise.resolve(null),
                scopeSet.has('playlist-read-private') ||
                scopeSet.has('playlist-read-collaborative')
                  ? fetchSpotifyWithAuth<{
                      items?: Array<{
                        id?: string;
                        name?: string;
                        description?: string;
                      }>;
                    }>(req, 'https://api.spotify.com/v1/me/playlists?limit=20').catch(
                      () => null
                    )
                  : Promise.resolve(null),
              ]);

            const artistGenresMap = new Map<string, string[]>();
            for (const a of topArtistsRes?.items || []) {
              if (a?.id && Array.isArray(a.genres)) {
                artistGenresMap.set(`sp-art-${a.id}`, a.genres);
              }
            }

            const collected: MoodTrackCandidate[] = [];
            const pushMapped = (
              rawTr: SpotifyApiTrack | null | undefined,
              flags: Partial<MoodTrackCandidate>
            ) => {
              if (!rawTr?.id || !rawTr.name) return;
              const mapped = mapSpotifyTrack(rawTr);
              if (mapped.isPlayable === false) return;
              collected.push({
                id: mapped.id,
                spotifyId: mapped.spotifyId,
                spotifyUri: mapped.spotifyUri,
                title: mapped.title,
                artistId: mapped.artistId,
                artistName: mapped.artistName,
                albumId: mapped.albumId,
                albumTitle: mapped.albumTitle,
                duration: mapped.duration,
                artwork: mapped.artwork,
                externalUrl: mapped.externalUrl ?? undefined,
                genres: mapped.artistId ? artistGenresMap.get(mapped.artistId) || [] : [],
                sourceLabel: mapped.sourceLabel,
                sourceType: 'spotify',
                isPlayable: true,
                fromFavorite: favoriteTrackIds.has(mapped.id),
                ...flags,
              });
            };

            for (const t of topTracksRes?.items || []) pushMapped(t, { fromTop: true });
            for (const r of recentRes?.items || []) pushMapped(r?.track, { fromRecent: true });
            for (const s of savedRes?.items || []) pushMapped(s?.track, { fromSaved: true });

            // Pull tracks from up to 2 user playlists whose name/description aligns with the mood
            const matchingPlaylists = (playlistsRes?.items || [])
              .filter((pl) => {
                if (!pl?.id || !pl.name) return false;
                const txt = `${pl.name} ${pl.description || ''}`.toLowerCase();
                return moodDef.keywords.some((kw) => txt.includes(kw));
              })
              .slice(0, 2);

            await Promise.all(
              matchingPlaylists.map(async (pl) => {
                const plTracks = await fetchSpotifyWithAuth<{
                  items?: Array<{ track?: SpotifyApiTrack | null }>;
                }>(
                  req,
                  `https://api.spotify.com/v1/playlists/${encodeURIComponent(
                    pl.id!
                  )}/tracks?limit=20&market=${market}`
                ).catch(() => null);
                for (const it of plTracks?.items || []) {
                  pushMapped(it?.track, { playlistContextName: pl.name || undefined });
                }
              })
            );

            // Supported Spotify Search combining mood query + user's top genre/artist affinity
            const topGenre = (topArtistsRes?.items || [])
              .flatMap((a) => sanitizeGenres(a?.genres || []))
              .find((g) => Boolean(g));
            const topArtistName = topArtistsRes?.items?.[0]?.name || '';
            const searchQuery =
              moodDef.searchQueries[seedOffset % moodDef.searchQueries.length] +
              (topGenre ? ` ${topGenre}` : topArtistName ? ` ${topArtistName}` : '');
            const searchRes = await fetchSpotifyWithAuth<{
              tracks?: { items?: (SpotifyApiTrack | null)[] };
            }>(
              req,
              `https://api.spotify.com/v1/search?q=${encodeURIComponent(
                searchQuery.trim()
              )}&type=track&limit=18&offset=${(seedOffset % 3) * 10}&market=${market}`
            ).catch(() => null);
            for (const st of searchRes?.tracks?.items || []) {
              pushMapped(st, {});
            }

            return collected;
          },
          true
        );
        candidates.push(...spCandidates);
      } catch {
        // Non-fatal: still return ranked local/Replay mood results if Spotify transiently fails
      }
    }

      const ranked = await rankMoodCandidates({
        userId: authUser.id,
        moodId: rawMood,
        candidates,
        replayCountsByTrack,
        favoriteTrackIds,
        seedOffset,
        limit: 24,
      });

      res.json({
        moodId: rawMood,
        accentHex: moodDef.accentHex,
        secondaryHex: moodDef.secondaryHex,
        spotifyConnected,
        items: ranked,
        generatedAt: Date.now(),
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Dedicated Spotify Listening History Endpoint
  app.get('/api/spotify/recently-played', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!sid || !session || !token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect a Spotify account to view your listening history.',
      });
      return;
    }

    const scopeSet = getSessionScopeSet(session);
    if (!scopeSet.has('user-read-recently-played')) {
      res.json({
        tracks: [],
        needsScopeReconnect: true,
        lastSyncedAt: Date.now(),
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const cacheKey = `sp:recent:${sid}`;
    if (forceRefresh) {
      deleteCachedByPrefix(cacheKey);
    }

    try {
      const payload = await cachedFetch(
        cacheKey,
        15_000,
        async () => {
          const data = await fetchSpotifyWithAuth<{
            items?: Array<{ track?: SpotifyApiTrack | null; played_at?: string }>;
          }>(
            req,
            'https://api.spotify.com/v1/me/player/recently-played?limit=30'
          );

          const rawItems = (data?.items || []).filter(
            (
              entry
            ): entry is { track: SpotifyApiTrack; played_at?: string } =>
              Boolean(entry?.track && entry.track.id && entry.track.name)
          );

          // Deduplicate spurious back-to-back state glitches within 10s while preserving distinct plays
          const filtered: ReturnType<typeof mapSpotifyTrack>[] = [];
          const lastSeenMsByTrack = new Map<string, number>();

          for (const entry of rawItems) {
            const tid = entry.track.id!;
            const playedMs = entry.played_at ? Date.parse(entry.played_at) : NaN;
            const prevMs = lastSeenMsByTrack.get(tid);
            if (
              prevMs !== undefined &&
              Number.isFinite(playedMs) &&
              Math.abs(prevMs - playedMs) < 10_000
            ) {
              continue;
            }
            if (Number.isFinite(playedMs)) {
              lastSeenMsByTrack.set(tid, playedMs);
            }
            filtered.push(mapSpotifyTrack(entry.track, undefined, entry.played_at));
          }

          return {
            tracks: filtered,
            needsScopeReconnect: false,
            lastSyncedAt: Date.now(),
          };
        },
        true
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Premium Spotify Search (relevance ranked + topResult + pagination)
  app.get('/api/spotify/search', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const tokenCheck = await ensureFreshSpotifyToken(req);
    if (!tokenCheck || !session || !sid) {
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

    const filterRaw = String(req.query.filter || 'all').toLowerCase();
    const filter =
      filterRaw === 'channels'
        ? 'artists'
        : ['all', 'songs', 'artists', 'albums', 'playlists'].includes(filterRaw)
          ? filterRaw
          : 'all';

    const spotifyType =
      filter === 'songs'
        ? 'track'
        : filter === 'artists'
          ? 'artist'
          : filter === 'albums'
            ? 'album'
            : filter === 'playlists'
              ? 'playlist'
              : 'track,artist,album,playlist';

    const limit = filter === 'all' ? 10 : 20;
    const offsetRaw = Number(req.query.offset || 0);
    const offset = Number.isFinite(offsetRaw)
      ? Math.max(0, Math.min(200, Math.floor(offsetRaw)))
      : 0;
    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'from_token';

    const spAccountKey = session.userId || 'sp';
    const cacheKey = `sp:search:${sid}:${spAccountKey}:${filter}:${market}:${normalizeCompare(q)}:${offset}:${limit}`;

    try {
      const payload = await cachedFetch(cacheKey, 90_000, async () => {
        const spUrl = new URL('https://api.spotify.com/v1/search');
        spUrl.searchParams.set('q', q);
        spUrl.searchParams.set('type', spotifyType);
        spUrl.searchParams.set('limit', String(limit));
        spUrl.searchParams.set('market', market);
        if (offset > 0) spUrl.searchParams.set('offset', String(offset));

        const data = await fetchSpotifyWithAuth<{
          tracks?: { items?: (SpotifyApiTrack | null)[]; next?: string | null };
          artists?: { items?: (SpotifyApiArtist | null)[]; next?: string | null };
          albums?: { items?: (SpotifyApiAlbum | null)[]; next?: string | null };
          playlists?: { items?: (SpotifyApiPlaylist | null)[]; next?: string | null };
        }>(req, spUrl.toString());

        const rawTracks = (data.tracks?.items || []).filter(
          (t): t is SpotifyApiTrack => Boolean(t && t.id && t.name)
        );
        const rawArtists = (data.artists?.items || []).filter(
          (a): a is SpotifyApiArtist => Boolean(a && a.id && a.name)
        );
        const rawAlbums = (data.albums?.items || []).filter(
          (alb): alb is SpotifyApiAlbum => Boolean(alb && alb.id && alb.name)
        );
        const rawPlaylists = (data.playlists?.items || []).filter(
          (pl): pl is SpotifyApiPlaylist => Boolean(pl && pl.id && pl.name)
        );

        const scoredTracks = rawTracks
          .map((t) => ({
            raw: t,
            mapped: mapSpotifyTrack(t),
            score: scoreSearchEntity(
              q,
              t.name || '',
              (t.artists || [])
                .map((a) => a?.name)
                .filter(Boolean)
                .join(' '),
              t.popularity || 0
            ),
          }))
          .sort((a, b) => b.score - a.score);

        const scoredArtists = rawArtists
          .map((a) => ({
            raw: a,
            mapped: mapSpotifyArtistSummary(a),
            score: scoreSearchEntity(q, a.name || '', '', a.popularity || 0),
          }))
          .sort((a, b) => b.score - a.score);

        const scoredAlbums = rawAlbums
          .map((alb) => ({
            raw: alb,
            mapped: mapSpotifyAlbumSummary(alb),
            score: scoreSearchEntity(
              q,
              alb.name || '',
              alb.artists?.[0]?.name || '',
              0
            ),
          }))
          .sort((a, b) => b.score - a.score);

        const scoredPlaylists = rawPlaylists
          .map((pl) => ({
            raw: pl,
            mapped: mapSpotifyPlaylistSummary(pl, session.userId),
            score: scoreSearchEntity(
              q,
              pl.name || '',
              pl.owner?.display_name || '',
              0
            ),
          }))
          .sort((a, b) => b.score - a.score);

        type TopResult =
          | { type: 'artist'; item: ReturnType<typeof mapSpotifyArtistSummary> }
          | { type: 'track'; item: ReturnType<typeof mapSpotifyTrack> }
          | { type: 'album'; item: ReturnType<typeof mapSpotifyAlbumSummary> }
          | { type: 'playlist'; item: ReturnType<typeof mapSpotifyPlaylistSummary> };

        let topResult: TopResult | null = null;
        if (offset === 0) {
          const candidates: Array<{ score: number; result: TopResult }> = [];
          if (scoredArtists[0]) {
            const exactBoost =
              normalizeCompare(scoredArtists[0].mapped.name) === normalizeCompare(q)
                ? 25
                : 0;
            candidates.push({
              score: scoredArtists[0].score + exactBoost,
              result: { type: 'artist', item: scoredArtists[0].mapped },
            });
          }
          if (scoredTracks[0]) {
            const exactBoost =
              normalizeCompare(scoredTracks[0].mapped.title) === normalizeCompare(q)
                ? 18
                : 0;
            candidates.push({
              score: scoredTracks[0].score + exactBoost,
              result: { type: 'track', item: scoredTracks[0].mapped },
            });
          }
          if (scoredAlbums[0]) {
            candidates.push({
              score: scoredAlbums[0].score,
              result: { type: 'album', item: scoredAlbums[0].mapped },
            });
          }
          if (scoredPlaylists[0]) {
            candidates.push({
              score: scoredPlaylists[0].score - 12,
              result: { type: 'playlist', item: scoredPlaylists[0].mapped },
            });
          }
          candidates.sort((a, b) => b.score - a.score);
          topResult = candidates[0]?.result || null;
        }

        const hasMore =
          filter === 'songs'
            ? Boolean(data.tracks?.next)
            : filter === 'artists'
              ? Boolean(data.artists?.next)
              : filter === 'albums'
                ? Boolean(data.albums?.next)
                : filter === 'playlists'
                  ? Boolean(data.playlists?.next)
                  : Boolean(
                      data.tracks?.next ||
                        data.artists?.next ||
                        data.albums?.next ||
                        data.playlists?.next
                    );

        return {
          query: q,
          filter,
          topResult,
          tracks: scoredTracks.map((s) => s.mapped),
          artists: scoredArtists.map((s) => s.mapped),
          albums: scoredAlbums.map((s) => s.mapped),
          playlists: scoredPlaylists.map((s) => s.mapped),
          hasMore,
          nextOffset: hasMore ? offset + limit : null,
        };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Resolve exact Spotify track by ID
  app.get('/api/spotify/track', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!token || !session) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect a Spotify account before resolving Spotify tracks.',
      });
      return;
    }

    const rawId = String(req.query.id || '')
      .trim()
      .replace(/^sp-trk-/, '')
      .replace(/^spotify:track:/, '');
    if (!rawId || !/^[A-Za-z0-9]{10,40}$/.test(rawId)) {
      res.status(400).json({ error: 'INVALID_TRACK_ID', message: 'Valid Spotify track ID required.' });
      return;
    }

    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'from_token';
    const cacheKey = `sp:track:${sid || 'anon'}:${session.userId || 'sp'}:${market}:${rawId}`;

    try {
      const track = await cachedFetch(cacheKey, 180_000, async () => {
        const spUrl = new URL(`https://api.spotify.com/v1/tracks/${encodeURIComponent(rawId)}`);
        spUrl.searchParams.set('market', market);
        const raw = await fetchSpotifyWithAuth<SpotifyApiTrack>(req, spUrl.toString());
        if (!raw?.id) {
          throw new Error('Track not found on Spotify.');
        }
        return mapSpotifyTrack(raw);
      });
      res.json({ track });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Resolve an authorized music preview source (Spotify-first preview_url by default; optional explicit YouTube/iTunes only when requested)
  app.get('/api/music/preview-resolve', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = await getAuthenticatedUser(req);
    const { sid, session } = await getSpotifySessionFromReq(req);
    const spToken = session ? await ensureFreshSpotifyToken(req) : null;

    if (!authUser && !spToken) {
      res.status(401).json({
        error: 'AUTH_REQUIRED',
        message: 'Authentication required to resolve track previews.',
      });
      return;
    }

    const rawSpotifyId = String(req.query.spotifyId || '')
      .trim()
      .replace(/^sp-trk-/, '')
      .replace(/^spotify:track:/, '');
    const spotifyId = /^[A-Za-z0-9]{10,40}$/.test(rawSpotifyId)
      ? rawSpotifyId
      : '';
    const title = String(req.query.title || '').trim().slice(0, 180);
    const artist = String(req.query.artist || '').trim().slice(0, 140);
    const expectedDurSec = Math.max(
      0,
      Math.min(3600, Math.round(Number(req.query.durationSec || 0) || 0))
    );
    const spotifyOnly = String(req.query.spotifyOnly || '') === '1';
    const includeYoutube = !spotifyOnly && String(req.query.youtube || '0') === '1';
    const includeItunesFallback = !spotifyOnly && String(req.query.itunes || '0') === '1';

    if (!spotifyId && !title) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Provide spotifyId or title.',
      });
      return;
    }

    let previewUrl: string | null = null;
    let previewSource: 'spotify' | 'itunes' | null = null;
    let externalUrl: string | null = null;
    let durationSec = expectedDurSec;
    let resolvedTitle = title;
    let resolvedArtist = artist;

    if (spotifyId && spToken && session) {
      try {
        const market =
          session.country && /^[A-Z]{2}$/.test(session.country)
            ? session.country
            : 'from_token';
        const spTrack = await cachedFetch(
          `sp:preview-track:${sid || 'anon'}:${market}:${spotifyId}`,
          10 * 60_000,
          async () => {
            const spUrl = new URL(
              `https://api.spotify.com/v1/tracks/${encodeURIComponent(spotifyId)}`
            );
            spUrl.searchParams.set('market', market);
            const raw = await fetchSpotifyWithAuth<SpotifyApiTrack>(
              req,
              spUrl.toString()
            );
            return raw?.id ? mapSpotifyTrack(raw) : null;
          }
        );
        if (spTrack) {
          previewUrl = spTrack.previewUrl || null;
          if (previewUrl) {
            previewSource = 'spotify';
          }
          externalUrl = spTrack.externalUrl || null;
          if (spTrack.duration > 0) durationSec = spTrack.duration;
          if (!resolvedTitle && spTrack.title) resolvedTitle = spTrack.title;
          if (!resolvedArtist && spTrack.artistName) resolvedArtist = spTrack.artistName;
        }
      } catch {
        // Non-fatal: continue gracefully
      }
    }

    let youtubeVideoId: string | null = null;
    let youtubeTitle: string | null = null;
    let youtubeDurationSec = 0;

    const ytKey = String(process.env.YOUTUBE_API_KEY || '').trim();
    if (includeYoutube && ytKey && resolvedTitle) {
      const normalizedKey = `${resolvedArtist.toLowerCase()}::${resolvedTitle.toLowerCase()}::${durationSec}`;
      try {
        const ytMatch = await cachedFetch(
          `yt:music-preview:${normalizedKey}`,
          30 * 60_000,
          async () => {
            const q = [resolvedArtist, resolvedTitle, 'official audio']
              .filter(Boolean)
              .join(' ')
              .slice(0, 140);
            const sUrl = new URL('https://www.googleapis.com/youtube/v3/search');
            sUrl.searchParams.set('part', 'snippet');
            sUrl.searchParams.set('type', 'video');
            sUrl.searchParams.set('videoCategoryId', '10');
            sUrl.searchParams.set('videoEmbeddable', 'true');
            sUrl.searchParams.set('maxResults', '5');
            sUrl.searchParams.set('q', q);
            sUrl.searchParams.set('key', ytKey);

            const sResp = await fetch(sUrl.toString(), {
              signal: AbortSignal.timeout(5000),
            });
            if (!sResp.ok) return null;
            const sData = (await sResp.json()) as {
              items?: Array<{ id?: { videoId?: string } }>;
            };
            const ids = (sData.items || [])
              .map((it) => it.id?.videoId || '')
              .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id));
            if (ids.length === 0) return null;

            const vUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
            vUrl.searchParams.set('part', 'snippet,contentDetails,status');
            vUrl.searchParams.set('id', ids.slice(0, 5).join(','));
            vUrl.searchParams.set('key', ytKey);
            const vResp = await fetch(vUrl.toString(), {
              signal: AbortSignal.timeout(5000),
            });
            if (!vResp.ok) return null;
            const vData = (await vResp.json()) as {
              items?: Array<{
                id?: string;
                snippet?: { title?: string; channelTitle?: string };
                contentDetails?: { duration?: string };
                status?: { embeddable?: boolean; privacyStatus?: string };
              }>;
            };

            const cleanTokens = (s: string) =>
              s
                .toLowerCase()
                .replace(/[^\p{L}\p{N}\s]/gu, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 2);

            const titleTokens = cleanTokens(resolvedTitle);
            const artistTokens = cleanTokens(resolvedArtist);

            const parseIsoDur = (iso: string): number => {
              const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
              if (!m) return 0;
              return (
                Number(m[1] || 0) * 3600 +
                Number(m[2] || 0) * 60 +
                Number(m[3] || 0)
              );
            };

            let best: {
              videoId: string;
              title: string;
              durationSec: number;
              score: number;
            } | null = null;

            for (const item of vData.items || []) {
              const vid = item.id || '';
              if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
              const isPublic =
                !item.status?.privacyStatus ||
                item.status.privacyStatus === 'public';
              if (item.status?.embeddable === false || !isPublic) continue;

              const vTitle = String(item.snippet?.title || '');
              const vChan = String(item.snippet?.channelTitle || '');
              const combined = `${vTitle} ${vChan}`.toLowerCase();
              const dur = parseIsoDur(item.contentDetails?.duration || '');
              if (dur > 0 && dur < 25) continue;

              let score = 0;
              for (const tok of titleTokens) {
                if (combined.includes(tok)) score += 3;
              }
              for (const tok of artistTokens) {
                if (combined.includes(tok)) score += 2.5;
              }
              if (/official|topic|audio|vevo/i.test(combined)) score += 2;
              if (/cover|karaoke|reaction|nightcore|slowed|reverb|8d/i.test(combined) &&
                !/cover|slowed|reverb/i.test(resolvedTitle)) {
                score -= 5;
              }
              if (durationSec > 0 && dur > 0) {
                const diff = Math.abs(dur - durationSec);
                if (diff <= 6) score += 4;
                else if (diff <= 18) score += 2;
                else if (diff > 90) score -= 4;
              }

              if (score >= 3 && (!best || score > best.score)) {
                best = {
                  videoId: vid,
                  title: vTitle,
                  durationSec: dur,
                  score,
                };
              }
            }
            return best;
          }
        );

        if (ytMatch) {
          youtubeVideoId = ytMatch.videoId;
          youtubeTitle = ytMatch.title;
          youtubeDurationSec = ytMatch.durationSec;
        }
      } catch {
        // Non-fatal: YouTube lookup failure degrades gracefully
      }
    }

    // Optional iTunes 30s preview lookup only when explicitly requested (never in spotifyOnly / Rankings mode)
    if (includeItunesFallback && !previewUrl && !youtubeVideoId && resolvedTitle) {
      const itunesKey = `itunes:music-preview:${resolvedArtist.toLowerCase()}::${resolvedTitle.toLowerCase()}::${durationSec}`;
      try {
        const matchedItunes = await cachedFetch(
          itunesKey,
          30 * 60_000,
          async () => {
            const q = [resolvedArtist, resolvedTitle]
              .filter(Boolean)
              .join(' ')
              .slice(0, 140);
            const iUrl = new URL('https://itunes.apple.com/search');
            iUrl.searchParams.set('term', q);
            iUrl.searchParams.set('media', 'music');
            iUrl.searchParams.set('entity', 'song');
            iUrl.searchParams.set('limit', '6');

            const iResp = await fetch(iUrl.toString(), {
              signal: AbortSignal.timeout(4000),
            });
            if (!iResp.ok) return null;
            const iData = (await iResp.json()) as {
              results?: Array<{
                trackName?: string;
                artistName?: string;
                previewUrl?: string;
                trackTimeMillis?: number;
                trackViewUrl?: string;
              }>;
            };

            const cleanToks = (s: string) =>
              s
                .toLowerCase()
                .replace(/[^\p{L}\p{N}\s]/gu, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 2);
            const targetTitleToks = cleanToks(resolvedTitle);
            const targetArtistToks = cleanToks(resolvedArtist);

            let best: {
              previewUrl: string;
              externalUrl: string | null;
              durationSec: number;
              score: number;
            } | null = null;

            for (const row of iData.results || []) {
              const pUrl = String(row.previewUrl || '').trim();
              if (!pUrl.startsWith('https://')) continue;
              const rTitle = String(row.trackName || '').toLowerCase();
              const rArtist = String(row.artistName || '').toLowerCase();
              const rDurSec = Math.round((Number(row.trackTimeMillis || 0) || 0) / 1000);

              let score = 0;
              for (const tok of targetTitleToks) {
                if (rTitle.includes(tok)) score += 3;
              }
              for (const tok of targetArtistToks) {
                if (rArtist.includes(tok)) score += 2.5;
              }
              if (durationSec > 0 && rDurSec > 0) {
                const diff = Math.abs(rDurSec - durationSec);
                if (diff <= 6) score += 3;
                else if (diff <= 18) score += 1.5;
                else if (diff > 90) score -= 4;
              }

              if (score >= 3 && (!best || score > best.score)) {
                best = {
                  previewUrl: pUrl,
                  externalUrl:
                    typeof row.trackViewUrl === 'string' &&
                    row.trackViewUrl.startsWith('https://')
                      ? row.trackViewUrl
                      : null,
                  durationSec: rDurSec,
                  score,
                };
              }
            }
            return best;
          }
        );

        if (matchedItunes?.previewUrl) {
          previewUrl = matchedItunes.previewUrl;
          previewSource = 'itunes';
          if (!externalUrl && matchedItunes.externalUrl) {
            externalUrl = matchedItunes.externalUrl;
          }
          if (!durationSec && matchedItunes.durationSec > 0) {
            durationSec = matchedItunes.durationSec;
          }
        }
      } catch {
        // Non-fatal: iTunes preview lookup degrades gracefully
      }
    }

    res.json({
      previewUrl,
      previewSource,
      externalUrl,
      durationSec,
      youtubeVideoId,
      youtubeTitle,
      youtubeDurationSec,
    });
  });

  // Spotify Artist Profile (hero + popular tracks + discography + follow status)
  app.get('/api/spotify/artist', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!token || !session) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect Spotify to view artist profiles.',
      });
      return;
    }

    const rawId = stripSpotifyPrefix(String(req.query.id || ''), 'sp-art-');
    const rawName = String(req.query.name || '').trim();
    if (!rawId && !rawName) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Spotify artist id or name is required.',
      });
      return;
    }

    const scopeSet = getSessionScopeSet(session);
    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    const followSupported =
      scopeSet.has('user-follow-read') && scopeSet.has('user-follow-modify');

    try {
      let spotifyArtistId = /^[A-Za-z0-9]{10,40}$/.test(rawId) ? rawId : '';
      if (!spotifyArtistId && rawName) {
        const searchUrl = new URL('https://api.spotify.com/v1/search');
        searchUrl.searchParams.set('q', `artist:${rawName}`);
        searchUrl.searchParams.set('type', 'artist');
        searchUrl.searchParams.set('limit', '5');
        const found = await fetchSpotifyWithAuth<{
          artists?: { items?: (SpotifyApiArtist | null)[] };
        }>(req, searchUrl.toString());
        const candidates = (found.artists?.items || []).filter(
          (a): a is SpotifyApiArtist => Boolean(a && a.id && a.name)
        );
        const best =
          candidates.find(
            (a) => normalizeCompare(a.name || '') === normalizeCompare(rawName)
          ) || candidates[0];
        if (!best?.id) {
          res.status(404).json({
            error: 'ARTIST_NOT_FOUND',
            message: `No Spotify artist found matching "${rawName}".`,
          });
          return;
        }
        spotifyArtistId = best.id;
      }

      const baseCacheKey = `sp:artist:v1:${sid || 'anon'}:${session.userId || 'sp'}:${spotifyArtistId}:${market}`;
      const profileCore = await cachedFetch(baseCacheKey, 5 * 60 * 1000, async () => {
        const [artistObj, topTracksRes, primaryAlbumsRes, secondaryAlbumsRes] =
          await Promise.all([
            fetchSpotifyWithAuth<SpotifyApiArtist>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(spotifyArtistId)}`
            ),
            fetchSpotifyWithAuth<{ tracks?: (SpotifyApiTrack | null)[] }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(spotifyArtistId)}/top-tracks?market=${market}`
            ),
            fetchSpotifyWithAuth<{
              items?: (SpotifyApiAlbum | null)[];
              total?: number;
              next?: string | null;
            }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(spotifyArtistId)}/albums?include_groups=album,single&limit=50&market=${market}`
            ),
            fetchSpotifyWithAuth<{
              items?: (SpotifyApiAlbum | null)[];
              total?: number;
              next?: string | null;
            }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(spotifyArtistId)}/albums?include_groups=compilation,appears_on&limit=30&market=${market}`
            ).catch(() => ({ items: [], total: 0, next: null })),
          ]);

        const popularTracks = (topTracksRes.tracks || [])
          .filter((t): t is SpotifyApiTrack => Boolean(t && t.id && t.name))
          .map((t) => mapSpotifyTrack(t));

        const primaryRaw = (primaryAlbumsRes.items || []).filter(
          (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
        );
        const secondaryRaw = (secondaryAlbumsRes.items || []).filter(
          (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
        );

        const sortNewest = (a: SpotifyApiAlbum, b: SpotifyApiAlbum) =>
          (b.release_date || '').localeCompare(a.release_date || '');

        const albums = deduplicateSpotifyAlbums(
          primaryRaw.filter((a) => (a.album_group || a.album_type) === 'album')
        )
          .sort(sortNewest)
          .map(mapSpotifyAlbumSummary);

        const singlesAndEps = deduplicateSpotifyAlbums(
          primaryRaw.filter((a) => (a.album_group || a.album_type) === 'single')
        )
          .sort(sortNewest)
          .map(mapSpotifyAlbumSummary);

        const compilations = deduplicateSpotifyAlbums(
          secondaryRaw.filter((a) => (a.album_group || a.album_type) === 'compilation')
        )
          .sort(sortNewest)
          .map(mapSpotifyAlbumSummary);

        const appearsOn = deduplicateSpotifyAlbums(
          secondaryRaw.filter((a) => (a.album_group || a.album_type) === 'appears_on')
        )
          .sort(sortNewest)
          .map(mapSpotifyAlbumSummary);

        return {
          ...mapSpotifyArtistSummary(artistObj),
          popularTracks,
          albums,
          singlesAndEps,
          compilations,
          appearsOn,
          hasMorePrimary: Boolean(primaryAlbumsRes.next),
          hasMoreSecondary: Boolean(secondaryAlbumsRes.next),
        };
      });

      const isFollowing = await (async (): Promise<boolean | null> => {
        if (!scopeSet.has('user-follow-read')) return null;
        try {
          const followCheck = await fetchSpotifyWithAuth<boolean[]>(
            req,
            `https://api.spotify.com/v1/me/following/contains?type=artist&ids=${encodeURIComponent(spotifyArtistId)}`
          );
          return Array.isArray(followCheck) ? Boolean(followCheck[0]) : null;
        } catch {
          return null;
        }
      })();

      res.json({
        ...profileCore,
        isFollowing,
        followSupported,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Paginated Spotify Artist Discography Group Loader
  app.get('/api/spotify/artist/albums', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!token || !session) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect Spotify to load artist discography.',
      });
      return;
    }

    const id = stripSpotifyPrefix(String(req.query.id || ''), 'sp-art-');
    const groupRaw = String(req.query.group || 'album').toLowerCase();
    const group = ['album', 'single', 'compilation', 'appears_on'].includes(groupRaw)
      ? groupRaw
      : 'album';
    const offset = Math.max(0, Math.floor(Number(req.query.offset || 0)));
    const limit = 25;

    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify artist ID.' });
      return;
    }

    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';

    try {
      const data = await fetchSpotifyWithAuth<{
        items?: (SpotifyApiAlbum | null)[];
        total?: number;
        next?: string | null;
      }>(
        req,
        `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=${group}&limit=${limit}&offset=${offset}&market=${market}`
      );
      const raw = (data.items || []).filter(
        (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
      );
      const items = deduplicateSpotifyAlbums(raw)
        .sort((a, b) => (b.release_date || '').localeCompare(a.release_date || ''))
        .map(mapSpotifyAlbumSummary);

      res.json({
        items,
        total: data.total ?? items.length,
        hasMore: Boolean(data.next),
        nextOffset: data.next ? offset + limit : null,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Exact-Artist Spotify Catalog Track Search (strictly filtered by Spotify artist ID)
  app.get('/api/spotify/artist/search', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!token || !session) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect Spotify to search artist tracks.',
      });
      return;
    }

    const id = stripSpotifyPrefix(String(req.query.id || ''), 'sp-art-');
    const q = String(req.query.q || '').trim().slice(0, 100);
    const offset = Math.max(
      0,
      Math.min(500, Math.floor(Number(req.query.offset || 0) || 0))
    );
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(req.query.limit || 25) || 25))
    );

    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({
        error: 'INVALID_ID',
        message: 'Invalid Spotify artist ID.',
      });
      return;
    }
    if (!q) {
      res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Search query must not be empty.',
      });
      return;
    }

    const market =
      session.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';

    try {
      const catalogCacheKey = `sp:artist:catalog:v1:${sid || 'anon'}:${session.userId || 'sp'}:${id}:${market}`;
      const catalogIndex = await cachedFetch(
        catalogCacheKey,
        10 * 60 * 1000,
        async () => {
          type CatalogEntry = {
            track: ReturnType<typeof mapSpotifyTrack>;
            isPopular: boolean;
            groupRank: number;
            titleNorm: string;
            albumNorm: string;
            artistIdsNorm: string;
          };

          const [topTracksRes, page1Res, appearsRes] = await Promise.all([
            fetchSpotifyWithAuth<{ tracks?: (SpotifyApiTrack | null)[] }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/top-tracks?market=${market}`
            ).catch(() => ({ tracks: [] })),
            fetchSpotifyWithAuth<{
              items?: (SpotifyApiAlbum | null)[];
              next?: string | null;
            }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=album,single,compilation&limit=50&offset=0&market=${market}`
            ).catch(() => ({ items: [], next: null })),
            fetchSpotifyWithAuth<{ items?: (SpotifyApiAlbum | null)[] }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=appears_on&limit=25&offset=0&market=${market}`
            ).catch(() => ({ items: [] })),
          ]);

          let page2Items: (SpotifyApiAlbum | null)[] = [];
          if (page1Res.next) {
            const page2Res = await fetchSpotifyWithAuth<{
              items?: (SpotifyApiAlbum | null)[];
            }>(
              req,
              `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=album,single,compilation&limit=50&offset=50&market=${market}`
            ).catch(() => ({ items: [] }));
            page2Items = page2Res.items || [];
          }

          const primaryRaw = [
            ...(page1Res.items || []),
            ...page2Items,
          ].filter((a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name));

          const appearsRaw = (appearsRes.items || []).filter(
            (a): a is SpotifyApiAlbum => Boolean(a && a.id && a.name)
          );

          const dedupedPrimary = deduplicateSpotifyAlbums(primaryRaw);
          const dedupedAppears = deduplicateSpotifyAlbums(appearsRaw);
          const seenAlbumIds = new Set<string>();
          const orderedAlbums: Array<{ album: SpotifyApiAlbum; rank: number }> =
            [];

          for (const alb of dedupedPrimary) {
            if (!alb.id || seenAlbumIds.has(alb.id)) continue;
            seenAlbumIds.add(alb.id);
            const grp = alb.album_group || alb.album_type || 'album';
            const rank = grp === 'album' ? 3 : grp === 'single' ? 2 : 1;
            orderedAlbums.push({ album: alb, rank });
          }
          for (const alb of dedupedAppears) {
            if (!alb.id || seenAlbumIds.has(alb.id)) continue;
            seenAlbumIds.add(alb.id);
            orderedAlbums.push({ album: alb, rank: 0 });
          }

          // Cap batched album detail lookups at 40 releases (2 Spotify API calls of 20 IDs)
          const albumsToFetch = orderedAlbums.slice(0, 40);
          const fullAlbums: Array<{
            album: SpotifyApiAlbum & {
              tracks?: { items?: (SpotifyApiTrack | null)[] };
            };
            rank: number;
          }> = [];

          for (let i = 0; i < albumsToFetch.length; i += 20) {
            const batch = albumsToFetch.slice(i, i + 20);
            const idsParam = batch
              .map((b) => b.album.id)
              .filter(Boolean)
              .join(',');
            if (!idsParam) continue;
            const rankById = new Map(
              batch.map((b) => [b.album.id || '', b.rank])
            );
            const batchRes = await fetchSpotifyWithAuth<{
              albums?: Array<
                | (SpotifyApiAlbum & {
                    tracks?: { items?: (SpotifyApiTrack | null)[] };
                  })
                | null
              >;
            }>(
              req,
              `https://api.spotify.com/v1/albums?ids=${encodeURIComponent(idsParam)}&market=${market}`
            ).catch(() => ({ albums: [] }));

            for (const fullAlb of batchRes.albums || []) {
              if (!fullAlb || !fullAlb.id) continue;
              fullAlbums.push({
                album: fullAlb,
                rank: rankById.get(fullAlb.id) ?? 1,
              });
            }
          }

          const trackMap = new Map<string, CatalogEntry>();
          const hasExactArtist = (t: SpotifyApiTrack) =>
            (t.artists || []).some((a) => a?.id === id);

          const registerCandidate = (
            rawTrack: SpotifyApiTrack,
            albumObj: SpotifyApiAlbum | undefined,
            isPopular: boolean,
            groupRank: number
          ) => {
            if (!rawTrack.id || !rawTrack.name || !hasExactArtist(rawTrack)) {
              return;
            }
            const mapped = mapSpotifyTrack(rawTrack, albumObj);
            const titleNorm = normalizeCompare(mapped.title);
            if (!titleNorm) return;
            const artistIdsNorm = (mapped.artists || [])
              .map((a) => a.spotifyId || a.name)
              .sort()
              .join(',');
            const dedupeKey = `${titleNorm}::${artistIdsNorm}`;
            const existing = trackMap.get(dedupeKey);
            if (!existing) {
              trackMap.set(dedupeKey, {
                track: mapped,
                isPopular,
                groupRank,
                titleNorm,
                albumNorm: normalizeCompare(mapped.albumTitle || ''),
                artistIdsNorm,
              });
              return;
            }

            // Prefer popular track, playable copy, higher release rank (album > single > compilation > appears_on)
            const existingPlayable = existing.track.isPlayable !== false ? 1 : 0;
            const nextPlayable = mapped.isPlayable !== false ? 1 : 0;
            const betterPlayability = nextPlayable > existingPlayable;
            const samePlayabilityBetterRank =
              nextPlayable === existingPlayable &&
              (groupRank > existing.groupRank ||
                (groupRank === existing.groupRank &&
                  isPopular &&
                  !existing.isPopular));

            if (betterPlayability || samePlayabilityBetterRank) {
              trackMap.set(dedupeKey, {
                track: mapped,
                isPopular: existing.isPopular || isPopular,
                groupRank: Math.max(existing.groupRank, groupRank),
                titleNorm,
                albumNorm: normalizeCompare(mapped.albumTitle || ''),
                artistIdsNorm,
              });
            } else if (isPopular && !existing.isPopular) {
              existing.isPopular = true;
            }
          };

          for (const topTrk of topTracksRes.tracks || []) {
            if (topTrk) registerCandidate(topTrk, topTrk.album, true, 3);
          }

          for (const { album, rank } of fullAlbums) {
            for (const albTrk of album.tracks?.items || []) {
              if (albTrk) registerCandidate(albTrk, album, false, rank);
            }
          }

          return {
            entries: Array.from(trackMap.values()),
            indexedReleaseCount: fullAlbums.length,
          };
        }
      );

      const qNorm = normalizeCompare(q);
      const qTokens = qNorm.split(' ').filter((w) => w.length >= 1);

      const scored = catalogIndex.entries
        .map((entry) => {
          if (!qNorm) return { entry, score: 0 };
          const combined = `${entry.titleNorm} ${entry.albumNorm}`.trim();
          let score = 0;

          if (entry.titleNorm === qNorm) {
            score = 150;
          } else if (entry.titleNorm.startsWith(qNorm)) {
            score = 110;
          } else if (entry.titleNorm.includes(qNorm)) {
            score = 82;
          } else if (
            qTokens.length > 0 &&
            qTokens.every((tok) => entry.titleNorm.includes(tok))
          ) {
            score = 68 + tokenSimilarity(qNorm, entry.titleNorm) * 20;
          } else if (entry.albumNorm.includes(qNorm)) {
            score = 52;
          } else if (
            qTokens.length > 0 &&
            qTokens.every((tok) => combined.includes(tok))
          ) {
            score = 44;
          } else {
            const sim = tokenSimilarity(qNorm, entry.titleNorm);
            if (sim >= 0.45) {
              score = sim * 52;
            }
          }

          if (score <= 0) return { entry, score: 0 };
          if (entry.isPopular) score += 10;
          score += entry.groupRank * 2;
          return { entry, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return (b.entry.track.releaseDate || '').localeCompare(
            a.entry.track.releaseDate || ''
          );
        });

      const page = scored
        .slice(offset, offset + limit)
        .map((s) => s.entry.track);
      const nextOffset =
        offset + page.length < scored.length ? offset + page.length : null;

      res.json({
        artistId: `sp-art-${id}`,
        query: q,
        tracks: page,
        total: scored.length,
        hasMore: nextOffset !== null,
        nextOffset,
        indexedReleaseCount: catalogIndex.indexedReleaseCount,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Spotify Artist Follow / Unfollow
  app.post('/api/spotify/artist/follow', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const id = stripSpotifyPrefix(
      String((req.body as { id?: unknown })?.id || req.query.id || ''),
      'sp-art-'
    );
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify artist ID.' });
      return;
    }
    try {
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/me/following?type=artist&ids=${encodeURIComponent(id)}`,
        { method: 'PUT', allowEmpty: true }
      );
      res.json({ ok: true, isFollowing: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.delete('/api/spotify/artist/follow', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const id = stripSpotifyPrefix(
      String((req.body as { id?: unknown })?.id || req.query.id || ''),
      'sp-art-'
    );
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify artist ID.' });
      return;
    }
    try {
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/me/following?type=artist&ids=${encodeURIComponent(id)}`,
        { method: 'DELETE', allowEmpty: true }
      );
      res.json({ ok: true, isFollowing: false });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Full Spotify Album Page (metadata + paginated multi-disc tracklist + save state)
  app.get('/api/spotify/album', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.query.id || ''), 'sp-alb-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify album ID.' });
      return;
    }
    const scopeSet = getSessionScopeSet(session);
    const market =
      session?.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    const saveSupported =
      scopeSet.has('user-library-read') && scopeSet.has('user-library-modify');

    try {
      const albumCore = await cachedFetch(
        `sp:album:v1:${sid || 'anon'}:${session?.userId || 'sp'}:${id}:${market}`,
        10 * 60 * 1000,
        async () => {
          const alb = await fetchSpotifyWithAuth<
            SpotifyApiAlbum & {
              tracks?: {
                items?: (SpotifyApiTrack | null)[];
                next?: string | null;
                total?: number;
              };
            }
          >(
            req,
            `https://api.spotify.com/v1/albums/${encodeURIComponent(id)}?market=${market}`
          );

          const rawTracks: SpotifyApiTrack[] = (alb.tracks?.items || []).filter(
            (t): t is SpotifyApiTrack => Boolean(t && t.id && t.name)
          );

          let nextUrl = alb.tracks?.next || null;
          let pageGuard = 0;
          while (nextUrl && pageGuard < 5) {
            pageGuard += 1;
            const page = await fetchSpotifyWithAuth<{
              items?: (SpotifyApiTrack | null)[];
              next?: string | null;
            }>(req, nextUrl);
            for (const item of page.items || []) {
              if (item && item.id && item.name) rawTracks.push(item);
            }
            nextUrl = page.next || null;
          }

          const tracks = rawTracks.map((t) => mapSpotifyTrack(t, alb));
          const totalDurationSec = tracks.reduce((sum, t) => sum + t.duration, 0);
          const summary = mapSpotifyAlbumSummary(alb);

          return {
            ...summary,
            albumType: summary.primaryType,
            totalTracks: alb.total_tracks || tracks.length,
            totalDurationSec,
            label: alb.label || '',
            copyrights: (alb.copyrights || [])
              .map((c) => c.text || '')
              .filter(Boolean)
              .slice(0, 2),
            tracks,
          };
        }
      );

      let isSaved: boolean | null = null;
      if (scopeSet.has('user-library-read')) {
        try {
          const savedCheck = await fetchSpotifyWithAuth<boolean[]>(
            req,
            `https://api.spotify.com/v1/me/albums/contains?ids=${encodeURIComponent(id)}`
          );
          if (Array.isArray(savedCheck)) {
            isSaved = Boolean(savedCheck[0]);
          }
        } catch {
          isSaved = null;
        }
      }

      res.json({
        ...albumCore,
        isSaved,
        saveSupported,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/album/save', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(
      String((req.body as { id?: unknown })?.id || req.query.id || ''),
      'sp-alb-'
    );
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify album ID.' });
      return;
    }
    try {
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/me/albums?ids=${encodeURIComponent(id)}`,
        { method: 'PUT', allowEmpty: true }
      );
      if (sid) deleteCachedByPrefix(`sp:home:${sid}`);
      res.json({ ok: true, isSaved: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.delete('/api/spotify/album/save', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(
      String((req.body as { id?: unknown })?.id || req.query.id || ''),
      'sp-alb-'
    );
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify album ID.' });
      return;
    }
    try {
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/me/albums?ids=${encodeURIComponent(id)}`,
        { method: 'DELETE', allowEmpty: true }
      );
      if (sid) deleteCachedByPrefix(`sp:home:${sid}`);
      res.json({ ok: true, isSaved: false });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Full Spotify Playlist Page (metadata + paginated tracks)
  app.get('/api/spotify/playlist', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.query.id || ''), 'sp-pl-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }
    const market =
      session?.country && /^[A-Z]{2}$/.test(session.country)
        ? session.country
        : 'US';
    try {
      const currentUserId = await ensureSessionUserId(req, sid, session);
      const payload = await cachedFetch(
        `sp:playlist:v2:${sid || 'anon'}:${id}:${market}`,
        3 * 60 * 1000,
        async () => {
          const pl = await fetchSpotifyWithAuth<
            SpotifyApiPlaylist & {
              tracks?: {
                total?: number;
                next?: string | null;
                items?: Array<{
                  added_at?: string | null;
                  track?: SpotifyApiTrack | null;
                } | null>;
              };
            }
          >(
            req,
            `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}?market=${market}`
          );

          const rawEntries: Array<{
            track: SpotifyApiTrack;
            addedAt?: string;
          }> = [];
          for (const entry of pl.tracks?.items || []) {
            const t = entry?.track;
            if (t && t.id && t.name && t.type !== 'episode') {
              rawEntries.push({
                track: t,
                addedAt: entry?.added_at || undefined,
              });
            }
          }

          let nextUrl = pl.tracks?.next || null;
          let pageGuard = 0;
          while (nextUrl && pageGuard < 25) {
            pageGuard += 1;
            const page = await fetchSpotifyWithAuth<{
              items?: Array<{
                added_at?: string | null;
                track?: SpotifyApiTrack | null;
              } | null>;
              next?: string | null;
            }>(req, nextUrl);
            for (const entry of page.items || []) {
              const t = entry?.track;
              if (t && t.id && t.name && t.type !== 'episode') {
                rawEntries.push({
                  track: t,
                  addedAt: entry?.added_at || undefined,
                });
              }
            }
            nextUrl = page.next || null;
          }

          const tracks = rawEntries.map(({ track: t, addedAt }) =>
            mapSpotifyTrack(t, undefined, undefined, addedAt)
          );
          const totalDurationSec = tracks.reduce((sum, t) => sum + t.duration, 0);
          return {
            id: `sp-pl-${pl.id || id}`,
            spotifyId: pl.id || id,
            title: pl.name || 'Spotify Playlist',
            ownerName: pl.owner?.display_name || 'Spotify',
            ownerId: pl.owner?.id || undefined,
            collaborative: Boolean(pl.collaborative),
            public: typeof pl.public === 'boolean' ? pl.public : null,
            snapshotId: pl.snapshot_id || undefined,
            description: cleanHtmlEntities(pl.description || ''),
            artwork: pickBestSpotifyImage(pl.images) || tracks[0]?.artwork || '',
            totalTracks: pl.tracks?.total ?? tracks.length,
            totalDurationSec,
            externalUrl: pl.external_urls?.spotify || null,
            tracks,
            hasMore: Boolean(nextUrl),
          };
        }
      );
      const canEdit = Boolean(
        currentUserId &&
          ((payload.ownerId && payload.ownerId === currentUserId) ||
            payload.collaborative)
      );
      res.json({
        ...payload,
        canEdit,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Create a Spotify Playlist
  app.post('/api/spotify/playlists', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const token = await ensureFreshSpotifyToken(req);
    if (!sid || !session || !token) {
      res.status(401).json({
        error: 'SPOTIFY_UNAUTHENTICATED',
        message: 'Connect your Spotify account to create a Spotify playlist.',
      });
      return;
    }

    const scopeSet = getSessionScopeSet(session);
    const body = (req.body || {}) as {
      name?: unknown;
      description?: unknown;
      isPublic?: unknown;
    };
    const isPublic = body.isPublic === true;
    const neededScope = isPublic ? 'playlist-modify-public' : 'playlist-modify-private';
    if (
      !scopeSet.has(neededScope) &&
      !scopeSet.has('playlist-modify-public') &&
      !scopeSet.has('playlist-modify-private')
    ) {
      res.status(403).json({
        error: 'SPOTIFY_INSUFFICIENT_SCOPE',
        message:
          'Reconnect Spotify to grant playlist modification permissions, or create a VYBE local playlist.',
      });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '';
    if (!name || name.length > 100) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Playlist title must be between 1 and 100 characters.',
      });
      return;
    }

    try {
      const userId = await ensureSessionUserId(req, sid, session);
      const targetUrl = userId
        ? `https://api.spotify.com/v1/users/${encodeURIComponent(userId)}/playlists`
        : 'https://api.spotify.com/v1/me/playlists';

      const created = await fetchSpotifyWithAuth<SpotifyApiPlaylist>(req, targetUrl, {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          public: isPublic,
        }),
      });

      if (sid) deleteCachedByPrefix(`sp:home:${sid}`);
      const mapped = mapSpotifyPlaylistSummary(created, userId);
      res.status(201).json({
        ...mapped,
        canEdit: true,
        totalTracks: 0,
        totalDurationSec: 0,
        tracks: [],
        hasMore: false,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Update Spotify Playlist Details (name / description / public)
  app.put('/api/spotify/playlists/:id', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.params.id || ''), 'sp-pl-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }
    const body = (req.body || {}) as {
      name?: unknown;
      description?: unknown;
      isPublic?: unknown;
    };
    const updatePayload: Record<string, unknown> = {};
    if (typeof body.name === 'string') {
      const trimmed = body.name.trim();
      if (!trimmed || trimmed.length > 100) {
        res.status(400).json({
          error: 'INVALID_PARAMS',
          message: 'Playlist title must be between 1 and 100 characters.',
        });
        return;
      }
      updatePayload.name = trimmed;
    }
    if (typeof body.description === 'string') {
      updatePayload.description = body.description.trim().slice(0, 300);
    }
    if (typeof body.isPublic === 'boolean') {
      updatePayload.public = body.isPublic;
    }
    if (Object.keys(updatePayload).length === 0) {
      res.status(400).json({ error: 'INVALID_PARAMS', message: 'No fields to update.' });
      return;
    }

    try {
      await fetchSpotifyWithAuth<void>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updatePayload),
          allowEmpty: true,
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${sid}`);
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Upload Custom Square JPEG Cover to Spotify Playlist (<= 256 KB base64 JPEG limit)
  app.put(
    '/api/spotify/playlists/:id/images',
    express.json({ limit: '512kb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const cfg = getSpotifyConfig();
      if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const { sid, session } = await getSpotifySessionFromReq(req);
      const token = await ensureFreshSpotifyToken(req);
      if (!sid || !session || !token) {
        res.status(401).json({
          error: 'SPOTIFY_UNAUTHENTICATED',
          message: 'Connect Spotify to update playlist cover artwork.',
        });
        return;
      }
      const scopeSet = getSessionScopeSet(session);
      if (!scopeSet.has('ugc-image-upload')) {
        res.status(403).json({
          error: 'SPOTIFY_INSUFFICIENT_SCOPE',
          message:
            'Reconnect Spotify in Settings to grant custom playlist cover upload permission (ugc-image-upload).',
        });
        return;
      }

      const id = stripSpotifyPrefix(String(req.params.id || ''), 'sp-pl-');
      if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
        res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
        return;
      }

      const rawInput =
        typeof (req.body as { imageBase64?: unknown })?.imageBase64 === 'string'
          ? ((req.body as { imageBase64: string }).imageBase64 || '').trim()
          : '';
      const cleanBase64 = rawInput
        .replace(/^data:image\/jpeg;base64,/i, '')
        .replace(/\s+/g, '');

      if (
        !cleanBase64 ||
        !/^[A-Za-z0-9+/=]+$/.test(cleanBase64) ||
        Buffer.byteLength(cleanBase64, 'utf8') > 256 * 1024
      ) {
        res.status(400).json({
          error: 'INVALID_IMAGE',
          message: 'Playlist cover must be a base64 JPEG within 256 KB.',
        });
        return;
      }

      const decoded = Buffer.from(cleanBase64, 'base64');
      if (
        decoded.length < 32 ||
        decoded[0] !== 0xff ||
        decoded[1] !== 0xd8 ||
        decoded[2] !== 0xff
      ) {
        res.status(400).json({
          error: 'INVALID_IMAGE',
          message: 'Playlist cover must be a valid JPEG image.',
        });
        return;
      }

      try {
        await fetchSpotifyWithAuth<void>(
          req,
          `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/images`,
          {
            method: 'PUT',
            contentType: 'image/jpeg',
            body: cleanBase64,
            allowEmpty: true,
          }
        );
        deleteCachedByPrefix(`sp:playlist:v1:${id}`);
        if (sid) {
          deleteCachedByPrefix(`sp:playlist:v2:${sid}:${id}`);
          deleteCachedByPrefix(`sp:home:${sid}`);
        }
        res.json({ ok: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // Add Tracks to Spotify Playlist
  app.post('/api/spotify/playlists/:id/tracks', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.params.id || ''), 'sp-pl-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }
    const body = (req.body || {}) as { uris?: unknown; position?: unknown };
    const uris = Array.isArray(body.uris)
      ? body.uris
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter((u) => /^spotify:track:[A-Za-z0-9]{10,40}$/.test(u))
      : [];
    if (uris.length === 0 || uris.length > 100) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Provide 1 to 100 valid Spotify track URIs.',
      });
      return;
    }
    const position =
      typeof body.position === 'number' && Number.isInteger(body.position) && body.position >= 0
        ? body.position
        : undefined;

    try {
      const result = await fetchSpotifyWithAuth<{ snapshot_id?: string }>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/tracks`,
        {
          method: 'POST',
          body: JSON.stringify({
            uris,
            ...(position !== undefined ? { position } : {}),
          }),
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${sid}`);
      }
      res.json({ ok: true, snapshotId: result?.snapshot_id || null });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Remove Tracks from Spotify Playlist
  app.delete('/api/spotify/playlists/:id/tracks', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.params.id || ''), 'sp-pl-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }

    const body = (req.body || {}) as {
      tracks?: Array<{ uri?: unknown; positions?: unknown }>;
      uris?: unknown;
      snapshotId?: unknown;
    };

    const tracksPayload: Array<{ uri: string; positions?: number[] }> = [];
    if (Array.isArray(body.tracks)) {
      for (const item of body.tracks) {
        const uri = typeof item?.uri === 'string' ? item.uri.trim() : '';
        if (!/^spotify:track:[A-Za-z0-9]{10,40}$/.test(uri)) continue;
        const positions = Array.isArray(item.positions)
          ? item.positions.filter(
              (p): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 0
            )
          : undefined;
        tracksPayload.push(
          positions && positions.length > 0 ? { uri, positions } : { uri }
        );
      }
    } else if (Array.isArray(body.uris)) {
      for (const rawUri of body.uris) {
        const uri = typeof rawUri === 'string' ? rawUri.trim() : '';
        if (/^spotify:track:[A-Za-z0-9]{10,40}$/.test(uri)) {
          tracksPayload.push({ uri });
        }
      }
    }

    if (tracksPayload.length === 0 || tracksPayload.length > 100) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Provide 1 to 100 valid Spotify tracks to remove.',
      });
      return;
    }
    const snapshotId =
      typeof body.snapshotId === 'string' && body.snapshotId.trim()
        ? body.snapshotId.trim()
        : undefined;

    try {
      const result = await fetchSpotifyWithAuth<{ snapshot_id?: string }>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/tracks`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            tracks: tracksPayload,
            ...(snapshotId ? { snapshot_id: snapshotId } : {}),
          }),
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${sid}`);
      }
      res.json({ ok: true, snapshotId: result?.snapshot_id || null });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Reorder Tracks in Spotify Playlist
  app.put('/api/spotify/playlists/:id/tracks', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const { sid, session } = await getSpotifySessionFromReq(req);
    const id = stripSpotifyPrefix(String(req.params.id || ''), 'sp-pl-');
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid Spotify playlist ID.' });
      return;
    }
    const body = (req.body || {}) as {
      rangeStart?: unknown;
      insertBefore?: unknown;
      rangeLength?: unknown;
      snapshotId?: unknown;
    };
    const rangeStart = Number(body.rangeStart);
    const insertBefore = Number(body.insertBefore);
    const rangeLength =
      body.rangeLength === undefined ? 1 : Number(body.rangeLength);

    if (
      !Number.isInteger(rangeStart) ||
      rangeStart < 0 ||
      !Number.isInteger(insertBefore) ||
      insertBefore < 0 ||
      !Number.isInteger(rangeLength) ||
      rangeLength < 1
    ) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Valid integer reorder positions are required.',
      });
      return;
    }
    const snapshotId =
      typeof body.snapshotId === 'string' && body.snapshotId.trim()
        ? body.snapshotId.trim()
        : undefined;

    try {
      const result = await fetchSpotifyWithAuth<{ snapshot_id?: string }>(
        req,
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(id)}/tracks`,
        {
          method: 'PUT',
          body: JSON.stringify({
            range_start: rangeStart,
            insert_before: insertBefore,
            range_length: rangeLength,
            ...(snapshotId ? { snapshot_id: snapshotId } : {}),
          }),
        }
      );
      deleteCachedByPrefix(`sp:playlist:v1:${id}`);
      if (sid) {
        deleteCachedByPrefix(`sp:playlist:v2:${sid}:${id}`);
        deleteCachedByPrefix(`sp:home:${sid}`);
      }
      res.json({ ok: true, snapshotId: result?.snapshot_id || null });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  async function requireSpotifyPremiumSession(req: Request): Promise<void> {
    const { sid, session } = await getSpotifySessionFromReq(req);
    if (!sid || !session) return;
    if (
      normalizeSpotifySubscriptionTier(session.product) === 'unknown' &&
      session.accessToken
    ) {
      await hydrateSpotifyProfileIfNeeded(sid, session, true);
    }
    const latest = await getUserSpotifyConnection(sid);
    if (latest && normalizeSpotifySubscriptionTier(latest.product) === 'free') {
      throw new HttpError(
        403,
        'SPOTIFY_PREMIUM_REQUIRED',
        'Spotify Connect playback control requires Spotify Premium. On Spotify Free you can browse the catalog, search, and play available 30-second previews or local tracks.',
        false
      );
    }
  }

  // Read-only current Spotify playback state for external/SDK/cross-device synchronization
  app.get('/api/spotify/player/state', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const data = await fetchSpotifyWithAuth<
        | {
            is_playing?: boolean;
            progress_ms?: number | null;
            timestamp?: number;
            currently_playing_type?: string;
            actions?: {
              disallows?: Record<string, boolean>;
            } | null;
            device?: {
              id?: string | null;
              name?: string;
              type?: string;
              is_active?: boolean;
              is_private_session?: boolean;
              is_restricted?: boolean;
              volume_percent?: number | null;
              supports_volume?: boolean;
            } | null;
            item?: SpotifyApiTrack | null;
          }
        | undefined
      >(req, 'https://api.spotify.com/v1/me/player', {
        allowEmpty: false,
      });
      const mappedDevice =
        data?.device && data.device.name
          ? {
              id: String(data.device.id || ''),
              name: data.device.name || 'Spotify Device',
              type: data.device.type || 'Speaker',
              isActive: Boolean(data.device.is_active),
              isPrivateSession: Boolean(data.device.is_private_session),
              isRestricted: Boolean(data.device.is_restricted),
              volumePercent:
                typeof data.device.volume_percent === 'number'
                  ? data.device.volume_percent
                  : null,
              supportsVolume: Boolean(data.device.supports_volume),
            }
          : null;

      const currentlyPlayingType =
        data?.currently_playing_type === 'ad'
          ? 'ad'
          : data?.currently_playing_type === 'episode'
            ? 'episode'
            : data?.currently_playing_type === 'track'
              ? 'track'
              : data?.item?.id
                ? 'track'
                : 'unknown';

      const isAdPlaying = Boolean(
        data &&
          currentlyPlayingType === 'ad' &&
          (data.is_playing || mappedDevice?.isActive)
      );

      if (isAdPlaying) {
        const rawDisallows = data?.actions?.disallows || {};
        res.json({
          isPlaying: Boolean(data?.is_playing),
          isAdPlaying: true,
          currentlyPlayingType: 'ad',
          progressSec:
            typeof data?.progress_ms === 'number' ? data.progress_ms / 1000 : 0,
          durationSec:
            typeof data?.item?.duration_ms === 'number' && data.item.duration_ms > 0
              ? Math.round(data.item.duration_ms / 1000)
              : 0,
          timestamp:
            typeof data?.timestamp === 'number' ? data.timestamp : Date.now(),
          device: mappedDevice,
          disallows: {
            seeking: true,
            skipping_next: true,
            skipping_prev: true,
            ...rawDisallows,
          },
          track: null,
        });
        return;
      }

      if (
        !data ||
        !data.item ||
        !data.item.id ||
        currentlyPlayingType === 'episode'
      ) {
        res.json({
          isPlaying: false,
          isAdPlaying: false,
          currentlyPlayingType,
          progressSec: 0,
          durationSec: 0,
          timestamp: Date.now(),
          device: mappedDevice,
          disallows: data?.actions?.disallows || {},
          track: null,
        });
        return;
      }
      res.json({
        isPlaying: Boolean(data.is_playing),
        isAdPlaying: false,
        currentlyPlayingType: 'track',
        progressSec:
          typeof data.progress_ms === 'number' ? data.progress_ms / 1000 : 0,
        durationSec: data.item.duration_ms
          ? Math.round(data.item.duration_ms / 1000)
          : 0,
        timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
        device: mappedDevice,
        disallows: data.actions?.disallows || {},
        track: mapSpotifyTrack(data.item),
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Read current remote Spotify playback queue (read-only per Spotify Web API)
  app.get('/api/spotify/player/queue', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const data = await fetchSpotifyWithAuth<
        | {
            currently_playing?: SpotifyApiTrack | null;
            queue?: Array<SpotifyApiTrack | null>;
          }
        | undefined
      >(req, 'https://api.spotify.com/v1/me/player/queue', {
        allowEmpty: false,
      });

      const currentlyPlaying =
        data?.currently_playing && data.currently_playing.id
          ? mapSpotifyTrack(data.currently_playing)
          : null;
      const queue = (data?.queue || [])
        .filter((item): item is SpotifyApiTrack => Boolean(item && item.id))
        .slice(0, 30)
        .map((item) => mapSpotifyTrack(item));

      res.json({ currentlyPlaying, queue });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Add Track to Active Spotify Connect / Web Playback Device Queue
  app.post('/api/spotify/player/queue', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { uri?: unknown; deviceId?: unknown };
    const uri = typeof body.uri === 'string' ? body.uri.trim() : '';
    if (!/^spotify:track:[A-Za-z0-9]{10,40}$/.test(uri)) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Valid Spotify track URI is required.',
      });
      return;
    }
    const deviceId =
      typeof body.deviceId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;

    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/queue');
      url.searchParams.set('uri', uri);
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'POST',
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // List Active Spotify Connect Playback Devices
  app.get('/api/spotify/player/devices', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const data = await fetchSpotifyWithAuth<{
        devices?: Array<{
          id?: string | null;
          name?: string;
          type?: string;
          is_active?: boolean;
          is_private_session?: boolean;
          is_restricted?: boolean;
          volume_percent?: number | null;
          supports_volume?: boolean;
        }>;
      }>(req, 'https://api.spotify.com/v1/me/player/devices', {
        allowEmpty: false,
      });

      const devices = (data?.devices || [])
        .filter((d) => Boolean(d?.id))
        .map((d) => ({
          id: String(d.id),
          name: d.name || 'Spotify Device',
          type: d.type || 'Speaker',
          isActive: Boolean(d.is_active),
          isPrivateSession: Boolean(d.is_private_session),
          isRestricted: Boolean(d.is_restricted),
          volumePercent:
            typeof d.volume_percent === 'number' ? d.volume_percent : null,
          supportsVolume: Boolean(d.supports_volume),
        }));

      res.json({ devices });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Transfer Spotify Connect Playback to a Selected Active Device
  app.post('/api/spotify/player/transfer', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { deviceId?: unknown; play?: unknown };
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : '';

    if (!deviceId) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'A valid Spotify Connect deviceId is required.',
      });
      return;
    }

    const play = body.play === true;

    try {
      await requireSpotifyPremiumSession(req);
      await fetchSpotifyWithAuth<void>(
        req,
        'https://api.spotify.com/v1/me/player',
        {
          method: 'PUT',
          body: JSON.stringify({
            device_ids: [deviceId],
            play,
          }),
          allowEmpty: true,
        }
      );
      res.json({ ok: true, deviceId });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Start Playback on a Specific Active Spotify Connect Device
  app.post('/api/spotify/player/play', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const body = (req.body || {}) as {
      uri?: unknown;
      uris?: unknown;
      deviceId?: unknown;
      positionMs?: unknown;
    };

    const uris: string[] = [];
    if (Array.isArray(body.uris)) {
      for (const item of body.uris) {
        const u = typeof item === 'string' ? item.trim() : '';
        if (/^spotify:track:[A-Za-z0-9]{10,40}$/.test(u)) uris.push(u);
      }
    } else if (
      typeof body.uri === 'string' &&
      /^spotify:track:[A-Za-z0-9]{10,40}$/.test(body.uri.trim())
    ) {
      uris.push(body.uri.trim());
    }

    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;

    if (uris.length === 0) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Provide at least one valid Spotify track URI.',
      });
      return;
    }

    const positionMs =
      typeof body.positionMs === 'number' &&
      Number.isFinite(body.positionMs) &&
      body.positionMs >= 0
        ? Math.round(body.positionMs)
        : undefined;

    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/play');
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'PUT',
        body: JSON.stringify({
          uris: uris.slice(0, 50),
          ...(positionMs !== undefined ? { position_ms: positionMs } : {}),
        }),
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Set Volume on Active Spotify Connect Device
  app.put('/api/spotify/player/volume', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const body = (req.body || {}) as {
      volumePercent?: unknown;
      deviceId?: unknown;
    };

    if (
      typeof body.volumePercent !== 'number' ||
      !Number.isFinite(body.volumePercent)
    ) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'volumePercent (0..100) is required.',
      });
      return;
    }

    const volumePercent = Math.max(
      0,
      Math.min(100, Math.round(body.volumePercent))
    );
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;

    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/volume');
      url.searchParams.set('volume_percent', String(volumePercent));
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'PUT',
        allowEmpty: true,
      });
      res.json({ ok: true, volumePercent });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Remote Spotify Connect Transport Controls (Pause, Resume, Next, Previous, Seek)
  app.post('/api/spotify/player/pause', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { deviceId?: unknown };
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;
    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/pause');
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'PUT',
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/player/resume', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { deviceId?: unknown };
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;
    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/play');
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'PUT',
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/player/next', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { deviceId?: unknown };
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;
    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/next');
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'POST',
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/player/previous', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { deviceId?: unknown };
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;
    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/previous');
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'POST',
        allowEmpty: true,
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/spotify/player/seek', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getSpotifyConfig();
    if (!assertAllowedPostOrigin(req, cfg.redirectOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const body = (req.body || {}) as { positionMs?: unknown; deviceId?: unknown };
    if (
      typeof body.positionMs !== 'number' ||
      !Number.isFinite(body.positionMs) ||
      body.positionMs < 0
    ) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Valid non-negative positionMs is required.',
      });
      return;
    }
    const positionMs = Math.max(0, Math.min(86_400_000, Math.round(body.positionMs)));
    const deviceId =
      typeof body.deviceId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(body.deviceId.trim())
        ? body.deviceId.trim()
        : undefined;
    try {
      await requireSpotifyPremiumSession(req);
      const url = new URL('https://api.spotify.com/v1/me/player/seek');
      url.searchParams.set('position_ms', String(positionMs));
      if (deviceId) url.searchParams.set('device_id', deviceId);
      await fetchSpotifyWithAuth<void>(req, url.toString(), {
        method: 'PUT',
        allowEmpty: true,
      });
      res.json({ ok: true, positionMs });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  const PWA_ICON_BASENAMES = new Set([
    'favicon.ico',
    'favicon-32x32.png',
    'favicon-192x192.png',
    'apple-touch-icon.png',
    'vybe-logo.png',
    'pwa-192x192.png',
    'pwa-256x256.png',
    'pwa-512x512.png',
    'pwa-maskable-192x192.png',
    'pwa-maskable-512x512.png',
  ]);

  // Ensure PWA manifest, icons & service worker headers stay valid across dev & prod
  app.use((req: Request, res: Response, next) => {
    const reqBase = path.basename(req.path);
    if (req.path === '/manifest.webmanifest' || req.path === '/manifest.json') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
    } else if (
      req.path === '/sw.js' ||
      req.path === '/dev-sw.js' ||
      req.path === '/registerSW.js'
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (PWA_ICON_BASENAMES.has(reqBase) && req.path === `/${reqBase}`) {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    }
    next();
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
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'manifest.webmanifest' || base === 'manifest.json') {
            res.setHeader(
              'Content-Type',
              'application/manifest+json; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'no-cache');
          } else if (
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'index.html'
          ) {
            res.setHeader(
              'Cache-Control',
              'no-cache, no-store, must-revalidate'
            );
          } else if (PWA_ICON_BASENAMES.has(base)) {
            res.setHeader(
              'Cache-Control',
              'public, max-age=0, must-revalidate'
            );
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader(
              'Cache-Control',
              'public, max-age=31536000, immutable'
            );
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachRoomWebSocketServer(httpServer, (origin, req) =>
    isAllowedAppOrigin(origin, getSpotifyConfig().redirectOrigin, req)
  );
  attachPlaybackSyncWebSocketServer(
    httpServer,
    getAuthenticatedUser,
    (origin, req) =>
      isAllowedAppOrigin(origin, getSpotifyConfig().redirectOrigin, req)
  );

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VYBE server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VYBE server:', err);
  process.exit(1);
});
