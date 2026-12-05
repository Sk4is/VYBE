import {
  AlertTriangle,
  Bookmark,
  Clock,
  CornerDownRight,
  Disc3,
  Heart,
  History,
  ListMusic,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import { startSpotifyAuthPopup } from '../../services/spotifyProvider';
import { SpotifyAlbumSummary, Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';
import { PlaylistArtwork } from '../PlaylistArtwork';
import { PlaylistEditorModal } from '../PlaylistEditorModal';

type LibraryTab = 'playlists' | 'favorites' | 'albums' | 'history' | 'local';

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
        stored === 'local'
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
    playNext,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    toggleSaveAlbum,
    currentTrack,
    isPlaying,
    togglePlay,
    navigateTo,
    settings,
    spotifyStatus,
    refreshSpotifyStatus,
    recentlyPlayedHistory,
    recentlyPlayedLoading,
    recentlyPlayedError,
    recentlyPlayedNeedsScope,
    recentlyPlayedLastSyncedAt,
    refreshRecentlyPlayed,
    playLocalMediaFile,
  } = useVybe();
  const { t, formatPlayedAt } = useTranslation();

  const [tab, setTab] = useState<LibraryTab>(() => readInitialLibraryTab());
  const [creatorOpen, setCreatorOpen] = useState(false);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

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

  const spotifyPlaylists = homeFeed?.playlists || [];

  const handleConnectSpotify = async () => {
    await startSpotifyAuthPopup();
    await refreshSpotifyStatus();
  };

  const renderTrackArtists = (track: Track) => {
    const list =
      track.artists && track.artists.length > 0
        ? track.artists
        : [
            {
              id: track.artistId,
              spotifyId: track.artistId.replace(/^sp-art-/, ''),
              name: track.artistName,
            },
          ];

    return (
      <span className="truncate">
        {list.map((a, idx) => (
          <span key={`${a.id}-${idx}`}>
            {idx > 0 && ', '}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigateTo('artist', {
                  artistId: a.id || undefined,
                  artistName: a.name,
                });
              }}
              className="hover:text-white hover:underline underline-offset-2 text-left"
            >
              {a.name}
            </button>
          </span>
        ))}
      </span>
    );
  };

  const tabOptions: { id: LibraryTab; label: string }[] = [
    { id: 'playlists', label: t('library.tabPlaylists') },
    { id: 'favorites', label: t('library.tabFavorites') },
    { id: 'albums', label: t('library.tabAlbums') },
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
                  onClick={() => setTab(item.id)}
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
                setTab('playlists');
                setCreatorOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold text-white transition-transform active:scale-95 whitespace-nowrap self-start sm:self-auto min-h-[40px] sm:min-h-0"
              style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
            >
              <Plus className="w-4 h-4" />
              <span>{t('library.createPlaylist')}</span>
            </button>
          </div>
        </div>

        {/* Tab: Playlists */}
        {tab === 'playlists' && (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                {t('library.vybePlaylists')}
              </h2>
              {playlists.length === 0 ? (
                <div className="py-10 px-4 text-center text-zinc-400 text-sm vybe-glass-subtle rounded-2xl space-y-3">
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
                  {playlists.map((pl) => {
                    const resolvedTracks = pl.trackIds
                      .map((id) => getTrackById(id))
                      .filter((t): t is Track => Boolean(t));
                    const totalDur = resolvedTracks.reduce(
                      (sum, tr) => sum + tr.duration,
                      0
                    );

                    return (
                      <div
                        key={pl.id}
                        onClick={() =>
                          navigateTo('playlist', { playlistId: pl.id })
                        }
                        className="group p-4 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5">
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-white/10 shrink-0 ring-1 ring-white/10">
                            <PlaylistArtwork
                              customArtwork={pl.customArtwork}
                              trackArtworks={resolvedTracks.map(
                                (tr) => tr.artwork
                              )}
                              alt={pl.name}
                              className="w-full h-full"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display text-base font-semibold text-white truncate">
                              {pl.name}
                            </h3>
                            <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">
                              {pl.description ||
                                t('library.customPlaylistDesc')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <span className="text-xs text-zinc-400 tabular-nums">
                            {t('album.tracksCount', {
                              count: pl.trackIds.length,
                            })}
                            {totalDur > 0
                              ? ` · ${formatTotalDuration(totalDur)}`
                              : ''}
                          </span>

                          <button
                            type="button"
                            disabled={pl.trackIds.length === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              playPlaylist(pl.id, 0);
                            }}
                            aria-label={`${t('common.play')} ${pl.name}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/25 text-white disabled:opacity-35 transition-colors"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>{t('common.play')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {spotifyPlaylists.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-zinc-400" />
                  <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                    {t('library.spotifyPlaylists')}
                  </h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {spotifyPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigateTo('playlist', { playlistId: pl.id })
                      }
                      className="group text-left p-3.5 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-3 flex items-center justify-center">
                        {pl.artwork ? (
                          <ArtworkImage
                            src={pl.artwork}
                            alt={pl.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <Disc3 className="w-7 h-7 text-zinc-500" />
                        )}
                      </div>
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {pl.title}
                      </h3>
                      <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                        {pl.ownerName} ·{' '}
                        {t('album.tracksCount', { count: pl.trackCount })}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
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
                            {track.artistName} · {track.albumTitle}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 sm:gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleFavoriteTrack(track.id)}
                          aria-label={t('common.removeFavorite')}
                          className="p-2 sm:p-1.5 rounded-lg text-rose-400 hover:bg-white/10"
                        >
                          <Heart className="w-4 h-4 fill-rose-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => playNext(track.id, track)}
                          title={t('common.playNext')}
                          aria-label={t('common.playNext')}
                          className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <CornerDownRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addToQueue(track.id, track)}
                          title={t('common.addToQueue')}
                          aria-label={t('common.addToQueue')}
                          className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                        <AddToPlaylistButton
                          trackId={track.id}
                          trackObj={track}
                          compact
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
                            <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                              {renderTrackArtists(track)}
                              {track.albumTitle &&
                                track.albumId.startsWith('sp-alb-') && (
                                  <>
                                    <span>·</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigateTo('album', {
                                          albumId: track.albumId,
                                        });
                                      }}
                                      className="hover:text-white hover:underline underline-offset-2 truncate"
                                    >
                                      {track.albumTitle}
                                    </button>
                                  </>
                                )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 sm:gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {playedLabel && (
                            <span className="hidden md:inline-block px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] text-zinc-300 tabular-nums mr-1">
                              {playedLabel}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
                            aria-label={
                              liked
                                ? t('common.removeFavorite')
                                : t('common.favorite')
                            }
                            className={`p-1.5 rounded-lg transition-colors ${
                              liked
                                ? 'text-rose-400'
                                : 'text-zinc-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => playNext(track.id, track)}
                            title={t('common.playNext')}
                            aria-label={t('common.playNext')}
                            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white hover:bg-white/10"
                          >
                            <CornerDownRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            title={t('common.addToQueue')}
                            aria-label={t('common.addToQueue')}
                            className="p-2 sm:p-1.5 rounded-lg text-zinc-400 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white hover:bg-white/10"
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>
                          <div className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                            <AddToPlaylistButton
                              trackId={track.id}
                              trackObj={track}
                              compact
                            />
                          </div>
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

        {/* Tab: Local Media */}
        {tab === 'local' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                {t('library.loadedLocalFiles')}
              </h2>
              <div>
                <input
                  ref={localFileInputRef}
                  type="file"
                  accept="audio/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      playLocalMediaFile(file);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('library.uploadLocal')}</span>
                </button>
              </div>
            </div>

            {localAudioTracks.length === 0 ? (
              <div className="py-14 px-4 text-center vybe-glass-subtle rounded-2xl space-y-1.5">
                <p className="text-sm font-medium text-zinc-200">
                  {t('library.localEmptyTitle')}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {t('library.localEmptyBody')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {localAudioTracks.map((tr, idx) => {
                  const isActive = currentTrack?.id === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() =>
                        isActive
                          ? togglePlay()
                          : playTrackList(localAudioTracks, idx)
                      }
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors ${
                        isActive
                          ? 'bg-white/15'
                          : 'vybe-glass-subtle hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white shrink-0" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                        )}
                        <span className="text-xs font-medium text-white truncate">
                          {tr.title}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                        {formatTime(tr.duration)}
                      </span>
                    </button>
                  );
                })}
              </div>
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
