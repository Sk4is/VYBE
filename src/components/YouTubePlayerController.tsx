import {
  AlertTriangle,
  Film,
  Maximize,
  Maximize2,
  Minimize2,
  SkipForward,
  Sparkles,
} from 'lucide-react';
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
    setBackgroundMode,
    isMuted,
    activeView,
    isUiHidden,
    isQueueOpen,
  } = useVybe();

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const [expandedDock, setExpandedDock] = useState(false);
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);

  const isYouTubeTrack =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const activeVideoId = currentTrack.youtubeVideoId || '';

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
        // Ignore transient reads
      }
    }, 200);
  };

  // Mount / reuse single persistent YouTube IFrame Player (never resets on background/visual mode switch)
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
                ? 'This YouTube video cannot be embedded by its uploader. Please select another recording.'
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

  // Video Stage Mode activates cleanly on Home Normal view when backgroundMode === 'video';
  // in subviews or Lyrics modes it smoothly docks cleanly to preserve reading legibility while staying visible & compliant.
  const isVideoStage =
    settings.backgroundMode === 'video' &&
    settings.visualMode === 'normal' &&
    activeView === 'home';

  const videoStageTopClass = settings.showClock ? 'top-[21vh]' : 'top-[12vh]';
  const videoStageWidthClass = isQueueOpen
    ? 'w-[min(58vw,880px)] max-w-[calc(100vw-42rem)] min-w-[290px]'
    : 'w-[min(80vw,980px)]';

  const handleToggleFullscreen = async () => {
    const target = stageWrapperRef.current;
    if (!target) return;
    setFullscreenNote(null);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else {
        setFullscreenNote('Use the YouTube player fullscreen icon if blocked by browser frame.');
      }
    } catch {
      setFullscreenNote('Use the YouTube player fullscreen control directly.');
    }
  };

  return (
    <div
      ref={stageWrapperRef}
      className={`fixed transition-all duration-500 ease-out vybe-glass rounded-2xl overflow-hidden shadow-2xl ${
        isVideoStage
          ? `left-1/2 -translate-x-1/2 ${videoStageTopClass} ${videoStageWidthClass} z-[25]`
          : `right-4 sm:right-6 bottom-28 z-40 opacity-90 hover:opacity-100 ${
              expandedDock ? 'w-[380px] sm:w-[440px]' : 'w-[256px]'
            }`
      }`}
      aria-label="Official YouTube Player"
    >
      {/* Header chrome (never covers the video surface) */}
      <div
        className={`px-3 py-1.5 flex items-center justify-between gap-2 bg-black/55 border-b border-white/10 transition-opacity duration-300 ${
          isVideoStage && isUiHidden ? 'opacity-70 hover:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-[11px] font-medium text-zinc-200 truncate">
            {isVideoStage ? 'Video Stage · ' : 'YouTube · '}
            {currentTrack.title}
          </span>
          {currentTrack.originalChannel && (
            <span className="hidden sm:inline text-[10px] text-zinc-400 truncate">
              ({currentTrack.originalChannel})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              setBackgroundMode(
                settings.backgroundMode === 'video' ? 'visualizer' : 'video'
              )
            }
            title={
              settings.backgroundMode === 'video'
                ? 'Switch to Mode A: Immersive Visualizer'
                : 'Switch to Mode B: Video Stage'
            }
            className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium text-zinc-200 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap"
          >
            {settings.backgroundMode === 'video' ? (
              <>
                <Sparkles className="w-3 h-3" />
                <span>Visualizer</span>
              </>
            ) : (
              <>
                <Film className="w-3 h-3" />
                <span>Video Stage</span>
              </>
            )}
          </button>

          {isVideoStage ? (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Fullscreen official player"
              aria-label="Fullscreen official YouTube player"
              className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setExpandedDock((v) => !v)}
              aria-label={
                expandedDock ? 'Compact video size' : 'Expand video size'
              }
              className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              {expandedDock ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {fullscreenNote && (
        <div className="px-3 py-1 bg-black/75 text-[10px] text-zinc-300 border-b border-white/10">
          {fullscreenNote}
        </div>
      )}

      {/* Compliant Visible Unobstructed Player Viewport (>= 256x200 in dock, 16:9 unobstructed stage in Video mode) */}
      <div
        className={`relative w-full bg-black ${
          isVideoStage
            ? 'aspect-video max-h-[54vh]'
            : expandedDock
              ? 'h-[248px]'
              : 'h-[200px]'
        }`}
      >
        <div ref={containerRef} className="w-full h-full" />

        {playbackError && (
          <div className="absolute inset-0 bg-zinc-950/90 backdrop-blur-md p-4 flex flex-col items-center justify-center text-center gap-3 z-10">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            <p className="text-xs text-zinc-200 leading-relaxed max-w-sm">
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
