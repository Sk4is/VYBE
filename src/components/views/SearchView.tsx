import {
  Disc3,
  Heart,
  ListPlus,
  Pause,
  Play,
  Search as SearchIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function SearchView() {
  const {
    searchQuery,
    setSearchQuery,
    tracks,
    albums,
    artists,
    playlists,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
  } = useVybe();

  const q = searchQuery.trim().toLowerCase();

  const results = useMemo(() => {
    if (!q) {
      return {
        songs: tracks.slice(0, 8),
        artists,
        albums,
        playlists,
      };
    }

    return {
      songs: tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artistName.toLowerCase().includes(q) ||
          t.albumTitle.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
      ),
      artists: artists.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q)) ||
          a.origin.toLowerCase().includes(q)
      ),
      albums: albums.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.artistName.toLowerCase().includes(q) ||
          a.genre.toLowerCase().includes(q)
      ),
      playlists: playlists.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      ),
    };
  }, [q, tracks, artists, albums, playlists]);

  const totalMatches =
    results.songs.length +
    results.artists.length +
    results.albums.length +
    results.playlists.length;

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex-1 w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 py-4"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              {q ? `Results for "${searchQuery}"` : 'Explore Catalog'}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              {q
                ? `${totalMatches} matching items across songs, artists, albums, and playlists`
                : 'Demonstration catalog of original ambient & electronic works'}
            </p>
          </div>

          {q && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 self-start sm:self-auto"
            >
              Reset Search
            </button>
          )}
        </div>

        {totalMatches === 0 ? (
          <div className="py-16 flex flex-col items-center text-center text-zinc-400">
            <SearchIcon className="w-8 h-8 mb-3 opacity-60" />
            <p className="text-base font-medium text-zinc-200">
              No matches found
            </p>
            <p className="text-sm mt-1">
              Try searching for an artist, track title, or genre such as Ambient or Nocturne.
            </p>
          </div>
        ) : (
          <>
            {/* Songs */}
            {results.songs.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Songs
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {results.songs.map((track) => {
                    const isActive = currentTrack.id === track.id;
                    const liked = isFavoriteTrack(track.id);

                    return (
                      <div
                        key={track.id}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrack(
                                track.id,
                                results.songs.map((s) => s.id)
                              )
                        }
                        className={`group flex items-center justify-between gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0">
                            <ArtworkImage
                              src={track.artwork}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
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
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id)}
                            aria-label="Favorite track"
                            className={`p-1.5 rounded-lg ${
                              liked
                                ? 'text-rose-400'
                                : 'text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id)}
                            aria-label="Add to queue"
                            className="p-1.5 rounded-lg text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                          </button>
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                            <AddToPlaylistButton trackId={track.id} compact />
                          </div>
                          <span className="text-xs font-mono-tabular text-zinc-400 ml-1">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Albums */}
            {results.albums.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Albums
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {results.albums.map((album) => (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: album.id })}
                      className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2.5">
                        <ArtworkImage
                          src={album.artwork}
                          alt={album.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-sm font-semibold text-white truncate">
                        {album.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {album.artistName} · {album.year}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Artists */}
            {results.artists.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Artists
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                  {results.artists.map((artist) => (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', { artistId: artist.id })
                      }
                      className="group flex flex-col items-center text-center p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="w-20 h-20 rounded-full overflow-hidden mb-2.5 ring-1 ring-white/15">
                        <ArtworkImage
                          src={artist.artwork}
                          alt={artist.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-semibold text-white truncate w-full">
                        {artist.name}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate w-full mt-0.5">
                        {artist.genres[0]}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Playlists */}
            {results.playlists.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Playlists
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {results.playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigateTo('playlist', { playlistId: pl.id })
                      }
                      className="flex items-center gap-3.5 p-3.5 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors text-left"
                    >
                      <div className="w-14 h-14 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <Disc3 className="w-6 h-6 text-zinc-300" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {pl.name}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                          {pl.trackIds.length} tracks
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}
