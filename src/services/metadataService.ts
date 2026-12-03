import {
  ArtistProfileData,
  MusicBrainzInfo,
  MusicBrainzReleaseGroup,
  MusicBrainzReleaseTrack,
  Track,
} from '../types/music';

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

const metadataCache = new Map<string, ResolvedMetadataResponse>();
const artistReleasesCache = new Map<
  string,
  { artistId: string | null; artistName: string; releases: MusicBrainzReleaseGroup[] }
>();
const releaseTracksCache = new Map<
  string,
  {
    releaseGroupId: string;
    title: string;
    artistName: string;
    primaryType: string;
    releaseDate: string;
    artwork: string | null;
    tracks: MusicBrainzReleaseTrack[];
  }
>();
const artistProfileCache = new Map<string, ArtistProfileData>();

export async function resolveTrackMetadata(
  track: Track,
  signal?: AbortSignal
): Promise<ResolvedMetadataResponse> {
  const key = `${track.id}:${track.title}:${track.artistName}`;
  const hit = metadataCache.get(key);
  if (hit) return hit;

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
  metadataCache.set(key, data);
  return data;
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
  const key = `${artistId || ''}:${artistName.trim().toLowerCase()}`;
  const hit = artistReleasesCache.get(key);
  if (hit) return hit;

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
  artistReleasesCache.set(key, data);
  return data;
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
  const hit = releaseTracksCache.get(releaseGroupId);
  if (hit) return hit;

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
  releaseTracksCache.set(releaseGroupId, data);
  return data;
}

export async function fetchArtistProfile(
  artistName: string,
  artistId?: string | null,
  signal?: AbortSignal
): Promise<ArtistProfileData> {
  const key = `${artistId || ''}:${artistName.trim().toLowerCase()}`;
  const hit = artistProfileCache.get(key);
  if (hit) return hit;

  const params = new URLSearchParams();
  if (artistId) params.set('artistId', artistId);
  if (artistName) params.set('artistName', artistName);

  const res = await fetch(`/api/artist/profile?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error('Failed to load artist profile');
  }
  type ProfileVideoDto = {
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
    youtubeViewCount?: number | null;
  };

  const raw = (await res.json()) as Omit<
    ArtistProfileData,
    'popularTracks' | 'musicVideos'
  > & {
    popularTracks: ProfileVideoDto[];
    musicVideos?: ProfileVideoDto[];
  };

  const mapProfileVideo = (dto: ProfileVideoDto): Track => ({
    id: dto.id,
    sourceType: 'youtube',
    youtubeVideoId: dto.youtubeVideoId,
    embeddable: dto.embeddable,
    isOfficialHint: dto.isOfficialHint,
    title: dto.title,
    originalTitle: dto.originalTitle || dto.title,
    originalChannel: dto.originalChannel || dto.channelTitle,
    featuredArtists: dto.featuredArtists || [],
    artistId: raw.artistId || dto.artistId,
    channelId: dto.artistId,
    artistName: dto.artistName || raw.name,
    albumId: dto.id,
    albumTitle: dto.isOfficialHint
      ? `${dto.artistName || raw.name} · Single`
      : dto.channelTitle,
    trackNumber: 1,
    duration: dto.duration || 180,
    artwork: dto.artwork,
    youtubeArtwork: dto.youtubeArtwork || dto.artwork,
    officialArtwork: null,
    metadataStatus: 'pending',
    genre: dto.publishedAt?.slice(0, 4)
      ? `YouTube · ${dto.publishedAt.slice(0, 4)}`
      : 'YouTube Music',
    sourceLabel: 'YouTube',
    youtubeViewCount: dto.youtubeViewCount ?? null,
    lyrics: null,
  });

  const mappedTracks: Track[] = (raw.popularTracks || []).map(mapProfileVideo);
  const mappedMusicVideos: Track[] = (raw.musicVideos || []).map(mapProfileVideo);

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
  artistProfileCache.set(key, profile);
  return profile;
}

export interface MusicEntityArtistHit {
  id: string;
  name: string;
  disambiguation: string;
  genres: string[];
}

const entitySearchCache = new Map<
  string,
  { artists: MusicEntityArtistHit[]; releases: MusicBrainzReleaseGroup[] }
>();

export async function searchMusicEntities(
  query: string,
  signal?: AbortSignal
): Promise<{
  artists: MusicEntityArtistHit[];
  releases: MusicBrainzReleaseGroup[];
}> {
  const key = query.trim().toLowerCase();
  if (!key) return { artists: [], releases: [] };
  const hit = entitySearchCache.get(key);
  if (hit) return hit;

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
  entitySearchCache.set(key, data);
  return data;
}
