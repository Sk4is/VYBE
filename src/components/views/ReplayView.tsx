import {
  BarChart3,
  Clock,
  Compass,
  Disc3,
  Flame,
  History,
  Play,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { ReplayRange, ReplaySummaryResponse, Track } from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';
import { ReplayShareModal } from '../ReplayShareModal';
import { ReplayStoriesModal } from '../ReplayStoriesModal';

function formatReplayDuration(
  ms: number,
  t: ReturnType<typeof useTranslation>['t']
): string {
  if (ms <= 0) return '0m';
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0
    ? t('replay.hoursMinutes', { h, m })
    : t('replay.minutesShort', { m: totalMin });
}

function getLocalTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ReplayView() {
  const {
    user,
    spotifyStatus,
    recentlyPlayedHistory,
    refreshRecentlyPlayed,
    playTrack,
    playTrackList,
    registerTracks,
    getTrackById,
    navigateTo,
    currentTrack,
    isPlaying,
  } = useVybe();
  const { t, language } = useTranslation();

  const [range, setRange] = useState<ReplayRange>('30d');
  const [scope, setScope] = useState<string>('all');
  const [summary, setSummary] = useState<ReplaySummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        range,
        scope,
        todayKey: getLocalTodayKey(),
      });
      const res = await fetch(`/api/replay/summary?${params.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as ReplaySummaryResponse;
        setSummary(data);
      }
    } catch {
      // Non-fatal fetch failure
    } finally {
      setLoading(false);
    }
  }, [user, range, scope]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (spotifyStatus?.authenticated && recentlyPlayedHistory.length === 0) {
      void refreshRecentlyPlayed();
    }
  }, [spotifyStatus?.authenticated, recentlyPlayedHistory.length, refreshRecentlyPlayed]);

  const toPlayableTrack = useCallback(
    (item: ReplaySummaryResponse['topTracks'][number]): Track => {
      const existing = getTrackById(item.trackId);
      if (existing) return existing;
      return {
        id: item.trackId,
        spotifyId: item.trackId.startsWith('sp-trk-')
          ? item.trackId.slice(7)
          : undefined,
        spotifyUri: item.trackId.startsWith('sp-trk-')
          ? `spotify:track:${item.trackId.slice(7)}`
          : undefined,
        sourceType: item.sourceType === 'local' ? 'local' : 'spotify',
        title: item.title,
        artistId: item.artistId || '',
        artistName: item.artistName,
        albumId: item.albumId || '',
        albumTitle: item.albumTitle || '',
        trackNumber: 1,
        duration: 180,
        artwork: item.artwork,
        genre: '',
        sourceLabel: item.sourceType === 'local' ? 'Local' : 'Spotify',
        lyrics: null,
        isPlayable: true,
      };
    },
    [getTrackById]
  );

  const hasActivity = Boolean(
    summary && (summary.totals.listenedMs > 0 || summary.totals.plays > 0)
  );

  const maxHourlyMs = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.patterns.hourlyMs);
  }, [summary]);

  const peakWindowLabel = useMemo(() => {
    const p = summary?.patterns.peakPeriod;
    if (!p) return '—';
    if (p === 'morning') return t('replay.periodMorning');
    if (p === 'afternoon') return t('replay.periodAfternoon');
    if (p === 'evening') return t('replay.periodEvening');
    return t('replay.periodNight');
  }, [summary?.patterns.peakPeriod, t]);

  const sinceDateLabel = useMemo(() => {
    if (!summary?.trackingStartedAt) return null;
    const locale = language === 'es' ? 'es-ES' : 'en-US';
    return new Date(summary.trackingStartedAt).toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [summary?.trackingStartedAt, language]);

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B9AEFF]">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{t('replay.badge')}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F7FF]">
              {t('replay.title')}
            </h1>
            <p className="text-xs sm:text-sm text-[#B9AEFF]/75 max-w-2xl">
              {t('replay.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActivity && (
              <>
                <button
                  type="button"
                  onClick={() => setStoriesOpen(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center gap-2 transition-colors shadow-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('replay.storiesCta')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-2 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('replay.shareCardCta')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loading}
              aria-label={t('common.refresh')}
              className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl vybe-glass-subtle border border-white/12 hover:bg-white/15 text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Time Range & Scope Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-2xl vybe-glass-subtle border border-white/10 gap-1">
            {(
              [
                { id: 'today', label: t('replay.rangeToday') },
                { id: '7d', label: t('replay.range7d') },
                { id: '30d', label: t('replay.range30d') },
                { id: 'year', label: t('replay.rangeYear') },
                { id: 'all', label: t('replay.rangeAll') },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  range === r.id
                    ? 'bg-[#4A3BD1] text-white shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {summary && summary.availableScopes.length > 0 && (
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label={t('replay.scopeAll')}
              className="min-h-[40px] px-3 py-1.5 rounded-xl vybe-glass-subtle border border-white/12 text-xs font-medium text-zinc-100 bg-[#12101c] focus:outline-none focus:border-[#7969F5]"
            >
              <option value="all">{t('replay.scopeAll')}</option>
              {summary.availableScopes.map((sc) => (
                <option key={sc.scopeId} value={sc.scopeId}>
                  {sc.scopeId === 'local'
                    ? t('replay.scopeLocal')
                    : sc.isCurrentSpotify
                      ? `${t('replay.scopeCurrentSpotify')} (${sc.scopeId})`
                      : sc.scopeId}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Truthful Tracking Attribution Notice */}
        <div className="rounded-2xl vybe-glass-subtle border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#B9AEFF] shrink-0" />
            <span>{t('replay.trackingHonestyNote')}</span>
          </span>
          {sinceDateLabel && (
            <span className="text-[11px] font-medium text-[#B9AEFF]">
              {t('replay.trackingSince', { date: sinceDateLabel })}
            </span>
          )}
        </div>

        {/* Empty State */}
        {!loading && !hasActivity && (
          <div className="rounded-3xl vybe-glass-floating border border-white/12 p-8 sm:p-10 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#4A3BD1]/25 border border-[#7969F5]/40 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-[#B9AEFF]" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-xl font-bold text-white">
                {t('replay.emptyTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300/80 leading-relaxed">
                {t('replay.emptyBody')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('discover')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>{t('nav.forYou')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="min-h-[42px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-zinc-100 text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Search className="w-4 h-4" />
                <span>{t('nav.search')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Statistics Dashboard */}
        {summary && hasActivity && (
          <>
            {/* Key Metric Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {
                  label: t('replay.statListeningTime'),
                  value: formatReplayDuration(summary.totals.listenedMs, t),
                  sub: `${summary.totals.plays} ${t('replay.statPlays').toLowerCase()}`,
                },
                {
                  label: t('replay.statTracks'),
                  value: String(summary.totals.uniqueTracks),
                  sub: `${summary.totals.uniqueAlbums} ${t('replay.statAlbums').toLowerCase()}`,
                },
                {
                  label: t('replay.statArtists'),
                  value: String(summary.totals.uniqueArtists),
                  sub: `${summary.totals.discoveredArtists} ${t('replay.statDiscovered').toLowerCase()}`,
                },
                {
                  label: t('replay.statStreak'),
                  value: t('replay.daysUnit', { count: summary.totals.streakDays }),
                  sub: `${t('replay.peakWindow')}: ${peakWindowLabel}`,
                  accent: true,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 space-y-1.5"
                >
                  <p className="text-[11px] font-medium text-zinc-400 truncate">
                    {stat.label}
                  </p>
                  <p
                    className={`font-display text-2xl sm:text-3xl font-bold font-mono-tabular ${
                      stat.accent ? 'text-[#B9AEFF]' : 'text-white'
                    }`}
                  >
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">{stat.sub}</p>
                </div>
              ))}
            </div>

            {/* Hourly Pattern Chart + Top Genres */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {t('replay.hourlyChartTitle')}
                  </h2>
                  <span className="text-[11px] text-[#B9AEFF] font-medium flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    {peakWindowLabel}
                    {summary.patterns.peakHour !== null
                      ? ` · ${String(summary.patterns.peakHour).padStart(2, '0')}:00`
                      : ''}
                  </span>
                </div>

                <div
                  className="h-32 flex items-end gap-1 pt-2"
                  aria-label={t('replay.hourlyChartTitle')}
                >
                  {summary.patterns.hourlyMs.map((ms, hr) => {
                    const pct = ms > 0 ? Math.max(8, Math.round((ms / maxHourlyMs) * 100)) : 4;
                    const isPeak = summary.patterns.peakHour === hr;
                    return (
                      <div
                        key={hr}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                        title={`${String(hr).padStart(2, '0')}:00 · ${formatReplayDuration(ms, t)}`}
                      >
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isPeak
                              ? 'bg-[#7969F5]'
                              : ms > 0
                                ? 'bg-[#4A3BD1]/75 group-hover:bg-[#7969F5]'
                                : 'bg-white/[0.06]'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                        {hr % 4 === 0 && (
                          <span className="text-[9px] font-mono-tabular text-zinc-500">
                            {String(hr).padStart(2, '0')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  {t('replay.topGenresTitle')}
                </h2>
                {summary.topGenres.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {t('replay.peakWindow')}: {peakWindowLabel}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {summary.topGenres.slice(0, 5).map((g) => {
                      const pct = Math.max(
                        12,
                        Math.round(
                          (g.listenedMs / Math.max(1, summary.topGenres[0].listenedMs)) *
                            100
                        )
                      );
                      return (
                        <div key={g.genre} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-zinc-200 capitalize truncate">
                              {g.genre}
                            </span>
                            <span className="text-zinc-400 font-mono-tabular">
                              {formatReplayDuration(g.listenedMs, t)}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#4A3BD1] to-[#7969F5]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Top Tracks & Top Artists */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Top Tracks */}
              <div className="lg:col-span-7 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-white">
                    {t('replay.topTracksTitle')}
                  </h2>
                  {summary.topTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const playable = summary.topTracks.map(toPlayableTrack);
                        registerTracks(playable, false);
                        playTrackList(playable, 0, false, 'VYBE Replay');
                      }}
                      className="text-xs font-semibold text-[#B9AEFF] hover:text-white flex items-center gap-1 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t('common.playAll')}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {summary.topTracks.slice(0, 10).map((item, idx) => {
                    const trackObj = toPlayableTrack(item);
                    const active = currentTrack?.id === trackObj.id;
                    return (
                      <button
                        key={item.trackId}
                        type="button"
                        onClick={() => {
                          registerTracks([trackObj], false);
                          playTrack(trackObj.id, [trackObj.id], trackObj, 0, 'VYBE Replay');
                        }}
                        className={`w-full min-h-[54px] px-2.5 py-1.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                          active
                            ? 'bg-[#4A3BD1]/30 border border-[#7969F5]/40'
                            : 'hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0">
                          {item.artwork ? (
                            <ArtworkImage
                              src={item.artwork}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-5 h-5 m-2.5 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-medium text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {item.artistName}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono-tabular text-zinc-200">
                            {formatReplayDuration(item.listenedMs, t)}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono-tabular">
                            {t('replay.playsCount', { count: item.plays })}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Top Artists + Albums */}
              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    {t('replay.topArtistsTitle')}
                  </h2>
                  <div className="space-y-1.5">
                    {summary.topArtists.slice(0, 6).map((art, idx) => (
                      <button
                        key={`${art.artistId}-${art.artistName}`}
                        type="button"
                        onClick={() =>
                          navigateTo('artist', {
                            artistId: art.artistId || undefined,
                            artistName: art.artistName,
                          })
                        }
                        className="w-full min-h-[50px] px-2.5 py-1.5 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors"
                      >
                        <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-white/[0.06] shrink-0">
                          {art.artwork ? (
                            <ArtworkImage
                              src={art.artwork}
                              alt={art.artistName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Users className="w-4 h-4 m-3 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-medium text-white truncate">
                            {art.artistName}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {art.uniqueTracks} {t('replay.statTracks').toLowerCase()}
                          </p>
                        </div>
                        <span className="text-xs font-mono-tabular text-zinc-300 shrink-0">
                          {formatReplayDuration(art.listenedMs, t)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {summary.topAlbums.length > 0 && (
                  <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                    <h2 className="font-display text-base font-semibold text-white">
                      {t('replay.topAlbumsTitle')}
                    </h2>
                    <div className="grid grid-cols-2 gap-2.5">
                      {summary.topAlbums.slice(0, 4).map((alb) => (
                        <button
                          key={`${alb.albumId}-${alb.albumTitle}`}
                          type="button"
                          onClick={() => {
                            if (alb.albumId.startsWith('sp-alb-')) {
                              navigateTo('album', { albumId: alb.albumId });
                            }
                          }}
                          className="rounded-xl bg-white/[0.04] hover:bg-white/[0.09] p-2.5 text-left transition-colors space-y-2"
                        >
                          <div className="aspect-square rounded-lg overflow-hidden bg-white/[0.06]">
                            {alb.artwork ? (
                              <ArtworkImage
                                src={alb.artwork}
                                alt={alb.albumTitle}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-8 h-8 m-auto text-zinc-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {alb.albumTitle}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {alb.artistName}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Transparently Labeled Recent Spotify Plays (never mixed into VYBE Replay totals) */}
        {spotifyStatus?.authenticated && recentlyPlayedHistory.length > 0 && (
          <section className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-400" />
                  <span>{t('replay.spotifyRecentTitle')}</span>
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {t('replay.spotifyRecentNote')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {recentlyPlayedHistory.slice(0, 9).map((tr, i) => {
                const active = currentTrack?.id === tr.id && isPlaying;
                return (
                  <button
                    key={`${tr.id}-${i}`}
                    type="button"
                    onClick={() => playTrack(tr.id, [tr.id], tr, 0, 'Spotify Recent')}
                    className={`min-h-[52px] px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      active
                        ? 'bg-emerald-500/20 border border-emerald-400/35'
                        : 'bg-white/[0.03] hover:bg-white/[0.08] border border-transparent'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0">
                      <ArtworkImage
                        src={tr.artwork}
                        alt={tr.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-white truncate">
                        {tr.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {tr.artistName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <ReplayStoriesModal
        open={storiesOpen}
        onClose={() => setStoriesOpen(false)}
        summary={summary}
        range={range}
        onOpenShare={() => setShareOpen(true)}
      />

      <ReplayShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        summary={summary}
        range={range}
      />
    </div>
  );
}
