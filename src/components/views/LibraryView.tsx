import {
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  Disc3,
  Heart,
  History,
  Info,
  Link2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import { inspectPodcastByRssApi } from '../../services/podcastProvider';
import { startSpotifyAuthPopup } from '../../services/spotifyProvider';
import {
  LibraryPlaylistSortMode,
  Playlist,
  PodcastEpisode,
  SpotifyAlbumSummary,
  SpotifyPlaylistSummary,
  Track,
} from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';
import { PlaylistArtwork } from '../PlaylistArtwork';
import { PlaylistEditorModal } from '../PlaylistEditorModal';
import { RatingBadge } from '../RatingBadge';
import { SongRowContextMenu } from '../SongRowContextMenu';

type LibraryTab =
  | 'playlists'
  | 'favorites'
  | 'albums'
  | 'history'
  | 'local'
  | 'podcasts';

interface UnifiedPlaylistCard {
  id: string;
  kind: 'local' | 'spotify';
  title: string;
  subtitle: string;
  trackCount: number;
  totalDuration: number;
  lastPlayedAt: number;
  playCount: number;
  addedAt: number;
  localPlaylist?: Playlist;
  localArtworks?: string[];
  spotifyPlaylist?: SpotifyPlaylistSummary;
}

function readInitialLibraryTab(): LibraryTab {
  try {
    const stored = window.sessionStorage.getItem('vybe_library_initial_tab');
    if (stored) {
      window.sessionStorage.removeItem('vybe_library_initial_tab');
      if (
        stored === 'playlists' ||
        stored === 'favorites' ||
        stored === 'albums' ||
        stored === 'history' ||
        stored === 'local' ||
        stored === 'podcasts'
      ) {
        return stored;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return 'playlists';
}

export function LibraryView() {
  const {
    playlists,
    favorites,
    savedAlbums,
    homeFeed,
    localAudioTracks,
    getTrackById,
    playPlaylist,
    playTrackList,
    toggleFavoriteTrack,
    toggleSaveAlbum,
    currentTrack,
    isPlaying,
    togglePlay,
    navigateTo,
    libraryTab,
    setLibraryTab,
    settings,
    updateSettings,
    playlistUsage,
    spotifyStatus,
    refreshSpotifyStatus,
    recentlyPlayedHistory,
    recentlyPlayedLoading,
    recentlyPlayedError,
    recentlyPlayedNeedsScope,
    recentlyPlayedLastSyncedAt,
    refreshRecentlyPlayed,
    playLocalMediaFile,
    localLibraryQuota,
    localTracksLoading,
    refreshLocalTracks,
    uploadLocalAudioTrack,
    deleteLocalTrack,
    openLocalTrackEditor,
    isFavoriteTrack,
    podcastLibrary,
    podcastLibraryLoading,
    refreshPodcastLibrary,
    clearPodcastHistory,
    unfollowPodcastShow,
    savePodcastEpisodeAction,
    unsavePodcastEpisodeAction,
    isEpisodeSaved,
    playPodcastEpisode,
  } = useVybe();
  const { t, formatPlayedAt } = useTranslation();

  const [tab, setTab] = useState<LibraryTab>(() => {
    try {
      if (window.sessionStorage.getItem('vybe_library_initial_tab')) {
        return readInitialLibraryTab();
      }
    } catch {
      // Ignore storage access errors
    }
    return libraryTab || 'playlists';
  });

  useEffect(() => {
    if (libraryTab) {
      setTab(libraryTab);
    }
  }, [libraryTab]);

  const handleSelectTab = (nextTab: LibraryTab) => {
    setTab(nextTab);
    setLibraryTab(nextTab);
  };
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [dragOverLocal, setDragOverLocal] = useState(false);
  const [spotifyTipOpen, setSpotifyTipOpen] = useState(false);
  const [rssOpen, setRssOpen] = useState(false);
  const [rssUrl, setRssUrl] = useState('');
  const [rssLoading, setRssLoading] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);
  const [confirmDeleteLocalId, setConfirmDeleteLocalId] = useState<string | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [repairTargetTrackId, setRepairTargetTrackId] = useState<string | null>(null);
  const [uploadQueue, setUploadQueue] = useState<
    Array<{
      uid: string;
      name: string;
      file?: File;
      replaceTrackId?: string;
      pct: number;
      status: 'uploading' | 'done' | 'duplicate' | 'repaired' | 'error';
      error?: string;
      abortCtrl?: AbortController;
    }>
  >([]);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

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

  const enqueueAudioUpload = async (
    af: File,
    replaceTrackId?: string,
    reuseUid?: string
  ) => {
    const uid = reuseUid || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const abortCtrl = new AbortController();
    setUploadQueue((prev) => {
      const entry = {
        uid,
        name: af.name,
        file: af,
        replaceTrackId,
        pct: 0,
        status: 'uploading' as const,
        abortCtrl,
      };
      if (reuseUid && prev.some((x) => x.uid === reuseUid)) {
        return prev.map((x) => (x.uid === reuseUid ? entry : x));
      }
      return [entry, ...prev];
    });

    const res = await uploadLocalAudioTrack(
      af,
      (pct) => {
        setUploadQueue((prev) =>
          prev.map((item) => (item.uid === uid ? { ...item, pct } : item))
        );
      },
      abortCtrl.signal,
      replaceTrackId ? { replaceTrackId } : undefined
    );

    setUploadQueue((prev) =>
      prev.map((item) =>
        item.uid === uid
          ? {
              ...item,
              pct: res.ok ? 100 : item.pct,
              status: res.ok
                ? res.repaired
                  ? 'repaired'
                  : res.duplicate
                    ? 'duplicate'
                    : 'done'
                : 'error',
              error: res.error,
              abortCtrl: undefined,
            }
          : item
      )
    );
  };

  const handleSelectedLocalFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files || []);
    if (arr.length === 0) return;

    const videoFiles: File[] = [];
    const audioFiles: File[] = [];
    for (const f of arr) {
      const isVideo =
        f.type.startsWith('video/') ||
        /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(f.name);
      if (isVideo) {
        videoFiles.push(f);
      } else {
        audioFiles.push(f);
      }
    }

    for (const vf of videoFiles) {
      playLocalMediaFile(vf);
    }

    for (const af of audioFiles) {
      await enqueueAudioUpload(af);
    }
  };

  useEffect(() => {
    if (
      tab === 'history' &&
      spAuthenticated &&
      recentlyPlayedHistory.length === 0 &&
      !recentlyPlayedLoading &&
      !recentlyPlayedError
    ) {
      void refreshRecentlyPlayed(false);
    }
  }, [
    tab,
    spAuthenticated,
    recentlyPlayedHistory.length,
    recentlyPlayedLoading,
    recentlyPlayedError,
    refreshRecentlyPlayed,
  ]);

  const favoriteTracks = favorites
    .map((id) => getTrackById(id))
    .filter((t): t is Track => Boolean(t));

  const savedAlbumCards = useMemo(() => {
    const byId = new Map<string, SpotifyAlbumSummary>();
    if (homeFeed) {
      for (const alb of homeFeed.savedAlbums) {
        byId.set(alb.id, alb);
      }
      for (const alb of homeFeed.newReleases) {
        if (savedAlbums.includes(alb.id) && !byId.has(alb.id)) {
          byId.set(alb.id, alb);
        }
      }
    }
    return Array.from(byId.values());
  }, [homeFeed, savedAlbums]);

  const spotifyPlaylists = useMemo(
    () => homeFeed?.playlists || [],
    [homeFeed?.playlists]
  );

  const librarySortMode: LibraryPlaylistSortMode =
    settings.libraryPlaylistSort || 'recently-played';

  const sortedPlaylists = useMemo<UnifiedPlaylistCard[]>(() => {
    const items: UnifiedPlaylistCard[] = [];

    playlists.forEach((pl, idx) => {
      const resolvedTracks = pl.trackIds
        .map((id) => getTrackById(id))
        .filter((tr): tr is Track => Boolean(tr));
      const totalDuration = resolvedTracks.reduce(
        (sum, tr) => sum + tr.duration,
        0
      );
      const usage = playlistUsage[pl.id];
      items.push({
        id: pl.id,
        kind: 'local',
        title: pl.name,
        subtitle: pl.description || t('library.customPlaylistDesc'),
        trackCount: pl.trackIds.length,
        totalDuration,
        lastPlayedAt: usage?.lastPlayedAt ?? 0,
        playCount: usage?.playCount ?? 0,
        addedAt: Number.isFinite(pl.createdAt) ? pl.createdAt : playlists.length - idx,
        localPlaylist: pl,
        localArtworks: resolvedTracks.map((tr) => tr.artwork),
      });
    });

    spotifyPlaylists.forEach((pl, idx) => {
      const usage = playlistUsage[pl.id] || playlistUsage[pl.spotifyId];
      items.push({
        id: pl.id,
        kind: 'spotify',
        title: pl.title,
        subtitle: pl.ownerName,
        trackCount: pl.trackCount,
        totalDuration: 0,
        lastPlayedAt: usage?.lastPlayedAt ?? 0,
        playCount: usage?.playCount ?? 0,
        addedAt: spotifyPlaylists.length - idx,
        spotifyPlaylist: pl,
      });
    });

    return items.sort((a, b) => {
      if (librarySortMode === 'recently-played') {
        if (b.lastPlayedAt !== a.lastPlayedAt) {
          return b.lastPlayedAt - a.lastPlayedAt;
        }
        if (b.playCount !== a.playCount) {
          return b.playCount - a.playCount;
        }
        return a.title.localeCompare(b.title);
      }
      if (librarySortMode === 'most-played') {
        if (b.playCount !== a.playCount) {
          return b.playCount - a.playCount;
        }
        if (b.lastPlayedAt !== a.lastPlayedAt) {
          return b.lastPlayedAt - a.lastPlayedAt;
        }
        return a.title.localeCompare(b.title);
      }
      if (librarySortMode === 'alphabetical') {
        return a.title.localeCompare(b.title);
      }
      // recently-added
      if (a.kind !== b.kind && (a.addedAt > 1_000_000 || b.addedAt > 1_000_000)) {
        return b.addedAt - a.addedAt;
      }
      if (b.addedAt !== a.addedAt) {
        return b.addedAt - a.addedAt;
      }
      return a.title.localeCompare(b.title);
    });
  }, [playlists, spotifyPlaylists, playlistUsage, librarySortMode, getTrackById, t]);

  const handleConnectSpotify = async () => {
    await startSpotifyAuthPopup();
    await refreshSpotifyStatus();
  };

  const formatTrackSubtitle = (track: Track) => {
    const artistNames =
      track.artists && track.artists.length > 0
        ? track.artists.map((a) => a.name).join(', ')
        : track.artistName;
    return track.albumTitle ? `${artistNames} · ${track.albumTitle}` : artistNames;
  };

  const tabOptions: { id: LibraryTab; label: string }[] = [
    { id: 'playlists', label: t('library.tabPlaylists') },
    { id: 'favorites', label: t('library.tabFavorites') },
    { id: 'albums', label: t('library.tabAlbums') },
    { id: 'podcasts', label: t('library.tabPodcasts') },
    { id: 'history', label: t('library.tabHistory') },
    { id: 'local', label: t('library.tabLocal') },
  ];

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              {t('library.title')}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1 tabular-nums">
              {t('library.summaryLine', {
                playlists: playlists.length + spotifyPlaylists.length,
                favorites: favoriteTracks.length,
                albums: savedAlbumCards.length,
              })}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/[0.08] overflow-x-auto no-scrollbar max-w-full">
              {tabOptions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-0 ${
                    tab === item.id
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                handleSelectTab('playlists');
                setCreatorOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold vybe-adaptive-accent active:scale-95 whitespace-nowrap self-start sm:self-auto min-h-[40px] sm:min-h-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t('library.createPlaylist')}</span>
            </button>
          </div>
        </div>

        {/* Tab: Playlists */}
        {tab === 'playlists' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                {t('library.vybeAndSpotifyPlaylists')}
              </h2>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 shrink-0">
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('library.sortLabel')}:</span>
                </span>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                  {(
                    [
                      {
                        id: 'recently-played',
                        label: t('library.sortRecentlyPlayed'),
                      },
                      {
                        id: 'most-played',
                        label: t('library.sortMostPlayed'),
                      },
                      {
                        id: 'alphabetical',
                        label: t('library.sortAlphabetical'),
                      },
                      {
                        id: 'recently-added',
                        label: t('library.sortRecentlyAdded'),
                      },
                    ] as const
                  ).map((opt) => {
                    const active = librarySortMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSettings({ libraryPlaylistSort: opt.id })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all ${
                          active
                            ? 'vybe-adaptive-selected'
                            : 'text-zinc-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {sortedPlaylists.length === 0 ? (
              <div className="py-12 px-4 text-center text-zinc-400 text-sm vybe-glass-subtle rounded-2xl space-y-3">
                <p>{t('library.playlistsEmptyBody')}</p>
                <button
                  type="button"
                  onClick={() => setCreatorOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('library.createFirstPlaylist')}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortedPlaylists.map((item) => (
                    <div
                      key={item.id}
                      onClick={() =>
                        navigateTo('playlist', { playlistId: item.id })
                      }
                      className="group p-4 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors cursor-pointer flex flex-col justify-between gap-4 border border-white/[0.06]"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 shrink-0 ring-1 ring-white/10 flex items-center justify-center">
                          {item.kind === 'local' && item.localPlaylist ? (
                            <PlaylistArtwork
                              customArtwork={item.localPlaylist.customArtwork}
                              trackArtworks={item.localArtworks || []}
                              alt={item.title}
                              className="w-full h-full"
                            />
                          ) : item.spotifyPlaylist?.artwork ? (
                            <ArtworkImage
                              src={item.spotifyPlaylist.artwork}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <Disc3 className="w-7 h-7 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border ${
                                item.kind === 'spotify'
                                  ? 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300'
                                  : 'vybe-adaptive-subtle'
                              }`}
                            >
                              {item.kind === 'spotify' ? 'Spotify' : 'VYBE'}
                            </span>
                          </div>
                          <h3 className="font-display text-base font-semibold text-white truncate mt-1.5">
                            {item.title}
                          </h3>
                          <p className="text-xs text-zinc-400 line-clamp-1 mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/10">
                        <span className="text-xs text-zinc-400 tabular-nums">
                          {t('album.tracksCount', { count: item.trackCount })}
                          {item.totalDuration > 0
                            ? ` · ${formatTotalDuration(item.totalDuration)}`
                            : ''}
                        </span>

                        {item.kind === 'local' ? (
                          <button
                            type="button"
                            disabled={item.trackCount === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              playPlaylist(item.id, 0);
                            }}
                            aria-label={`${t('common.play')} ${item.title}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/25 text-white disabled:opacity-35 transition-colors"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>{t('common.play')}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium vybe-adaptive-text group-hover:text-white transition-colors">
                            {t('search.openPlaylist')}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Favorites */}
        {tab === 'favorites' && (
          <div>
            {favoriteTracks.length === 0 ? (
              <div className="py-14 text-center space-y-1.5">
                <p className="text-sm font-medium text-zinc-200">
                  {t('library.favoritesEmptyTitle')}
                </p>
                <p className="text-xs text-zinc-400">
                  {t('library.favoritesEmptyBody')}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {favoriteTracks.map((track, idx) => {
                  const isActive = currentTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      onClick={() =>
                        isActive
                          ? togglePlay()
                          : playTrackList(favoriteTracks, idx)
                      }
                      className={`group flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                        isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                          <ArtworkImage
                            src={track.artwork}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            {isActive && isPlaying ? (
                              <Pause className="w-4 h-4 text-white fill-white" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                            )}
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-white truncate">
                            {track.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {formatTrackSubtitle(track)}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <RatingBadge track={track} compact />
                        <button
                          type="button"
                          onClick={() => toggleFavoriteTrack(track.id)}
                          aria-label={t('common.removeFavorite')}
                          className="p-2 sm:p-1.5 rounded-lg text-rose-400 hover:bg-white/10"
                        >
                          <Heart className="w-4 h-4 fill-rose-400" />
                        </button>
                        <SongRowContextMenu
                          track={track}
                          onPlay={() => playTrackList(favoriteTracks, idx)}
                        />
                        <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                          {formatTime(track.duration)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab: Saved Albums */}
        {tab === 'albums' && (
          <div>
            {savedAlbumCards.length === 0 ? (
              <div className="py-14 text-center space-y-1.5">
                <p className="text-sm font-medium text-zinc-200">
                  {t('library.albumsEmptyTitle')}
                </p>
                <p className="text-xs text-zinc-400">
                  {t('library.albumsEmptyBody')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {savedAlbumCards.map((album) => (
                  <div
                    key={album.id}
                    onClick={() => navigateTo('album', { albumId: album.id })}
                    className="group p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square rounded-xl overflow-hidden mb-3 bg-zinc-900">
                      <ArtworkImage
                        src={album.artwork}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSaveAlbum(album.id);
                        }}
                        aria-label={t('common.removeAlbum')}
                        className="absolute top-2 right-2 p-2 rounded-lg bg-black/55 text-white hover:bg-black/80"
                      >
                        <Bookmark className="w-3.5 h-3.5 fill-white" />
                      </button>
                    </div>
                    <p className="text-sm font-semibold text-white truncate">
                      {album.title}
                    </p>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {album.artistName}
                      {album.releaseDate
                        ? ` · ${album.releaseDate.slice(0, 4)}`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Spotify Listening History */}
        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <History className="w-4 h-4 text-zinc-400" />
                  <h2 className="font-display text-base font-semibold text-white">
                    {t('library.historyTitle')}
                  </h2>
                  {recentlyPlayedLastSyncedAt && (
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      ·{' '}
                      {t('library.historyLastSynced', {
                        time: formatPlayedAt(
                          new Date(recentlyPlayedLastSyncedAt).toISOString()
                        ),
                      })}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('library.historySubtitle')}
                </p>
              </div>

              {spAuthenticated && (
                <div className="flex items-center gap-2">
                  {recentlyPlayedHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => playTrackList(recentlyPlayedHistory, 0)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>{t('common.playAll')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshRecentlyPlayed(true)}
                    disabled={recentlyPlayedLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        recentlyPlayedLoading ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{t('common.refresh')}</span>
                  </button>
                </div>
              )}
            </div>

            {!spAuthenticated ? (
              <div className="py-12 px-4 text-center vybe-glass-subtle rounded-2xl space-y-3">
                <Sparkles className="w-7 h-7 text-emerald-300 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    {t('library.historyConnectTitle')}
                  </p>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    {t('library.historyConnectBody')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  {t('nav.connectSpotify')}
                </button>
              </div>
            ) : recentlyPlayedNeedsScope ? (
              <div className="py-8 px-4 vybe-glass-subtle rounded-2xl border border-amber-400/25 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-amber-200">
                    {t('library.historyScopeTitle')}
                  </p>
                  <p className="text-xs text-zinc-300">
                    {t('library.historyScopeBody')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors shrink-0"
                >
                  {t('home.reconnectSpotify')}
                </button>
              </div>
            ) : recentlyPlayedError ? (
              <div className="p-4 vybe-glass-subtle rounded-2xl border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{recentlyPlayedError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshRecentlyPlayed(true)}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium"
                >
                  {t('common.retry')}
                </button>
              </div>
            ) : recentlyPlayedLoading && recentlyPlayedHistory.length === 0 ? (
              <div className="py-14 flex flex-col items-center gap-3 text-zinc-300">
                <Loader2 className="w-6 h-6 animate-spin" />
                <p className="text-xs">{t('common.loading')}</p>
              </div>
            ) : recentlyPlayedHistory.length === 0 ? (
              <div className="py-14 text-center vybe-glass-subtle rounded-2xl space-y-1.5 px-4">
                <p className="text-sm font-medium text-zinc-200">
                  {t('library.historyEmptyTitle')}
                </p>
                <p className="text-xs text-zinc-400">
                  {t('library.historyEmptyBody')}
                </p>
              </div>
            ) : (
              <>
                <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('library.historyNotice')}</span>
                </p>
                <div className="space-y-1">
                  {recentlyPlayedHistory.map((track, idx) => {
                    const isActive = currentTrack?.id === track.id;
                    const liked = isFavoriteTrack(track.id);
                    const playable = track.isPlayable !== false;
                    const playedLabel = formatPlayedAt(track.playedAt);

                    return (
                      <div
                        key={`${track.id}-${track.playedAt || idx}`}
                        onClick={() => {
                          if (!playable) return;
                          if (isActive) togglePlay();
                          else playTrackList(recentlyPlayedHistory, idx);
                        }}
                        className={`group flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors ${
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
                            <p className="text-sm font-medium text-white truncate">
                              {track.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {formatTrackSubtitle(track)}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {playedLabel && (
                            <span className="hidden md:inline-block px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] text-zinc-300 tabular-nums mr-1">
                              {playedLabel}
                            </span>
                          )}
                          <RatingBadge track={track} compact />
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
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
                              playTrackList(recentlyPlayedHistory, idx);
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
              </>
            )}
          </div>
        )}

        {/* Tab: Personal Local Audio Library */}
        {tab === 'local' && (
          <div className="space-y-4">
            {/* Header + Upload CTA + Storage Quota */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                  {t('library.loadedLocalFiles')}
                </h2>
                <p className="text-xs text-zinc-400">
                  {t('localLib.subtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={localTracksLoading}
                  onClick={() => void refreshLocalTracks()}
                  aria-label={t('common.refresh')}
                  className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl vybe-glass-subtle border border-white/12 hover:bg-white/15 text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${localTracksLoading ? 'animate-spin' : ''}`}
                  />
                </button>
                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept="audio/mpeg,.mp3,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    const targetId = repairTargetTrackId;
                    setRepairTargetTrackId(null);
                    e.target.value = '';
                    if (file && targetId) {
                      void enqueueAudioUpload(file, targetId);
                    }
                  }}
                />
                <input
                  ref={localFileInputRef}
                  type="file"
                  multiple
                  accept="audio/mpeg,.mp3,audio/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleSelectedLocalFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold vybe-adaptive-accent whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('library.uploadLocal')}</span>
                </button>
              </div>
            </div>

            {/* Quota + Persistence Banner */}
            <div className="rounded-2xl vybe-glass-subtle border border-white/12 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-200">
                  {t('localLib.storageQuotaLabel')}
                </span>
                <span className="font-mono-tabular text-zinc-300">
                  {(localLibraryQuota.usedBytes / (1024 * 1024)).toFixed(1)} MB /{' '}
                  {(localLibraryQuota.quotaBytes / (1024 * 1024)).toFixed(0)} MB ·{' '}
                  {t('localLib.maxFileCap', {
                    mb: Math.round(
                      localLibraryQuota.maxFileBytes / (1024 * 1024)
                    ),
                  })}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (localLibraryQuota.usedBytes /
                          Math.max(1, localLibraryQuota.quotaBytes)) *
                          100
                      )
                    )}%`,
                    background: 'var(--vybe-accent-text)',
                  }}
                />
              </div>
              {localLibraryQuota.storage && (
                localLibraryQuota.storage.ephemeralFallbackBlocked ||
                localLibraryQuota.storage.uploadReady === false ? (
                  <div className="rounded-xl bg-amber-500/12 border border-amber-400/30 px-3 py-2.5 space-y-1 text-[11px] text-amber-100">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('localLib.storageBlockedTitle')}</span>
                    </div>
                    <p className="text-amber-100/85 leading-relaxed">
                      {t('localLib.storageBlockedBody', {
                        vars:
                          localLibraryQuota.storage.missingS3EnvVars?.join(', ') ||
                          'S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, S3_ENDPOINT, S3_REGION',
                        optional:
                          localLibraryQuota.storage.optionalS3EnvVars?.join(', ') ||
                          'S3_FORCE_PATH_STYLE, S3_BUCKET_QUOTA_BYTES',
                      })}
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
                    <span>
                      {(localLibraryQuota.storage.persistentAcrossRedeploys ??
                        localLibraryQuota.storage.persistent)
                        ? t('localLib.storagePersistentNotice', {
                            target: `${localLibraryQuota.storage.providerLabel || 'Backblaze B2'}: ${localLibraryQuota.storage.bucketName || localLibraryQuota.storage.bucket || 'vybe-user-audio'}`,
                          })
                        : t('localLib.storageEphemeralNotice', {
                            target:
                              localLibraryQuota.storage.rootDir || '.vybe-storage',
                          })}
                    </span>
                  </p>
                )
              )}
            </div>

            {/* Drag-and-Drop MP3 Upload Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverLocal(true);
              }}
              onDragLeave={() => setDragOverLocal(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverLocal(false);
                if (e.dataTransfer.files?.length) {
                  void handleSelectedLocalFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => localFileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  localFileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors space-y-1.5 ${
                dragOverLocal
                  ? 'vybe-adaptive-subtle border-white/60'
                  : 'border-white/18 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/35'
              }`}
            >
              <Upload className="w-5 h-5 mx-auto vybe-adaptive-text" />
              <p className="text-xs font-semibold text-white">
                {t('localLib.dropzoneTitle')}
              </p>
              <p className="text-[11px] text-zinc-400">
                {t('localLib.dropzoneSubtitle')}
              </p>
            </div>

            {/* Active / Recent Upload Progress List */}
            {uploadQueue.length > 0 && (
              <div className="space-y-2">
                {uploadQueue.map((item) => (
                  <div
                    key={item.uid}
                    className="rounded-xl bg-black/35 border border-white/12 px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-white truncate">
                        {item.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.status === 'uploading' && (
                          <>
                            <span className="font-mono-tabular text-[11px] vybe-adaptive-text">
                              {item.pct}%
                            </span>
                            <button
                              type="button"
                              onClick={() => item.abortCtrl?.abort()}
                              className="text-[11px] text-rose-300 hover:text-rose-200 px-2 py-0.5 rounded bg-rose-500/15"
                            >
                              {t('common.cancel')}
                            </button>
                          </>
                        )}
                        {(item.status === 'done' ||
                          item.status === 'duplicate' ||
                          item.status === 'repaired') && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {item.status === 'repaired'
                                ? t('localLib.uploadRepaired')
                                : item.status === 'duplicate'
                                  ? t('localLib.uploadDuplicate')
                                  : t('localLib.uploadDone')}
                            </span>
                          </span>
                        )}
                        {item.status === 'error' && (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-rose-300 text-right">
                              {item.error || t('localLib.uploadFailed')}
                            </span>
                            {item.file && (
                              <button
                                type="button"
                                onClick={() =>
                                  void enqueueAudioUpload(
                                    item.file!,
                                    item.replaceTrackId,
                                    item.uid
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-white bg-white/12 hover:bg-white/20 px-2 py-0.5 rounded"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{t('common.retry')}</span>
                              </button>
                            )}
                          </div>
                        )}
                        {item.status !== 'uploading' && (
                          <button
                            type="button"
                            onClick={() =>
                              setUploadQueue((prev) =>
                                prev.filter((x) => x.uid !== item.uid)
                              )
                            }
                            aria-label={t('common.close')}
                            className="text-zinc-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {item.status === 'uploading' && (
                      <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${item.pct}%`,
                            background: 'var(--vybe-accent-text)',
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Personal Uploaded Tracks List */}
            {localAudioTracks.length === 0 ? (
              <div className="py-12 px-4 text-center vybe-glass-subtle rounded-2xl space-y-1.5">
                <p className="text-sm font-medium text-zinc-200">
                  {t('library.localEmptyTitle')}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {t('library.localEmptyBody')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {localAudioTracks.map((tr, idx) => {
                  const isActive = currentTrack?.id === tr.id;
                  const liked = isFavoriteTrack(tr.id);
                  const isServerPersistent = tr.id.startsWith('local-trk-');
                  const mediaMissing =
                    isServerPersistent &&
                    (tr.isPlayable === false || tr.mediaAvailable === false);
                  const confirmingDel = confirmDeleteLocalId === tr.id;

                  return (
                    <div
                      key={tr.id}
                      onClick={() =>
                        isActive
                          ? togglePlay()
                          : playTrackList(localAudioTracks, idx, false, 'Local Audio')
                      }
                      className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl cursor-pointer transition-colors border ${
                        mediaMissing
                          ? 'bg-amber-500/8 border-amber-400/25 hover:bg-amber-500/12'
                          : isActive
                            ? 'vybe-adaptive-subtle'
                            : 'vybe-glass-subtle border-white/10 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center border border-white/10">
                          {tr.artwork ? (
                            <ArtworkImage
                              src={tr.artwork}
                              alt={tr.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-5 h-5 text-zinc-400" />
                          )}
                          <div
                            className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                              isActive
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            {mediaMissing ? (
                              <AlertTriangle className="w-4 h-4 text-amber-300" />
                            ) : isActive && isPlaying ? (
                              <Pause className="w-4 h-4 text-white fill-white" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-white truncate">
                              {tr.title}
                            </p>
                            {mediaMissing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[10px] font-medium text-amber-200 shrink-0">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>{t('localLib.mediaMissingBadge')}</span>
                              </span>
                            )}
                            {tr.spotifyArtistId && tr.spotifyArtistName && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateTo('artist', {
                                    artistId: `sp-art-${tr.spotifyArtistId}`,
                                    artistName: tr.spotifyArtistName || tr.artistName,
                                  });
                                }}
                                title={t('localLib.linkedArtistTooltip', {
                                  name: tr.spotifyArtistName,
                                })}
                                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md vybe-adaptive-subtle border text-[10px] font-medium shrink-0 hover:brightness-125"
                              >
                                <Link2 className="w-2.5 h-2.5" />
                                <span className="truncate max-w-[110px]">
                                  {tr.spotifyArtistName}
                                </span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {tr.artistName}
                            {tr.albumTitle ? ` · ${tr.albumTitle}` : ''}
                            {tr.releaseYear ? ` · ${tr.releaseYear}` : ''}
                            {tr.notes ? ` · ${tr.notes}` : ''}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {mediaMissing && (
                          <button
                            type="button"
                            onClick={() => {
                              setRepairTargetTrackId(tr.id);
                              replaceFileInputRef.current?.click();
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/35 text-[11px] font-semibold text-amber-100 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Upload className="w-3 h-3" />
                            <span>{t('localLib.reuploadMp3Btn')}</span>
                          </button>
                        )}

                        <RatingBadge track={tr} compact />
                        <AddToPlaylistButton trackId={tr.id} trackObj={tr} compact />

                        <button
                          type="button"
                          onClick={() => toggleFavoriteTrack(tr.id, tr)}
                          aria-label={
                            liked ? t('common.removeFavorite') : t('common.favorite')
                          }
                          className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                            liked
                              ? 'text-rose-400'
                              : 'text-zinc-400 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <Heart
                            className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                          />
                        </button>

                        {isServerPersistent && (
                          <button
                            type="button"
                            onClick={() => openLocalTrackEditor(tr)}
                            aria-label={t('localLib.editDetails')}
                            title={t('localLib.editDetails')}
                            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {isServerPersistent &&
                          (confirmingDel ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteLocalId(null);
                                void deleteLocalTrack(tr.id);
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-[11px] font-semibold text-white whitespace-nowrap"
                            >
                              {t('common.confirm')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLocalId(tr.id)}
                              aria-label={t('common.delete')}
                              title={t('common.delete')}
                              className="hidden sm:flex min-w-[38px] min-h-[38px] rounded-xl items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-rose-500/12 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}

                        <SongRowContextMenu
                          track={tr}
                          onPlay={() =>
                            playTrackList(localAudioTracks, idx, false, 'Local Audio')
                          }
                        />

                        <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                          {formatTime(tr.duration)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Collapsible Informational Guide for Spotify Desktop Local Files */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setSpotifyTipOpen((v) => !v)}
                aria-expanded={spotifyTipOpen}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-medium text-zinc-300 hover:text-white transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
                  <span>{t('localLib.spotifyDesktopTipTitle')}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    spotifyTipOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {spotifyTipOpen && (
                <div className="px-4 pb-3.5 pt-0.5 text-xs text-zinc-400 leading-relaxed space-y-1.5 border-t border-white/10">
                  <p>{t('localLib.spotifyDesktopTipBody')}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'podcasts' && (
          <div className="space-y-6">
            {/* Toolbar: RSS import + Refresh + Discover */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshPodcastLibrary()}
                  disabled={podcastLibraryLoading}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/12 text-xs font-medium text-zinc-200 flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      podcastLibraryLoading ? 'animate-spin' : ''
                    }`}
                  />
                  <span>{t('common.refresh')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRssOpen((v) => !v);
                    setRssError(null);
                  }}
                  aria-expanded={rssOpen}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/12 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{t('podcast.addRssToggle')}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('podcasts')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{t('podcast.discoverCta')}</span>
              </button>
            </div>

            {rssOpen && (
              <div className="rounded-2xl vybe-glass-subtle border border-white/15 p-3.5 space-y-2.5">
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
                    className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-black/35 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                  />
                  <button
                    type="button"
                    disabled={rssLoading || !rssUrl.trim()}
                    onClick={() => void handleImportRssFeed()}
                    className="min-h-[40px] px-4 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {rssLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('podcast.addRssSubmit')}</span>
                  </button>
                </div>
                {rssError && (
                  <p className="text-xs text-amber-300">{rssError}</p>
                )}
              </div>
            )}

            {podcastLibrary.continueListening.length === 0 &&
            podcastLibrary.followed.length === 0 &&
            podcastLibrary.savedEpisodes.length === 0 &&
            podcastLibrary.history.length === 0 ? (
              <div className="py-12 px-4 text-center vybe-glass-subtle rounded-2xl space-y-3">
                <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-white/[0.07] border border-white/12 text-zinc-300">
                  <Radio className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-white">
                  {t('podcast.emptyTitle')}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {t('podcast.emptyDesc')}
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('podcasts')}
                  className="min-h-[40px] px-5 py-2 rounded-full bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
                >
                  {t('podcast.discoverCta')}
                </button>
              </div>
            ) : (
              <>
                {/* 1. Continue Listening */}
                {podcastLibrary.continueListening.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                      {t('podcast.continueListening')}
                    </h2>
                    <div className="space-y-2">
                      {podcastLibrary.continueListening.map((prog) => {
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
                        const remainingSec = Math.max(
                          0,
                          (prog.durationSec || 0) - (prog.positionSec || 0)
                        );
                        const saved = isEpisodeSaved(ep.id);
                        return (
                          <div
                            key={prog.episodeId}
                            onClick={() =>
                              active
                                ? togglePlay()
                                : void playPodcastEpisode(ep, undefined, true)
                            }
                            className={`group flex items-center justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${
                              active
                                ? 'vybe-adaptive-subtle'
                                : 'vybe-glass-subtle border-white/10 hover:bg-white/[0.08]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
                                {prog.artwork ? (
                                  <ArtworkImage
                                    src={prog.artwork}
                                    alt={prog.episodeTitle}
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

                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-xs sm:text-sm font-semibold text-white truncate">
                                  {prog.episodeTitle}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigateTo('podcast', {
                                        podcastId: prog.podcastId,
                                        podcastFeedUrl: prog.feedUrl,
                                      });
                                    }}
                                    className="hover:text-white truncate max-w-[200px] text-left"
                                  >
                                    {prog.podcastTitle}
                                  </button>
                                  {remainingSec > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono-tabular">
                                        {t('podcast.timeLeft', {
                                          time: formatTime(remainingSec),
                                        })}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div className="h-1 w-full max-w-xs rounded-full bg-white/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.max(4, prog.completionPct))}%`,
                                      background: 'var(--vybe-accent-text)',
                                    }}
                                  />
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
                                  void playPodcastEpisode(ep, undefined, false)
                                }
                                title={t('podcast.startFromBeginning')}
                                aria-label={t('podcast.startFromBeginning')}
                                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (saved) {
                                    void unsavePodcastEpisodeAction(ep.id);
                                  } else {
                                    void savePodcastEpisodeAction(ep);
                                  }
                                }}
                                aria-label={
                                  saved
                                    ? t('podcast.savedEpisode')
                                    : t('podcast.saveEpisode')
                                }
                                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 shrink-0"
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

                {/* 2. Followed Shows */}
                {podcastLibrary.followed.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                      {t('podcast.followedShows')}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                      {podcastLibrary.followed.map((show) => (
                        <div
                          key={show.podcastId}
                          onClick={() =>
                            navigateTo('podcast', {
                              podcastId: show.podcastId,
                              podcastFeedUrl: show.feedUrl,
                            })
                          }
                          className="group relative vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 cursor-pointer transition-all space-y-2 border border-white/10"
                        >
                          <div className="aspect-square rounded-xl overflow-hidden bg-white/[0.06] flex items-center justify-center">
                            {show.artwork ? (
                              <ArtworkImage
                                src={show.artwork}
                                alt={show.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <Radio className="w-8 h-8 text-zinc-400" />
                            )}
                          </div>
                          <div className="min-w-0">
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
                            className="w-full min-h-[34px] rounded-xl bg-white/[0.06] hover:bg-white/15 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors"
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
                  <section className="space-y-3">
                    <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                      {t('podcast.savedEpisodes')}
                    </h2>
                    <div className="space-y-2">
                      {podcastLibrary.savedEpisodes.map((epRow) => {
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
                        return (
                          <div
                            key={epRow.episodeId}
                            onClick={() =>
                              active
                                ? togglePlay()
                                : void playPodcastEpisode(ep, undefined, true)
                            }
                            className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl border cursor-pointer transition-colors ${
                              active
                                ? 'vybe-adaptive-subtle'
                                : 'vybe-glass-subtle border-white/10 hover:bg-white/[0.08]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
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
                                <p className="text-xs sm:text-sm font-medium text-white truncate">
                                  {ep.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {ep.podcastTitle}
                                  {ep.durationSec > 0
                                    ? ` · ${formatTime(ep.durationSec)}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void unsavePodcastEpisodeAction(ep.id);
                              }}
                              aria-label={t('podcast.savedEpisode')}
                              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center vybe-adaptive-text hover:bg-white/10 shrink-0"
                            >
                              <BookmarkCheck className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 4. Podcast History */}
                {podcastLibrary.history.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                        {t('podcast.historyTitle')}
                      </h2>
                      {confirmClearHistory ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmClearHistory(false)}
                            className="min-h-[34px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/15 text-[11px] font-medium text-zinc-200"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmClearHistory(false);
                              void clearPodcastHistory();
                            }}
                            className="min-h-[34px] px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-[11px] font-semibold text-white"
                          >
                            {t('podcast.clearHistoryConfirm')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearHistory(true)}
                          className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/12 text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t('podcast.clearHistory')}</span>
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {podcastLibrary.history.slice(0, 20).map((item) => {
                        const ep: PodcastEpisode = {
                          id: item.episodeId,
                          podcastId: item.podcastId,
                          podcastTitle: item.podcastTitle,
                          publisher: item.podcastTitle,
                          feedUrl: item.feedUrl,
                          guid: item.episodeId,
                          title: item.episodeTitle,
                          description: '',
                          artwork: item.artwork,
                          enclosureUrl: item.enclosureUrl,
                          durationSec: item.durationSec,
                          publishedAt: item.lastPlayedAt,
                          playable: Boolean(item.enclosureUrl),
                        };
                        const active = currentTrack?.id === ep.id;
                        return (
                          <div
                            key={`${item.episodeId}-${item.lastPlayedAt}`}
                            onClick={() =>
                              active
                                ? togglePlay()
                                : void playPodcastEpisode(ep, undefined, !item.completed)
                            }
                            className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl vybe-glass-subtle border border-white/10 hover:bg-white/[0.08] cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
                                {item.artwork ? (
                                  <ArtworkImage
                                    src={item.artwork}
                                    alt={item.episodeTitle}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Radio className="w-4 h-4 text-zinc-400" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-medium text-white truncate">
                                  {item.episodeTitle}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {item.podcastTitle}
                                  {item.completed
                                    ? ` · ${t('podcast.completed')}`
                                    : item.completionPct > 0
                                      ? ` · ${t('podcast.percentPlayed', {
                                          pct: item.completionPct,
                                        })}`
                                      : ''}
                                  {item.lastPlayedAt
                                    ? ` · ${formatPlayedAt(new Date(item.lastPlayedAt).toISOString())}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <PlaylistEditorModal
        open={creatorOpen}
        mode="create"
        onClose={() => setCreatorOpen(false)}
        onSaved={(res) => navigateTo('playlist', { playlistId: res.id })}
      />
    </motion.div>
  );
}
