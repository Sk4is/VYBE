import {
  Bookmark,
  CornerDownRight,
  Disc3,
  Heart,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Plus,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import { SpotifyAlbumSummary, Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';
import { PlaylistArtwork } from '../PlaylistArtwork';
import { PlaylistEditorModal } from '../PlaylistEditorModal';

type LibraryTab = 'playlists' | 'favorites' | 'albums';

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
    toggleFavoriteTrack,
    toggleSaveAlbum,
    currentTrack,
    isPlaying,
    togglePlay,
    navigateTo,
    settings,
  } = useVybe();

  const [tab, setTab] = useState<LibraryTab>('playlists');
  const [creatorOpen, setCreatorOpen] = useState(false);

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

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Your Library
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1 tabular-nums">
              {playlists.length + spotifyPlaylists.length} playlists ·{' '}
              {favoriteTracks.length} favorites · {savedAlbumCards.length} saved
              albums
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/[0.08]">
              {(
                [
                  { id: 'playlists', label: 'Playlists' },
                  { id: 'favorites', label: 'Favorites' },
                  { id: 'albums', label: 'Albums' },
                ] as { id: LibraryTab; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white transition-transform active:scale-95 whitespace-nowrap"
              style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
            >
              <Plus className="w-4 h-4" />
              <span>New Playlist</span>
            </button>
          </div>
        </div>

        {/* Tab: Playlists */}
        {tab === 'playlists' && (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
                Your VYBE Playlists
              </h2>
              {playlists.length === 0 ? (
                <div className="py-10 text-center text-zinc-400 text-sm vybe-glass-subtle rounded-2xl space-y-3">
                  <p>
                    No custom VYBE playlists yet. Create one with custom square
                    artwork and flexible track ordering.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreatorOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Playlist</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {playlists.map((pl) => {
                    const resolvedTracks = pl.trackIds
                      .map((id) => getTrackById(id))
                      .filter((t): t is Track => Boolean(t));
                    const totalDur = resolvedTracks.reduce(
                      (sum, t) => sum + t.duration,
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
                                (t) => t.artwork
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
                              {pl.description || 'Custom VYBE playlist'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <span className="text-xs text-zinc-400 tabular-nums">
                            {pl.trackIds.length} tracks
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
                            aria-label={`Play ${pl.name}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/25 text-white disabled:opacity-35 transition-colors"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>Play</span>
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
                    Spotify Playlists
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
                        {pl.ownerName} · {pl.trackCount} tracks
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
              <div className="py-14 text-center text-zinc-400 text-sm">
                No favorite tracks yet. Click the heart icon on any song to save
                it here.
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
                      className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                        isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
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
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {track.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {track.artistName} · {track.albumTitle}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleFavoriteTrack(track.id)}
                          aria-label="Remove from favorites"
                          className="p-1.5 rounded-lg text-rose-400 hover:bg-white/10"
                        >
                          <Heart className="w-4 h-4 fill-rose-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => playNext(track.id, track)}
                          title="Play next"
                          aria-label={`Play ${track.title} next`}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <CornerDownRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addToQueue(track.id, track)}
                          title="Add to queue"
                          aria-label={`Add ${track.title} to queue`}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                        <AddToPlaylistButton
                          trackId={track.id}
                          trackObj={track}
                          compact
                        />
                        <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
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
              <div className="py-14 text-center text-zinc-400 text-sm">
                No saved albums yet. Open an album and select Save Album to pin
                it here.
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
                        aria-label="Unsave album"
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

        {/* Optional Local Media Section */}
        {localAudioTracks.length > 0 && (
          <section className="pt-4 border-t border-white/10 space-y-2.5">
            <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">
              Loaded Local Files
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {localAudioTracks.map((tr, idx) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => playTrackList(localAudioTracks, idx)}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl vybe-glass-subtle hover:bg-white/10 text-left transition-colors"
                >
                  <span className="text-xs font-medium text-white truncate">
                    {tr.title}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                    {formatTime(tr.duration)}
                  </span>
                </button>
              ))}
            </div>
          </section>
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
