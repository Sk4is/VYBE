import {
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
