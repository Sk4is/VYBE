import {
  CarouselDiscoveryMode,
  SpotifyAlbumSummary,
  SpotifyCarouselPool,
  SpotifyHomeFeed,
  Track,
} from '../types/music';

export type CarouselSourceBucket =
  | 'preference'
  | 'library'
  | 'discovery'
  | 'current';

export interface DiscoveryAlbumCandidate {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  kind: 'spotify-album' | 'spotify-song' | 'track-fallback';
  spotifyAlbum?: SpotifyAlbumSummary;
  track?: Track;
  isCurrentRelease?: boolean;
  bucket: CarouselSourceBucket;
}

const MAX_RECENT_DISPLAYED = 48;

function recentStorageKey(
  vybeUserId?: string | null,
  spotifyUserId?: string | null
): string {
  const uid = vybeUserId || 'anon';
  const sp = spotifyUserId || 'no-sp';
  return `vybe_carousel_recent_v1_${uid}_${sp}`;
}

export function readRecentCarouselAlbumIds(
  vybeUserId?: string | null,
  spotifyUserId?: string | null
): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(recentStorageKey(vybeUserId, spotifyUserId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter(
            (x): x is string =>
              typeof x === 'string' &&
              x.length > 0 &&
              !x.startsWith('vybe-gallery-')
          )
          .slice(0, MAX_RECENT_DISPLAYED)
      : [];
  } catch {
    return [];
  }
}

export function recordShownCarouselAlbumIds(
  vybeUserId: string | null | undefined,
  spotifyUserId: string | null | undefined,
  shownIds: string[]
): string[] {
  if (typeof localStorage === 'undefined' || shownIds.length === 0) {
    return readRecentCarouselAlbumIds(vybeUserId, spotifyUserId);
  }
  const existing = readRecentCarouselAlbumIds(vybeUserId, spotifyUserId);
  const merged = Array.from(
    new Set([
      ...shownIds.filter((id) => Boolean(id) && !id.startsWith('vybe-gallery-')),
      ...existing,
    ])
  ).slice(0, MAX_RECENT_DISPLAYED);
  try {
    localStorage.setItem(
      recentStorageKey(vybeUserId, spotifyUserId),
      JSON.stringify(merged)
    );
  } catch {
    // Ignore storage quota restrictions
  }
  return merged;
}

export function clearRecentCarouselAlbumIds(
  vybeUserId?: string | null,
  spotifyUserId?: string | null
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(recentStorageKey(vybeUserId, spotifyUserId));
  } catch {
    // Ignore storage quota restrictions
  }
}

// Fast deterministic PRNG (Mulberry32) so session shuffles are reproducible per seed yet distinct across sessions
function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeArtworkKey(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim().toLowerCase();
  // Normalize Spotify CDN image URLs across resolution prefixes (e.g. ab67616d0000b273 vs ab67616d00001e02 vs ab67616d00004851)
  const scdnMatch = trimmed.match(/i\.scdn\.co\/image\/(ab67[0-9a-f]{4})[0-9a-f]{8}([0-9a-f]+)/);
  if (scdnMatch?.[1] && scdnMatch?.[2]) {
    return `scdn:${scdnMatch[1]}:${scdnMatch[2]}`;
  }
  const genericScdn = trimmed.match(/i\.scdn\.co\/image\/([^?#]+)/);
  if (genericScdn?.[1]) {
    return `scdn:${genericScdn[1]}`;
  }
  return trimmed;
}

function formatArtistsLabel(
  artistName?: string,
  artists?: Array<{ name?: string }>
): string {
  if (artists && artists.length > 0) {
    const uniqueNames: string[] = [];
    const seen = new Set<string>();
    for (const a of artists) {
      const name = (a?.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        uniqueNames.push(name);
      }
    }
    if (uniqueNames.length > 0) {
      return uniqueNames.join(', ');
    }
  }
  return (artistName || '').trim();
}

function normalizeTitleArtistKey(title?: string, artist?: string): string {
  const t = (title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const a = (artist || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${t}::${a}`;
}

function isValidArtworkUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes('vybe-gallery') || trimmed.includes('album_solstice_')) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:image/')
  );
}

function albumToCandidate(
  alb: SpotifyAlbumSummary,
  bucket: CarouselSourceBucket,
  isCurrentRelease = false
): DiscoveryAlbumCandidate | null {
  if (!alb?.id || !alb.title || !isValidArtworkUrl(alb.artwork)) return null;
  if (!alb.id.startsWith('sp-alb-')) return null;
  return {
    id: alb.id,
    title: alb.title,
    subtitle: formatArtistsLabel(alb.artistName, alb.artists) || 'Spotify',
    artwork: alb.artwork,
    kind: 'spotify-album',
    spotifyAlbum: alb,
    isCurrentRelease,
    bucket,
  };
}

function trackToCandidate(
  tr: Track,
  bucket: CarouselSourceBucket,
  isCurrentRelease = false,
  requireSpotifyAlbumId = false
): DiscoveryAlbumCandidate | null {
  const artwork = tr.officialArtwork || tr.artwork;
  if (!isValidArtworkUrl(artwork)) {
    return null;
  }
  const albumId = tr.albumId || tr.id;
  const isSpAlbum = Boolean(albumId && albumId.startsWith('sp-alb-'));
  if (requireSpotifyAlbumId && !isSpAlbum) {
    return null;
  }
  const title = tr.albumTitle || tr.title;
  if (!title) return null;
  const artistLabel = formatArtistsLabel(tr.artistName, tr.artists) || tr.artistName;

  return {
    id: albumId,
    title,
    subtitle: artistLabel,
    artwork,
    kind: isSpAlbum ? 'spotify-album' : 'track-fallback',
    ...(isSpAlbum
      ? {
          spotifyAlbum: {
            id: albumId,
            spotifyId: albumId.replace(/^sp-alb-/, ''),
            title,
            artistId: tr.artistId,
            artistName: artistLabel,
            artists: tr.artists || [
              {
                id: tr.artistId,
                spotifyId: tr.artistId.replace(/^sp-art-/, ''),
                name: artistLabel,
              },
            ],
            primaryType: 'Album',
            releaseDate: tr.releaseDate || '',
            artwork,
            totalTracks: 0,
            externalUrl: tr.externalUrl || null,
          },
        }
      : {}),
    track: tr,
    isCurrentRelease,
    bucket,
  };
}

function dedupeCandidates(
  candidates: DiscoveryAlbumCandidate[],
  blockedIds?: Set<string>,
  blockedArtworks?: Set<string>,
  blockedNames?: Set<string>
): DiscoveryAlbumCandidate[] {
  const seenId = new Set<string>(blockedIds || []);
  const seenArt = new Set<string>(blockedArtworks || []);
  const seenName = new Set<string>(blockedNames || []);
  const out: DiscoveryAlbumCandidate[] = [];

  for (const c of candidates) {
    if (!c.id || !isValidArtworkUrl(c.artwork)) continue;
    const artKey = normalizeArtworkKey(c.artwork);
    const nameKey = normalizeTitleArtistKey(
      c.title,
      c.spotifyAlbum?.artistName || c.subtitle
    );
    if (seenId.has(c.id) || (artKey && seenArt.has(artKey)) || seenName.has(nameKey)) {
      continue;
    }
    seenId.add(c.id);
    if (artKey) seenArt.add(artKey);
    seenName.add(nameKey);
    out.push(c);
  }
  return out;
}

function weightedSampleFromPool(
  pool: DiscoveryAlbumCandidate[],
  count: number,
  recentIndexMap: Map<string, number>,
  rng: () => number
): DiscoveryAlbumCandidate[] {
  if (pool.length <= 1 || count <= 0) return pool.slice(0, count);

  const scored = pool.map((item, idx) => {
    const recentPos = recentIndexMap.get(item.id);
    // Items shown most recently get strongest penalty; unseen items keep 1.0 freshness
    const recencyPenalty =
      recentPos === undefined
        ? 1.0
        : recentPos < 8
          ? 0.16
          : recentPos < 20
            ? 0.35
            : 0.6;
    // Slight preference to higher-relevance earlier items within bucket, blended with strong session randomness
    const rankBias = 1 / (1 + idx * 0.045);
    const weight = Math.max(0.01, recencyPenalty * rankBias);
    // Weighted reservoir key (Efraimidis-Spirakis): u^(1/w)
    const u = Math.max(1e-6, rng());
    const key = Math.pow(u, 1 / weight);
    return { item, key };
  });

  scored.sort((a, b) => b.key - a.key);
  return scored.slice(0, count).map((s) => s.item);
}

export interface BuildCarouselSelectionParams {
  mode: CarouselDiscoveryMode;
  carouselPool: SpotifyCarouselPool | null;
  homeFeed: SpotifyHomeFeed | null;
  currentTrack: Track | null;
  artistReleases: SpotifyAlbumSummary[];
  savedTrackMap: Record<string, Track>;
  favorites: string[];
  recentlyShownIds: string[];
  sessionSeed: number;
  targetCount?: number;
  spotifyAuthenticated?: boolean;
}

export interface BuildCarouselSelectionResult {
  entries: DiscoveryAlbumCandidate[];
  reservePool: DiscoveryAlbumCandidate[];
}

export function buildPersonalizedCarouselSelection(
  params: BuildCarouselSelectionParams
): BuildCarouselSelectionResult {
  const {
    mode,
    carouselPool,
    homeFeed,
    currentTrack,
    artistReleases,
    savedTrackMap,
    favorites,
    recentlyShownIds,
    sessionSeed,
    targetCount = 14,
    spotifyAuthenticated = Boolean(carouselPool || homeFeed),
  } = params;

  const rng = createRng(sessionSeed);
  const recentIndexMap = new Map<string, number>();
  recentlyShownIds.forEach((id, idx) => {
    if (!recentIndexMap.has(id)) recentIndexMap.set(id, idx);
  });

  // 1. Anchor the currently playing album / track when active
  const anchored: DiscoveryAlbumCandidate[] = [];
  if (currentTrack) {
    if (currentTrack.sourceType === 'local') {
      const localEntry = trackToCandidate(currentTrack, 'current', true, false);
      if (localEntry) {
        anchored.push(localEntry);
      } else {
        anchored.push({
          id: currentTrack.id,
          title: currentTrack.title,
          subtitle: currentTrack.artistName,
          artwork: isValidArtworkUrl(currentTrack.artwork)
            ? currentTrack.artwork
            : '',
          kind: 'track-fallback',
          track: currentTrack,
          isCurrentRelease: true,
          bucket: 'current',
        });
      }
      return { entries: anchored, reservePool: [] };
    }

    if (spotifyAuthenticated && currentTrack.sourceType === 'spotify') {
      const normAlbum = (currentTrack.albumTitle || '').toLowerCase();
      const matchingRelease = artistReleases.find(
        (alb) =>
          (currentTrack.albumId && alb.id === currentTrack.albumId) ||
          (normAlbum && alb.title.toLowerCase() === normAlbum)
      );
      if (matchingRelease) {
        const c = albumToCandidate(matchingRelease, 'current', true);
        if (c) anchored.push(c);
      } else {
        const fallbackCurrent = trackToCandidate(currentTrack, 'current', true, false);
        if (fallbackCurrent) anchored.push(fallbackCurrent);
      }
    }
  }

  // Strictly require authenticated Spotify session for Spotify carousel discovery
  if (!spotifyAuthenticated) {
    return { entries: anchored, reservePool: [] };
  }

  // Track currently anchored keys so we never duplicate the playing album
  const blockedIds = new Set(anchored.map((a) => a.id));
  const blockedArt = new Set(anchored.map((a) => normalizeArtworkKey(a.artwork)));
  const blockedNames = new Set(
    anchored.map((a) =>
      normalizeTitleArtistKey(a.title, a.spotifyAlbum?.artistName || a.subtitle)
    )
  );

  // 2. Build raw preference / library / discovery candidate pools from real Spotify sources only
  const rawPreference: DiscoveryAlbumCandidate[] = [];
  const rawLibrary: DiscoveryAlbumCandidate[] = [];
  const rawDiscovery: DiscoveryAlbumCandidate[] = [];

  if (carouselPool) {
    for (const alb of carouselPool.preferenceAlbums) {
      const c = albumToCandidate(alb, 'preference');
      if (c) rawPreference.push(c);
    }
    for (const alb of carouselPool.libraryAlbums) {
      const c = albumToCandidate(alb, 'library');
      if (c) rawLibrary.push(c);
    }
    for (const alb of carouselPool.discoveryAlbums) {
      const c = albumToCandidate(alb, 'discovery');
      if (c) rawDiscovery.push(c);
    }
  }

  if (homeFeed) {
    for (const tr of homeFeed.recentlyPlayed || []) {
      const c = trackToCandidate(tr, 'preference', false, true);
      if (c) rawPreference.push(c);
    }
    for (const tr of homeFeed.topTracks || []) {
      const c = trackToCandidate(tr, 'preference', false, true);
      if (c) rawPreference.push(c);
    }
    for (const alb of homeFeed.savedAlbums || []) {
      const c = albumToCandidate(alb, 'library');
      if (c) rawLibrary.push(c);
    }
    for (const alb of homeFeed.newReleases || []) {
      const c = albumToCandidate(alb, 'discovery');
      if (c) rawDiscovery.push(c);
    }
  }

  // Include active artist's related releases gracefully inside preference/discovery
  if (currentTrack?.sourceType === 'spotify' && artistReleases.length > 0) {
    artistReleases.forEach((alb, idx) => {
      const c = albumToCandidate(alb, idx < 3 ? 'preference' : 'discovery');
      if (c) {
        if (idx < 3) rawPreference.push(c);
        else rawDiscovery.push(c);
      }
    });
  }

  // Include authenticated VYBE user Spotify favorites when pool is sparse
  for (const favId of favorites) {
    const tr = savedTrackMap[favId];
    if (tr && tr.sourceType === 'spotify') {
      const c = trackToCandidate(tr, 'library', false, true);
      if (c) rawLibrary.push(c);
    }
  }

  const prefPool = dedupeCandidates(rawPreference, blockedIds, blockedArt, blockedNames);
  const prefIds = new Set(prefPool.map((p) => p.id));
  const prefArt = new Set(prefPool.map((p) => normalizeArtworkKey(p.artwork)));
  const prefNames = new Set(
    prefPool.map((p) =>
      normalizeTitleArtistKey(p.title, p.spotifyAlbum?.artistName || p.subtitle)
    )
  );

  const libPool = dedupeCandidates(
    rawLibrary,
    new Set([...blockedIds, ...prefIds]),
    new Set([...blockedArt, ...prefArt]),
    new Set([...blockedNames, ...prefNames])
  );
  const libIds = new Set(libPool.map((p) => p.id));
  const libArt = new Set(libPool.map((p) => normalizeArtworkKey(p.artwork)));
  const libNames = new Set(
    libPool.map((p) =>
      normalizeTitleArtistKey(p.title, p.spotifyAlbum?.artistName || p.subtitle)
    )
  );

  const discPool = dedupeCandidates(
    rawDiscovery,
    new Set([...blockedIds, ...prefIds, ...libIds]),
    new Set([...blockedArt, ...prefArt, ...libArt]),
    new Set([...blockedNames, ...prefNames, ...libNames])
  );

  const totalSpotifyAvailable = prefPool.length + libPool.length + discPool.length;

  // Never show default/demo/mock albums if Spotify has zero albums available
  if (totalSpotifyAvailable === 0) {
    return {
      entries: anchored,
      reservePool: [],
    };
  }

  const remainingSlots = Math.max(0, targetCount - anchored.length);
  let selected: DiscoveryAlbumCandidate[] = [];

  if (mode === 'random') {
    const combined = [...prefPool, ...libPool, ...discPool];
    selected = weightedSampleFromPool(combined, remainingSlots, recentIndexMap, rng);
  } else {
    // Desired weights: personalized (60/25/15), library (20/75/5), discover (25/10/65)
    const weights =
      mode === 'library'
        ? { pref: 0.2, lib: 0.75, disc: 0.05 }
        : mode === 'discover'
          ? { pref: 0.25, lib: 0.1, disc: 0.65 }
          : { pref: 0.6, lib: 0.25, disc: 0.15 };

    let prefQuota = Math.min(prefPool.length, Math.round(remainingSlots * weights.pref));
    let libQuota = Math.min(libPool.length, Math.round(remainingSlots * weights.lib));
    let discQuota = Math.min(
      discPool.length,
      Math.max(0, remainingSlots - prefQuota - libQuota)
    );

    // Redistribute unused quota cleanly when any bucket has fewer albums
    let deficit = remainingSlots - (prefQuota + libQuota + discQuota);
    while (deficit > 0) {
      let assigned = false;
      if (mode === 'library') {
        if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        } else if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        }
      } else if (mode === 'discover') {
        if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        } else if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        }
      } else {
        if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        } else if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        }
      }
      if (!assigned) break;
    }

    const pickedPref = weightedSampleFromPool(prefPool, prefQuota, recentIndexMap, rng);
    const pickedLib = weightedSampleFromPool(libPool, libQuota, recentIndexMap, rng);
    const pickedDisc = weightedSampleFromPool(discPool, discQuota, recentIndexMap, rng);

    // Interleave smoothly and shuffle initial arrangement per session
    selected = weightedSampleFromPool(
      [...pickedPref, ...pickedLib, ...pickedDisc],
      remainingSlots,
      recentIndexMap,
      rng
    );
  }

  const finalEntries = [...anchored, ...selected];
  const selectedIds = new Set(finalEntries.map((e) => e.id));
  const selectedArts = new Set(finalEntries.map((e) => normalizeArtworkKey(e.artwork)));
  const selectedNames = new Set(
    finalEntries.map((e) =>
      normalizeTitleArtistKey(e.title, e.spotifyAlbum?.artistName || e.subtitle)
    )
  );

  const reservePool = dedupeCandidates(
    [...prefPool, ...libPool, ...discPool],
    selectedIds,
    selectedArts,
    selectedNames
  );

  return { entries: finalEntries, reservePool };
}

export function pickNextCarouselReserveCandidate(
  currentEntries: Array<{
    id: string;
    title: string;
    subtitle: string;
    artwork: string;
    spotifyAlbum?: SpotifyAlbumSummary;
  }>,
  reservePool: DiscoveryAlbumCandidate[],
  recentlyShownIds: string[]
): DiscoveryAlbumCandidate | null {
  if (reservePool.length === 0) return null;
  const shownIds = new Set(currentEntries.map((e) => e.id));
  const shownArt = new Set(currentEntries.map((e) => normalizeArtworkKey(e.artwork)));
  const shownNames = new Set(
    currentEntries.map((e) =>
      normalizeTitleArtistKey(e.title, e.spotifyAlbum?.artistName || e.subtitle)
    )
  );
  const recentSet = new Set(recentlyShownIds.slice(0, 24));

  const fresh = reservePool.filter((c) => {
    if (shownIds.has(c.id)) return false;
    if (shownArt.has(normalizeArtworkKey(c.artwork))) return false;
    if (
      shownNames.has(
        normalizeTitleArtistKey(c.title, c.spotifyAlbum?.artistName || c.subtitle)
      )
    ) {
      return false;
    }
    return true;
  });
  if (fresh.length === 0) return null;

  const unseenPreferred = fresh.filter((c) => !recentSet.has(c.id));
  const pool = unseenPreferred.length > 0 ? unseenPreferred : fresh;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

function songToCandidate(
  tr: Track,
  bucket: CarouselSourceBucket,
  isCurrentRelease = false
): DiscoveryAlbumCandidate | null {
  const artwork = tr.officialArtwork || tr.artwork;
  if (!tr?.id || !tr.title || !isValidArtworkUrl(artwork)) {
    return null;
  }
  if (tr.isPlayable === false) return null;
  return {
    id: tr.id,
    title: tr.title,
    subtitle: formatArtistsLabel(tr.artistName, tr.artists) || 'Spotify',
    artwork,
    kind: tr.sourceType === 'spotify' ? 'spotify-song' : 'track-fallback',
    track: tr,
    isCurrentRelease,
    bucket,
  };
}

function getPrimaryArtistKey(candidate: DiscoveryAlbumCandidate): string {
  const raw =
    candidate.spotifyAlbum?.artists?.[0]?.name ||
    candidate.spotifyAlbum?.artistName ||
    candidate.track?.artists?.[0]?.name ||
    candidate.track?.artistName ||
    candidate.subtitle;
  return (raw || '').trim().toLowerCase();
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function interleaveAndCapArtists(
  albums: DiscoveryAlbumCandidate[],
  songs: DiscoveryAlbumCandidate[],
  count: number,
  recentIndexMap: Map<string, number>,
  rng: () => number
): DiscoveryAlbumCandidate[] {
  if (count <= 0) return [];
  const sampledAlbums = weightedSampleFromPool(albums, albums.length, recentIndexMap, rng);
  const sampledSongs = weightedSampleFromPool(songs, songs.length, recentIndexMap, rng);

  const albumTarget = Math.min(sampledAlbums.length, Math.ceil(count / 2));
  const songTarget = Math.min(sampledSongs.length, count - albumTarget);
  const extraAlbums = Math.min(
    sampledAlbums.length - albumTarget,
    Math.max(0, count - albumTarget - songTarget)
  );
  const extraSongs = Math.min(
    sampledSongs.length - songTarget,
    Math.max(0, count - albumTarget - songTarget - extraAlbums)
  );

  const pickedAlbums = sampledAlbums.slice(0, albumTarget + extraAlbums);
  const pickedSongs = sampledSongs.slice(0, songTarget + extraSongs);
  const overflow = [
    ...sampledAlbums.slice(pickedAlbums.length),
    ...sampledSongs.slice(pickedSongs.length),
  ];

  // Mix picked albums and songs in randomized session order while limiting repeated artists
  const combined = shuffleWithRng([...pickedAlbums, ...pickedSongs], rng);
  const artistCounts = new Map<string, number>();
  const diverse: DiscoveryAlbumCandidate[] = [];
  const extras: DiscoveryAlbumCandidate[] = [];

  for (const item of combined) {
    const artKey = getPrimaryArtistKey(item);
    const seenCount = artistCounts.get(artKey) || 0;
    if (artKey && seenCount >= 2) {
      extras.push(item);
      continue;
    }
    if (artKey) artistCounts.set(artKey, seenCount + 1);
    diverse.push(item);
  }

  for (const cand of [...overflow, ...extras]) {
    if (diverse.length >= count) break;
    const artKey = getPrimaryArtistKey(cand);
    const seenCount = artistCounts.get(artKey) || 0;
    if (artKey && seenCount >= 2) continue;
    if (artKey) artistCounts.set(artKey, seenCount + 1);
    diverse.push(cand);
  }

  for (const cand of [...extras, ...overflow]) {
    if (diverse.length >= count) break;
    if (!diverse.some((d) => d.id === cand.id)) {
      diverse.push(cand);
    }
  }

  // Spread consecutive identical primary artists apart if any remain
  const finalOrder: DiscoveryAlbumCandidate[] = [];
  const pool = [...diverse];
  while (pool.length > 0) {
    const prevArtist =
      finalOrder.length > 0
        ? getPrimaryArtistKey(finalOrder[finalOrder.length - 1])
        : '';
    const nextIdx = pool.findIndex(
      (c) => !prevArtist || getPrimaryArtistKey(c) !== prevArtist
    );
    const pickIdx = nextIdx !== -1 ? nextIdx : 0;
    finalOrder.push(pool.splice(pickIdx, 1)[0]);
  }

  return finalOrder.slice(0, count);
}

export function buildUnifiedCarouselSelection(
  params: BuildCarouselSelectionParams
): BuildCarouselSelectionResult {
  const {
    mode,
    carouselPool,
    homeFeed,
    currentTrack,
    artistReleases,
    savedTrackMap,
    favorites,
    recentlyShownIds,
    sessionSeed,
    targetCount = 16,
    spotifyAuthenticated = Boolean(carouselPool || homeFeed),
  } = params;

  const rng = createRng(sessionSeed ^ 0x517cc1b7);
  const recentIndexMap = new Map<string, number>();
  recentlyShownIds.forEach((id, idx) => {
    if (!recentIndexMap.has(id)) recentIndexMap.set(id, idx);
  });

  // 1. Anchor currently playing track cleanly
  const anchored: DiscoveryAlbumCandidate[] = [];
  if (currentTrack) {
    if (currentTrack.sourceType === 'local') {
      const localSong = songToCandidate(currentTrack, 'current', true);
      if (localSong) {
        anchored.push(localSong);
      } else {
        anchored.push({
          id: currentTrack.id,
          title: currentTrack.title,
          subtitle: formatArtistsLabel(currentTrack.artistName, currentTrack.artists),
          artwork: isValidArtworkUrl(currentTrack.artwork)
            ? currentTrack.artwork
            : '',
          kind: 'track-fallback',
          track: currentTrack,
          isCurrentRelease: true,
          bucket: 'current',
        });
      }
      return { entries: anchored, reservePool: [] };
    }

    if (spotifyAuthenticated && currentTrack.sourceType === 'spotify') {
      const anchoredSong = songToCandidate(currentTrack, 'current', true);
      if (anchoredSong) {
        anchored.push(anchoredSong);
      } else {
        const fallbackCurrent = trackToCandidate(currentTrack, 'current', true, false);
        if (fallbackCurrent) anchored.push(fallbackCurrent);
      }
    }
  }

  if (!spotifyAuthenticated) {
    return { entries: anchored, reservePool: [] };
  }

  const blockedIds = new Set(anchored.map((a) => a.id));
  const blockedArt = new Set(anchored.map((a) => normalizeArtworkKey(a.artwork)));
  const blockedNames = new Set(
    anchored.map((a) =>
      normalizeTitleArtistKey(a.title, a.spotifyAlbum?.artistName || a.subtitle)
    )
  );

  // 2. Collect real Spotify albums and real Spotify songs per discovery bucket
  const prefAlbumsRaw: DiscoveryAlbumCandidate[] = [];
  const prefSongsRaw: DiscoveryAlbumCandidate[] = [];
  const libAlbumsRaw: DiscoveryAlbumCandidate[] = [];
  const libSongsRaw: DiscoveryAlbumCandidate[] = [];
  const discAlbumsRaw: DiscoveryAlbumCandidate[] = [];
  const discSongsRaw: DiscoveryAlbumCandidate[] = [];

  if (carouselPool) {
    for (const alb of carouselPool.preferenceAlbums || []) {
      const c = albumToCandidate(alb, 'preference');
      if (c) prefAlbumsRaw.push(c);
    }
    for (const tr of carouselPool.preferenceTracks || []) {
      const c = songToCandidate(tr, 'preference');
      if (c) prefSongsRaw.push(c);
    }
    for (const alb of carouselPool.libraryAlbums || []) {
      const c = albumToCandidate(alb, 'library');
      if (c) libAlbumsRaw.push(c);
    }
    for (const tr of carouselPool.libraryTracks || []) {
      const c = songToCandidate(tr, 'library');
      if (c) libSongsRaw.push(c);
    }
    for (const alb of carouselPool.discoveryAlbums || []) {
      const c = albumToCandidate(alb, 'discovery');
      if (c) discAlbumsRaw.push(c);
    }
    for (const tr of carouselPool.discoveryTracks || []) {
      const c = songToCandidate(tr, 'discovery');
      if (c) discSongsRaw.push(c);
    }
  }

  if (homeFeed) {
    for (const tr of homeFeed.recentlyPlayed || []) {
      const songCand = songToCandidate(tr, 'preference');
      if (songCand) prefSongsRaw.push(songCand);
      const albCand = trackToCandidate(tr, 'preference', false, true);
      if (albCand) prefAlbumsRaw.push(albCand);
    }
    for (const tr of homeFeed.topTracks || []) {
      const songCand = songToCandidate(tr, 'preference');
      if (songCand) prefSongsRaw.push(songCand);
      const albCand = trackToCandidate(tr, 'preference', false, true);
      if (albCand) prefAlbumsRaw.push(albCand);
    }
    for (const alb of homeFeed.savedAlbums || []) {
      const c = albumToCandidate(alb, 'library');
      if (c) libAlbumsRaw.push(c);
    }
    for (const alb of homeFeed.newReleases || []) {
      const c = albumToCandidate(alb, 'discovery');
      if (c) discAlbumsRaw.push(c);
    }
  }

  if (currentTrack?.sourceType === 'spotify' && artistReleases.length > 0) {
    artistReleases.forEach((alb, idx) => {
      const bucket: CarouselSourceBucket = idx < 3 ? 'preference' : 'discovery';
      const c = albumToCandidate(alb, bucket);
      if (c) {
        if (idx < 3) prefAlbumsRaw.push(c);
        else discAlbumsRaw.push(c);
      }
    });
  }

  for (const favId of favorites) {
    const tr = savedTrackMap[favId];
    if (tr && tr.sourceType === 'spotify') {
      const songCand = songToCandidate(tr, 'library');
      if (songCand) libSongsRaw.push(songCand);
      const albCand = trackToCandidate(tr, 'library', false, true);
      if (albCand) libAlbumsRaw.push(albCand);
    }
  }

  // Interleave shuffled albums and songs per bucket BEFORE cover deduplication
  // so neither albums nor songs monopolize shared covers across sessions
  const interleaveRaw = (
    albums: DiscoveryAlbumCandidate[],
    songs: DiscoveryAlbumCandidate[]
  ): DiscoveryAlbumCandidate[] => {
    const aShuffled = shuffleWithRng(albums, rng);
    const sShuffled = shuffleWithRng(songs, rng);
    const mixed: DiscoveryAlbumCandidate[] = [];
    const maxLen = Math.max(aShuffled.length, sShuffled.length);
    const startWithSong = rng() > 0.5;
    for (let i = 0; i < maxLen; i++) {
      if (startWithSong) {
        if (i < sShuffled.length) mixed.push(sShuffled[i]);
        if (i < aShuffled.length) mixed.push(aShuffled[i]);
      } else {
        if (i < aShuffled.length) mixed.push(aShuffled[i]);
        if (i < sShuffled.length) mixed.push(sShuffled[i]);
      }
    }
    return mixed;
  };

  const prefPool = dedupeCandidates(
    interleaveRaw(prefAlbumsRaw, prefSongsRaw),
    blockedIds,
    blockedArt,
    blockedNames
  );
  const prefIds = new Set(prefPool.map((p) => p.id));
  const prefArt = new Set(prefPool.map((p) => normalizeArtworkKey(p.artwork)));
  const prefNames = new Set(
    prefPool.map((p) =>
      normalizeTitleArtistKey(p.title, p.spotifyAlbum?.artistName || p.subtitle)
    )
  );

  const libPool = dedupeCandidates(
    interleaveRaw(libAlbumsRaw, libSongsRaw),
    new Set([...blockedIds, ...prefIds]),
    new Set([...blockedArt, ...prefArt]),
    new Set([...blockedNames, ...prefNames])
  );
  const libIds = new Set(libPool.map((p) => p.id));
  const libArt = new Set(libPool.map((p) => normalizeArtworkKey(p.artwork)));
  const libNames = new Set(
    libPool.map((p) =>
      normalizeTitleArtistKey(p.title, p.spotifyAlbum?.artistName || p.subtitle)
    )
  );

  const discPool = dedupeCandidates(
    interleaveRaw(discAlbumsRaw, discSongsRaw),
    new Set([...blockedIds, ...prefIds, ...libIds]),
    new Set([...blockedArt, ...prefArt, ...libArt]),
    new Set([...blockedNames, ...prefNames, ...libNames])
  );

  const totalAvailable = prefPool.length + libPool.length + discPool.length;
  if (totalAvailable === 0) {
    return { entries: anchored, reservePool: [] };
  }

  const remainingSlots = Math.max(0, targetCount - anchored.length);
  let selected: DiscoveryAlbumCandidate[] = [];

  if (mode === 'random') {
    const combined = [...prefPool, ...libPool, ...discPool];
    selected = interleaveAndCapArtists(
      combined.filter((c) => c.kind === 'spotify-album'),
      combined.filter((c) => c.kind !== 'spotify-album'),
      remainingSlots,
      recentIndexMap,
      rng
    );
  } else {
    const weights =
      mode === 'library'
        ? { pref: 0.2, lib: 0.75, disc: 0.05 }
        : mode === 'discover'
          ? { pref: 0.25, lib: 0.1, disc: 0.65 }
          : { pref: 0.55, lib: 0.27, disc: 0.18 };

    let prefQuota = Math.min(prefPool.length, Math.round(remainingSlots * weights.pref));
    let libQuota = Math.min(libPool.length, Math.round(remainingSlots * weights.lib));
    let discQuota = Math.min(
      discPool.length,
      Math.max(0, remainingSlots - prefQuota - libQuota)
    );

    let deficit = remainingSlots - (prefQuota + libQuota + discQuota);
    while (deficit > 0) {
      let assigned = false;
      if (mode === 'library') {
        if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        } else if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        }
      } else if (mode === 'discover') {
        if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        } else if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        }
      } else {
        if (prefQuota < prefPool.length) {
          prefQuota++;
          deficit--;
          assigned = true;
        } else if (libQuota < libPool.length) {
          libQuota++;
          deficit--;
          assigned = true;
        } else if (discQuota < discPool.length) {
          discQuota++;
          deficit--;
          assigned = true;
        }
      }
      if (!assigned) break;
    }

    const pickedPref = interleaveAndCapArtists(
      prefPool.filter((c) => c.kind === 'spotify-album'),
      prefPool.filter((c) => c.kind !== 'spotify-album'),
      prefQuota,
      recentIndexMap,
      rng
    );
    const pickedLib = interleaveAndCapArtists(
      libPool.filter((c) => c.kind === 'spotify-album'),
      libPool.filter((c) => c.kind !== 'spotify-album'),
      libQuota,
      recentIndexMap,
      rng
    );
    const pickedDisc = interleaveAndCapArtists(
      discPool.filter((c) => c.kind === 'spotify-album'),
      discPool.filter((c) => c.kind !== 'spotify-album'),
      discQuota,
      recentIndexMap,
      rng
    );

    const merged = [...pickedPref, ...pickedLib, ...pickedDisc];
    selected = interleaveAndCapArtists(
      merged.filter((c) => c.kind === 'spotify-album'),
      merged.filter((c) => c.kind !== 'spotify-album'),
      remainingSlots,
      recentIndexMap,
      rng
    );
  }

  const finalEntries = [...anchored, ...selected];
  const selectedIds = new Set(finalEntries.map((e) => e.id));
  const selectedArts = new Set(finalEntries.map((e) => normalizeArtworkKey(e.artwork)));
  const selectedNames = new Set(
    finalEntries.map((e) =>
      normalizeTitleArtistKey(e.title, e.spotifyAlbum?.artistName || e.subtitle)
    )
  );

  const reservePool = dedupeCandidates(
    [...prefPool, ...libPool, ...discPool],
    selectedIds,
    selectedArts,
    selectedNames
  );

  return { entries: finalEntries, reservePool };
}

export function buildPersonalizedSongCarouselSelection(
  params: BuildCarouselSelectionParams
): BuildCarouselSelectionResult {
  const {
    mode,
    carouselPool,
    homeFeed,
    currentTrack,
    savedTrackMap,
    favorites,
    recentlyShownIds,
    sessionSeed,
    targetCount = 16,
    spotifyAuthenticated = Boolean(carouselPool || homeFeed),
  } = params;

  const rng = createRng(sessionSeed ^ 0x9e3779b9);
  const recentIndexMap = new Map<string, number>();
  recentlyShownIds.forEach((id, idx) => {
    if (!recentIndexMap.has(id)) recentIndexMap.set(id, idx);
  });

  const anchored: DiscoveryAlbumCandidate[] = [];
  if (currentTrack) {
    const anchoredSong = songToCandidate(currentTrack, 'current', true);
    if (anchoredSong) {
      anchored.push(anchoredSong);
    } else if (currentTrack.sourceType === 'local') {
      anchored.push({
        id: currentTrack.id,
        title: currentTrack.title,
        subtitle: currentTrack.artistName,
        artwork: isValidArtworkUrl(currentTrack.artwork)
          ? currentTrack.artwork
          : '',
        kind: 'track-fallback',
        track: currentTrack,
        isCurrentRelease: true,
        bucket: 'current',
      });
    }
    if (currentTrack.sourceType === 'local') {
      return { entries: anchored, reservePool: [] };
    }
  }

  if (!spotifyAuthenticated) {
    return { entries: anchored, reservePool: [] };
  }

  const blockedIds = new Set(anchored.map((a) => a.id));
  const blockedArt = new Set<string>();
  const blockedNames = new Set(
    anchored.map((a) => normalizeTitleArtistKey(a.title, a.subtitle))
  );

  const rawPreference: DiscoveryAlbumCandidate[] = [];
  const rawLibrary: DiscoveryAlbumCandidate[] = [];
  const rawDiscovery: DiscoveryAlbumCandidate[] = [];

  if (carouselPool) {
    for (const tr of carouselPool.preferenceTracks || []) {
      const c = songToCandidate(tr, 'preference');
      if (c) rawPreference.push(c);
    }
    for (const tr of carouselPool.libraryTracks || []) {
      const c = songToCandidate(tr, 'library');
      if (c) rawLibrary.push(c);
    }
    for (const tr of carouselPool.discoveryTracks || []) {
      const c = songToCandidate(tr, 'discovery');
      if (c) rawDiscovery.push(c);
    }
  }

  if (homeFeed) {
    for (const tr of homeFeed.recentlyPlayed || []) {
      const c = songToCandidate(tr, 'preference');
      if (c) rawPreference.push(c);
    }
    for (const tr of homeFeed.topTracks || []) {
      const c = songToCandidate(tr, 'preference');
      if (c) rawPreference.push(c);
    }
  }

  for (const favId of favorites) {
    const tr = savedTrackMap[favId];
    if (tr && tr.sourceType === 'spotify') {
      const c = songToCandidate(tr, 'library');
      if (c) rawLibrary.push(c);
    }
  }

  // Dedupe songs by track ID and title+artist (allow multiple tracks from same album artwork if distinct songs!)
  const dedupeSongs = (
    items: DiscoveryAlbumCandidate[],
    skipIds: Set<string>,
    skipNames: Set<string>
  ) => {
    const sIds = new Set(skipIds);
    const sNames = new Set(skipNames);
    const out: DiscoveryAlbumCandidate[] = [];
    for (const item of items) {
      if (!item.id || !isValidArtworkUrl(item.artwork)) continue;
      const nKey = normalizeTitleArtistKey(item.title, item.subtitle);
      if (sIds.has(item.id) || sNames.has(nKey)) continue;
      sIds.add(item.id);
      sNames.add(nKey);
      out.push(item);
    }
    return out;
  };

  void blockedArt;

  const prefPool = dedupeSongs(rawPreference, blockedIds, blockedNames);
  const prefIds = new Set(prefPool.map((p) => p.id));
  const prefNames = new Set(
    prefPool.map((p) => normalizeTitleArtistKey(p.title, p.subtitle))
  );

  const libPool = dedupeSongs(
    rawLibrary,
    new Set([...blockedIds, ...prefIds]),
    new Set([...blockedNames, ...prefNames])
  );
  const libIds = new Set(libPool.map((p) => p.id));
  const libNames = new Set(
    libPool.map((p) => normalizeTitleArtistKey(p.title, p.subtitle))
  );

  const discPool = dedupeSongs(
    rawDiscovery,
    new Set([...blockedIds, ...prefIds, ...libIds]),
    new Set([...blockedNames, ...prefNames, ...libNames])
  );

  const totalAvailable = prefPool.length + libPool.length + discPool.length;
  if (totalAvailable === 0) {
    return { entries: anchored, reservePool: [] };
  }

  const remainingSlots = Math.max(0, targetCount - anchored.length);
  let selected: DiscoveryAlbumCandidate[] = [];

  if (mode === 'random') {
    selected = weightedSampleFromPool(
      [...prefPool, ...libPool, ...discPool],
      remainingSlots,
      recentIndexMap,
      rng
    );
  } else {
    const weights =
      mode === 'library'
        ? { pref: 0.2, lib: 0.75, disc: 0.05 }
        : mode === 'discover'
          ? { pref: 0.25, lib: 0.1, disc: 0.65 }
          : { pref: 0.55, lib: 0.25, disc: 0.2 };

    let prefQuota = Math.min(prefPool.length, Math.round(remainingSlots * weights.pref));
    let libQuota = Math.min(libPool.length, Math.round(remainingSlots * weights.lib));
    let discQuota = Math.min(
      discPool.length,
      Math.max(0, remainingSlots - prefQuota - libQuota)
    );

    let deficit = remainingSlots - (prefQuota + libQuota + discQuota);
    while (deficit > 0) {
      let assigned = false;
      if (prefQuota < prefPool.length) {
        prefQuota++;
        deficit--;
        assigned = true;
      } else if (libQuota < libPool.length) {
        libQuota++;
        deficit--;
        assigned = true;
      } else if (discQuota < discPool.length) {
        discQuota++;
        deficit--;
        assigned = true;
      }
      if (!assigned) break;
    }

    const pickedPref = weightedSampleFromPool(prefPool, prefQuota, recentIndexMap, rng);
    const pickedLib = weightedSampleFromPool(libPool, libQuota, recentIndexMap, rng);
    const pickedDisc = weightedSampleFromPool(discPool, discQuota, recentIndexMap, rng);

    selected = weightedSampleFromPool(
      [...pickedPref, ...pickedLib, ...pickedDisc],
      remainingSlots,
      recentIndexMap,
      rng
    );
  }

  const finalEntries = [...anchored, ...selected];
  const selectedIds = new Set(finalEntries.map((e) => e.id));
  const selectedNames = new Set(
    finalEntries.map((e) => normalizeTitleArtistKey(e.title, e.subtitle))
  );

  const reservePool = dedupeSongs(
    [...prefPool, ...libPool, ...discPool],
    selectedIds,
    selectedNames
  );

  return { entries: finalEntries, reservePool };
}

