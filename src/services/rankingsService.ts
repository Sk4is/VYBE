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
  serverSyncedAt?: number;
}

export class RankingsApiError extends Error {
  status: number;
  code: string;
  latestRating?: TrackRatingRecord | null;

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: string;
      latestRating?: TrackRatingRecord | null;
    }
  ) {
    super(message);
    this.name = 'RankingsApiError';
    this.status = opts?.status ?? 500;
    this.code = opts?.code ?? 'RANKINGS_API_ERROR';
    this.latestRating = opts?.latestRating ?? null;
  }
}

function sanitizeTrackForRankingPayload(track: Track): Record<string, unknown> {
  return {
    id: track.id,
    sourceType: track.sourceType,
    ...(track.spotifyId ? { spotifyId: track.spotifyId } : {}),
    ...(track.spotifyUri ? { spotifyUri: track.spotifyUri } : {}),
    ...(track.isrc ? { isrc: track.isrc } : {}),
    title: track.title,
    artistId: track.artistId,
    artistName: track.artistName,
    ...(Array.isArray(track.artists)
      ? { artists: track.artists.slice(0, 10) }
      : {}),
    albumId: track.albumId,
    albumTitle: track.albumTitle,
    ...(typeof track.albumTotalTracks === 'number' && track.albumTotalTracks > 0
      ? { albumTotalTracks: track.albumTotalTracks }
      : {}),
    ...(track.releaseDate ? { releaseDate: track.releaseDate } : {}),
    ...(typeof track.discNumber === 'number' ? { discNumber: track.discNumber } : {}),
    trackNumber: track.trackNumber,
    duration: track.duration,
    artwork: track.artwork,
    ...(track.officialArtwork ? { officialArtwork: track.officialArtwork } : {}),
    isPlayable: track.isPlayable !== false,
    ...(track.audioUrl ? { audioUrl: track.audioUrl } : {}),
    ...(track.localTrackId ? { localTrackId: track.localTrackId } : {}),
    ...(track.sha256 ? { sha256: track.sha256 } : {}),
    ...(track.previewUrl ? { previewUrl: track.previewUrl } : {}),
    ...(track.externalUrl ? { externalUrl: track.externalUrl } : {}),
  };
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
    throw new RankingsApiError(
      data.message || data.error || 'Failed to load rankings.',
      { status: res.status, code: data.error || 'RANKINGS_LOAD_FAILED' }
    );
  }
  return {
    songRatings: Array.isArray(data.songRatings) ? data.songRatings : [],
    albumCatalog: Array.isArray(data.albumCatalog) ? data.albumCatalog : [],
    preferences: data.preferences!,
    ratingHistory: Array.isArray(data.ratingHistory) ? data.ratingHistory : [],
    reviews: Array.isArray(data.reviews) ? data.reviews : [],
    eligibleAlbums: Array.isArray(data.eligibleAlbums) ? data.eligibleAlbums : [],
    allAlbums: Array.isArray(data.allAlbums) ? data.allAlbums : [],
    serverSyncedAt:
      typeof data.serverSyncedAt === 'number' ? data.serverSyncedAt : Date.now(),
  };
}

export async function saveSongRatingApi(params: {
  track: Track;
  score: number;
  expectedUpdatedAt?: number | null;
  forceOverwrite?: boolean;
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
    cache: 'no-store',
    body: JSON.stringify({
      score: params.score,
      ...(typeof params.expectedUpdatedAt === 'number' &&
      params.expectedUpdatedAt > 0
        ? { expectedUpdatedAt: params.expectedUpdatedAt }
        : {}),
      ...(params.forceOverwrite ? { forceOverwrite: true } : {}),
      track: sanitizeTrackForRankingPayload(params.track),
      albumMetadata: params.albumMetadata,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    rating?: TrackRatingRecord;
    latestRating?: TrackRatingRecord | null;
    albumCatalogEntry?: RankingAlbumCatalogEntry | null;
    historyEntry?: TrackRatingHistoryEntry | null;
    error?: string;
    message?: string;
  };
  if (!res.ok || !data.rating) {
    throw new RankingsApiError(
      data.message || data.error || 'Failed to save rating.',
      {
        status: res.status,
        code: data.error || 'RANKING_SAVE_FAILED',
        latestRating: data.latestRating ?? null,
      }
    );
  }
  return {
    rating: data.rating,
    albumCatalogEntry: data.albumCatalogEntry ?? null,
    historyEntry: data.historyEntry ?? null,
  };
}

export async function deleteSongRatingApi(
  canonicalTrackKey: string,
  options?: { expectedUpdatedAt?: number | null; forceOverwrite?: boolean }
): Promise<{
  deleted: boolean;
  canonicalTrackKey: string;
  historyEntry: TrackRatingHistoryEntry | null;
}> {
  const qs = new URLSearchParams({ key: canonicalTrackKey });
  if (options?.expectedUpdatedAt && options.expectedUpdatedAt > 0) {
    qs.set('expectedUpdatedAt', String(options.expectedUpdatedAt));
  }
  if (options?.forceOverwrite) {
    qs.set('forceOverwrite', '1');
  }
  const url = `/api/rankings/songs?${qs.toString()}`;
  const res = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    deleted?: boolean;
    canonicalTrackKey?: string;
    latestRating?: TrackRatingRecord | null;
    historyEntry?: TrackRatingHistoryEntry | null;
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new RankingsApiError(
      data.message || data.error || 'Failed to delete rating.',
      {
        status: res.status,
        code: data.error || 'RANKING_DELETE_FAILED',
        latestRating: data.latestRating ?? null,
      }
    );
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
