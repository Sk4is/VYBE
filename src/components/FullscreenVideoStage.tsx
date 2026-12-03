import {
  AlertTriangle,
  CornerDownRight,
  ExternalLink,
  GripHorizontal,
  Info,
  Loader2,
  Maximize,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  useVybe,
  VIDEO_SIZE_PRESETS,
} from '../context/VybeContext';
import { resolvePlayableTrack } from '../services/musicSearchService';
import { invalidateVideoMatch } from '../services/persistentCache';
import { VideoDockCorner, VideoSizePreset } from '../types/music';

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

const MINIMIZED_WIDTH = 264;
const MINIMIZED_VIDEO_HEIGHT = 149; // 16:9
const HEADER_HEIGHT = 34;
const FOOTER_HEIGHT = 68;
const BOTTOM_SAFE_PX = 132;
const TOP_SAFE_PX = 64;
const EDGE_MARGIN_PX = 16;

export function FullscreenVideoStage() {
  const {
    currentTrack,
    registerYouTubeBridge,
    syncYouTubePlaybackState,
    replaceCurrentTrackMedia,
    playbackError,
    nextTrack,
    settings,
    isMuted,
    activeView,
    isUiHidden,
    isEditingLayout,
    navigateTo,
    updateVideoWindow,
    resetVideoWindow,
    toggleVideoWindowHidden,
    toggleVideoWindowMinimized,
    setMenuInteracting,
  } = useVybe();

  const windowRef = useRef<HTMLDivElement | null>(null);
  const videoContainerWrapRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const failedIdsRef = useRef<Set<string>>(new Set());

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 800 }
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [isWindowMenuOpen, setIsWindowMenuOpen] = useState(false);
  const [findingAlternative, setFindingAlternative] = useState(false);
  const [alternativeNote, setAlternativeNote] = useState<string | null>(null);

  const isYouTubeTrack =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const activeVideoId = currentTrack.youtubeVideoId || '';
  const vwState = settings.videoWindow;

  const syncRef = useRef(syncYouTubePlaybackState);
  syncRef.current = syncYouTubePlaybackState;

  const registerBridgeRef = useRef(registerYouTubeBridge);
  registerBridgeRef.current = registerYouTubeBridge;

  const volumeRef = useRef(settings.volume);
  volumeRef.current = settings.volume;

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setMenuInteracting(isWindowMenuOpen || isDragging || isResizing);
    return () => setMenuInteracting(false);
  }, [isWindowMenuOpen, isDragging, isResizing, setMenuInteracting]);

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

  // Enforce pause when floating YouTube window is hidden (YouTube ToS compliance)
  useEffect(() => {
    if (vwState.hidden && playerRef.current) {
      try {
        playerRef.current.pauseVideo();
      } catch {
        // Ignore
      }
    }
  }, [vwState.hidden]);

  // Single persistent official YouTube IFrame Player instance
  // Never recreated on drag, resize, minimize, hide, volume, or mode switches
  useEffect(() => {
    if (!isYouTubeTrack || !activeVideoId) {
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
          autoplay: vwState.hidden ? 0 : 1,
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
              if (!vwState.hidden) {
                e.target.playVideo();
              }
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
            const failedId = loadedVideoIdRef.current;
            if (failedId) {
              failedIdsRef.current.add(failedId);
            }
            const code = e.data;
            if (failedId && (code === 100 || code === 101 || code === 150)) {
              void invalidateVideoMatch(failedId);
            }
            const message =
              code === 101 || code === 150
                ? 'Embedding is restricted by the copyright owner or uploader. Try an official alternative or watch directly on YouTube.'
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
  const isLyricsSplitMode =
    isHome &&
    (settings.visualMode === 'lyrics-only' ||
      settings.visualMode === 'canvas-lyrics');

  // Compute responsive dimensions and safe position
  const maxSafeWidth = Math.max(260, viewport.w - EDGE_MARGIN_PX * 2);
  const showFooter = !vwState.minimized && vwState.showSongInfo;

  let widthPx: number;
  let videoHeightPx: number;

  if (vwState.minimized) {
    widthPx = Math.min(MINIMIZED_WIDTH, maxSafeWidth);
    videoHeightPx = MINIMIZED_VIDEO_HEIGHT;
  } else if (!vwState.hasCustomPosition) {
    if (isLyricsSplitMode && viewport.w >= 1024) {
      widthPx = Math.round(Math.min(500, Math.max(320, viewport.w * 0.37)));
      videoHeightPx = Math.round((widthPx * 9) / 16);
    } else if (isLyricsSplitMode) {
      widthPx = Math.round(Math.min(380, Math.max(260, viewport.w * 0.72)));
      videoHeightPx = Math.round((widthPx * 9) / 16);
    } else {
      widthPx = Math.round(Math.min(340, maxSafeWidth));
      videoHeightPx = Math.round((widthPx * 9) / 16);
    }
  } else {
    widthPx = Math.round(Math.min(vwState.widthPx, maxSafeWidth));
    videoHeightPx = Math.round((widthPx * 9) / 16);
  }

  const totalHeightPx =
    HEADER_HEIGHT + videoHeightPx + (showFooter ? FOOTER_HEIGHT : 0);

  // Compute clamped top-left pixel coordinates
  const minLeft = EDGE_MARGIN_PX;
  const maxLeft = Math.max(minLeft, viewport.w - widthPx - EDGE_MARGIN_PX);
  const minTop = TOP_SAFE_PX;
  const maxTop = Math.max(
    minTop,
    viewport.h - totalHeightPx - (isUiHidden ? EDGE_MARGIN_PX : BOTTOM_SAFE_PX)
  );

  let leftPx: number;
  let topPx: number;

  if (!vwState.hasCustomPosition) {
    if (isLyricsSplitMode && viewport.w >= 1024) {
      leftPx = Math.max(minLeft, Math.round(viewport.w * 0.045));
      topPx = Math.round((minTop + maxTop) / 2);
    } else if (isLyricsSplitMode) {
      leftPx = Math.round((viewport.w - widthPx) / 2);
      topPx = minTop + 4;
    } else {
      // Unobtrusive bottom-right dock in Normal mode & subviews
      leftPx = maxLeft;
      topPx = maxTop;
    }
  } else if (vwState.dockCorner !== 'free') {
    if (vwState.dockCorner === 'top-left') {
      leftPx = minLeft;
      topPx = minTop;
    } else if (vwState.dockCorner === 'top-right') {
      leftPx = maxLeft;
      topPx = minTop;
    } else if (vwState.dockCorner === 'bottom-left') {
      leftPx = minLeft;
      topPx = maxTop;
    } else {
      leftPx = maxLeft;
      topPx = maxTop;
    }
  } else {
    leftPx = Math.round(
      Math.max(minLeft, Math.min(maxLeft, (vwState.xPct / 100) * viewport.w))
    );
    topPx = Math.round(
      Math.max(minTop, Math.min(maxTop, (vwState.yPct / 100) * viewport.h))
    );
  }

  const watchOnYouTubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
    activeVideoId
  )}`;

  const featuredLine =
    currentTrack.featuredArtists &&
    currentTrack.featuredArtists.length > 0 &&
    !currentTrack.artistName.toLowerCase().includes('ft.') &&
    !currentTrack.artistName.toLowerCase().includes('feat.')
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName;

  const handleStartDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    e.preventDefault();
    e.stopPropagation();
    setIsWindowMenuOpen(false);
    setIsDragging(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origLeft = leftPx;
    const origTop = topPx;

    const onMove = (ev: PointerEvent) => {
      const nextLeft = Math.max(
        minLeft,
        Math.min(maxLeft, origLeft + (ev.clientX - startX))
      );
      const nextTop = Math.max(
        minTop,
        Math.min(maxTop, origTop + (ev.clientY - startY))
      );
      updateVideoWindow({
        xPct: (nextLeft / Math.max(1, viewport.w)) * 100,
        yPct: (nextTop / Math.max(1, viewport.h)) * 100,
        dockCorner: 'free',
        hasCustomPosition: true,
      });
    };

    const onUp = () => {
      setIsDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStartResize = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setIsWindowMenuOpen(false);
    setIsResizing(true);

    const startX = e.clientX;
    const origW = widthPx;
    const origLeft = leftPx;
    const origTop = topPx;
    const origH = videoHeightPx;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const rawW = corner.includes('e') ? origW + dx : origW - dx;
      const nextW = Math.round(
        Math.max(260, Math.min(Math.min(820, maxSafeWidth), rawW))
      );
      const nextH = Math.round((nextW * 9) / 16);

      const nextLeft = corner.includes('w')
        ? Math.max(minLeft, Math.min(maxLeft, origLeft + (origW - nextW)))
        : Math.max(
            minLeft,
            Math.min(viewport.w - nextW - EDGE_MARGIN_PX, origLeft)
          );

      const nextTotalH =
        HEADER_HEIGHT + nextH + (showFooter ? FOOTER_HEIGHT : 0);
      const nextMaxTop = Math.max(
        minTop,
        viewport.h - nextTotalH - BOTTOM_SAFE_PX
      );
      const nextTop = corner.includes('n')
        ? Math.max(minTop, Math.min(nextMaxTop, origTop + (origH - nextH)))
        : Math.max(minTop, Math.min(nextMaxTop, origTop));

      updateVideoWindow({
        widthPx: nextW,
        heightPx: nextH,
        xPct: (nextLeft / Math.max(1, viewport.w)) * 100,
        yPct: (nextTop / Math.max(1, viewport.h)) * 100,
        sizePreset: 'custom',
        dockCorner: 'free',
        hasCustomPosition: true,
      });
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const applySizePreset = (preset: Exclude<VideoSizePreset, 'custom'>) => {
    const dims = VIDEO_SIZE_PRESETS[preset];
    const safeW = Math.min(dims.widthPx, maxSafeWidth);
    const safeH = Math.round((safeW * 9) / 16);
    updateVideoWindow({
      widthPx: safeW,
      heightPx: safeH,
      sizePreset: preset,
      minimized: false,
      hasCustomPosition: true,
    });
  };

  const applyDockCorner = (corner: Exclude<VideoDockCorner, 'free'>) => {
    const curW = vwState.minimized ? MINIMIZED_WIDTH : widthPx;
    const curH = vwState.minimized
      ? MINIMIZED_VIDEO_HEIGHT
      : Math.round((curW * 9) / 16);
    const curTotalH =
      HEADER_HEIGHT + curH + (!vwState.minimized && vwState.showSongInfo ? FOOTER_HEIGHT : 0);
    const l =
      corner === 'top-left' || corner === 'bottom-left'
        ? EDGE_MARGIN_PX
        : Math.max(EDGE_MARGIN_PX, viewport.w - curW - EDGE_MARGIN_PX);
    const t =
      corner === 'top-left' || corner === 'top-right'
        ? TOP_SAFE_PX
        : Math.max(TOP_SAFE_PX, viewport.h - curTotalH - BOTTOM_SAFE_PX);
    updateVideoWindow({
      dockCorner: corner,
      xPct: (l / Math.max(1, viewport.w)) * 100,
      yPct: (t / Math.max(1, viewport.h)) * 100,
      hasCustomPosition: true,
    });
    setIsWindowMenuOpen(false);
  };

  const handleNativeFullscreen = () => {
    const target = videoContainerWrapRef.current || windowRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (target.requestFullscreen) {
        target.requestFullscreen().catch(() => {});
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe contexts
    }
  };

  const handleTryAlternative = async () => {
    if (findingAlternative) return;
    setFindingAlternative(true);
    setAlternativeNote(null);
    if (activeVideoId) {
      failedIdsRef.current.add(activeVideoId);
      void invalidateVideoMatch(activeVideoId);
    }

    try {
      const res = await resolvePlayableTrack({
        title: currentTrack.title,
        artistName: currentTrack.artistName,
        albumTitle: currentTrack.albumTitle,
        duration: currentTrack.duration,
        artwork: currentTrack.officialArtwork || currentTrack.artwork,
        recordingId:
          currentTrack.recordingId || currentTrack.musicBrainz?.recordingId,
        releaseGroupId: currentTrack.musicBrainz?.releaseGroupId,
        featuredArtists: currentTrack.featuredArtists,
        excludeIds: Array.from(failedIdsRef.current),
      });
      if (!res.ok || !res.track || res.track.youtubeVideoId === activeVideoId) {
        setAlternativeNote(
          res.message ||
            'No other embeddable official version found. You can watch this video directly on YouTube.'
        );
        return;
      }
      replaceCurrentTrackMedia(res.track);
    } finally {
      setFindingAlternative(false);
    }
  };

  return (
    <div
      ref={windowRef}
      data-testid="floating-video-window"
      data-video-surface={vwState.hidden ? 'hidden' : vwState.minimized ? 'minimized' : 'floating'}
      style={{
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        visibility: vwState.hidden ? 'hidden' : 'visible',
      }}
      aria-hidden={vwState.hidden}
      aria-label="Floating YouTube Video Player"
      className={`fixed z-[34] flex flex-col rounded-2xl bg-zinc-950/92 backdrop-blur-2xl shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)] transition-[opacity,transform] duration-200 select-none ${
        vwState.hidden
          ? 'opacity-0 scale-95 pointer-events-none'
          : 'opacity-100 scale-100 pointer-events-auto'
      } ${
        isEditingLayout
          ? 'ring-2 ring-amber-300/80'
          : isDragging || isResizing
            ? 'ring-2 ring-white/40'
            : 'ring-1 ring-white/15'
      }`}
    >
      {/* Dedicated Drag Handle Header (no duplicate track title when footer is expanded) */}
      <div
        onPointerDown={handleStartDrag}
        className="h-[34px] px-2.5 flex items-center justify-between gap-1.5 bg-zinc-950/95 border-b border-white/10 rounded-t-2xl cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="text-[11px] font-medium text-zinc-200 truncate">
            {vwState.minimized ? currentTrack.title : 'YouTube Video'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!vwState.minimized && (
            <div
              role="group"
              aria-label="Video window size preset"
              className="hidden sm:flex items-center rounded-lg bg-white/[0.06] p-0.5 mr-0.5"
            >
              {(['small', 'medium', 'large'] as const).map((presetKey) => {
                const label =
                  presetKey === 'small' ? 'S' : presetKey === 'medium' ? 'M' : 'L';
                const active = vwState.sizePreset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => applySizePreset(presetKey)}
                    title={`Resize video (${presetKey})`}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsWindowMenuOpen((v) => !v)}
              aria-label="Video window layout options"
              aria-expanded={isWindowMenuOpen}
              title="Dock, info, & reset options"
              className={`p-1 rounded-md transition-colors ${
                isWindowMenuOpen
                  ? 'bg-white/20 text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
            </button>

            {isWindowMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-8 w-52 rounded-xl vybe-glass-floating border border-white/20 p-2 shadow-2xl z-50 space-y-2 text-left"
              >
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 px-1.5">
                  Dock Corner
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['top-left', 'Top Left'],
                      ['top-right', 'Top Right'],
                      ['bottom-left', 'Bottom Left'],
                      ['bottom-right', 'Bottom Right'],
                    ] as const
                  ).map(([corner, label]) => (
                    <button
                      key={corner}
                      type="button"
                      onClick={() => applyDockCorner(corner)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] transition-colors ${
                        vwState.dockCorner === corner
                          ? 'bg-white/20 text-white font-medium'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <CornerDownRight className="w-2.5 h-2.5 opacity-70" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div className="border-t border-white/10 pt-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      updateVideoWindow({ showSongInfo: !vwState.showSongInfo });
                      setIsWindowMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1 rounded-lg text-[11px] text-zinc-200 hover:bg-white/10 transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Info className="w-3 h-3 text-zinc-400" />
                      <span>Song Info Footer</span>
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {vwState.showSongInfo ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      resetVideoWindow();
                      setIsWindowMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-zinc-200 hover:bg-white/10 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3 text-zinc-400" />
                    <span>Reset Position &amp; Size</span>
                  </button>

                  <a
                    href={watchOnYouTubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsWindowMenuOpen(false)}
                    className="w-full flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-zinc-200 hover:bg-white/10 transition-colors"
                  >
                    <ExternalLink className="w-3 h-3 text-zinc-400" />
                    <span>Watch on YouTube</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleNativeFullscreen}
            aria-label="Enter native fullscreen"
            title="Fullscreen video"
            className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Maximize className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => toggleVideoWindowMinimized()}
            aria-label={
              vwState.minimized ? 'Restore video window' : 'Minimize video window'
            }
            title={vwState.minimized ? 'Restore' : 'Minimize'}
            className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            {vwState.minimized ? (
              <Maximize2 className="w-3 h-3" />
            ) : (
              <Minus className="w-3 h-3" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleVideoWindowHidden(true)}
            aria-label="Hide video window"
            title="Hide video window (reopen from playback bar)"
            className="p-1 rounded-md text-zinc-300 hover:text-rose-200 hover:bg-rose-500/20 transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Official Unobstructed YouTube IFrame Video Surface */}
      <div
        ref={videoContainerWrapRef}
        style={{ height: `${videoHeightPx}px` }}
        className={`relative w-full bg-black overflow-hidden shrink-0 ${
          !showFooter ? 'rounded-b-2xl' : ''
        }`}
      >
        <div ref={containerRef} className="w-full h-full" />

        {/* Pointer shield ONLY active during drag or resize so iframe never swallows pointer events */}
        {(isDragging || isResizing) && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-30 bg-transparent cursor-grabbing"
          />
        )}

        {playbackError && (
          <div className="absolute inset-0 bg-zinc-950/95 p-4 flex flex-col items-center justify-center text-center gap-2.5 z-20">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="text-xs text-zinc-100 leading-relaxed max-w-xs">
              {playbackError}
            </p>
            {alternativeNote && (
              <p className="text-[11px] text-amber-200 max-w-xs">
                {alternativeNote}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleTryAlternative}
                disabled={findingAlternative}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-white transition-colors disabled:opacity-60"
                style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
              >
                {findingAlternative ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>Alternative</span>
              </button>

              <a
                href={watchOnYouTubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                <span>YouTube</span>
              </a>

              <button
                type="button"
                onClick={nextTrack}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
              >
                <SkipForward className="w-3 h-3" />
                <span>Next</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Coordinated Song Info Footer (moves, resizes, collapses, & hides with the video window) */}
      {showFooter && (
        <div
          data-testid="video-song-info-footer"
          className="px-3.5 py-2.5 bg-zinc-950/92 border-t border-white/10 rounded-b-2xl flex flex-col justify-center min-w-0 shrink-0"
        >
          <h3 className="font-display text-sm font-semibold text-white tracking-tight truncate">
            {currentTrack.title}
          </h3>
          <button
            type="button"
            onClick={() =>
              navigateTo('artist', {
                artistId: currentTrack.musicBrainz?.artistId,
                artistName: currentTrack.artistName,
              })
            }
            className="text-xs text-zinc-300/85 hover:text-white hover:underline underline-offset-2 transition-colors truncate text-left max-w-full mt-0.5"
          >
            {featuredLine}
          </button>
          {currentTrack.albumTitle &&
            currentTrack.albumTitle.toLowerCase() !==
              currentTrack.title.toLowerCase() && (
              <button
                type="button"
                onClick={() => {
                  if (currentTrack.musicBrainz?.releaseGroupId) {
                    navigateTo('mb-album', {
                      mbReleaseId: currentTrack.musicBrainz.releaseGroupId,
                    });
                  } else if (currentTrack.channelId) {
                    navigateTo('yt-channel', {
                      youtubeChannelId: currentTrack.channelId,
                    });
                  }
                }}
                className="text-[11px] text-zinc-400/80 hover:text-zinc-200 transition-colors truncate text-left max-w-full mt-0.5"
              >
                {currentTrack.albumTitle}
              </button>
            )}
        </div>
      )}

      {/* Corner Resize Handles (16:9 aspect ratio preserved) */}
      {!vwState.minimized && (
        <>
          <div
            data-testid="video-resize-se"
            onPointerDown={(e) => handleStartResize('se', e)}
            title="Drag corner to resize video"
            className="absolute -bottom-1 -right-1 w-4 h-4 cursor-nwse-resize z-40 flex items-center justify-center group"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/60 group-hover:bg-white border border-zinc-950 shadow transition-colors" />
          </div>
          <div
            onPointerDown={(e) => handleStartResize('sw', e)}
            title="Drag corner to resize video"
            className="absolute -bottom-1 -left-1 w-4 h-4 cursor-nesw-resize z-40 flex items-center justify-center group"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/40 group-hover:bg-white border border-zinc-950 shadow opacity-0 hover:opacity-100 transition-opacity" />
          </div>
          <div
            onPointerDown={(e) => handleStartResize('ne', e)}
            title="Drag corner to resize video"
            className="absolute -top-1 -right-1 w-4 h-4 cursor-nesw-resize z-40 flex items-center justify-center group"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/40 group-hover:bg-white border border-zinc-950 shadow opacity-0 hover:opacity-100 transition-opacity" />
          </div>
          <div
            onPointerDown={(e) => handleStartResize('nw', e)}
            title="Drag corner to resize video"
            className="absolute -top-1 -left-1 w-4 h-4 cursor-nwse-resize z-40 flex items-center justify-center group"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/40 group-hover:bg-white border border-zinc-950 shadow opacity-0 hover:opacity-100 transition-opacity" />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Fullscreen edge-to-edge HTML5 <video> background renderer strictly for
 * authorized local/HTML5 video files (never YouTube IFrame).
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
