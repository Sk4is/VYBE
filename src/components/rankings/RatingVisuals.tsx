import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  getRatingColorSpec,
  RATING_COLOR_STOPS,
} from '../../utils/ratingColors';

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
  className?: string;
}

const SIZE_METRICS = {
  xs: {
    box: 48,
    stroke: 3.5,
    numClass: 'text-sm font-bold',
    subClass: 'text-[8px]',
  },
  sm: {
    box: 64,
    stroke: 4.5,
    numClass: 'text-lg font-bold',
    subClass: 'text-[9px]',
  },
  md: {
    box: 92,
    stroke: 6,
    numClass: 'text-2xl font-extrabold',
    subClass: 'text-[10px]',
  },
  lg: {
    box: 120,
    stroke: 7.5,
    numClass: 'text-3xl font-extrabold',
    subClass: 'text-[11px]',
  },
  xl: {
    box: 148,
    stroke: 8.5,
    numClass: 'text-4xl font-black',
    subClass: 'text-xs',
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

  const target = score !== null && Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0;
  const currentScore = progress >= 0.999 ? target : target * progress;
  const spec = useMemo(() => getRatingColorSpec(currentScore), [currentScore]);
  const finalSpec = useMemo(() => getRatingColorSpec(target), [target]);

  const metrics = SIZE_METRICS[size];
  const center = metrics.box / 2;
  const radius = center - metrics.stroke - 2;
  const circumference = 2 * Math.PI * radius;
  const arcFill = score === null ? 0 : Math.max(0, Math.min(1, currentScore / 10));
  const dashOffset = circumference * (1 - arcFill);

  const displayText =
    score === null
      ? '—'
      : progress >= 0.999 && formattedScore
        ? formattedScore
        : currentScore.toFixed(2);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{
        width: metrics.box,
        height: metrics.box,
        filter:
          score !== null
            ? `drop-shadow(0 0 ${size === 'xl' || size === 'lg' ? 18 : 10}px ${finalSpec.glowRgba})`
            : undefined,
      }}
    >
      <svg
        width={metrics.box}
        height={metrics.box}
        viewBox={`0 0 ${metrics.box} ${metrics.box}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ring-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={spec.hex} stopOpacity="0.92" />
            <stop offset="100%" stopColor={finalSpec.hex} stopOpacity="1" />
          </linearGradient>
        </defs>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="rgba(8, 10, 18, 0.72)"
          stroke="rgba(255, 255, 255, 0.1)"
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
          className={`font-display font-mono-tabular tracking-tight text-white ${metrics.numClass}`}
          style={{
            color: score !== null ? '#FFFFFF' : '#A1A1AA',
            textShadow:
              score !== null
                ? `0 0 18px ${finalSpec.glowRgba}`
                : undefined,
          }}
        >
          {displayText}
        </span>
        {showOutOfTen && (
          <span
            className={`font-mono-tabular text-zinc-400 mt-0.5 ${metrics.subClass}`}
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
  /** Optional animated marker override (0..10) */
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
  const activeInteger =
    effectiveScore !== null && Number.isFinite(effectiveScore)
      ? Math.max(0, Math.min(10, Math.round(effectiveScore)))
      : null;
  const activeSpec =
    effectiveScore !== null ? getRatingColorSpec(effectiveScore) : null;
  const markerPct =
    effectiveScore !== null
      ? Math.max(0, Math.min(100, (effectiveScore / 10) * 100))
      : null;

  return (
    <div className={`w-full space-y-1.5 ${className}`}>
      <div className="relative">
        <div
          className={`grid grid-cols-11 gap-1 ${
            compact ? 'p-1 rounded-xl' : 'p-1.5 rounded-2xl'
          } bg-black/45 border border-white/10`}
        >
          {RATING_COLOR_STOPS.map((stop) => {
            const spec = getRatingColorSpec(stop.score);
            const isHighlighted = activeInteger === stop.score;
            return (
              <div
                key={stop.score}
                className={`relative flex items-center justify-center rounded-md font-mono-tabular font-bold transition-transform duration-200 ${
                  compact ? 'h-5 text-[10px]' : 'h-7 text-xs'
                } ${isHighlighted ? 'scale-110 z-10 ring-2 ring-white' : 'opacity-85'}`}
                style={{
                  backgroundColor: stop.hex,
                  color: spec.solidTextHex,
                  boxShadow: isHighlighted
                    ? `0 0 14px ${spec.strongGlowRgba}`
                    : undefined,
                }}
              >
                {stop.score}
              </div>
            );
          })}
        </div>

        {markerPct !== null && activeSpec && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-1.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 rounded-[2px] border border-white transition-[left] duration-150"
            style={{
              left: `calc(${4 + markerPct * 0.92}%)`,
              backgroundColor: activeSpec.hex,
              boxShadow: `0 0 10px ${activeSpec.strongGlowRgba}`,
            }}
          />
        )}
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
