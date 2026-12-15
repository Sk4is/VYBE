import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Disc3,
  Play,
  RotateCcw,
  Share2,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking } from '../../types/music';
import {
  computeAlbumComparison,
  easeOutQuart,
} from '../../utils/rankingsExtendedLogic';
import { getRatingColorSpec } from '../../utils/ratingColors';
import { CompactScorePill } from './RatingVisuals';

interface RankingsCompareSectionProps {
  eligibleAlbums: ComputedAlbumRanking[];
  onSelectAlbum?: (album: ComputedAlbumRanking) => void;
  onShareComparison?: (
    left: ComputedAlbumRanking,
    right: ComputedAlbumRanking
  ) => void;
}

export function RankingsCompareSection({
  eligibleAlbums,
  onSelectAlbum,
  onShareComparison,
}: RankingsCompareSectionProps) {
  const { settings } = useVybe();
  const { t } = useTranslation();

  const [leftKey, setLeftKey] = useState<string>(
    eligibleAlbums[0]?.canonicalAlbumKey ?? ''
  );
  const [rightKey, setRightKey] = useState<string>(
    eligibleAlbums[1]?.canonicalAlbumKey ??
      eligibleAlbums[0]?.canonicalAlbumKey ??
      ''
  );
  const [versusOpen, setVersusOpen] = useState(false);
  const [versusProgress, setVersusProgress] = useState(0);

  // Keep selections valid when album list updates
  useEffect(() => {
    if (eligibleAlbums.length === 0) return;
    if (!eligibleAlbums.some((a) => a.canonicalAlbumKey === leftKey)) {
      setLeftKey(eligibleAlbums[0].canonicalAlbumKey);
    }
    if (!eligibleAlbums.some((a) => a.canonicalAlbumKey === rightKey)) {
      setRightKey(
        (eligibleAlbums[1] ?? eligibleAlbums[0]).canonicalAlbumKey
      );
    }
  }, [eligibleAlbums, leftKey, rightKey]);

  const leftAlbum = useMemo(
    () =>
      eligibleAlbums.find((a) => a.canonicalAlbumKey === leftKey) ??
      eligibleAlbums[0] ??
      null,
    [eligibleAlbums, leftKey]
  );

  const rightAlbum = useMemo(
    () =>
      eligibleAlbums.find((a) => a.canonicalAlbumKey === rightKey) ??
      eligibleAlbums[1] ??
      eligibleAlbums[0] ??
      null,
    [eligibleAlbums, rightKey]
  );

  const comparison = useMemo(() => {
    if (!leftAlbum || !rightAlbum) return null;
    return computeAlbumComparison(leftAlbum, rightAlbum);
  }, [leftAlbum, rightAlbum]);

  // Animate Cinematic Versus Mode counter & entrance cleanly
  useEffect(() => {
    if (!versusOpen) return;
    if (settings.reducedMotion) {
      setVersusProgress(1);
      return;
    }
    setVersusProgress(0);
    let rafId = 0;
    const duration = 2200;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setVersusProgress(p);
      if (p < 1) rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [versusOpen, settings.reducedMotion]);

  if (eligibleAlbums.length < 2 || !comparison) {
    return (
      <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-8 text-center space-y-2">
        <p className="text-base font-semibold text-white">
          {t('rankings.compareTitle')}
        </p>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          {t('rankings.compareNeedTwo')}
        </p>
      </div>
    );
  }

  const swapAlbums = () => {
    setLeftKey(rightAlbum.canonicalAlbumKey);
    setRightKey(leftAlbum.canonicalAlbumKey);
  };

  const countFactor = easeOutQuart(Math.min(1, versusProgress / 0.78));
  const animatedLeftVal =
    versusProgress >= 0.78
      ? comparison.leftAvg.toFixed(2)
      : (comparison.leftAvg * countFactor).toFixed(2);
  const animatedRightVal =
    versusProgress >= 0.78
      ? comparison.rightAvg.toFixed(2)
      : (comparison.rightAvg * countFactor).toFixed(2);
  const versusSettled = versusProgress >= 0.85;

  const renderSidePanel = (
    alb: ComputedAlbumRanking,
    side: 'left' | 'right',
    best: typeof comparison.leftBest,
    lowest: typeof comparison.leftLowest
  ) => {
    const isWinner = comparison.winner === side;
    const statusLabel =
      alb.status === 'completed'
        ? t('rankings.statusCompleted')
        : t('rankings.statusProvisional');

    return (
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
          isWinner
            ? 'bg-white/[0.06] border-emerald-400/35'
            : 'bg-white/[0.03] border-white/10'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectAlbum?.(alb)}
              className="w-20 h-20 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0"
            >
              {alb.artwork ? (
                <img
                  src={alb.artwork}
                  alt={alb.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                  <Disc3 className="w-8 h-8" />
                </div>
              )}
            </button>
            <div className="min-w-0 space-y-1">
              <button
                type="button"
                onClick={() => onSelectAlbum?.(alb)}
                className="text-base font-bold text-white hover:underline underline-offset-2 truncate block max-w-full text-left"
              >
                {alb.title}
              </button>
              <p className="text-xs text-zinc-300 truncate">{alb.artistName}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <span>{statusLabel}</span>
                <span className="font-mono-tabular">
                  · {alb.ratedTracksCount}/{alb.totalTracks ?? alb.ratedTracksCount}
                </span>
                {alb.releaseYear && (
                  <span className="font-mono-tabular">· {alb.releaseYear}</span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1">
            <p
              className="text-3xl font-extrabold font-mono-tabular"
              style={{
                color:
                  alb.averageScore !== null
                    ? getRatingColorSpec(alb.averageScore).onDarkTextHex
                    : '#fff',
              }}
            >
              {alb.formattedAverage}
            </p>
            {isWinner && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">
                <Trophy className="w-3 h-3" />
                <span>{t('rankings.compareWinner')}</span>
              </span>
            )}
          </div>
        </div>

        {/* Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
          {best.length > 0 && (
            <div className="rounded-xl bg-black/25 p-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-emerald-300 font-semibold">
                <span>{t('rankings.compareBestTrack')}</span>
                <CompactScorePill score={best[0].score} size="xs" />
              </div>
              <p className="text-xs text-zinc-100 line-clamp-1">
                {best.map((b) => b.trackTitle).join(', ')}
              </p>
            </div>
          )}

          {lowest.length > 0 && (
            <div className="rounded-xl bg-black/25 p-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-400 font-semibold">
                <span>{t('rankings.compareLowestTrack')}</span>
                <CompactScorePill score={lowest[0].score} size="xs" />
              </div>
              <p className="text-xs text-zinc-300 line-clamp-1">
                {lowest.map((l) => l.trackTitle).join(', ')}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white font-[family-name:var(--font-display)]">
            {t('rankings.compareTitle')}
          </h2>
          <p className="text-xs text-zinc-400">{t('rankings.compareSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVersusOpen(true)}
            className="min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
          >
            <Swords className="w-3.5 h-3.5" />
            <span>{t('rankings.compareVersusMode')}</span>
          </button>

          {onShareComparison && (
            <button
              type="button"
              onClick={() => onShareComparison(leftAlbum, rightAlbum)}
              className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-semibold text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('rankings.shareBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Album Selectors Row */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-2.5">
        <select
          aria-label={t('rankings.compareSelectLeft')}
          value={leftAlbum.canonicalAlbumKey}
          onChange={(e) => setLeftKey(e.target.value)}
          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/12 text-sm text-white focus:outline-none focus:border-white/30"
        >
          {eligibleAlbums.map((alb) => (
            <option
              key={alb.canonicalAlbumKey}
              value={alb.canonicalAlbumKey}
              className="bg-zinc-950 text-white"
            >
              {alb.title} — {alb.artistName} ({alb.formattedAverage})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={swapAlbums}
          aria-label="Swap"
          className="min-w-[40px] min-h-[40px] mx-auto flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/12 text-zinc-200 transition-colors"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </button>

        <select
          aria-label={t('rankings.compareSelectRight')}
          value={rightAlbum.canonicalAlbumKey}
          onChange={(e) => setRightKey(e.target.value)}
          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/12 text-sm text-white focus:outline-none focus:border-white/30"
        >
          {eligibleAlbums.map((alb) => (
            <option
              key={alb.canonicalAlbumKey}
              value={alb.canonicalAlbumKey}
              className="bg-zinc-950 text-white"
            >
              {alb.title} — {alb.artistName} ({alb.formattedAverage})
            </option>
          ))}
        </select>
      </div>

      {/* Provisional Certainty Warning */}
      {comparison.hasProvisionalCertaintyGap && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/12 border border-amber-400/25 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
          <span>{t('rankings.compareProvisionalNotice')}</span>
        </div>
      )}

      {/* Difference Summary Strip */}
      <div className="rounded-2xl bg-black/30 border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-zinc-400">{t('rankings.compareDifference')}</span>
        {comparison.winner === 'tie' ? (
          <span className="font-bold text-white flex items-center gap-1.5">
            <Award className="w-4 h-4 text-sky-300" />
            <span>{t('rankings.compareTie')} (0.00)</span>
          </span>
        ) : (
          <span className="font-bold font-mono-tabular text-white">
            +{comparison.formattedDiff} (
            {comparison.winner === 'left' ? leftAlbum.title : rightAlbum.title})
          </span>
        )}
      </div>

      {/* Side-by-Side Detail Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {renderSidePanel(
          leftAlbum,
          'left',
          comparison.leftBest,
          comparison.leftLowest
        )}
        {renderSidePanel(
          rightAlbum,
          'right',
          comparison.rightBest,
          comparison.rightLowest
        )}
      </div>

      {/* Cinematic Versus Stage Portal */}
      {versusOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('rankings.compareVersusMode')}
            className="fixed inset-0 z-[218] bg-[#04050a]/95 backdrop-blur-2xl text-white flex flex-col justify-between p-4 sm:p-8 overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-300 flex items-center gap-2">
                <Swords className="w-4 h-4 text-amber-300" />
                <span>{t('rankings.compareVersusMode')}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setVersusOpen(false);
                    window.setTimeout(() => setVersusOpen(true), 20);
                  }}
                  className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-xs font-semibold text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('rankings.showcaseReplay')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVersusOpen(false)}
                  aria-label={t('common.close')}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="my-auto py-6 max-w-5xl w-full mx-auto grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-6 sm:gap-8">
              {/* Left Competitor */}
              <div
                className={`rounded-3xl border p-5 sm:p-6 text-center space-y-4 transition-all duration-700 ${
                  versusSettled && comparison.winner === 'left'
                    ? 'bg-emerald-500/10 border-emerald-400/45 shadow-[0_0_50px_rgba(34,197,94,0.2)] scale-[1.02]'
                    : 'bg-white/[0.04] border-white/12'
                }`}
                style={{
                  transform: settings.reducedMotion
                    ? undefined
                    : `translate3d(${(1 - Math.min(1, versusProgress * 2.2)) * -42}px, 0, 0)`,
                }}
              >
                <div className="w-36 h-36 sm:w-44 sm:h-44 mx-auto rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900">
                  {leftAlbum.artwork && (
                    <img
                      src={leftAlbum.artwork}
                      alt={leftAlbum.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-bold text-white line-clamp-2">
                    {leftAlbum.title}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-300">
                    {leftAlbum.artistName}
                  </p>
                </div>
                <p
                  className="text-5xl font-extrabold font-mono-tabular"
                  style={{ color: leftAlbum.category?.accentHex || '#fff' }}
                >
                  {animatedLeftVal}
                </p>
                <p className="text-xs text-zinc-400">
                  {leftAlbum.status === 'completed'
                    ? t('rankings.statusCompleted')
                    : t('rankings.statusProvisional')}{' '}
                  · {leftAlbum.ratedTracksCount}/
                  {leftAlbum.totalTracks ?? leftAlbum.ratedTracksCount}
                </p>
              </div>

              {/* Center VS */}
              <div className="text-center space-y-2 py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center text-sm font-black tracking-widest">
                  VS
                </div>
                {versusSettled && (
                  <div className="text-xs font-semibold text-zinc-300 font-mono-tabular">
                    {comparison.winner === 'tie'
                      ? t('rankings.compareTie')
                      : `Δ ${comparison.formattedDiff}`}
                  </div>
                )}
              </div>

              {/* Right Competitor */}
              <div
                className={`rounded-3xl border p-5 sm:p-6 text-center space-y-4 transition-all duration-700 ${
                  versusSettled && comparison.winner === 'right'
                    ? 'bg-emerald-500/10 border-emerald-400/45 shadow-[0_0_50px_rgba(34,197,94,0.2)] scale-[1.02]'
                    : 'bg-white/[0.04] border-white/12'
                }`}
                style={{
                  transform: settings.reducedMotion
                    ? undefined
                    : `translate3d(${(1 - Math.min(1, versusProgress * 2.2)) * 42}px, 0, 0)`,
                }}
              >
                <div className="w-36 h-36 sm:w-44 sm:h-44 mx-auto rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900">
                  {rightAlbum.artwork && (
                    <img
                      src={rightAlbum.artwork}
                      alt={rightAlbum.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-bold text-white line-clamp-2">
                    {rightAlbum.title}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-300">
                    {rightAlbum.artistName}
                  </p>
                </div>
                <p
                  className="text-5xl font-extrabold font-mono-tabular"
                  style={{ color: rightAlbum.category?.accentHex || '#fff' }}
                >
                  {animatedRightVal}
                </p>
                <p className="text-xs text-zinc-400">
                  {rightAlbum.status === 'completed'
                    ? t('rankings.statusCompleted')
                    : t('rankings.statusProvisional')}{' '}
                  · {rightAlbum.ratedTracksCount}/
                  {rightAlbum.totalTracks ?? rightAlbum.ratedTracksCount}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {onShareComparison && (
                <button
                  type="button"
                  onClick={() => onShareComparison(leftAlbum, rightAlbum)}
                  className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('rankings.shareBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setVersusOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white"
              >
                {t('common.close')}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
