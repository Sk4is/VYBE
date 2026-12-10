import {
  Award,
  BarChart3,
  Calendar,
  ChevronDown,
  Clock,
  Compass,
  Disc3,
  Flame,
  History,
  ListPlus,
  Music2,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import {
  PodcastEpisode,
  ReplayRange,
  ReplaySummaryResponse,
  Track,
} from '../../types/music';
import { resolveReplayThemeTokens } from '../../utils/replayTheme';
import { ArtworkImage } from '../ArtworkImage';
import { ReplayIdentityEmblem } from '../ReplayIdentityEmblem';
import { ReplayRankingsSection } from '../ReplayRankingsSection';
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function useAnimatedNumber(
  target: number,
  disabled: boolean,
  active: boolean
): number {
  const [display, setDisplay] = useState(disabled ? target : 0);
  const currentRef = useRef(disabled ? target : 0);

  useEffect(() => {
    if (disabled) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    if (!active) return;
    const startVal = currentRef.current;
    if (startVal === target) return;
    const duration = 560;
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
  }, [target, disabled, active]);

  return display;
}

export function ReplayView() {
  const {
    user,
    settings,
    activePalette,
    spotifyStatus,
    recentlyPlayedHistory,
    refreshRecentlyPlayed,
    playTrack,
    playTrackList,
    addToQueue,
    registerTracks,
    getTrackById,
    navigateTo,
    currentTrack,
    isPlaying,
    requestedReplayRange,
    setRequestedReplayRange,
    requestedReplayCategory,
    setRequestedReplayCategory,
    playPodcastEpisode,
  } = useVybe();
  const { t, language } = useTranslation();

  const theme = useMemo(
    () => resolveReplayThemeTokens(activePalette),
    [activePalette]
  );

  const [replayCategory, setReplayCategory] = useState<'music' | 'podcasts'>(
    () => requestedReplayCategory ?? 'music'
  );
  useEffect(() => {
    if (requestedReplayCategory) {
      setReplayCategory(requestedReplayCategory);
      setRequestedReplayCategory(null);
    }
  }, [requestedReplayCategory, setRequestedReplayCategory]);
  const [range, setRange] = useState<ReplayRange>(() => requestedReplayRange ?? '30d');
  useEffect(() => {
    if (requestedReplayRange) {
      setRange(requestedReplayRange);
      setRequestedReplayRange(null);
    }
  }, [requestedReplayRange, setRequestedReplayRange]);
  const [summary, setSummary] = useState<ReplaySummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [selectedWeekday, setSelectedWeekday] = useState<number | null>(null);
  const [identityExplainOpen, setIdentityExplainOpen] = useState(false);
  const [statsVisible, setStatsVisible] = useState(true);
  const statsGridRef = useRef<HTMLDivElement | null>(null);
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<{
    dayKey: string;
    listenedMs: number;
    plays: number;
  } | null>(null);
  const [selectedPodcastDay, setSelectedPodcastDay] = useState<string | null>(null);

  useEffect(() => {
    const el = statsGridRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setStatsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStatsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [summary?.totals.listenedMs]);

  const loadSummary = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user) return;
      const silent = options?.silent === true;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          range,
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
    [user, range]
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
    (item: {
      trackId: string;
      title: string;
      artistId: string;
      artistName: string;
      albumId: string;
      albumTitle: string;
      artwork: string;
      sourceType: string;
    }): Track => {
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

  const handlePlayRankedTrack = useCallback(
    (track: Track, list?: Track[]) => {
      const toRegister = list && list.length > 0 ? list : [track];
      registerTracks(toRegister, false);
      const ids = toRegister.map((item) => item.id);
      playTrack(track.id, ids, track, 0, 'VYBE Replay');
    },
    [registerTracks, playTrack]
  );

  const handleAddRankedTrackToQueue = useCallback(
    (track: Track) => {
      registerTracks([track], false);
      void addToQueue(track.id, track);
    },
    [registerTracks, addToQueue]
  );

  const hasMusicActivity = Boolean(
    summary && (summary.totals.listenedMs > 0 || summary.totals.plays > 0)
  );
  const hasPodcastActivity = Boolean(
    summary?.podcastStats &&
      (summary.podcastStats.totalListenedMs > 0 ||
        summary.podcastStats.totalPlays > 0)
  );
  const hasActivity = hasMusicActivity;

  const animatedListenedMs = useAnimatedNumber(
    summary?.totals.listenedMs || 0,
    settings.reducedMotion,
    statsVisible
  );
  const animatedTracks = useAnimatedNumber(
    summary?.totals.uniqueTracks || 0,
    settings.reducedMotion,
    statsVisible
  );
  const animatedArtists = useAnimatedNumber(
    summary?.totals.uniqueArtists || 0,
    settings.reducedMotion,
    statsVisible
  );
  const animatedStreak = useAnimatedNumber(
    summary?.totals.streakDays || 0,
    settings.reducedMotion,
    statsVisible
  );

  const maxHourlyMs = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.patterns.hourlyMs);
  }, [summary]);

  const hourlyActiveCount = useMemo(() => {
    if (!summary?.patterns.hourlyMs) return 0;
    return summary.patterns.hourlyMs.filter((ms) => ms > 0).length;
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

  const totalWeekdayMs = useMemo(() => {
    if (!summary?.patterns.weekdayMs?.length) return 0;
    return summary.patterns.weekdayMs.reduce((acc, v) => acc + v, 0);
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

  const identityExplanationText = useMemo(() => {
    const id = summary?.identity;
    if (!id) return '';
    const key = id.criteriaKey || 'balanced';
    const metrics = id.metrics;
    if (key === 'night_share') {
      return t('replay.identityCriteria.night_share', {
        pct: metrics?.nightSharePct ?? 42,
      });
    }
    if (key === 'morning_share') {
      return t('replay.identityCriteria.morning_share', {
        pct: metrics?.morningSharePct ?? 42,
      });
    }
    if (key === 'artist_loyalty') {
      return t('replay.identityCriteria.artist_loyalty', {
        pct: id.topArtistSharePct,
      });
    }
    if (key === 'streak_or_daily') {
      return t('replay.identityCriteria.streak_or_daily', {
        streak: metrics?.streakDays ?? summary?.totals.streakDays ?? 0,
        min: id.avgDailyMinutes,
      });
    }
    if (key === 'artist_variety') {
      return t('replay.identityCriteria.artist_variety', {
        artists: metrics?.uniqueArtists ?? summary?.totals.uniqueArtists ?? 0,
      });
    }
    return t('replay.identityCriteria.balanced', {
      artists: metrics?.uniqueArtists ?? summary?.totals.uniqueArtists ?? 0,
      tracks: metrics?.uniqueTracks ?? summary?.totals.uniqueTracks ?? 0,
    });
  }, [summary?.identity, summary?.totals.streakDays, summary?.totals.uniqueArtists, summary?.totals.uniqueTracks, t]);

  const formatDurationShort = useCallback(
    (ms: number) => formatReplayDuration(ms, t),
    [t]
  );

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Adaptive Hero Header */}
        <header
          data-testid="replay-hero-header"
          className="rounded-3xl p-5 sm:p-7 border transition-colors duration-500 space-y-5"
          style={{
            background: theme.heroBackground,
            borderColor: theme.cardBorderColor,
          }}
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div
                className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]"
                style={{ color: theme.accentHex }}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{t('replay.badge')}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
                {t('replay.title')}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-300/85 max-w-2xl">
                {t('replay.subtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasActivity && (
                <>
                  <button
                    type="button"
                    onClick={() => setStoriesOpen(true)}
                    style={theme.activePillStyle}
                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-transform active:scale-95 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t('replay.storiesCta')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareOpen(true)}
                    className="min-h-[42px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap"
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

          {/* Time Range Filter + Music / Podcasts Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                data-testid="replay-category-toggle"
                role="tablist"
                aria-label={t('replay.title')}
                className="inline-flex items-center p-1 rounded-2xl bg-black/45 border border-white/15 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={replayCategory === 'music'}
                  data-testid="replay-tab-music"
                  onClick={() => setReplayCategory('music')}
                  style={replayCategory === 'music' ? theme.activePillStyle : undefined}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    replayCategory === 'music'
                      ? 'font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5" />
                  <span>{t('podcast.replayTabMusic')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={replayCategory === 'podcasts'}
                  data-testid="replay-tab-podcasts"
                  onClick={() => setReplayCategory('podcasts')}
                  style={replayCategory === 'podcasts' ? theme.activePillStyle : undefined}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    replayCategory === 'podcasts'
                      ? 'font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{t('podcast.replayTabPodcasts')}</span>
                </button>
              </div>

              {replayCategory === 'music' && (
                <div className="inline-flex flex-wrap items-center p-1 rounded-2xl bg-black/35 border border-white/10 gap-1">
                  {(
                    [
                      { id: 'today', label: t('replay.rangeToday') },
                      { id: '7d', label: t('replay.range7d') },
                      { id: '30d', label: t('replay.range30d') },
                      { id: 'year', label: t('replay.rangeYear') },
                      { id: 'all', label: t('replay.rangeAll') },
                    ] as const
                  ).map((r) => {
                    const active = range === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRange(r.id)}
                        style={active ? theme.activePillStyle : undefined}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'font-semibold'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {sinceDateLabel && (
              <span
                className="text-[11px] font-medium inline-flex items-center gap-1.5"
                style={{ color: theme.accentHex }}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{t('replay.trackingSince', { date: sinceDateLabel })}</span>
              </span>
            )}
          </div>
        </header>

        {/* Truthful Tracking Attribution Notice */}
        <div className="rounded-2xl vybe-glass-subtle border border-white/10 px-4 py-3 flex items-center gap-2 text-xs text-zinc-300">
          <Clock
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: theme.accentHex }}
          />
          <span>{t('replay.trackingHonestyNote')}</span>
        </div>

        {/* Empty State (Music) */}
        {replayCategory === 'music' && !loading && !hasMusicActivity && (
          <div className="rounded-3xl vybe-glass-floating border border-white/12 p-8 sm:p-10 text-center space-y-4">
            <div
              className="w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center"
              style={{
                backgroundColor: `rgba(${theme.primaryStr}, 0.2)`,
                borderColor: `rgba(${theme.accentStr}, 0.35)`,
                color: theme.accentHex,
              }}
            >
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-xl font-bold text-white">
                {t('replay.emptyTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300/85 leading-relaxed">
                {t('replay.emptyBody')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('discover')}
                style={theme.activePillStyle}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-transform active:scale-95 whitespace-nowrap"
              >
                <Compass className="w-4 h-4" />
                <span>{t('nav.forYou')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="min-h-[44px] px-4 py-2 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-zinc-100 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                <span>{t('nav.search')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Dedicated Podcast Replay View */}
        {replayCategory === 'podcasts' && !loading && !hasPodcastActivity && (
          <div
            data-testid="replay-podcast-empty"
            className="rounded-3xl vybe-glass-floating border border-white/12 p-8 sm:p-10 text-center space-y-4"
          >
            <div
              className="w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center"
              style={{
                backgroundColor: `rgba(${theme.primaryStr}, 0.2)`,
                borderColor: `rgba(${theme.accentStr}, 0.35)`,
                color: theme.accentHex,
              }}
            >
              <Radio className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-xl font-bold text-white">
                {t('podcast.replaySectionTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300/85 leading-relaxed">
                {t('podcast.replayNoActivity')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('podcasts')}
              style={theme.activePillStyle}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Radio className="w-4 h-4" />
              <span>{t('podcast.discoverCta')}</span>
            </button>
          </div>
        )}

        {replayCategory === 'podcasts' &&
          summary?.podcastStats &&
          hasPodcastActivity && (() => {
            const pStats = summary.podcastStats;
            const series = pStats.dailySeries || [];
            const maxDayMs = Math.max(
              1,
              ...series.map((d) => d.listenedMs)
            );
            const activeDayEntry = selectedPodcastDay
              ? series.find((d) => d.dayKey === selectedPodcastDay) ?? null
              : null;

            return (
              <section
                data-testid="replay-podcast-section"
                className="space-y-5"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div
                    className="rounded-2xl vybe-glass-subtle border p-4 space-y-1"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
                    <p className="text-[11px] font-medium text-zinc-400">
                      {t('replay.statListeningTime')}
                    </p>
                    <p className="font-display text-2xl sm:text-3xl font-bold text-white font-mono-tabular">
                      {formatReplayDuration(pStats.totalListenedMs, t)}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono-tabular">
                      {t('replay.playsCount', { count: pStats.totalPlays })}
                    </p>
                  </div>

                  <div
                    className="rounded-2xl vybe-glass-subtle border p-4 space-y-1"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
                    <p className="text-[11px] font-medium text-zinc-400">
                      {t('replay.range7d')}
                    </p>
                    <p className="font-display text-2xl sm:text-3xl font-bold text-white font-mono-tabular">
                      {formatReplayDuration(pStats.weeklyListenedMs, t)}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {t('podcast.replayTabPodcasts')}
                    </p>
                  </div>

                  <div
                    className="rounded-2xl vybe-glass-subtle border p-4 space-y-1"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
                    <p className="text-[11px] font-medium text-zinc-400">
                      {t('podcast.replayMonthlyTime')}
                    </p>
                    <p className="font-display text-2xl sm:text-3xl font-bold text-white font-mono-tabular">
                      {formatReplayDuration(
                        pStats.monthlyListenedMs ?? pStats.weeklyListenedMs,
                        t
                      )}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {t('replay.range30d')}
                    </p>
                  </div>

                  <div
                    className="rounded-2xl vybe-glass-subtle border p-4 space-y-1"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
                    <p className="text-[11px] font-medium text-zinc-400">
                      {t('podcast.completed')}
                    </p>
                    <p
                      className="font-display text-2xl sm:text-3xl font-bold font-mono-tabular"
                      style={{ color: theme.accentHex }}
                    >
                      {pStats.completedEpisodes}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono-tabular">
                      {pStats.uniquePodcasts} {t('nav.podcasts').toLowerCase()}
                    </p>
                  </div>
                </div>

                {/* Podcast Listening Activity Over Time */}
                {series.length > 0 && (
                  <section
                    data-testid="replay-podcast-activity-chart"
                    className="rounded-2xl vybe-glass-subtle border p-4 sm:p-5 space-y-3"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                        <BarChart3
                          className="w-4 h-4"
                          style={{ color: theme.accentHex }}
                        />
                        <span>{t('podcast.replayActivityTitle')}</span>
                      </h2>
                      {activeDayEntry && (
                        <span
                          className="text-xs font-mono-tabular font-semibold"
                          style={{ color: theme.accentHex }}
                        >
                          {activeDayEntry.dayKey} ·{' '}
                          {formatReplayDuration(activeDayEntry.listenedMs, t)} (
                          {t('replay.playsCount', {
                            count: activeDayEntry.plays,
                          })}
                          )
                        </span>
                      )}
                    </div>

                    <div className="h-36 flex items-end gap-1 sm:gap-1.5 pt-2 border-b border-white/10">
                      {series.map((d) => {
                        const pct =
                          d.listenedMs > 0
                            ? Math.max(10, Math.round((d.listenedMs / maxDayMs) * 100))
                            : 4;
                        const active = selectedPodcastDay === d.dayKey;
                        return (
                          <button
                            key={d.dayKey}
                            type="button"
                            onClick={() =>
                              setSelectedPodcastDay((cur) =>
                                cur === d.dayKey ? null : d.dayKey
                              )
                            }
                            aria-label={`${d.dayKey} · ${formatReplayDuration(d.listenedMs, t)}`}
                            title={`${d.dayKey} · ${formatReplayDuration(d.listenedMs, t)}`}
                            className="flex-1 h-full flex items-end justify-center group focus:outline-none"
                          >
                            <div
                              className="w-full max-w-[24px] rounded-t-md transition-all group-hover:brightness-115"
                              style={{
                                height: `${pct}%`,
                                background: active
                                  ? '#FFFFFF'
                                  : d.listenedMs > 0
                                    ? theme.barVerticalGradient
                                    : 'rgba(255, 255, 255, 0.06)',
                              }}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-400">
                      <span>{series[0]?.dayKey}</span>
                      <span>{series[series.length - 1]?.dayKey}</span>
                    </div>
                  </section>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {pStats.topPodcasts.length > 0 && (
                    <div
                      className="rounded-2xl vybe-glass-subtle border p-4 sm:p-5 space-y-3"
                      style={{ borderColor: theme.cardBorderColor }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                          {t('podcast.followedShows')}
                        </h3>
                        <button
                          type="button"
                          onClick={() => navigateTo('podcasts')}
                          className="text-xs font-medium hover:text-white transition-colors"
                          style={{ color: theme.accentHex }}
                        >
                          {t('podcast.discoverCta')}
                        </button>
                      </div>
                      <div className="space-y-2">
                        {pStats.topPodcasts.slice(0, 6).map((pod, idx) => (
                          <button
                            key={pod.podcastId}
                            type="button"
                            onClick={() =>
                              navigateTo('podcast', {
                                podcastId: pod.podcastId,
                              })
                            }
                            className="w-full min-h-[54px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center gap-3 text-left transition-colors"
                          >
                            <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                              {idx + 1}
                            </span>
                            <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
                              {pod.artwork ? (
                                <ArtworkImage
                                  src={pod.artwork}
                                  alt={pod.podcastTitle}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Radio className="w-4 h-4 text-zinc-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-medium text-white truncate">
                                {pod.podcastTitle}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                {pod.publisher} · {pod.uniqueEpisodes}{' '}
                                {t('podcast.episodesHeading').toLowerCase()}
                              </p>
                            </div>
                            <span className="text-xs font-mono-tabular text-zinc-200 shrink-0">
                              {formatReplayDuration(pod.listenedMs, t)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {pStats.topEpisodes.length > 0 && (
                    <div
                      className="rounded-2xl vybe-glass-subtle border p-4 sm:p-5 space-y-3"
                      style={{ borderColor: theme.cardBorderColor }}
                    >
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {t('podcast.episodesHeading')}
                      </h3>
                      <div className="space-y-2">
                        {pStats.topEpisodes.slice(0, 6).map((ep, idx) => {
                          const canPlayDirect = Boolean(
                            ep.playable && ep.enclosureUrl
                          );
                          const buildEpisodePayload = (): PodcastEpisode => ({
                            id: ep.episodeId,
                            podcastId: ep.podcastId,
                            podcastTitle: ep.podcastTitle,
                            publisher: ep.podcastTitle,
                            feedUrl: ep.feedUrl || '',
                            guid: ep.episodeId,
                            title: ep.title,
                            description: '',
                            artwork: ep.artwork,
                            enclosureUrl: ep.enclosureUrl || '',
                            durationSec: ep.durationSec || 0,
                            publishedAt: ep.lastPlayedAt || null,
                            playable: canPlayDirect,
                          });

                          return (
                            <div
                              key={ep.episodeId}
                              className="w-full min-h-[56px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 flex items-center gap-2.5 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (canPlayDirect) {
                                    void playPodcastEpisode(
                                      buildEpisodePayload(),
                                      undefined,
                                      !ep.completed
                                    );
                                  } else {
                                    navigateTo('podcast', {
                                      podcastId: ep.podcastId,
                                      podcastFeedUrl: ep.feedUrl || undefined,
                                    });
                                  }
                                }}
                                className="flex items-center gap-3 flex-1 min-w-0 text-left"
                              >
                                <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
                                  {ep.artwork ? (
                                    <ArtworkImage
                                      src={ep.artwork}
                                      alt={ep.title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Radio className="w-4 h-4 text-zinc-400" />
                                  )}
                                  {canPlayDirect && (
                                    <span className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <Play className="w-3.5 h-3.5 text-white fill-current" />
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs sm:text-sm font-medium text-white truncate">
                                    {ep.title}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 truncate">
                                    {ep.podcastTitle}
                                    {ep.completed
                                      ? ` · ${t('podcast.completed')}`
                                      : ''}
                                    {' · '}
                                    {formatReplayDuration(ep.listenedMs, t)}
                                  </p>
                                </div>
                              </button>

                              {canPlayDirect && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void playPodcastEpisode(
                                      buildEpisodePayload(),
                                      undefined,
                                      false
                                    )
                                  }
                                  title={t('podcast.startFromBeginning')}
                                  aria-label={t('podcast.startFromBeginning')}
                                  className="min-w-[34px] min-h-[34px] rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  navigateTo('podcast', {
                                    podcastId: ep.podcastId,
                                    podcastFeedUrl: ep.feedUrl || undefined,
                                  })
                                }
                                title={t('podcast.openShow')}
                                aria-label={t('podcast.openShow')}
                                className="min-w-[34px] min-h-[34px] rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                              >
                                <Radio className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })()}

        {/* Active Replay 2.0 Music Statistics Dashboard */}
        {replayCategory === 'music' && summary && hasMusicActivity && (
          <>
            {/* Key Metric Counters + Period Comparison */}
            <div
              ref={statsGridRef}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3"
            >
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
                  className="rounded-2xl vybe-glass-subtle p-4 space-y-1.5 transition-colors duration-300"
                  style={{ borderColor: theme.cardBorderColor }}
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
                    className="font-display text-2xl sm:text-3xl font-bold font-mono-tabular"
                    style={{ color: stat.accent ? theme.accentHex : '#FFFFFF' }}
                  >
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">{stat.sub}</p>
                </div>
              ))}
            </div>

            {summary.sourceBreakdown &&
              (summary.sourceBreakdown.localMs > 0 ||
                summary.sourceBreakdown.localPlays > 0) && (
                <div
                  data-testid="replay-source-breakdown"
                  className="rounded-2xl vybe-glass-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border"
                  style={{ borderColor: theme.cardBorderColor }}
                >
                  <span className="font-medium text-zinc-300">
                    {t('replay.sourceBreakdownLabel')}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>
                        Spotify ·{' '}
                        {formatReplayDuration(summary.sourceBreakdown.spotifyMs, t)} (
                        {summary.sourceBreakdown.spotifyPlays}{' '}
                        {t('replay.statPlays').toLowerCase()})
                      </span>
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5"
                      style={{ color: theme.accentHex }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: theme.accentHex }}
                      />
                      <span>
                        {t('common.local')} ·{' '}
                        {formatReplayDuration(summary.sourceBreakdown.localMs, t)} (
                        {summary.sourceBreakdown.localPlays}{' '}
                        {t('replay.statPlays').toLowerCase()})
                      </span>
                    </span>
                  </div>
                </div>
              )}

            {/* Your Music Identity Hero Card with Custom SVG Emblem + Metrics Breakdown */}
            <section
              data-testid="replay-identity-card"
              className="rounded-3xl p-5 sm:p-7 border shadow-[0_18px_48px_rgba(0,0,0,0.45)] transition-colors duration-500 space-y-4"
              style={{
                background: theme.heroBackground,
                borderColor: theme.cardBorderColor,
              }}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 max-w-2xl">
                  {summary.identity ? (
                    <div
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-black/35 border border-white/10 flex items-center justify-center shrink-0"
                      style={{ boxShadow: `0 12px 32px -12px rgba(${theme.glowStr}, 0.55)` }}
                    >
                      <ReplayIdentityEmblem
                        archetype={summary.identity.archetype}
                        size={96}
                        primaryHex={theme.primaryHex}
                        accentHex={theme.accentHex}
                        glowHex={theme.glowHex}
                        reducedMotion={settings.reducedMotion}
                      />
                    </div>
                  ) : (
                    <div
                      className="w-20 h-20 rounded-2xl bg-black/35 border border-white/10 flex items-center justify-center shrink-0"
                      style={{ color: theme.accentHex }}
                    >
                      <Award className="w-8 h-8" />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em]"
                      style={{ color: theme.accentHex }}
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>{t('replay.identityTitle')}</span>
                    </div>
                    {summary.identity ? (
                      <>
                        <h2 className="font-display text-xl sm:text-3xl font-bold text-white tracking-tight">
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
                </div>

                {summary.identity && (
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 shrink-0">
                    {summary.identity.topArtistName && (
                      <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                          {t('replay.storySlideTopArtist')}
                        </p>
                        <p className="text-xs font-semibold text-white truncate max-w-[155px] font-mono-tabular">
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
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                        {t('replay.statPlays')}
                      </p>
                      <p className="text-xs font-semibold text-white font-mono-tabular">
                        {t('replay.identityRepeat', {
                          ratio: summary.identity.repeatRatio,
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {summary.identity && (
                <div className="pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setIdentityExplainOpen((v) => !v)}
                    aria-expanded={identityExplainOpen}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                  >
                    <span>{t('replay.identityExplainToggle')}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        identityExplainOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {identityExplainOpen && (
                    <div className="mt-3 rounded-2xl bg-black/30 border border-white/10 p-4 space-y-3">
                      <p className="text-xs text-zinc-200 leading-relaxed">
                        {identityExplanationText}
                      </p>
                      {summary.identity.metrics && (
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono-tabular">
                          <div className="rounded-xl bg-white/[0.04] px-3 py-2 border border-white/[0.07]">
                            <p className="text-zinc-400">{t('replay.periodMorning')}</p>
                            <p className="text-white font-semibold mt-0.5">
                              {summary.identity.metrics.morningSharePct}%
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] px-3 py-2 border border-white/[0.07]">
                            <p className="text-zinc-400">{t('replay.periodAfternoon')}</p>
                            <p className="text-white font-semibold mt-0.5">
                              {summary.identity.metrics.afternoonSharePct}%
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] px-3 py-2 border border-white/[0.07]">
                            <p className="text-zinc-400">{t('replay.periodEvening')}</p>
                            <p className="text-white font-semibold mt-0.5">
                              {summary.identity.metrics.eveningSharePct}%
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] px-3 py-2 border border-white/[0.07]">
                            <p className="text-zinc-400">{t('replay.periodNight')}</p>
                            <p className="text-white font-semibold mt-0.5">
                              {summary.identity.metrics.nightSharePct}%
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] px-3 py-2 border border-white/[0.07]">
                            <p className="text-zinc-400">
                              {t('replay.identityWeekendShare', {
                                pct: summary.identity.metrics.weekendSharePct,
                              })}
                            </p>
                            <p
                              className="font-semibold mt-0.5"
                              style={{ color: theme.accentHex }}
                            >
                              {summary.identity.metrics.uniqueArtists}{' '}
                              {t('replay.statArtists').toLowerCase()}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Interactive Horizontal Rankings (Most Listened Artists + Most Listened Songs) */}
            <ReplayRankingsSection
              summary={summary}
              theme={theme}
              reducedMotion={settings.reducedMotion}
              formatDuration={formatDurationShort}
              toPlayableTrack={toPlayableTrack}
              onPlayTrack={handlePlayRankedTrack}
              onAddToQueue={handleAddRankedTrackToQueue}
              onOpenArtistProfile={(artistId, artistName) =>
                navigateTo('artist', {
                  artistId,
                  artistName,
                })
              }
            />

            {/* Top Artists Podium */}
            {podiumArtists.length > 0 && (
              <section
                className="rounded-3xl vybe-glass-subtle p-4 sm:p-6 space-y-4 transition-colors duration-300"
                style={{ borderColor: theme.cardBorderColor }}
              >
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
                        style={
                          isFirst
                            ? {
                                background: `linear-gradient(180deg, rgba(${theme.primaryStr}, 0.28) 0%, rgba(18, 20, 30, 0.86) 100%)`,
                                borderColor: `rgba(${theme.accentStr}, 0.48)`,
                                boxShadow: `0 16px 40px -12px rgba(${theme.glowStr}, 0.45)`,
                              }
                            : undefined
                        }
                        className={`group relative rounded-2xl border text-left transition-transform duration-200 hover:-translate-y-1 p-4 flex sm:flex-col items-center sm:text-center gap-3.5 ${
                          isFirst
                            ? 'sm:py-6'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div
                            className={`rounded-full overflow-hidden bg-white/[0.08] ring-2 flex items-center justify-center ${
                              isFirst
                                ? 'w-16 h-16 sm:w-24 sm:h-24'
                                : 'w-14 h-14 sm:w-18 sm:h-18 ring-white/15'
                            }`}
                            style={
                              isFirst
                                ? { boxShadow: `0 0 0 2px ${theme.accentHex}` }
                                : undefined
                            }
                          >
                            {artist.artwork ? (
                              <ArtworkImage
                                src={artist.artwork}
                                alt={artist.artistName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span
                                className="font-display text-lg font-bold"
                                style={{ color: theme.accentHex }}
                              >
                                {getInitials(artist.artistName)}
                              </span>
                            )}
                          </div>
                          <span
                            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full text-[11px] font-bold font-mono-tabular flex items-center justify-center shadow border border-white/15"
                            style={
                              isFirst
                                ? theme.activePillStyle
                                : {
                                    backgroundColor: 'rgba(18, 20, 30, 0.94)',
                                    color: theme.accentHex,
                                  }
                            }
                          >
                            #{rank}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                          <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                            {artist.artistName}
                          </p>
                          <p
                            className="text-xs font-mono-tabular"
                            style={{ color: theme.accentHex }}
                          >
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
              </section>
            )}

            {/* Full-Width Redesigned Hourly Activity Pattern */}
            <section
              data-testid="replay-hourly-chart"
              className="rounded-2xl vybe-glass-subtle p-4 sm:p-6 space-y-4"
              style={{ borderColor: theme.cardBorderColor }}
            >
              {(() => {
                const activeHour = hoveredHour ?? selectedHour;
                const activeHourMs =
                  activeHour !== null ? summary.patterns.hourlyMs[activeHour] || 0 : 0;
                const peakHour = summary.patterns.peakHour;
                const peakMs =
                  peakHour !== null ? summary.patterns.hourlyMs[peakHour] || 0 : 0;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                          {t('replay.hourlyChartTitle')}
                        </h2>
                        <p className="text-[11px] text-zinc-400 font-mono-tabular">
                          {t('replay.hourlyActiveHours', { count: hourlyActiveCount })}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {activeHour !== null ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono-tabular font-semibold border border-white/15 bg-white/[0.06]"
                            style={{ color: theme.accentHex }}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {String(activeHour).padStart(2, '0')}:00 –{' '}
                              {String(activeHour).padStart(2, '0')}:59 ·{' '}
                              {formatReplayDuration(activeHourMs, t)}
                            </span>
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono-tabular font-semibold border border-white/15 bg-white/[0.06]"
                            style={{ color: theme.accentHex }}
                          >
                            <Flame className="w-3.5 h-3.5" />
                            <span>
                              {t('replay.hourlyPeakLabel')}: {peakWindowLabel}
                              {peakHour !== null
                                ? ` · ${String(peakHour).padStart(2, '0')}:00 (${formatReplayDuration(peakMs, t)})`
                                : ''}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative pt-3">
                      {/* Reference horizontal guide lines */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-3 bottom-7 flex flex-col justify-between"
                      >
                        <div className="border-t border-dashed border-white/[0.07]" />
                        <div className="border-t border-dashed border-white/[0.07]" />
                        <div className="border-t border-white/[0.12]" />
                      </div>

                      {/* 24-hour bars plot */}
                      <div
                        className="relative h-36 sm:h-44 flex items-end gap-1 sm:gap-1.5"
                        aria-label={t('replay.hourlyChartTitle')}
                      >
                        {summary.patterns.hourlyMs.map((ms, hr) => {
                          const ratio = ms > 0 ? ms / maxHourlyMs : 0;
                          const heightPct = ms > 0 ? Math.max(9, Math.round(ratio * 100)) : 3;
                          const isPeak = peakHour === hr && ms > 0;
                          const isSelected = selectedHour === hr;
                          const isHovered = hoveredHour === hr;
                          const isHighlighted = isSelected || isHovered;
                          return (
                            <button
                              key={hr}
                              type="button"
                              onClick={() =>
                                setSelectedHour((cur) => (cur === hr ? null : hr))
                              }
                              onMouseEnter={() => setHoveredHour(hr)}
                              onMouseLeave={() => setHoveredHour(null)}
                              aria-label={`${String(hr).padStart(2, '0')}:00 · ${formatReplayDuration(ms, t)}`}
                              title={`${String(hr).padStart(2, '0')}:00 · ${formatReplayDuration(ms, t)}`}
                              className="group relative flex-1 h-full flex items-end justify-center focus:outline-none"
                            >
                              <div
                                className="w-full max-w-[26px] rounded-t-md transition-[height,transform,filter,opacity] duration-300 group-hover:brightness-115"
                                style={{
                                  height: `${heightPct}%`,
                                  background: isHighlighted
                                    ? '#FFFFFF'
                                    : isPeak
                                      ? theme.accentHex
                                      : ms > 0
                                        ? theme.barVerticalGradient
                                        : 'rgba(255, 255, 255, 0.06)',
                                  boxShadow:
                                    isHighlighted || isPeak
                                      ? `0 0 14px -2px rgba(${theme.accentStr}, 0.55)`
                                      : undefined,
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>

                      {/* Dedicated Hour Axis Labels separated cleanly below baseline */}
                      <div className="grid grid-cols-24 gap-1 sm:gap-1.5 pt-2">
                        {summary.patterns.hourlyMs.map((_, hr) => {
                          const showLabel = hr % 3 === 0 || hr === 23;
                          return (
                            <span
                              key={`lbl-${hr}`}
                              className={`text-center text-[9px] sm:text-[10px] font-mono-tabular ${
                                selectedHour === hr || hoveredHour === hr
                                  ? 'text-white font-semibold'
                                  : showLabel
                                    ? 'text-zinc-400'
                                    : 'text-transparent select-none'
                              }`}
                            >
                              {showLabel ? String(hr).padStart(2, '0') : '·'}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </>
                );
              })()}
            </section>

            {/* Weekday Rhythm + Activity Heatmap */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div
                data-testid="replay-weekday-card"
                className="lg:col-span-5 rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3"
                style={{ borderColor: theme.cardBorderColor }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {t('replay.weekdayChartTitle')}
                  </h2>
                  {(() => {
                    const wdSeries = summary.patterns.weekdayMs || new Array(7).fill(0);
                    let focusIdx = selectedWeekday;
                    if (focusIdx === null) {
                      let bestIdx = 0;
                      for (let i = 1; i < wdSeries.length; i += 1) {
                        if (wdSeries[i] > wdSeries[bestIdx]) bestIdx = i;
                      }
                      focusIdx = wdSeries[bestIdx] > 0 ? bestIdx : null;
                    }
                    if (focusIdx === null) return null;
                    const wdMs = wdSeries[focusIdx] || 0;
                    const wdPct =
                      totalWeekdayMs > 0 ? Math.round((wdMs / totalWeekdayMs) * 100) : 0;
                    return (
                      <span
                        className="text-[11px] font-mono-tabular"
                        style={{ color: theme.accentHex }}
                      >
                        {weekdayLabels[focusIdx]} · {formatReplayDuration(wdMs, t)} (
                        {t('replay.dayShare', { pct: wdPct })})
                      </span>
                    );
                  })()}
                </div>

                <div className="pt-1">
                  <div className="h-32 flex items-end gap-2 border-b border-white/10 pb-0.5">
                    {(summary.patterns.weekdayMs || new Array(7).fill(0)).map((ms, idx) => {
                      const pct =
                        ms > 0 ? Math.max(10, Math.round((ms / maxWeekdayMs) * 100)) : 5;
                      const activeDay = selectedWeekday === idx;
                      return (
                        <button
                          key={weekdayLabels[idx]}
                          type="button"
                          onClick={() =>
                            setSelectedWeekday((cur) => (cur === idx ? null : idx))
                          }
                          aria-label={`${weekdayLabels[idx]} · ${formatReplayDuration(ms, t)}`}
                          title={`${weekdayLabels[idx]} · ${formatReplayDuration(ms, t)}`}
                          className="flex-1 h-full flex flex-col items-center justify-end focus:outline-none group"
                        >
                          <div
                            className="w-full rounded-t-lg transition-all group-hover:brightness-115"
                            style={{
                              height: `${pct}%`,
                              background: activeDay
                                ? '#FFFFFF'
                                : ms > 0
                                  ? theme.barVerticalGradient
                                  : 'rgba(255, 255, 255, 0.06)',
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-7 gap-2 pt-2">
                    {weekdayLabels.map((lbl, idx) => (
                      <span
                        key={lbl}
                        className={`text-center text-[10px] font-medium ${
                          selectedWeekday === idx ? 'text-white font-semibold' : 'text-zinc-400'
                        }`}
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div
                data-testid="replay-heatmap-card"
                className="lg:col-span-7 rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3 min-w-0"
                style={{ borderColor: theme.cardBorderColor }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                    <Calendar
                      className="w-4 h-4"
                      style={{ color: theme.accentHex }}
                    />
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

                <div
                  className="grid gap-[3px] sm:gap-1 w-full"
                  style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}
                >
                  {heatmapGrid.cells.map((cell) => {
                    const ratio = cell.listenedMs / heatmapGrid.maxMs;
                    const bgColor =
                      cell.listenedMs <= 0
                        ? 'rgba(255, 255, 255, 0.05)'
                        : ratio < 0.25
                          ? `rgba(${theme.primaryStr}, 0.34)`
                          : ratio < 0.55
                            ? `rgba(${theme.primaryStr}, 0.65)`
                            : ratio < 0.8
                              ? `rgba(${theme.accentStr}, 0.82)`
                              : theme.accentHex;
                    return (
                      <button
                        key={cell.dayKey}
                        type="button"
                        onClick={() => setSelectedHeatmapDay(cell)}
                        title={`${cell.dayKey} · ${formatReplayDuration(cell.listenedMs, t)}`}
                        aria-label={`${cell.dayKey} · ${formatReplayDuration(cell.listenedMs, t)}`}
                        className="aspect-square w-full rounded-[3px] transition-transform hover:scale-125"
                        style={{ backgroundColor: bgColor }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
                  <span>{t('replay.heatmapLess')}</span>
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.05]" />
                  <span
                    className="w-2.5 h-2.5 rounded-[2px]"
                    style={{ backgroundColor: `rgba(${theme.primaryStr}, 0.34)` }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-[2px]"
                    style={{ backgroundColor: `rgba(${theme.primaryStr}, 0.65)` }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-[2px]"
                    style={{ backgroundColor: `rgba(${theme.accentStr}, 0.82)` }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-[2px]"
                    style={{ backgroundColor: theme.accentHex }}
                  />
                  <span>{t('replay.heatmapMore')}</span>
                </div>
              </div>
            </div>

            {/* Monthly Evolution */}
            {summary.patterns.monthlySeries && summary.patterns.monthlySeries.length > 1 && (
              <section
                className="rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3"
                style={{ borderColor: theme.cardBorderColor }}
              >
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
                          className="w-full max-w-[44px] rounded-t-lg"
                          style={{
                            height: `${pct}%`,
                            background: theme.barVerticalGradient,
                          }}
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

            {/* Quick-Play Top Tracks + Top Albums */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div
                className="lg:col-span-7 rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3"
                style={{ borderColor: theme.cardBorderColor }}
              >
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
                      className="text-xs font-semibold hover:text-white flex items-center gap-1 transition-colors"
                      style={{ color: theme.accentHex }}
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
                      <div
                        key={item.trackId}
                        style={
                          active
                            ? {
                                backgroundColor: `rgba(${theme.primaryStr}, 0.24)`,
                                borderColor: `rgba(${theme.accentStr}, 0.42)`,
                              }
                            : undefined
                        }
                        className={`w-full min-h-[54px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 transition-colors border ${
                          active
                            ? ''
                            : 'hover:bg-white/[0.06] border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            registerTracks([trackObj], false);
                            playTrack(trackObj.id, [trackObj.id], trackObj, 0, 'VYBE Replay');
                          }}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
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
                        <button
                          type="button"
                          onClick={() => handleAddRankedTrackToQueue(trackObj)}
                          aria-label={t('replay.addToQueueAction')}
                          title={t('replay.addToQueueAction')}
                          className="min-w-[34px] min-h-[34px] rounded-lg bg-white/[0.05] hover:bg-white/15 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-5">
                {summary.topAlbums.length > 0 && (
                  <div
                    className="rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3"
                    style={{ borderColor: theme.cardBorderColor }}
                  >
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
                            <p
                              className="text-[10px] font-mono-tabular mt-0.5"
                              style={{ color: theme.accentHex }}
                            >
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

        {/* Transparently Labeled Recent Spotify Plays */}
        {replayCategory === 'music' && spotifyStatus?.authenticated && recentlyPlayedHistory.length > 0 && (
          <section
            className="rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-3"
            style={{ borderColor: theme.cardBorderColor }}
          >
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
