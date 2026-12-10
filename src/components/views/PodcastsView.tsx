import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Clock,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  Check,
  Radio,
  RotateCcw,
  Search as SearchIcon,
  Video,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import {
  discoverPodcastsApi,
  inspectPodcastByRssApi,
  searchPodcastsApi,
} from '../../services/podcastProvider';
import type {
  PodcastEpisode,
  PodcastSearchResponse,
  PodcastShowSummary,
} from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';

type PodcastSearchTab = 'all' | 'shows' | 'episodes';

const DISCOVER_CATEGORIES = [
  { id: 'all', labelKey: 'podcasts.categoryAll' as const },
  { id: 'technology', labelKey: 'podcasts.categoryTechnology' as const },
  { id: 'science', labelKey: 'podcasts.categoryScience' as const },
  { id: 'culture', labelKey: 'podcasts.categoryCulture' as const },
  { id: 'comedy', labelKey: 'podcasts.categoryComedy' as const },
  { id: 'business', labelKey: 'podcasts.categoryBusiness' as const },
  { id: 'history', labelKey: 'podcasts.categoryHistory' as const },
  { id: 'news', labelKey: 'podcasts.categoryNews' as const },
];

export function PodcastsView() {
  const {
    podcastSearchQuery,
    setPodcastSearchQuery,
    requestedPodcastSection,
    setRequestedPodcastSection,
    podcastLibrary,
    podcastLibraryLoading,
    refreshPodcastLibrary,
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
    navigateTo,
    settings,
    podcastVideoCache,
    probePodcastEpisodeVideo,
  } = useVybe();
  const { t, language } = useTranslation();

  const [filter, setFilter] = useState<PodcastSearchTab>('all');
  const [searchResults, setSearchResults] =
    useState<PodcastSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const [discoverCategory, setDiscoverCategory] = useState('all');
  const [discoverShows, setDiscoverShows] = useState<PodcastShowSummary[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  const [rssOpen, setRssOpen] = useState(false);
  const [rssUrl, setRssUrl] = useState('');
  const [rssLoading, setRssLoading] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const latestSearchIdRef = useRef(0);
  const q = podcastSearchQuery.trim();

  useEffect(() => {
    void refreshPodcastLibrary();
  }, [refreshPodcastLibrary]);

  useEffect(() => {
    if (!requestedPodcastSection || q) return;
    const idMap: Record<'following' | 'saved' | 'discover', string> = {
      following: 'podcasts-followed-section',
      saved: 'podcasts-saved-section',
      discover: 'podcasts-discover-section',
    };
    const targetId = idMap[requestedPodcastSection];
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setRequestedPodcastSection(null);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [requestedPodcastSection, q, setRequestedPodcastSection]);

  // Dedicated podcast-only search
  useEffect(() => {
    if (!q) {
      latestSearchIdRef.current += 1;
      setSearching(false);
      setSearchError(null);
      setSearchResults(null);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await searchPodcastsApi(q, {
          type: filter,
          limit: 18,
          offset: 0,
          signal: controller.signal,
        });
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        setSearchResults(res);
      } catch (err) {
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        setSearchError(
          err instanceof Error ? err.message : t('podcasts.searchErrorTitle')
        );
      } finally {
        if (!controller.signal.aborted && latestSearchIdRef.current === searchId) {
          setSearching(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, filter, retryCounter, t]);

  // Verify video support on top 3 episode search hits using cached lookup
  useEffect(() => {
    const topEpisodes = (searchResults?.episodes || [])
      .filter((ep) => ep.playable && !ep.hasVideo && !podcastVideoCache[ep.id])
      .slice(0, 3);
    if (topEpisodes.length === 0) return;
    topEpisodes.forEach((ep) => {
      void probePodcastEpisodeVideo(ep);
    });
  }, [searchResults?.episodes, podcastVideoCache, probePodcastEpisodeVideo]);

  const loadDiscover = useCallback(
    async (category: string, signal?: AbortSignal) => {
      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const res = await discoverPodcastsApi({
          category,
          limit: 12,
          signal,
        });
        if (signal?.aborted) return;
        setDiscoverShows(res.shows);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setDiscoverError(
          err instanceof Error ? err.message : t('podcasts.searchErrorTitle')
        );
      } finally {
        if (!signal?.aborted) setDiscoverLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDiscover(discoverCategory, controller.signal);
    return () => controller.abort();
  }, [discoverCategory, loadDiscover]);

  const handleLoadMore = async () => {
    if (!q || !searchResults || loadingMore) return;
    const nextOffset =
      searchResults.nextOffset ??
      Math.max(searchResults.shows.length, searchResults.episodes.length);
    setLoadingMore(true);
    try {
      const more = await searchPodcastsApi(q, {
        type: filter,
        limit: 18,
        offset: nextOffset,
      });
      setSearchResults((prev) => {
        if (!prev) return more;
        const showIds = new Set(prev.shows.map((s) => s.id));
        const epIds = new Set(prev.episodes.map((e) => e.id));
        return {
          ...more,
          shows: [
            ...prev.shows,
            ...more.shows.filter((s) => !showIds.has(s.id)),
          ],
          episodes: [
            ...prev.episodes,
            ...more.episodes.filter((e) => !epIds.has(e.id)),
          ],
        };
      });
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : t('podcasts.searchErrorTitle')
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleImportRssFeed = async () => {
    const clean = rssUrl.trim();
    if (!/^https?:\/\/\S+/i.test(clean)) {
      setRssError(t('podcast.addRssInvalid'));
      return;
    }
    setRssLoading(true);
    setRssError(null);
    try {
      const res = await inspectPodcastByRssApi(clean);
      setRssOpen(false);
      setRssUrl('');
      navigateTo('podcast', {
        podcastId: res.show.id,
        podcastFeedUrl: res.show.feedUrl || clean,
      });
    } catch (err) {
      setRssError(
        err instanceof Error ? err.message : t('podcast.addRssInvalid')
      );
    } finally {
      setRssLoading(false);
    }
  };

  const formatReleaseShort = (ms?: number | null) => {
    if (!ms || ms <= 0) return '';
    try {
      return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-US', {
        month: 'short',
        day: 'numeric',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  };

  const showShowsSection =
    (filter === 'all' || filter === 'shows') &&
    (searchResults?.shows.length ?? 0) > 0;
  const showEpisodesSection =
    (filter === 'all' || filter === 'episodes') &&
    (searchResults?.episodes.length ?? 0) > 0;
  const hasAnySearchResults = showShowsSection || showEpisodesSection;
  const canLoadMore = Boolean(
    searchResults &&
      ((filter === 'shows' && searchResults.hasMoreShows) ||
        (filter === 'episodes' && searchResults.hasMoreEpisodes) ||
        (filter === 'all' &&
          (searchResults.hasMoreShows || searchResults.hasMoreEpisodes)))
  );

  const continueItems = useMemo(
    () => podcastLibrary.continueListening,
    [podcastLibrary.continueListening]
  );

  const renderShowCard = (show: PodcastShowSummary) => {
    const followed = isPodcastFollowed(show.id);
    const metaParts = [
      show.publisher,
      show.categories?.[0],
      show.episodeCount && show.episodeCount > 0
        ? t('podcast.episodesCount', { count: show.episodeCount })
        : '',
    ].filter(Boolean);

    return (
      <div
        key={show.id}
        onClick={() =>
          navigateTo('podcast', {
            podcastId: show.id,
            podcastFeedUrl: show.feedUrl,
          })
        }
        className="group text-left vybe-glass-subtle hover:bg-white/[0.09] rounded-2xl p-3 cursor-pointer transition-colors flex flex-col justify-between gap-2.5 border border-white/10"
      >
        <div>
          <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900 flex items-center justify-center">
            {show.artwork ? (
              <ArtworkImage
                src={show.artwork}
                alt={show.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <Radio className="w-7 h-7 text-zinc-500" />
            )}
          </div>
          <p className="text-xs sm:text-sm font-semibold text-white truncate">
            {show.title}
          </p>
          <p className="text-[11px] text-zinc-400 truncate mt-0.5 tabular-nums">
            {metaParts.join(' · ') || t('podcast.badge')}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (followed) {
              void unfollowPodcastShow(show.id);
            } else {
              void followPodcastShow(show);
            }
          }}
          className={`w-full min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            followed
              ? 'bg-emerald-500/18 border border-emerald-400/30 text-emerald-100 hover:bg-emerald-500/28'
              : 'bg-white/[0.08] hover:bg-white/15 text-zinc-100'
          }`}
        >
          {followed ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>{t('podcast.following')}</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>{t('podcast.follow')}</span>
            </>
          )}
        </button>
      </div>
    );
  };

  return (
    <motion.div
      data-testid="podcasts-hub-view"
      initial={settings.reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26 }}
      className="w-full h-full min-h-0 overflow-y-auto overscroll-y-contain vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(9rem,calc(env(safe-area-inset-bottom,0px)+8.5rem))] sm:pb-[max(12.5rem,calc(env(safe-area-inset-bottom,0px)+12rem),20vh)]"
    >
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Dedicated Podcast Header & Search */}
        <section className="rounded-3xl bg-white/[0.04] backdrop-blur-2xl border border-white/[0.10] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)] p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance">
                {t('podcasts.hubTitle')}
              </h1>
              <p className="text-xs text-zinc-300/85 mt-0.5">
                {t('podcasts.hubSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRssOpen((v) => !v);
                  setRssError(null);
                }}
                aria-expanded={rssOpen}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/12 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{t('podcast.addRssToggle')}</span>
              </button>
            </div>
          </div>

          {/* Podcast-only search bar + type segmented tabs */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <SearchIcon className="w-4 h-4 text-zinc-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                data-testid="podcasts-search-input"
                value={podcastSearchQuery}
                onChange={(e) => setPodcastSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && podcastSearchQuery) {
                    setPodcastSearchQuery('');
                  }
                }}
                placeholder={t('podcasts.searchPlaceholder')}
                aria-label={t('podcasts.searchInputAria')}
                className="w-full min-h-[46px] pl-11 pr-16 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.11] border border-white/15 focus:border-white/35 text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none transition-colors"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searching && (
                  <Loader2
                    aria-label={t('podcasts.searching')}
                    className="w-4 h-4 text-zinc-200 animate-spin"
                  />
                )}
                {podcastSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setPodcastSearchQuery('');
                      inputRef.current?.focus();
                    }}
                    aria-label={t('search.clearQuery')}
                    className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/15 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div
              role="tablist"
              aria-label={t('search.filterAria')}
              className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/10 shrink-0 self-start md:self-auto"
            >
              {(
                [
                  { id: 'all', label: t('podcasts.filterAll') },
                  { id: 'shows', label: t('podcasts.filterShows') },
                  { id: 'episodes', label: t('podcasts.filterEpisodes') },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {rssOpen && (
            <div className="rounded-2xl bg-black/25 border border-white/12 p-3.5 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={rssUrl}
                  onChange={(e) => setRssUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleImportRssFeed();
                    }
                  }}
                  placeholder={t('podcast.addRssPlaceholder')}
                  aria-label={t('podcast.addRssToggle')}
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-black/40 border border-white/15 text-sm sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                />
                <button
                  type="button"
                  disabled={rssLoading || !rssUrl.trim()}
                  onClick={() => void handleImportRssFeed()}
                  className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  {rssLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t('podcast.addRssSubmit')}</span>
                </button>
              </div>
              {rssError && <p className="text-xs text-amber-300">{rssError}</p>}
            </div>
          )}
        </section>

        {/* Search Error State */}
        {q && searchError && (
          <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">
                  {t('podcasts.searchErrorTitle')}
                </p>
                <p className="mt-0.5 text-amber-100/90">{searchError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRetryCounter((c) => c + 1)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium transition-colors"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {/* Active Podcast Search Results */}
        {q && searching && !searchResults && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-56 rounded-2xl vybe-glass-subtle animate-pulse"
              />
            ))}
          </div>
        )}

        {q && searchResults && (
          <div className="space-y-7">
            {showShowsSection && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('podcasts.showsHeading')}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {searchResults.shows.map(renderShowCard)}
                </div>
              </section>
            )}

            {showEpisodesSection && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('podcasts.episodesHeading')}
                </h2>
                <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                  {searchResults.episodes.map((ep) => {
                    const isActive = currentTrack?.id === ep.id;
                    const activePlaying = isActive && isPlaying;
                    const saved = isEpisodeSaved(ep.id);
                    const prog = getEpisodeProgress(ep.id);
                    const playable = ep.playable && Boolean(ep.enclosureUrl);
                    const dateStr = formatReleaseShort(ep.publishedAt);
                    const hasResume =
                      Boolean(prog) &&
                      !prog!.completed &&
                      prog!.positionSec > 5;

                    return (
                      <div
                        key={ep.id}
                        onClick={() => {
                          if (!playable) return;
                          if (isActive) togglePlay();
                          else
                            void playPodcastEpisode(
                              ep,
                              searchResults.episodes,
                              true
                            );
                        }}
                        className={`group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-3 transition-colors ${
                          playable
                            ? 'cursor-pointer'
                            : 'opacity-60 cursor-not-allowed'
                        } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-900 flex items-center justify-center">
                            {ep.artwork ? (
                              <ArtworkImage
                                src={ep.artwork}
                                alt={ep.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Radio className="w-5 h-5 text-zinc-400" />
                            )}
                            {playable && (
                              <div
                                className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                  isActive
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                {activePlaying ? (
                                  <Pause className="w-4 h-4 text-white fill-white" />
                                ) : (
                                  <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                )}
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-medium text-white truncate">
                              {ep.title}
                            </p>
                            <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateTo('podcast', {
                                    podcastId: ep.podcastId,
                                    podcastFeedUrl: ep.feedUrl,
                                  });
                                }}
                                className="hover:text-white truncate max-w-[220px] text-left"
                              >
                                {ep.podcastTitle}
                              </button>
                              {dateStr && (
                                <>
                                  <span>·</span>
                                  <span>{dateStr}</span>
                                </>
                              )}
                              {ep.durationSec > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{formatTime(ep.durationSec)}</span>
                                </>
                              )}
                              {ep.hasVideo && (
                                <>
                                  <span>·</span>
                                  <span className="text-zinc-200 inline-flex items-center gap-1">
                                    <Video className="w-3 h-3" />
                                    {t('podcast.modeVideo')}
                                  </span>
                                </>
                              )}
                              {prog?.completed && (
                                <>
                                  <span>·</span>
                                  <span className="text-emerald-300">
                                    {t('podcast.completed')}
                                  </span>
                                </>
                              )}
                              {hasResume && (
                                <>
                                  <span>·</span>
                                  <span className="text-zinc-200">
                                    {t('podcast.continueFrom', {
                                      time: formatTime(prog!.positionSec),
                                    })}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0 self-end sm:self-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {playable &&
                            (podcastVideoCache[ep.id]
                              ? podcastVideoCache[ep.id].hasPlayableVideo
                              : Boolean(ep.hasVideo)) && (
                            <button
                              type="button"
                              onClick={() =>
                                void playPodcastEpisode(
                                  ep,
                                  searchResults.episodes,
                                  true,
                                  { startInVideo: true }
                                )
                              }
                              aria-label={t('podcast.watchVideo')}
                              title={t('podcast.watchVideo')}
                              className="min-h-[38px] px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/15 text-xs text-zinc-100 inline-flex items-center gap-1 transition-colors"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">
                                {t('podcast.findVideo')}
                              </span>
                            </button>
                          )}

                          {hasResume && playable && (
                            <button
                              type="button"
                              onClick={() =>
                                void playPodcastEpisode(
                                  ep,
                                  searchResults.episodes,
                                  false
                                )
                              }
                              title={t('podcast.startFromBeginning')}
                              aria-label={t('podcast.startFromBeginning')}
                              className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              saved
                                ? void unsavePodcastEpisodeAction(ep.id)
                                : void savePodcastEpisodeAction(ep)
                            }
                            aria-label={
                              saved
                                ? t('podcast.savedEpisode')
                                : t('podcast.saveEpisode')
                            }
                            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                          >
                            {saved ? (
                              <BookmarkCheck className="w-4 h-4 vybe-adaptive-text" />
                            ) : (
                              <Bookmark className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {!searching && !hasAnySearchResults && !searchError && (
              <div className="vybe-glass-subtle rounded-3xl py-14 px-6 text-center text-zinc-400 space-y-2">
                <Radio className="w-8 h-8 mx-auto opacity-55" />
                <p className="text-base font-medium text-zinc-100">
                  {t('podcasts.noResultsTitle', { query: q })}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {t('podcasts.noResultsBody')}
                </p>
              </div>
            )}

            {canLoadMore && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  disabled={loadingMore}
                  className="min-h-[42px] px-5 py-2.5 rounded-xl text-xs font-medium text-white vybe-glass-subtle hover:bg-white/15 disabled:opacity-50 transition-colors"
                >
                  {loadingMore
                    ? t('search.loadingMore')
                    : t('podcasts.loadMore')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Podcasts Home Sections (shown when not filtering search results) */}
        {!q && (
          <div className="space-y-7">
            {/* 1. Continue Listening */}
            {continueItems.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('podcast.continueListening')}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {continueItems.map((prog) => {
                    const ep: PodcastEpisode = {
                      id: prog.episodeId,
                      podcastId: prog.podcastId,
                      podcastTitle: prog.podcastTitle,
                      publisher: prog.podcastTitle,
                      feedUrl: prog.feedUrl,
                      guid: prog.episodeId,
                      title: prog.episodeTitle,
                      description: '',
                      artwork: prog.artwork,
                      enclosureUrl: prog.enclosureUrl,
                      durationSec: prog.durationSec,
                      publishedAt: prog.lastPlayedAt,
                      playable: Boolean(prog.enclosureUrl),
                    };
                    const active = currentTrack?.id === ep.id;
                    const activePlaying = active && isPlaying;
                    const pct = Math.min(99, Math.max(3, prog.completionPct));
                    return (
                      <div
                        key={prog.episodeId}
                        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                          active
                            ? 'vybe-adaptive-subtle'
                            : 'vybe-glass-subtle border-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-xl overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                            {prog.artwork ? (
                              <ArtworkImage
                                src={prog.artwork}
                                alt={prog.episodeTitle}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Radio className="w-6 h-6 text-zinc-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-semibold text-white line-clamp-1">
                              {prog.episodeTitle}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                navigateTo('podcast', {
                                  podcastId: prog.podcastId,
                                  podcastFeedUrl: prog.feedUrl,
                                })
                              }
                              className="text-xs text-zinc-400 hover:text-white truncate block max-w-full text-left"
                            >
                              {prog.podcastTitle}
                            </button>
                            <p className="text-[11px] text-zinc-300 tabular-nums flex items-center gap-1.5">
                              <Clock className="w-3 h-3 text-zinc-400" />
                              <span>
                                {t('podcast.continueFrom', {
                                  time: formatTime(prog.positionSec),
                                })}
                              </span>
                              {prog.durationSec > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-zinc-400">
                                    {formatTime(prog.durationSec)}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: 'var(--vybe-accent-text)',
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              active
                                ? togglePlay()
                                : void playPodcastEpisode(ep, undefined, true)
                            }
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            {activePlaying ? (
                              <Pause className="w-3.5 h-3.5 fill-current" />
                            ) : (
                              <Play className="w-3.5 h-3.5 fill-current" />
                            )}
                            <span>
                              {activePlaying
                                ? t('common.pause')
                                : t('podcast.resumeEpisode')}
                            </span>
                          </button>

                          {podcastVideoCache[ep.id]?.hasPlayableVideo && (
                            <button
                              type="button"
                              onClick={() =>
                                void playPodcastEpisode(ep, undefined, true, {
                                  startInVideo: true,
                                })
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>{t('podcast.findVideo')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void playPodcastEpisode(ep, undefined, false)
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('podcast.startFromBeginning')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. Followed Shows */}
            {podcastLibrary.followed.length > 0 && (
              <section id="podcasts-followed-section" className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('podcast.followedShows')}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {podcastLibrary.followed.map((show) => (
                    <div
                      key={show.podcastId}
                      onClick={() =>
                        navigateTo('podcast', {
                          podcastId: show.podcastId,
                          podcastFeedUrl: show.feedUrl,
                        })
                      }
                      className="group vybe-glass-subtle hover:bg-white/[0.09] rounded-2xl p-3 cursor-pointer transition-colors flex flex-col justify-between gap-2 border border-white/10"
                    >
                      <div>
                        <div className="aspect-square rounded-xl overflow-hidden mb-2 bg-zinc-900 flex items-center justify-center">
                          {show.artwork ? (
                            <ArtworkImage
                              src={show.artwork}
                              alt={show.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <Radio className="w-7 h-7 text-zinc-400" />
                          )}
                        </div>
                        <p className="text-xs font-semibold text-white truncate">
                          {show.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {show.publisher}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void unfollowPodcastShow(show.podcastId);
                        }}
                        className="w-full min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/15 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors"
                      >
                        {t('podcast.unfollow')}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Saved Episodes */}
            {podcastLibrary.savedEpisodes.length > 0 && (
              <section id="podcasts-saved-section" className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('podcast.savedEpisodes')}
                </h2>
                <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                  {podcastLibrary.savedEpisodes.slice(0, 8).map((epRow) => {
                    const ep: PodcastEpisode = {
                      id: epRow.episodeId,
                      podcastId: epRow.podcastId,
                      podcastTitle: epRow.podcastTitle,
                      publisher: epRow.publisher,
                      feedUrl: epRow.feedUrl,
                      guid: epRow.episodeId,
                      title: epRow.title,
                      description: epRow.description,
                      artwork: epRow.artwork,
                      enclosureUrl: epRow.enclosureUrl,
                      durationSec: epRow.durationSec,
                      publishedAt: epRow.publishedAt,
                      playable: Boolean(epRow.enclosureUrl),
                    };
                    const active = currentTrack?.id === ep.id;
                    const prog = getEpisodeProgress(ep.id);
                    const hasResume =
                      Boolean(prog) &&
                      !prog!.completed &&
                      prog!.positionSec > 5;
                    return (
                      <div
                        key={epRow.episodeId}
                        onClick={() =>
                          active
                            ? togglePlay()
                            : void playPodcastEpisode(ep, undefined, true)
                        }
                        className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                          active ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                            {ep.artwork ? (
                              <ArtworkImage
                                src={ep.artwork}
                                alt={ep.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Radio className="w-5 h-5 text-zinc-400" />
                            )}
                            <div
                              className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                active
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="w-4 h-4 text-white fill-white" />
                              ) : (
                                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-white truncate">
                              {ep.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate tabular-nums">
                              {ep.podcastTitle}
                              {ep.durationSec > 0
                                ? ` · ${formatTime(ep.durationSec)}`
                                : ''}
                              {hasResume
                                ? ` · ${t('podcast.continueFrom', {
                                    time: formatTime(prog!.positionSec),
                                  })}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {ep.playable &&
                            podcastVideoCache[ep.id]?.hasPlayableVideo && (
                            <button
                              type="button"
                              onClick={() =>
                                void playPodcastEpisode(ep, undefined, true, {
                                  startInVideo: true,
                                })
                              }
                              aria-label={t('podcast.watchVideo')}
                              title={t('podcast.watchVideo')}
                              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                            >
                              <Video className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void unsavePodcastEpisodeAction(ep.id)
                            }
                            aria-label={t('podcast.savedEpisode')}
                            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center vybe-adaptive-text hover:bg-white/10 shrink-0"
                          >
                            <BookmarkCheck className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. Discover Real Podcasts by Category */}
            <section id="podcasts-discover-section" className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('podcasts.discoverTitle')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t('podcasts.discoverSubtitle')}
                  </p>
                </div>
                {podcastLibraryLoading && (
                  <Loader2 className="w-4 h-4 text-zinc-400 animate-spin shrink-0" />
                )}
              </div>

              <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {DISCOVER_CATEGORIES.map((cat) => {
                  const active = discoverCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setDiscoverCategory(cat.id)}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-white text-zinc-950'
                          : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12]'
                      }`}
                    >
                      {t(cat.labelKey)}
                    </button>
                  );
                })}
              </div>

              {discoverError && (
                <div className="rounded-2xl p-4 bg-amber-500/12 border border-amber-400/25 flex items-center justify-between gap-3 text-xs text-amber-100">
                  <span>{discoverError}</span>
                  <button
                    type="button"
                    onClick={() => void loadDiscover(discoverCategory)}
                    className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              )}

              {discoverLoading && discoverShows.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-52 rounded-2xl vybe-glass-subtle animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {discoverShows.map(renderShowCard)}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </motion.div>
  );
}
