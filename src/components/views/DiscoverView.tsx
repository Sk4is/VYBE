import {
  Compass,
  Disc3,
  Heart,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { startSpotifyAuthPopup } from '../../services/spotifyProvider';
import { MoodEnginePanel } from '../MoodEnginePanel';
import { SongRowContextMenu } from '../SongRowContextMenu';

function formatDuration(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function DiscoverView() {
  const {
    spotifyStatus,
    refreshSpotifyStatus,
    discoverData,
    discoverLoading,
    discoverError,
    refreshDiscover,
    playTrackList,
    toggleFavoriteTrack,
    isFavoriteTrack,
    navigateTo,
    currentTrack,
    isPlaying,
  } = useVybe();
  const { t } = useTranslation();
  const [discoverTab, setDiscoverTab] = useState<'explore' | 'moods'>('explore');

  useEffect(() => {
    if (spotifyStatus?.authenticated && !discoverData && !discoverLoading) {
      void refreshDiscover();
    }
  }, [
    spotifyStatus?.authenticated,
    discoverData,
    discoverLoading,
    refreshDiscover,
  ]);

  const handleConnectSpotify = async () => {
    const res = await startSpotifyAuthPopup();
    if (res.ok) {
      await refreshSpotifyStatus();
      void refreshDiscover(true);
    }
  };

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Sub-Navigation: Explore vs Moods */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t('discover.title')}
            className="inline-flex rounded-2xl vybe-glass-subtle border border-white/12 p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={discoverTab === 'explore'}
              onClick={() => setDiscoverTab('explore')}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                discoverTab === 'explore'
                  ? 'bg-[#4A3BD1] text-white shadow-sm'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t('moods.tabExplore')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={discoverTab === 'moods'}
              onClick={() => setDiscoverTab('moods')}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                discoverTab === 'moods'
                  ? 'bg-[#4A3BD1] text-white shadow-sm'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('moods.tabMoods')}</span>
            </button>
          </div>
        </div>

        {discoverTab === 'moods' ? (
          <MoodEnginePanel />
        ) : !spotifyStatus?.authenticated ? (
          <div className="w-full py-10 flex items-center justify-center">
            <div className="max-w-md w-full rounded-3xl vybe-glass-floating border border-[#B9AEFF]/15 p-7 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#4A3BD1]/25 border border-[#7969F5]/40 flex items-center justify-center">
                <Compass className="w-7 h-7 text-[#B9AEFF]" />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-bold text-[#F8F7FF]">
                  {t('discover.connectTitle')}
                </h1>
                <p className="text-xs sm:text-sm text-[#B9AEFF]/75 leading-relaxed">
                  {t('discover.connectBody')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleConnectSpotify()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-white text-xs sm:text-sm font-semibold transition-colors shadow-lg"
              >
                <Music2 className="w-4 h-4" />
                <span>{t('discover.connectCta')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B9AEFF]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('discover.outsideLibraryBadge')}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F7FF]">
                  {t('discover.title')}
                </h1>
                <p className="text-xs sm:text-sm text-[#B9AEFF]/75 max-w-2xl">
                  {t('discover.subtitle')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void refreshDiscover(true)}
                disabled={discoverLoading}
                className="min-h-[40px] px-4 py-2 rounded-xl vybe-glass-subtle border border-[#B9AEFF]/20 hover:bg-white/15 text-xs font-semibold text-[#F8F7FF] flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${discoverLoading ? 'animate-spin' : ''}`}
                />
                <span>{t('discover.refreshBtn')}</span>
              </button>
            </div>

            {/* Loading State */}
            {discoverLoading && !discoverData && (
          <div className="rounded-3xl vybe-glass-subtle p-10 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-7 h-7 text-[#7969F5] animate-spin" />
            <p className="text-sm text-[#B9AEFF]/80">{t('discover.loading')}</p>
          </div>
        )}

        {/* Error State */}
        {discoverError && !discoverData && (
          <div className="rounded-3xl vybe-glass-subtle border border-rose-400/25 p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-rose-200">
              {t('discover.errorTitle')}
            </p>
            <p className="text-xs text-zinc-300">{discoverError}</p>
            <button
              type="button"
              onClick={() => void refreshDiscover(true)}
              className="px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white transition-colors"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {discoverData && (
          <>
            {/* Empty fallback */}
            {discoverData.relatedArtistAlbums.length === 0 &&
              discoverData.freshTracks.length === 0 &&
              discoverData.newReleases.length === 0 &&
              discoverData.curatedShelves.length === 0 && (
                <div className="rounded-3xl vybe-glass-subtle p-10 text-center space-y-2">
                  <Compass className="w-8 h-8 text-[#B9AEFF]/60 mx-auto" />
                  <p className="text-sm font-semibold text-white">
                    {t('discover.emptyTitle')}
                  </p>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    {t('discover.emptyBody')}
                  </p>
                </div>
              )}

            {/* 1. Fresh Tracks For You */}
            {discoverData.freshTracks.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      {t('discover.freshTracks')}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {t('discover.freshTracksSub')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      playTrackList(
                        discoverData.freshTracks,
                        0,
                        false,
                        t('discover.freshTracks')
                      )
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t('common.playAll')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {discoverData.freshTracks.slice(0, 14).map((track, idx) => {
                    const active = currentTrack?.id === track.id;
                    const fav = isFavoriteTrack(track.id);
                    return (
                      <div
                        key={track.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          playTrackList(
                            discoverData.freshTracks,
                            idx,
                            false,
                            t('discover.freshTracks')
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            playTrackList(
                              discoverData.freshTracks,
                              idx,
                              false,
                              t('discover.freshTracks')
                            );
                          }
                        }}
                        className={`group flex items-center gap-3 p-2.5 rounded-2xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#4A3BD1]/22 border-[#7969F5]/45'
                            : 'vybe-glass-subtle border-white/8 hover:bg-white/10'
                        }`}
                      >
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                          {track.artwork ? (
                            <img
                              src={track.artwork}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Disc3 className="w-5 h-5 text-zinc-500" />
                            </div>
                          )}
                          <div
                            className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                              active && isPlaying
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <Play className="w-4 h-4 text-white fill-current" />
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium truncate ${
                              active ? 'text-[#B9AEFF]' : 'text-white'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {track.artistName} · {track.albumTitle}
                          </p>
                        </div>

                        <span className="hidden sm:inline text-[11px] tabular-nums text-zinc-400 shrink-0">
                          {formatDuration(track.duration)}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoriteTrack(track.id, track);
                          }}
                          aria-label={
                            fav
                              ? t('common.removeFavorite')
                              : t('common.favorite')
                          }
                          className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              fav ? 'fill-rose-400 text-rose-400' : ''
                            }`}
                          />
                        </button>

                        <SongRowContextMenu
                          track={track}
                          onPlay={() =>
                            playTrackList(
                              discoverData.freshTracks,
                              idx,
                              false,
                              t('discover.freshTracks')
                            )
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. Related Artist Albums */}
            {discoverData.relatedArtistAlbums.length > 0 && (
              <section className="space-y-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('discover.relatedAlbums')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t('discover.relatedAlbumsSub')}
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                  {discoverData.relatedArtistAlbums.map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: alb.id })}
                      className="group text-left rounded-2xl vybe-glass-subtle p-2.5 border border-white/8 hover:bg-white/12 transition-all space-y-2"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                        {alb.artwork && (
                          <img
                            src={alb.artwork}
                            alt={alb.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-white truncate">
                          {alb.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {alb.artistName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Curated Artist Spotlights */}
            {discoverData.curatedShelves.length > 0 && (
              <section className="space-y-5">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('discover.curatedShelves')}
                </h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {discoverData.curatedShelves.map((shelf) => (
                    <div
                      key={shelf.id}
                      className="rounded-3xl vybe-glass-subtle border border-white/10 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {shelf.artist?.artwork && (
                            <img
                              src={shelf.artist.artwork}
                              alt=""
                              className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {shelf.title}
                            </p>
                            <p className="text-[11px] text-[#B9AEFF]/75 truncate">
                              {shelf.subtitle}
                            </p>
                          </div>
                        </div>
                        {shelf.artist && (
                          <button
                            type="button"
                            onClick={() =>
                              navigateTo('artist', {
                                artistId: shelf.artist!.id,
                                artistName: shelf.artist!.name,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white shrink-0 transition-colors"
                          >
                            {t('search.viewArtist')}
                          </button>
                        )}
                      </div>

                      {shelf.tracks.length > 0 && (
                        <div className="space-y-1.5">
                          {shelf.tracks.slice(0, 4).map((tr, idx) => (
                            <div
                              key={tr.id}
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                playTrackList(shelf.tracks, idx, false, shelf.title)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  playTrackList(
                                    shelf.tracks,
                                    idx,
                                    false,
                                    shelf.title
                                  );
                                }
                              }}
                              className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition-colors"
                            >
                              <img
                                src={tr.artwork}
                                alt=""
                                className="w-9 h-9 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-white truncate">
                                  {tr.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {tr.albumTitle}
                                </p>
                              </div>
                              <SongRowContextMenu
                                track={tr}
                                onPlay={() =>
                                  playTrackList(
                                    shelf.tracks,
                                    idx,
                                    false,
                                    shelf.title
                                  )
                                }
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4. New Releases */}
            {discoverData.newReleases.length > 0 && (
              <section className="space-y-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('discover.newReleases')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t('discover.newReleasesSub')}
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {discoverData.newReleases.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: rel.id })}
                      className="group text-left rounded-2xl vybe-glass-subtle p-2.5 border border-white/8 hover:bg-white/12 transition-all space-y-2"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                        {rel.artwork && (
                          <img
                            src={rel.artwork}
                            alt={rel.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {rel.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {rel.artistName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 5. Top & Followed Artists */}
            {discoverData.topArtists.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('discover.topArtists')}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {discoverData.topArtists.map((artist) => (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistId: artist.id,
                          artistName: artist.name,
                        })
                      }
                      className="group rounded-2xl vybe-glass-subtle p-3 border border-white/8 hover:bg-white/12 transition-all flex flex-col items-center text-center gap-2"
                    >
                      <div className="w-20 h-20 rounded-full overflow-hidden bg-zinc-900 border border-white/15">
                        {artist.artwork && (
                          <img
                            src={artist.artwork}
                            alt={artist.name}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                      </div>
                      <p className="text-xs font-semibold text-white truncate w-full">
                        {artist.name}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
          </div>
        )}
      </div>
    </div>
  );
}
