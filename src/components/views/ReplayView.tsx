import {
  Award,
  BarChart3,
  Calendar,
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
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

function useAnimatedNumber(target: number, disabled: boolean): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (disabled) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    const startVal = currentRef.current;
    if (startVal === target) return;
    const duration = 520;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(startVal + (target - startVal) * eased);
      currentRef.current = val;
      setDisplay(val);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, disabled]);

  return display;
}

export function ReplayView() {
  const {
    user,
    settings,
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
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<{
    dayKey: string;
    listenedMs: number;
    plays: number;
  } | null>(null);

  const loadSummary = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user) return;
      const silent = options?.silent === true;
      if (!silent) setLoading(true);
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
        if (!silent) setLoading(false);
      }
    },
    [user, range, scope]
  );

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  // Real-time live updates via SSE + client heartbeat event without jarring spinners
  useEffect(() => {
    if (!user?.id) return;
    let debounceTimer: number | null = null;
    const scheduleSilentRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void loadSummary({ silent: true });
      }, 450);
    };

    const onLocalUpdate = () => scheduleSilentRefresh();
    window.addEventListener('vybe:replay-updated', onLocalUpdate);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/replay/stream', { withCredentials: true });
      es.addEventListener('replay-update', scheduleSilentRefresh);
    } catch {
      // Fallback to local heartbeat events if EventSource is unavailable
    }

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.removeEventListener('vybe:replay-updated', onLocalUpdate);
      if (es) es.close();
    };
  }, [user?.id, loadSummary]);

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

  const animatedListenedMs = useAnimatedNumber(
    summary?.totals.listenedMs || 0,
    settings.reducedMotion
  );
  const animatedTracks = useAnimatedNumber(
    summary?.totals.uniqueTracks || 0,
    settings.reducedMotion
  );
  const animatedArtists = useAnimatedNumber(
    summary?.totals.uniqueArtists || 0,
    settings.reducedMotion
  );
  const animatedStreak = useAnimatedNumber(
    summary?.totals.streakDays || 0,
    settings.reducedMotion
  );

  const maxHourlyMs = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.patterns.hourlyMs);
  }, [summary]);

  const weekdayLabels = useMemo(
    () =>
      language === 'es'
        ? ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    [language]
  );

  const maxWeekdayMs = useMemo(() => {
    if (!summary?.patterns.weekdayMs?.length) return 1;
    return Math.max(1, ...summary.patterns.weekdayMs);
  }, [summary?.patterns.weekdayMs]);

  const maxMonthlyMs = useMemo(() => {
    if (!summary?.patterns.monthlySeries?.length) return 1;
    return Math.max(1, ...summary.patterns.monthlySeries.map((m) => m.listenedMs));
  }, [summary?.patterns.monthlySeries]);

  const heatmapGrid = useMemo(() => {
    const byKey = new Map<string, { listenedMs: number; plays: number }>();
    for (const d of summary?.patterns.heatmapDays || []) {
      byKey.set(d.dayKey, { listenedMs: d.listenedMs, plays: d.plays });
    }
    // Build 16 weeks (112 days) ending today in chronological columns
    const totalDays = 112;
    const today = new Date();
    const cells: Array<{ dayKey: string; listenedMs: number; plays: number }> = [];
    let maxMs = 1;
    for (let i = totalDays - 1; i >= 0; i -= 1) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      const found = byKey.get(key) || { listenedMs: 0, plays: 0 };
      if (found.listenedMs > maxMs) maxMs = found.listenedMs;
      cells.push({ dayKey: key, listenedMs: found.listenedMs, plays: found.plays });
    }
    return { cells, maxMs };
  }, [summary?.patterns.heatmapDays]);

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

  const podiumArtists = useMemo(() => {
    if (!summary?.topArtists?.length) return [];
    const top3 = summary.topArtists.slice(0, 3);
    if (top3.length === 3) {
      return [
        { artist: top3[1], rank: 2 },
        { artist: top3[0], rank: 1 },
        { artist: top3[2], rank: 3 },
      ];
    }
    return top3.map((artist, idx) => ({ artist, rank: idx + 1 }));
  }, [summary?.topArtists]);

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B9AEFF]">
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
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center gap-2 transition-colors shadow-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('replay.storiesCta')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-2 transition-colors"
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
              className="min-h-[42px] min-w-[42px] px-3 py-2 rounded-xl vybe-glass-subtle border border-white/12 hover:bg-white/15 text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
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
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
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
              className="min-h-[42px] px-3 py-1.5 rounded-xl vybe-glass-subtle border border-white/12 text-xs font-medium text-zinc-100 bg-[#12101c] focus:outline-none focus:border-[#7969F5]"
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
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>{t('nav.forYou')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="min-h-[44px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-zinc-100 text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Search className="w-4 h-4" />
                <span>{t('nav.search')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Replay 2.0 Statistics Dashboard */}
        {summary && hasActivity && (
          <>
            {/* Key Metric Counters + Period Comparison */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {
                  label: t('replay.statListeningTime'),
                  value: formatReplayDuration(animatedListenedMs, t),
                  sub: `${summary.totals.plays} ${t('replay.statPlays').toLowerCase()}`,
                  deltaPct: summary.previousTotals?.hasPreviousData
                    ? summary.previousTotals.deltaListenedPct
                    : null,
                },
                {
                  label: t('replay.statTracks'),
                  value: String(animatedTracks),
                  sub: `${summary.totals.uniqueAlbums} ${t('replay.statAlbums').toLowerCase()}`,
                  deltaPct: summary.previousTotals?.hasPreviousData
                    ? summary.previousTotals.deltaPlaysPct
                    : null,
                },
                {
                  label: t('replay.statArtists'),
                  value: String(animatedArtists),
                  sub: `${summary.totals.discoveredArtists} ${t('replay.statDiscovered').toLowerCase()}`,
                  deltaPct: null,
                },
                {
                  label: t('replay.statStreak'),
                  value: t('replay.daysUnit', { count: animatedStreak }),
                  sub: `${t('replay.peakWindow')}: ${peakWindowLabel}`,
                  accent: true,
                  deltaPct: null,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-zinc-400 truncate">
                      {stat.label}
                    </p>
                    {stat.deltaPct !== null && stat.deltaPct !== undefined && (
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold font-mono-tabular ${
                          stat.deltaPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                        title={t('replay.vsPrevious')}
                      >
                        {stat.deltaPct >= 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {stat.deltaPct >= 0 ? `+${stat.deltaPct}%` : `${stat.deltaPct}%`}
                      </span>
                    )}
                  </div>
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

            {/* Your Music Identity Hero Insight */}
            <section className="rounded-3xl bg-gradient-to-br from-[#23194D]/85 via-[#141126]/90 to-[#0C0B16]/95 border border-[#7969F5]/30 p-5 sm:p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B9AEFF]">
                    <Award className="w-3.5 h-3.5" />
                    <span>{t('replay.identityTitle')}</span>
                  </div>
                  {summary.identity ? (
                    <>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                        {t(`replay.archetype.${summary.identity.archetype}`)}
                      </h2>
                      <p className="text-xs sm:text-sm text-zinc-300/90 leading-relaxed">
                        {t(`replay.archetypeDesc.${summary.identity.archetype}`)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                      {t('replay.identityStarter')}
                    </p>
                  )}
                </div>

                {summary.identity && (
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 shrink-0">
                    {summary.identity.topArtistName && (
                      <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                          {t('replay.storySlideTopArtist')}
                        </p>
                        <p className="text-xs font-semibold text-white truncate max-w-[140px]">
                          {summary.identity.topArtistName} ·{' '}
                          {summary.identity.topArtistSharePct}%
                        </p>
                      </div>
                    )}
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                        {t('replay.peakWindow')}
                      </p>
                      <p className="text-xs font-semibold text-white">
                        {peakWindowLabel}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                        {t('replay.statActiveDays')}
                      </p>
                      <p className="text-xs font-semibold text-white font-mono-tabular">
                        {t('replay.identityAvgDaily', {
                          min: summary.identity.avgDailyMinutes,
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Top Artists Podium */}
            {podiumArtists.length > 0 && (
              <section className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                    {t('replay.topArtistsTitle')}
                  </h2>
                  <span className="text-[11px] text-zinc-400 font-mono-tabular">
                    {summary.totals.uniqueArtists} {t('replay.statArtists').toLowerCase()}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  {podiumArtists.map(({ artist, rank }) => {
                    const isFirst = rank === 1;
                    return (
                      <button
                        key={`${artist.artistId}-${artist.artistName}`}
                        type="button"
                        onClick={() =>
                          navigateTo('artist', {
                            artistId: artist.artistId || undefined,
                            artistName: artist.artistName,
                          })
                        }
                        className={`group relative rounded-2xl border text-left transition-transform duration-200 hover:-translate-y-1 p-4 flex sm:flex-col items-center sm:text-center gap-3.5 ${
                          isFirst
                            ? 'bg-gradient-to-b from-[#4A3BD1]/35 to-[#161329]/80 border-[#7969F5]/50 shadow-[0_14px_40px_rgba(74,59,209,0.28)] sm:py-6'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div
                            className={`rounded-full overflow-hidden bg-white/[0.08] ring-2 ${
                              isFirst
                                ? 'w-16 h-16 sm:w-24 sm:h-24 ring-[#7969F5]'
                                : 'w-14 h-14 sm:w-18 sm:h-18 ring-white/15'
                            }`}
                          >
                            {artist.artwork ? (
                              <ArtworkImage
                                src={artist.artwork}
                                alt={artist.artistName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Users className="w-6 h-6 m-auto mt-4 text-zinc-500" />
                            )}
                          </div>
                          <span
                            className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full text-[11px] font-bold font-mono-tabular flex items-center justify-center shadow ${
                              isFirst
                                ? 'bg-[#7969F5] text-white'
                                : 'bg-[#211C35] text-[#B9AEFF] border border-white/15'
                            }`}
                          >
                            #{rank}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                          <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                            {artist.artistName}
                          </p>
                          <p className="text-xs text-[#B9AEFF] font-mono-tabular">
                            {formatReplayDuration(artist.listenedMs, t)} ·{' '}
                            {t('replay.artistShare', { pct: artist.sharePct })}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {t('replay.playsCount', { count: artist.plays })} ·{' '}
                            {artist.uniqueTracks} {t('replay.statTracks').toLowerCase()}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {summary.topArtists.length > 3 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                    {summary.topArtists.slice(3, 9).map((art, idx) => (
                      <button
                        key={`${art.artistId}-${art.artistName}`}
                        type="button"
                        onClick={() =>
                          navigateTo('artist', {
                            artistId: art.artistId || undefined,
                            artistName: art.artistName,
                          })
                        }
                        className="min-h-[50px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] flex items-center gap-3 text-left transition-colors"
                      >
                        <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                          {idx + 4}
                        </span>
                        <div className="w-9 h-9 rounded-full overflow-hidden bg-white/[0.06] shrink-0">
                          {art.artwork ? (
                            <ArtworkImage
                              src={art.artwork}
                              alt={art.artistName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Users className="w-4 h-4 m-2.5 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {art.artistName}
                          </p>
                          <p className="text-[11px] text-zinc-400 font-mono-tabular">
                            {formatReplayDuration(art.listenedMs, t)} · {art.sharePct}%
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Hourly Pattern Chart + Top Genres */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {t('replay.hourlyChartTitle')}
                  </h2>
                  <span className="text-[11px] text-[#B9AEFF] font-medium flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    {selectedHour !== null
                      ? `${String(selectedHour).padStart(2, '0')}:00 · ${formatReplayDuration(
                          summary.patterns.hourlyMs[selectedHour] || 0,
                          t
                        )}`
                      : `${peakWindowLabel}${
                          summary.patterns.peakHour !== null
                            ? ` · ${String(summary.patterns.peakHour).padStart(2, '0')}:00`
                            : ''
                        }`}
                  </span>
                </div>

                <div
                  className="h-32 flex items-end gap-1 pt-2"
                  aria-label={t('replay.hourlyChartTitle')}
                >
                  {summary.patterns.hourlyMs.map((ms, hr) => {
                    const pct = ms > 0 ? Math.max(8, Math.round((ms / maxHourlyMs) * 100)) : 4;
                    const isPeak = summary.patterns.peakHour === hr;
                    const isSelected = selectedHour === hr;
                    return (
                      <button
                        key={hr}
                        type="button"
                        onClick={() => setSelectedHour((cur) => (cur === hr ? null : hr))}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1 group focus:outline-none"
                        title={`${String(hr).padStart(2, '0')}:00 · ${formatReplayDuration(ms, t)}`}
                      >
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isSelected
                              ? 'bg-white'
                              : isPeak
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
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  {t('replay.topGenresTitle')}
                </h2>
                {summary.topGenres.length === 0 ? (
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {t('replay.genresEmptyNote')}
                  </p>
                ) : (
                  <div className="space-y-2.5">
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

            {/* Weekday Rhythm + Activity Heatmap + Monthly Evolution */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Weekday Rhythm */}
              <div className="lg:col-span-5 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  {t('replay.weekdayChartTitle')}
                </h2>
                <div className="h-28 flex items-end gap-2 pt-2">
                  {(summary.patterns.weekdayMs || new Array(7).fill(0)).map((ms, idx) => {
                    const pct = ms > 0 ? Math.max(10, Math.round((ms / maxWeekdayMs) * 100)) : 6;
                    return (
                      <div
                        key={weekdayLabels[idx]}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1.5"
                        title={`${weekdayLabels[idx]} · ${formatReplayDuration(ms, t)}`}
                      >
                        <div
                          className={`w-full rounded-t-lg transition-all ${
                            ms > 0 ? 'bg-gradient-to-t from-[#4A3BD1] to-[#7969F5]' : 'bg-white/[0.06]'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                        <span className="text-[10px] font-medium text-zinc-400">
                          {weekdayLabels[idx]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Activity Heatmap (Last 16 Weeks) */}
              <div className="lg:col-span-7 rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#B9AEFF]" />
                    <span>{t('replay.heatmapTitle')}</span>
                  </h2>
                  <span className="text-[11px] text-zinc-400 font-mono-tabular">
                    {selectedHeatmapDay
                      ? `${selectedHeatmapDay.dayKey} · ${formatReplayDuration(
                          selectedHeatmapDay.listenedMs,
                          t
                        )}`
                      : t('replay.daysUnit', { count: summary.totals.activeDays })}
                  </span>
                </div>

                <div className="grid grid-cols-16 gap-1 overflow-x-auto pb-1">
                  {heatmapGrid.cells.map((cell) => {
                    const ratio = cell.listenedMs / heatmapGrid.maxMs;
                    const bg =
                      cell.listenedMs <= 0
                        ? 'bg-white/[0.05]'
                        : ratio < 0.25
                          ? 'bg-[#4A3BD1]/35'
                          : ratio < 0.55
                            ? 'bg-[#4A3BD1]/65'
                            : ratio < 0.8
                              ? 'bg-[#7969F5]/85'
                              : 'bg-[#B9AEFF]';
                    return (
                      <button
                        key={cell.dayKey}
                        type="button"
                        onClick={() => setSelectedHeatmapDay(cell)}
                        title={`${cell.dayKey} · ${formatReplayDuration(cell.listenedMs, t)}`}
                        aria-label={`${cell.dayKey} · ${formatReplayDuration(cell.listenedMs, t)}`}
                        className={`aspect-square w-full min-w-[10px] rounded-[3px] transition-transform hover:scale-125 ${bg}`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
                  <span>{t('replay.heatmapLess')}</span>
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.05]" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#4A3BD1]/35" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#4A3BD1]/65" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#7969F5]/85" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#B9AEFF]" />
                  <span>{t('replay.heatmapMore')}</span>
                </div>
              </div>
            </div>

            {/* Monthly Evolution (when multiple months exist) */}
            {summary.patterns.monthlySeries && summary.patterns.monthlySeries.length > 1 && (
              <section className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  {t('replay.monthlyChartTitle')}
                </h2>
                <div className="h-24 flex items-end gap-2 pt-2">
                  {summary.patterns.monthlySeries.map((m) => {
                    const pct = Math.max(12, Math.round((m.listenedMs / maxMonthlyMs) * 100));
                    return (
                      <div
                        key={m.monthKey}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                        title={`${m.monthKey} · ${formatReplayDuration(m.listenedMs, t)}`}
                      >
                        <div
                          className="w-full max-w-[44px] rounded-t-lg bg-gradient-to-t from-[#4A3BD1] to-[#B9AEFF]"
                          style={{ height: `${pct}%` }}
                        />
                        <span className="text-[10px] font-mono-tabular text-zinc-400">
                          {m.monthKey.slice(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Top Tracks & Top Albums */}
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

              {/* Top Albums */}
              <div className="lg:col-span-5 space-y-5">
                {summary.topAlbums.length > 0 && (
                  <div className="rounded-2xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
                    <h2 className="font-display text-base font-semibold text-white">
                      {t('replay.topAlbumsTitle')}
                    </h2>
                    <div className="grid grid-cols-2 gap-2.5">
                      {summary.topAlbums.slice(0, 6).map((alb) => (
                        <button
                          key={`${alb.albumId}-${alb.albumTitle}`}
                          type="button"
                          onClick={() => {
                            if (alb.albumId.startsWith('sp-alb-')) {
                              navigateTo('album', { albumId: alb.albumId });
                            }
                          }}
                          className="rounded-xl bg-white/[0.04] hover:bg-white/[0.09] hover:-translate-y-0.5 p-2.5 text-left transition-all space-y-2"
                        >
                          <div className="aspect-square rounded-lg overflow-hidden bg-white/[0.06] shadow-md">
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
                            <p className="text-[10px] text-[#B9AEFF] font-mono-tabular mt-0.5">
                              {formatReplayDuration(alb.listenedMs, t)}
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
