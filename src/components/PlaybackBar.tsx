import {
  Disc3,
  Film,
  Heart,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { formatTime } from '../services/musicProvider';
import { VisualMode } from '../types/music';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';

const VISUAL_MODES: { id: VisualMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'canvas-lyrics', label: 'Canvas' },
  { id: 'lyrics-only', label: 'Lyrics' },
];

export function PlaybackProgressBar({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { currentTrack, currentTime, duration, seek } = useVybe();
  const safeDuration = currentTrack && duration > 0 ? duration : 0;
  const safeTime = currentTrack ? currentTime : 0;
  const progressPct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100))
      : 0;

  return (
    <div
      data-testid="playback-progress-bar"
      className={
        embedded
          ? 'w-full h-full flex items-center gap-3 px-3 rounded-full'
          : 'w-full max-w-[780px] flex items-center gap-3 px-2'
      }
    >
      <span className="text-[11px] font-mono-tabular text-zinc-200/80 w-10 text-right shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
        {formatTime(safeTime)}
      </span>

      <div className="relative flex-1 h-4 flex items-center group">
        <div className="w-full h-[3px] rounded-full bg-white/20 overflow-hidden backdrop-blur-sm">
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${progressPct}%`,
              background:
                'linear-gradient(90deg, rgba(var(--vybe-primary), 0.95) 0%, rgba(var(--vybe-accent), 1) 100%)',
              boxShadow: '0 0 12px rgba(var(--vybe-glow), 0.75)',
            }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={safeDuration || 1}
          step={0.1}
          value={safeTime}
          disabled={!currentTrack || safeDuration <= 0}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Playback progress"
          className="vybe-slider absolute inset-0 w-full h-full opacity-0 group-hover:opacity-100 focus:opacity-100 disabled:cursor-default"
        />
      </div>

      <span className="text-[11px] font-mono-tabular text-zinc-200/80 w-10 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
        {formatTime(safeDuration)}
      </span>
    </div>
  );
}

export function PlaybackControlsCapsule({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const {
    currentTrack,
    queue,
    isPlaying,
    shuffle,
    repeat,
    isMuted,
    settings,
    isQueueOpen,
    setIsQueueOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    isFavoriteTrack,
    toggleFavoriteTrack,
    setVisualMode,
    setBackgroundMode,
    navigateTo,
  } = useVybe();

  const liked = currentTrack ? isFavoriteTrack(currentTrack.id) : false;
  const activeVol = isMuted ? 0 : settings.volume;
  const canPlayOrControl = Boolean(currentTrack) || queue.length > 0;

  const artistDisplay = currentTrack
    ? currentTrack.featuredArtists &&
      currentTrack.featuredArtists.length > 0 &&
      !currentTrack.artistName.toLowerCase().includes('ft.') &&
      !currentTrack.artistName.toLowerCase().includes('feat.')
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName
    : '';

  const openArtist = () => {
    if (!currentTrack) return;
    navigateTo('artist', {
      artistId: currentTrack.artistId || undefined,
      artistName: currentTrack.artistName,
    });
  };

  const openAlbumOrDetails = () => {
    if (!currentTrack) {
      navigateTo('search');
      return;
    }
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else if (currentTrack.artistId || currentTrack.artistName) {
      openArtist();
    }
  };

  const hasLocalVideo = Boolean(currentTrack?.videoUrl);

  return (
    <div
      data-testid="playback-controls-capsule"
      className={
        embedded
          ? 'w-full h-full vybe-glass-curved-bar rounded-full px-4 py-1.5 flex flex-nowrap items-center justify-between gap-2 md:gap-3.5 overflow-hidden'
          : 'w-full max-w-[972px] h-[54px] vybe-glass-curved-bar rounded-full px-4 py-1.5 flex flex-nowrap items-center justify-between gap-2 md:gap-3.5 overflow-hidden'
      }
    >
      {/* Left: Artwork, Track Info, Favorite & Playlist */}
      <div className="flex items-center gap-2 min-w-0 flex-1 md:flex-initial md:w-[245px]">
        {currentTrack ? (
          <>
            <button
              type="button"
              onClick={openAlbumOrDetails}
              className="w-9 h-9 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25 hover:scale-105 transition-transform shadow-md"
              aria-label={`Open ${currentTrack.title}`}
            >
              <ArtworkImage
                src={currentTrack.artwork}
                alt={`${currentTrack.albumTitle} artwork`}
                className="w-full h-full object-cover"
              />
            </button>

            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={openAlbumOrDetails}
                className="block text-xs sm:text-sm font-medium text-white truncate hover:underline underline-offset-2 text-left max-w-full"
              >
                {currentTrack.title}
              </button>
              <button
                type="button"
                onClick={openArtist}
                className="block text-[11px] text-zinc-300/80 truncate hover:text-white transition-colors text-left max-w-full"
              >
                {artistDisplay}
              </button>
            </div>

            <button
              type="button"
              onClick={() => toggleFavoriteTrack(currentTrack.id, currentTrack)}
              aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
              className={`p-1.5 rounded-full transition-all shrink-0 hover:-translate-y-0.5 ${
                liked
                  ? 'text-rose-400 hover:bg-white/10'
                  : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`} />
            </button>

            <AddToPlaylistButton
              trackId={currentTrack.id}
              trackObj={currentTrack}
              compact
            />
          </>
        ) : (
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <div className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-zinc-300 group-hover:text-white transition-colors">
              <Disc3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-zinc-200 group-hover:text-white truncate">
                Ready to Play
              </p>
              <p className="text-[11px] text-zinc-400 truncate">
                Search Spotify to begin
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Center: Sculpted Transport Well with Depth Separation */}
      <div className="vybe-transport-well rounded-full px-2.5 py-1 flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={toggleShuffle}
          aria-label="Toggle shuffle"
          aria-pressed={shuffle}
          className={`p-1.5 rounded-full transition-all hover:-translate-y-0.5 ${
            shuffle ? 'bg-white/14' : 'text-zinc-300/75 hover:text-white'
          }`}
          style={shuffle ? { color: 'rgb(var(--vybe-accent))' } : undefined}
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={prevTrack}
          disabled={!canPlayOrControl}
          aria-label="Previous track"
          className="p-1.5 rounded-full text-zinc-100 hover:bg-white/12 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none"
        >
          <SkipBack className="w-4 h-4 fill-current" />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          disabled={!canPlayOrControl}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="w-9 h-9 rounded-full flex items-center justify-center text-white vybe-btn-depth active:scale-95 hover:scale-105 disabled:opacity-40 disabled:pointer-events-none"
          style={{
            backgroundColor: 'rgb(var(--vybe-primary))',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.45), 0 6px 20px rgba(var(--vybe-glow), 0.55)',
          }}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-white" />
          ) : (
            <Play className="w-4 h-4 fill-white ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={nextTrack}
          disabled={!canPlayOrControl}
          aria-label="Next track"
          className="p-1.5 rounded-full text-zinc-100 hover:bg-white/12 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none"
        >
          <SkipForward className="w-4 h-4 fill-current" />
        </button>

        <button
          type="button"
          onClick={cycleRepeat}
          aria-label={`Repeat mode: ${repeat}`}
          className={`p-1.5 rounded-full transition-all hover:-translate-y-0.5 ${
            repeat !== 'off'
              ? 'bg-white/14'
              : 'text-zinc-300/75 hover:text-white'
          }`}
          style={
            repeat !== 'off' ? { color: 'rgb(var(--vybe-accent))' } : undefined
          }
        >
          {repeat === 'one' ? (
            <Repeat1 className="w-3.5 h-3.5" />
          ) : (
            <Repeat className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Right: Mode Selector, Lyrics, Local Video Bg, Queue, Volume */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        <div
          role="group"
          aria-label="Visual mode selector"
          className="flex items-center p-0.5 rounded-full bg-white/[0.07] border border-white/[0.08]"
        >
          {VISUAL_MODES.map((mode) => {
            const active = settings.visualMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setVisualMode(mode.id)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white/20 text-white shadow-sm'
                    : 'text-zinc-300/75 hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            setVisualMode(
              settings.visualMode === 'normal' ? 'canvas-lyrics' : 'normal'
            )
          }
          aria-label="Toggle synchronized lyrics"
          title="Toggle Lyrics View"
          className={`p-1.5 rounded-full transition-colors shrink-0 ${
            settings.visualMode !== 'normal'
              ? 'bg-white/20 text-white'
              : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          <Mic2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={!hasLocalVideo}
          onClick={() => {
            if (!hasLocalVideo) return;
            setBackgroundMode(
              settings.backgroundMode === 'video' ? 'visualizer' : 'video'
            );
          }}
          aria-label={
            !hasLocalVideo
              ? 'Ambient canvas active'
              : settings.backgroundMode === 'video'
                ? 'Switch to Ambient Canvas'
                : 'Switch to Video Background'
          }
          title={
            !hasLocalVideo
              ? 'Ambient Canvas active (load a local MP4/WebM file in Settings for Video Background)'
              : settings.backgroundMode === 'video'
                ? 'Switch to Ambient Canvas'
                : 'Switch to Video Background'
          }
          className={`relative p-1.5 rounded-full transition-colors shrink-0 ${
            !hasLocalVideo
              ? 'opacity-30 cursor-not-allowed text-zinc-400'
              : settings.backgroundMode === 'video'
                ? 'bg-white/20 text-white'
                : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          {settings.backgroundMode === 'video' && hasLocalVideo ? (
            <Sparkles className="w-3.5 h-3.5" />
          ) : (
            <Film className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsQueueOpen(!isQueueOpen)}
          aria-label="Toggle playback queue"
          aria-pressed={isQueueOpen}
          title="Toggle Queue Panel"
          className={`flex p-1.5 rounded-full transition-colors shrink-0 ${
            isQueueOpen && settings.visualMode !== 'lyrics-only'
              ? 'bg-white/20 text-white'
              : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" />
        </button>

        <div className="hidden sm:flex items-center gap-1.5 pl-0.5">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            className="p-1.5 rounded-full text-zinc-200/85 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            {isMuted || activeVol === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <div className="relative w-16 h-4 flex items-center">
            <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-white/90"
                style={{ width: `${Math.round(activeVol * 100)}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={activeVol}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="vybe-slider absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus:opacity-100"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlaybackBar() {
  return (
    <footer className="w-full px-4 sm:px-6 pb-4 pt-1 flex flex-col items-center gap-2 z-30">
      <PlaybackProgressBar />
      <PlaybackControlsCapsule />
    </footer>
  );
}
