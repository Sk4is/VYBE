import {
  Track,
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
  YouTubeSearchResponse,
} from '../types/music';

interface ApiVideoDto {
  id: string;
  youtubeVideoId: string;
  title: string;
  artistId: string;
  artistName: string;
  channelTitle: string;
  duration: number;
  artwork: string;
  publishedAt: string;
  embeddable: boolean;
  isOfficialHint: boolean;
}

function mapDtoToTrack(dto: ApiVideoDto): Track {
  const yearMatch = dto.publishedAt?.slice(0, 4);
  return {
    id: dto.id,
    sourceType: 'youtube',
    youtubeVideoId: dto.youtubeVideoId,
    embeddable: dto.embeddable,
    isOfficialHint: dto.isOfficialHint,
    title: dto.title,
    artistId: dto.artistId,
    channelId: dto.artistId,
    artistName: dto.artistName,
    albumId: dto.id,
    albumTitle: dto.isOfficialHint
      ? `Official · ${dto.artistName}`
      : dto.channelTitle,
    trackNumber: 1,
    duration: dto.duration || 180,
    artwork: dto.artwork,
    genre: yearMatch ? `YouTube · ${yearMatch}` : 'YouTube Music',
    sourceLabel: 'YouTube',
    lyrics: null,
  };
}

export class YouTubeServiceError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function fetchApiJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const body = (await res.json()) as T & { error?: string; message?: string };
  if (!res.ok) {
    throw new YouTubeServiceError(
      res.status,
      body.error || 'YOUTUBE_ERROR',
      body.message || 'YouTube request failed.'
    );
  }
  return body;
}

export async function getYouTubeStatus(
  signal?: AbortSignal
): Promise<{ configured: boolean }> {
  try {
    return await fetchApiJson<{ configured: boolean }>(
      '/api/youtube/status',
      signal
    );
  } catch {
    return { configured: false };
  }
}

export async function discoverYouTubeMusic(
  signal?: AbortSignal
): Promise<Track[]> {
  const data = await fetchApiJson<{ tracks: ApiVideoDto[] }>(
    '/api/youtube/discover',
    signal
  );
  return (data.tracks || []).map(mapDtoToTrack);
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
  }>(`/api/youtube/search?${params.toString()}`, signal);

  return {
    videos: (data.videos || []).map(mapDtoToTrack),
    playlists: data.playlists || [],
    channels: data.channels || [],
    nextPageToken: data.nextPageToken || null,
  };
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
  const data = await fetchApiJson<{
    id: string;
    title: string;
    description: string;
    channelTitle: string;
    artwork: string;
    tracks: ApiVideoDto[];
  }>(`/api/youtube/playlist?id=${encodeURIComponent(playlistId)}`, signal);

  return {
    ...data,
    tracks: (data.tracks || []).map(mapDtoToTrack),
  };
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
  const data = await fetchApiJson<{
    id: string;
    name: string;
    description: string;
    country: string;
    subscriberCount: string | null;
    artwork: string;
    tracks: ApiVideoDto[];
  }>(`/api/youtube/channel?id=${encodeURIComponent(channelId)}`, signal);

  return {
    ...data,
    tracks: (data.tracks || []).map(mapDtoToTrack),
  };
}
