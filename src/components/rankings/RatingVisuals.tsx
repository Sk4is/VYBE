import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  getRatingColorSpec,
  RATING_COLOR_STOPS,
} from '../../utils/ratingColors';

export interface RatingScaleMarkerGeometry {
  clampedScore: number;
  activeCategory: number;
  rawFraction: number;
  inBlockFraction: number;
  gridPct: number;
  gapOffsetPx: number;
  cssLeft: string;
}

const SCALE_BLOCK_INSET = 0.06;

/**
 * Computes the continuous horizontal position along an 11-column (0..10)
 * rating grid with column gap `gapPx` inside the inner grid box.
 * Active category is strictly `Math.floor(score)` clamped to 0..10 (never rounded):
 *   7.5  -> category 7, ~50% through block 7
 *   8.0  -> category 8, inset inside left edge of block 8
 *   8.62 -> category 8, ~61% through block 8 (never touching block 9)
 *   8.99 -> category 8, inset inside right edge of block 8
 *   9.0  -> category 9, inset inside left edge of block 9
 *   10.0 -> category 10, centered in block 10
 */
export function computeRatingScaleMarkerPosition(
  rawScore: number,
  gapPx = 4
): RatingScaleMarkerGeometry {
  const clampedScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(10, rawScore))
    : 0;
  const activeCategory =
    clampedScore >= 10 ? 10 : Math.max(0, Math.floor(clampedScore));
  const rawFraction =
    activeCategory === 10
      ? 0.5
      : Math.max(0, Math.min(1, clampedScore - activeCategory));
  const inBlockFraction =
    SCALE_BLOCK_INSET + rawFraction * (1 - 2 * SCALE_BLOCK_INSET);

  const gridPct = ((activeCategory + inBlockFraction) / 11) * 100;
  const gapOffsetPx = ((activeCategory - 10 * inBlockFraction) / 11) * gapPx;
  const sign = gapOffsetPx >= 0 ? '+' : '-';
  const cssLeft = `calc(${gridPct.toFixed(4)}% ${sign} ${Math.abs(gapOffsetPx).toFixed(3)}px)`;

  return {
    clampedScore,
    activeCategory,
    rawFraction,
    inBlockFraction,
    gridPct,
    gapOffsetPx,
    cssLeft,
  };
}

interface CircularAlbumScoreProps {
  /** Exact target numeric score (0.00 - 10.00) or null */
  score: number | null;
  /** Formatted final text (e.g. "8.47"), used once settled */
  formattedScore?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Animate count-up from 0.00 -> score on mount or when replayKey changes */
  animateOnMount?: boolean;
  animationDurationMs?: number;
  replayKey?: string | number;
  reducedMotion?: boolean;
  /** Optional external override progress (0..1) when driven by timeline */
  externalProgress?: number;
  showOutOfTen?: boolean;
  /** Scale cleanly from 96px on mobile to full desktop size using a single DOM instance */
  responsiveMobileCompact?: boolean;
  className?: string;
}

const SIZE_METRICS = {
  xs: {
    box: 48,
    stroke: 3.5,
    numClass: 'text-sm font-bold',
    subClass: 'text-[8px]',
    mobileCompactBoxClass: 'w-12 h-12',
    mobileCompactNumClass: 'text-sm font-bold',
    mobileCompactSubClass: 'text-[8px]',
  },
  sm: {
    box: 64,
    stroke: 4.5,
    numClass: 'text-lg font-bold',
    subClass: 'text-[9px]',
    mobileCompactBoxClass: 'w-16 h-16',
    mobileCompactNumClass: 'text-lg font-bold',
    mobileCompactSubClass: 'text-[9px]',
  },
  md: {
    box: 92,
    stroke: 6,
    numClass: 'text-2xl font-extrabold',
    subClass: 'text-[10px]',
    mobileCompactBoxClass: 'w-[92px] h-[92px]',
    mobileCompactNumClass: 'text-2xl font-extrabold',
    mobileCompactSubClass: 'text-[10px]',
  },
  lg: {
    box: 120,
    stroke: 7.5,
    numClass: 'text-3xl font-extrabold',
    subClass: 'text-[11px]',
    mobileCompactBoxClass: 'w-[96px] h-[96px] sm:w-[120px] sm:h-[120px]',
    mobileCompactNumClass: 'text-2xl sm:text-3xl font-extrabold',
    mobileCompactSubClass: 'text-[10px] sm:text-[11px]',
  },
  xl: {
    box: 140,
    stroke: 8,
    numClass: 'text-[2.15rem] font-black',
    subClass: 'text-xs',
    mobileCompactBoxClass: 'w-[96px] h-[96px] sm:w-[140px] sm:h-[140px]',
    mobileCompactNumClass: 'text-2xl sm:text-[2.15rem] font-black',
    mobileCompactSubClass: 'text-[10px] sm:text-xs',
  },
} as const;

function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

export function CircularAlbumScore({
  score,
  formattedScore,
  size = 'lg',
  animateOnMount = false,
  animationDurationMs = 1500,
  replayKey,
  reducedMotion = false,
  externalProgress,
  showOutOfTen = true,
  responsiveMobileCompact = false,
  className = '',
}: CircularAlbumScoreProps) {
  const uid = useId();
  const [internalProgress, setInternalProgress] = useState<number>(
    animateOnMount && !reducedMotion && externalProgress === undefined ? 0 : 1
  );
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (externalProgress !== undefined) return;
    if (!animateOnMount || reducedMotion || score === null) {
      setInternalProgress(1);
      return;
    }

    setInternalProgress(0);
    let startTs: number | null = null;

    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const raw = (ts - startTs) / Math.max(250, animationDurationMs);
      const eased = easeOutQuart(raw);
      setInternalProgress(eased);
      if (raw < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        setInternalProgress(1);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    animateOnMount,
    animationDurationMs,
    replayKey,
    reducedMotion,
    score,
    externalProgress,
  ]);

  const progress =
    externalProgress !== undefined
      ? Math.max(0, Math.min(1, externalProgress))
      : internalProgress;

  const target =
    score !== null && Number.isFinite(score)
      ? Math.max(0, Math.min(10, score))
      : 0;
  const settled = progress >= 0.999;
  const currentScore = settled ? target : target * progress;
  const spec = useMemo(() => getRatingColorSpec(currentScore), [currentScore]);
  const finalSpec = useMemo(() => getRatingColorSpec(target), [target]);

  const metrics = SIZE_METRICS[size];
  const center = metrics.box / 2;
  const radius = center - metrics.stroke - 2;
  const circumference = 2 * Math.PI * radius;
  const arcFill =
    score === null ? 0 : Math.max(0, Math.min(1, currentScore / 10));
  const dashOffset = circumference * (1 - arcFill);

  const displayText =
    score === null
      ? '—'
      : settled && formattedScore
        ? formattedScore
        : currentScore.toFixed(2);

  const glowIntensity =
    size === 'xl' || size === 'lg' ? (settled ? 22 : 12) : 10;

  const useResponsiveClasses = responsiveMobileCompact && (size === 'lg' || size === 'xl');
  const numSizeClass = useResponsiveClasses
    ? metrics.mobileCompactNumClass
    : metrics.numClass;
  const subSizeClass = useResponsiveClasses
    ? metrics.mobileCompactSubClass
    : metrics.subClass;

  return (
    <div
      data-testid="circular-album-score"
      className={`relative inline-flex items-center justify-center shrink-0 select-none transition-[filter] duration-500 ${
        useResponsiveClasses ? metrics.mobileCompactBoxClass : ''
      } ${className}`}
      style={{
        ...(useResponsiveClasses ? {} : { width: metrics.box, height: metrics.box }),
        filter:
          score !== null
            ? `drop-shadow(0 0 ${glowIntensity}px ${
                settled ? spec.strongGlowRgba : spec.glowRgba
              })`
            : undefined,
      }}
    >
      <svg
        width={useResponsiveClasses ? undefined : metrics.box}
        height={useResponsiveClasses ? undefined : metrics.box}
        viewBox={`0 0 ${metrics.box} ${metrics.box}`}
        className={`${useResponsiveClasses ? 'w-full h-full ' : ''}-rotate-90`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ring-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={spec.hex} stopOpacity="0.92" />
            <stop
              offset="100%"
              stopColor={settled ? finalSpec.hex : spec.hex}
              stopOpacity="1"
            />
          </linearGradient>
        </defs>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="rgba(10, 9, 17, 0.44)"
          stroke="rgba(255, 255, 255, 0.12)"
          strokeWidth={metrics.stroke}
        />
        {score !== null && (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#ring-${uid})`}
            strokeWidth={metrics.stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-display font-mono-tabular tracking-tight text-white ${numSizeClass}`}
          style={{
            color: score !== null ? '#FFFFFF' : '#A1A1AA',
            textShadow:
              score !== null
                ? `0 0 18px ${settled ? finalSpec.strongGlowRgba : spec.glowRgba}`
                : undefined,
          }}
        >
          {displayText}
        </span>
        {showOutOfTen && (
          <span
            className={`font-mono-tabular text-white/65 mt-0.5 ${subSizeClass}`}
          >
            / 10
          </span>
        )}
      </div>
    </div>
  );
}

interface RatingScaleBarProps {
  score: number | null;
  /** Optional continuous animated marker score (0..10) */
  animatedScore?: number | null;
  compact?: boolean;
  className?: string;
}

export function RatingScaleBar({
  score,
  animatedScore,
  compact = false,
  className = '',
}: RatingScaleBarProps) {
  const effectiveScore =
    animatedScore !== undefined ? animatedScore : score;
  const hasScore = effectiveScore !== null && Number.isFinite(effectiveScore);
  const activeSpec = hasScore ? getRatingColorSpec(effectiveScore) : null;
  const markerPos = hasScore
    ? computeRatingScaleMarkerPosition(effectiveScore, 4)
    : null;
  const activeCategory = markerPos ? markerPos.activeCategory : null;

  return (
    <div
      className={`w-full ${className}`}
      data-testid="rating-scale-bar"
      data-active-category={activeCategory !== null ? String(activeCategory) : ''}
    >
      <div
        className={`${
          compact ? 'p-1 sm:p-1.5 rounded-xl sm:rounded-2xl' : 'p-1.5 sm:p-2 rounded-2xl'
        } bg-white/[0.06] backdrop-blur-md border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]`}
      >
        <div className="relative">
          <div className="grid grid-cols-11 gap-[2px] sm:gap-1">
            {RATING_COLOR_STOPS.map((stop) => {
              const spec = getRatingColorSpec(stop.score);
              const isCategoryActive = activeCategory === stop.score;
              return (
                <div
                  key={stop.score}
                  data-scale-category={stop.score}
                  data-active={isCategoryActive ? 'true' : 'false'}
                  className={`relative flex items-center justify-center rounded-[5px] sm:rounded-md font-mono-tabular font-bold transition-[transform,opacity,box-shadow] duration-200 ${
                    compact ? 'h-5 sm:h-6 text-[9px] sm:text-[10px]' : 'h-6 sm:h-7 text-[10px] sm:text-xs'
                  } ${
                    isCategoryActive
                      ? 'z-10 scale-[1.06] ring-[1.5px] sm:ring-2 ring-white/95 opacity-100'
                      : hasScore
                        ? 'opacity-75'
                        : 'opacity-95'
                  }`}
                  style={{
                    backgroundColor: stop.hex,
                    color: spec.solidTextHex,
                    boxShadow: isCategoryActive
                      ? `0 0 14px ${spec.strongGlowRgba}`
                      : undefined,
                  }}
                >
                  {stop.score}
                </div>
              );
            })}
          </div>

          {markerPos && activeSpec && (
            <div
              aria-hidden="true"
              data-testid="rating-scale-marker"
              data-marker-score={markerPos.clampedScore.toFixed(2)}
              data-marker-category={String(markerPos.activeCategory)}
              className="pointer-events-none absolute inset-y-0 -translate-x-1/2 flex flex-col items-center justify-center z-20"
              style={{ left: markerPos.cssLeft }}
            >
              <span
                className="w-2.5 h-2.5 -mt-1.5 rotate-45 rounded-[2px] border-[1.5px] border-white"
                style={{
                  backgroundColor: activeSpec.hex,
                  boxShadow: `0 0 12px ${activeSpec.strongGlowRgba}`,
                }}
              />
              <span
                className="w-[2.5px] flex-1 my-0.5 rounded-full bg-white"
                style={{
                  boxShadow: `0 0 10px ${activeSpec.strongGlowRgba}, 0 0 3px rgba(0,0,0,0.9)`,
                }}
              />
              <span
                className="w-2.5 h-2.5 -mb-1.5 rotate-45 rounded-[2px] border-[1.5px] border-white"
                style={{
                  backgroundColor: activeSpec.hex,
                  boxShadow: `0 0 12px ${activeSpec.strongGlowRgba}`,
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface CompactScorePillProps {
  score: number;
  formattedScore?: string;
  size?: 'xs' | 'sm' | 'md';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

export function CompactScorePill({
  score,
  formattedScore,
  size = 'sm',
  onClick,
  title,
  ariaLabel,
  className = '',
}: CompactScorePillProps) {
  const spec = getRatingColorSpec(score);
  const label = formattedScore ?? score.toFixed(1);
  const sizeClass =
    size === 'xs'
      ? 'min-w-[38px] px-1.5 py-0.5 text-[11px] rounded-md'
      : size === 'md'
        ? 'min-w-[52px] px-2.5 py-1 text-xs rounded-lg'
        : 'min-w-[44px] px-2 py-0.5 text-[11px] rounded-md';

  const baseStyle = {
    backgroundColor: spec.hex,
    color: spec.solidTextHex,
    boxShadow: spec.isPerfect
      ? `0 0 14px ${spec.strongGlowRgba}, inset 0 1px 0 rgba(255,255,255,0.45)`
      : spec.isElite
        ? `0 0 10px ${spec.glowRgba}`
        : undefined,
  };

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={ariaLabel || title}
        style={baseStyle}
        className={`inline-flex items-center justify-center font-mono-tabular font-extrabold tracking-tight transition-transform hover:brightness-110 active:scale-95 shrink-0 ${sizeClass} ${
          spec.isPerfect ? 'ring-1 ring-white/70' : ''
        } ${className}`}
      >
        {label}
      </button>
    );
  }

  return (
    <span
      title={title}
      style={baseStyle}
      className={`inline-flex items-center justify-center font-mono-tabular font-extrabold tracking-tight shrink-0 ${sizeClass} ${
        spec.isPerfect ? 'ring-1 ring-white/70' : ''
      } ${className}`}
    >
      {label}
    </span>
  );
}
