import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// -----------------------------------------------------------------------------
// In-memory TTL Cache & Request Deduplication
// -----------------------------------------------------------------------------
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const apiCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (apiCache.size > 300) {
    const oldestKey = apiCache.keys().next().value;
    if (oldestKey) apiCache.delete(oldestKey);
  }
  apiCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) return hit;

  const inflight = inflightRequests.get(key);
  if (inflight) return inflight as Promise<T>;

  const promise = fetcher()
    .then((result) => {
      setCached(key, result, ttlMs);
      inflightRequests.delete(key);
      return result;
    })
    .catch((err) => {
      inflightRequests.delete(key);
      throw err;
    });

  inflightRequests.set(key, promise);
  return promise;
}

// -----------------------------------------------------------------------------
// Helpers: YouTube ISO-8601 Duration & Safe URL Validation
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

const ALLOWED_THUMB_HOSTS = new Set([
  'i.ytimg.com',
  'i1.ytimg.com',
  'i2.ytimg.com',
  'i3.ytimg.com',
  'i4.ytimg.com',
  'yt3.ggpht.com',
  'lh3.googleusercontent.com',
]);

// -----------------------------------------------------------------------------
// LRCLIB Cleaning & LRC Parsing
// -----------------------------------------------------------------------------
function cleanTrackTitleForLyrics(rawTitle: string, rawArtist: string): {
  title: string;
  artist: string;
} {
  let title = rawTitle
    .replace(/\[[^\]]*(official|video|audio|lyric|mv|4k|hd|live|visualizer)[^\]]*\]/gi, '')
    .replace(/\([^)]*(official|video|audio|lyric|mv|4k|hd|visualizer)[^)]*\)/gi, '')
    .replace(/\|.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist = rawArtist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  // Handle "Artist - Song Title" format common on YouTube
  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' - ').trim();
    if (left.length > 0 && right.length > 0) {
      if (!artist || left.toLowerCase().includes(artist.toLowerCase()) || artist.toLowerCase().includes(left.toLowerCase())) {
        artist = left;
        title = right;
      } else {
        title = right;
      }
    }
  }

  title = title
    .replace(/\((feat\.|ft\.)[^)]*\)/gi, '')
    .replace(/\[(feat\.|ft\.)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { title: title || rawTitle.trim(), artist };
}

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
    const text = row.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim();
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
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

function isReasonableLyricsMatch(
  candidate: LrcLibRecord,
  cleanTitle: string,
  cleanArtist: string,
  targetDuration: number
): boolean {
  if (candidate.instrumental) return true;
  if (!candidate.syncedLyrics && !candidate.plainLyrics) return false;

  if (
    targetDuration > 0 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 0
  ) {
    if (Math.abs(candidate.duration - targetDuration) > 18) {
      return false;
    }
  }

  const candTitle = (candidate.trackName || '').toLowerCase();
  const queryWords = cleanTitle
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);

  if (queryWords.length > 0 && candTitle) {
    const matchedWords = queryWords.filter((w) => candTitle.includes(w));
    if (matchedWords.length === 0) return false;
  }

  if (cleanArtist && candidate.artistName) {
    const candArtist = candidate.artistName.toLowerCase();
    const artistTokens = cleanArtist
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2);
    if (
      artistTokens.length > 0 &&
      !artistTokens.some((t) => candArtist.includes(t))
    ) {
      // Allow match only if title match is exact when artist differs
      if (candTitle !== cleanTitle.toLowerCase()) {
        return false;
      }
    }
  }

  return true;
}

// -----------------------------------------------------------------------------
// Express App & API Routes
// -----------------------------------------------------------------------------
class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function fetchYouTubeJson<T>(url: URL): Promise<T> {
  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json()) as T & {
    error?: {
      code?: number;
      message?: string;
      errors?: Array<{ reason?: string; message?: string }>;
    };
  };

  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || '';
    if (
      res.status === 403 &&
      (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')
    ) {
      throw new HttpError(
        429,
        'YOUTUBE_QUOTA_EXCEEDED',
        'YouTube API daily quota has been reached. Please try again later.'
      );
    }
    throw new HttpError(
      res.status >= 400 && res.status < 600 ? res.status : 502,
      'YOUTUBE_API_ERROR',
      data?.error?.message || 'YouTube Data API request failed.'
    );
  }

  return data;
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(500).json({ error: 'INTERNAL_ERROR', message: msg });
}

interface YouTubeVideoApiItem {
  id: string;
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
  contentDetails?: {
    duration?: string;
  };
  status?: {
    embeddable?: boolean;
  };
}

function mapVideoItem(item: YouTubeVideoApiItem) {
  const title = item.snippet?.title || 'Untitled Track';
  const channelTitle = item.snippet?.channelTitle || 'YouTube Artist';
  const duration = parseIsoDuration(item.contentDetails?.duration);
  const artwork = getThumbnailUrl(item.snippet?.thumbnails, item.id);
  const isOfficial =
    /-\s*Topic$/i.test(channelTitle) ||
    /VEVO$/i.test(channelTitle) ||
    /official/i.test(title);

  return {
    id: `yt-${item.id}`,
    youtubeVideoId: item.id,
    title,
    artistId: item.snippet?.channelId || `yt-ch-${channelTitle}`,
    artistName: channelTitle.replace(/\s*-\s*Topic$/i, ''),
    channelTitle,
    duration,
    artwork,
    publishedAt: item.snippet?.publishedAt || '',
    embeddable: item.status?.embeddable !== false,
    isOfficialHint: isOfficial,
  };
}

async function hydrateVideosByIds(
  videoIds: string[],
  apiKey: string
): Promise<Map<string, ReturnType<typeof mapVideoItem>>> {
  const unique = Array.from(new Set(videoIds.filter(Boolean))).slice(0, 25);
  const result = new Map<string, ReturnType<typeof mapVideoItem>>();
  if (unique.length === 0) return result;

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,contentDetails,status');
  url.searchParams.set('id', unique.join(','));
  url.searchParams.set('key', apiKey);

  const data = await fetchYouTubeJson<{ items?: YouTubeVideoApiItem[] }>(url);
  for (const item of data.items || []) {
    result.set(item.id, mapVideoItem(item));
  }
  return result;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');

  // Health & configuration status (never exposes secret values)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, youtubeConfigured: Boolean(getYouTubeKey()) });
  });

  app.get('/api/youtube/status', (_req: Request, res: Response) => {
    res.json({ configured: Boolean(getYouTubeKey()) });
  });

  // 1. Low-cost Music Discovery (chart=mostPopular costs 1 quota unit)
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
        15 * 60 * 1000,
        async () => {
          const url = new URL('https://www.googleapis.com/youtube/v3/videos');
          url.searchParams.set('part', 'snippet,contentDetails,status');
          url.searchParams.set('chart', 'mostPopular');
          url.searchParams.set('videoCategoryId', '10'); // Music
          url.searchParams.set('regionCode', region);
          url.searchParams.set('maxResults', '12');
          url.searchParams.set('key', apiKey);

          const data = await fetchYouTubeJson<{
            items?: YouTubeVideoApiItem[];
          }>(url);

          const tracks = (data.items || [])
            .map(mapVideoItem)
            .filter((t) => t.embeddable && t.duration > 30);

          return { tracks };
        }
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 2. Real YouTube Music Search (supports songs/videos, playlists, channels, pagination)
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

    const cacheKey = `yt:search:${filter}:${rawQ.toLowerCase()}:${pageToken}`;

    try {
      const payload = await cachedFetch(cacheKey, 10 * 60 * 1000, async () => {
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
        }>(searchUrl);

        const items = data.items || [];
        const videoIds = items
          .map((i) => i.id?.videoId)
          .filter((id): id is string => Boolean(id));

        const hydratedMap = await hydrateVideosByIds(videoIds, apiKey);

        const videos = videoIds
          .map((id) => hydratedMap.get(id))
          .filter((v): v is NonNullable<typeof v> => Boolean(v));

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

        return {
          videos,
          playlists,
          channels,
          nextPageToken: data.nextPageToken || null,
        };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 3. YouTube Playlist Items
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
        10 * 60 * 1000,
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
        }
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 4. YouTube Channel / Artist Videos (real channel metadata + uploads, no fabricated discographies)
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
        15 * 60 * 1000,
        async () => {
          const chUrl = new URL(
            'https://www.googleapis.com/youtube/v3/channels'
          );
          chUrl.searchParams.set('part', 'snippet,statistics');
          chUrl.searchParams.set('id', id);
          chUrl.searchParams.set('key', apiKey);

          const videosSearchUrl = new URL(
            'https://www.googleapis.com/youtube/v3/search'
          );
          videosSearchUrl.searchParams.set('part', 'snippet');
          videosSearchUrl.searchParams.set('channelId', id);
          videosSearchUrl.searchParams.set('type', 'video');
          videosSearchUrl.searchParams.set('order', 'viewCount');
          videosSearchUrl.searchParams.set('maxResults', '12');
          videosSearchUrl.searchParams.set('key', apiKey);

          const [chData, vidSearch] = await Promise.all([
            fetchYouTubeJson<{
              items?: Array<{
                snippet?: {
                  title?: string;
                  description?: string;
                  country?: string;
                  thumbnails?: Record<string, { url?: string }>;
                };
                statistics?: { subscriberCount?: string };
              }>;
            }>(chUrl),
            fetchYouTubeJson<{
              items?: Array<{ id?: { videoId?: string } }>;
            }>(videosSearchUrl),
          ]);

          const ch = chData.items?.[0];
          const videoIds = (vidSearch.items || [])
            .map((v) => v.id?.videoId)
            .filter((vid): vid is string => Boolean(vid));

          const hydrated = await hydrateVideosByIds(videoIds, apiKey);
          const tracks = videoIds
            .map((vid) => hydrated.get(vid))
            .filter((t): t is NonNullable<typeof t> => Boolean(t));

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
        }
      );

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5. LRCLIB Public Synchronized Lyrics Proxy
  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const durationNum = Number(req.query.duration || 0);

    if (!rawTitle || rawTitle.length > 180) {
      res.status(400).json({
        error: 'INVALID_PARAMS',
        message: 'Track title is required.',
      });
      return;
    }

    const cleaned = cleanTrackTitleForLyrics(rawTitle, rawArtist);
    const cacheKey = `lrclib:${cleaned.artist.toLowerCase()}:${cleaned.title.toLowerCase()}:${Math.round(durationNum)}`;

    try {
      const payload = await cachedFetch(cacheKey, 20 * 60 * 1000, async () => {
        const headers = {
          'User-Agent': 'VYBE-Music-Player/1.0 (https://lrclib.net)',
        };

        let matched: LrcLibRecord | null = null;

        // Try exact /api/get first when we have both artist and title
        if (cleaned.artist) {
          const getUrl = new URL('https://lrclib.net/api/get');
          getUrl.searchParams.set('track_name', cleaned.title);
          getUrl.searchParams.set('artist_name', cleaned.artist);
          if (durationNum > 0) {
            getUrl.searchParams.set('duration', String(Math.round(durationNum)));
          }

          const exactRes = await fetch(getUrl.toString(), {
            headers,
            signal: AbortSignal.timeout(6000),
          });
          if (exactRes.ok) {
            const candidate = (await exactRes.json()) as LrcLibRecord;
            if (
              isReasonableLyricsMatch(
                candidate,
                cleaned.title,
                cleaned.artist,
                durationNum
              )
            ) {
              matched = candidate;
            }
          }
        }

        // Fallback to /api/search if exact lookup missed
        if (!matched) {
          const searchUrl = new URL('https://lrclib.net/api/search');
          searchUrl.searchParams.set(
            'q',
            cleaned.artist
              ? `${cleaned.artist} ${cleaned.title}`
              : cleaned.title
          );

          const searchRes = await fetch(searchUrl.toString(), {
            headers,
            signal: AbortSignal.timeout(6000),
          });
          if (searchRes.ok) {
            const list = (await searchRes.json()) as LrcLibRecord[];
            // Prefer synced matches that pass validation
            matched =
              list.find(
                (item) =>
                  Boolean(item.syncedLyrics) &&
                  isReasonableLyricsMatch(
                    item,
                    cleaned.title,
                    cleaned.artist,
                    durationNum
                  )
              ) ||
              list.find((item) =>
                isReasonableLyricsMatch(
                  item,
                  cleaned.title,
                  cleaned.artist,
                  durationNum
                )
              ) ||
              null;
          }
        }

        if (!matched) {
          return {
            found: false,
            synced: false,
            instrumental: false,
            lines: null,
            plainLyrics: null,
            source: 'LRCLIB',
          };
        }

        const syncedLines = matched.syncedLyrics
          ? parseLrc(matched.syncedLyrics)
          : [];

        return {
          found: true,
          synced: syncedLines.length > 0,
          instrumental: Boolean(matched.instrumental),
          lines: syncedLines.length > 0 ? syncedLines : null,
          plainLyrics: matched.plainLyrics || null,
          matchedTrack: matched.trackName || cleaned.title,
          matchedArtist: matched.artistName || cleaned.artist,
          source: 'LRCLIB',
        };
      });

      res.json(payload);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 6. Strict Allowlisted Thumbnail Proxy (enables CORS canvas palette extraction safely)
  app.get('/api/thumbnail', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send('Invalid url');
      return;
    }

    if (
      parsed.protocol !== 'https:' ||
      !ALLOWED_THUMB_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      res.status(403).send('Host not allowed');
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Upstream error');
        return;
      }
      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Unsupported media type');
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 2 * 1024 * 1024) {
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
