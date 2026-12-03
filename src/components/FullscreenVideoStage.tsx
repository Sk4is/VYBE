import {
  AlertTriangle,
  ExternalLink,
  Film,
  Loader2,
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
  isMuted?: () => boolean;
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
  const [findingAlternative, setFindingAlternative] = useState(false);
  const [alternativeNote, setAlternativeNote] = useState<string | null>(null);
  const failedIdsRef = useRef<Set<string>>(new Set());

  const isYouTubeTrack =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const activeVideoId = currentTrack.youtubeVideoId || '';

  const syncRef = useRef(syncYouTubePlaybackState);
  syncRef.current = syncYouTubePlaybackState;

  const registerBridgeRef = useRef(registerYouTubeBridge);
  registerBridgeRef.current = registerYouTubeBridge;

  const volumeRef = useRef(settings.volume);
  volumeRef.current = settings.volume;

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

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
  }, [activeVideoId]);

  // Single persistent official YouTube IFrame Player instance (never recreated on mode switches)
  useEffect(() => {
    if (!isYouTubeTrack || !activeVideoId) {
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
      loadedVideoIdRef.current = null;
      return;
    }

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
            try {
              e.target.setVolume(Math.round(volumeRef.current * 100));
              if (isMutedRef.current) {
                e.target.mute();
              } else {
                e.target.unMute();
              }
            } catch {
              // Ignore initial player volume sync errors
            }
            registerBridgeRef.current({
              play: () => {
                try {
                  e.target.playVideo();
                } catch {}
              },
              pause: () => {
                try {
                  e.target.pauseVideo();
                } catch {}
              },
              seekTo: (sec) => {
                try {
                  e.target.seekTo(sec, true);
                } catch {}
              },
              setVolume: (v) => {
                try {
                  if (typeof e.target.setVolume === 'function') {
                    e.target.setVolume(Math.max(0, Math.min(100, Math.round(v))));
                  }
                } catch {}
              },
              setMuted: (m) => {
                try {
                  const currentlyMuted =
                    typeof e.target.isMuted === 'function'
                      ? e.target.isMuted()
                      : null;
                  if (m) {
                    if (currentlyMuted !== true) e.target.mute();
                  } else if (currentlyMuted !== false) {
                    e.target.unMute();
                  }
                } catch {}
              },
            });
            try {
              e.target.playVideo();
            } catch {}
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
      registerBridgeRef.current(null);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      }
    };
  }, []);

  if (!isYouTubeTrack) {
    return null;
  }

  const isHome = activeView === 'home';
  const isVideoBgMode = isHome && settings.backgroundMode === 'video';
  const isVideoNormal = isVideoBgMode && settings.visualMode === 'normal';
  const isVideoCanvasLyrics =
    isVideoBgMode && settings.visualMode === 'canvas-lyrics';
  const isVideoLyricsOnly =
    isVideoBgMode && settings.visualMode === 'lyrics-only';

  const watchOnYouTubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
    activeVideoId
  )}`;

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

  // Layout geometry:
  // - In Video Background mode on Home, the floating corner dock is completely removed and this single
  //   official YT.Player occupies the unobstructed cinema background region (no overlapping HUD/ads/controls,
  //   no frame cropping, no card header).
  // - In Ambient Canvas mode or subviews (Search/Settings/Library), it compacts smoothly to the compliant dock.
  let wrapperLayoutClass = '';

  if (isVideoNormal) {
    if (isUiHidden) {
      // Fullscreen cinema background inside the thin neon perimeter
      wrapperLayoutClass = 'top-3 bottom-3 left-3 right-3 z-[2]';
    } else if (isQueueOpen) {
      // Reserve left rail for Queue (w-64 on lg, w-72 on xl), top for TopBar, bottom for PlaybackBar
      wrapperLayoutClass =
        'top-[58px] bottom-[108px] left-3 right-3 lg:left-[284px] xl:left-[316px] z-[2]';
    } else {
      wrapperLayoutClass = 'top-[58px] bottom-[108px] left-3 right-3 z-[2]';
    }
  } else if (isVideoCanvasLyrics) {
    // Dominant cinema video background on left/main canvas; unobstructed customizable lyrics on right
    if (isUiHidden) {
      wrapperLayoutClass =
        'top-3 bottom-[44%] lg:bottom-3 left-3 right-3 lg:right-[41%] z-[2]';
    } else if (isQueueOpen) {
      wrapperLayoutClass =
        'top-[58px] bottom-[44%] lg:bottom-[108px] left-3 right-3 lg:left-[284px] xl:left-[316px] lg:right-[39%] z-[2]';
    } else {
      wrapperLayoutClass =
        'top-[58px] bottom-[44%] lg:bottom-[108px] left-3 right-3 lg:right-[40%] z-[2]';
    }
  } else if (isVideoLyricsOnly) {
    // Preserves Lyrics Only split (left 5/12 media zone / right 7/12 scrolling lyrics) with zero overlap
    if (isUiHidden) {
      wrapperLayoutClass =
        'top-6 bottom-[54%] lg:bottom-24 left-6 right-6 lg:right-[59%] z-[2]';
    } else {
      wrapperLayoutClass =
        'top-[66px] bottom-[56%] lg:bottom-[192px] left-5 right-5 lg:left-10 lg:right-[59%] z-[2]';
    }
  } else {
    // Ambient Canvas mode or non-home subviews: compliant compact bottom-right YouTube dock (>= 256x200)
    wrapperLayoutClass = `right-4 sm:right-6 bottom-28 z-40 rounded-xl ring-1 ring-white/15 bg-black/90 shadow-2xl opacity-95 hover:opacity-100 ${
      expandedDock
        ? 'w-[380px] sm:w-[440px] h-[284px]'
        : 'w-[256px] h-[234px]'
    }`;
  }

  return (
    <div
      ref={stageWrapperRef}
      data-video-surface={isVideoBgMode ? 'background' : 'dock'}
      className={`fixed transition-opacity duration-300 ease-out overflow-hidden bg-black flex flex-col ${wrapperLayoutClass}`}
      aria-label={
        isVideoBgMode
          ? 'Official YouTube Video Background'
          : 'Official YouTube Player Dock'
      }
    >
      {/* Compact chrome strictly shown only in Ambient Canvas dock mode */}
      {!isVideoBgMode && (
        <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-zinc-950/95 border-b border-white/10 shrink-0">
          <div className="min-w-0 flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-100 truncate">
              YouTube · {currentTrack.title}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setBackgroundMode('video')}
              title="Switch to Video Background"
              className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap"
            >
              <Film className="w-3 h-3" />
              <span>Video Bg</span>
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
          </div>
        </div>
      )}

      {/* Unfiltered, uncropped, unobstructed official YouTube IFrame container */}
      <div className="relative flex-1 w-full h-full bg-black">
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

              {isVideoBgMode && (
                <button
                  type="button"
                  onClick={() => setBackgroundMode('visualizer')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ambient Canvas</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Fullscreen edge-to-edge HTML5 <video> background renderer strictly for
 * authorized local/HTML5 video files (never YouTube IFrame).
 * Remains persistently mounted so audio & Web Audio AnalyserNode continue smoothly
 * when toggling between Ambient Canvas and Fullscreen Video Background.
 */
export function AuthorizedHtml5VideoBackground() {
  const { currentTrack, settings, registerLocalVideoElement, activeView } =
    useVybe();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    registerLocalVideoElement(videoRef.current);
    return () => registerLocalVideoElement(null);
  }, [registerLocalVideoElement]);

  const hasAuthorizedVideo = Boolean(currentTrack.videoUrl);
  const showFullscreenVideoBg =
    hasAuthorizedVideo &&
    activeView === 'home' &&
    settings.backgroundMode === 'video';

  return (
    <div
      data-authorized-video-bg={showFullscreenVideoBg ? 'active' : 'hidden'}
      className={`fixed inset-0 z-[1] pointer-events-none select-none overflow-hidden transition-opacity duration-500 ${
        showFullscreenVideoBg ? 'opacity-100' : 'opacity-0'
      }`}
      aria-hidden={!showFullscreenVideoBg}
    >
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        className="w-full h-full object-cover"
      />
      {/* Subtle cinematic vignette so floating lyrics, clock & glass HUD remain crisp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.22) 0%, rgba(4,6,10,0.52) 100%)',
        }}
      />
    </div>
  );
}
