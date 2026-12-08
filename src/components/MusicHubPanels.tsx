import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  CornerDownRight,
  Disc3,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  SkipForward,
  Upload,
  User,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import { SEARCH_DEBOUNCE_MS } from '../services/musicSearchService';
import {
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  searchSpotifyCatalog,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../services/spotifyProvider';
import {
  SpotifyAlbumDetailData,
  SpotifyAlbumSummary,
  SpotifyArtistProfileData,
  SpotifyArtistSummary,
  Track,
} from '../types/music';
import {
  buildHubUpNextEntries,
  buildPersonalDiscoveryFeed,
  formatCompactCount,
  getCachedHubAlbumDetail,
  getCachedHubArtistProfile,
  setCachedHubAlbumDetail,
  setCachedHubArtistProfile,
} from '../utils/musicHubData';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';

export function MusicHubPanels() {
  const {
    searchQuery,
    setSearchQuery,
    settings,
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeed,
    discoverData,
    recentlyPlayedHistory,
    localAudioTracks,
    registerTracks,
    getTrackById,
    currentTrack,
    isPlaying,
    duration,
    seek,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    manualQueue,
    queue,
    queueIndex,
    queueContextLabel,
    playTrackList,
    playQueueIndex,
    playManualQueueItem,
    playNext,
    addToQueue,
    addTracksToQueue,
    removeManualQueueItem,
    moveManualQueueItem,
    removeFromQueue,
    moveQueueItem,
    togglePlay,
    nextTrack,
    isFavoriteTrack,
    toggleFavoriteTrack,
    playLocalMediaFile,
    navigateTo,
    showQueueNotice,
    openShareTrack,
  } = useVybe();
  const { t, locale } = useTranslation();

  // Search state
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [spTracks, setSpTracks] = useState<Track[]>([]);
  const [spArtists, setSpArtists] = useState<SpotifyArtistSummary[]>([]);
  const [spAlbums, setSpAlbums] = useState<SpotifyAlbumSummary[]>([]);
  const latestSearchIdRef = useRef(0);

  // Live playback time for Hero scrubber (updates cleanly without full-app churn)
  const [liveTime, setLiveTime] = useState<number>(
    () => getPlaybackTimingSnapshot().currentTime
  );
  useEffect(() => {
    const sync = () => setLiveTime(getPlaybackTimingSnapshot().currentTime);
    sync();
    const unsub = subscribePlaybackTiming(sync);
    if (!isPlaying) return unsub;
    const timer = window.setInterval(sync, 400);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [isPlaying, currentTrack?.id, getPlaybackTimingSnapshot, subscribePlaybackTiming]);

  // Cached real artist profile & album details driven by currentTrack
  const [artistProfile, setArtistProfile] =
    useState<SpotifyArtistProfileData | null>(() =>
      currentTrack?.sourceType === 'spotify'
        ? getCachedHubArtistProfile(currentTrack.artistId, currentTrack.artistName)
        : null
    );
  const [artistLoading, setArtistLoading] = useState(false);

  const [albumDetail, setAlbumDetail] =
    useState<SpotifyAlbumDetailData | null>(() =>
      currentTrack?.sourceType === 'spotify' &&
      currentTrack.albumId?.startsWith('sp-alb-')
        ? getCachedHubAlbumDetail(currentTrack.albumId)
        : null
    );
  const [albumLoading, setAlbumLoading] = useState(false);

  const [discoveryTab, setDiscoveryTab] = useState<'tracks' | 'albums'>('tracks');
  const [queuedFeedbackId, setQueuedFeedbackId] = useState<string | null>(null);
  const [albumQueuedFeedback, setAlbumQueuedFeedback] = useState(false);
  const localInputRef = useRef<HTMLInputElement | null>(null);

  const q = searchQuery.trim();
  const sourceFilter = settings.activeMusicSource;
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  // Fetch & cache Artist Spotlight + Top Tracks when track or artist changes
  const artistFetchSeqRef = useRef(0);
  useEffect(() => {
    if (
      !spAuthenticated ||
      !currentTrack ||
      currentTrack.sourceType !== 'spotify' ||
      (!currentTrack.artistId && !currentTrack.artistName)
    ) {
      setArtistProfile(null);
      setArtistLoading(false);
      return;
    }

    const cached = getCachedHubArtistProfile(
      currentTrack.artistId,
      currentTrack.artistName
    );
    if (cached) {
      setArtistProfile(cached);
      setArtistLoading(false);
      if (cached.popularTracks.length > 0) {
        registerTracks(cached.popularTracks);
      }
      return;
    }

    const reqSeq = ++artistFetchSeqRef.current;
    const controller = new AbortController();
    setArtistLoading(true);

    fetchSpotifyArtistProfile(
      {
        id: currentTrack.artistId || undefined,
        name: currentTrack.artistName || undefined,
      },
      controller.signal
    )
      .then((profile) => {
        if (controller.signal.aborted || artistFetchSeqRef.current !== reqSeq) {
          return;
        }
        setCachedHubArtistProfile(profile, currentTrack.artistName);
        if (profile.popularTracks.length > 0) {
          registerTracks(profile.popularTracks);
        }
        setArtistProfile(profile);
      })
      .catch(() => {
        if (controller.signal.aborted || artistFetchSeqRef.current !== reqSeq) {
          return;
        }
        setArtistProfile(null);
      })
      .finally(() => {
        if (!controller.signal.aborted && artistFetchSeqRef.current === reqSeq) {
          setArtistLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    spAuthenticated,
    currentTrack?.id,
    currentTrack?.sourceType,
    currentTrack?.artistId,
    currentTrack?.artistName,
    registerTracks,
  ]);

  // Fetch & cache Current Album details when track album changes
  const albumFetchSeqRef = useRef(0);
  useEffect(() => {
    setAlbumQueuedFeedback(false);
    const albId = currentTrack?.albumId;
    if (
      !spAuthenticated ||
      !currentTrack ||
      currentTrack.sourceType !== 'spotify' ||
      !albId ||
      !albId.startsWith('sp-alb-')
    ) {
      setAlbumDetail(null);
      setAlbumLoading(false);
      return;
    }

    const cached = getCachedHubAlbumDetail(albId);
    if (cached) {
      setAlbumDetail(cached);
      setAlbumLoading(false);
      if (cached.tracks.length > 0) {
        registerTracks(cached.tracks);
      }
      return;
    }

    const reqSeq = ++albumFetchSeqRef.current;
    const controller = new AbortController();
    setAlbumLoading(true);

    fetchSpotifyAlbum(albId, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted || albumFetchSeqRef.current !== reqSeq) {
          return;
        }
        setCachedHubAlbumDetail(detail);
        if (detail.tracks.length > 0) {
          registerTracks(detail.tracks);
        }
        setAlbumDetail(detail);
      })
      .catch(() => {
        if (controller.signal.aborted || albumFetchSeqRef.current !== reqSeq) {
          return;
        }
        setAlbumDetail(null);
      })
      .finally(() => {
        if (!controller.signal.aborted && albumFetchSeqRef.current === reqSeq) {
          setAlbumLoading(false);
        }
      });

    return () => controller.abort();
  }, [spAuthenticated, currentTrack?.id, currentTrack?.sourceType, currentTrack?.albumId, registerTracks]);

  // Debounced quick search
  useEffect(() => {
    if (!q || !spAuthenticated || sourceFilter === 'local') {
      latestSearchIdRef.current += 1;
      setSpTracks([]);
      setSpArtists([]);
      setSpAlbums([]);
      setSearchWarning(null);
      setSearchLoading(false);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchWarning(null);
      try {
        const res = await searchSpotifyCatalog(q, 'all', 0, controller.signal);
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        if (res.tracks.length > 0) {
          registerTracks(res.tracks);
        }
        setSpTracks(res.tracks);
        setSpArtists(res.artists);
        setSpAlbums(res.albums);
      } catch (err) {
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setSearchWarning(err.message);
        } else {
          setSearchWarning('Unable to search Spotify right now.');
        }
      } finally {
        if (!controller.signal.aborted && latestSearchIdRef.current === searchId) {
          setSearchLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, spAuthenticated, sourceFilter, registerTracks, refreshSpotifyStatus]);

  const localMatches = useMemo(() => {
    if (!q) return localAudioTracks;
    const ql = q.toLowerCase();
    return localAudioTracks.filter(
      (tr) =>
        tr.title.toLowerCase().includes(ql) ||
        tr.artistName.toLowerCase().includes(ql)
    );
  }, [q, localAudioTracks]);

  const searchDisplayTracks = useMemo(() => {
    if (sourceFilter === 'local') return localMatches;
    return spTracks.length > 0 ? spTracks : localMatches;
  }, [sourceFilter, spTracks, localMatches]);

  // Real Up Next queue entries
  const upNextEntries = useMemo(
    () =>
      buildHubUpNextEntries({
        manualQueue,
        queue,
        queueIndex,
        getTrackById,
      }),
    [manualQueue, queue, queueIndex, getTrackById]
  );

  // Real Personal Discovery feed
  const personalDiscovery = useMemo(
    () =>
      buildPersonalDiscoveryFeed({
        homeFeed,
        discoverData,
        recentlyPlayedHistory,
        localAudioTracks,
        currentTrackId: currentTrack?.id ?? null,
      }),
    [
      homeFeed,
      discoverData,
      recentlyPlayedHistory,
      localAudioTracks,
      currentTrack?.id,
    ]
  );

  // Local fallback tracks by current artist when track is local
  const artistPopularTracks = useMemo(() => {
    if (artistProfile?.popularTracks && artistProfile.popularTracks.length > 0) {
      return artistProfile.popularTracks;
    }
    if (currentTrack?.sourceType === 'local' && currentTrack.artistName) {
      const target = currentTrack.artistName.toLowerCase();
      return localAudioTracks.filter(
        (tr) => tr.artistName.toLowerCase() === target
      );
    }
    return [];
  }, [artistProfile, currentTrack, localAudioTracks]);

  // Local album tracks fallback
  const resolvedAlbumTracks = useMemo(() => {
    if (albumDetail?.tracks && albumDetail.tracks.length > 0) {
      return albumDetail.tracks;
    }
    if (currentTrack?.sourceType === 'local' && currentTrack.albumTitle) {
      const target = currentTrack.albumTitle.toLowerCase();
      return localAudioTracks.filter(
        (tr) => (tr.albumTitle || '').toLowerCase() === target
      );
    }
    return [];
  }, [albumDetail, currentTrack, localAudioTracks]);

  const handleQueueSingleTrack = useCallback(
    async (tr: Track, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const res = await addToQueue(tr.id, tr);
      if (res.ok) {
        setQueuedFeedbackId(tr.id);
        window.setTimeout(() => {
          setQueuedFeedbackId((prev) => (prev === tr.id ? null : prev));
        }, 1200);
      } else if (res.message) {
        showQueueNotice('error', res.message);
      }
    },
    [addToQueue, showQueueNotice]
  );

  const handlePlayNextSingleTrack = useCallback(
    async (tr: Track, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const res = await playNext(tr.id, tr);
      if (res.ok) {
        showQueueNotice('info', `${t('common.playNext')}: ${tr.title}`);
      } else if (res.message) {
        showQueueNotice('error', res.message);
      }
    },
    [playNext, showQueueNotice, t]
  );

  const handleQueueWholeAlbum = useCallback(async () => {
    if (resolvedAlbumTracks.length === 0) return;
    const res = await addTracksToQueue(resolvedAlbumTracks);
    if (res.ok) {
      setAlbumQueuedFeedback(true);
      showQueueNotice(
        'success',
        `${t('hub.albumQueued')} · ${resolvedAlbumTracks.length}`
      );
      window.setTimeout(() => setAlbumQueuedFeedback(false), 1800);
    }
  }, [resolvedAlbumTracks, addTracksToQueue, showQueueNotice, t]);

  const effectiveDuration = Math.max(
    0,
    duration || currentTrack?.duration || 0
  );
  const heroProgressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (liveTime / effectiveDuration) * 100))
      : 0;

  const handleHeroScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentTrack || effectiveDuration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left) / rect.width)
    );
    seek(ratio * effectiveDuration);
  };

  const openCurrentArtist = () => {
    if (!currentTrack && !artistProfile) return;
    navigateTo('artist', {
      artistId: artistProfile?.id || currentTrack?.artistId || undefined,
      artistName: artistProfile?.name || currentTrack?.artistName || undefined,
    });
  };

  const openCurrentAlbum = () => {
    if (albumDetail?.id) {
      navigateTo('album', { albumId: albumDetail.id });
      return;
    }
    if (currentTrack?.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
      return;
    }
    openCurrentArtist();
  };

  const likedCurrent = currentTrack ? isFavoriteTrack(currentTrack.id) : false;

  return (
    <section
      data-testid="music-hub-dashboard"
      aria-label={t('panel.searchPanel')}
      className="@container w-full h-full vybe-glass-floating rounded-3xl p-3.5 @[640px]:p-4 flex flex-col gap-3 overflow-hidden min-w-0"
    >
      {/* Hidden local file input for actionable empty/unauth CTA */}
      <input
        ref={localInputRef}
        type="file"
        accept="audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) playLocalMediaFile(file);
          e.target.value = '';
        }}
      />

      {/* Top Quick Search Bar */}
      <div className="flex items-center gap-2 shrink-0 min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('hub.searchPlaceholder')}
            aria-label={t('nav.search')}
            className="w-full pl-8 pr-8 py-2 rounded-xl text-xs text-white placeholder:text-zinc-400 bg-white/[0.06] border border-white/[0.1] focus:outline-none focus:ring-1 focus:ring-white/30"
          />
          {q.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('hub.searchClear')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigateTo('search')}
          className="px-3 py-2 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
        >
          {t('hub.fullView')}
        </button>
      </div>

      {/* Main Scrollable Console Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden vybe-scroll pr-0.5 space-y-3">
        {searchWarning && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{searchWarning}</span>
          </div>
        )}

        {/* ======================== ACTIVE SEARCH RESULTS ======================== */}
        {q.length > 0 ? (
          <div className="space-y-4">
            {searchLoading && (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('search.searching')}</span>
              </div>
            )}

            {spArtists.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2">
                  {t('search.artists')}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {spArtists.slice(0, 6).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistId: a.id,
                          artistName: a.name,
                        })
                      }
                      className="flex items-center gap-2 pr-3 pl-1 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] hover:bg-white/14 text-xs text-white transition-colors"
                    >
                      <ArtworkImage
                        src={a.artwork}
                        alt={a.name}
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                      <span className="truncate max-w-[140px]">{a.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {spAlbums.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2">
                  {t('search.albums')}
                </h3>
                <div className="grid grid-cols-1 @[520px]:grid-cols-2 @[780px]:grid-cols-3 gap-2">
                  {spAlbums.slice(0, 6).map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: alb.id })}
                      className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.045] border border-white/[0.07] hover:bg-white/12 text-left transition-colors min-w-0"
                    >
                      <ArtworkImage
                        src={alb.artwork}
                        alt={alb.title}
                        className="w-10 h-10 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">
                          {alb.title}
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

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2">
                {t('search.songs')}
              </h3>
              {searchDisplayTracks.length === 0 && !searchLoading ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  {spAuthenticated
                    ? t('hub.emptyAuthenticated')
                    : t('hub.emptyUnauthenticated')}
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.07] overflow-hidden">
                  {searchDisplayTracks.slice(0, 14).map((tr, idx) => {
                    const active = currentTrack?.id === tr.id;
                    const justQueued = queuedFeedbackId === tr.id;
                    return (
                      <div
                        key={tr.id}
                        onClick={() =>
                          active
                            ? togglePlay()
                            : playTrackList(searchDisplayTracks, idx)
                        }
                        className={`group flex items-center justify-between gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                          active ? 'bg-white/[0.12]' : 'hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                            <ArtworkImage
                              src={tr.artwork}
                              alt={tr.title}
                              className="w-full h-full object-cover"
                            />
                            <div
                              className={`absolute inset-0 bg-black/45 flex items-center justify-center ${
                                active
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="w-3.5 h-3.5 text-white fill-white" />
                              ) : (
                                <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-white truncate">
                              {tr.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {tr.artistName}
                              {tr.albumTitle ? ` · ${tr.albumTitle}` : ''}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => void handlePlayNextSingleTrack(tr, e)}
                            title={t('common.playNext')}
                            aria-label={`${t('common.playNext')}: ${tr.title}`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/12 transition-all"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => void handleQueueSingleTrack(tr, e)}
                            title={t('common.addToQueue')}
                            aria-label={`${t('common.addToQueue')}: ${tr.title}`}
                            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/12 transition-colors"
                          >
                            {justQueued ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <ListPlus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="text-[11px] font-mono-tabular text-zinc-400 min-w-[34px] text-right">
                            {formatTime(tr.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ======================== BENTO INTERACTIVE DASHBOARD ======================== */
          <div className="space-y-3 pb-1">
            {!spAuthenticated && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/20 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
                <span>{t('hub.connectBanner')}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => localInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-[11px] font-medium whitespace-nowrap"
                  >
                    {t('hub.uploadLocal')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void startSpotifyAuthPopup().then(() => refreshSpotifyStatus())
                    }
                    className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-[11px] whitespace-nowrap"
                  >
                    {t('player.connectShort')}
                  </button>
                </div>
              </div>
            )}

            {/* ROW 1: A. Now Playing Hero + B. Artist Spotlight */}
            <div className="grid grid-cols-1 @[640px]:grid-cols-12 gap-3">
              {/* A. Now Playing Hero Panel */}
              <article
                data-testid="hub-now-playing-hero"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(var(--vybe-primary), 0.16) 0%, rgba(14, 16, 24, 0.42) 60%, rgba(var(--vybe-secondary), 0.24) 100%)',
                }}
                className="@[640px]:col-span-7 rounded-2xl border border-white/[0.1] p-3.5 flex flex-col justify-between gap-3 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    {t('hub.nowPlayingHero')}
                  </span>
                  {currentTrack && (
                    <span className="text-[10px] text-zinc-400 truncate">
                      {currentTrack.sourceType === 'local'
                        ? t('nowPlaying.sourceLocal')
                        : currentTrack.sourceLabel || t('nowPlaying.sourceSpotify')}
                    </span>
                  )}
                </div>

                {currentTrack ? (
                  <>
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? t('common.pause') : t('common.play')}
                        className="relative w-20 h-20 @[560px]:w-24 @[560px]:h-24 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 shadow-xl group bg-zinc-900"
                      >
                        <ArtworkImage
                          src={currentTrack.artwork}
                          alt={currentTrack.title}
                          eager
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          {isPlaying ? (
                            <Pause className="w-6 h-6 text-white fill-white" />
                          ) : (
                            <Play className="w-6 h-6 text-white fill-white ml-0.5" />
                          )}
                        </div>
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          onClick={openCurrentAlbum}
                          className="font-display text-base @[560px]:text-lg font-semibold text-white hover:underline underline-offset-2 truncate block max-w-full text-left"
                        >
                          {currentTrack.title}
                        </button>
                        <button
                          type="button"
                          onClick={openCurrentArtist}
                          className="text-xs font-medium text-zinc-200/90 hover:text-white hover:underline underline-offset-2 truncate block max-w-full text-left"
                        >
                          {currentTrack.artistName}
                        </button>
                        {currentTrack.albumTitle && (
                          <button
                            type="button"
                            onClick={openCurrentAlbum}
                            className="text-[11px] text-zinc-400 hover:text-zinc-200 truncate block max-w-full text-left"
                          >
                            {currentTrack.albumTitle}
                          </button>
                        )}

                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={togglePlay}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
                          >
                            {isPlaying ? (
                              <Pause className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3 h-3 fill-current ml-0.5" />
                            )}
                            <span>
                              {isPlaying ? t('common.pause') : t('common.play')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={nextTrack}
                            title={t('player.next')}
                            aria-label={t('player.next')}
                            className="p-1.5 rounded-full bg-white/[0.08] hover:bg-white/16 text-zinc-200 hover:text-white transition-colors shrink-0"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleFavoriteTrack(currentTrack.id, currentTrack)
                            }
                            aria-label={
                              likedCurrent
                                ? t('common.removeFavorite')
                                : t('common.favorite')
                            }
                            className={`p-1.5 rounded-full transition-colors shrink-0 ${
                              likedCurrent
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-white/[0.08] text-zinc-200 hover:text-white hover:bg-white/16'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                likedCurrent ? 'fill-rose-400' : ''
                              }`}
                            />
                          </button>
                          <AddToPlaylistButton
                            trackId={currentTrack.id}
                            trackObj={currentTrack}
                            compact
                          />
                          <button
                            type="button"
                            onClick={() => openShareTrack(currentTrack)}
                            aria-label={t('songMenu.shareTrack')}
                            title={t('songMenu.shareTrack')}
                            className="p-1.5 rounded-full bg-white/[0.08] text-zinc-200 hover:text-white hover:bg-white/16 transition-colors shrink-0"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Live Progress Indicator */}
                    <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-zinc-400">
                      <span className="shrink-0">{formatTime(liveTime)}</span>
                      <div
                        role="slider"
                        tabIndex={0}
                        aria-label={t('hub.livePlayback')}
                        aria-valuemin={0}
                        aria-valuemax={Math.round(effectiveDuration)}
                        aria-valuenow={Math.round(liveTime)}
                        onClick={handleHeroScrub}
                        className="flex-1 h-2 flex items-center cursor-pointer group"
                      >
                        <div className="w-full h-1 group-hover:h-1.5 rounded-full bg-white/15 overflow-hidden transition-all">
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{
                              width: `${heroProgressPct}%`,
                              background: 'var(--music-progress-active, #ffffff)',
                            }}
                          />
                        </div>
                      </div>
                      <span className="shrink-0">
                        {formatTime(effectiveDuration)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="py-4 flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0">
                      <Disc3 className="w-7 h-7 text-zinc-400" />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <p className="text-sm font-semibold text-white">
                        {t('player.noTrackSelected')}
                      </p>
                      <p className="text-xs text-zinc-400 leading-snug">
                        {t('hub.selectToPlay')}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => navigateTo('search')}
                          className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium text-white whitespace-nowrap"
                        >
                          {t('player.searchSpotifyCta')}
                        </button>
                        {personalDiscovery.tracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              playTrackList(personalDiscovery.tracks, 0)
                            }
                            className="px-2.5 py-1 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-[11px] font-semibold whitespace-nowrap"
                          >
                            {t('common.play')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </article>

              {/* B. Artist Spotlight */}
              <article
                data-testid="hub-artist-spotlight"
                style={{
                  background:
                    'radial-gradient(circle at 85% 20%, rgba(var(--vybe-glow), 0.20) 0%, rgba(16, 18, 26, 0.36) 70%)',
                }}
                className="@[640px]:col-span-5 rounded-2xl border border-white/[0.1] p-3.5 flex flex-col justify-between gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    {t('hub.artistSpotlight')}
                  </span>
                  {(artistProfile || currentTrack?.artistName) && (
                    <button
                      type="button"
                      onClick={openCurrentArtist}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{t('hub.openArtistProfile')}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {!currentTrack ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-3 gap-1.5">
                    <User className="w-6 h-6 text-zinc-500" />
                    <p className="text-xs text-zinc-400">
                      {t('hub.noArtistSelected')}
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={openCurrentArtist}
                        className="w-14 h-14 rounded-full overflow-hidden shrink-0 ring-1 ring-white/20 bg-zinc-900 shadow-lg hover:scale-[1.03] transition-transform"
                      >
                        <ArtworkImage
                          src={artistProfile?.artwork || currentTrack.artwork}
                          alt={artistProfile?.name || currentTrack.artistName}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={openCurrentArtist}
                          className="font-display text-sm font-semibold text-white hover:underline underline-offset-2 truncate block max-w-full text-left"
                        >
                          {artistProfile?.name || currentTrack.artistName}
                        </button>
                        {artistLoading ? (
                          <p className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{t('artist.loading')}</span>
                          </p>
                        ) : currentTrack.sourceType === 'local' ? (
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {t('hub.localArtistNote')}
                          </p>
                        ) : (
                          <div className="text-[11px] text-zinc-300/85 tabular-nums space-y-0.5 mt-0.5">
                            {typeof artistProfile?.monthlyListeners === 'number' &&
                            Number.isFinite(artistProfile.monthlyListeners) &&
                            artistProfile.monthlyListeners > 0 ? (
                              <p className="truncate text-zinc-200">
                                {t('hub.monthlyListenersCount', {
                                  count: formatCompactCount(
                                    artistProfile.monthlyListeners,
                                    locale
                                  ),
                                })}
                              </p>
                            ) : (
                              <p className="truncate text-zinc-400">
                                {t('hub.monthlyListenersUnavailable')}
                              </p>
                            )}
                            {typeof artistProfile?.followers === 'number' && (
                              <p className="truncate text-zinc-400">
                                {t('hub.followersCount', {
                                  count: formatCompactCount(
                                    artistProfile.followers,
                                    locale
                                  ),
                                })}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Clean Typographic Metadata Line (no pill clutter) */}
                    {artistProfile?.genres && artistProfile.genres.length > 0 ? (
                      <p className="text-[11px] text-zinc-300/80 capitalize truncate pt-2 border-t border-white/[0.08]">
                        {artistProfile.genres.slice(0, 3).join(' · ')}
                      </p>
                    ) : (
                      <p className="text-[11px] text-zinc-400 truncate pt-2 border-t border-white/[0.08]">
                        {currentTrack.genre || currentTrack.albumTitle}
                      </p>
                    )}
                  </div>
                )}
              </article>
            </div>

            {/* ROW 2: C. Artist Top Tracks + D. Current Album */}
            <div className="grid grid-cols-1 @[640px]:grid-cols-12 gap-3">
              {/* C. Artist Top Tracks */}
              <article
                data-testid="hub-artist-top-tracks"
                className="@[640px]:col-span-6 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 truncate">
                      {t('hub.topTracks')}
                    </h3>
                    {currentTrack && (
                      <p className="text-xs font-semibold text-white truncate">
                        {artistProfile?.name || currentTrack.artistName}
                      </p>
                    )}
                  </div>
                  {artistPopularTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        playTrackList(
                          artistPopularTracks,
                          0,
                          false,
                          artistProfile?.name || currentTrack?.artistName
                        )
                      }
                      aria-label={`${t('common.play')} ${t('hub.topTracks')}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-white/14 hover:bg-white/24 text-white transition-colors shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </button>
                  )}
                </div>

                {!currentTrack ? (
                  <p className="text-xs text-zinc-400 py-5 text-center">
                    {t('hub.noArtistSelected')}
                  </p>
                ) : artistLoading && artistPopularTracks.length === 0 ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-300">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('artist.loading')}</span>
                  </div>
                ) : artistPopularTracks.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-5 text-center">
                    {spAuthenticated
                      ? t('artist.noPopularTracks')
                      : t('hub.connectBanner')}
                  </p>
                ) : (
                  <div className="max-h-[210px] overflow-y-auto vybe-scroll divide-y divide-white/[0.06] pr-0.5">
                    {artistPopularTracks.slice(0, 8).map((tr, idx) => {
                      const active = currentTrack?.id === tr.id;
                      const justQueued = queuedFeedbackId === tr.id;
                      return (
                        <div
                          key={`${tr.id}-${idx}`}
                          onClick={() =>
                            active
                              ? togglePlay()
                              : playTrackList(
                                  artistPopularTracks,
                                  idx,
                                  false,
                                  artistProfile?.name || currentTrack.artistName
                                )
                          }
                          className={`group flex items-center gap-2.5 py-1.5 px-1.5 rounded-lg cursor-pointer transition-colors min-w-0 ${
                            active ? 'bg-white/[0.12]' : 'hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="relative w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                            <ArtworkImage
                              src={tr.artwork}
                              alt={tr.title}
                              className="w-full h-full object-cover"
                            />
                            <div
                              className={`absolute inset-0 bg-black/45 flex items-center justify-center ${
                                active
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="w-3 h-3 text-white fill-white" />
                              ) : (
                                <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-xs font-medium text-white truncate"
                              style={
                                active
                                  ? { color: 'var(--music-accent)' }
                                  : undefined
                              }
                            >
                              {tr.title}
                            </p>
                            <p className="text-[10px] text-zinc-400 truncate">
                              {tr.albumTitle}
                            </p>
                          </div>
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={(e) => void handleQueueSingleTrack(tr, e)}
                              title={t('common.addToQueue')}
                              aria-label={`${t('common.addToQueue')}: ${tr.title}`}
                              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/12 transition-colors"
                            >
                              {justQueued ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                            </button>
                            <span className="text-[11px] font-mono-tabular text-zinc-400 min-w-[32px] text-right">
                              {formatTime(tr.duration)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>

              {/* D. Current Album */}
              <article
                data-testid="hub-current-album"
                className="@[640px]:col-span-6 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 truncate">
                    {t('hub.currentAlbum')}
                  </span>
                  {resolvedAlbumTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleQueueWholeAlbum()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.08] hover:bg-white/16 text-[10px] font-medium text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                    >
                      {albumQueuedFeedback ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <ListPlus className="w-3 h-3" />
                      )}
                      <span>
                        {albumQueuedFeedback
                          ? t('hub.albumQueued')
                          : t('hub.queueAlbum')}
                      </span>
                    </button>
                  )}
                </div>

                {!currentTrack ? (
                  <p className="text-xs text-zinc-400 py-5 text-center">
                    {t('hub.noAlbumTracks')}
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 pb-2 border-b border-white/[0.08] min-w-0 shrink-0">
                      <button
                        type="button"
                        onClick={openCurrentAlbum}
                        className="w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-zinc-900 ring-1 ring-white/15 hover:scale-[1.03] transition-transform"
                      >
                        <ArtworkImage
                          src={albumDetail?.artwork || currentTrack.artwork}
                          alt={albumDetail?.title || currentTrack.albumTitle}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={openCurrentAlbum}
                          className="text-xs font-semibold text-white hover:underline underline-offset-2 truncate block max-w-full text-left"
                        >
                          {albumDetail?.title ||
                            currentTrack.albumTitle ||
                            currentTrack.title}
                        </button>
                        <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                          {albumDetail?.artistName || currentTrack.artistName}
                          {albumDetail?.releaseDate
                            ? ` · ${albumDetail.releaseDate.slice(0, 4)}`
                            : ''}
                          {resolvedAlbumTracks.length > 0
                            ? ` · ${t('common.songsCount', {
                                count: resolvedAlbumTracks.length,
                              })}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openCurrentAlbum}
                        aria-label={t('hub.openAlbum')}
                        title={t('hub.openAlbum')}
                        className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/12 transition-colors shrink-0"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {albumLoading && resolvedAlbumTracks.length === 0 ? (
                      <div className="py-5 flex items-center justify-center gap-2 text-xs text-zinc-300">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t('album.loading')}</span>
                      </div>
                    ) : resolvedAlbumTracks.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-4 text-center">
                        {t('hub.noAlbumTracks')}
                      </p>
                    ) : (
                      <div className="max-h-[154px] overflow-y-auto vybe-scroll divide-y divide-white/[0.06] pr-0.5">
                        {resolvedAlbumTracks.map((tr, idx) => {
                          const active = currentTrack?.id === tr.id;
                          const justQueued = queuedFeedbackId === tr.id;
                          return (
                            <div
                              key={`${tr.id}-${idx}`}
                              onClick={() =>
                                active
                                  ? togglePlay()
                                  : playTrackList(
                                      resolvedAlbumTracks,
                                      idx,
                                      false,
                                      albumDetail?.title || currentTrack.albumTitle
                                    )
                              }
                              className={`group flex items-center justify-between gap-2 py-1.5 px-1.5 rounded-lg cursor-pointer transition-colors min-w-0 ${
                                active
                                  ? 'bg-white/[0.12]'
                                  : 'hover:bg-white/[0.07]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="w-5 text-[11px] font-mono-tabular text-zinc-400 text-center shrink-0">
                                  {active && isPlaying ? (
                                    <Pause className="w-3 h-3 text-white inline" />
                                  ) : (
                                    tr.trackNumber || idx + 1
                                  )}
                                </span>
                                <p
                                  className="text-xs font-medium text-white truncate"
                                  style={
                                    active
                                      ? { color: 'var(--music-accent)' }
                                      : undefined
                                  }
                                >
                                  {tr.title}
                                </p>
                              </div>
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => void handleQueueSingleTrack(tr, e)}
                                  title={t('common.addToQueue')}
                                  aria-label={`${t('common.addToQueue')}: ${tr.title}`}
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/12 transition-all"
                                >
                                  {justQueued ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Plus className="w-3 h-3" />
                                  )}
                                </button>
                                <span className="text-[11px] font-mono-tabular text-zinc-400 min-w-[32px] text-right">
                                  {formatTime(tr.duration)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </article>
            </div>

            {/* ROW 3: E. Up Next + F. Personal Discovery */}
            <div className="grid grid-cols-1 @[640px]:grid-cols-12 gap-3">
              {/* E. Up Next */}
              <article
                data-testid="hub-up-next"
                className="@[640px]:col-span-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 truncate">
                      {t('hub.upNext')} ·{' '}
                      <span className="tabular-nums">{upNextEntries.length}</span>
                    </h3>
                    {queueContextLabel && (
                      <p className="text-[11px] text-zinc-300/80 truncate">
                        {t('queue.upNextContext', { source: queueContextLabel })}
                      </p>
                    )}
                  </div>
                </div>

                {upNextEntries.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-5 text-center leading-relaxed">
                    {t('hub.upNextEmpty')}
                  </p>
                ) : (
                  <div className="max-h-[215px] overflow-y-auto vybe-scroll divide-y divide-white/[0.06] pr-0.5">
                    {upNextEntries.slice(0, 14).map((entry) => {
                      const canMoveUp =
                        entry.kind === 'manual'
                          ? !entry.syncedRemote && entry.manualIndex > 0
                          : entry.contextIndex >
                            (queueIndex >= 0 ? queueIndex + 1 : 0);
                      const canMoveDown =
                        entry.kind === 'manual'
                          ? !entry.syncedRemote &&
                            entry.manualIndex < manualQueue.length - 1
                          : entry.contextIndex < queue.length - 1;

                      return (
                        <div
                          key={entry.key}
                          onClick={() => {
                            if (entry.kind === 'manual') {
                              playManualQueueItem(entry.manualUid);
                            } else {
                              playQueueIndex(entry.contextIndex);
                            }
                          }}
                          className="group flex items-center gap-2 py-1.5 px-1.5 rounded-lg hover:bg-white/[0.07] cursor-pointer transition-colors min-w-0"
                        >
                          <ArtworkImage
                            src={entry.track.artwork}
                            alt={entry.track.title}
                            className="w-8 h-8 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-white truncate">
                              {entry.track.title}
                            </p>
                            <p className="text-[10px] text-zinc-400 truncate">
                              {entry.track.artistName}
                              {entry.kind === 'manual'
                                ? ` · ${t('queue.manualSection')}`
                                : ''}
                            </p>
                          </div>
                          <div
                            className="flex items-center gap-0.5 shrink-0 opacity-85 group-hover:opacity-100"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canMoveUp && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (entry.kind === 'manual') {
                                    moveManualQueueItem(
                                      entry.manualIndex,
                                      entry.manualIndex - 1
                                    );
                                  } else {
                                    moveQueueItem(
                                      entry.contextIndex,
                                      entry.contextIndex - 1
                                    );
                                  }
                                }}
                                aria-label={t('common.moveUp')}
                                title={t('common.moveUp')}
                                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/12"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                            )}
                            {canMoveDown && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (entry.kind === 'manual') {
                                    moveManualQueueItem(
                                      entry.manualIndex,
                                      entry.manualIndex + 1
                                    );
                                  } else {
                                    moveQueueItem(
                                      entry.contextIndex,
                                      entry.contextIndex + 1
                                    );
                                  }
                                }}
                                aria-label={t('common.moveDown')}
                                title={t('common.moveDown')}
                                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/12"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            )}
                            {!(entry.kind === 'manual' && entry.syncedRemote) && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (entry.kind === 'manual') {
                                    removeManualQueueItem(entry.manualUid);
                                  } else {
                                    removeFromQueue(entry.contextIndex);
                                  }
                                }}
                                aria-label={t('queue.removeFromQueue')}
                                title={t('queue.removeFromQueue')}
                                className="p-1 rounded text-zinc-400 hover:text-rose-300 hover:bg-white/12"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>

              {/* F. Personal Discovery */}
              <article
                data-testid="hub-personal-discovery"
                className="@[640px]:col-span-7 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2.5 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 truncate">
                      {t('hub.personalDiscovery')}
                    </h3>
                    <div className="flex items-center p-0.5 rounded-lg bg-white/[0.06] border border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setDiscoveryTab('tracks')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap ${
                          discoveryTab === 'tracks'
                            ? 'bg-white/18 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {t('search.songs')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscoveryTab('albums')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap ${
                          discoveryTab === 'albums'
                            ? 'bg-white/18 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {t('search.albums')}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('discover')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{t('hub.openDiscover')}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>

                {discoveryTab === 'tracks' ? (
                  personalDiscovery.tracks.length === 0 ? (
                    <div className="py-5 px-2 text-center space-y-2.5">
                      <p className="text-xs text-zinc-400">
                        {spAuthenticated
                          ? t('hub.emptyAuthenticated')
                          : t('hub.emptyUnauthenticated')}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {spAuthenticated ? (
                          <button
                            type="button"
                            onClick={() => navigateTo('discover')}
                            className="px-3 py-1.5 rounded-xl bg-white/14 hover:bg-white/22 text-xs font-medium text-white whitespace-nowrap"
                          >
                            {t('hub.openDiscover')}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void startSpotifyAuthPopup().then(() =>
                                  refreshSpotifyStatus()
                                )
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 whitespace-nowrap"
                            >
                              {t('player.connectShort')}
                            </button>
                            <button
                              type="button"
                              onClick={() => localInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap"
                            >
                              <Upload className="w-3 h-3" />
                              <span>{t('hub.uploadLocal')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-[215px] overflow-y-auto vybe-scroll divide-y divide-white/[0.06] pr-0.5">
                      {personalDiscovery.tracks.slice(0, 12).map((tr, idx) => {
                        const justQueued = queuedFeedbackId === tr.id;
                        return (
                          <div
                            key={`${tr.id}-${idx}`}
                            onClick={() =>
                              playTrackList(
                                personalDiscovery.tracks,
                                idx,
                                false,
                                t('hub.personalDiscovery')
                              )
                            }
                            className="group flex items-center justify-between gap-2 py-1.5 px-1.5 rounded-lg hover:bg-white/[0.07] cursor-pointer transition-colors min-w-0"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <ArtworkImage
                                src={tr.artwork}
                                alt={tr.title}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-white truncate">
                                  {tr.title}
                                </p>
                                <p className="text-[10px] text-zinc-400 truncate">
                                  {tr.artistName}
                                </p>
                              </div>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={(e) => void handleQueueSingleTrack(tr, e)}
                                title={t('common.addToQueue')}
                                aria-label={`${t('common.addToQueue')}: ${tr.title}`}
                                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/12 transition-colors"
                              >
                                {justQueued ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Plus className="w-3 h-3" />
                                )}
                              </button>
                              <span className="text-[11px] font-mono-tabular text-zinc-400 min-w-[32px] text-right">
                                {formatTime(tr.duration)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : personalDiscovery.albums.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-6 text-center">
                    {spAuthenticated
                      ? t('hub.emptyAuthenticated')
                      : t('hub.connectBanner')}
                  </p>
                ) : (
                  <div className="max-h-[215px] overflow-y-auto vybe-scroll grid grid-cols-1 @[420px]:grid-cols-2 gap-2 pr-0.5">
                    {personalDiscovery.albums.slice(0, 8).map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() => navigateTo('album', { albumId: alb.id })}
                        className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-left transition-colors min-w-0"
                      >
                        <ArtworkImage
                          src={alb.artwork}
                          alt={alb.title}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {alb.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate tabular-nums">
                            {alb.artistName}
                            {alb.releaseDate
                              ? ` · ${alb.releaseDate.slice(0, 4)}`
                              : ''}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
