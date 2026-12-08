import {
  ManualQueueItem,
  SpotifyAlbumDetailData,
  SpotifyAlbumSummary,
  SpotifyArtistProfileData,
  SpotifyDiscoverData,
  SpotifyHomeFeed,
  Track,
} from '../types/music';

/**
 * Bounded in-memory caches layered on top of spotifyProvider's IndexedDB cache
 * so switching tracks within or back to a recently viewed artist/album in Music Hub
 * renders synchronously with zero duplicate API requests.
 */
const MAX_MEM_CACHE = 40;
const artistMemCache = new Map<string, SpotifyArtistProfileData>();
const albumMemCache = new Map<string, SpotifyAlbumDetailData>();

export function buildArtistCacheKey(artistId?: string, artistName?: string): string {
  const cleanId = (artistId || '').trim();
  if (cleanId) return `id:${cleanId}`;
  const cleanName = (artistName || '').trim().toLowerCase();
  return cleanName ? `name:${cleanName}` : '';
}

export function getCachedHubArtistProfile(
  artistId?: string,
  artistName?: string
): SpotifyArtistProfileData | null {
  const key = buildArtistCacheKey(artistId, artistName);
  if (!key) return null;
  const direct = artistMemCache.get(key);
  if (direct) return direct;
  if (artistId && artistName) {
    return artistMemCache.get(buildArtistCacheKey('', artistName)) ?? null;
  }
  return null;
}

export function setCachedHubArtistProfile(
  profile: SpotifyArtistProfileData,
  requestedName?: string
): void {
  const keys = new Set<string>();
  const idKey = buildArtistCacheKey(profile.id, profile.name);
  if (idKey) keys.add(idKey);
  const nameKey = buildArtistCacheKey('', profile.name);
  if (nameKey) keys.add(nameKey);
  if (requestedName) {
    const reqKey = buildArtistCacheKey('', requestedName);
    if (reqKey) keys.add(reqKey);
  }
  for (const k of keys) {
    if (artistMemCache.has(k)) artistMemCache.delete(k);
    artistMemCache.set(k, profile);
  }
  while (artistMemCache.size > MAX_MEM_CACHE) {
    const oldest = artistMemCache.keys().next().value;
    if (oldest === undefined) break;
    artistMemCache.delete(oldest);
  }
}

export function getCachedHubAlbumDetail(
  albumId?: string
): SpotifyAlbumDetailData | null {
  const key = (albumId || '').trim();
  if (!key) return null;
  return albumMemCache.get(key) ?? null;
}

export function setCachedHubAlbumDetail(album: SpotifyAlbumDetailData): void {
  const key = (album.id || '').trim();
  if (!key) return;
  if (albumMemCache.has(key)) albumMemCache.delete(key);
  albumMemCache.set(key, album);
  while (albumMemCache.size > MAX_MEM_CACHE) {
    const oldest = albumMemCache.keys().next().value;
    if (oldest === undefined) break;
    albumMemCache.delete(oldest);
  }
}

export function clearHubMemCaches(): void {
  artistMemCache.clear();
  albumMemCache.clear();
}

export type HubUpNextEntry =
  | {
      kind: 'manual';
      key: string;
      manualUid: string;
      manualIndex: number;
      syncedRemote: boolean;
      track: Track;
    }
  | {
      kind: 'context';
      key: string;
      contextIndex: number;
      track: Track;
    };

export function buildHubUpNextEntries(params: {
  manualQueue: ManualQueueItem[];
  queue: string[];
  queueIndex: number;
  getTrackById: (id: string) => Track | undefined;
}): HubUpNextEntry[] {
  const { manualQueue, queue, queueIndex, getTrackById } = params;
  const entries: HubUpNextEntry[] = [];

  manualQueue.forEach((item, idx) => {
    const tr = getTrackById(item.trackId);
    if (!tr) return;
    entries.push({
      kind: 'manual',
      key: `m-${item.uid}`,
      manualUid: item.uid,
      manualIndex: idx,
      syncedRemote: Boolean(item.syncedRemote),
      track: tr,
    });
  });

  const startIdx = queueIndex >= 0 ? queueIndex + 1 : 0;
  for (let i = startIdx; i < queue.length; i++) {
    const tr = getTrackById(queue[i]);
    if (!tr) continue;
    entries.push({
      kind: 'context',
      key: `q-${i}-${tr.id}`,
      contextIndex: i,
      track: tr,
    });
  }

  return entries;
}

export function buildPersonalDiscoveryFeed(params: {
  homeFeed: SpotifyHomeFeed | null;
  discoverData: SpotifyDiscoverData | null;
  recentlyPlayedHistory: Track[];
  localAudioTracks: Track[];
  currentTrackId?: string | null;
}): {
  tracks: Track[];
  albums: SpotifyAlbumSummary[];
} {
  const {
    homeFeed,
    discoverData,
    recentlyPlayedHistory,
    localAudioTracks,
    currentTrackId,
  } = params;

  const trackSeen = new Set<string>();
  const tracks: Track[] = [];
  const pushTrack = (tr: Track) => {
    if (!tr || !tr.id || trackSeen.has(tr.id)) return;
    if (currentTrackId && tr.id === currentTrackId) return;
    trackSeen.add(tr.id);
    tracks.push(tr);
  };

  for (const tr of discoverData?.freshTracks ?? []) pushTrack(tr);
  for (const tr of homeFeed?.recentlyPlayed ?? []) pushTrack(tr);
  for (const tr of recentlyPlayedHistory) pushTrack(tr);
  for (const tr of homeFeed?.topTracks ?? []) pushTrack(tr);
  for (const tr of localAudioTracks) pushTrack(tr);

  const albumSeen = new Set<string>();
  const albums: SpotifyAlbumSummary[] = [];
  const pushAlbum = (alb: SpotifyAlbumSummary) => {
    if (!alb || !alb.id || albumSeen.has(alb.id)) return;
    albumSeen.add(alb.id);
    albums.push(alb);
  };

  for (const alb of discoverData?.relatedArtistAlbums ?? []) pushAlbum(alb);
  for (const alb of homeFeed?.savedAlbums ?? []) pushAlbum(alb);
  for (const alb of homeFeed?.newReleases ?? []) pushAlbum(alb);
  for (const alb of discoverData?.newReleases ?? []) pushAlbum(alb);

  return { tracks, albums };
}

export function formatCompactCount(count: number, locale: string): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  try {
    return new Intl.NumberFormat(locale, {
      notation: count >= 10_000 ? 'compact' : 'standard',
      maximumFractionDigits: count >= 1_000_000 ? 1 : 0,
    }).format(count);
  } catch {
    return String(Math.round(count));
  }
}
