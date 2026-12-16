import {
  buildCanonicalArtistKey,
  computeExactAlbumAverage,
  DEFAULT_TIER_THRESHOLDS,
  filterAndSortAlbumRankings,
  filterAndSortSongRankings,
  findTrackRatingInMap,
  getRatingCategoryForScore,
  getRatingCategoryForTenths,
  normalizeCompareText,
  parseReleaseDateTimestamp,
  resolveCanonicalAlbumKey,
  resolveCanonicalTrackIdentity,
  tenthsToScore,
  type AlbumsRankingPreferences,
  type ComputedAlbumRanking,
  type RatingCategoryId,
  type RatingCategoryMeta,
  type ShowcaseSpeed,
  type SongsRankingPreferences,
  type TierListId,
  type TierListThresholds,
  type TrackRatingHistoryEntry,
  type TrackRatingRecord,
} from './rankingsLogic';

export interface ShowcaseTrackItem {
  index: number;
  canonicalTrackKey: string;
  discNumber: number;
  trackNumber: number;
  title: string;
  artistName: string;
  durationSec: number;
  rated: boolean;
  ratingTenths: number | null;
  score: number | null;
  category: RatingCategoryMeta | null;
  trackSnapshot?: Record<string, unknown> | null;
}

export interface ShowcaseAlbumInput {
  canonicalAlbumKey: string;
  spotifyAlbumId: string | null;
  navigableAlbumId: string | null;
  title: string;
  editionLabel: string;
  artistId: string;
  artistName: string;
  artwork: string;
  releaseDate: string;
  releaseYear: number | null;
  totalTracks: number | null;
  ratedTracksCount: number;
  averageScore: number | null;
  formattedAverage: string | null;
  category: RatingCategoryMeta | null;
  status: ComputedAlbumRanking['status'];
  tracks: ShowcaseTrackItem[];
}

export interface ShowcaseSpeedTiming {
  introDurationMs: number;
  trackFocusMs: number;
  trackUnratedMs: number;
  trackSettleMs: number;
  finaleTransitionMs: number;
}

export const SHOWCASE_SPEED_TIMINGS: Record<ShowcaseSpeed, ShowcaseSpeedTiming> = {
  fast: {
    introDurationMs: 2000,
    trackFocusMs: 1150,
    trackUnratedMs: 750,
    trackSettleMs: 320,
    finaleTransitionMs: 900,
  },
  normal: {
    introDurationMs: 3400,
    trackFocusMs: 2150,
    trackUnratedMs: 1350,
    trackSettleMs: 480,
    finaleTransitionMs: 1200,
  },
  cinematic: {
    introDurationMs: 4800,
    trackFocusMs: 3350,
    trackUnratedMs: 2000,
    trackSettleMs: 650,
    finaleTransitionMs: 1600,
  },
};

export interface ShowcaseTrackSegment {
  trackIndex: number;
  startMs: number;
  focusEndMs: number;
  endMs: number;
  durationMs: number;
}

export interface ShowcaseTimeline {
  speed: ShowcaseSpeed;
  introStartMs: number;
  introEndMs: number;
  tracksStartMs: number;
  tracksEndMs: number;
  finaleStartMs: number;
  totalDurationMs: number;
  segments: ShowcaseTrackSegment[];
}

export type ShowcasePhase = 'intro' | 'tracks' | 'finale';

export interface ShowcaseTimelineSnapshot {
  phase: ShowcasePhase;
  elapsedMs: number;
  progress: number;
  introProgress: number;
  introCounterValue: string;
  activeTrackIndex: number;
  activeTrackProgress: number;
  activeTrackScoreDisplay: string | null;
  activeTrackSettled: boolean;
  revealedTrackCount: number;
  finaleProgress: number;
}

export function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Builds an ordered showcase tracklist strictly in original album tracklist order.
 * Unrated tracks stay explicitly unrated (rated=false, score=null) — never 0.0.
 */
export function buildShowcaseAlbumFromSources(params: {
  computedAlbum: ComputedAlbumRanking;
  fullAlbumTracks?: Array<{
    id?: string;
    spotifyId?: string;
    isrc?: string;
    title: string;
    artistName: string;
    discNumber?: number;
    trackNumber: number;
    duration?: number;
    sha256?: string;
    localTrackId?: string;
    sourceType?: string;
  }>;
  ratingsByKey: Record<string, TrackRatingRecord>;
}): ShowcaseAlbumInput {
  const { computedAlbum, fullAlbumTracks, ratingsByKey } = params;
  const seenKeys = new Set<string>();
  const ordered: ShowcaseTrackItem[] = [];

  if (Array.isArray(fullAlbumTracks) && fullAlbumTracks.length > 0) {
    const sortedInput = [...fullAlbumTracks].sort((a, b) => {
      const da = a.discNumber || 1;
      const db = b.discNumber || 1;
      if (da !== db) return da - db;
      if ((a.trackNumber || 0) !== (b.trackNumber || 0)) {
        return (a.trackNumber || 0) - (b.trackNumber || 0);
      }
      return a.title.localeCompare(b.title);
    });

    for (const tr of sortedInput) {
      const iden = resolveCanonicalTrackIdentity({
        id: tr.id,
        sourceType: tr.sourceType,
        spotifyId: tr.spotifyId,
        isrc: tr.isrc,
        localSha256: tr.sha256,
        localTrackId: tr.localTrackId,
        title: tr.title,
        artistName: tr.artistName,
        albumId: computedAlbum.canonicalAlbumKey,
        albumTitle: computedAlbum.title,
        duration: tr.duration,
        discNumber: tr.discNumber,
        trackNumber: tr.trackNumber,
      });
      if (seenKeys.has(iden.canonicalTrackKey)) continue;
      seenKeys.add(iden.canonicalTrackKey);

      const rating = findTrackRatingInMap(ratingsByKey, {
        id: tr.id,
        spotifyId: tr.spotifyId,
        isrc: tr.isrc,
        localSha256: tr.sha256,
        localTrackId: tr.localTrackId,
        title: tr.title,
        artistName: tr.artistName,
      });

      ordered.push({
        index: ordered.length,
        canonicalTrackKey: iden.canonicalTrackKey,
        discNumber: tr.discNumber || 1,
        trackNumber: tr.trackNumber || ordered.length + 1,
        title: tr.title,
        artistName: tr.artistName || computedAlbum.artistName,
        durationSec: Math.max(0, Math.round(Number(tr.duration || 0))),
        rated: Boolean(rating),
        ratingTenths: rating ? rating.ratingTenths : null,
        score: rating ? tenthsToScore(rating.ratingTenths) : null,
        category: rating ? getRatingCategoryForTenths(rating.ratingTenths) : null,
        trackSnapshot: rating?.trackSnapshot ?? null,
      });
    }
  } else {
    const sortedRatings = [...computedAlbum.ratings].sort((a, b) => {
      if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
      if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
      return a.trackTitle.localeCompare(b.trackTitle);
    });
    for (const rec of sortedRatings) {
      if (seenKeys.has(rec.canonicalTrackKey)) continue;
      seenKeys.add(rec.canonicalTrackKey);
      ordered.push({
        index: ordered.length,
        canonicalTrackKey: rec.canonicalTrackKey,
        discNumber: rec.discNumber || 1,
        trackNumber: rec.trackNumber || ordered.length + 1,
        title: rec.trackTitle,
        artistName: rec.artistName || computedAlbum.artistName,
        durationSec: rec.durationSec || 0,
        rated: true,
        ratingTenths: rec.ratingTenths,
        score: tenthsToScore(rec.ratingTenths),
        category: getRatingCategoryForTenths(rec.ratingTenths),
        trackSnapshot: rec.trackSnapshot ?? null,
      });
    }
  }

  return {
    canonicalAlbumKey: computedAlbum.canonicalAlbumKey,
    spotifyAlbumId: computedAlbum.spotifyAlbumId,
    navigableAlbumId: computedAlbum.navigableAlbumId,
    title: computedAlbum.title,
    editionLabel: computedAlbum.editionLabel,
    artistId: computedAlbum.artistId,
    artistName: computedAlbum.artistName,
    artwork: computedAlbum.artwork,
    releaseDate: computedAlbum.releaseDate,
    releaseYear: computedAlbum.releaseYear,
    totalTracks:
      computedAlbum.totalTracks ?? (ordered.length > 0 ? ordered.length : null),
    ratedTracksCount: computedAlbum.ratedTracksCount,
    averageScore: computedAlbum.averageScore,
    formattedAverage: computedAlbum.formattedAverage,
    category: computedAlbum.category,
    status: computedAlbum.status,
    tracks: ordered,
  };
}

/**
 * Centralized deterministic timeline builder for VYBE Showcase.
 * Guarantees exact synchronization across Play, Pause, Resume, Next/Prev Track, and Speed changes.
 */
export function buildShowcaseTimeline(
  tracks: ShowcaseTrackItem[],
  speed: ShowcaseSpeed
): ShowcaseTimeline {
  const timing = SHOWCASE_SPEED_TIMINGS[speed] ?? SHOWCASE_SPEED_TIMINGS.normal;
  const introStartMs = 0;
  const introEndMs = timing.introDurationMs;
  const tracksStartMs = introEndMs;

  let cursor = tracksStartMs;
  const segments: ShowcaseTrackSegment[] = [];

  for (let i = 0; i < tracks.length; i += 1) {
    const tr = tracks[i];
    const focusMs = tr.rated ? timing.trackFocusMs : timing.trackUnratedMs;
    const durationMs = focusMs + timing.trackSettleMs;
    const startMs = cursor;
    const focusEndMs = cursor + focusMs;
    const endMs = cursor + durationMs;
    segments.push({
      trackIndex: i,
      startMs,
      focusEndMs,
      endMs,
      durationMs,
    });
    cursor = endMs;
  }

  const tracksEndMs = cursor;
  const finaleStartMs = tracksEndMs;
  const totalDurationMs = finaleStartMs + timing.finaleTransitionMs;

  return {
    speed,
    introStartMs,
    introEndMs,
    tracksStartMs,
    tracksEndMs,
    finaleStartMs,
    totalDurationMs,
    segments,
  };
}

/**
 * Remaps elapsed time proportionally when the user switches speed mid-presentation
 * so playback stays at the exact same intro progress or track reveal moment.
 */
export function remapElapsedMsForSpeedChange(
  prevTimeline: ShowcaseTimeline,
  nextTimeline: ShowcaseTimeline,
  prevElapsedMs: number
): number {
  const clamped = Math.max(0, Math.min(prevTimeline.totalDurationMs, prevElapsedMs));
  if (clamped <= prevTimeline.introEndMs) {
    const ratio =
      prevTimeline.introEndMs > 0 ? clamped / prevTimeline.introEndMs : 0;
    return ratio * nextTimeline.introEndMs;
  }
  if (clamped >= prevTimeline.finaleStartMs) {
    const prevFinDur = Math.max(
      1,
      prevTimeline.totalDurationMs - prevTimeline.finaleStartMs
    );
    const ratio = (clamped - prevTimeline.finaleStartMs) / prevFinDur;
    const nextFinDur = Math.max(
      1,
      nextTimeline.totalDurationMs - nextTimeline.finaleStartMs
    );
    return nextTimeline.finaleStartMs + ratio * nextFinDur;
  }
  for (let i = 0; i < prevTimeline.segments.length; i += 1) {
    const pSeg = prevTimeline.segments[i];
    const nSeg = nextTimeline.segments[i];
    if (!nSeg) break;
    if (clamped <= pSeg.endMs) {
      const ratio =
        pSeg.durationMs > 0 ? (clamped - pSeg.startMs) / pSeg.durationMs : 0;
      return nSeg.startMs + ratio * nSeg.durationMs;
    }
  }
  return nextTimeline.finaleStartMs;
}

export function evaluateShowcaseTimeline(
  album: ShowcaseAlbumInput,
  timeline: ShowcaseTimeline,
  rawElapsedMs: number,
  reducedMotion = false
): ShowcaseTimelineSnapshot {
  const elapsedMs = Math.max(
    0,
    Math.min(timeline.totalDurationMs, rawElapsedMs)
  );
  const targetAvg = album.averageScore ?? 0;

  if (elapsedMs < timeline.introEndMs) {
    const introProgress =
      timeline.introEndMs > 0 ? elapsedMs / timeline.introEndMs : 1;
    // Animate counter smoothly across the first 78% of intro, settling cleanly on exact value
    const counterT = reducedMotion
      ? 1
      : easeOutQuart(Math.min(1, introProgress / 0.78));
    const currentAvg =
      counterT >= 0.999 ? targetAvg : Math.max(0, targetAvg * counterT);
    const introCounterValue =
      album.averageScore !== null
        ? currentAvg.toFixed(2)
        : '—';

    return {
      phase: 'intro',
      elapsedMs,
      progress:
        timeline.totalDurationMs > 0
          ? elapsedMs / timeline.totalDurationMs
          : 0,
      introProgress,
      introCounterValue,
      activeTrackIndex: -1,
      activeTrackProgress: 0,
      activeTrackScoreDisplay: null,
      activeTrackSettled: false,
      revealedTrackCount: 0,
      finaleProgress: 0,
    };
  }

  if (
    timeline.segments.length === 0 ||
    elapsedMs >= timeline.finaleStartMs
  ) {
    const finDur = Math.max(
      1,
      timeline.totalDurationMs - timeline.finaleStartMs
    );
    const finaleProgress = reducedMotion
      ? 1
      : Math.min(1, Math.max(0, (elapsedMs - timeline.finaleStartMs) / finDur));

    return {
      phase: 'finale',
      elapsedMs,
      progress:
        timeline.totalDurationMs > 0
          ? elapsedMs / timeline.totalDurationMs
          : 1,
      introProgress: 1,
      introCounterValue: album.formattedAverage ?? '—',
      activeTrackIndex: album.tracks.length - 1,
      activeTrackProgress: 1,
      activeTrackScoreDisplay: null,
      activeTrackSettled: true,
      revealedTrackCount: album.tracks.length,
      finaleProgress,
    };
  }

  let activeIdx = 0;
  for (let i = 0; i < timeline.segments.length; i += 1) {
    if (elapsedMs <= timeline.segments[i].endMs) {
      activeIdx = i;
      break;
    }
  }
  const seg = timeline.segments[activeIdx];
  const track = album.tracks[activeIdx];
  const focusDur = Math.max(1, seg.focusEndMs - seg.startMs);
  const focusProgress = Math.min(
    1,
    Math.max(0, (elapsedMs - seg.startMs) / focusDur)
  );
  const totalSegProgress = Math.min(
    1,
    Math.max(0, (elapsedMs - seg.startMs) / Math.max(1, seg.durationMs))
  );
  const settled = elapsedMs >= seg.focusEndMs;

  let scoreDisplay: string | null = null;
  if (track?.rated && track.score !== null) {
    if (reducedMotion || settled) {
      scoreDisplay = track.score.toFixed(1);
    } else {
      // Interpolate smoothly from 0.0 to exact tenths across first 82% of focus stage
      const countFrac = easeOutCubic(Math.min(1, focusProgress / 0.82));
      const val = Math.min(track.score, track.score * countFrac);
      const roundedTenth = Math.round(val * 10) / 10;
      scoreDisplay =
        countFrac >= 0.999 ? track.score.toFixed(1) : roundedTenth.toFixed(1);
    }
  }

  return {
    phase: 'tracks',
    elapsedMs,
    progress:
      timeline.totalDurationMs > 0
        ? elapsedMs / timeline.totalDurationMs
        : 0,
    introProgress: 1,
    introCounterValue: album.formattedAverage ?? '—',
    activeTrackIndex: activeIdx,
    activeTrackProgress: totalSegProgress,
    activeTrackScoreDisplay: scoreDisplay,
    activeTrackSettled: settled,
    revealedTrackCount: settled ? activeIdx + 1 : activeIdx,
    finaleProgress: 0,
  };
}

export function getShowcaseAlbumHighlights(tracks: ShowcaseTrackItem[]): {
  bestTracks: ShowcaseTrackItem[];
  lowestTracks: ShowcaseTrackItem[];
} {
  const rated = tracks.filter(
    (t): t is ShowcaseTrackItem & { ratingTenths: number; score: number } =>
      t.rated && typeof t.ratingTenths === 'number'
  );
  if (rated.length === 0) {
    return { bestTracks: [], lowestTracks: [] };
  }
  let maxT = -1;
  let minT = 101;
  for (const r of rated) {
    if (r.ratingTenths > maxT) maxT = r.ratingTenths;
    if (r.ratingTenths < minT) minT = r.ratingTenths;
  }
  return {
    bestTracks: rated.filter((r) => r.ratingTenths === maxT),
    lowestTracks: rated.filter((r) => r.ratingTenths === minT),
  };
}

export const UNIFIED_SHOWCASE_DURATION_MS = 2100;

export interface UnifiedShowcaseSnapshot {
  elapsedMs: number;
  durationMs: number;
  progress: number;
  backdropProgress: number;
  compositionProgress: number;
  compositionBlurPx: number;
  scoreProgress: number;
  settleProgress: number;
  counterValue: string;
  animatedMarkerScore: number | null;
  trackReveals: number[];
  isSettled: boolean;
}

/**
 * Evaluates a cohesive 4-stage (~2.1s) album reveal animation independent of track count:
 *   Stage 1 (0–380ms): Ambient album-art background fades in with subtle cinematic zoom.
 *   Stage 2 (110–620ms): Header, scale, and full tracklist reveal nearly together (blur -> sharp).
 *   Stage 3 (220–1780ms): Overall rating counts 0.00 -> exact average while scale marker glides continuously.
 *   Stage 4 (1780–2100ms): Final score settles with subtle glow while all tracks remain crisp.
 */
export function evaluateUnifiedShowcaseReveal(
  album: ShowcaseAlbumInput,
  rawElapsedMs: number,
  reducedMotion = false
): UnifiedShowcaseSnapshot {
  const durationMs = UNIFIED_SHOWCASE_DURATION_MS;
  const elapsedMs = reducedMotion
    ? durationMs
    : Math.max(0, Math.min(durationMs, rawElapsedMs));
  const progress = durationMs > 0 ? elapsedMs / durationMs : 1;

  // Stage 1: Ambient entrance (0ms -> 380ms)
  const backdropProgress = reducedMotion
    ? 1
    : easeOutCubic(Math.min(1, elapsedMs / 380));

  // Stage 2: Main composition blur-to-sharp reveal (110ms -> 620ms)
  const compositionProgress = reducedMotion
    ? 1
    : easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 110) / 510)));
  // Blur clears early (~70% of Stage 2) so edges sharpen quickly while motion settles
  const compositionBlurPx = reducedMotion
    ? 0
    : Math.max(0, (1 - Math.min(1, compositionProgress * 1.45)) * 10);

  // Stage 3: Overall rating count-up & continuous marker sweep (220ms -> 1780ms)
  const scoreProgress = reducedMotion
    ? 1
    : easeOutQuart(Math.max(0, Math.min(1, (elapsedMs - 220) / 1560)));
  const targetAvg = album.averageScore ?? 0;
  const currentAvg =
    scoreProgress >= 0.999 ? targetAvg : Math.max(0, targetAvg * scoreProgress);
  const counterValue =
    album.averageScore === null
      ? '—'
      : scoreProgress >= 0.999 && album.formattedAverage
        ? album.formattedAverage
        : currentAvg.toFixed(2);

  const animatedMarkerScore =
    album.averageScore === null ? null : currentAvg;

  // Stage 4: Final glow settle (1780ms -> 2100ms)
  const settleProgress = reducedMotion
    ? 1
    : easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 1780) / 320)));

  // All tracks reveal together seamlessly across 150ms -> 780ms regardless of track count
  const totalTracks = album.tracks.length;
  const staggerWindowStart = 150;
  const staggerSpan = 420;
  const itemFadeMs = 240;
  const trackReveals = album.tracks.map((_, idx) => {
    if (reducedMotion) return 1;
    const itemOffset =
      totalTracks <= 1
        ? 0
        : (idx / Math.max(1, totalTracks - 1)) * staggerSpan;
    const itemStart = staggerWindowStart + itemOffset;
    const raw = (elapsedMs - itemStart) / itemFadeMs;
    return easeOutCubic(Math.max(0, Math.min(1, raw)));
  });

  return {
    elapsedMs,
    durationMs,
    progress,
    backdropProgress,
    compositionProgress,
    compositionBlurPx,
    scoreProgress,
    settleProgress,
    counterValue,
    animatedMarkerScore,
    trackReveals,
    isSettled: reducedMotion || progress >= 0.995,
  };
}

/* ========================================================================== */
/* TIER LIST ENGINE                                                           */
/* ========================================================================== */

export interface TierMeta {
  id: TierListId;
  label: string;
  accentHex: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export const TIER_LIST_META: TierMeta[] = [
  {
    id: 'S',
    label: 'S',
    accentHex: '#f59e0b',
    bgClass: 'bg-amber-500/18',
    borderClass: 'border-amber-400/40',
    textClass: 'text-amber-300',
  },
  {
    id: 'A',
    label: 'A',
    accentHex: '#22c55e',
    bgClass: 'bg-emerald-500/18',
    borderClass: 'border-emerald-400/40',
    textClass: 'text-emerald-300',
  },
  {
    id: 'B',
    label: 'B',
    accentHex: '#38bdf8',
    bgClass: 'bg-sky-500/18',
    borderClass: 'border-sky-400/40',
    textClass: 'text-sky-300',
  },
  {
    id: 'C',
    label: 'C',
    accentHex: '#f97316',
    bgClass: 'bg-orange-500/18',
    borderClass: 'border-orange-400/40',
    textClass: 'text-orange-300',
  },
  {
    id: 'D',
    label: 'D',
    accentHex: '#f43f5e',
    bgClass: 'bg-rose-500/18',
    borderClass: 'border-rose-400/40',
    textClass: 'text-rose-300',
  },
];

export function assignAlbumToTier(
  averageScore: number | null,
  thresholds: TierListThresholds = DEFAULT_TIER_THRESHOLDS
): TierListId {
  const score =
    typeof averageScore === 'number' && Number.isFinite(averageScore)
      ? averageScore
      : 0;
  // Compare at 1e-4 precision for exact threshold determinism
  const scaled = Math.round(score * 10000);
  if (scaled >= Math.round(thresholds.S * 10000)) return 'S';
  if (scaled >= Math.round(thresholds.A * 10000)) return 'A';
  if (scaled >= Math.round(thresholds.B * 10000)) return 'B';
  if (scaled >= Math.round(thresholds.C * 10000)) return 'C';
  return 'D';
}

export function buildAlbumTierBoard(
  eligibleAlbums: ComputedAlbumRanking[],
  thresholds: TierListThresholds = DEFAULT_TIER_THRESHOLDS,
  sortByRatingWithinTier = true
): Record<TierListId, ComputedAlbumRanking[]> {
  const board: Record<TierListId, ComputedAlbumRanking[]> = {
    S: [],
    A: [],
    B: [],
    C: [],
    D: [],
  };

  for (const alb of eligibleAlbums) {
    if (!alb.isEligibleForRankings || alb.averageScore === null) continue;
    const tier = assignAlbumToTier(alb.averageScore, thresholds);
    board[tier].push(alb);
  }

  for (const tier of ['S', 'A', 'B', 'C', 'D'] as TierListId[]) {
    board[tier].sort((a, b) => {
      if (sortByRatingWithinTier) {
        const diff = (b.averageScore ?? 0) - (a.averageScore ?? 0);
        if (Math.abs(diff) > 1e-9) return diff;
      }
      const titleCmp = a.title.localeCompare(b.title, undefined, {
        sensitivity: 'base',
      });
      if (titleCmp !== 0) return titleCmp;
      return a.canonicalAlbumKey.localeCompare(b.canonicalAlbumKey);
    });
  }

  return board;
}

/* ========================================================================== */
/* ALBUM COMPARISON                                                           */
/* ========================================================================== */

export interface AlbumComparisonResult {
  left: ComputedAlbumRanking;
  right: ComputedAlbumRanking;
  leftAvg: number;
  rightAvg: number;
  absDiff: number;
  formattedDiff: string;
  winner: 'left' | 'right' | 'tie';
  hasProvisionalCertaintyGap: boolean;
  leftBest: TrackRatingRecord[];
  leftLowest: TrackRatingRecord[];
  rightBest: TrackRatingRecord[];
  rightLowest: TrackRatingRecord[];
}

function getRatedExtremes(ratings: TrackRatingRecord[]): {
  best: TrackRatingRecord[];
  lowest: TrackRatingRecord[];
} {
  if (ratings.length === 0) return { best: [], lowest: [] };
  let maxT = -1;
  let minT = 101;
  for (const r of ratings) {
    if (r.ratingTenths > maxT) maxT = r.ratingTenths;
    if (r.ratingTenths < minT) minT = r.ratingTenths;
  }
  return {
    best: ratings.filter((r) => r.ratingTenths === maxT),
    lowest: ratings.filter((r) => r.ratingTenths === minT),
  };
}

export function computeAlbumComparison(
  left: ComputedAlbumRanking,
  right: ComputedAlbumRanking
): AlbumComparisonResult {
  const leftAvg = left.averageScore ?? 0;
  const rightAvg = right.averageScore ?? 0;
  const absDiff = Math.abs(leftAvg - rightAvg);
  const formattedDiff = absDiff.toFixed(2);
  let winner: 'left' | 'right' | 'tie' = 'tie';
  if (absDiff >= 0.005) {
    winner = leftAvg > rightAvg ? 'left' : 'right';
  }
  const hasProvisionalCertaintyGap = left.status !== right.status;
  const leftEx = getRatedExtremes(left.ratings);
  const rightEx = getRatedExtremes(right.ratings);

  return {
    left,
    right,
    leftAvg,
    rightAvg,
    absDiff,
    formattedDiff,
    winner,
    hasProvisionalCertaintyGap,
    leftBest: leftEx.best,
    leftLowest: leftEx.lowest,
    rightBest: rightEx.best,
    rightLowest: rightEx.lowest,
  };
}

/* ========================================================================== */
/* PERSONAL RATINGS DASHBOARD STATISTICS (Strictly Ratings, Never Replay)     */
/* ========================================================================== */

export interface ArtistRatingStat {
  canonicalArtistKey: string;
  artistId: string;
  artistName: string;
  ratedSongsCount: number;
  eligibleAlbumsCount: number;
  completedAlbumsCount: number;
  averageSongScore: number;
  formattedAverageSongScore: string;
  artwork: string;
}

export interface RatingsTimelineBucket {
  key: string; // YYYY-MM
  label: string;
  count: number;
  averageScore: number;
}

export interface ScoreDistributionBucket {
  categoryId: RatingCategoryId;
  count: number;
  percentage: number;
}

export interface RankingsStatisticsSummary {
  totalRatedSongs: number;
  eligibleAlbumsCount: number;
  completedAlbumsCount: number;
  provisionalAlbumsCount: number;
  pendingAlbumsCount: number;
  averageSongScore: number | null;
  formattedAverageSongScore: string | null;
  highestAlbums: ComputedAlbumRanking[];
  highestSongs: TrackRatingRecord[];
  mostRatedArtists: ArtistRatingStat[];
  categoryDistribution: ScoreDistributionBucket[];
  histogramBuckets: Array<{ label: string; min: number; max: number; count: number }>;
  ratingsOverTime: RatingsTimelineBucket[];
  overallAlbumCompletionPct: number;
}

export function computeRankingsStatistics(
  songRatings: TrackRatingRecord[],
  computedAlbums: {
    allAlbums: ComputedAlbumRanking[];
    eligibleAlbums: ComputedAlbumRanking[];
  }
): RankingsStatisticsSummary {
  const totalRatedSongs = songRatings.length;
  const eligibleAlbumsCount = computedAlbums.eligibleAlbums.length;
  const completedAlbumsCount = computedAlbums.eligibleAlbums.filter(
    (a) => a.status === 'completed'
  ).length;
  const provisionalAlbumsCount = computedAlbums.eligibleAlbums.filter(
    (a) => a.status === 'provisional'
  ).length;
  const pendingAlbumsCount = computedAlbums.allAlbums.filter(
    (a) => a.status === 'below_threshold'
  ).length;

  let sumTenths = 0;
  const categoryCounts: Record<RatingCategoryId, number> = {
    mala: 0,
    regular: 0,
    buena: 0,
    genial: 0,
    excelente: 0,
  };

  // 0-1, 2-3, 4-5, 6-7, 8-9, 10
  const histogramBuckets = [
    { label: '0–1.9', min: 0, max: 19, count: 0 },
    { label: '2–3.9', min: 20, max: 39, count: 0 },
    { label: '4–5.9', min: 40, max: 59, count: 0 },
    { label: '6–7.4', min: 60, max: 74, count: 0 },
    { label: '7.5–8.9', min: 75, max: 89, count: 0 },
    { label: '9–10', min: 90, max: 100, count: 0 },
  ];

  const artistAgg = new Map<
    string,
    {
      artistId: string;
      artistName: string;
      sumTenths: number;
      count: number;
      artwork: string;
    }
  >();

  const monthlyAgg = new Map<string, { sumTenths: number; count: number }>();

  for (const s of songRatings) {
    sumTenths += s.ratingTenths;
    const cat = getRatingCategoryForTenths(s.ratingTenths);
    categoryCounts[cat.id] += 1;

    for (const hb of histogramBuckets) {
      if (s.ratingTenths >= hb.min && s.ratingTenths <= hb.max) {
        hb.count += 1;
        break;
      }
    }

    const artKey = buildCanonicalArtistKey(s.artistId, s.artistName);
    const existingArt = artistAgg.get(artKey);
    if (existingArt) {
      existingArt.sumTenths += s.ratingTenths;
      existingArt.count += 1;
      if (!existingArt.artwork && s.albumArtwork) existingArt.artwork = s.albumArtwork;
    } else {
      artistAgg.set(artKey, {
        artistId: s.artistId,
        artistName: s.artistName,
        sumTenths: s.ratingTenths,
        count: 1,
        artwork: s.albumArtwork || '',
      });
    }

    const ts = s.createdAt > 0 ? s.createdAt : s.updatedAt;
    if (ts > 0) {
      const d = new Date(ts);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const prev = monthlyAgg.get(key);
      if (prev) {
        prev.sumTenths += s.ratingTenths;
        prev.count += 1;
      } else {
        monthlyAgg.set(key, { sumTenths: s.ratingTenths, count: 1 });
      }
    }
  }

  const avg = computeExactAlbumAverage(sumTenths, totalRatedSongs);

  const highestAlbums = [...computedAlbums.eligibleAlbums]
    .sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0))
    .slice(0, 5);

  const highestSongs = [...songRatings]
    .sort((a, b) => {
      if (b.ratingTenths !== a.ratingTenths) return b.ratingTenths - a.ratingTenths;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, 8);

  const eligibleAlbumsByArtist = new Map<
    string,
    { eligible: number; completed: number }
  >();
  for (const alb of computedAlbums.eligibleAlbums) {
    const prev = eligibleAlbumsByArtist.get(alb.canonicalArtistKey) || {
      eligible: 0,
      completed: 0,
    };
    prev.eligible += 1;
    if (alb.status === 'completed') prev.completed += 1;
    eligibleAlbumsByArtist.set(alb.canonicalArtistKey, prev);
  }

  const mostRatedArtists: ArtistRatingStat[] = Array.from(artistAgg.entries())
    .map(([canonicalArtistKey, val]) => {
      const aAvg = computeExactAlbumAverage(val.sumTenths, val.count);
      const albCounts = eligibleAlbumsByArtist.get(canonicalArtistKey) || {
        eligible: 0,
        completed: 0,
      };
      return {
        canonicalArtistKey,
        artistId: val.artistId,
        artistName: val.artistName,
        ratedSongsCount: val.count,
        eligibleAlbumsCount: albCounts.eligible,
        completedAlbumsCount: albCounts.completed,
        averageSongScore: aAvg.averageScore ?? 0,
        formattedAverageSongScore: aAvg.formatted ?? '0.00',
        artwork: val.artwork,
      };
    })
    .sort((a, b) => {
      if (b.ratedSongsCount !== a.ratedSongsCount) {
        return b.ratedSongsCount - a.ratedSongsCount;
      }
      return b.averageSongScore - a.averageSongScore;
    });

  const categoryDistribution: ScoreDistributionBucket[] = (
    ['excelente', 'genial', 'buena', 'regular', 'mala'] as RatingCategoryId[]
  ).map((categoryId) => {
    const count = categoryCounts[categoryId];
    return {
      categoryId,
      count,
      percentage:
        totalRatedSongs > 0 ? Math.round((count / totalRatedSongs) * 100) : 0,
    };
  });

  const ratingsOverTime: RatingsTimelineBucket[] = Array.from(
    monthlyAgg.entries()
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([key, val]) => {
      const avgBucket = computeExactAlbumAverage(val.sumTenths, val.count);
      return {
        key,
        label: key,
        count: val.count,
        averageScore: avgBucket.averageScore ?? 0,
      };
    });

  const allWithTotals = computedAlbums.allAlbums.filter(
    (a) =>
      a.status !== 'single_track_excluded' &&
      typeof a.totalTracks === 'number' &&
      a.totalTracks > 0
  );
  const sumRatedKnown = allWithTotals.reduce(
    (acc, a) => acc + a.ratedTracksCount,
    0
  );
  const sumTotalKnown = allWithTotals.reduce(
    (acc, a) => acc + (a.totalTracks ?? 0),
    0
  );
  const overallAlbumCompletionPct =
    sumTotalKnown > 0
      ? Math.min(100, Math.round((sumRatedKnown / sumTotalKnown) * 100))
      : 0;

  return {
    totalRatedSongs,
    eligibleAlbumsCount,
    completedAlbumsCount,
    provisionalAlbumsCount,
    pendingAlbumsCount,
    averageSongScore: avg.averageScore,
    formattedAverageSongScore: avg.formatted,
    highestAlbums,
    highestSongs,
    mostRatedArtists,
    categoryDistribution,
    histogramBuckets,
    ratingsOverTime,
    overallAlbumCompletionPct,
  };
}

/* ========================================================================== */
/* ARTIST RANKINGS (Deduplicated + Sample-Size Aware)                         */
/* ========================================================================== */

export type ArtistSubSortField = 'rating' | 'releaseDate' | 'name';

export interface ArtistRankingsSummary {
  canonicalArtistKey: string;
  artistId: string;
  artistName: string;
  artwork: string;
  ratedSongsCount: number;
  eligibleAlbumsCount: number;
  completedAlbumsCount: number;
  averageSongScore: number | null;
  formattedAverageSongScore: string | null;
  category: RatingCategoryMeta | null;
  isLowSample: boolean;
  songs: TrackRatingRecord[];
  albums: ComputedAlbumRanking[];
}

export function computeArtistRankings(params: {
  artistId?: string | null;
  artistName?: string | null;
  canonicalArtistKey?: string | null;
  songRatings: TrackRatingRecord[];
  eligibleAlbums: ComputedAlbumRanking[];
  songSort?: ArtistSubSortField;
  albumSort?: ArtistSubSortField;
}): ArtistRankingsSummary {
  const targetNameNorm = normalizeCompareText(params.artistName);
  const targetKey = params.canonicalArtistKey?.trim() || '';
  const targetId = params.artistId?.trim() || '';

  const matchesArtist = (
    itemArtistId: string,
    itemArtistName: string,
    artistsList?: Array<{ id?: string; spotifyId?: string; name: string }>
  ): boolean => {
    const itemKey = buildCanonicalArtistKey(itemArtistId, itemArtistName);
    if (targetKey && itemKey === targetKey) return true;
    if (targetId && itemArtistId && itemArtistId === targetId) return true;
    if (targetNameNorm && normalizeCompareText(itemArtistName) === targetNameNorm) {
      return true;
    }
    if (Array.isArray(artistsList)) {
      for (const a of artistsList) {
        if (targetId && a.id && a.id === targetId) return true;
        if (targetNameNorm && normalizeCompareText(a.name) === targetNameNorm) {
          return true;
        }
      }
    }
    return false;
  };

  // Strict deduplication by canonicalTrackKey
  const uniqueSongsMap = new Map<string, TrackRatingRecord>();
  for (const s of params.songRatings) {
    if (uniqueSongsMap.has(s.canonicalTrackKey)) continue;
    if (matchesArtist(s.artistId, s.artistName, s.artists)) {
      uniqueSongsMap.set(s.canonicalTrackKey, s);
    }
  }
  const songs = Array.from(uniqueSongsMap.values());

  // Strict deduplication by canonicalAlbumKey
  const uniqueAlbumsMap = new Map<string, ComputedAlbumRanking>();
  for (const alb of params.eligibleAlbums) {
    if (!alb.isEligibleForRankings) continue;
    if (uniqueAlbumsMap.has(alb.canonicalAlbumKey)) continue;
    if (matchesArtist(alb.artistId, alb.artistName)) {
      uniqueAlbumsMap.set(alb.canonicalAlbumKey, alb);
    }
  }
  const albums = Array.from(uniqueAlbumsMap.values());

  let sumTenths = 0;
  let artwork = '';
  let resolvedArtistId = targetId;
  let resolvedArtistName = params.artistName?.trim() || '';

  for (const s of songs) {
    sumTenths += s.ratingTenths;
    if (!artwork && s.albumArtwork) artwork = s.albumArtwork;
    if (!resolvedArtistId && s.artistId) resolvedArtistId = s.artistId;
    if (!resolvedArtistName && s.artistName) resolvedArtistName = s.artistName;
  }

  const avg = computeExactAlbumAverage(sumTenths, songs.length);
  const category =
    avg.averageScore !== null ? getRatingCategoryForScore(avg.averageScore) : null;

  const songSort = params.songSort || 'rating';
  const albumSort = params.albumSort || 'rating';

  const sortedSongs = [...songs].sort((a, b) => {
    if (songSort === 'name') {
      return a.trackTitle.localeCompare(b.trackTitle, undefined, {
        sensitivity: 'base',
      });
    }
    if (songSort === 'releaseDate') {
      return (
        parseReleaseDateTimestamp(b.albumReleaseDate) -
        parseReleaseDateTimestamp(a.albumReleaseDate)
      );
    }
    if (b.ratingTenths !== a.ratingTenths) return b.ratingTenths - a.ratingTenths;
    return a.trackTitle.localeCompare(b.trackTitle, undefined, {
      sensitivity: 'base',
    });
  });

  const sortedAlbums = [...albums].sort((a, b) => {
    if (albumSort === 'name') {
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }
    if (albumSort === 'releaseDate') {
      return (
        parseReleaseDateTimestamp(b.releaseDate) -
        parseReleaseDateTimestamp(a.releaseDate)
      );
    }
    return (b.averageScore ?? 0) - (a.averageScore ?? 0);
  });

  return {
    canonicalArtistKey:
      targetKey || buildCanonicalArtistKey(resolvedArtistId, resolvedArtistName),
    artistId: resolvedArtistId,
    artistName: resolvedArtistName || 'Artist',
    artwork,
    ratedSongsCount: songs.length,
    eligibleAlbumsCount: albums.length,
    completedAlbumsCount: albums.filter((a) => a.status === 'completed').length,
    averageSongScore: avg.averageScore,
    formattedAverageSongScore: avg.formatted,
    category,
    isLowSample: songs.length > 0 && songs.length < 3,
    songs: sortedSongs,
    albums: sortedAlbums,
  };
}

/* ========================================================================== */
/* PENDING / UNFINISHED ALBUMS                                                */
/* ========================================================================== */

export interface PendingAlbumItem extends ComputedAlbumRanking {
  remainingToComplete: number;
}

export function getPendingAlbums(
  allAlbums: ComputedAlbumRanking[]
): PendingAlbumItem[] {
  return allAlbums
    .filter((a) => a.status === 'below_threshold')
    .map((a) => ({
      ...a,
      remainingToComplete: Math.max(
        0,
        (a.totalTracks ?? a.ratedTracksCount) - a.ratedTracksCount
      ),
    }))
    .sort((a, b) => {
      if (a.remainingToEligibility !== b.remainingToEligibility) {
        return a.remainingToEligibility - b.remainingToEligibility;
      }
      if (b.completionRatio !== a.completionRatio) {
        return b.completionRatio - a.completionRatio;
      }
      return b.latestRatedAt - a.latestRatedAt;
    });
}

/* ========================================================================== */
/* REAL-HISTORY ALBUM AVERAGE EVOLUTION                                       */
/* ========================================================================== */

export interface AlbumEvolutionPoint {
  timestamp: number;
  ratedCount: number;
  averageScore: number;
  formattedAverage: string;
  triggerTrackTitle: string;
}

/**
 * Reconstructs album average evolution strictly from authentic audit history entries.
 * Never fabricates historical data for ratings that predate history tracking.
 */
export function computeAlbumAverageEvolution(
  canonicalAlbumKey: string,
  history: TrackRatingHistoryEntry[]
): AlbumEvolutionPoint[] {
  const albumEvents = [...history]
    .filter((h) => h.canonicalAlbumKey === canonicalAlbumKey)
    .sort((a, b) => a.changedAt - b.changedAt);

  if (albumEvents.length < 2) return [];

  const trackState = new Map<string, number>();
  const points: AlbumEvolutionPoint[] = [];

  for (const ev of albumEvents) {
    if (ev.actionType === 'delete' || ev.newTenths === null) {
      trackState.delete(ev.canonicalTrackKey);
    } else {
      trackState.set(ev.canonicalTrackKey, ev.newTenths);
    }
    if (trackState.size === 0) continue;
    let sum = 0;
    for (const v of trackState.values()) sum += v;
    const avg = computeExactAlbumAverage(sum, trackState.size);
    if (avg.averageScore !== null && avg.formatted !== null) {
      points.push({
        timestamp: ev.changedAt,
        ratedCount: trackState.size,
        averageScore: avg.averageScore,
        formattedAverage: avg.formatted,
        triggerTrackTitle: ev.trackTitle,
      });
    }
  }

  return points;
}

/* ========================================================================== */
/* TOP N COUNTDOWN BUILDER                                                    */
/* ========================================================================== */

export type CountdownTargetType = 'albums' | 'songs';
export type CountdownLimit = 5 | 10 | 20;

export interface CountdownEntry {
  rank: number;
  id: string;
  title: string;
  artistName: string;
  artwork: string;
  scoreText: string;
  scoreValue: number;
  category: RatingCategoryMeta;
  subtitleMeta: string;
  isProvisional?: boolean;
  albumRef?: ComputedAlbumRanking;
  songRef?: TrackRatingRecord;
}

export function buildTopNCountdown(params: {
  targetType: CountdownTargetType;
  limit: CountdownLimit;
  eligibleAlbums: ComputedAlbumRanking[];
  songRatings: TrackRatingRecord[];
  albumsPrefs: AlbumsRankingPreferences;
  songsPrefs: SongsRankingPreferences;
}): CountdownEntry[] {
  if (params.targetType === 'albums') {
    const ordered = filterAndSortAlbumRankings(
      params.eligibleAlbums,
      params.albumsPrefs
    ).slice(0, params.limit);

    const ranked = ordered.map((alb, idx) => ({
      rank: idx + 1,
      id: alb.canonicalAlbumKey,
      title: alb.title,
      artistName: alb.artistName,
      artwork: alb.artwork,
      scoreText: alb.formattedAverage ?? '0.00',
      scoreValue: alb.averageScore ?? 0,
      category: alb.category ?? getRatingCategoryForScore(0),
      subtitleMeta: `${alb.ratedTracksCount}/${alb.totalTracks ?? alb.ratedTracksCount}`,
      isProvisional: alb.status === 'provisional',
      albumRef: alb,
    }));

    // Countdown reveals from lowest rank (#N) up to #1
    return [...ranked].reverse();
  }

  const orderedSongs = filterAndSortSongRankings(
    params.songRatings,
    params.songsPrefs
  ).slice(0, params.limit);

  const rankedSongs = orderedSongs.map((s, idx) => ({
    rank: idx + 1,
    id: s.canonicalTrackKey,
    title: s.trackTitle,
    artistName: s.artistName,
    artwork: s.albumArtwork,
    scoreText: tenthsToScore(s.ratingTenths).toFixed(1),
    scoreValue: tenthsToScore(s.ratingTenths),
    category: getRatingCategoryForTenths(s.ratingTenths),
    subtitleMeta: s.albumTitle || '',
    songRef: s,
  }));

  return [...rankedSongs].reverse();
}

export function resolveAlbumKeyForTarget(albumIdOrKey: string): string | null {
  if (albumIdOrKey.startsWith('sp-alb-') || albumIdOrKey.startsWith('local-alb-')) {
    return albumIdOrKey;
  }
  return resolveCanonicalAlbumKey({ albumId: albumIdOrKey }).canonicalAlbumKey;
}
