import {
  BarChart3,
  CheckCircle2,
  Disc3,
  Music2,
  Sparkles,
  Trophy,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, TrackRatingRecord } from '../../types/music';
import { computeRankingsStatistics } from '../../utils/rankingsExtendedLogic';
import {
  getRatingCategoryForTenths,
  RATING_CATEGORIES,
} from '../../utils/rankingsLogic';

interface RankingsStatsSectionProps {
  songRatings: TrackRatingRecord[];
  computedAlbums: {
    allAlbums: ComputedAlbumRanking[];
    eligibleAlbums: ComputedAlbumRanking[];
  };
  onInspectArtist: (artist: {
    artistId?: string;
    artistName: string;
    canonicalArtistKey?: string;
  }) => void;
}

export function RankingsStatsSection({
  songRatings,
  computedAlbums,
  onInspectArtist,
}: RankingsStatsSectionProps) {
  const { navigateTo, openShowcase, settings } = useVybe();
  const { t, language } = useTranslation();

  const [barsReady, setBarsReady] = useState(settings.reducedMotion);

  useEffect(() => {
    if (settings.reducedMotion) {
      setBarsReady(true);
      return;
    }
    const id = window.requestAnimationFrame(() => setBarsReady(true));
    return () => window.cancelAnimationFrame(id);
  }, [settings.reducedMotion]);

  const stats = useMemo(
    () => computeRankingsStatistics(songRatings, computedAlbums),
    [songRatings, computedAlbums]
  );

  const maxHistCount = useMemo(
    () => Math.max(1, ...stats.histogramBuckets.map((b) => b.count)),
    [stats.histogramBuckets]
  );

  const maxTimelineCount = useMemo(
    () => Math.max(1, ...stats.ratingsOverTime.map((m) => m.count)),
    [stats.ratingsOverTime]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg sm:text-xl font-bold text-white font-[family-name:var(--font-display)]">
          {t('rankings.statsTitle')}
        </h2>
        <p className="text-xs text-zinc-400">{t('rankings.statsSubtitle')}</p>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white/[0.035] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t('rankings.statsTotalSongs')}</span>
            <Music2 className="w-4 h-4 text-zinc-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono-tabular">
            {stats.totalRatedSongs}
          </p>
        </div>

        <div className="rounded-2xl bg-white/[0.035] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t('rankings.statsEligibleAlbums')}</span>
            <Disc3 className="w-4 h-4 text-zinc-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono-tabular">
            {stats.eligibleAlbumsCount}
          </p>
        </div>

        <div className="rounded-2xl bg-white/[0.035] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t('rankings.statsCompletedAlbums')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono-tabular">
            {stats.completedAlbumsCount}
          </p>
        </div>

        <div className="rounded-2xl bg-white/[0.035] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t('rankings.statsAvgSong')}</span>
            <BarChart3 className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono-tabular">
            {stats.formattedAverageSongScore ?? '—'}
          </p>
        </div>
      </div>

      {/* Distribution + Over Time */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Score Distribution */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('rankings.statsDistribution')}
          </h3>

          <div className="space-y-2.5">
            {stats.categoryDistribution.map((bucket) => {
              const meta = RATING_CATEGORIES[bucket.categoryId];
              return (
                <div key={bucket.categoryId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold ${meta.badgeTextClass}`}>
                      {language === 'es' ? meta.labelEs : meta.labelEn}
                    </span>
                    <span className="text-zinc-300 font-mono-tabular">
                      {bucket.count} ({bucket.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-out"
                      style={{
                        width: barsReady ? `${bucket.percentage}%` : '0%',
                        backgroundColor: meta.accentHex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Numeric Buckets */}
          <div className="pt-3 border-t border-white/10 grid grid-cols-6 gap-2 items-end h-28">
            {stats.histogramBuckets.map((hb) => {
              const pct = Math.round((hb.count / maxHistCount) * 100);
              return (
                <div
                  key={hb.label}
                  className="h-full flex flex-col items-center justify-end gap-1"
                >
                  <span className="text-[10px] font-mono-tabular text-zinc-400">
                    {hb.count}
                  </span>
                  <div className="w-full flex-1 flex items-end bg-white/[0.04] rounded-md overflow-hidden">
                    <div
                      className="w-full rounded-md bg-white/70 transition-[height] duration-700 ease-out"
                      style={{ height: barsReady ? `${pct}%` : '0%' }}
                    />
                  </div>
                  <span className="text-[10px] font-mono-tabular text-zinc-400">
                    {hb.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Ratings Over Time + Completion */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              {t('rankings.statsOverTime')}
            </h3>
            {stats.ratingsOverTime.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                {t('rankings.emptySongsBody')}
              </p>
            ) : (
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 items-end h-32 pt-2">
                {stats.ratingsOverTime.map((m) => {
                  const pct = Math.max(
                    8,
                    Math.round((m.count / maxTimelineCount) * 100)
                  );
                  return (
                    <div
                      key={m.key}
                      title={`${m.label}: ${m.count} (${m.averageScore.toFixed(2)})`}
                      className="h-full flex flex-col items-center justify-end gap-1"
                    >
                      <span className="text-[10px] font-mono-tabular text-zinc-300">
                        {m.count}
                      </span>
                      <div className="w-full flex-1 flex items-end bg-white/[0.04] rounded-md overflow-hidden">
                        <div
                          className="w-full rounded-md bg-sky-400/80 transition-[height] duration-700 ease-out"
                          style={{ height: barsReady ? `${pct}%` : '0%' }}
                        />
                      </div>
                      <span className="text-[9px] font-mono-tabular text-zinc-500 truncate max-w-full">
                        {m.key.slice(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">
                {t('rankings.statsCompletionProgress')}
              </span>
              <span className="font-bold text-white font-mono-tabular">
                {stats.overallAlbumCompletionPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-[width] duration-700 ease-out"
                style={{
                  width: barsReady
                    ? `${stats.overallAlbumCompletionPct}%`
                    : '0%',
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono-tabular">
              <span>
                {stats.completedAlbumsCount} {t('rankings.statusCompleted')}
              </span>
              <span>
                {stats.provisionalAlbumsCount} {t('rankings.statusProvisional')}
              </span>
              <span>
                {stats.pendingAlbumsCount} {t('rankings.submodePending')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Top Albums, Top Songs, Most-Rated Artists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Highest Albums */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-300" />
            <span>{t('rankings.statsTopAlbums')}</span>
          </h3>
          {stats.highestAlbums.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('rankings.emptyAlbumsTitle')}</p>
          ) : (
            <div className="space-y-2">
              {stats.highestAlbums.map((alb, idx) => (
                <div
                  key={alb.canonicalAlbumKey}
                  className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-black/25 border border-white/8"
                >
                  <button
                    type="button"
                    onClick={() =>
                      alb.navigableAlbumId
                        ? navigateTo('album', { albumId: alb.navigableAlbumId })
                        : openShowcase(alb)
                    }
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <span className="text-xs font-mono-tabular text-zinc-500 w-4">
                      {idx + 1}
                    </span>
                    <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                      {alb.artwork && (
                        <img
                          src={alb.artwork}
                          alt={alb.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {alb.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {alb.artistName}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="text-xs font-extrabold font-mono-tabular"
                      style={{ color: alb.category?.accentHex || '#fff' }}
                    >
                      {alb.formattedAverage}
                    </span>
                    <button
                      type="button"
                      onClick={() => openShowcase(alb)}
                      title={t('rankings.playAnimation')}
                      className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Highest Songs */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <Music2 className="w-4 h-4 text-sky-300" />
            <span>{t('rankings.statsTopSongs')}</span>
          </h3>
          {stats.highestSongs.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('rankings.emptySongsTitle')}</p>
          ) : (
            <div className="space-y-1.5">
              {stats.highestSongs.slice(0, 5).map((song, idx) => {
                const cat = getRatingCategoryForTenths(song.ratingTenths);
                return (
                  <div
                    key={song.canonicalTrackKey}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-black/25 border border-white/8"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-mono-tabular text-zinc-500 w-4">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {song.trackTitle}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {song.artistName}
                        </p>
                      </div>
                    </div>
                    <span
                      className="text-xs font-extrabold font-mono-tabular shrink-0"
                      style={{ color: cat.accentHex }}
                    >
                      {song.score.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Most-Rated Artists (Clickable into Artist Rankings) */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <User className="w-4 h-4 text-emerald-300" />
            <span>{t('rankings.statsMostRatedArtists')}</span>
          </h3>
          {stats.mostRatedArtists.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('rankings.emptySongsTitle')}</p>
          ) : (
            <div className="space-y-1.5">
              {stats.mostRatedArtists.slice(0, 5).map((art) => (
                <button
                  key={art.canonicalArtistKey}
                  type="button"
                  onClick={() =>
                    onInspectArtist({
                      artistId: art.artistId,
                      artistName: art.artistName,
                      canonicalArtistKey: art.canonicalArtistKey,
                    })
                  }
                  className="w-full text-left flex items-center justify-between gap-2.5 p-2 rounded-xl bg-black/25 hover:bg-white/[0.08] border border-white/8 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                      {art.artwork ? (
                        <img
                          src={art.artwork}
                          alt={art.artistName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-4 h-4 text-zinc-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {art.artistName}
                      </p>
                      <p className="text-[11px] text-zinc-400 font-mono-tabular">
                        {t('rankings.songsCountLabel', {
                          count: art.ratedSongsCount,
                        })}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold font-mono-tabular text-white shrink-0">
                    {art.formattedAverageSongScore}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
