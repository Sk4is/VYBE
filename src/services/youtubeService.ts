import {
  Track,
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
  YouTubeSearchResponse,
} from '../types/music';
import {
  getPersistentCache,
  getYouTubeClientGateStatus,
  noteYouTubeApiError,
  recordClientDuplicatePrevented,
  recordClientQuotaBlockedSkip,
  setPersistentCache,
} from './persistentCache';

interface ApiVideoDto {
  id: string;
  youtubeVideoId: string;
  title: string;
  originalTitle?: string;
  originalChannel?: string;
  featuredArtists?: string[];
  artistId: string;
  artistName: string;
  channelTitle: string;
  duration: number;
  artwork: string;
  youtubeArtwork?: string;
  publishedAt: string;
  embeddable: boolean;
  isOfficialHint: boolean;
}

function mapDtoToTrack(dto: ApiVideoDto): Track {
  const yearMatch = dto.publishedAt?.slice(0, 4);
  const ytArt = dto.youtubeArtwork || dto.artwork;
  return {
    id: dto.id,
    sourceType: 'youtube',
    youtubeVideoId: dto.youtubeVideoId,
    embeddable: dto.embeddable,
    isOfficialHint: dto.isOfficialHint,
    title: dto.title,
    originalTitle: dto.originalTitle || dto.title,
    originalChannel: dto.originalChannel || dto.channelTitle,
    featuredArtists: dto.featuredArtists || [],
    artistId: dto.artistId,
    channelId: dto.artistId,
    artistName: dto.artistName,
    albumId: dto.id,
    albumTitle: dto.isOfficialHint
      ? `${dto.artistName} · Single`
      : dto.channelTitle,
    trackNumber: 1,
    duration: dto.duration || 180,
    artwork: dto.artwork,
    youtubeArtwork: ytArt,
    officialArtwork: null,
    metadataStatus: 'pending',
    resolutionStatus: 'resolved',
    genre: yearMatch ? `YouTube · ${yearMatch}` : 'YouTube Music',
    sourceLabel: 'YouTube',
    lyrics: null,
  };
}

export class YouTubeServiceError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  externalSearchUrl?: string;
  constructor(
    status: number,
    code: string,
    message: string,
    externalSearchUrl?: string,
    retryable = false
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.externalSearchUrl = externalSearchUrl;
    this.retryable = retryable;
  }
}

const clientCache = new Map<string, { data: unknown; expiresAt: number }>();
const clientInflight = new Map<string, Promise<unknown>>();

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function fetchApiJson<T>(
  url: string,
  signal?: AbortSignal,
  cacheTtlMs = 0
): Promise<T> {
  if (cacheTtlMs > 0) {
    const hit = clientCache.get(url);
    if (hit && Date.now() < hit.expiresAt) {
      return hit.data as T;
    }
  }

  const inflight = clientInflight.get(url);
  if (inflight) {
    recordClientDuplicatePrevented();
    return withAbortSignal(inflight as Promise<T>, signal);
  }

  const requestPromise = (async () => {
    let res: globalThis.Response;
    try {
      res = await fetch(url);
    } catch {
      throw new YouTubeServiceError(
        0,
        'NETWORK_ERROR',
        'Network error reaching VYBE server. Check your connection and retry.',
        undefined,
        true
      );
    }

    let body: (T & {
      error?: string;
      message?: string;
      retryable?: boolean;
      externalSearchUrl?: string;
    }) | null = null;

    try {
      body = (await res.json()) as T & {
        error?: string;
        message?: string;
        retryable?: boolean;
        externalSearchUrl?: string;
      };
    } catch {
      body = null;
    }

    if (!res.ok || !body) {
      const errCode = body?.error || 'YOUTUBE_ERROR';
      const errMsg = body?.message || 'YouTube request failed.';
      if (
        errCode === 'YOUTUBE_QUOTA_EXCEEDED' ||
        errCode === 'YOUTUBE_RATE_LIMITED'
      ) {
        noteYouTubeApiError(errCode, errMsg);
      }
      throw new YouTubeServiceError(
        res.status,
        errCode,
        errMsg,
        body?.externalSearchUrl,
        Boolean(body?.retryable)
      );
    }

    if (cacheTtlMs > 0) {
      if (clientCache.size > 200) {
        const oldest = clientCache.keys().next().value;
        if (oldest) clientCache.delete(oldest);
      }
      clientCache.set(url, { data: body, expiresAt: Date.now() + cacheTtlMs });
    }

    return body;
  })();

  clientInflight.set(url, requestPromise);
  requestPromise.finally(() => {
    clientInflight.delete(url);
  });

  return withAbortSignal(requestPromise, signal);
}

export async function getYouTubeStatus(
  signal?: AbortSignal
): Promise<{ configured: boolean }> {
  try {
    return await fetchApiJson<{ configured: boolean }>(
      '/api/youtube/status',
      signal,
      60 * 1000
    );
  } catch {
    return { configured: false };
  }
}

export interface YouTubeDiagnostics {
  configured: boolean;
  quotaExhausted: boolean;
  quotaExhaustedUntil?: number | null;
  rateLimitCooldownUntil?: number | null;
  quotaResetHint: string | null;
  lastErrorCode: string | null;
  lastErrorMessage?: string | null;
  lastErrorAt: number | null;
  requestsMade?: number;
  estimatedUnitsUsed?: number;
  dailyQuotaLimit?: number;
  requestsByEndpoint?: Record<string, number>;
  cacheHits?: number;
  cacheMisses?: number;
  staleHits?: number;
  negativeHits?: number;
  duplicatesPrevented?: number;
  retriesPerformed?: number;
  cacheEntries: number;
  staleEntries: number;
  timestamp: number;
}

export async function getYouTubeDiagnostics(
  signal?: AbortSignal
): Promise<YouTubeDiagnostics | null> {
  try {
    return await fetchApiJson<YouTubeDiagnostics>(
      '/api/youtube/diagnostics',
      signal
    );
  } catch {
    return null;
  }
}

export async function discoverYouTubeMusic(
  signal?: AbortSignal
): Promise<Track[]> {
  const cacheKey = 'yt:discover:v1';
  const gate = getYouTubeClientGateStatus();
  const cached = await getPersistentCache<Track[]>(
    cacheKey,
    gate.quotaBlocked || gate.rateLimited
  );
  if (cached && cached.length > 0) {
    return cached;
  }

  if (gate.quotaBlocked || gate.rateLimited) {
    recordClientQuotaBlockedSkip();
    return [];
  }

  try {
    const data = await fetchApiJson<{ tracks: ApiVideoDto[] }>(
      '/api/youtube/discover',
      signal,
      10 * 60 * 1000
    );
    const mapped = (data.tracks || []).map(mapDtoToTrack);
    if (mapped.length > 0) {
      await setPersistentCache(cacheKey, 'search', mapped, 30 * 60 * 1000);
    }
    return mapped;
  } catch (err) {
    const stale = await getPersistentCache<Track[]>(cacheKey, true);
    if (stale && stale.length > 0) return stale;
    throw err;
  }
}

export async function searchYouTubeMusic(
  query: string,
  filter: 'all' | 'songs' | 'playlists' | 'channels' = 'all',
  pageToken?: string | null,
  signal?: AbortSignal
): Promise<YouTubeSearchResponse> {
  const params = new URLSearchParams({
    q: query,
    filter,
  });
  if (pageToken) params.set('pageToken', pageToken);

  const data = await fetchApiJson<{
    videos: ApiVideoDto[];
    playlists: YouTubePlaylistSummary[];
    channels: YouTubeChannelSummary[];
    nextPageToken: string | null;
  }>(`/api/youtube/search?${params.toString()}`, signal, 5 * 60 * 1000);

  return {
    videos: (data.videos || []).map(mapDtoToTrack),
    playlists: data.playlists || [],
    channels: data.channels || [],
    nextPageToken: data.nextPageToken || null,
  };
}

export interface MatchYouTubeOptions {
  album?: string;
  featured?: string[];
  excludeIds?: string[];
  recordingId?: string;
}

export async function matchYouTubeRecording(
  title: string,
  artist: string,
  duration = 0,
  signal?: AbortSignal,
  options?: MatchYouTubeOptions
): Promise<Track | null> {
  const params = new URLSearchParams({
    title,
    artist,
    duration: String(Math.round(duration || 0)),
  });
  if (options?.album) params.set('album', options.album);
  if (options?.recordingId) params.set('recordingId', options.recordingId);
  if (options?.featured && options.featured.length > 0) {
    params.set('featured', options.featured.join(', '));
  }
  if (options?.excludeIds && options.excludeIds.length > 0) {
    params.set('excludeIds', options.excludeIds.join(','));
  }

  const data = await fetchApiJson<{ track: ApiVideoDto | null }>(
    `/api/youtube/match-track?${params.toString()}`,
    signal,
    10 * 60 * 1000
  );
  return data.track ? mapDtoToTrack(data.track) : null;
}

export async function fetchYouTubePlaylist(
  playlistId: string,
  signal?: AbortSignal
): Promise<{
  id: string;
  title: string;
  description: string;
  channelTitle: string;
  artwork: string;
  tracks: Track[];
}> {
  const cacheKey = `yt:playlist:v1:${playlistId}`;
  const gate = getYouTubeClientGateStatus();
  const cached = await getPersistentCache<{
    id: string;
    title: string;
    description: string;
    channelTitle: string;
    artwork: string;
    tracks: Track[];
  }>(cacheKey, gate.quotaBlocked || gate.rateLimited);
  if (cached) return cached;

  if (gate.quotaBlocked || gate.rateLimited) {
    recordClientQuotaBlockedSkip();
    throw new YouTubeServiceError(
      gate.quotaBlocked ? 429 : 503,
      gate.quotaBlocked ? 'YOUTUBE_QUOTA_EXCEEDED' : 'YOUTUBE_RATE_LIMITED',
      gate.message || 'YouTube API temporarily unavailable.'
    );
  }

  try {
    const data = await fetchApiJson<{
      id: string;
      title: string;
      description: string;
      channelTitle: string;
      artwork: string;
      tracks: ApiVideoDto[];
    }>(`/api/youtube/playlist?id=${encodeURIComponent(playlistId)}`, signal, 10 * 60 * 1000);

    const mapped = {
      ...data,
      tracks: (data.tracks || []).map(mapDtoToTrack),
    };
    await setPersistentCache(cacheKey, 'album', mapped, 6 * 60 * 60 * 1000);
    return mapped;
  } catch (err) {
    const stale = await getPersistentCache<{
      id: string;
      title: string;
      description: string;
      channelTitle: string;
      artwork: string;
      tracks: Track[];
    }>(cacheKey, true);
    if (stale) return stale;
    throw err;
  }
}

export async function fetchYouTubeChannel(
  channelId: string,
  signal?: AbortSignal
): Promise<{
  id: string;
  name: string;
  description: string;
  country: string;
  subscriberCount: string | null;
  artwork: string;
  tracks: Track[];
}> {
  const cacheKey = `yt:channel:v1:${channelId}`;
  const gate = getYouTubeClientGateStatus();
  const cached = await getPersistentCache<{
    id: string;
    name: string;
    description: string;
    country: string;
    subscriberCount: string | null;
    artwork: string;
    tracks: Track[];
  }>(cacheKey, gate.quotaBlocked || gate.rateLimited);
  if (cached) return cached;

  if (gate.quotaBlocked || gate.rateLimited) {
    recordClientQuotaBlockedSkip();
    throw new YouTubeServiceError(
      gate.quotaBlocked ? 429 : 503,
      gate.quotaBlocked ? 'YOUTUBE_QUOTA_EXCEEDED' : 'YOUTUBE_RATE_LIMITED',
      gate.message || 'YouTube API temporarily unavailable.'
    );
  }

  try {
    const data = await fetchApiJson<{
      id: string;
      name: string;
      description: string;
      country: string;
      subscriberCount: string | null;
      artwork: string;
      tracks: ApiVideoDto[];
    }>(`/api/youtube/channel?id=${encodeURIComponent(channelId)}`, signal, 10 * 60 * 1000);

    const mapped = {
      ...data,
      tracks: (data.tracks || []).map(mapDtoToTrack),
    };
    await setPersistentCache(cacheKey, 'artist', mapped);
    return mapped;
  } catch (err) {
    const stale = await getPersistentCache<{
      id: string;
      name: string;
      description: string;
      country: string;
      subscriberCount: string | null;
      artwork: string;
      tracks: Track[];
    }>(cacheKey, true);
    if (stale) return stale;
    throw err;
  }
}
