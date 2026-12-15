import type {
  ComputedAlbumRanking,
  RankingAlbumCatalogEntry,
  RankingReviewRecord,
  RankingsPreferencesState,
  Track,
  TrackRatingHistoryEntry,
  TrackRatingRecord,
} from '../types/music';

export interface RankingsBundleResponse {
  songRatings: TrackRatingRecord[];
  albumCatalog: RankingAlbumCatalogEntry[];
  preferences: RankingsPreferencesState;
  ratingHistory: TrackRatingHistoryEntry[];
  reviews: RankingReviewRecord[];
  eligibleAlbums: ComputedAlbumRanking[];
  allAlbums: ComputedAlbumRanking[];
}

export async function fetchRankingsBundle(): Promise<RankingsBundleResponse> {
  const res = await fetch('/api/rankings', {
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as Partial<RankingsBundleResponse> & {
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Failed to load rankings.');
  }
  return {
    songRatings: Array.isArray(data.songRatings) ? data.songRatings : [],
    albumCatalog: Array.isArray(data.albumCatalog) ? data.albumCatalog : [],
    preferences: data.preferences!,
    ratingHistory: Array.isArray(data.ratingHistory) ? data.ratingHistory : [],
    reviews: Array.isArray(data.reviews) ? data.reviews : [],
    eligibleAlbums: Array.isArray(data.eligibleAlbums) ? data.eligibleAlbums : [],
    allAlbums: Array.isArray(data.allAlbums) ? data.allAlbums : [],
  };
}

export async function saveSongRatingApi(params: {
  track: Track;
  score: number;
  albumMetadata?: {
    albumId?: string;
    spotifyAlbumId?: string;
    title?: string;
    artistId?: string;
    artistName?: string;
    artwork?: string;
    releaseDate?: string;
    totalTracks?: number;
    trackKeys?: string[];
  };
}): Promise<{
  rating: TrackRatingRecord;
  albumCatalogEntry: RankingAlbumCatalogEntry | null;
  historyEntry: TrackRatingHistoryEntry | null;
}> {
  const res = await fetch('/api/rankings/songs', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      score: params.score,
      track: params.track,
      albumMetadata: params.albumMetadata,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    rating?: TrackRatingRecord;
    albumCatalogEntry?: RankingAlbumCatalogEntry | null;
    historyEntry?: TrackRatingHistoryEntry | null;
    error?: string;
    message?: string;
  };
  if (!res.ok || !data.rating) {
    throw new Error(data.message || data.error || 'Failed to save rating.');
  }
  return {
    rating: data.rating,
    albumCatalogEntry: data.albumCatalogEntry ?? null,
    historyEntry: data.historyEntry ?? null,
  };
}

export async function deleteSongRatingApi(
  canonicalTrackKey: string
): Promise<{
  deleted: boolean;
  canonicalTrackKey: string;
  historyEntry: TrackRatingHistoryEntry | null;
}> {
  const url = `/api/rankings/songs?key=${encodeURIComponent(canonicalTrackKey)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    deleted?: boolean;
    canonicalTrackKey?: string;
    historyEntry?: TrackRatingHistoryEntry | null;
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Failed to delete rating.');
  }
  return {
    deleted: Boolean(data.deleted),
    canonicalTrackKey: data.canonicalTrackKey || canonicalTrackKey,
    historyEntry: data.historyEntry ?? null,
  };
}

export async function saveRankingAlbumMetadataApi(params: {
  albumId: string;
  spotifyAlbumId?: string | null;
  title: string;
  artistId?: string;
  artistName: string;
  artwork?: string;
  releaseDate?: string;
  totalTracks: number;
  trackKeys: string[];
}): Promise<RankingAlbumCatalogEntry> {
  const res = await fetch('/api/rankings/album-metadata', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    entry?: RankingAlbumCatalogEntry;
    error?: string;
    message?: string;
  };
  if (!res.ok || !data.entry) {
    throw new Error(
      data.message || data.error || 'Failed to sync album metadata.'
    );
  }
  return data.entry;
}

export async function saveRankingPreferencesApi(
  patch: Partial<RankingsPreferencesState>
): Promise<RankingsPreferencesState> {
  const res = await fetch('/api/rankings/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    preferences?: RankingsPreferencesState;
    error?: string;
    message?: string;
  };
  if (!res.ok || !data.preferences) {
    throw new Error(
      data.message || data.error || 'Failed to save ranking preferences.'
    );
  }
  return data.preferences;
}

export async function saveRankingReviewApi(params: {
  entityType: 'song' | 'album';
  canonicalEntityKey: string;
  title: string;
  artistName: string;
  artwork?: string;
  shortReview: string;
  longNotes?: string;
  favoriteMoments?: string;
}): Promise<RankingReviewRecord> {
  const res = await fetch('/api/rankings/reviews', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    review?: RankingReviewRecord;
    error?: string;
    message?: string;
  };
  if (!res.ok || !data.review) {
    throw new Error(data.message || data.error || 'Failed to save review.');
  }
  return data.review;
}

export async function deleteRankingReviewApi(
  entityType: 'song' | 'album',
  canonicalEntityKey: string
): Promise<{ deleted: boolean }> {
  const url = `/api/rankings/reviews?entityType=${encodeURIComponent(
    entityType
  )}&key=${encodeURIComponent(canonicalEntityKey)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    deleted?: boolean;
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Failed to delete review.');
  }
  return { deleted: Boolean(data.deleted) };
}
