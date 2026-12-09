import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Clock,
  Disc3,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  Search as SearchIcon,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import {
  clearRecentSearches,
  getRecentSearches,
  saveRecentSearch,
  SEARCH_DEBOUNCE_MS,
} from '../../services/musicSearchService';
import { searchPodcastsApi } from '../../services/podcastProvider';
import {
  searchSpotifyCatalog,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import {
  PodcastSearchResponse,
  SpotifyAlbumSummary,
  SpotifySearchFilter,
  SpotifySearchResponse,
  Track,
} from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';
import { SongRowContextMenu } from '../SongRowContextMenu';

export function SearchView() {
  const {
    searchQuery,
    setSearchQuery,
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeed,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrack,
    playTrackList,
    togglePlay,
    isFavoriteTrack,
    toggleFavoriteTrack,
    isPodcastFollowed,
    followPodcastShow,
    unfollowPodcastShow,
    isEpisodeSaved,
    savePodcastEpisodeAction,
    unsavePodcastEpisodeAction,
    getEpisodeProgress,
    playPodcastEpisode,
    navigateTo,
    settings,
  } = useVybe();
  const { t, language } = useTranslation();

  const [filter, setFilter] = useState<SpotifySearchFilter>('all');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<{
    code: string;
    message: string;
    needsReconnect: boolean;
  } | null>(null);
  const [results, setResults] = useState<SpotifySearchResponse | null>(null);
  const [podcastResults, setPodcastResults] =
    useState<PodcastSearchResponse | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    getRecentSearches()
  );
  const [retryCounter, setRetryCounter] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState(-1);
  const latestSearchIdRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxContainerRef = useRef<HTMLDivElement | null>(null);

  const q = searchQuery.trim();
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  const filterTabs: { id: SpotifySearchFilter; label: string }[] = [
    { id: 'all', label: t('search.filterAll') },
    { id: 'songs', label: t('search.filterSongs') },
    { id: 'artists', label: t('search.filterArtists') },
    { id: 'albums', label: t('search.filterAlbums') },
    { id: 'podcasts', label: t('search.tabPodcasts') },
    { id: 'episodes', label: t('search.tabEpisodes') },
    { id: 'playlists', label: t('search.filterPlaylists') },
  ];

  const translatePrimaryType = (type: SpotifyAlbumSummary['primaryType']) => {
    switch (type) {
      case 'Single':
        return t('common.single');
      case 'EP':
        return t('common.ep');
      case 'Compilation':
        return t('common.compilation');
      default:
        return t('common.album');
    }
  };

  const quickSuggestions = useMemo(() => {
    const items: Array<{ label: string; kind: 'recent' | 'artist' | 'track' }> =
      [];
    const seen = new Set<string>();
    const qLower = q.toLowerCase();

    for (const term of recentSearches) {
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      if (!qLower || (key.includes(qLower) && key !== qLower)) {
        seen.add(key);
        items.push({ label: term, kind: 'recent' });
      }
      if (items.length >= 5) break;
    }

    if (items.length < 6 && homeFeed?.topArtists?.length) {
      for (const art of homeFeed.topArtists) {
        const key = art.name.toLowerCase();
        if (seen.has(key)) continue;
        if (!qLower || (key.includes(qLower) && key !== qLower)) {
          seen.add(key);
          items.push({ label: art.name, kind: 'artist' });
        }
        if (items.length >= 6) break;
      }
    }

    if (items.length < 6 && homeFeed?.recentlyPlayed?.length) {
      for (const trk of homeFeed.recentlyPlayed) {
        const key = trk.title.toLowerCase();
        if (seen.has(key)) continue;
        if (!qLower || (key.includes(qLower) && key !== qLower)) {
          seen.add(key);
          items.push({ label: trk.title, kind: 'track' });
        }
        if (items.length >= 6) break;
      }
    }

    return items.slice(0, 6);
  }, [q, recentSearches, homeFeed]);

  useEffect(() => {
    setHighlightedSuggestionIdx(-1);
  }, [q, searchFocused]);

  useEffect(() => {
    if (!searchFocused) return;
    const onOutsidePointer = (ev: MouseEvent) => {
      if (
        searchBoxContainerRef.current &&
        !searchBoxContainerRef.current.contains(ev.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', onOutsidePointer);
    return () => window.removeEventListener('mousedown', onOutsidePointer);
  }, [searchFocused]);

  useEffect(() => {
    if (!q) {
      latestSearchIdRef.current += 1;
      setLoading(false);
      setError(null);
      setResults(null);
      setPodcastResults(null);
      return;
    }

    const wantsPodcasts =
      filter === 'all' || filter === 'podcasts' || filter === 'episodes';
    const wantsSpotify =
      spAuthenticated && filter !== 'podcasts' && filter !== 'episodes';

    if (!wantsPodcasts && !wantsSpotify) {
      latestSearchIdRef.current += 1;
      setLoading(false);
      setError(null);
      setResults(null);
      setPodcastResults(null);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const spotifyPromise = wantsSpotify
          ? searchSpotifyCatalog(q, filter, 0, controller.signal)
          : Promise.resolve(null);
        const podcastPromise = wantsPodcasts
          ? searchPodcastsApi(q, {
              type:
                filter === 'podcasts'
                  ? 'shows'
                  : filter === 'episodes'
                    ? 'episodes'
                    : 'all',
              limit: filter === 'all' ? 12 : 20,
              signal: controller.signal,
            })
          : Promise.resolve(null);

        const [spSettled, podSettled] = await Promise.allSettled([
          spotifyPromise,
          podcastPromise,
        ]);

        if (
          controller.signal.aborted ||
          latestSearchIdRef.current !== searchId
        ) {
          return;
        }

        let foundAny = false;

        if (spSettled.status === 'fulfilled' && spSettled.value) {
          const res = spSettled.value;
          if (res.tracks.length > 0) {
            registerTracks(res.tracks);
          }
          setResults(res);
          if (
            res.tracks.length > 0 ||
            res.artists.length > 0 ||
            res.albums.length > 0 ||
            res.playlists.length > 0
          ) {
            foundAny = true;
          }
        } else {
          setResults(null);
          if (spSettled.status === 'rejected') {
            const err = spSettled.reason;
            if (err instanceof SpotifyServiceError) {
              if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
                void refreshSpotifyStatus();
              }
              setError({
                code: err.code,
                message: err.message,
                needsReconnect:
                  err.needsScopeReconnect ||
                  err.code === 'SPOTIFY_UNAUTHENTICATED',
              });
            } else if (!wantsPodcasts) {
              setError({
                code: 'SPOTIFY_ERROR',
                message:
                  err instanceof Error ? err.message : t('search.noticeTitle'),
                needsReconnect: false,
              });
            }
          }
        }

        if (podSettled.status === 'fulfilled' && podSettled.value) {
          setPodcastResults(podSettled.value);
          if (
            podSettled.value.shows.length > 0 ||
            podSettled.value.episodes.length > 0
          ) {
            foundAny = true;
          }
        } else {
          setPodcastResults(null);
        }

        if (foundAny) {
          setRecentSearches(saveRecentSearch(q));
        }
      } finally {
        if (
          !controller.signal.aborted &&
          latestSearchIdRef.current === searchId
        ) {
          setLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    q,
    filter,
    spAuthenticated,
    registerTracks,
    refreshSpotifyStatus,
    retryCounter,
    t,
  ]);

  const handleLoadMore = async () => {
    if (!q || !results?.hasMore || results.nextOffset === null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const more = await searchSpotifyCatalog(q, filter, results.nextOffset);
      if (more.tracks.length > 0) {
        registerTracks(more.tracks);
      }
      setResults((prev) =>
        prev
          ? {
              ...prev,
              tracks: [...prev.tracks, ...more.tracks],
              artists: [...prev.artists, ...more.artists],
              albums: [...prev.albums, ...more.albums],
              playlists: [...prev.playlists, ...more.playlists],
              hasMore: more.hasMore,
              nextOffset: more.nextOffset,
            }
          : more
      );
    } catch (err) {
      if (err instanceof SpotifyServiceError) {
        setError({
          code: err.code,
          message: err.message,
          needsReconnect:
            err.needsScopeReconnect || err.code === 'SPOTIFY_UNAUTHENTICATED',
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleConnectSpotify = async () => {
    if (connecting) return;
    setConnecting(true);
    try {
      await startSpotifyAuthPopup();
      await refreshSpotifyStatus();
    } finally {
      setConnecting(false);
    }
  };

  const formatTrackSubtitle = (track: Track, includeAlbum = false) => {
    const artistNames =
      track.artists && track.artists.length > 0
        ? track.artists.map((a) => a.name).join(', ')
        : track.artistName;
    if (includeAlbum && track.albumTitle) {
      return `${artistNames} · ${track.albumTitle}`;
    }
    return artistNames;
  };

  const showArtistsSection =
    (filter === 'all' || filter === 'artists') &&
    (results?.artists.length ?? 0) > 0;
  const showSongsSection =
    (filter === 'all' || filter === 'songs') &&
    (results?.tracks.length ?? 0) > 0;
  const showAlbumsSection =
    (filter === 'all' || filter === 'albums') &&
    (results?.albums.length ?? 0) > 0;
  const showPlaylistsSection =
    (filter === 'all' || filter === 'playlists') &&
    (results?.playlists.length ?? 0) > 0;
  const showPodcastsSection =
    (filter === 'all' || filter === 'podcasts') &&
    (podcastResults?.shows.length ?? 0) > 0;
  const showEpisodesSection =
    (filter === 'all' || filter === 'episodes') &&
    (podcastResults?.episodes.length ?? 0) > 0;

  const hasAnyResults = Boolean(
    (results &&
      (results.topResult ||
        results.tracks.length > 0 ||
        results.artists.length > 0 ||
        results.albums.length > 0 ||
        results.playlists.length > 0)) ||
      (podcastResults &&
        (podcastResults.shows.length > 0 ||
          podcastResults.episodes.length > 0))
  );

  const renderTopResult = () => {
    if (!results?.topResult || filter !== 'all') return null;
    const top = results.topResult;

    if (top.type === 'artist') {
      const a = top.item;
      return (
        <div
          onClick={() =>
            navigateTo('artist', { artistId: a.id, artistName: a.name })
          }
          className="group vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-4 sm:p-5 cursor-pointer transition-all flex flex-col justify-between gap-4 border border-white/10"
        >
          <div className="flex items-center gap-3.5 sm:gap-4">
            <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-zinc-900 ring-1 ring-white/20 shrink-0">
              <ArtworkImage
                src={a.artwork}
                alt={a.name}
                fallbackLabel={a.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="min-w-0">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                {t('common.artist')}
              </span>
              <h3 className="font-display text-lg sm:text-2xl font-semibold text-white truncate mt-1.5">
                {a.name}
              </h3>
              {a.genres.length > 0 && (
                <p className="text-xs text-zinc-400 truncate mt-1">
                  {a.genres.slice(0, 3).join(' · ')}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
            <span className="text-xs text-zinc-400">
              {t('search.openArtistProfile')}
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-white/15 group-hover:bg-white/25 text-xs font-medium text-white transition-colors">
              {t('search.viewArtist')}
            </span>
          </div>
        </div>
      );
    }

    if (top.type === 'track') {
      const tr = top.item;
      const active = currentTrack?.id === tr.id;
      return (
        <div
          onClick={() =>
            active ? togglePlay() : playTrack(tr.id, [tr.id], tr)
          }
          className="group vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-4 sm:p-5 cursor-pointer transition-all flex flex-col justify-between gap-4 border border-white/10"
        >
          <div className="flex items-center gap-3.5 sm:gap-4">
            <div className="relative w-16 h-16 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
              <ArtworkImage
                src={tr.artwork}
                alt={tr.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                {t('common.track')}
              </span>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-white truncate mt-1.5">
                {tr.title}
              </h3>
              <p className="text-xs text-zinc-300 truncate mt-1">
                {formatTrackSubtitle(tr, true)}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
            <span className="text-xs font-mono-tabular text-zinc-400">
              {formatTime(tr.duration)}
            </span>
            <span className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-500 text-zinc-950 text-xs font-semibold shadow-md">
              {active && isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>{t('common.pause')}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t('common.play')}</span>
                </>
              )}
            </span>
          </div>
        </div>
      );
    }

    if (top.type === 'album') {
      const alb = top.item;
      const typeLabel = translatePrimaryType(alb.primaryType);
      return (
        <div
          onClick={() => navigateTo('album', { albumId: alb.id })}
          className="group vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-5 cursor-pointer transition-all flex flex-col justify-between gap-4 border border-white/10"
        >
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
              <ArtworkImage
                src={alb.artwork}
                alt={alb.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="min-w-0">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                {typeLabel}
              </span>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-white truncate mt-1.5">
                {alb.title}
              </h3>
              <p className="text-xs text-zinc-400 truncate mt-1">
                {alb.artistName}
                {alb.releaseDate ? ` · ${alb.releaseDate.slice(0, 4)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
            <span className="text-xs text-zinc-400">
              {alb.totalTracks > 0
                ? t('album.tracksCount', { count: alb.totalTracks })
                : t('search.releaseLabel')}
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-white/15 group-hover:bg-white/25 text-xs font-medium text-white transition-colors">
              {t('search.openRelease', { type: typeLabel })}
            </span>
          </div>
        </div>
      );
    }

    const pl = top.item;
    return (
      <div
        onClick={() => navigateTo('playlist', { playlistId: pl.id })}
        className="group vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-5 cursor-pointer transition-all flex flex-col justify-between gap-4 border border-white/10"
      >
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
            <ArtworkImage
              src={pl.artwork}
              alt={pl.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </div>
          <div className="min-w-0">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
              {t('common.playlist')}
            </span>
            <h3 className="font-display text-xl sm:text-2xl font-semibold text-white truncate mt-1.5">
              {pl.title}
            </h3>
            <p className="text-xs text-zinc-400 truncate mt-1">
              {t('playlist.byOwner', { owner: pl.ownerName })} ·{' '}
              {t('album.tracksCount', { count: pl.trackCount })}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
          <span className="text-xs text-zinc-400">
            {t('search.spotifyPlaylist')}
          </span>
          <span className="px-3.5 py-1.5 rounded-full bg-white/15 group-hover:bg-white/25 text-xs font-medium text-white transition-colors">
            {t('search.openPlaylist')}
          </span>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
        {/* Atmospheric Search Header & Input */}
        <div className="rounded-3xl bg-white/[0.04] backdrop-blur-2xl border border-white/[0.10] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)] p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] truncate">
                {q
                  ? t('search.resultsFor', { query: q })
                  : t('search.discoverMusic')}
              </h1>
              <p className="text-xs text-zinc-300/80 mt-0.5">
                {t('search.discoverSubtitle')}
              </p>
            </div>

            <div
              role="tablist"
              aria-label={t('search.filterAria')}
              className="flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 rounded-2xl sm:rounded-full bg-white/[0.05] border border-white/10 overflow-x-auto no-scrollbar max-w-full self-stretch sm:self-auto"
            >
              {filterTabs.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-0 ${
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

          {/* Sleek Translucent Pill Search Bar with Keyboard-Navigable Suggestions */}
          <div ref={searchBoxContainerRef} className="relative z-30">
            <SearchIcon className="w-4 h-4 text-zinc-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && quickSuggestions.length > 0) {
                  e.preventDefault();
                  setSearchFocused(true);
                  setHighlightedSuggestionIdx((prev) =>
                    prev < quickSuggestions.length - 1 ? prev + 1 : 0
                  );
                } else if (e.key === 'ArrowUp' && quickSuggestions.length > 0) {
                  e.preventDefault();
                  setHighlightedSuggestionIdx((prev) =>
                    prev > 0 ? prev - 1 : quickSuggestions.length - 1
                  );
                } else if (
                  e.key === 'Enter' &&
                  searchFocused &&
                  highlightedSuggestionIdx >= 0 &&
                  quickSuggestions[highlightedSuggestionIdx]
                ) {
                  e.preventDefault();
                  setSearchQuery(quickSuggestions[highlightedSuggestionIdx].label);
                  setSearchFocused(false);
                } else if (e.key === 'Escape') {
                  if (searchFocused) {
                    setSearchFocused(false);
                  } else if (searchQuery) {
                    setSearchQuery('');
                  }
                }
              }}
              placeholder={t('search.placeholder')}
              aria-label={t('search.inputAria')}
              aria-expanded={searchFocused && quickSuggestions.length > 0}
              aria-autocomplete="list"
              className="w-full min-h-[46px] pl-11 pr-20 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.11] border border-white/15 focus:border-white/35 text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)] transition-all backdrop-blur-xl"
            />
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 z-10">
              {loading && (
                <Loader2
                  aria-label={t('search.searching')}
                  className="w-4 h-4 text-zinc-200 animate-spin"
                />
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label={t('search.clearQuery')}
                  className="p-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {searchFocused && quickSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label={t('search.suggestionsTitle')}
                className="absolute left-0 right-0 mt-2 rounded-2xl bg-[#0b0e17]/92 backdrop-blur-2xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden py-1.5"
              >
                <div className="px-3.5 py-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
                  <span>
                    {q ? t('search.suggestionsTitle') : t('search.recentAndQuick')}
                  </span>
                  <span className="text-zinc-500">↑↓ Enter</span>
                </div>
                {quickSuggestions.map((sug, idx) => {
                  const isHighlighted = idx === highlightedSuggestionIdx;
                  const kindLabel =
                    sug.kind === 'recent'
                      ? t('search.suggestionRecent')
                      : sug.kind === 'artist'
                        ? t('search.suggestionArtist')
                        : t('search.suggestionTrack');
                  return (
                    <button
                      key={`${sug.kind}-${sug.label}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery(sug.label);
                        setSearchFocused(false);
                      }}
                      className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-xs transition-colors ${
                        isHighlighted
                          ? 'bg-white/15 text-white'
                          : 'text-zinc-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {sug.kind === 'recent' ? (
                          <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        ) : (
                          <SearchIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <span className="truncate">{sug.label}</span>
                      </span>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {kindLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Non-Blocking Spotify Connect Notice (Podcast search remains available) */}
        {!spAuthenticated &&
          (!q ||
            filter === 'songs' ||
            filter === 'artists' ||
            filter === 'albums' ||
            filter === 'playlists') && (
            <div className="vybe-glass-floating rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/12">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
                  <Sparkles className="w-5 h-5 text-emerald-300" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                    {t('search.connectTitle')}
                  </h2>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {t('search.spotifyMusicPrompt')}{' '}
                    <span className="text-zinc-400">
                      {t('search.podcastBannerNote')}
                    </span>
                  </p>
                </div>
              </div>
              {spotifyStatus && !spotifyStatus.configured ? (
                <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3.5 py-2 shrink-0">
                  {t('search.serverConfigRequired')}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  disabled={connecting}
                  className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors disabled:opacity-60 shrink-0"
                >
                  {connecting
                    ? t('settings.spotifyOpening')
                    : t('nav.connectSpotify')}
                </button>
              )}
            </div>
          )}

        <>
            {/* Error Banner */}
            {error && (
              <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-amber-200">
                      {t('search.noticeTitle')}
                    </p>
                    <p className="mt-0.5 text-amber-100/90">{error.message}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {error.needsReconnect && (
                    <button
                      type="button"
                      onClick={() => void handleConnectSpotify()}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-zinc-950 font-semibold hover:bg-emerald-400 transition-colors"
                    >
                      {t('home.reconnectSpotify')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRetryCounter((c) => c + 1)}
                    className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium transition-colors"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              </div>
            )}

            {/* Empty Query: Recent Searches & Quick Home Discovery */}
            {!q && (
              <div className="space-y-6">
                {recentSearches.length > 0 && (
                  <section className="vybe-glass-subtle rounded-3xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-zinc-400" />
                        <h2 className="font-display text-sm font-semibold text-white">
                          {t('search.recentSearches')}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecentSearches(clearRecentSearches())}
                        className="text-xs text-zinc-400 hover:text-white transition-colors"
                      >
                        {t('search.clearRecent')}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setSearchQuery(term)}
                          className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs text-zinc-100 transition-colors"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {homeFeed && homeFeed.topArtists.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('home.topArtists')}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                      {homeFeed.topArtists.slice(0, 6).map((artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() =>
                            navigateTo('artist', {
                              artistId: artist.id,
                              artistName: artist.name,
                            })
                          }
                          className="group vybe-glass-subtle hover:bg-white/12 rounded-2xl p-3 text-center transition-all"
                        >
                          <div className="aspect-square rounded-full overflow-hidden mb-2.5 bg-zinc-900 ring-1 ring-white/15">
                            <ArtworkImage
                              src={artist.artwork}
                              alt={artist.name}
                              fallbackLabel={artist.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <p className="text-xs font-medium text-white truncate">
                            {artist.name}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {homeFeed && homeFeed.recentlyPlayed.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('search.jumpBackIn')}
                    </h2>
                    <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06]">
                      {homeFeed.recentlyPlayed.slice(0, 6).map((track, idx) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <div
                            key={`${track.id}-${idx}`}
                            onClick={() =>
                              active
                                ? togglePlay()
                                : playTrackList(homeFeed.recentlyPlayed, idx)
                            }
                            className="group flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer hover:bg-white/[0.06] transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                                <ArtworkImage
                                  src={track.artwork}
                                  alt={track.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-white truncate">
                                  {track.title}
                                </p>
                                <p className="text-xs text-zinc-400 truncate">
                                  {track.artistName}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">
                              {formatTime(track.duration)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {!recentSearches.length &&
                  (!homeFeed ||
                    (homeFeed.topArtists.length === 0 &&
                      homeFeed.recentlyPlayed.length === 0)) &&
                  spAuthenticated && (
                    <div className="vybe-glass-subtle rounded-3xl py-16 px-6 text-center text-zinc-400 space-y-2">
                      <SearchIcon className="w-8 h-8 mx-auto opacity-55" />
                      <p className="text-base font-medium text-zinc-200">
                        {t('search.emptyPromptTitle')}
                      </p>
                      <p className="text-xs text-zinc-400 max-w-md mx-auto">
                        {t('search.emptyPromptBody')}
                      </p>
                    </div>
                  )}
              </div>
            )}

            {/* Loading Skeleton */}
            {q && loading && !results && !podcastResults && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 h-48 rounded-2xl vybe-glass-subtle animate-pulse" />
                  <div className="lg:col-span-7 space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl vybe-glass-subtle animate-pulse"
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Live Search Results (Spotify + Podcasts) */}
            {q && (results || podcastResults) && (
              <div className="space-y-8">
                {/* Top Result + Songs Split in 'All' Mode */}
                {filter === 'all' &&
                  results &&
                  (results.topResult || results.tracks.length > 0) && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                      {results.topResult && (
                        <section className="lg:col-span-5 space-y-3">
                          <h2 className="font-display text-lg font-semibold text-white">
                            {t('search.topResult')}
                          </h2>
                          {renderTopResult()}
                        </section>
                      )}

                      {results.tracks.length > 0 && (
                        <section
                          className={`${
                            results.topResult
                              ? 'lg:col-span-7'
                              : 'lg:col-span-12'
                          } space-y-3`}
                        >
                          <div className="flex items-center justify-between">
                            <h2 className="font-display text-lg font-semibold text-white">
                              {t('search.songs')}
                            </h2>
                            <button
                              type="button"
                              onClick={() => setFilter('songs')}
                              className="text-xs text-zinc-400 hover:text-white transition-colors"
                            >
                              {t('search.seeAllSongs')}
                            </button>
                          </div>

                          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                            {results.tracks.slice(0, 5).map((track, idx) => {
                              const isActive = currentTrack?.id === track.id;
                              const liked = isFavoriteTrack(track.id);
                              const playable = track.isPlayable !== false;

                              return (
                                <div
                                  key={track.id}
                                  onClick={() => {
                                    if (!playable) return;
                                    if (isActive) togglePlay();
                                    else playTrackList(results.tracks, idx);
                                  }}
                                  className={`group flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-3.5 py-2.5 transition-colors ${
                                    playable
                                      ? 'cursor-pointer'
                                      : 'opacity-50 cursor-not-allowed'
                                  } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                                      <ArtworkImage
                                        src={track.artwork}
                                        alt={track.title}
                                        className="w-full h-full object-cover"
                                      />
                                      {playable && (
                                        <div
                                          className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                            isActive
                                              ? 'opacity-100'
                                              : 'opacity-0 group-hover:opacity-100'
                                          }`}
                                        >
                                          {isActive && isPlaying ? (
                                            <Pause className="w-4 h-4 text-white fill-white" />
                                          ) : (
                                            <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <p className="text-sm font-medium text-white truncate">
                                          {track.title}
                                        </p>
                                        {track.explicit && (
                                          <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-semibold text-zinc-300 shrink-0">
                                            E
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-zinc-400 truncate">
                                        {formatTrackSubtitle(track)}
                                      </p>
                                    </div>
                                  </div>

                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleFavoriteTrack(track.id, track)
                                      }
                                      aria-label={
                                        liked
                                          ? t('common.removeFavorite')
                                          : t('common.favorite')
                                      }
                                      className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                        liked
                                          ? 'text-rose-400'
                                          : 'text-zinc-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                                      }`}
                                    >
                                      <Heart
                                        className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                                      />
                                    </button>
                                    <SongRowContextMenu
                                      track={track}
                                      onPlay={() => {
                                        if (!playable) return;
                                        playTrackList(results.tracks, idx);
                                      }}
                                    />
                                    <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                                      {formatTime(track.duration)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      )}
                    </div>
                  )}

                {/* Full Songs List in 'Songs' Tab */}
                {filter === 'songs' && showSongsSection && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('search.songs')}
                    </h2>
                    <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                      {results.tracks.map((track, idx) => {
                        const isActive = currentTrack?.id === track.id;
                        const liked = isFavoriteTrack(track.id);
                        const playable = track.isPlayable !== false;

                        return (
                          <div
                            key={`${track.id}-${idx}`}
                            onClick={() => {
                              if (!playable) return;
                              if (isActive) togglePlay();
                              else playTrackList(results.tracks, idx);
                            }}
                            className={`group flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 transition-colors ${
                              playable
                                ? 'cursor-pointer'
                                : 'opacity-50 cursor-not-allowed'
                            } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                                <ArtworkImage
                                  src={track.artwork}
                                  alt={track.title}
                                  className="w-full h-full object-cover"
                                />
                                {playable && (
                                  <div
                                    className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                      isActive
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100'
                                    }`}
                                  >
                                    {isActive && isPlaying ? (
                                      <Pause className="w-4 h-4 text-white fill-white" />
                                    ) : (
                                      <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-sm font-medium text-white truncate">
                                    {track.title}
                                  </p>
                                  {track.explicit && (
                                    <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-semibold text-zinc-300 shrink-0">
                                      E
                                    </span>
                                  )}
                                  {!playable && (
                                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] text-zinc-400 shrink-0">
                                      {t('common.unplayable')}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-400 truncate">
                                  {formatTrackSubtitle(track, true)}
                                </p>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  toggleFavoriteTrack(track.id, track)
                                }
                                aria-label={
                                  liked
                                    ? t('common.removeFavorite')
                                    : t('common.favorite')
                                }
                                className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                  liked
                                    ? 'text-rose-400'
                                    : 'text-zinc-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                                />
                              </button>
                              <SongRowContextMenu
                                track={track}
                                onPlay={() => {
                                  if (!playable) return;
                                  playTrackList(results.tracks, idx);
                                }}
                              />
                              <span className="text-xs font-mono-tabular text-zinc-400 w-11 text-right hidden sm:inline-block">
                                {formatTime(track.duration)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Artists */}
                {showArtistsSection && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('search.artists')}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {results.artists.map((artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() =>
                            navigateTo('artist', {
                              artistId: artist.id,
                              artistName: artist.name,
                            })
                          }
                          className="group text-center vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3.5 transition-all"
                        >
                          <div className="aspect-square rounded-full overflow-hidden mb-2.5 bg-zinc-900 ring-1 ring-white/15 flex items-center justify-center">
                            {artist.artwork ? (
                              <ArtworkImage
                                src={artist.artwork}
                                alt={artist.name}
                                fallbackLabel={artist.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <UserCheck className="w-7 h-7 text-zinc-500" />
                            )}
                          </div>
                          <p className="text-xs font-semibold text-white truncate">
                            {artist.name}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {artist.genres[0] || t('common.artist')}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Albums, EPs & Singles */}
                {showAlbumsSection && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('search.albums')}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {results.albums.map((alb) => (
                        <button
                          key={alb.id}
                          type="button"
                          onClick={() =>
                            navigateTo('album', { albumId: alb.id })
                          }
                          className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 transition-all"
                        >
                          <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900 flex items-center justify-center">
                            {alb.artwork ? (
                              <ArtworkImage
                                src={alb.artwork}
                                alt={alb.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <Disc3 className="w-7 h-7 text-zinc-500" />
                            )}
                          </div>
                          <p className="text-xs font-semibold text-white truncate">
                            {alb.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {alb.releaseDate
                              ? `${alb.releaseDate.slice(0, 4)} · `
                              : ''}
                            {translatePrimaryType(alb.primaryType)} ·{' '}
                            {alb.artistName}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Playlists */}
                {showPlaylistsSection && results && (
                  <section className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('search.playlists')}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {results.playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() =>
                            navigateTo('playlist', { playlistId: pl.id })
                          }
                          className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 transition-all"
                        >
                          <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900 flex items-center justify-center">
                            {pl.artwork ? (
                              <ArtworkImage
                                src={pl.artwork}
                                alt={pl.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <ListMusic className="w-7 h-7 text-zinc-500" />
                            )}
                          </div>
                          <p className="text-xs font-semibold text-white truncate">
                            {pl.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {pl.ownerName} ·{' '}
                            {t('album.tracksCount', { count: pl.trackCount })}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Podcasts */}
                {showPodcastsSection && podcastResults && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
                        <Radio className="w-4 h-4 vybe-adaptive-text" />
                        <span>{t('search.tabPodcasts')}</span>
                      </h2>
                      {filter === 'all' && podcastResults.shows.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setFilter('podcasts')}
                          className="text-xs text-zinc-400 hover:text-white transition-colors"
                        >
                          {t('search.tabPodcasts')}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {(filter === 'all'
                        ? podcastResults.shows.slice(0, 6)
                        : podcastResults.shows
                      ).map((show) => {
                        const followed = isPodcastFollowed(show.id);
                        return (
                          <div
                            key={show.id}
                            onClick={() =>
                              navigateTo('podcast', {
                                podcastId: show.id,
                                podcastFeedUrl: show.feedUrl,
                              })
                            }
                            className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 cursor-pointer transition-all flex flex-col justify-between gap-2 border border-white/10"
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
                              <p className="text-xs font-semibold text-white truncate">
                                {show.title}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {show.publisher}
                                {show.categories[0]
                                  ? ` · ${show.categories[0]}`
                                  : ''}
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
                              className={`w-full min-h-[32px] rounded-xl text-[11px] font-medium transition-colors ${
                                followed
                                  ? 'vybe-adaptive-subtle border'
                                  : 'bg-white/[0.08] hover:bg-white/15 text-zinc-200'
                              }`}
                            >
                              {followed
                                ? t('podcast.following')
                                : t('podcast.follow')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Podcast Episodes */}
                {showEpisodesSection && podcastResults && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {t('search.tabEpisodes')}
                      </h2>
                      {filter === 'all' &&
                        podcastResults.episodes.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setFilter('episodes')}
                            className="text-xs text-zinc-400 hover:text-white transition-colors"
                          >
                            {t('search.tabEpisodes')}
                          </button>
                        )}
                    </div>
                    <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                      {(filter === 'all'
                        ? podcastResults.episodes.slice(0, 6)
                        : podcastResults.episodes
                      ).map((ep) => {
                        const isActive = currentTrack?.id === ep.id;
                        const saved = isEpisodeSaved(ep.id);
                        const prog = getEpisodeProgress(ep.id);
                        const playable = ep.playable && Boolean(ep.enclosureUrl);
                        const dateStr = ep.publishedAt
                          ? new Intl.DateTimeFormat(
                              language === 'es' ? 'es-ES' : 'en-US',
                              { month: 'short', day: 'numeric' }
                            ).format(new Date(ep.publishedAt))
                          : '';
                        return (
                          <div
                            key={ep.id}
                            onClick={() => {
                              if (!playable) return;
                              if (isActive) togglePlay();
                              else
                                void playPodcastEpisode(
                                  ep,
                                  podcastResults.episodes,
                                  true
                                );
                            }}
                            className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                              playable
                                ? 'cursor-pointer'
                                : 'opacity-60 cursor-not-allowed'
                            } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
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
                                    {isActive && isPlaying ? (
                                      <Pause className="w-4 h-4 text-white fill-white" />
                                    ) : (
                                      <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                    )}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-medium text-white truncate">
                                    {ep.title}
                                  </p>
                                  {!playable && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/25 text-[10px] text-amber-200 shrink-0">
                                      {t('podcast.unavailableBadge')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigateTo('podcast', {
                                        podcastId: ep.podcastId,
                                        podcastFeedUrl: ep.feedUrl,
                                      });
                                    }}
                                    className="hover:text-white truncate max-w-[200px] text-left"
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
                                      <span className="font-mono-tabular">
                                        {formatTime(ep.durationSec)}
                                      </span>
                                    </>
                                  )}
                                  {prog &&
                                    (prog.completed ? (
                                      <>
                                        <span>·</span>
                                        <span className="text-emerald-300">
                                          {t('podcast.completed')}
                                        </span>
                                      </>
                                    ) : prog.completionPct > 0 ? (
                                      <>
                                        <span>·</span>
                                        <span>
                                          {t('podcast.percentPlayed', {
                                            pct: prog.completionPct,
                                          })}
                                        </span>
                                      </>
                                    ) : null)}
                                </div>
                              </div>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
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

                {/* Empty Results */}
                {!loading && !hasAnyResults && (
                  <div className="vybe-glass-subtle rounded-3xl py-16 px-6 text-center text-zinc-400 space-y-2">
                    <SearchIcon className="w-8 h-8 mx-auto opacity-60" />
                    <p className="text-base font-medium text-zinc-200">
                      {t('search.noResultsTitle', { query: q })}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('search.noResultsBody')}
                    </p>
                  </div>
                )}

                {/* Pagination */}
                {results &&
                  results.hasMore &&
                  results.nextOffset !== null &&
                  filter !== 'podcasts' &&
                  filter !== 'episodes' && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => void handleLoadMore()}
                        disabled={loadingMore}
                        className="px-5 py-2.5 rounded-xl text-xs font-medium text-white vybe-glass-subtle hover:bg-white/15 disabled:opacity-50 transition-colors"
                      >
                        {loadingMore
                          ? t('search.loadingMore')
                          : t('search.loadMore')}
                      </button>
                    </div>
                  )}
              </div>
            )}
          </>
      </div>
    </motion.div>
  );
}
