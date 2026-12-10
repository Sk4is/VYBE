import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Video,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import { fetchPodcastDetailApi } from '../../services/podcastProvider';
import type { PodcastDetailData, PodcastEpisode } from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';

const EPISODES_PAGE_SIZE = 40;

type EpisodeSortMode = 'newest' | 'oldest' | 'unplayed';

function cleanPlainDescription(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function formatReleaseDate(
  ms: number | null | undefined,
  iso: string | null | undefined,
  locale: string
): string {
  const ts = ms && ms > 0 ? ms : iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function PodcastDetailsView() {
  const {
    selectedPodcastId,
    selectedPodcastFeedUrl,
    goBack,
    navigateTo,
    isPodcastFollowed,
    followPodcastShow,
    unfollowPodcastShow,
    isEpisodeSaved,
    savePodcastEpisodeAction,
    unsavePodcastEpisodeAction,
    getEpisodeProgress,
    playPodcastEpisode,
    currentTrack,
    isPlaying,
    togglePlay,
    podcastVideoCache,
    probePodcastEpisodeVideo,
  } = useVybe();
  const { t, language } = useTranslation();

  const [detail, setDetail] = useState<PodcastDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<EpisodeSortMode>('newest');
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [visibleEpisodeCount, setVisibleEpisodeCount] =
    useState(EPISODES_PAGE_SIZE);
  const [descExpanded, setDescExpanded] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [savingEpisodeId, setSavingEpisodeId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleEpisodeCount(EPISODES_PAGE_SIZE);
    setEpisodeFilter('');
  }, [selectedPodcastId, selectedPodcastFeedUrl, sortMode]);

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      if (!selectedPodcastId && !selectedPodcastFeedUrl) {
        setDetail(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPodcastDetailApi({
          podcastId: selectedPodcastId || undefined,
          feedUrl: selectedPodcastFeedUrl || undefined,
          signal,
        });
        setDetail(res);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : t('podcast.feedUnavailableTitle')
        );
      } finally {
        setLoading(false);
      }
    },
    [selectedPodcastId, selectedPodcastFeedUrl, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const show = detail?.show ?? null;
  const followed = show ? isPodcastFollowed(show.id) : false;

  const sortedEpisodes = useMemo(() => {
    const list = [...(detail?.episodes ?? [])];
    if (sortMode === 'oldest') {
      list.sort((a, b) => (a.publishedAt || 0) - (b.publishedAt || 0));
    } else if (sortMode === 'unplayed') {
      list.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
      return list.filter((ep) => {
        const prog = getEpisodeProgress(ep.id);
        return !prog?.completed;
      });
    } else {
      list.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
    }
    return list;
  }, [detail?.episodes, sortMode, getEpisodeProgress]);

  const filteredEpisodes = useMemo(() => {
    const q = episodeFilter.trim().toLowerCase();
    if (!q) return sortedEpisodes;
    return sortedEpisodes.filter(
      (ep) =>
        ep.title.toLowerCase().includes(q) ||
        (ep.description && ep.description.toLowerCase().includes(q))
    );
  }, [sortedEpisodes, episodeFilter]);

  const visibleEpisodes = useMemo(
    () => filteredEpisodes.slice(0, visibleEpisodeCount),
    [filteredEpisodes, visibleEpisodeCount]
  );

  const latestPlayableEpisode = useMemo(() => {
    const eps = detail?.episodes ?? [];
    return (
      eps.find((ep) => ep.playable && Boolean(ep.enclosureUrl)) ?? null
    );
  }, [detail?.episodes]);

  // Verify whether the latest episode or a narrow filtered subset has playable video
  useEffect(() => {
    if (
      latestPlayableEpisode &&
      !latestPlayableEpisode.hasVideo &&
      !podcastVideoCache[latestPlayableEpisode.id]
    ) {
      void probePodcastEpisodeVideo(latestPlayableEpisode);
    }
  }, [latestPlayableEpisode, podcastVideoCache, probePodcastEpisodeVideo]);

  useEffect(() => {
    if (episodeFilter.trim().length === 0) return;
    const narrow = filteredEpisodes
      .filter(
        (ep) =>
          ep.playable &&
          Boolean(ep.enclosureUrl) &&
          !ep.hasVideo &&
          !podcastVideoCache[ep.id]
      )
      .slice(0, 5);
    if (narrow.length === 0 || filteredEpisodes.length > 6) return;
    narrow.forEach((ep) => {
      void probePodcastEpisodeVideo(ep);
    });
  }, [episodeFilter, filteredEpisodes, podcastVideoCache, probePodcastEpisodeVideo]);

  const showDescription = useMemo(
    () => cleanPlainDescription(show?.description),
    [show?.description]
  );

  const handleToggleFollow = async () => {
    if (!show || followBusy) return;
    setFollowBusy(true);
    try {
      if (followed) {
        await unfollowPodcastShow(show.id);
      } else {
        await followPodcastShow(show);
      }
    } finally {
      setFollowBusy(false);
    }
  };

  const handleToggleSaveEpisode = async (ep: PodcastEpisode) => {
    if (savingEpisodeId === ep.id) return;
    setSavingEpisodeId(ep.id);
    try {
      if (isEpisodeSaved(ep.id)) {
        await unsavePodcastEpisodeAction(ep.id);
      } else {
        await savePodcastEpisodeAction(ep);
      }
    } finally {
      setSavingEpisodeId(null);
    }
  };

  const handlePlayOrToggleEpisode = (ep: PodcastEpisode) => {
    if (!ep.playable || !ep.enclosureUrl) return;
    if (currentTrack?.id === ep.id) {
      togglePlay();
      return;
    }
    void playPodcastEpisode(ep, sortedEpisodes, true);
  };

  if (loading && !detail) {
    return (
      <div className="w-full h-full min-h-0 overflow-y-auto overscroll-y-contain vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(9rem,calc(env(safe-area-inset-bottom,0px)+8.5rem))] sm:pb-[max(12.5rem,calc(env(safe-area-inset-bottom,0px)+12rem),20vh)] space-y-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="h-9 w-24 rounded-xl bg-white/[0.08] animate-pulse" />
          <div className="rounded-3xl vybe-glass-subtle p-6 flex flex-col sm:flex-row gap-6">
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl bg-white/[0.08] animate-pulse shrink-0" />
            <div className="flex-1 space-y-3">
              <div className="h-4 w-28 rounded bg-white/[0.08] animate-pulse" />
              <div className="h-8 w-3/4 rounded bg-white/[0.08] animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-white/[0.08] animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!show) {
    return (
      <div className="w-full h-full min-h-0 overflow-y-auto overscroll-y-contain vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(9rem,calc(env(safe-area-inset-bottom,0px)+8.5rem))] sm:pb-[max(12.5rem,calc(env(safe-area-inset-bottom,0px)+12rem),20vh)]">
        <div className="max-w-3xl mx-auto space-y-4">
          <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('nav.back')}</span>
          </button>

          <div className="rounded-3xl vybe-glass-subtle p-8 text-center space-y-4">
            <Radio className="w-10 h-10 text-zinc-400 mx-auto" />
            <h1 className="font-display text-lg font-semibold text-white">
              {error || t('podcast.feedUnavailableTitle')}
            </h1>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('common.retry')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('podcasts')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-medium hover:bg-white/15 transition-colors"
              >
                <span>{t('podcast.discoverCta')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const metaLine = [
    show.categories?.slice(0, 2).join(', '),
    show.language ? show.language.toUpperCase() : '',
    t('podcast.episodesCount', {
      count: detail?.episodes.length || show.episodeCount || 0,
    }),
  ]
    .filter(Boolean)
    .join(' · ');

  const safeFeedHref =
    show.feedUrl && /^https?:\/\//i.test(show.feedUrl)
      ? show.feedUrl
      : null;

  return (
    <div
      data-testid="podcast-details-view"
      className="w-full h-full min-h-0 overflow-y-auto overscroll-y-contain vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(9rem,calc(env(safe-area-inset-bottom,0px)+8.5rem))] sm:pb-[max(12.5rem,calc(env(safe-area-inset-bottom,0px)+12rem),20vh)]"
    >
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={goBack}
            className="min-h-[40px] inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('nav.back')}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadDetail()}
            disabled={loading}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('common.refresh')}</span>
          </button>
        </div>

        {/* Show Hero */}
        <section className="rounded-3xl vybe-glass-subtle p-5 sm:p-7 flex flex-col sm:flex-row gap-6 items-start">
          <div className="w-36 h-36 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-white/[0.06] ring-1 ring-white/15 shadow-2xl shrink-0 mx-auto sm:mx-0">
            {show.artwork ? (
              <ArtworkImage
                src={show.artwork}
                alt={show.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Radio className="w-12 h-12 text-zinc-400" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-3 text-center sm:text-left">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
              {t('podcast.badge')}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight break-words">
              {show.title}
            </h1>
            <p className="text-sm font-medium text-zinc-200 truncate">
              {show.publisher || t('podcast.badge')}
            </p>
            {metaLine && (
              <p className="text-xs text-zinc-400">{metaLine}</p>
            )}

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
              {latestPlayableEpisode && (
                <>
                  <button
                    type="button"
                    data-testid="podcast-play-latest-btn"
                    onClick={() => handlePlayOrToggleEpisode(latestPlayableEpisode)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
                  >
                    {currentTrack?.id === latestPlayableEpisode.id && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    <span>{t('podcast.playLatest')}</span>
                  </button>

                  {(latestPlayableEpisode.hasVideo ||
                    podcastVideoCache[latestPlayableEpisode.id]
                      ?.hasPlayableVideo) && (
                    <button
                      type="button"
                      data-testid="podcast-watch-latest-video-btn"
                      onClick={() =>
                        void playPodcastEpisode(
                          latestPlayableEpisode,
                          sortedEpisodes,
                          true,
                          { startInVideo: true }
                        )
                      }
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] border border-white/15 text-white hover:bg-white/[0.15] text-xs font-semibold transition-colors"
                    >
                      <Video className="w-4 h-4" />
                      <span>{t('podcast.watchVideo')}</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                data-testid="podcast-follow-btn"
                onClick={() => void handleToggleFollow()}
                disabled={followBusy}
                className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                  followed
                    ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-100 hover:bg-emerald-500/30'
                    : 'bg-white/[0.08] border-white/15 text-white hover:bg-white/[0.15]'
                }`}
              >
                {followed ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{t('podcast.following')}</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>{t('podcast.follow')}</span>
                  </>
                )}
              </button>

              {safeFeedHref && (
                <a
                  href={safeFeedHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-200 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('podcast.openFeed')}</span>
                </a>
              )}
            </div>
          </div>
        </section>

        {/* Show Description */}
        {showDescription && (
          <section className="rounded-2xl vybe-glass-subtle p-4 sm:p-5 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
              {t('podcast.aboutShow')}
            </h2>
            <p
              className={`text-sm text-zinc-200 leading-relaxed whitespace-pre-line ${
                descExpanded ? '' : 'line-clamp-3'
              }`}
            >
              {showDescription}
            </p>
            {showDescription.length > 220 && (
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
              >
                <span>
                  {descExpanded
                    ? t('podcast.showLessDesc')
                    : t('podcast.showMoreDesc')}
                </span>
                {descExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </section>
        )}

        {/* Feed Notice if RSS parsing fell back or failed */}
        {detail?.feedUnavailableReason && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-400/25 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-100">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>{detail.feedUnavailableReason}</span>
          </div>
        )}

        {/* Episodes Header, Filter & Sort */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-white">
              {t('podcast.episodesHeading')}
              <span className="ml-2 text-xs font-normal text-zinc-400 tabular-nums">
                ({filteredEpisodes.length})
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder={t('podcast.episodesFilterPlaceholder')}
                  className="min-h-[38px] w-48 sm:w-56 pl-8 pr-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(
                  [
                    { id: 'newest', label: t('podcast.sortNewest') },
                    { id: 'oldest', label: t('podcast.sortOldest') },
                    { id: 'unplayed', label: t('podcast.sortUnplayed') },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSortMode(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      sortMode === tab.id
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredEpisodes.length === 0 ? (
            <div className="rounded-2xl vybe-glass-subtle p-6 text-center text-sm text-zinc-400">
              {t('podcast.feedUnavailableTitle')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleEpisodes.map((ep) => {
                const isActive = currentTrack?.id === ep.id;
                const activePlaying = isActive && isPlaying;
                const saved = isEpisodeSaved(ep.id);
                const progress = getEpisodeProgress(ep.id);
                const durSec = progress?.durationSec || ep.durationSec || 0;
                const posSec = progress?.positionSec || 0;
                const hasResume = posSec > 5 && !progress?.completed;
                const pct =
                  progress?.completed
                    ? 100
                    : durSec > 0 && posSec > 0
                      ? Math.min(99, Math.round((posSec / durSec) * 100))
                      : 0;
                const remainingSec =
                  durSec > 0 && posSec > 0 && !progress?.completed
                    ? Math.max(0, Math.round(durSec - posSec))
                    : 0;
                const relDate = formatReleaseDate(
                  ep.publishedAt,
                  ep.releaseDateIso,
                  language
                );
                const epDesc = cleanPlainDescription(ep.description);
                const playable = ep.playable && Boolean(ep.enclosureUrl);

                return (
                  <article
                    key={ep.id}
                    data-testid={`podcast-episode-row-${ep.id}`}
                    className={`rounded-2xl vybe-glass-subtle p-3.5 sm:p-4 flex flex-col sm:flex-row gap-3.5 items-start transition-colors ${
                      isActive
                        ? 'ring-1 ring-white/30 bg-white/[0.1]'
                        : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0 w-full">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-white/[0.06] shrink-0">
                        {ep.artwork || show.artwork ? (
                          <ArtworkImage
                            src={ep.artwork || show.artwork}
                            alt={ep.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Radio className="w-6 h-6 text-zinc-400" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-sm font-semibold text-white leading-snug">
                          {ep.title}
                        </h3>

                        <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                          {relDate && <span>{relDate}</span>}
                          {relDate && ep.durationSec > 0 && <span>·</span>}
                          {ep.durationSec > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatTime(ep.durationSec)}
                            </span>
                          )}
                          {ep.hasVideo && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-zinc-200">
                                <Video className="w-3 h-3" />
                                {t('podcast.modeVideo')}
                              </span>
                            </>
                          )}
                          {progress?.completed && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-300 font-medium">
                                {t('podcast.completed')}
                              </span>
                            </>
                          )}
                          {hasResume && (
                            <>
                              <span>·</span>
                              <span className="text-zinc-200">
                                {t('podcast.continueFrom', {
                                  time: formatTime(posSec),
                                })}
                              </span>
                            </>
                          )}
                          {!progress?.completed && remainingSec > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-zinc-400">
                                {t('podcast.timeLeft', {
                                  time: formatTime(remainingSec),
                                })}
                              </span>
                            </>
                          )}
                        </p>

                        {epDesc && (
                          <p className="text-xs text-zinc-300/85 line-clamp-2 leading-relaxed">
                            {epDesc}
                          </p>
                        )}

                        {pct > 0 && (
                          <div className="pt-1 flex items-center gap-2 max-w-xs">
                            <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  progress?.completed
                                    ? 'bg-emerald-400'
                                    : 'bg-white'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0">
                              {progress?.completed
                                ? t('podcast.completed')
                                : t('podcast.percentPlayed', { pct })}
                            </span>
                          </div>
                        )}

                        {!playable && (
                          <p className="text-[11px] text-amber-300/90 flex items-center gap-1 pt-0.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('podcast.unavailableBadge')}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                      {playable &&
                        (podcastVideoCache[ep.id]
                          ? podcastVideoCache[ep.id].hasPlayableVideo
                          : Boolean(ep.hasVideo)) && (
                        <button
                          type="button"
                          onClick={() =>
                            void playPodcastEpisode(ep, sortedEpisodes, true, {
                              startInVideo: true,
                            })
                          }
                          aria-label={t('podcast.watchVideo')}
                          title={t('podcast.watchVideo')}
                          className="min-h-[44px] px-3 rounded-xl border bg-white/[0.06] border-white/10 text-zinc-200 hover:text-white hover:bg-white/[0.14] inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>{t('podcast.findVideo')}</span>
                        </button>
                      )}

                      {(hasResume || progress?.completed) && playable && (
                        <button
                          type="button"
                          onClick={() =>
                            void playPodcastEpisode(ep, sortedEpisodes, false)
                          }
                          aria-label={
                            progress?.completed
                              ? t('podcast.listenAgain')
                              : t('podcast.startFromBeginning')
                          }
                          title={
                            progress?.completed
                              ? t('podcast.listenAgain')
                              : t('podcast.startFromBeginning')
                          }
                          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border bg-white/[0.06] border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.12] flex items-center justify-center transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleToggleSaveEpisode(ep)}
                        disabled={savingEpisodeId === ep.id}
                        aria-label={
                          saved
                            ? t('podcast.savedEpisode')
                            : t('podcast.saveEpisode')
                        }
                        title={
                          saved
                            ? t('podcast.savedEpisode')
                            : t('podcast.saveEpisode')
                        }
                        className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-colors ${
                          saved
                            ? 'bg-white/15 border-white/25 text-white'
                            : 'bg-white/[0.06] border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.12]'
                        }`}
                      >
                        {saved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!playable}
                        onClick={() => handlePlayOrToggleEpisode(ep)}
                        aria-label={
                          activePlaying
                            ? t('common.pause')
                            : hasResume
                              ? t('podcast.resumeEpisode')
                              : t('podcast.playEpisode')
                        }
                        className={`min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                          !playable
                            ? 'bg-white/[0.05] text-zinc-500 cursor-not-allowed'
                            : activePlaying
                              ? 'bg-white text-zinc-950'
                              : 'bg-white/15 hover:bg-white text-white hover:text-zinc-950'
                        }`}
                      >
                        {activePlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                        <span>
                          {activePlaying
                            ? t('common.pause')
                            : hasResume
                              ? t('podcast.resumeEpisode')
                              : t('common.play')}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {filteredEpisodes.length > visibleEpisodes.length && (
                <div className="flex justify-center pt-3">
                  <button
                    type="button"
                    data-testid="podcast-load-more-episodes"
                    onClick={() =>
                      setVisibleEpisodeCount((c) => c + EPISODES_PAGE_SIZE)
                    }
                    className="min-h-[44px] px-5 py-2.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-white transition-colors tabular-nums"
                  >
                    {t('podcast.showMoreEpisodes', {
                      count: filteredEpisodes.length - visibleEpisodes.length,
                    })}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
