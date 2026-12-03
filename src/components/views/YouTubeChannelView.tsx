import { AlertTriangle, Heart, ListPlus, Loader2, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import { fetchYouTubeChannel } from '../../services/youtubeService';
import { Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function YouTubeChannelView() {
  const {
    selectedYouTubeChannelId,
    registerTracks,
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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [channelData, setChannelData] = useState<{
    id: string;
    name: string;
    description: string;
    country: string;
    subscriberCount: string | null;
    artwork: string;
    tracks: Track[];
  } | null>(null);

  useEffect(() => {
    if (!selectedYouTubeChannelId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchYouTubeChannel(selectedYouTubeChannelId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        registerTracks(res.tracks);
        setChannelData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load artist channel.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [selectedYouTubeChannelId, registerTracks]);

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8">
        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Loading channel uploads...</p>
          </div>
        ) : error || !channelData ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm">{error || 'Channel data unavailable.'}</p>
          </div>
        ) : (
          <div className="space-y-7">
            <div className="flex flex-col md:flex-row gap-6 items-start md:items-center border-b border-white/10 pb-6">
              <div className="w-32 h-32 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25">
                <ArtworkImage
                  src={channelData.artwork}
                  alt={channelData.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-zinc-400">
                  YouTube Artist Channel
                </p>
                <h1 className="font-display text-3xl font-semibold text-white mt-1">
                  {channelData.name}
                </h1>
                {channelData.description && (
                  <p className="text-xs sm:text-sm text-zinc-300 mt-2 line-clamp-3 max-w-2xl">
                    {channelData.description}
                  </p>
                )}
                {channelData.tracks.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        playTrack(
                          channelData.tracks[0].id,
                          channelData.tracks.map((t) => t.id),
                          channelData.tracks[0]
                        )
                      }
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white"
                      style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>Play Top Uploads</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigateTo('artist', { artistName: channelData.name })
                      }
                      className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
                    >
                      Artist Profile &amp; Discography
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <h2 className="font-display text-lg font-semibold text-white mb-3">
                Channel Videos & Tracks
              </h2>
              <div className="space-y-1">
                {channelData.tracks.map((track, idx) => {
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
                              channelData.tracks.map((t) => t.id),
                              track
                            )
                      }
                      className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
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
                        <ArtworkImage
                          src={track.artwork}
                          alt={track.title}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {track.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {track.artistName}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleFavoriteTrack(track.id, track)}
                          aria-label="Favorite track"
                          className={`p-1.5 rounded-lg ${
                            liked
                              ? 'text-rose-400'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Heart
                            className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => addToQueue(track.id, track)}
                          aria-label="Add to queue"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                        <AddToPlaylistButton
                          trackId={track.id}
                          trackObj={track}
                          compact
                        />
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
        )}
      </div>
    </motion.div>
  );
}
