import {
  Crown,
  Disc3,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, TrackRatingRecord } from '../../types/music';
import {
  buildTopNCountdown,
  type CountdownEntry,
  type CountdownLimit,
  type CountdownTargetType,
} from '../../utils/rankingsExtendedLogic';
import { getRatingColorSpec } from '../../utils/ratingColors';
import { CircularAlbumScore } from './RatingVisuals';

interface RankingsCountdownModalProps {
  open: boolean;
  initialTarget?: CountdownTargetType;
  initialLimit?: CountdownLimit;
  onClose: () => void;
  onShareTop?: (
    targetType: CountdownTargetType,
    limit: CountdownLimit,
    entries: CountdownEntry[]
  ) => void;
}

const SPEED_STEP_MS = {
  fast: 1300,
  normal: 2200,
  cinematic: 3200,
} as const;

export function RankingsCountdownModal({
  open,
  initialTarget = 'albums',
  initialLimit = 5,
  onClose,
  onShareTop,
}: RankingsCountdownModalProps) {
  const { computedAlbums, songRatingsList, rankingPreferences, settings } =
    useVybe();
  const { t, language } = useTranslation();

  const [targetType, setTargetType] =
    useState<CountdownTargetType>(initialTarget);
  const [limit, setLimit] = useState<CountdownLimit>(initialLimit);
  const [speed, setSpeed] = useState<'fast' | 'normal' | 'cinematic'>(
    rankingPreferences.extended.showcaseSpeed || 'normal'
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTargetType(initialTarget);
    setLimit(initialLimit);
    setActiveIndex(0);
    setPlaying(true);
  }, [open, initialTarget, initialLimit]);

  const entries = useMemo(
    () =>
      buildTopNCountdown({
        targetType,
        limit,
        eligibleAlbums: computedAlbums.eligibleAlbums,
        songRatings: songRatingsList,
        albumsPrefs: rankingPreferences.albums,
        songsPrefs: rankingPreferences.songs,
      }),
    [
      targetType,
      limit,
      computedAlbums.eligibleAlbums,
      songRatingsList,
      rankingPreferences.albums,
      rankingPreferences.songs,
    ]
  );

  // Auto-advance from #N down to #1
  useEffect(() => {
    if (!open || !playing || entries.length === 0) return;
    if (activeIndex >= entries.length - 1) {
      setPlaying(false);
      return;
    }
    const delay = settings.reducedMotion ? 900 : SPEED_STEP_MS[speed];
    const timer = window.setTimeout(() => {
      setActiveIndex((idx) => Math.min(entries.length - 1, idx + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [open, playing, activeIndex, entries.length, speed, settings.reducedMotion]);

  if (!open) return null;

  const current = entries[activeIndex] ?? null;
  const isNumberOne = current?.rank === 1;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('rankings.countdownLaunch', { n: limit })}
      className="fixed inset-0 z-[220] bg-[#04050a]/96 backdrop-blur-2xl text-white flex flex-col justify-between p-4 sm:p-8 overflow-y-auto"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-zinc-300 mr-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{t('rankings.countdownTitle')}</span>
          </span>

          <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setTargetType('albums');
                setActiveIndex(0);
                setPlaying(true);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                targetType === 'albums'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {t('rankings.countdownAlbums')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('songs');
                setActiveIndex(0);
                setPlaying(true);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                targetType === 'songs'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {t('rankings.countdownSongs')}
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1 border border-white/10">
            {([5, 10, 20] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setLimit(n);
                  setActiveIndex(0);
                  setPlaying(true);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-bold ${
                  limit === n
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Top {n}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Countdown Spotlight */}
      <div className="my-auto py-6 w-full max-w-3xl mx-auto">
        {!current ? (
          <div className="rounded-3xl bg-white/[0.04] border border-white/12 p-10 text-center space-y-2">
            <p className="text-base font-semibold text-white">
              {t('rankings.countdownNoEntries')}
            </p>
          </div>
        ) : (
          <div
            key={`${current.id}-${current.rank}`}
            className={`rounded-3xl border p-6 sm:p-10 text-center space-y-5 transition-all duration-500 ${
              isNumberOne
                ? 'bg-gradient-to-b from-amber-500/18 via-white/[0.06] to-black/50 border-amber-400/45 shadow-[0_0_80px_rgba(245,158,11,0.22)]'
                : 'bg-white/[0.04] border-white/14 shadow-2xl'
            }`}
          >
            <div className="flex items-center justify-center gap-2">
              {isNumberOne && <Crown className="w-5 h-5 text-amber-300" />}
              <span
                className={`text-sm font-black uppercase tracking-[0.24em] font-mono-tabular ${
                  isNumberOne ? 'text-amber-300' : 'text-zinc-400'
                }`}
              >
                {isNumberOne
                  ? t('rankings.countdownNumberOne')
                  : `#${current.rank}`}
              </span>
            </div>

            <div className="w-40 h-40 sm:w-52 sm:h-52 mx-auto rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900">
              {current.artwork ? (
                <img
                  src={current.artwork}
                  alt={current.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                  <Disc3 className="w-12 h-12" />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-4xl font-bold text-white font-[family-name:var(--font-display)] leading-tight">
                {current.title}
              </h2>
              <p className="text-sm sm:text-lg text-zinc-300">
                {current.artistName}
              </p>
              {current.subtitleMeta && (
                <p className="text-xs text-zinc-400 font-mono-tabular">
                  {current.subtitleMeta}
                  {current.isProvisional
                    ? ` · ${t('rankings.statusProvisional')}`
                    : ''}
                </p>
              )}
            </div>

            <div className="flex items-center justify-center gap-4 pt-1">
              <CircularAlbumScore
                score={current.scoreValue}
                formattedScore={current.scoreText}
                size="lg"
                animateOnMount
                animationDurationMs={650}
                replayKey={`${current.id}-${current.rank}`}
                reducedMotion={Boolean(settings.reducedMotion)}
              />
              {(() => {
                const spec = getRatingColorSpec(current.scoreValue);
                return (
                  <span
                    className="text-xs font-extrabold px-3 py-1 rounded-xl tracking-wide"
                    style={{
                      backgroundColor: spec.hex,
                      color: spec.solidTextHex,
                      boxShadow: spec.isPerfect
                        ? `0 0 14px ${spec.strongGlowRgba}`
                        : undefined,
                    }}
                  >
                    {language === 'es'
                      ? current.category.labelEs
                      : current.category.labelEn}
                  </span>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="max-w-2xl w-full mx-auto rounded-2xl bg-black/55 border border-white/12 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={entries.length === 0 || activeIndex === 0}
            onClick={() => {
              setPlaying(false);
              setActiveIndex((i) => Math.max(0, i - 1));
            }}
            aria-label={t('rankings.showcasePrevTrack')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] disabled:opacity-40"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() => {
              if (activeIndex >= entries.length - 1) {
                setActiveIndex(0);
                setPlaying(true);
              } else {
                setPlaying((p) => !p);
              }
            }}
            className="min-h-[38px] flex items-center gap-1.5 px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold disabled:opacity-40"
          >
            {playing ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>{t('rankings.showcasePause')}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>{t('rankings.showcasePlay')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={entries.length === 0 || activeIndex >= entries.length - 1}
            onClick={() => {
              setPlaying(false);
              setActiveIndex((i) => Math.min(entries.length - 1, i + 1));
            }}
            aria-label={t('rankings.showcaseNextTrack')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] disabled:opacity-40"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() => {
              setActiveIndex(0);
              setPlaying(true);
            }}
            aria-label={t('rankings.showcaseRestart')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] disabled:opacity-40"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1 border border-white/10">
            {(['fast', 'normal', 'cinematic'] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                  speed === sp
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {sp === 'fast'
                  ? t('rankings.showcaseSpeedFast')
                  : sp === 'cinematic'
                    ? t('rankings.showcaseSpeedCinematic')
                    : t('rankings.showcaseSpeedNormal')}
              </button>
            ))}
          </div>

          {onShareTop && entries.length > 0 && (
            <button
              type="button"
              onClick={() => onShareTop(targetType, limit, entries)}
              className="min-h-[36px] flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.2] text-xs font-semibold text-white"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('rankings.shareBtn')}</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
