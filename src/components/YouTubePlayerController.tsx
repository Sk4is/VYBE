import { Maximize2, Minimize2, SkipForward, AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (videoId: string) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: {
              data: number;
              target: YTPlayerInstance;
            }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiLoadPromise: Promise<void> | null = null;

function ensureYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiLoadPromise) return ytApiLoadPromise;

  ytApiLoadPromise = new Promise<void>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });

  return ytApiLoadPromise;
}

export function YouTubePlayerController() {
  const {
    currentTrack,
    registerYouTubeBridge,
    syncYouTubePlaybackState,
    playbackError,
    nextTrack,
    settings,
    isMuted,
  } = useVybe();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  const isYouTubeTrack =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const activeVideoId = currentTrack.youtubeVideoId || '';

  // Sync latest callbacks in ref so YT events never read stale closures
  const syncRef = useRef(syncYouTubePlaybackState);
  syncRef.current = syncYouTubePlaybackState;

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const startPolling = () => {
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        syncRef.current({
          currentTime: Number.isFinite(cur) ? cur : 0,
          duration: Number.isFinite(dur) && dur > 0 ? dur : undefined,
        });
      } catch {
        // Ignore transient player reads
      }
    }, 200);
  };

  // Mount / load single persistent YouTube IFrame Player
  useEffect(() => {
    if (!isYouTubeTrack || !activeVideoId) return;

    let cancelled = false;

    ensureYouTubeIframeApi().then(() => {
      if (cancelled || !containerRef.current || !window.YT?.Player) return;

      if (playerRef.current) {
        if (loadedVideoIdRef.current !== activeVideoId) {
          loadedVideoIdRef.current = activeVideoId;
          playerRef.current.loadVideoById(activeVideoId);
        }
        return;
      }

      loadedVideoIdRef.current = activeVideoId;

      const player = new window.YT.Player(containerRef.current, {
        width: '100%',
        height: '100%',
        videoId: activeVideoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          enablejsapi: 1,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            e.target.setVolume(Math.round(settings.volume * 100));
            if (isMuted) e.target.mute();
            registerYouTubeBridge({
              play: () => e.target.playVideo(),
              pause: () => e.target.pauseVideo(),
              seekTo: (sec) => e.target.seekTo(sec, true),
              setVolume: (v) => e.target.setVolume(v),
              setMuted: (m) => (m ? e.target.mute() : e.target.unMute()),
            });
            e.target.playVideo();
          },
          onStateChange: (e) => {
            const state = e.data;
            const YTState = window.YT?.PlayerState;
            if (state === (YTState?.PLAYING ?? 1)) {
              const dur = e.target.getDuration();
              syncRef.current({
                isPlaying: true,
                duration: Number.isFinite(dur) && dur > 0 ? dur : undefined,
                error: null,
              });
              startPolling();
            } else if (state === (YTState?.PAUSED ?? 2)) {
              syncRef.current({ isPlaying: false });
              stopPolling();
            } else if (state === (YTState?.ENDED ?? 0)) {
              stopPolling();
              syncRef.current({ isPlaying: false, ended: true });
            }
          },
          onError: (e) => {
            stopPolling();
            const code = e.data;
            const message =
              code === 101 || code === 150
                ? 'This YouTube video cannot be embedded by its uploader. Please choose another track.'
                : code === 100
                  ? 'This YouTube video is unavailable or private.'
                  : 'YouTube playback encountered an error for this video.';
            syncRef.current({ isPlaying: false, error: message });
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYouTubeTrack, activeVideoId]);

  // Cleanup player & polling on unmount
  useEffect(() => {
    return () => {
      stopPolling();
      registerYouTubeBridge(null);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      }
    };
  }, [registerYouTubeBridge]);

  if (!isYouTubeTrack) {
    return null;
  }

  return (
    <div
      className={`fixed right-4 sm:right-6 bottom-28 z-40 vybe-glass rounded-2xl overflow-hidden transition-all duration-300 shadow-2xl ${
        expanded ? 'w-[380px] sm:w-[440px]' : 'w-[256px]'
      }`}
      aria-label="Official YouTube Player"
    >
      <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-black/45 border-b border-white/10">
        <span className="text-[11px] font-medium text-zinc-200 truncate">
          YouTube Player · {currentTrack.title}
        </span>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Compact video size' : 'Expand video size'}
          className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
        >
          {expanded ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Compliant Visible Player Viewport (>= 256x200 meets YouTube minimum 200x200 requirement) */}
      <div
        className={`relative w-full bg-black ${
          expanded ? 'h-[248px]' : 'h-[200px]'
        }`}
      >
        <div ref={containerRef} className="w-full h-full" />

        {playbackError && (
          <div className="absolute inset-0 bg-zinc-950/90 backdrop-blur-md p-4 flex flex-col items-center justify-center text-center gap-3 z-10">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            <p className="text-xs text-zinc-200 leading-relaxed">
              {playbackError}
            </p>
            <button
              type="button"
              onClick={nextTrack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Skip Track</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
