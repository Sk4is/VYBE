import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';

interface QueuePanelProps {
  embedded?: boolean;
}

export function QueuePanel({ embedded = false }: QueuePanelProps) {
  const {
    queue,
    getTrackById,
    currentTrack,
    isPlaying,
    playTrack,
    playTrackList,
    togglePlay,
    removeFromQueue,
    moveQueueItem,
    homeFeed,
    isQueueOpen,
    setIsQueueOpen,
    navigateTo,
  } = useVybe();

  if (!isQueueOpen) {
    return null;
  }

  const starterTracks =
    homeFeed?.recentlyPlayed && homeFeed.recentlyPlayed.length > 0
      ? homeFeed.recentlyPlayed
      : homeFeed?.topTracks ?? [];

  return (
    <aside
      aria-label="Playback queue"
      className={
        embedded
          ? 'w-full h-full flex flex-col rounded-3xl overflow-hidden vybe-glass-curved-panel'
          : 'fixed left-4 sm:left-5 top-1/2 -translate-y-1/2 z-30 flex flex-col w-64 xl:w-72 max-h-[54vh] rounded-3xl overflow-hidden vybe-glass-curved-panel'
      }
    >
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-semibold text-white/95 tracking-wide drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
            Continue Playing
          </h2>
          <p className="text-[11px] text-zinc-300/80 truncate">
            {currentTrack ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    navigateTo('artist', {
                      artistId: currentTrack.artistId || undefined,
                      artistName: currentTrack.artistName,
                    })
                  }
                  className="hover:text-white hover:underline underline-offset-2 text-left"
                >
                  {currentTrack.artistName}
                </button>
                {` · ${queue.length} queued`}
              </>
            ) : (
              `Queue · ${queue.length} tracks`
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('search')}
            title="Search Spotify to add tracks"
            aria-label="Search Spotify"
            className="text-zinc-300/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsQueueOpen(false)}
            aria-label="Close queue"
            className="lg:hidden text-zinc-300/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto vybe-scroll px-2 pb-2 space-y-1">
        {queue.length === 0 ? (
          <div className="py-10 flex flex-col items-center justify-center text-center px-3 text-zinc-300 text-xs space-y-2.5">
            <p className="text-zinc-300/85">Queue is empty.</p>
            {starterTracks.length > 0 ? (
              <button
                type="button"
                onClick={() => playTrackList(starterTracks, 0)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Queue Recent Tracks</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                Search Spotify
              </button>
            )}
          </div>
        ) : (
          queue.map((trackId, index) => {
            const track = getTrackById(trackId);
            if (!track) return null;
            const isActive = Boolean(currentTrack && track.id === currentTrack.id);

            return (
              <div
                key={`${track.id}-${index}`}
                className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-xl transition-all cursor-pointer ${
                  isActive
                    ? 'shadow-lg backdrop-blur-xl ring-1 ring-white/25'
                    : 'hover:bg-white/[0.08]'
                }`}
                style={
                  isActive
                    ? {
                        background:
                          'linear-gradient(135deg, rgba(var(--vybe-primary), 0.44) 0%, rgba(var(--vybe-secondary), 0.38) 100%)',
                        boxShadow:
                          '0 8px 24px -6px rgba(0, 0, 0, 0.55), 0 0 22px -6px rgba(var(--vybe-glow), 0.4)',
                      }
                    : undefined
                }
                onClick={() => {
                  if (isActive) {
                    togglePlay();
                  } else {
                    playTrack(track.id);
                  }
                }}
              >
                <div className="relative w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-zinc-900/70">
                  <ArtworkImage
                    src={track.artwork}
                    alt={`${track.title} cover`}
                    className="w-full h-full object-cover"
                  />
                  <div
                    className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <Pause className="w-3.5 h-3.5 text-white fill-white" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                    )}
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs font-medium truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)] ${
                      isActive ? 'text-white' : 'text-zinc-100/90'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-[11px] text-zinc-300/75 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                    {track.featuredArtists &&
                    track.featuredArtists.length > 0 &&
                    !track.artistName.toLowerCase().includes('ft.') &&
                    !track.artistName.toLowerCase().includes('feat.')
                      ? `${track.artistName} ft. ${track.featuredArtists.join(', ')}`
                      : track.artistName}
                  </p>
                </div>

                {/* Reorder & Remove Actions */}
                <div
                  className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => moveQueueItem(index, index - 1)}
                    disabled={index === 0}
                    aria-label={`Move ${track.title} up`}
                    className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15 disabled:opacity-25"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveQueueItem(index, index + 1)}
                    disabled={index === queue.length - 1}
                    aria-label={`Move ${track.title} down`}
                    className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15 disabled:opacity-25"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFromQueue(index)}
                    aria-label={`Remove ${track.title} from queue`}
                    className="p-1 rounded text-zinc-300 hover:text-rose-300 hover:bg-white/15"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
