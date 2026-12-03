import {
  ArrowLeft,
  Bookmark,
  Heart,
  ListPlus,
  Pause,
  Play,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function AlbumDetailsView() {
  const {
    selectedAlbumId,
    albums,
    getAlbumById,
    getTrackById,
    currentTrack,
    isPlaying,
    playAlbum,
    playTrack,
    togglePlay,
    addToQueue,
    isAlbumSaved,
    toggleSaveAlbum,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
  } = useVybe();

  const album = (selectedAlbumId && getAlbumById(selectedAlbumId)) || albums[0];
  const tracks = album.trackIds
    .map((id) => getTrackById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const totalDuration = tracks.reduce((sum, t) => sum + t.duration, 0);
  const saved = isAlbumSaved(album.id);

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8">
        {/* Return to Carousel */}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Carousel</span>
          </button>
        </div>

        {/* Album Header */}
        <div className="flex flex-col md:flex-row gap-7 items-start md:items-end">
          <div
            className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20"
            style={{
              boxShadow:
                '0 24px 60px -12px rgba(0,0,0,0.75), 0 0 50px -12px rgba(var(--vybe-glow), 0.35)',
            }}
          >
            <ArtworkImage
              src={album.artwork}
              alt={`${album.title} cover`}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-zinc-400">Album</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
              {album.title}
            </h1>
            <p className="mt-2 text-sm text-zinc-300 leading-relaxed max-w-2xl">
              {album.description}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
              <button
                type="button"
                onClick={() =>
                  navigateTo('artist', { artistId: album.artistId })
                }
                className="font-semibold text-white hover:underline underline-offset-4"
              >
                {album.artistName}
              </button>
              <span aria-hidden="true" className="text-zinc-500">
                ·
              </span>
              <span className="tabular-nums text-zinc-400">{album.year}</span>
              <span aria-hidden="true" className="text-zinc-500">
                ·
              </span>
              <span className="text-zinc-400">{album.genre}</span>
              <span aria-hidden="true" className="text-zinc-500">
                ·
              </span>
              <span className="tabular-nums text-zinc-400">
                {tracks.length} tracks, {formatTime(totalDuration)}
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => playAlbum(album.id, 0)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95 whitespace-nowrap"
                style={{
                  backgroundColor: 'rgb(var(--vybe-primary))',
                  boxShadow: '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                }}
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Play Album</span>
              </button>

              <button
                type="button"
                onClick={() => toggleSaveAlbum(album.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  saved
                    ? 'bg-white/20 text-white'
                    : 'vybe-glass-subtle text-zinc-200 hover:bg-white/15'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${saved ? 'fill-white' : ''}`}
                />
                <span>{saved ? 'Saved in Library' : 'Save Album'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Complete Tracklist */}
        <div className="mt-8 border-t border-white/10 pt-5">
          <div className="grid grid-cols-[32px_1fr_auto] gap-4 px-3 pb-2 text-xs text-zinc-400 font-medium">
            <span className="text-center">#</span>
            <span>Track</span>
            <span className="pr-2">Duration</span>
          </div>

          <div className="space-y-1">
            {tracks.map((track, idx) => {
              const isActive = currentTrack.id === track.id;
              const liked = isFavoriteTrack(track.id);

              return (
                <div
                  key={track.id}
                  onClick={() => {
                    if (isActive) {
                      togglePlay();
                    } else {
                      playTrack(track.id, [...album.trackIds]);
                    }
                  }}
                  className={`group grid grid-cols-[32px_1fr_auto] items-center gap-4 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                    isActive
                      ? 'border border-white/15'
                      : 'border border-transparent hover:bg-white/[0.06]'
                  }`}
                  style={
                    isActive
                      ? {
                          backgroundColor: 'rgba(var(--vybe-primary), 0.16)',
                          borderColor: 'rgba(var(--vybe-accent), 0.3)',
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-center text-xs font-mono-tabular text-zinc-400">
                    {isActive && isPlaying ? (
                      <Pause className="w-3.5 h-3.5 text-white fill-white" />
                    ) : isActive ? (
                      <Play className="w-3.5 h-3.5 text-white fill-white" />
                    ) : (
                      <>
                        <span className="group-hover:hidden">{idx + 1}</span>
                        <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                      </>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium truncate ${
                        isActive ? 'text-white' : 'text-zinc-100'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {track.artistName} · {track.lyrics ? 'Synced lyrics' : 'Instrumental'}
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => toggleFavoriteTrack(track.id)}
                      aria-label={liked ? 'Remove favorite' : 'Favorite track'}
                      className={`p-1.5 rounded-lg transition-colors ${
                        liked
                          ? 'text-rose-400'
                          : 'text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => addToQueue(track.id)}
                      title="Add to queue"
                      aria-label={`Add ${track.title} to queue`}
                      className="p-1.5 rounded-lg text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>

                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <AddToPlaylistButton trackId={track.id} compact />
                    </div>

                    <span className="text-xs font-mono-tabular text-zinc-400 w-11 text-right">
                      {formatTime(track.duration)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
