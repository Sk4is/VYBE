import { ArrowRight, CheckCircle2, Disc3 } from 'lucide-react';
import { useMemo } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking } from '../../types/music';
import { getPendingAlbums } from '../../utils/rankingsExtendedLogic';

interface RankingsPendingAlbumsSectionProps {
  allAlbums: ComputedAlbumRanking[];
  onSelectAlbum?: (album: ComputedAlbumRanking) => void;
}

export function RankingsPendingAlbumsSection({
  allAlbums,
  onSelectAlbum,
}: RankingsPendingAlbumsSectionProps) {
  const { navigateTo } = useVybe();
  const { t } = useTranslation();

  const pendingAlbums = useMemo(() => getPendingAlbums(allAlbums), [allAlbums]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg sm:text-xl font-bold text-white font-[family-name:var(--font-display)]">
          {t('rankings.pendingTitle')}
        </h2>
        <p className="text-xs text-zinc-400">{t('rankings.pendingSubtitle')}</p>
      </div>

      {pendingAlbums.length === 0 ? (
        <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-8 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-sm text-zinc-300 max-w-md mx-auto">
            {t('rankings.pendingEmpty')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {pendingAlbums.map((alb) => {
            const total = alb.totalTracks ?? alb.ratedTracksCount;
            const pct = Math.min(
              100,
              Math.round((alb.ratedTracksCount / Math.max(1, total)) * 100)
            );
            return (
              <div
                key={alb.canonicalAlbumKey}
                className="rounded-2xl bg-white/[0.035] border border-white/10 p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 border border-white/12 shrink-0">
                    {alb.artwork ? (
                      <img
                        src={alb.artwork}
                        alt={alb.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-500">
                        <Disc3 className="w-7 h-7" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold text-white truncate">
                      {alb.title}
                    </p>
                    <p className="text-xs text-zinc-300 truncate">
                      {alb.artistName}
                    </p>
                    <p className="text-xs font-mono-tabular text-zinc-400">
                      {t('rankings.tracksRatedProgress', {
                        rated: alb.ratedTracksCount,
                        total,
                      })}{' '}
                      ({pct}%)
                    </p>
                  </div>
                </div>

                {/* Progress toward 50% threshold & 100% */}
                <div className="space-y-1.5">
                  <div className="relative h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    {/* 50% Eligibility Marker */}
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-1/2 w-[1.5px] bg-white/40 z-10"
                    />
                    <div
                      className="h-full rounded-full bg-amber-400 transition-[width] duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 font-mono-tabular">
                    <span className="text-amber-300 font-medium">
                      {t('rankings.pendingToFifty', {
                        count: alb.remainingToEligibility,
                      })}
                    </span>
                    <span>
                      {t('rankings.pendingToComplete', {
                        count: alb.remainingToComplete,
                      })}
                    </span>
                  </div>
                </div>

                {(onSelectAlbum || alb.navigableAlbumId) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectAlbum) {
                        onSelectAlbum(alb);
                      } else if (alb.navigableAlbumId) {
                        navigateTo('album', { albumId: alb.navigableAlbumId });
                      }
                    }}
                    className="min-h-[38px] w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
                  >
                    <span>{t('rankings.continueRating')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
