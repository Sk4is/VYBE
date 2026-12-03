import {
  ArtistProfileData,
  MusicBrainzInfo,
  MusicBrainzReleaseGroup,
  MusicBrainzReleaseTrack,
  Track,
} from '../types/music';
import {
  getPersistentCache,
  recordClientDuplicatePrevented,
  recordClientRequest,
  setPersistentCache,
} from './persistentCache';

export interface ResolvedMetadataResponse {
  normalizedTitle: string;
  resolvedArtist: string;
  featuredArtists: string[];
  albumTitle: string;
  releaseType: string;
  releaseDate: string;
  musicBrainz: MusicBrainzInfo;
  officialArtwork: string | null;
}

const inflightMeta = new Map<string, Promise<unknown>>();

function dedupeMeta<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightMeta.get(key);
  if (existing) {
    recordClientDuplicatePrevented();
    return existing as Promise<T>;
  }
  recordClientRequest();
  const p = fn().finally(() => {
    inflightMeta.delete(key);
  });
  inflightMeta.set(key, p);
  return p;
}

export async function resolveTrackMetadata(
  track: Track,
  signal?: AbortSignal
): Promise<ResolvedMetadataResponse> {
  const cacheKey = `metadata:${track.id}:${track.title.toLowerCase()}:${track.artistName.toLowerCase()}`;
  const hit = await getPersistentCache<ResolvedMetadataResponse>(cacheKey);
  if (hit) return hit;

  return dedupeMeta(cacheKey, async () => {
    const params = new URLSearchParams({
      title: track.originalTitle || track.title,
      artist: track.artistName,
      channel: track.originalChannel || '',
      duration: String(Math.round(track.duration || 0)),
    });

    const res = await fetch(`/api/metadata/resolve?${params.toString()}`, {
      signal,
    });
    if (!res.ok) {
      throw new Error('Metadata resolution failed');
    }
    const data = (await res.json()) as ResolvedMetadataResponse;
    await setPersistentCache(cacheKey, 'metadata', data);
    return data;
  });
}

export async function fetchArtistReleases(
  artistName: string,
  artistId?: string,
  signal?: AbortSignal
): Promise<{
  artistId: string | null;
  artistName: string;
  releases: MusicBrainzReleaseGroup[];
}> {
  const cacheKey = `artist:releases:${artistId || ''}:${artistName.trim().toLowerCase()}`;
  const hit = await getPersistentCache<{
    artistId: string | null;
    artistName: string;
    releases: MusicBrainzReleaseGroup[];
  }>(cacheKey);
  if (hit) return hit;

  return dedupeMeta(cacheKey, async () => {
    const params = new URLSearchParams();
    if (artistId) params.set('artistId', artistId);
    if (artistName) params.set('artistName', artistName);

    const res = await fetch(
      `/api/musicbrainz/artist-releases?${params.toString()}`,
      { signal }
    );
    if (!res.ok) {
      throw new Error('Failed to load artist releases');
    }
    const data = (await res.json()) as {
      artistId: string | null;
      artistName: string;
      releases: MusicBrainzReleaseGroup[];
    };
    await setPersistentCache(cacheKey, 'album', data);
    return data;
  });
}

export async function fetchReleaseTracks(
  releaseGroupId: string,
  signal?: AbortSignal
): Promise<{
  releaseGroupId: string;
  title: string;
  artistName: string;
  primaryType: string;
  releaseDate: string;
  artwork: string | null;
  tracks: MusicBrainzReleaseTrack[];
}> {
  const cacheKey = `album:tracks:${releaseGroupId}`;
  const hit = await getPersistentCache<{
    releaseGroupId: string;
    title: string;
    artistName: string;
    primaryType: string;
    releaseDate: string;
    artwork: string | null;
    tracks: MusicBrainzReleaseTrack[];
  }>(cacheKey);
  if (hit) return hit;

  return dedupeMeta(cacheKey, async () => {
    const res = await fetch(
      `/api/musicbrainz/release-tracks?releaseGroupId=${encodeURIComponent(releaseGroupId)}`,
      { signal }
    );
    if (!res.ok) {
      throw new Error('Failed to load release tracklist');
    }
    const data = (await res.json()) as {
      releaseGroupId: string;
      title: string;
      artistName: string;
      primaryType: string;
      releaseDate: string;
      artwork: string | null;
      tracks: MusicBrainzReleaseTrack[];
    };
    await setPersistentCache(cacheKey, 'album', data);
    return data;
  });
}

type ProfileTrackDto = {
  id: string;
  youtubeVideoId?: string;
  title: string;
  originalTitle?: string;
  originalChannel?: string;
  featuredArtists?: string[];
  artistId: string;
  artistName: string;
  channelTitle: string;
  albumTitle?: string;
  duration: number;
  artwork: string;
  youtubeArtwork?: string;
  publishedAt: string;
  embeddable: boolean;
  isOfficialHint: boolean;
  youtubeViewCount?: number | null;
  recordingId?: string;
  resolutionStatus?: 'resolved' | 'unresolved';
};

function mapProfileTrackDto(dto: ProfileTrackDto, fallbackArtistId: string | null, fallbackName: string): Track {
  const isResolved = Boolean(dto.youtubeVideoId);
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
    artistId: fallbackArtistId || dto.artistId,
    channelId: dto.artistId,
    artistName: dto.artistName || fallbackName,
    albumId: dto.id,
    albumTitle:
      dto.albumTitle ||
      (dto.isOfficialHint
        ? `${dto.artistName || fallbackName} · Single`
        : dto.channelTitle),
    trackNumber: 1,
    duration: dto.duration || 180,
    artwork: dto.artwork,
    youtubeArtwork: dto.youtubeArtwork || dto.artwork,
    officialArtwork: dto.artwork || null,
    metadataStatus: dto.recordingId ? 'verified' : 'pending',
    recordingId: dto.recordingId,
    resolutionStatus: isResolved ? 'resolved' : dto.resolutionStatus || 'unresolved',
    musicBrainz: dto.recordingId
      ? {
          recordingId: dto.recordingId,
          artistId: fallbackArtistId || undefined,
          confidence: 'high',
        }
      : undefined,
    genre: dto.publishedAt?.slice(0, 4)
      ? `Music · ${dto.publishedAt.slice(0, 4)}`
      : 'MusicBrainz',
    sourceLabel: isResolved ? 'YouTube' : 'MusicBrainz',
    youtubeViewCount: dto.youtubeViewCount ?? null,
    lyrics: null,
  };
}

export async function fetchArtistProfile(
  artistName: string,
  artistId?: string | null,
  signal?: AbortSignal
): Promise<ArtistProfileData> {
  const cacheKey = `artist:profile:v3:${artistId || ''}:${artistName.trim().toLowerCase()}`;
  const hit = await getPersistentCache<ArtistProfileData>(cacheKey);
  if (hit) return hit;

  return dedupeMeta(cacheKey, async () => {
    const params = new URLSearchParams();
    if (artistId) params.set('artistId', artistId);
    if (artistName) params.set('artistName', artistName);

    const res = await fetch(`/api/artist/profile?${params.toString()}`, {
      signal,
    });
    if (!res.ok) {
      throw new Error('Failed to load artist profile');
    }

    const raw = (await res.json()) as Omit<
      ArtistProfileData,
      'popularTracks' | 'musicVideos'
    > & {
      popularTracks: ProfileTrackDto[];
      musicVideos?: ProfileTrackDto[];
    };

    const mappedTracks: Track[] = (raw.popularTracks || []).map((dto) =>
      mapProfileTrackDto(dto, raw.artistId, raw.name)
    );
    const mappedMusicVideos: Track[] = (raw.musicVideos || []).map((dto) =>
      mapProfileTrackDto(dto, raw.artistId, raw.name)
    );

    const profile: ArtistProfileData = {
      ...raw,
      popularTracks: mappedTracks,
      musicVideos: mappedMusicVideos,
      albums: raw.albums || [],
      eps: raw.eps || [],
      singles: raw.singles || [],
      singlesAndEps: raw.singlesAndEps || [],
      collaborations: raw.collaborations || [],
    };
    await setPersistentCache(cacheKey, 'artist', profile);
    return profile;
  });
}

export async function fetchArtistMusicVideos(
  artistName: string,
  signal?: AbortSignal
): Promise<Track[]> {
  const cacheKey = `artist:mvs:${artistName.trim().toLowerCase()}`;
  const hit = await getPersistentCache<Track[]>(cacheKey);
  if (hit) return hit;

  return dedupeMeta(cacheKey, async () => {
    const res = await fetch(
      `/api/artist/music-videos?artistName=${encodeURIComponent(artistName)}`,
      { signal }
    );
    if (!res.ok) {
      throw new Error('Unable to load music videos right now.');
    }
    const raw = (await res.json()) as { musicVideos?: ProfileTrackDto[] };
    const mapped = (raw.musicVideos || []).map((dto) =>
      mapProfileTrackDto(dto, null, artistName)
    );
    await setPersistentCache(cacheKey, 'search', mapped);
    return mapped;
  });
}

export interface MusicEntityArtistHit {
  id: string;
  name: string;
  disambiguation: string;
  genres: string[];
}

export async function searchMusicEntities(
  query: string,
  signal?: AbortSignal
): Promise<{
  artists: MusicEntityArtistHit[];
  releases: MusicBrainzReleaseGroup[];
}> {
  const key = `mb:entities:${query.trim().toLowerCase()}`;
  if (!query.trim()) return { artists: [], releases: [] };
  const hit = await getPersistentCache<{
    artists: MusicEntityArtistHit[];
    releases: MusicBrainzReleaseGroup[];
  }>(key);
  if (hit) return hit;

  return dedupeMeta(key, async () => {
    const res = await fetch(`/api/music/entities?q=${encodeURIComponent(query)}`, {
      signal,
    });
    if (!res.ok) {
      return { artists: [], releases: [] };
    }
    const data = (await res.json()) as {
      artists: MusicEntityArtistHit[];
      releases: MusicBrainzReleaseGroup[];
    };
    await setPersistentCache(key, 'search', data);
    return data;
  });
}
