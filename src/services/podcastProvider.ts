import type {
  PodcastDetailData,
  PodcastDiscoverResponse,
  PodcastEpisode,
  PodcastEpisodeProgress,
  PodcastLibraryResponse,
  PodcastSearchResponse,
  PodcastShowSummary,
  PodcastVideoResolutionResponse,
  PodcastVideoSource,
  Track,
} from '../types/music';

async function parseJsonOrThrow<T>(resp: Response): Promise<T> {
  const data = (await resp.json().catch(() => null)) as
    | (T & { message?: string; error?: string })
    | null;
  if (!resp.ok || !data) {
    throw new Error(
      data?.message || data?.error || `Podcast request failed (${resp.status})`
    );
  }
  return data;
}

export function episodeToPlayableTrack(ep: PodcastEpisode): Track {
  return {
    id: ep.id,
    sourceType: 'podcast',
    mediaKind: 'podcast',
    isPlayable: ep.playable && Boolean(ep.enclosureUrl || ep.videoUrl),
    title: ep.title,
    artistId: ep.podcastId,
    artistName: ep.podcastTitle,
    albumId: ep.podcastId,
    albumTitle: ep.podcastTitle,
    releaseDate: ep.releaseDateIso || undefined,
    trackNumber: ep.episodeNumber ?? 1,
    duration: ep.durationSec > 0 ? ep.durationSec : 0,
    artwork: ep.artwork || '',
    genre: ep.categories?.[0] || 'Podcast',
    sourceLabel: ep.publisher || ep.podcastTitle || 'Podcast',
    audioUrl: ep.enclosureUrl || ep.videoUrl || '',
    videoUrl: ep.videoUrl,
    videoType: ep.videoType,
    youtubeVideoId: ep.youtubeVideoId,
    spotifyEpisodeUri: ep.spotifyEpisodeUri,
    videoSources: ep.videoSources,
    hasVideo: Boolean(
      ep.hasVideo ||
        ep.videoUrl ||
        ep.youtubeVideoId ||
        ep.spotifyEpisodeUri ||
        (ep.videoSources && ep.videoSources.length > 0)
    ),
    lyrics: null,
    podcastId: ep.podcastId,
    podcastTitle: ep.podcastTitle,
    episodeGuid: ep.guid,
    feedUrl: ep.feedUrl,
    publishedAt: ep.publishedAt,
    episodeDescription: ep.description,
  };
}

export async function resolvePodcastEpisodeVideoApi(
  params: {
    episodeId: string;
    podcastId?: string;
    podcastTitle?: string;
    episodeTitle?: string;
    publisher?: string;
    feedUrl?: string;
    language?: string | null;
    durationSec?: number;
    publishedAt?: number | null;
    episodeNumber?: number | null;
    videoUrl?: string;
    videoType?: string;
    youtubeVideoId?: string;
    spotifyEpisodeUri?: string;
    videoSources?: PodcastVideoSource[];
    forceRefresh?: boolean;
  },
  signal?: AbortSignal
): Promise<PodcastVideoResolutionResponse> {
  const resp = await fetch('/api/podcasts/resolve-video', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<PodcastVideoResolutionResponse>(resp);
}

export async function searchPodcastsApi(
  query: string,
  options: {
    type?: 'all' | 'shows' | 'episodes';
    limit?: number;
    offset?: number;
    signal?: AbortSignal;
  } = {}
): Promise<PodcastSearchResponse> {
  const url = new URL('/api/podcasts/search', window.location.origin);
  url.searchParams.set('q', query);
  if (options.type) url.searchParams.set('type', options.type);
  if (options.limit) url.searchParams.set('limit', String(options.limit));
  if (typeof options.offset === 'number' && options.offset > 0) {
    url.searchParams.set('offset', String(options.offset));
  }
  const resp = await fetch(url.toString(), {
    credentials: 'include',
    signal: options.signal,
  });
  return parseJsonOrThrow<PodcastSearchResponse>(resp);
}

export async function discoverPodcastsApi(
  options: { category?: string; limit?: number; signal?: AbortSignal } = {}
): Promise<PodcastDiscoverResponse> {
  const url = new URL('/api/podcasts/discover', window.location.origin);
  if (options.category) url.searchParams.set('category', options.category);
  if (options.limit) url.searchParams.set('limit', String(options.limit));
  const resp = await fetch(url.toString(), {
    credentials: 'include',
    signal: options.signal,
  });
  return parseJsonOrThrow<PodcastDiscoverResponse>(resp);
}

export async function fetchPodcastDetailApi(params: {
  podcastId?: string;
  feedUrl?: string;
  signal?: AbortSignal;
}): Promise<PodcastDetailData> {
  const url = new URL('/api/podcasts/show', window.location.origin);
  if (params.podcastId) url.searchParams.set('podcastId', params.podcastId);
  if (params.feedUrl) url.searchParams.set('feedUrl', params.feedUrl);
  const resp = await fetch(url.toString(), {
    credentials: 'include',
    signal: params.signal,
  });
  return parseJsonOrThrow<PodcastDetailData>(resp);
}

export async function inspectPodcastByRssApi(
  feedUrl: string
): Promise<{
  show: PodcastShowSummary;
  episodes: PodcastEpisode[];
  feedUnavailableReason?: string | null;
}> {
  const resp = await fetch('/api/podcasts/by-rss', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feedUrl }),
  });
  return parseJsonOrThrow(resp);
}

export async function fetchPodcastLibraryApi(): Promise<PodcastLibraryResponse> {
  const resp = await fetch('/api/podcasts/library', {
    credentials: 'include',
  });
  return parseJsonOrThrow<PodcastLibraryResponse>(resp);
}

export async function followPodcastApi(show: PodcastShowSummary): Promise<void> {
  const resp = await fetch('/api/podcasts/follow', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      podcastId: show.id,
      feedUrl: show.feedUrl,
      title: show.title,
      publisher: show.publisher,
      artwork: show.artwork,
      description: show.description,
      categories: show.categories,
      language: show.language,
      episodeCount: show.episodeCount,
    }),
  });
  await parseJsonOrThrow(resp);
}

export async function unfollowPodcastApi(podcastId: string): Promise<void> {
  const resp = await fetch(
    `/api/podcasts/follow/${encodeURIComponent(podcastId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    }
  );
  await parseJsonOrThrow(resp);
}

export async function savePodcastEpisodeApi(
  ep: PodcastEpisode
): Promise<void> {
  const resp = await fetch('/api/podcasts/saved-episodes', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodeId: ep.id,
      podcastId: ep.podcastId,
      podcastTitle: ep.podcastTitle,
      publisher: ep.publisher,
      feedUrl: ep.feedUrl,
      title: ep.title,
      description: ep.description,
      artwork: ep.artwork,
      enclosureUrl: ep.enclosureUrl || ep.videoUrl || '',
      durationSec: ep.durationSec,
      publishedAt: ep.publishedAt,
    }),
  });
  await parseJsonOrThrow(resp);
}

export async function unsavePodcastEpisodeApi(
  episodeId: string
): Promise<void> {
  const resp = await fetch(
    `/api/podcasts/saved-episodes/${encodeURIComponent(episodeId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    }
  );
  await parseJsonOrThrow(resp);
}

export async function clearPodcastHistoryApi(): Promise<void> {
  const resp = await fetch('/api/podcasts/history', {
    method: 'DELETE',
    credentials: 'include',
  });
  await parseJsonOrThrow(resp);
}

export async function saveEpisodeProgressApi(
  payload: {
    episodeId: string;
    podcastId: string;
    podcastTitle: string;
    episodeTitle: string;
    artwork?: string;
    enclosureUrl?: string;
    feedUrl?: string;
    positionSec: number;
    durationSec: number;
    completed?: boolean;
    clientUpdatedAt?: number;
    forceRestart?: boolean;
  },
  options: { keepalive?: boolean } = {}
): Promise<{ ok: true; progress: PodcastEpisodeProgress }> {
  const resp = await fetch('/api/podcasts/progress', {
    method: 'POST',
    credentials: 'include',
    keepalive: Boolean(options.keepalive),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      clientUpdatedAt: payload.clientUpdatedAt ?? Date.now(),
    }),
  });
  return parseJsonOrThrow(resp);
}

export async function postPodcastHeartbeatApi(
  payload: {
    sessionNonce: string;
    podcastId: string;
    podcastTitle: string;
    publisher?: string;
    episodeId: string;
    episodeTitle: string;
    artwork?: string;
    listenedMs: number;
    episodeDurationMs?: number;
    startedAt?: number;
    endedAt?: number;
    dayKey?: string;
    hourOfDay?: number;
    isNewPlay?: boolean;
  },
  options: { keepalive?: boolean } = {}
): Promise<{ ok: boolean; recorded?: boolean }> {
  const resp = await fetch('/api/podcasts/heartbeat', {
    method: 'POST',
    credentials: 'include',
    keepalive: Boolean(options.keepalive),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(resp);
}
