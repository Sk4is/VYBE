import {
  AlertTriangle,
  ExternalLink,
  Film,
  Loader2,
  Maximize,
  Maximize2,
  Minimize2,
  RefreshCw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { matchYouTubeRecording } from '../services/youtubeService';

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

export function FullscreenVideoStage() {
  const {
    currentTrack,
    registerYouTubeBridge,
    syncYouTubePlaybackState,
    replaceCurrentTrackMedia,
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
  const [findingAlternative, setFindingAlternative] = useState(false);
  const [alternativeNote, setAlternativeNote] = useState<string | null>(null);
  const failedIdsRef = useRef<Set<string>>(new Set());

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

  useEffect(() => {
    setAlternativeNote(null);
    setFullscreenNote(null);
  }, [activeVideoId]);

  // Single persistent official YouTube IFrame Player instance (never recreated on mode switches)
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
          fs: 1,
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
            if (loadedVideoIdRef.current) {
              failedIdsRef.current.add(loadedVideoIdRef.current);
            }
            const code = e.data;
            const message =
              code === 101 || code === 150
                ? 'Embedding is restricted by the copyright owner or uploader (age/publisher restriction). Try an official audio/visualizer alternative or watch directly on YouTube.'
                : code === 100
                  ? 'This YouTube video is unavailable, private, or removed.'
                  : code === 2 || code === 5
                    ? 'YouTube playback could not start for this stream.'
                    : 'YouTube playback encountered a restriction or playback error.';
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

  const isHome = activeView === 'home';
  const isVideoNormalStage =
    isHome &&
    settings.backgroundMode === 'video' &&
    settings.visualMode === 'normal';
  const isVideoCanvasLyrics =
    isHome &&
    settings.backgroundMode === 'video' &&
    settings.visualMode === 'canvas-lyrics';
  const isLargeStage = isVideoNormalStage || isVideoCanvasLyrics;

  const watchOnYouTubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
    activeVideoId
  )}`;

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
        setFullscreenNote(
          'Use the YouTube player fullscreen button inside the player.'
        );
      }
    } catch {
      setFullscreenNote(
        'Use the YouTube player fullscreen button inside the player.'
      );
    }
  };

  const handleTryAlternative = async () => {
    if (findingAlternative) return;
    setFindingAlternative(true);
    setAlternativeNote(null);
    if (activeVideoId) failedIdsRef.current.add(activeVideoId);

    try {
      const alt = await matchYouTubeRecording(
        currentTrack.title,
        currentTrack.artistName,
        currentTrack.duration,
        undefined,
        {
          album: currentTrack.albumTitle,
          featured: currentTrack.featuredArtists,
          excludeIds: Array.from(failedIdsRef.current),
        }
      );
      if (!alt || alt.youtubeVideoId === activeVideoId) {
        setAlternativeNote(
          'No other embeddable official version found. You can watch this video directly on YouTube.'
        );
        return;
      }
      replaceCurrentTrackMedia(alt);
    } catch {
      setAlternativeNote(
        'Could not locate an alternate embeddable video right now.'
      );
    } finally {
      setFindingAlternative(false);
    }
  };

  // Position & sizing calculation (100% unobstructed 16:9 official player)
  let wrapperPositionClass = '';
  let viewportAreaClass = '';

  if (isVideoNormalStage) {
    // Dominant large 16:9 stage occupying central viewport area above PlaybackBar & below TopBar
    if (isQueueOpen && !isUiHidden) {
      wrapperPositionClass =
        'top-[66px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+144px)] w-[min(92vw,1220px)] lg:w-[min(calc(100vw-21rem),calc((100vh-190px)*1.7778))] z-[25]';
    } else {
      wrapperPositionClass =
        'top-[62px] left-1/2 -translate-x-1/2 w-[min(94vw,calc((100vh-166px)*1.7778))] z-[25]';
    }
    viewportAreaClass = 'aspect-video w-full';
  } else if (isVideoCanvasLyrics) {
    // Side-by-side compliant Video + Synchronized Lyrics stage (lyrics never cover the YouTube player)
    if (isQueueOpen && !isUiHidden) {
      wrapperPositionClass =
        'top-[74px] left-1/2 -translate-x-1/2 lg:translate-x-0 lg:left-[300px] w-[min(90vw,560px)] lg:w-[min(37vw,640px)] z-[25]';
    } else {
      wrapperPositionClass =
        'top-[74px] left-1/2 -translate-x-1/2 lg:translate-x-0 lg:left-8 w-[min(90vw,640px)] lg:w-[min(50vw,820px)] z-[25]';
    }
    viewportAreaClass = 'aspect-video w-full';
  } else {
    // Visualizer mode, Lyrics Only mode, or subviews: visible compliant bottom-right dock (>= 256x200)
    wrapperPositionClass = `right-4 sm:right-6 bottom-28 z-40 opacity-95 hover:opacity-100 ${
      expandedDock ? 'w-[380px] sm:w-[440px]' : 'w-[256px]'
    }`;
    viewportAreaClass = expandedDock ? 'h-[248px]' : 'h-[200px]';
  }

  return (
    <div
      ref={stageWrapperRef}
      className={`fixed transition-all duration-500 ease-out rounded-xl overflow-hidden bg-black/90 ring-1 ring-white/15 shadow-2xl ${wrapperPositionClass}`}
      style={{
        boxShadow: isLargeStage
          ? '0 30px 90px -16px rgba(0, 0, 0, 0.9), 0 0 65px -18px rgba(var(--vybe-glow), 0.35)'
          : '0 18px 46px -10px rgba(0, 0, 0, 0.85)',
      }}
      aria-label="Official YouTube Video Stage"
    >
      {/* Top chrome sits strictly ABOVE the iframe so zero controls overlap video/ads/branding */}
      <div
        className={`px-3 py-1.5 flex items-center justify-between gap-2 bg-zinc-950/90 border-b border-white/10 transition-opacity duration-300 ${
          isLargeStage && isUiHidden ? 'opacity-65 hover:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-[11px] font-medium text-zinc-100 truncate">
            {isLargeStage ? 'Video Stage · ' : 'YouTube · '}
            {currentTrack.title}
          </span>
          {currentTrack.originalChannel && (
            <span className="hidden sm:inline text-[11px] text-zinc-400 truncate">
              · {currentTrack.originalChannel}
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
                ? 'Switch to Immersive Visualizer'
                : 'Switch to Video Stage'
            }
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap"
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

          <a
            href={watchOnYouTubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Watch official video on YouTube"
            aria-label="Watch on YouTube"
            className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          {isLargeStage ? (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Fullscreen Video Stage"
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
        <div className="px-3 py-1 bg-zinc-950 text-[11px] text-zinc-300 border-b border-white/10">
          {fullscreenNote}
        </div>
      )}

      {/* Unfiltered, uncropped, unobstructed official YouTube IFrame container */}
      <div className={`relative bg-black ${viewportAreaClass}`}>
        <div ref={containerRef} className="w-full h-full" />

        {playbackError && (
          <div className="absolute inset-0 bg-zinc-950/95 p-5 flex flex-col items-center justify-center text-center gap-3 z-10">
            <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
            <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed max-w-md">
              {playbackError}
            </p>
            {alternativeNote && (
              <p className="text-xs text-amber-200 max-w-md">{alternativeNote}</p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleTryAlternative}
                disabled={findingAlternative}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white transition-colors disabled:opacity-60"
                style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
              >
                {findingAlternative ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Try Official Alternative</span>
              </button>

              <a
                href={watchOnYouTubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Watch on YouTube</span>
              </a>

              <button
                type="button"
                onClick={nextTrack}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Next Track</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
