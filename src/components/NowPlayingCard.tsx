import { Heart, Minus, Pause, Play, Plus } from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';

export function NowPlayingCard() {
  const {
    currentTrack,
    isPlaying,
    togglePlay,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    lyricsState,
    lyricsOffset,
    adjustLyricsOffset,
  } = useVybe();

  const liked = isFavoriteTrack(currentTrack.id);

  const openArtist = () => {
    navigateTo('artist', {
      artistId:
        currentTrack.sourceType === 'demo'
          ? currentTrack.artistId
          : currentTrack.musicBrainz?.artistId,
      artistName: currentTrack.artistName,
    });
  };

  return (
    <section
      aria-label="Currently playing"
      className="w-full h-full vybe-glass-floating rounded-3xl p-3.5 flex flex-col justify-between gap-2.5 overflow-hidden"
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="relative w-14 h-14 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 group shadow-lg"
        >
          <ArtworkImage
            src={currentTrack.artwork}
            alt={currentTrack.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            {isPlaying ? (
              <Pause className="w-4 h-4 text-white fill-white" />
            ) : (
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            )}
          </div>
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-400">
            Now Playing
          </p>
          <p className="font-display text-sm font-semibold text-white truncate mt-0.5">
            {currentTrack.title}
          </p>
          <button
            type="button"
            onClick={openArtist}
            className="text-xs text-zinc-300/85 hover:text-white hover:underline underline-offset-2 truncate max-w-full text-left block"
          >
            {currentTrack.artistName}
          </button>
        </div>

        <button
          type="button"
          onClick={() => toggleFavoriteTrack(currentTrack.id, currentTrack)}
          aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
          className={`p-2 rounded-xl transition-colors shrink-0 ${
            liked
              ? 'text-rose-400 bg-white/10'
              : 'text-zinc-300 hover:text-white hover:bg-white/10'
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1.5 border-t border-white/10">
        <span className="truncate">{currentTrack.sourceLabel}</span>

        {lyricsState.synced && (
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] text-zinc-400">Sync</span>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(-0.25)}
              aria-label="Delay lyrics 0.25 seconds"
              className="p-1 rounded bg-white/10 hover:bg-white/20 text-zinc-200"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <span className="font-mono-tabular text-zinc-200 min-w-[34px] text-center">
              {lyricsOffset >= 0 ? `+${lyricsOffset.toFixed(1)}s` : `${lyricsOffset.toFixed(1)}s`}
            </span>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(0.25)}
              aria-label="Advance lyrics 0.25 seconds"
              className="p-1 rounded bg-white/10 hover:bg-white/20 text-zinc-200"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
