import { ArrowRight, Disc3, History, Sparkles, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, TrackRatingHistoryEntry } from '../../types/music';
import { computeAlbumAverageEvolution } from '../../utils/rankingsExtendedLogic';
import { getRatingCategoryForTenths, tenthsToScore } from '../../utils/rankingsLogic';

interface RankingsHistorySectionProps {
  history: TrackRatingHistoryEntry[];
  allAlbums: ComputedAlbumRanking[];
}

export function RankingsHistorySection({
  history,
  allAlbums,
}: RankingsHistorySectionProps) {
  const { t, language } = useTranslation();
  const [actionFilter, setActionFilter] = useState<'all' | 'create' | 'update' | 'delete'>('all');
  const [selectedEvolutionAlbumKey, setSelectedEvolutionAlbumKey] = useState<string>('');

  // Find albums that genuinely have >= 2 recorded history events
  const albumsWithEvolution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of history) {
      if (!h.canonicalAlbumKey) continue;
      counts.set(h.canonicalAlbumKey, (counts.get(h.canonicalAlbumKey) ?? 0) + 1);
    }
    const result: Array<{ key: string; title: string; count: number }> = [];
    for (const [key, count] of counts.entries()) {
      if (count < 2) continue;
      const found = allAlbums.find((a) => a.canonicalAlbumKey === key);
      const fallbackTitle =
        history.find((h) => h.canonicalAlbumKey === key)?.albumTitle || key;
      result.push({
        key,
        title: found?.title || fallbackTitle,
        count,
      });
    }
    return result.sort((a, b) => b.count - a.count);
  }, [history, allAlbums]);

  const effectiveAlbumKey = useMemo(() => {
    if (
      selectedEvolutionAlbumKey &&
      albumsWithEvolution.some((a) => a.key === selectedEvolutionAlbumKey)
    ) {
      return selectedEvolutionAlbumKey;
    }
    return albumsWithEvolution[0]?.key ?? '';
  }, [selectedEvolutionAlbumKey, albumsWithEvolution]);

  const evolutionPoints = useMemo(() => {
    if (!effectiveAlbumKey) return [];
    return computeAlbumAverageEvolution(effectiveAlbumKey, history);
  }, [effectiveAlbumKey, history]);

  const filteredHistory = useMemo(() => {
    if (actionFilter === 'all') return history;
    return history.filter((h) => h.actionType === actionFilter);
  }, [history, actionFilter]);

  const formatDateTime = (ts: number) => {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleDateString();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white font-[family-name:var(--font-display)]">
            {t('rankings.historyTitle')}
          </h2>
          <p className="text-xs text-zinc-400">
            {t('rankings.historySubtitle')} · {t('rankings.historyAuthenticityNote')}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] border border-white/10 p-1">
          {(['all', 'create', 'update', 'delete'] as const).map((mode) => {
            const label =
              mode === 'all'
                ? t('rankings.filterCompletionAll').replace(' eligible', '').replace(' elegibles', '')
                : mode === 'create'
                  ? t('rankings.historyActionCreate')
                  : mode === 'update'
                    ? t('rankings.historyActionUpdate')
                    : t('rankings.historyActionDelete');
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setActionFilter(mode)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  actionFilter === mode
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-History Album Average Evolution (Only rendered if >=2 real events exist) */}
      {albumsWithEvolution.length > 0 && evolutionPoints.length >= 2 && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/12 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-300" />
              <span>{t('rankings.historyEvolutionTitle')}</span>
            </h3>
            <select
              aria-label={t('rankings.historySelectAlbum')}
              value={effectiveAlbumKey}
              onChange={(e) => setSelectedEvolutionAlbumKey(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/12 text-xs text-white focus:outline-none"
            >
              {albumsWithEvolution.map((alb) => (
                <option
                  key={alb.key}
                  value={alb.key}
                  className="bg-zinc-950 text-white"
                >
                  {alb.title} ({alb.count})
                </option>
              ))}
            </select>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 640 160"
              className="w-full min-w-[440px] h-40 overflow-visible"
              aria-label={t('rankings.historyEvolutionTitle')}
            >
              {[0, 2.5, 5, 7.5, 10].map((v) => {
                const y = 135 - (v / 10) * 115;
                return (
                  <g key={v}>
                    <line
                      x1="36"
                      y1={y}
                      x2="620"
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeDasharray="3 4"
                    />
                    <text
                      x="6"
                      y={y + 4}
                      fill="rgba(161,161,170,0.8)"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {v.toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {(() => {
                const pts = evolutionPoints.map((pt, i) => {
                  const x =
                    evolutionPoints.length === 1
                      ? 320
                      : 46 + (i / (evolutionPoints.length - 1)) * 560;
                  const y = 135 - (pt.averageScore / 10) * 115;
                  return { x, y, pt };
                });
                const d = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                  .join(' ');
                return (
                  <>
                    <path
                      d={d}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {pts.map(({ x, y, pt }, idx) => (
                      <g key={`${pt.timestamp}-${idx}`}>
                        <circle
                          cx={x}
                          cy={y}
                          r="4.5"
                          fill="#0b0d15"
                          stroke="#38bdf8"
                          strokeWidth="2.2"
                        />
                        <text
                          x={x}
                          y={Math.max(14, y - 9)}
                          textAnchor="middle"
                          fill="#e4e4e7"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {pt.formattedAverage}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      )}

      {/* Chronological History Feed */}
      {filteredHistory.length === 0 ? (
        <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-8 text-center space-y-2">
          <History className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm text-zinc-300 max-w-md mx-auto">
            {t('rankings.historyEmpty')}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredHistory.map((item) => {
            const actionLabel =
              item.actionType === 'create'
                ? t('rankings.historyActionCreate')
                : item.actionType === 'update'
                  ? t('rankings.historyActionUpdate')
                  : t('rankings.historyActionDelete');

            const newScore =
              typeof item.newTenths === 'number'
                ? tenthsToScore(item.newTenths).toFixed(1)
                : null;
            const prevScore =
              typeof item.previousTenths === 'number'
                ? tenthsToScore(item.previousTenths).toFixed(1)
                : null;
            const newCat =
              typeof item.newTenths === 'number'
                ? getRatingCategoryForTenths(item.newTenths)
                : null;

            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-white/[0.03] border border-white/8"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                    {item.albumArtwork ? (
                      <img
                        src={item.albumArtwork}
                        alt={item.albumTitle || item.trackTitle}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-500">
                        <Disc3 className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {item.trackTitle}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {item.artistName}
                      {item.albumTitle ? ` · ${item.albumTitle}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 ml-auto shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-mono-tabular">
                    {prevScore !== null && (
                      <span className="text-zinc-400">{prevScore}</span>
                    )}
                    {prevScore !== null && newScore !== null && (
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
                    )}
                    {newScore !== null ? (
                      <span
                        className={`px-2 py-0.5 rounded-lg border font-bold ${
                          newCat
                            ? `${newCat.badgeBgClass} ${newCat.badgeTextClass} ${newCat.badgeBorderClass}`
                            : 'text-white border-white/20'
                        }`}
                      >
                        {newScore}
                      </span>
                    ) : (
                      <span className="text-rose-300 font-semibold text-[11px]">
                        {actionLabel}
                      </span>
                    )}
                  </div>

                  <div className="text-right hidden sm:block">
                    <p className="text-[11px] font-medium text-zinc-300">
                      {actionLabel}
                    </p>
                    <p className="text-[10px] text-zinc-500 font-mono-tabular">
                      {formatDateTime(item.changedAt)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
