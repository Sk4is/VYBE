import type { AppLanguage } from '../types/music';

export const MIN_RATING_SCORE = 0;
export const MAX_RATING_SCORE = 10;
export const MIN_RATING_TENTHS = 0;
export const MAX_RATING_TENTHS = 100;

export type RatingCategoryId =
  | 'mala'
  | 'regular'
  | 'buena'
  | 'genial'
  | 'excelente';

export type AlbumRankingStatus =
  | 'completed'
  | 'provisional'
  | 'below_threshold'
  | 'pending_metadata'
  | 'single_track_excluded';

export type RankingsTabId = 'albums' | 'songs';
export type RankingsLayoutMode = 'grid' | 'list';
export type ShowcaseSpeed = 'fast' | 'normal' | 'cinematic';
export type TierListId = 'S' | 'A' | 'B' | 'C' | 'D';

export interface TierListThresholds {
  S: number;
  A: number;
  B: number;
  C: number;
}

export interface RankingsExtendedPreferences {
  showcaseSpeed: ShowcaseSpeed;
  showcaseSoundEnabled: boolean;
  showcaseShowControls: boolean;
  tierListSortByRating: boolean;
  tierThresholds: TierListThresholds;
}

export interface TrackRatingHistoryEntry {
  id: string;
  canonicalTrackKey: string;
  canonicalAlbumKey: string | null;
  trackTitle: string;
  artistName: string;
  albumTitle: string;
  albumArtwork: string;
  previousTenths: number | null;
  newTenths: number | null;
  actionType: 'create' | 'update' | 'delete';
  changedAt: number;
}

export interface RankingReviewRecord {
  entityType: 'song' | 'album';
  canonicalEntityKey: string;
  title: string;
  artistName: string;
  artwork: string;
  shortReview: string;
  longNotes: string;
  favoriteMoments: string;
  createdAt: number;
  updatedAt: number;
}

export type AlbumSortField =
  | 'rating'
  | 'title'
  | 'artist'
  | 'releaseDate'
  | 'ratingDate';

export type SongSortField =
  | 'rating'
  | 'title'
  | 'artist'
  | 'releaseDate'
  | 'ratingDate';

export type SortDirection = 'asc' | 'desc';
export type AlbumCompletionFilter = 'all' | 'provisional' | 'completed';

export interface AlbumsRankingPreferences {
  sortField: AlbumSortField;
  sortDirection: SortDirection;
  artistFilter: string | null;
  completionFilter: AlbumCompletionFilter;
  searchQuery: string;
}

export interface SongsRankingPreferences {
  sortField: SongSortField;
  sortDirection: SortDirection;
  artistFilter: string | null;
  searchQuery: string;
}

export interface RankingsPreferencesState {
  activeTab: RankingsTabId;
  albumsLayout: RankingsLayoutMode;
  albums: AlbumsRankingPreferences;
  songs: SongsRankingPreferences;
  extended: RankingsExtendedPreferences;
  updatedAt: number;
}

export interface TrackRatingArtistRef {
  id: string;
  spotifyId?: string;
  name: string;
}

export interface TrackRatingRecord {
  id: string;
  canonicalTrackKey: string;
  providerSource: 'spotify' | 'local';
  spotifyTrackId: string | null;
  isrc: string | null;
  trackTitle: string;
  artistId: string;
  artistName: string;
  artists: TrackRatingArtistRef[];
  canonicalAlbumKey: string | null;
  spotifyAlbumId: string | null;
  albumTitle: string;
  albumArtwork: string;
  albumReleaseDate: string;
  albumTotalTracks: number | null;
  discNumber: number;
  trackNumber: number;
  durationSec: number;
  ratingTenths: number;
  score: number;
  createdAt: number;
  updatedAt: number;
  trackSnapshot?: Record<string, unknown> | null;
}

export interface RankingAlbumCatalogEntry {
  canonicalAlbumKey: string;
  spotifyAlbumId: string | null;
  title: string;
  editionLabel: string;
  artistId: string;
  artistName: string;
  artwork: string;
  releaseDate: string;
  totalTracks: number;
  trackKeys: string[];
  updatedAt: number;
}

export interface ComputedAlbumRanking {
  canonicalAlbumKey: string;
  spotifyAlbumId: string | null;
  navigableAlbumId: string | null;
  title: string;
  editionLabel: string;
  artistId: string;
  artistName: string;
  canonicalArtistKey: string;
  artwork: string;
  releaseDate: string;
  releaseYear: number | null;
  totalTracks: number | null;
  minimumRatedTracks: number | null;
  ratedTracksCount: number;
  remainingToEligibility: number;
  completionRatio: number;
  sumTenths: number;
  averageScore: number | null;
  formattedAverage: string | null;
  category: RatingCategoryMeta | null;
  status: AlbumRankingStatus;
  isEligibleForRankings: boolean;
  latestRatedAt: number;
  firstRatedAt: number;
  ratedTrackKeys: string[];
  ratings: TrackRatingRecord[];
}

export interface RatingCategoryMeta {
  id: RatingCategoryId;
  colorKey: 'red' | 'orange' | 'yellow' | 'blue' | 'green';
  accentHex: string;
  badgeTextClass: string;
  badgeBgClass: string;
  badgeBorderClass: string;
  dotClass: string;
  barClass: string;
  labelEn: string;
  labelEs: string;
}

export const RATING_CATEGORIES: Record<RatingCategoryId, RatingCategoryMeta> = {
  mala: {
    id: 'mala',
    colorKey: 'red',
    accentHex: '#E32735',
    badgeTextClass: 'text-rose-300',
    badgeBgClass: 'bg-rose-500/14',
    badgeBorderClass: 'border-rose-400/35',
    dotClass: 'bg-rose-400',
    barClass: 'bg-rose-400',
    labelEn: 'Poor',
    labelEs: 'Mala',
  },
  regular: {
    id: 'regular',
    colorKey: 'orange',
    accentHex: '#E5A523',
    badgeTextClass: 'text-amber-300',
    badgeBgClass: 'bg-amber-500/14',
    badgeBorderClass: 'border-amber-400/35',
    dotClass: 'bg-amber-400',
    barClass: 'bg-amber-400',
    labelEn: 'Fair',
    labelEs: 'Regular',
  },
  buena: {
    id: 'buena',
    colorKey: 'yellow',
    accentHex: '#39B8D7',
    badgeTextClass: 'text-cyan-300',
    badgeBgClass: 'bg-cyan-500/14',
    badgeBorderClass: 'border-cyan-400/35',
    dotClass: 'bg-cyan-400',
    barClass: 'bg-cyan-400',
    labelEn: 'Good',
    labelEs: 'Buena',
  },
  genial: {
    id: 'genial',
    colorKey: 'blue',
    accentHex: '#7650E8',
    badgeTextClass: 'text-violet-300',
    badgeBgClass: 'bg-violet-500/14',
    badgeBorderClass: 'border-violet-400/35',
    dotClass: 'bg-violet-400',
    barClass: 'bg-violet-400',
    labelEn: 'Great',
    labelEs: 'Genial',
  },
  excelente: {
    id: 'excelente',
    colorKey: 'green',
    accentHex: '#ED3CA8',
    badgeTextClass: 'text-fuchsia-300',
    badgeBgClass: 'bg-fuchsia-500/14',
    badgeBorderClass: 'border-fuchsia-400/35',
    dotClass: 'bg-fuchsia-400',
    barClass: 'bg-fuchsia-400',
    labelEn: 'Excellent',
    labelEs: 'Excelente',
  },
};

export const DEFAULT_ALBUMS_RANKING_PREFS: AlbumsRankingPreferences = {
  sortField: 'rating',
  sortDirection: 'desc',
  artistFilter: null,
  completionFilter: 'all',
  searchQuery: '',
};

export const DEFAULT_SONGS_RANKING_PREFS: SongsRankingPreferences = {
  sortField: 'rating',
  sortDirection: 'desc',
  artistFilter: null,
  searchQuery: '',
};

export const DEFAULT_TIER_THRESHOLDS: TierListThresholds = {
  S: 9.0,
  A: 7.5,
  B: 6.0,
  C: 4.0,
};

export const DEFAULT_RANKINGS_EXTENDED_PREFS: RankingsExtendedPreferences = {
  showcaseSpeed: 'normal',
  showcaseSoundEnabled: true,
  showcaseShowControls: true,
  tierListSortByRating: true,
  tierThresholds: { ...DEFAULT_TIER_THRESHOLDS },
};

export const DEFAULT_RANKINGS_PREFERENCES: RankingsPreferencesState = {
  activeTab: 'albums',
  albumsLayout: 'grid',
  albums: { ...DEFAULT_ALBUMS_RANKING_PREFS },
  songs: { ...DEFAULT_SONGS_RANKING_PREFS },
  extended: {
    ...DEFAULT_RANKINGS_EXTENDED_PREFS,
    tierThresholds: { ...DEFAULT_TIER_THRESHOLDS },
  },
  updatedAt: 0,
};

export function createDefaultRankingsPreferences(): RankingsPreferencesState {
  return {
    activeTab: 'albums',
    albumsLayout: 'grid',
    albums: { ...DEFAULT_ALBUMS_RANKING_PREFS },
    songs: { ...DEFAULT_SONGS_RANKING_PREFS },
    extended: {
      ...DEFAULT_RANKINGS_EXTENDED_PREFS,
      tierThresholds: { ...DEFAULT_TIER_THRESHOLDS },
    },
    updatedAt: 0,
  };
}

/**
 * Validates and converts a 0.0-10.0 score (0.1 step) into an exact integer tenths value (0..100).
 * Rejects NaN, Infinity, out-of-range values, and sub-0.1 increments to prevent precision drift.
 */
export function scoreToTenths(score: unknown): number | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  if (score < MIN_RATING_SCORE || score > MAX_RATING_SCORE) return null;
  const scaled = score * 10;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-5) return null;
  if (rounded < MIN_RATING_TENTHS || rounded > MAX_RATING_TENTHS) return null;
  return rounded;
}

/**
 * Snaps an arbitrary finite slider value to a clean 0.1-increment score in [0, 10].
 */
export function quantizeScore(score: number): number {
  if (!Number.isFinite(score)) return 5.0;
  const clamped = Math.max(MIN_RATING_SCORE, Math.min(MAX_RATING_SCORE, score));
  return Math.round(clamped * 10) / 10;
}

export function tenthsToScore(tenths: number): number {
  const safe = Math.max(
    MIN_RATING_TENTHS,
    Math.min(MAX_RATING_TENTHS, Math.round(tenths))
  );
  return safe / 10;
}

export function formatSongScoreFromTenths(tenths: number): string {
  return tenthsToScore(tenths).toFixed(1);
}

export function formatSongScore(score: number): string {
  return quantizeScore(score).toFixed(1);
}

export function computeExactAlbumAverage(
  sumTenths: number,
  ratedCount: number
): { averageScore: number | null; formatted: string | null } {
  if (!Number.isFinite(sumTenths) || ratedCount <= 0) {
    return { averageScore: null, formatted: null };
  }
  const averageScore = sumTenths / (ratedCount * 10);
  return {
    averageScore,
    formatted: averageScore.toFixed(2),
  };
}

export function getRatingCategoryForScore(score: number): RatingCategoryMeta {
  const safe = Number.isFinite(score)
    ? Math.max(0, Math.min(10, score))
    : 0;
  // Compare at 1e-4 precision so 4.0, 6.0, 7.5, 9.0 never misclassify due to IEEE rounding
  const scaledTenThousandths = Math.round(safe * 10000);
  if (scaledTenThousandths < 40000) return RATING_CATEGORIES.mala;
  if (scaledTenThousandths < 60000) return RATING_CATEGORIES.regular;
  if (scaledTenThousandths < 75000) return RATING_CATEGORIES.buena;
  if (scaledTenThousandths < 90000) return RATING_CATEGORIES.genial;
  return RATING_CATEGORIES.excelente;
}

export function getRatingCategoryForTenths(tenths: number): RatingCategoryMeta {
  return getRatingCategoryForScore(tenthsToScore(tenths));
}

export function getRatingCategoryLabel(
  category: RatingCategoryMeta,
  language: AppLanguage
): string {
  return language === 'en' ? category.labelEn : category.labelEs;
}

export function computeMinimumRatedTracks(totalTracks: number): number {
  if (!Number.isFinite(totalTracks) || totalTracks <= 0) return 0;
  return Math.ceil(totalTracks * 0.5);
}

export function normalizeCompareText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyIdentityToken(value: unknown): string {
  return normalizeCompareText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function stripSpotifyTrackPrefix(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('sp-trk-')) return s.slice('sp-trk-'.length).trim();
  if (s.startsWith('spotify:track:')) return s.slice('spotify:track:'.length).trim();
  return s;
}

export function stripSpotifyAlbumPrefix(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('sp-alb-')) return s.slice('sp-alb-'.length).trim();
  if (s.startsWith('spotify:album:')) return s.slice('spotify:album:'.length).trim();
  return s;
}

export function isValidSpotifyId(raw: unknown): boolean {
  const s = String(raw ?? '').trim();
  return /^[A-Za-z0-9]{10,40}$/.test(s);
}

export function normalizeIsrc(raw: unknown): string | null {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{2}[A-Z0-9]{10}$/.test(s) ? s : null;
}

const GENERIC_UNKNOWN_ALBUMS = new Set([
  '',
  'unknown album',
  'album desconocido',
  'personal audio',
  'audio personal',
  'local audio',
  'local files',
  'archivos locales',
  'vybe library',
]);

export function resolveCanonicalAlbumKey(input: {
  albumId?: string | null;
  spotifyAlbumId?: string | null;
  albumTitle?: string | null;
  artistName?: string | null;
  sourceType?: string | null;
}): {
  canonicalAlbumKey: string | null;
  spotifyAlbumId: string | null;
} {
  const explicitSp = stripSpotifyAlbumPrefix(input.spotifyAlbumId);
  if (isValidSpotifyId(explicitSp)) {
    return {
      canonicalAlbumKey: `sp-alb-${explicitSp}`,
      spotifyAlbumId: explicitSp,
    };
  }

  const rawAlbumId = String(input.albumId ?? '').trim();
  if (rawAlbumId.startsWith('sp-alb-') || rawAlbumId.startsWith('spotify:album:')) {
    const clean = stripSpotifyAlbumPrefix(rawAlbumId);
    if (isValidSpotifyId(clean)) {
      return {
        canonicalAlbumKey: `sp-alb-${clean}`,
        spotifyAlbumId: clean,
      };
    }
  }

  if (rawAlbumId.startsWith('local-alb-')) {
    return {
      canonicalAlbumKey: rawAlbumId,
      spotifyAlbumId: null,
    };
  }

  const normAlbum = normalizeCompareText(input.albumTitle);
  if (GENERIC_UNKNOWN_ALBUMS.has(normAlbum)) {
    return { canonicalAlbumKey: null, spotifyAlbumId: null };
  }

  const albumSlug = slugifyIdentityToken(input.albumTitle);
  if (!albumSlug) {
    return { canonicalAlbumKey: null, spotifyAlbumId: null };
  }
  const artistSlug = slugifyIdentityToken(input.artistName) || 'artist';
  return {
    canonicalAlbumKey: `local-alb-${artistSlug}--${albumSlug}`,
    spotifyAlbumId: null,
  };
}

export function extractEditionLabel(albumTitle: string): string {
  const trimmed = String(albumTitle ?? '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(
    /[\(\[]\s*([^)\]]*(?:deluxe|expanded|remaster|anniversary|edition|edicion|edición|super|special|bonus|collector|version|versión|live|acoustic)[^)\]]*)\s*[\)\]]/i
  );
  if (match?.[1]) return match[1].trim();
  const dashMatch = trimmed.match(
    /\s[-–—]\s+([^-\n]*(?:deluxe|expanded|remaster|anniversary|edition|edicion|edición|special|bonus)[^-\n]*)$/i
  );
  return dashMatch?.[1]?.trim() ?? '';
}

export function resolveCanonicalTrackIdentity(track: {
  id?: string | null;
  sourceType?: string | null;
  spotifyId?: string | null;
  isrc?: string | null;
  localSha256?: string | null;
  localTrackId?: string | null;
  title?: string | null;
  artistName?: string | null;
  albumId?: string | null;
  albumTitle?: string | null;
  duration?: number | null;
  discNumber?: number | null;
  trackNumber?: number | null;
}): {
  canonicalTrackKey: string;
  providerSource: 'spotify' | 'local';
  spotifyTrackId: string | null;
  isrc: string | null;
} {
  const isrc = normalizeIsrc(track.isrc);
  const rawId = String(track.id ?? '').trim();

  const candidateSpId = isValidSpotifyId(track.spotifyId)
    ? String(track.spotifyId).trim()
    : rawId.startsWith('sp-trk-') || rawId.startsWith('spotify:track:')
      ? stripSpotifyTrackPrefix(rawId)
      : '';

  if (isValidSpotifyId(candidateSpId)) {
    return {
      canonicalTrackKey: `sp-trk-${candidateSpId}`,
      providerSource: 'spotify',
      spotifyTrackId: candidateSpId,
      isrc,
    };
  }

  const sha = String(track.localSha256 ?? '')
    .trim()
    .toLowerCase();
  if (/^[a-f0-9]{64}$/.test(sha)) {
    return {
      canonicalTrackKey: `local-sha-${sha}`,
      providerSource: 'local',
      spotifyTrackId: null,
      isrc,
    };
  }

  const localId = String(track.localTrackId ?? '').trim();
  if (localId) {
    return {
      canonicalTrackKey: localId.startsWith('local-')
        ? localId
        : `local-trk-${localId}`,
      providerSource: 'local',
      spotifyTrackId: null,
      isrc,
    };
  }

  if (rawId && !rawId.startsWith('blob:') && !rawId.startsWith('http')) {
    return {
      canonicalTrackKey: rawId.startsWith('local-')
        ? rawId
        : `trk-${slugifyIdentityToken(rawId) || rawId}`,
      providerSource: track.sourceType === 'spotify' ? 'spotify' : 'local',
      spotifyTrackId: null,
      isrc,
    };
  }

  // Last-resort deterministic key from rich metadata (never title alone)
  const tSlug = slugifyIdentityToken(track.title) || 'track';
  const aSlug = slugifyIdentityToken(track.artistName) || 'artist';
  const albSlug =
    slugifyIdentityToken(track.albumId || track.albumTitle) || 'single';
  const dur = Math.max(0, Math.round(Number(track.duration ?? 0)));
  return {
    canonicalTrackKey: `meta-${aSlug}--${albSlug}--${tSlug}--${dur}`,
    providerSource: track.sourceType === 'spotify' ? 'spotify' : 'local',
    spotifyTrackId: null,
    isrc,
  };
}

export function buildCanonicalArtistKey(
  artistId?: string | null,
  artistName?: string | null
): string {
  const cleanId = String(artistId ?? '').trim();
  if (cleanId) return cleanId;
  const slug = slugifyIdentityToken(artistName);
  return slug ? `name:${slug}` : 'name:unknown';
}

export function parseReleaseYear(releaseDate?: string | null): number | null {
  const s = String(releaseDate ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})/);
  if (!m) return null;
  const y = Number(m[1]);
  return Number.isFinite(y) && y >= 1800 && y <= 2200 ? y : null;
}

export function parseReleaseDateTimestamp(releaseDate?: string | null): number {
  const s = String(releaseDate ?? '').trim();
  if (!s) return 0;
  if (/^\d{4}$/.test(s)) return Date.UTC(Number(s), 0, 1);
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-').map(Number);
    return Date.UTC(y, Math.max(0, m - 1), 1);
  }
  const ts = Date.parse(s);
  return Number.isFinite(ts) ? ts : 0;
}

export function deduplicateTrackKeys(keys: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of keys) {
    const k = String(raw ?? '').trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

/**
 * Resolves a track rating from the user's rating map using exact canonical track key first,
 * and reliable ISRC match second (never lazily by song title).
 */
export function findTrackRatingInMap(
  ratingsByKey: Record<string, TrackRatingRecord> | Map<string, TrackRatingRecord>,
  track: Parameters<typeof resolveCanonicalTrackIdentity>[0]
): TrackRatingRecord | null {
  const { canonicalTrackKey, isrc } = resolveCanonicalTrackIdentity(track);
  const direct =
    ratingsByKey instanceof Map
      ? ratingsByKey.get(canonicalTrackKey)
      : ratingsByKey[canonicalTrackKey];
  if (direct) return direct;

  if (isrc) {
    const values =
      ratingsByKey instanceof Map
        ? ratingsByKey.values()
        : Object.values(ratingsByKey);
    for (const rec of values) {
      if (rec.isrc && rec.isrc === isrc) {
        return rec;
      }
    }
  }
  return null;
}

/**
 * Computes all album summaries strictly from individual song ratings + canonical album edition metadata.
 * Never allows manual album scores. Enforces the 50% minimum rated tracks threshold.
 */
export function computeAlbumRankings(
  songRatingsInput: TrackRatingRecord[] | Record<string, TrackRatingRecord>,
  albumCatalogInput:
    | RankingAlbumCatalogEntry[]
    | Record<string, RankingAlbumCatalogEntry>
): {
  allAlbums: ComputedAlbumRanking[];
  eligibleAlbums: ComputedAlbumRanking[];
  byAlbumKey: Record<string, ComputedAlbumRanking>;
} {
  const ratingsList = Array.isArray(songRatingsInput)
    ? songRatingsInput
    : Object.values(songRatingsInput);
  const catalogList = Array.isArray(albumCatalogInput)
    ? albumCatalogInput
    : Object.values(albumCatalogInput);

  const catalogMap = new Map<string, RankingAlbumCatalogEntry>();
  for (const entry of catalogList) {
    if (!entry?.canonicalAlbumKey) continue;
    catalogMap.set(entry.canonicalAlbumKey, {
      ...entry,
      trackKeys: deduplicateTrackKeys(entry.trackKeys || []),
    });
  }

  const ratingsByTrackKey = new Map<string, TrackRatingRecord>();
  const ratingsByIsrc = new Map<string, TrackRatingRecord>();
  const ratingsGroupedByAlbum = new Map<string, TrackRatingRecord[]>();

  for (const r of ratingsList) {
    if (!r || !r.canonicalTrackKey) continue;
    ratingsByTrackKey.set(r.canonicalTrackKey, r);
    if (r.isrc) {
      ratingsByIsrc.set(r.isrc, r);
    }
    if (r.canonicalAlbumKey) {
      const bucket = ratingsGroupedByAlbum.get(r.canonicalAlbumKey);
      if (bucket) bucket.push(r);
      else ratingsGroupedByAlbum.set(r.canonicalAlbumKey, [r]);
    }
  }

  const allAlbumKeys = new Set<string>([
    ...catalogMap.keys(),
    ...ratingsGroupedByAlbum.keys(),
  ]);

  const allAlbums: ComputedAlbumRanking[] = [];
  const eligibleAlbums: ComputedAlbumRanking[] = [];
  const byAlbumKey: Record<string, ComputedAlbumRanking> = {};

  for (const albumKey of allAlbumKeys) {
    const catalog = catalogMap.get(albumKey) ?? null;
    const directAlbumRatings = ratingsGroupedByAlbum.get(albumKey) ?? [];

    // Deduplicate matched ratings per unique canonical track (and ISRC) in this edition
    const uniqueMatchedRatingsMap = new Map<string, TrackRatingRecord>();
    const matchedIsrcs = new Set<string>();

    const registerMatchedRating = (rec: TrackRatingRecord) => {
      if (uniqueMatchedRatingsMap.has(rec.canonicalTrackKey)) return;
      const normIsrc = normalizeIsrc(rec.isrc);
      if (normIsrc && matchedIsrcs.has(normIsrc)) return;
      uniqueMatchedRatingsMap.set(rec.canonicalTrackKey, rec);
      if (normIsrc) matchedIsrcs.add(normIsrc);
    };

    if (catalog && catalog.trackKeys.length > 0) {
      for (const rawSlotKey of catalog.trackKeys) {
        const slotKey = rawSlotKey.startsWith('spotify:track:')
          ? `sp-trk-${rawSlotKey.slice('spotify:track:'.length).trim()}`
          : rawSlotKey;
        const direct = ratingsByTrackKey.get(slotKey);
        if (direct) {
          registerMatchedRating(direct);
        }
      }
      // Also include any direct ratings tagged with this canonicalAlbumKey that weren't in trackKeys yet
      for (const r of directAlbumRatings) {
        registerMatchedRating(r);
      }
    } else {
      for (const r of directAlbumRatings) {
        registerMatchedRating(r);
      }
    }

    const uniqueRatings = Array.from(uniqueMatchedRatingsMap.values());
    if (uniqueRatings.length === 0) {
      // Do not surface unrated cached albums in computed album rankings
      continue;
    }

    // Count distinct catalog slots after collapsing duplicate provider keys & duplicate ISRCs
    let catalogDistinctCount = 0;
    if (catalog && catalog.trackKeys.length > 0) {
      const seenCatalogSlots = new Set<string>();
      const seenCatalogIsrcs = new Set<string>();
      for (const rawSlotKey of catalog.trackKeys) {
        const slotKey = rawSlotKey.startsWith('spotify:track:')
          ? `sp-trk-${rawSlotKey.slice('spotify:track:'.length).trim()}`
          : rawSlotKey;
        if (!slotKey || seenCatalogSlots.has(slotKey)) continue;
        const matchedRating = ratingsByTrackKey.get(slotKey);
        const slotIsrc = matchedRating ? normalizeIsrc(matchedRating.isrc) : null;
        if (slotIsrc && seenCatalogIsrcs.has(slotIsrc)) continue;
        seenCatalogSlots.add(slotKey);
        if (slotIsrc) seenCatalogIsrcs.add(slotIsrc);
        catalogDistinctCount += 1;
      }
    }

    const sample = uniqueRatings[0];
    const catalogTotal =
      catalog && Number.isFinite(catalog.totalTracks) && catalog.totalTracks > 0
        ? Math.round(catalog.totalTracks)
        : 0;
    const ratingClaimedTotal = uniqueRatings.reduce((max, r) => {
      const val =
        typeof r.albumTotalTracks === 'number' &&
        Number.isFinite(r.albumTotalTracks) &&
        r.albumTotalTracks > 0
          ? Math.round(r.albumTotalTracks)
          : 0;
      return Math.max(max, val);
    }, 0);

    const distinctKnownCount = Math.max(uniqueRatings.length, catalogDistinctCount);
    const verifiedReportedTotal = Math.max(catalogTotal, ratingClaimedTotal);
    // Do not mistake an incomplete metadata snippet returning 1 track for a confirmed 1-track release.
    // Classify as 1-track only when verified metadata reports totalTracks === 1 (and distinct known tracks <= 1).
    const rawTotalTracks =
      verifiedReportedTotal > 0
        ? Math.max(verifiedReportedTotal, distinctKnownCount)
        : distinctKnownCount >= 2
          ? distinctKnownCount
          : 0;

    const totalTracks = rawTotalTracks > 0 ? rawTotalTracks : null;
    const ratedTracksCount = uniqueRatings.length;

    let sumTenths = 0;
    let latestRatedAt = 0;
    let firstRatedAt = Number.MAX_SAFE_INTEGER;
    for (const r of uniqueRatings) {
      sumTenths += r.ratingTenths;
      if (r.updatedAt > latestRatedAt) latestRatedAt = r.updatedAt;
      if (r.createdAt < firstRatedAt) firstRatedAt = r.createdAt;
    }
    if (!Number.isFinite(firstRatedAt) || firstRatedAt === Number.MAX_SAFE_INTEGER) {
      firstRatedAt = latestRatedAt;
    }

    const { averageScore, formatted } = computeExactAlbumAverage(
      sumTenths,
      ratedTracksCount
    );
    const category =
      averageScore !== null ? getRatingCategoryForScore(averageScore) : null;

    let minimumRatedTracks: number | null = null;
    let status: AlbumRankingStatus = 'pending_metadata';
    let isEligibleForRankings = false;
    let remainingToEligibility = 0;
    let completionRatio = 0;

    if (totalTracks === 1 && distinctKnownCount <= 1) {
      // Single-track releases never qualify for Album Rankings regardless of provider release type
      status = 'single_track_excluded';
      isEligibleForRankings = false;
      minimumRatedTracks = null;
      remainingToEligibility = 0;
      completionRatio = 1;
    } else if (totalTracks !== null && totalTracks >= 2) {
      // Guard against stale metadata where totalTracks < ratedTracksCount
      const effectiveTotal = Math.max(totalTracks, ratedTracksCount);
      minimumRatedTracks = computeMinimumRatedTracks(effectiveTotal);
      completionRatio = Math.min(1, ratedTracksCount / effectiveTotal);
      if (ratedTracksCount < minimumRatedTracks) {
        status = 'below_threshold';
        isEligibleForRankings = false;
        remainingToEligibility = minimumRatedTracks - ratedTracksCount;
      } else if (ratedTracksCount >= effectiveTotal) {
        status = 'completed';
        isEligibleForRankings = true;
        remainingToEligibility = 0;
      } else {
        status = 'provisional';
        isEligibleForRankings = true;
        remainingToEligibility = 0;
      }
    }

    const title = catalog?.title || sample.albumTitle || 'Album';
    const editionLabel = catalog?.editionLabel || extractEditionLabel(title);
    const artistId = catalog?.artistId || sample.artistId || '';
    const artistName = catalog?.artistName || sample.artistName || 'Artist';
    const artwork = catalog?.artwork || sample.albumArtwork || '';
    const releaseDate = catalog?.releaseDate || sample.albumReleaseDate || '';
    const spotifyAlbumId =
      catalog?.spotifyAlbumId || sample.spotifyAlbumId || null;
    const navigableAlbumId = spotifyAlbumId ? `sp-alb-${spotifyAlbumId}` : null;

    const computed: ComputedAlbumRanking = {
      canonicalAlbumKey: albumKey,
      spotifyAlbumId,
      navigableAlbumId,
      title,
      editionLabel,
      artistId,
      artistName,
      canonicalArtistKey: buildCanonicalArtistKey(artistId, artistName),
      artwork,
      releaseDate,
      releaseYear: parseReleaseYear(releaseDate),
      totalTracks:
        totalTracks !== null ? Math.max(totalTracks, ratedTracksCount) : null,
      minimumRatedTracks,
      ratedTracksCount,
      remainingToEligibility,
      completionRatio,
      sumTenths,
      averageScore,
      formattedAverage: formatted,
      category,
      status,
      isEligibleForRankings,
      latestRatedAt,
      firstRatedAt,
      ratedTrackKeys: uniqueRatings.map((r) => r.canonicalTrackKey),
      ratings: uniqueRatings.sort((a, b) => {
        if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
        if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
        return a.trackTitle.localeCompare(b.trackTitle);
      }),
    };

    allAlbums.push(computed);
    byAlbumKey[albumKey] = computed;
    if (isEligibleForRankings) {
      eligibleAlbums.push(computed);
    }
  }

  return { allAlbums, eligibleAlbums, byAlbumKey };
}

function compareStringsCi(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
}

export function filterAndSortAlbumRankings(
  albums: ComputedAlbumRanking[],
  prefs: AlbumsRankingPreferences
): ComputedAlbumRanking[] {
  const query = normalizeCompareText(prefs.searchQuery);
  const filtered = albums.filter((alb) => {
    if (!alb.isEligibleForRankings) return false;
    if (
      prefs.completionFilter === 'provisional' &&
      alb.status !== 'provisional'
    ) {
      return false;
    }
    if (
      prefs.completionFilter === 'completed' &&
      alb.status !== 'completed'
    ) {
      return false;
    }
    if (prefs.artistFilter && alb.canonicalArtistKey !== prefs.artistFilter) {
      return false;
    }
    if (query) {
      const hay = normalizeCompareText(
        `${alb.title} ${alb.artistName} ${alb.editionLabel}`
      );
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const dir = prefs.sortDirection === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (prefs.sortField) {
      case 'rating':
        cmp = ((a.averageScore ?? 0) - (b.averageScore ?? 0)) * dir;
        break;
      case 'title':
        cmp = compareStringsCi(a.title, b.title) * dir;
        break;
      case 'artist':
        cmp = compareStringsCi(a.artistName, b.artistName) * dir;
        break;
      case 'releaseDate':
        cmp =
          (parseReleaseDateTimestamp(a.releaseDate) -
            parseReleaseDateTimestamp(b.releaseDate)) *
          dir;
        break;
      case 'ratingDate':
        cmp = (a.latestRatedAt - b.latestRatedAt) * dir;
        break;
    }
    if (cmp !== 0) return cmp;
    // Deterministic tie-breakers
    const avgTie = (b.averageScore ?? 0) - (a.averageScore ?? 0);
    if (Math.abs(avgTie) > 1e-9) return avgTie;
    const titleTie = compareStringsCi(a.title, b.title);
    if (titleTie !== 0) return titleTie;
    return a.canonicalAlbumKey.localeCompare(b.canonicalAlbumKey);
  });
}

export function filterAndSortSongRankings(
  songs: TrackRatingRecord[],
  prefs: SongsRankingPreferences
): TrackRatingRecord[] {
  const query = normalizeCompareText(prefs.searchQuery);
  const filtered = songs.filter((s) => {
    if (prefs.artistFilter) {
      const key = buildCanonicalArtistKey(s.artistId, s.artistName);
      if (key !== prefs.artistFilter) return false;
    }
    if (query) {
      const hay = normalizeCompareText(
        `${s.trackTitle} ${s.artistName} ${s.albumTitle}`
      );
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const dir = prefs.sortDirection === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (prefs.sortField) {
      case 'rating':
        cmp = (a.ratingTenths - b.ratingTenths) * dir;
        break;
      case 'title':
        cmp = compareStringsCi(a.trackTitle, b.trackTitle) * dir;
        break;
      case 'artist':
        cmp = compareStringsCi(a.artistName, b.artistName) * dir;
        break;
      case 'releaseDate':
        cmp =
          (parseReleaseDateTimestamp(a.albumReleaseDate) -
            parseReleaseDateTimestamp(b.albumReleaseDate)) *
          dir;
        break;
      case 'ratingDate':
        cmp = (a.updatedAt - b.updatedAt) * dir;
        break;
    }
    if (cmp !== 0) return cmp;
    const tenthsTie = b.ratingTenths - a.ratingTenths;
    if (tenthsTie !== 0) return tenthsTie;
    const titleTie = compareStringsCi(a.trackTitle, b.trackTitle);
    if (titleTie !== 0) return titleTie;
    return a.canonicalTrackKey.localeCompare(b.canonicalTrackKey);
  });
}

export function sanitizeRankingsPreferences(
  raw: unknown
): RankingsPreferencesState {
  const defaults = createDefaultRankingsPreferences();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const validAlbumSorts = new Set<AlbumSortField>([
    'rating',
    'title',
    'artist',
    'releaseDate',
    'ratingDate',
  ]);
  const validSongSorts = new Set<SongSortField>([
    'rating',
    'title',
    'artist',
    'releaseDate',
    'ratingDate',
  ]);
  const validCompletion = new Set<AlbumCompletionFilter>([
    'all',
    'provisional',
    'completed',
  ]);

  const rawAlbums =
    obj.albums && typeof obj.albums === 'object'
      ? (obj.albums as Record<string, unknown>)
      : {};
  const rawSongs =
    obj.songs && typeof obj.songs === 'object'
      ? (obj.songs as Record<string, unknown>)
      : {};
  const rawExtended =
    obj.extended && typeof obj.extended === 'object'
      ? (obj.extended as Record<string, unknown>)
      : {};
  const rawThresholds =
    rawExtended.tierThresholds && typeof rawExtended.tierThresholds === 'object'
      ? (rawExtended.tierThresholds as Record<string, unknown>)
      : {};

  const clampThreshold = (val: unknown, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(0.5, Math.min(9.9, n)) * 10) / 10;
  };
  const sT = clampThreshold(rawThresholds.S, DEFAULT_TIER_THRESHOLDS.S);
  const aT = Math.min(sT - 0.1, clampThreshold(rawThresholds.A, DEFAULT_TIER_THRESHOLDS.A));
  const bT = Math.min(aT - 0.1, clampThreshold(rawThresholds.B, DEFAULT_TIER_THRESHOLDS.B));
  const cT = Math.min(bT - 0.1, clampThreshold(rawThresholds.C, DEFAULT_TIER_THRESHOLDS.C));

  const speedVal = rawExtended.showcaseSpeed;
  const showcaseSpeed: ShowcaseSpeed =
    speedVal === 'fast' || speedVal === 'cinematic' ? speedVal : 'normal';

  return {
    activeTab: obj.activeTab === 'songs' ? 'songs' : 'albums',
    albumsLayout: obj.albumsLayout === 'list' ? 'list' : 'grid',
    albums: {
      sortField: validAlbumSorts.has(rawAlbums.sortField as AlbumSortField)
        ? (rawAlbums.sortField as AlbumSortField)
        : defaults.albums.sortField,
      sortDirection: rawAlbums.sortDirection === 'asc' ? 'asc' : 'desc',
      artistFilter:
        typeof rawAlbums.artistFilter === 'string' &&
        rawAlbums.artistFilter.trim()
          ? rawAlbums.artistFilter.trim().slice(0, 120)
          : null,
      completionFilter: validCompletion.has(
        rawAlbums.completionFilter as AlbumCompletionFilter
      )
        ? (rawAlbums.completionFilter as AlbumCompletionFilter)
        : 'all',
      searchQuery:
        typeof rawAlbums.searchQuery === 'string'
          ? rawAlbums.searchQuery.slice(0, 120)
          : '',
    },
    songs: {
      sortField: validSongSorts.has(rawSongs.sortField as SongSortField)
        ? (rawSongs.sortField as SongSortField)
        : defaults.songs.sortField,
      sortDirection: rawSongs.sortDirection === 'asc' ? 'asc' : 'desc',
      artistFilter:
        typeof rawSongs.artistFilter === 'string' &&
        rawSongs.artistFilter.trim()
          ? rawSongs.artistFilter.trim().slice(0, 120)
          : null,
      searchQuery:
        typeof rawSongs.searchQuery === 'string'
          ? rawSongs.searchQuery.slice(0, 120)
          : '',
    },
    extended: {
      showcaseSpeed,
      showcaseSoundEnabled:
        typeof rawExtended.showcaseSoundEnabled === 'boolean'
          ? rawExtended.showcaseSoundEnabled
          : DEFAULT_RANKINGS_EXTENDED_PREFS.showcaseSoundEnabled,
      showcaseShowControls:
        typeof rawExtended.showcaseShowControls === 'boolean'
          ? rawExtended.showcaseShowControls
          : DEFAULT_RANKINGS_EXTENDED_PREFS.showcaseShowControls,
      tierListSortByRating:
        typeof rawExtended.tierListSortByRating === 'boolean'
          ? rawExtended.tierListSortByRating
          : DEFAULT_RANKINGS_EXTENDED_PREFS.tierListSortByRating,
      tierThresholds: {
        S: Math.round(sT * 10) / 10,
        A: Math.round(Math.max(0.3, aT) * 10) / 10,
        B: Math.round(Math.max(0.2, bT) * 10) / 10,
        C: Math.round(Math.max(0.1, cT) * 10) / 10,
      },
    },
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now(),
  };
}
