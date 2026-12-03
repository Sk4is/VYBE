import { Heart, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function ArtistProfileView() {
  const {
    selectedArtistId,
    artists,
    albums,
    tracks,
    getArtistById,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
  } = useVybe();

  const artist =
    (selectedArtistId && getArtistById(selectedArtistId)) || artists[0];

  const artistAlbums = albums.filter((a) => a.artistId === artist.id);
  const artistTracks = tracks.filter((t) => t.artistId === artist.id);

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-16 pb-28"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
        {/* Artist Hero */}
        <div className="flex flex-col md:flex-row gap-6 items-start md:items-center">
          <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25 shadow-2xl">
            <ArtworkImage
              src={artist.artwork}
              alt={`${artist.name} artwork`}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-zinc-400">Artist Profile</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight">
              {artist.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-400">
              <span>{artist.origin}</span>
              <span aria-hidden="true">·</span>
              <span>{artist.activeYears}</span>
              <span aria-hidden="true">·</span>
              <span>{artist.genres.join(', ')}</span>
            </div>

            <p className="mt-3 text-sm text-zinc-200 leading-relaxed max-w-2xl">
              {artist.bio}
            </p>

            {artistTracks.length > 0 && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() =>
                    playTrack(
                      artistTracks[0].id,
                      artistTracks.map((t) => t.id)
                    )
                  }
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95"
                  style={{
                    backgroundColor: 'rgb(var(--vybe-primary))',
                  }}
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Play Artist Mix</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Popular Tracks */}
        <div>
          <h2 className="font-display text-lg font-semibold text-white mb-3">
            Popular Tracks
          </h2>
          <div className="space-y-1">
            {artistTracks.map((track, idx) => {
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
                          artistTracks.map((t) => t.id)
                        )
                  }
                  className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                    isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400">
                      {isActive && isPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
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
                        {track.albumTitle}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => toggleFavoriteTrack(track.id)}
                      aria-label="Toggle favorite"
                      className={`p-1.5 rounded-lg ${
                        liked ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
                    </button>
                    <AddToPlaylistButton trackId={track.id} compact />
                    <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
                      {formatTime(track.duration)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Discography */}
        <div>
          <h2 className="font-display text-lg font-semibold text-white mb-4">
            Discography
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {artistAlbums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => navigateTo('album', { albumId: album.id })}
                className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-3">
                  <ArtworkImage
                    src={album.artwork}
                    alt={album.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <p className="font-display text-sm font-semibold text-white truncate">
                  {album.title}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {album.year} · {album.trackIds.length} tracks
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
