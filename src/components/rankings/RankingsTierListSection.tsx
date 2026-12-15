import {
  ArrowUpDown,
  Disc3,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, TierListId } from '../../types/music';
import {
  buildAlbumTierBoard,
  TIER_LIST_META,
} from '../../utils/rankingsExtendedLogic';
import { DEFAULT_TIER_THRESHOLDS } from '../../utils/rankingsLogic';
import { CompactScorePill } from './RatingVisuals';

interface RankingsTierListSectionProps {
  eligibleAlbums: ComputedAlbumRanking[];
  onSelectAlbum?: (album: ComputedAlbumRanking) => void;
  onShareTierList?: () => void;
}

export function RankingsTierListSection({
  eligibleAlbums,
  onSelectAlbum,
  onShareTierList,
}: RankingsTierListSectionProps) {
  const {
    rankingPreferences,
    updateRankingPreferences,
    openShowcase,
    settings,
  } = useVybe();
  const { t } = useTranslation();

  const [showConfig, setShowConfig] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [revealedCount, setRevealedCount] = useState<number>(Infinity);

  const { tierThresholds, tierListSortByRating } = rankingPreferences.extended;

  const board = useMemo(
    () =>
      buildAlbumTierBoard(
        eligibleAlbums,
        tierThresholds,
        tierListSortByRating
      ),
    [eligibleAlbums, tierThresholds, tierListSortByRating]
  );

  // Flattened ordered index per album for sequential Tier List reveal animation
  const orderIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    let idx = 0;
    for (const meta of TIER_LIST_META) {
      for (const alb of board[meta.id]) {
        map.set(alb.canonicalAlbumKey, idx);
        idx += 1;
      }
    }
    return { map, total: idx };
  }, [board]);

  useEffect(() => {
    if (!animating) return;
    if (settings.reducedMotion) {
      setRevealedCount(Infinity);
      setAnimating(false);
      return;
    }
    if (revealedCount >= orderIndexMap.total) {
      const doneTimer = window.setTimeout(() => {
        setAnimating(false);
        setRevealedCount(Infinity);
      }, 350);
      return () => window.clearTimeout(doneTimer);
    }
    const timer = window.setTimeout(() => {
      setRevealedCount((c) => c + 1);
    }, 145);
    return () => window.clearTimeout(timer);
  }, [animating, revealedCount, orderIndexMap.total, settings.reducedMotion]);

  const startBoardAnimation = () => {
    if (orderIndexMap.total === 0) return;
    setRevealedCount(0);
    setAnimating(true);
  };

  const handleThresholdChange = (tier: keyof typeof DEFAULT_TIER_THRESHOLDS, val: number) => {
    const clamped = Math.max(0, Math.min(10, Math.round(val * 10) / 10));
    const next = { ...tierThresholds, [tier]: clamped };
    void updateRankingPreferences({
      extended: {
        ...rankingPreferences.extended,
        tierThresholds: next,
      },
    });
  };

  const handleResetThresholds = () => {
    void updateRankingPreferences({
      extended: {
        ...rankingPreferences.extended,
        tierThresholds: { ...DEFAULT_TIER_THRESHOLDS },
      },
    });
  };

  if (eligibleAlbums.length === 0) {
    return (
      <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-8 text-center space-y-2">
        <p className="text-base font-semibold text-white">
          {t('rankings.tierTitle')}
        </p>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          {t('rankings.tierNeedAlbums')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white font-[family-name:var(--font-display)]">
            {t('rankings.tierTitle')}
          </h2>
          <p className="text-xs text-zinc-400">{t('rankings.tierSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startBoardAnimation}
            className="min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t('rankings.playAnimation')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void updateRankingPreferences({
                extended: {
                  ...rankingPreferences.extended,
                  tierListSortByRating: !tierListSortByRating,
                },
              })
            }
            aria-pressed={tierListSortByRating}
            className={`min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              tierListSortByRating
                ? 'bg-white/14 border-white/25 text-white'
                : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{t('rankings.tierSortByScore')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            aria-expanded={showConfig}
            className={`min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              showConfig
                ? 'bg-white/14 border-white/25 text-white'
                : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t('rankings.tierConfigure')}</span>
          </button>

          {onShareTierList && (
            <button
              type="button"
              onClick={onShareTierList}
              className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-semibold text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('rankings.shareBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Configurable Tier Thresholds Panel */}
      {showConfig && (
        <div className="rounded-2xl vybe-glass-subtle border border-white/15 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              {t('rankings.tierConfigure')}
            </span>
            <button
              type="button"
              onClick={handleResetThresholds}
              className="flex items-center gap-1 text-xs text-zinc-300 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('rankings.tierResetThresholds')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['S', 'A', 'B', 'C'] as const).map((tierKey) => (
              <label
                key={tierKey}
                className="flex flex-col gap-1 rounded-xl bg-black/25 border border-white/10 px-3 py-2"
              >
                <span className="text-[11px] font-semibold text-zinc-300">
                  {t('rankings.tierMinimumScore', { tier: tierKey })}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="range"
                    min={1}
                    max={9.8}
                    step={0.1}
                    value={tierThresholds[tierKey]}
                    onChange={(e) =>
                      handleThresholdChange(tierKey, Number(e.target.value))
                    }
                    className="w-full accent-white"
                  />
                  <span className="text-xs font-bold font-mono-tabular text-white w-9 text-right">
                    {tierThresholds[tierKey].toFixed(1)}
                  </span>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* S / A / B / C / D Tier Rows */}
      <div className="space-y-2.5">
        {TIER_LIST_META.map((tierMeta) => {
          const items = board[tierMeta.id as TierListId] || [];
          const minRangeLabel =
            tierMeta.id === 'S'
              ? `≥ ${tierThresholds.S.toFixed(1)}`
              : tierMeta.id === 'A'
                ? `${tierThresholds.A.toFixed(1)}–${(tierThresholds.S - 0.01).toFixed(2)}`
                : tierMeta.id === 'B'
                  ? `${tierThresholds.B.toFixed(1)}–${(tierThresholds.A - 0.01).toFixed(2)}`
                  : tierMeta.id === 'C'
                    ? `${tierThresholds.C.toFixed(1)}–${(tierThresholds.B - 0.01).toFixed(2)}`
                    : `< ${tierThresholds.C.toFixed(1)}`;

          return (
            <div
              key={tierMeta.id}
              className="rounded-2xl overflow-hidden border border-white/12 bg-white/[0.025] flex flex-col sm:flex-row items-stretch"
            >
              {/* Tier Badge Column */}
              <div
                className={`sm:w-24 shrink-0 px-4 py-3 flex sm:flex-col items-center justify-between sm:justify-center gap-1 border-b sm:border-b-0 sm:border-r border-white/12 ${tierMeta.bgClass}`}
              >
                <span
                  className={`text-2xl sm:text-3xl font-black tracking-tight font-[family-name:var(--font-display)] ${tierMeta.textClass}`}
                >
                  {tierMeta.label}
                </span>
                <span className="text-[10px] font-mono-tabular text-zinc-300/85">
                  {minRangeLabel}
                </span>
              </div>

              {/* Album Tiles */}
              <div className="flex-1 p-3 min-h-[84px] flex flex-wrap items-center gap-2.5">
                {items.length === 0 ? (
                  <span className="text-xs text-zinc-500 px-2">
                    {t('rankings.tierEmptyRow', { tier: tierMeta.label })}
                  </span>
                ) : (
                  items.map((alb) => {
                    const orderIdx =
                      orderIndexMap.map.get(alb.canonicalAlbumKey) ?? 0;
                    const visible =
                      !animating || orderIdx < revealedCount;
                    return (
                      <div
                        key={alb.canonicalAlbumKey}
                        className={`group relative w-[142px] sm:w-[152px] rounded-xl bg-black/35 border border-white/10 hover:border-white/25 p-2 flex flex-col gap-1.5 transition-all duration-300 ${
                          visible
                            ? 'opacity-100 scale-100 translate-y-0'
                            : 'opacity-0 scale-90 translate-y-2 pointer-events-none'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectAlbum) {
                              onSelectAlbum(alb);
                            } else {
                              openShowcase(alb);
                            }
                          }}
                          className="text-left flex items-center gap-2 min-w-0"
                        >
                          <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                            {alb.artwork ? (
                              <img
                                src={alb.artwork}
                                alt={alb.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-zinc-500">
                                <Disc3 className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {alb.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {alb.artistName}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center justify-between gap-1.5 pt-0.5">
                          {alb.averageScore !== null ? (
                            <CompactScorePill
                              score={alb.averageScore}
                              formattedScore={alb.formattedAverage ?? undefined}
                              size="xs"
                            />
                          ) : (
                            <span className="text-xs font-mono-tabular text-zinc-400">—</span>
                          )}
                          <div className="flex items-center gap-1">
                            {alb.status === 'provisional' && (
                              <span
                                title={t('rankings.statusProvisional')}
                                className="text-[10px] font-medium text-amber-300/90"
                              >
                                {alb.ratedTracksCount}/{alb.totalTracks ?? '?'}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openShowcase(alb)}
                              aria-label={`${t('rankings.playAnimation')} — ${alb.title}`}
                              title={t('rankings.playAnimation')}
                              className="p-1 rounded-md bg-white/[0.06] hover:bg-white/[0.18] text-zinc-300 hover:text-white transition-colors"
                            >
                              <Sparkles className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
