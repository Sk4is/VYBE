import {
  CornerDownRight,
  Disc3,
  Heart,
  History,
  Library,
  ListPlus,
  Loader2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  User,
} from 'lucide-react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import { startSpotifyAuthPopup } from '../../services/spotifyProvider';
import { SpotifyAlbumSummary, Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function SpotifyHomeView() {
  const {
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeed,
    homeFeedLoading,
    homeFeedError,
    refreshHomeFeed,
    playTrackList,
    playNext,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    currentTrack,
    isPlaying,
    togglePlay,
    setHomeSurfaceMode,
  } = useVybe();
  const { t, formatPlayedAt } = useTranslation();

  const hour = new Date().getHours();
  const greetingKey =
    hour < 12
      ? 'home.greetingMorning'
      : hour < 20
        ? 'home.greetingAfternoon'
        : 'home.greetingEvening';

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

  const handleConnectSpotify = async () => {
    try {
      await startSpotifyAuthPopup();
      await refreshSpotifyStatus();
    } catch {
      // Errors surface in Settings or via status refresh
    }
  };

  const handlePlayRow = (tracks: Track[], index: number) => {
    const tr = tracks[index];
    if (!tr) return;
    if (currentTrack?.id === tr.id) {
      togglePlay();
      return;
    }
    playTrackList(tracks, index);
  };

  const handleOpenFullHistory = () => {
    try {
      window.sessionStorage.setItem('vybe_library_initial_tab', 'history');
    } catch {
      // Ignore storage errors
    }
    navigateTo('library');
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
        {list.map((a, i) => (
          <span key={`${a.id}-${i}`}>
            {i > 0 && ', '}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigateTo('artist', {
                  artistId: a.id || undefined,
                  artistName: a.name,
                });
              }}
              className="hover:text-white hover:underline underline-offset-2"
            >
              {a.name}
            </button>
          </span>
        ))}
      </span>
    );
  };

  // Unauthenticated state: clean Spotify sign-in invitation
  if (!spotifyStatus?.authenticated) {
    return (
      <div className="w-full h-full overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]">
        <div className="max-w-3xl mx-auto min-h-[60dvh] flex items-center justify-center">
          <div className="w-full vybe-glass-floating rounded-3xl p-6 sm:p-10 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
              <Sparkles className="w-7 h-7 text-emerald-300" />
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                {t('home.connectCardTitle')}
              </h1>
              <p className="text-sm text-zinc-300 max-w-lg mx-auto leading-relaxed">
                {t('home.connectCardBody')}
              </p>
            </div>

            {spotifyStatus && !spotifyStatus.configured ? (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-4 py-3 max-w-md mx-auto">
                {t('search.serverConfigRequired')}
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition-all shadow-lg"
                >
                  {t('home.connectButton')}
                </button>
                <button
                  type="button"
                  onClick={() => setHomeSurfaceMode('stage')}
                  className="px-5 py-2.5 rounded-full vybe-glass-subtle hover:bg-white/15 text-zinc-100 text-sm font-medium transition-colors"
                >
                  {t('home.backToStage')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]">
      <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8">
        {/* Header Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-400">
              {t(greetingKey)} · {t('home.spotifyForYou')}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-0.5">
              {spotifyStatus.displayName
                ? t('home.welcomeBack', { name: spotifyStatus.displayName })
                : t('home.exploreSpotify')}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshHomeFeed(true)}
              disabled={homeFeedLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${homeFeedLoading ? 'animate-spin' : ''}`}
              />
              <span>{t('common.refresh')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('search')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{t('nav.search')}</span>
            </button>

            <button
              type="button"
              onClick={() => setHomeSurfaceMode('stage')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-medium text-white transition-colors"
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>{t('home.3dStage')}</span>
            </button>
          </div>
        </div>

        {/* Missing Personalization Scopes Banner */}
        {homeFeed?.needsScopeReconnect && (
          <div className="vybe-glass-subtle rounded-2xl border border-emerald-400/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-200">{t('home.scopeNoticeShort')}</p>
            <button
              type="button"
              onClick={() => void handleConnectSpotify()}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors shrink-0"
            >
              {t('home.reconnectSpotify')}
            </button>
          </div>
        )}

        {homeFeedError && (
          <div className="vybe-glass-subtle rounded-2xl border border-amber-400/25 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-100">
            <span>{homeFeedError}</span>
            <button
              type="button"
              onClick={() => void refreshHomeFeed(true)}
              className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {homeFeedLoading && !homeFeed && (
          <div className="space-y-6 py-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('home.loadingCatalog')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="vybe-glass-subtle rounded-2xl p-3 space-y-2.5 animate-pulse"
                >
                  <div className="aspect-square rounded-xl bg-white/10" />
                  <div className="h-3 bg-white/10 rounded w-3/4" />
                  <div className="h-2.5 bg-white/5 rounded w-1/2" />
                </div>
              ))}
            </div>
          </div>
        )}

        {homeFeed && (
          <>
            {/* Recently Played */}
            {homeFeed.recentlyPlayed.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-zinc-400" />
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('home.recentlyPlayed')}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenFullHistory}
                      className="text-xs text-zinc-300 hover:text-white transition-colors"
                    >
                      {t('home.viewFullHistory')}
                    </button>
                    <button
                      type="button"
                      onClick={() => playTrackList(homeFeed.recentlyPlayed, 0)}
                      className="text-xs text-zinc-300 hover:text-white transition-colors font-medium"
                    >
                      {t('common.playAll')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {homeFeed.recentlyPlayed.slice(0, 12).map((track, idx) => {
                    const active = currentTrack?.id === track.id;
                    const playedLabel = formatPlayedAt(track.playedAt);
                    return (
                      <div
                        key={`${track.id}-${idx}`}
                        onClick={() =>
                          handlePlayRow(homeFeed.recentlyPlayed, idx)
                        }
                        className="group vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 cursor-pointer transition-all"
                      >
                        <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900">
                          <ArtworkImage
                            src={track.artwork}
                            alt={track.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div
                            className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all ${
                              active
                                ? 'opacity-100 bg-white text-zinc-950'
                                : 'opacity-90 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 bg-emerald-500 text-zinc-950'
                            }`}
                          >
                            {active && isPlaying ? (
                              <Pause className="w-3.5 h-3.5 fill-current" />
                            ) : (
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            )}
                          </div>
                        </div>
                        <p className="text-xs font-medium text-white truncate">
                          {track.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {renderTrackArtists(track)}
                        </p>
                        {playedLabel && (
                          <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                            {playedLabel}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Your Playlists */}
            {homeFeed.playlists.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Library className="w-4 h-4 text-zinc-400" />
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('home.yourPlaylists')}
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {homeFeed.playlists.slice(0, 12).map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigateTo('playlist', { playlistId: pl.id })
                      }
                      className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 transition-all"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900">
                        <ArtworkImage
                          src={pl.artwork}
                          alt={pl.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-medium text-white truncate">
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

            {/* Top Artists */}
            {homeFeed.topArtists.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-zinc-400" />
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('home.topArtists')}
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
                  {homeFeed.topArtists.slice(0, 12).map((artist) => (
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
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {artist.genres?.[0] || t('common.artist')}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Top Tracks */}
            {homeFeed.topTracks.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Music2 className="w-4 h-4 text-zinc-400" />
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('home.topTracks')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => playTrackList(homeFeed.topTracks, 0)}
                    className="text-xs text-zinc-300 hover:text-white transition-colors"
                  >
                    {t('common.playAll')}
                  </button>
                </div>

                <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                  {homeFeed.topTracks.slice(0, 10).map((track, idx) => {
                    const active = currentTrack?.id === track.id;
                    const liked = isFavoriteTrack(track.id);
                    return (
                      <div
                        key={track.id}
                        onClick={() => handlePlayRow(homeFeed.topTracks, idx)}
                        className={`group flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3.5 py-2.5 cursor-pointer transition-colors ${
                          active ? 'bg-white/12' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                          {active && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                          ) : (
                            idx + 1
                          )}
                        </span>

                        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                          <ArtworkImage
                            src={track.artwork}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs sm:text-sm font-medium truncate ${
                              active ? 'text-white' : 'text-zinc-100'
                            }`}
                          >
                            {track.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate">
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

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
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
                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <AddToPlaylistButton
                            trackId={track.id}
                            trackObj={track}
                            compact
                          />
                          <button
                            type="button"
                            onClick={() => playNext(track.id, track)}
                            aria-label={t('common.playNext')}
                            title={t('common.playNext')}
                            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            aria-label={t('common.addToQueue')}
                            title={t('common.addToQueue')}
                            className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                          </button>
                          <span className="hidden sm:inline-block text-[11px] font-mono-tabular text-zinc-400 w-10 text-right">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Saved Albums */}
            {homeFeed.savedAlbums.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('home.savedAlbums')}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {homeFeed.savedAlbums.slice(0, 12).map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: alb.id })}
                      className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 transition-all"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900">
                        <ArtworkImage
                          src={alb.artwork}
                          alt={alb.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-medium text-white truncate">
                        {alb.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {alb.artistName}
                        {alb.releaseDate
                          ? ` · ${alb.releaseDate.slice(0, 4)}`
                          : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* New Releases */}
            {homeFeed.newReleases.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('home.newReleases')}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {homeFeed.newReleases.slice(0, 12).map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: alb.id })}
                      className="group text-left vybe-glass-subtle hover:bg-white/[0.11] rounded-2xl p-3 transition-all"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2.5 bg-zinc-900">
                        <ArtworkImage
                          src={alb.artwork}
                          alt={alb.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-medium text-white truncate">
                        {alb.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {alb.artistName} ·{' '}
                        {translatePrimaryType(alb.primaryType)}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
