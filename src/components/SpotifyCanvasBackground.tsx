import { Check, Film, Info, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  canvasBelongsToCurrentTrack,
  extractSpotifyTrackId,
  lookupAuthorizedCanvasDetailed,
  type CanvasLookupStatus,
} from '../services/authorizedCanvasProvider';
import { CanvasBackgroundMode, CanvasLayout } from '../types/music';

/**
 * Spotify audio remains entirely in the Spotify SDK.
 * Canvas videos are muted decorative layers. When no Canvas is available
 * or the user switches to Reactive Background, VYBE's animated artwork-reactive
 * background renders cleanly full-screen.
 */
const LAYOUT_OPTIONS: {
  id: CanvasLayout;
  labelKey:
    | 'canvasBg.layoutOriginal'
    | 'canvasBg.layoutLateral'
    | 'canvasBg.layoutDiffuse'
    | 'canvasBg.layoutStage'
    | 'canvasBg.layoutFullscreen';
}[] = [
  { id: 'original', labelKey: 'canvasBg.layoutOriginal' },
  { id: 'lateral', labelKey: 'canvasBg.layoutLateral' },
  { id: 'diffuse', labelKey: 'canvasBg.layoutDiffuse' },
  { id: 'stage', labelKey: 'canvasBg.layoutStage' },
  { id: 'fullscreen', labelKey: 'canvasBg.layoutFullscreen' },
];
const CANVAS_LAYOUT_KEY = 'vybe_canvas_desktop_layout_v1';
const CANVAS_CONTROLS_AUTOHIDE_MS = 4000;

function readLegacyCanvasLayout(): CanvasLayout {
  try {
    const saved = localStorage.getItem(CANVAS_LAYOUT_KEY);
    return LAYOUT_OPTIONS.some((option) => option.id === saved)
      ? (saved as CanvasLayout)
      : 'original';
  } catch {
    return 'original';
  }
}

export function SpotifyCanvasBackground() {
  const {
    currentTrack,
    activeView,
    settings,
    updateSettings,
    setCanvasBackgroundMode,
    setMenuInteracting,
    isPlaying,
    isUiHidden,
    isMobileViewport,
    isMobileNowPlayingOpen,
    setIsCanvasVideoCoveringStage,
  } = useVybe();
  const { t } = useTranslation();

  const foregroundRef = useRef<HTMLVideoElement | null>(null);
  const backdropRef = useRef<HTMLVideoElement | null>(null);
  const trackId =
    currentTrack?.sourceType === 'spotify'
      ? extractSpotifyTrackId(currentTrack.spotifyId) ||
        extractSpotifyTrackId(currentTrack.id)
      : null;

  // Isolate Spotify Canvas to Canvas+Lyrics and Cinema (canvas submode), yielding cleanly on mobile when MobileNowPlaying is active
  const isCinemaCanvas =
    settings.visualMode === 'cinema' &&
    (settings.cinemaSubMode ?? 'canvas') === 'canvas';
  const canvasModeEnabled =
    (settings.visualMode === 'canvas-lyrics' || isCinemaCanvas) &&
    !(isMobileViewport && isMobileNowPlayingOpen);
  const canvasBgMode: CanvasBackgroundMode =
    settings.visualMode === 'cinema'
      ? 'spotify-canvas'
      : settings.canvasBackgroundMode === 'reactive'
        ? 'reactive'
        : 'spotify-canvas';
  const wantsSpotifyCanvas = canvasBgMode === 'spotify-canvas';
  const autoHideEnabled = settings.canvasControlsAutoHide ?? true;

  const layout: CanvasLayout =
    settings.canvasLayout &&
    LAYOUT_OPTIONS.some((o) => o.id === settings.canvasLayout)
      ? settings.canvasLayout
      : readLegacyCanvasLayout();

  const changeLayout = (next: CanvasLayout) => {
    updateSettings({ canvasLayout: next });
    try {
      localStorage.setItem(CANVAS_LAYOUT_KEY, next);
    } catch {
      // Storage may be disabled
    }
  };

  const [canvas, setCanvas] = useState<{ id: string; url: string } | null>(null);
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [lookupStatus, setLookupStatus] = useState<CanvasLookupStatus | 'loading'>('loading');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [controlsAutoHidden, setControlsAutoHidden] = useState(false);
  const [controlsHovered, setControlsHovered] = useState(false);
  const [controlsFocused, setControlsFocused] = useState(false);
  const autoHideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMenuInteracting(controlsOpen);
    return () => setMenuInteracting(false);
  }, [controlsOpen, setMenuInteracting]);

  useEffect(() => {
    if (!canvasModeEnabled || activeView !== 'home') {
      setControlsOpen(false);
    }
  }, [canvasModeEnabled, activeView]);

  useEffect(() => {
    setCanvas(null);
    setReadyUrl(null);
    setFailedUrl(null);
    setLookupStatus('loading');
    if (!trackId || !canvasModeEnabled || !wantsSpotifyCanvas) return;

    const controller = new AbortController();
    const requestTimeout = window.setTimeout(() => controller.abort(), 8000);
    lookupAuthorizedCanvasDetailed(
      {
        trackId,
        title: currentTrack?.title ?? '',
        artist: currentTrack?.artistName ?? '',
        album: currentTrack?.albumTitle,
        durationMs: currentTrack?.duration ? currentTrack.duration * 1000 : undefined,
      },
      controller.signal
    )
      .then(({ url, status }) => {
        if (controller.signal.aborted) return;
        setLookupStatus(status);
        if (url) setCanvas({ id: trackId, url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupStatus('network-error');
      })
      .finally(() => window.clearTimeout(requestTimeout));

    return () => {
      window.clearTimeout(requestTimeout);
      controller.abort();
    };
  }, [
    trackId,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.albumTitle,
    currentTrack?.duration,
    canvasModeEnabled,
    wantsSpotifyCanvas,
  ]);

  useEffect(() => {
    if (!wantsSpotifyCanvas) return;
    for (const video of [foregroundRef.current, backdropRef.current]) {
      if (!video) continue;
      if (!isPlaying) {
        video.pause();
      } else {
        void video.play().catch(() => {
          // Retain last frame cleanly on background tab throttle
        });
      }
    }
  }, [isPlaying, canvas?.url, layout, wantsSpotifyCanvas]);

  useEffect(() => {
    if (!wantsSpotifyCanvas) return;
    const resumeWhenVisible = () => {
      if (document.visibilityState !== 'visible' || !isPlaying) return;
      for (const video of [foregroundRef.current, backdropRef.current]) {
        if (video?.paused) void video.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', resumeWhenVisible);
    window.addEventListener('focus', resumeWhenVisible);
    return () => {
      document.removeEventListener('visibilitychange', resumeWhenVisible);
      window.removeEventListener('focus', resumeWhenVisible);
    };
  }, [isPlaying, wantsSpotifyCanvas]);

  useEffect(() => {
    if (!canvas?.url || readyUrl === canvas.url || failedUrl === canvas.url) return;
    const timeout = window.setTimeout(() => setFailedUrl(canvas.url), 12000);
    return () => window.clearTimeout(timeout);
  }, [canvas?.url, readyUrl, failedUrl]);

  // Optional 4s inactivity auto-hide strictly for secondary Canvas background controls
  const bumpCanvasControlsActivity = useCallback(() => {
    setControlsAutoHidden(false);
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (
      !autoHideEnabled ||
      !canvasModeEnabled ||
      activeView !== 'home' ||
      controlsOpen ||
      controlsHovered ||
      controlsFocused
    ) {
      return;
    }
    autoHideTimerRef.current = window.setTimeout(() => {
      setControlsAutoHidden(true);
    }, CANVAS_CONTROLS_AUTOHIDE_MS);
  }, [
    autoHideEnabled,
    canvasModeEnabled,
    activeView,
    controlsOpen,
    controlsHovered,
    controlsFocused,
  ]);

  useEffect(() => {
    if (!canvasModeEnabled || activeView !== 'home' || !autoHideEnabled) {
      setControlsAutoHidden(false);
      if (autoHideTimerRef.current) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
      return;
    }
    bumpCanvasControlsActivity();
    const onWake = () => bumpCanvasControlsActivity();
    window.addEventListener('pointerdown', onWake, { passive: true });
    window.addEventListener('mousemove', onWake, { passive: true });
    window.addEventListener('keydown', onWake);
    return () => {
      if (autoHideTimerRef.current) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
      window.removeEventListener('pointerdown', onWake);
      window.removeEventListener('mousemove', onWake);
      window.removeEventListener('keydown', onWake);
    };
  }, [
    canvasModeEnabled,
    activeView,
    autoHideEnabled,
    bumpCanvasControlsActivity,
  ]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setControlsOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [controlsOpen]);

  const showControls =
    settings.visualMode === 'canvas-lyrics' &&
    canvasModeEnabled &&
    activeView === 'home';
  const visible = Boolean(
    trackId &&
      currentTrack?.sourceType === 'spotify' &&
      (activeView === 'home' || settings.visualMode === 'cinema') &&
      canvasModeEnabled &&
      wantsSpotifyCanvas
  );
  const videoUrl =
    wantsSpotifyCanvas && canvasBelongsToCurrentTrack(canvas?.id, trackId)
      ? canvas!.url
      : null;
  const showVideo = Boolean(
    visible && videoUrl && readyUrl === videoUrl && failedUrl !== videoUrl
  );

  const diagnosticMessage =
    lookupStatus === 'endpoint-unavailable'
      ? t('canvasBg.diagEndpointUnavailable')
      : lookupStatus === 'not-found'
        ? t('canvasBg.diagNotFound')
        : lookupStatus === 'invalid-response'
          ? t('canvasBg.diagInvalidResponse')
          : lookupStatus === 'network-error'
            ? t('canvasBg.diagNetworkError')
            : lookupStatus === 'not-configured'
              ? t('canvasBg.diagNotConfigured')
              : t('canvasBg.diagVideoUnavailable');

  const isOriginal = layout === 'original';
  const isLateral = layout === 'lateral';
  const isDiffuse = layout === 'diffuse';
  const isStage = layout === 'stage';
  const cinemaFullscreen = settings.visualMode === 'cinema' && isCinemaCanvas;
  const showForeground = cinemaFullscreen || !isDiffuse;

  const coversStage = Boolean(
    visible &&
      showVideo &&
      (cinemaFullscreen || isMobileViewport || isDiffuse || layout === 'fullscreen')
  );
  useEffect(() => {
    setIsCanvasVideoCoveringStage(coversStage);
    return () => setIsCanvasVideoCoveringStage(false);
  }, [coversStage, setIsCanvasVideoCoveringStage]);
  const frameStyle = isOriginal
    ? { width: 'min(46vw, 48vh, 470px)', height: 'min(82vh, 760px)' }
    : isLateral
      ? { width: 'min(25vw, 39vh, 370px)', height: 'min(70vh, 700px)' }
      : isStage
        ? { width: 'min(76vw, 122vh)', height: 'min(60vh, 600px)' }
        : { width: '100%', height: '100%' };
  const featherMask = isOriginal
    ? 'linear-gradient(to bottom, transparent 0%, black 9%, black 88%, transparent 100%)'
    : isLateral
      ? 'radial-gradient(ellipse 75% 67% at center, black 64%, transparent 100%)'
      : isStage
        ? 'linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)'
        : undefined;

  return (
    <>
      {showControls && (
        <div
          data-testid="canvas-background-controls"
          onMouseEnter={() => setControlsHovered(true)}
          onMouseLeave={() => setControlsHovered(false)}
          onFocus={() => setControlsFocused(true)}
          onBlur={() => setControlsFocused(false)}
          className={`fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[64px] right-3 sm:right-6 z-[38] flex flex-col items-end gap-1 transition-opacity duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            (controlsAutoHidden || isUiHidden) && !controlsOpen
              ? 'opacity-0 pointer-events-none'
              : 'opacity-100 pointer-events-auto'
          }`}
        >
          {/* Unified Single Compact Floating Trigger Button (Desktop & Mobile) */}
          <button
            type="button"
            data-testid="canvas-controls-trigger"
            onClick={() => {
              bumpCanvasControlsActivity();
              setControlsOpen((v) => !v);
            }}
            aria-label={t('canvasBg.controlsTrigger')}
            aria-expanded={controlsOpen}
            title={t('canvasBg.controlsTrigger')}
            className={`relative w-10 h-10 sm:w-9 sm:h-9 rounded-2xl border backdrop-blur-xl flex items-center justify-center shadow-lg transition-all ${
              controlsOpen
                ? 'bg-white/[0.16] border-white/28 text-white'
                : 'vybe-glass-subtle text-zinc-100 hover:bg-white/15 hover:border-white/25'
            }`}
          >
            {wantsSpotifyCanvas ? (
              <Film className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4 text-white/85" />
            )}
            <span
              aria-hidden="true"
              className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                !wantsSpotifyCanvas
                  ? 'bg-white/80'
                  : showVideo
                    ? 'bg-emerald-400'
                    : lookupStatus !== 'loading'
                      ? 'bg-amber-400'
                      : 'bg-zinc-400'
              }`}
            />
          </button>
        </div>
      )}

      {/* Responsive Compact Canvas Controls Popover (Desktop) / Bottom Sheet (Mobile) */}
      {controlsOpen &&
        showControls &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[135] flex flex-col justify-end sm:block">
            <div
              onClick={() => setControlsOpen(false)}
              className="fixed inset-0 bg-black/55 sm:bg-transparent"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('canvasBg.title')}
              data-testid="canvas-controls-popover"
              onClick={(e) => e.stopPropagation()}
              className="relative sm:fixed sm:top-[110px] sm:right-6 w-full sm:w-[328px] max-h-[calc(100dvh-130px)] overflow-y-auto vybe-scroll rounded-t-3xl sm:rounded-2xl vybe-glass-strong border-t sm:border border-white/16 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:pb-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-white/75 shrink-0" />
                  <h3 className="font-display text-sm font-semibold text-white truncate">
                    {t('canvasBg.title')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setControlsOpen(false)}
                  aria-label={t('common.close')}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Background Type */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                  {t('canvasBg.backgroundType')}
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    data-testid="canvas-bg-spotify-btn"
                    aria-pressed={wantsSpotifyCanvas}
                    onClick={() => setCanvasBackgroundMode('spotify-canvas')}
                    className={`min-h-[44px] w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      wantsSpotifyCanvas
                        ? 'bg-white/[0.14] border-white/28 text-white'
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Film className="w-4 h-4 text-emerald-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {t('canvasBg.spotifyCanvas')}
                        </p>
                        <p className="text-[11px] text-zinc-400 leading-snug line-clamp-1">
                          {t('canvasBg.spotifyCanvasDesc')}
                        </p>
                      </div>
                    </div>
                    {wantsSpotifyCanvas && (
                      <Check className="w-4 h-4 text-white shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="canvas-bg-reactive-btn"
                    aria-pressed={!wantsSpotifyCanvas}
                    onClick={() => setCanvasBackgroundMode('reactive')}
                    className={`min-h-[44px] w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      !wantsSpotifyCanvas
                        ? 'bg-white/[0.14] border-white/28 text-white'
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="w-4 h-4 text-white/80 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {t('canvasBg.reactive')}
                        </p>
                        <p className="text-[11px] text-zinc-400 leading-snug line-clamp-1">
                          {t('canvasBg.reactiveDesc')}
                        </p>
                      </div>
                    </div>
                    {!wantsSpotifyCanvas && (
                      <Check className="w-4 h-4 text-white shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              {/* 2. Canvas Layout (shown ONLY when Spotify Canvas is active) */}
              {wantsSpotifyCanvas && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    {t('canvasBg.canvasLayoutHeading')}
                  </p>
                  <div
                    className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1 rounded-xl border border-white/10 bg-black/40 p-1"
                    role="group"
                    aria-label={t('canvasBg.desktopLayoutAria')}
                  >
                    {LAYOUT_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => changeLayout(option.id)}
                        aria-pressed={layout === option.id}
                        className={`flex-1 min-h-[34px] rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          layout === option.id
                            ? 'bg-white/[0.18] text-white border border-white/20'
                            : 'text-zinc-300/80 hover:bg-white/10 hover:text-white border border-transparent'
                        }`}
                      >
                        {t(option.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Diagnostic message if Spotify Canvas unavailable */}
              {visible && !showVideo && lookupStatus !== 'loading' && (
                <div
                  role="status"
                  className="rounded-xl bg-amber-500/12 border border-amber-400/25 px-3 py-2 text-[11px] text-amber-100/90 leading-relaxed flex items-start gap-2"
                >
                  <Info className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                  <span>{diagnosticMessage}</span>
                </div>
              )}

              {/* 3. Auto-Hide Controls Toggle */}
              <div className="rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    {t('canvasBg.autoHideLabel')}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    {t('canvasBg.autoHideDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoHideEnabled}
                  onClick={() =>
                    updateSettings({
                      canvasControlsAutoHide: !autoHideEnabled,
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    autoHideEnabled ? 'bg-white/40' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                      autoHideEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {wantsSpotifyCanvas && (
        <div
          className={`fixed inset-0 min-w-full min-h-full w-[100dvw] h-[100dvh] z-[1] pointer-events-none overflow-hidden transition-opacity duration-500 ${
            visible && showVideo ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
          data-spotify-canvas={showVideo && visible ? 'video' : 'hidden'}
          data-canvas-layout={cinemaFullscreen ? 'cinema-fullscreen' : layout}
        >
          {visible && videoUrl && failedUrl !== videoUrl && (
            <>
              {!isMobileViewport && !cinemaFullscreen && (
                <div
                  className={`hidden sm:block absolute inset-[-12%] overflow-hidden transition-opacity duration-700 ${
                    showVideo ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <video
                    ref={backdropRef}
                    src={videoUrl}
                  autoPlay={isPlaying}
                  loop
                  muted
                  playsInline
                  disableRemotePlayback
                  preload="metadata"
                  aria-hidden="true"
                  className={`h-full w-full scale-125 object-cover saturate-125 transition-all duration-700 ${
                    isDiffuse
                      ? 'blur-[24px] opacity-90'
                      : isStage
                        ? 'blur-[45px] opacity-65'
                        : isLateral
                          ? 'blur-[60px] opacity-50'
                          : isOriginal
                            ? 'blur-[70px] opacity-65'
                            : 'blur-[65px] opacity-30'
                  }`}
                />
                <div
                  className={`absolute inset-0 transition-colors duration-700 ${
                    isDiffuse || isLateral ? 'bg-black/45' : 'bg-black/30'
                  }`}
                />
                {isLateral && (
                  <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/45 to-transparent" />
                )}
                {isDiffuse && (
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.48)_0%,transparent_80%)]" />
                )}
                {isStage && (
                  <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/50" />
                )}
              </div>
              )}

              <div
                className={`absolute inset-0 w-full h-full flex items-center transition-opacity duration-700 ${
                  cinemaFullscreen
                    ? 'justify-center p-0'
                    : `${isLateral ? 'justify-end pr-[max(3vw,24px)]' : 'justify-center'} ${
                        isStage ? 'pt-[6vh]' : ''
                      } max-sm:!justify-center max-sm:!p-0`
                } ${
                  showVideo && showForeground ? 'opacity-100' : 'opacity-0'
                } max-sm:!opacity-100`}
              >
                <div
                  className={`relative overflow-hidden max-sm:!h-full max-sm:!w-full max-sm:!rounded-none max-sm:!shadow-none max-sm:!transform-none max-sm:!mask-none ${
                    cinemaFullscreen
                      ? 'w-full h-full !rounded-none !shadow-none !transform-none !mask-none'
                      : `transition-all duration-700 ${
                          isOriginal
                            ? 'rounded-[42px] shadow-[0_0_110px_35px_rgba(0,0,0,0.28)]'
                            : isLateral
                              ? 'rounded-[42px] shadow-[0_0_110px_25px_rgba(0,0,0,0.3)]'
                              : isStage
                                ? 'rounded-[36px] shadow-[0_0_110px_35px_rgba(0,0,0,0.35)]'
                                : 'h-full w-full'
                        }`
                  }`}
                  style={{
                    ...(cinemaFullscreen ? { width: '100%', height: '100%' } : frameStyle),
                    ...(!cinemaFullscreen && featherMask
                      ? { maskImage: featherMask, WebkitMaskImage: featherMask }
                      : {}),
                  }}
                >
                  <video
                    ref={foregroundRef}
                    key={videoUrl}
                    src={videoUrl}
                    autoPlay={isPlaying}
                    loop
                    muted
                    playsInline
                    disableRemotePlayback
                    preload="auto"
                    onCanPlay={() => setReadyUrl(videoUrl)}
                    onLoadedData={() => setReadyUrl(videoUrl)}
                    onError={() => {
                      setFailedUrl(videoUrl);
                      setReadyUrl(null);
                    }}
                    className="h-full w-full min-w-full min-h-full block object-cover object-center"
                  />
                  {!cinemaFullscreen && isStage && (
                    <div className="hidden sm:block absolute inset-0 bg-black/15" />
                  )}
                </div>
              </div>

              {/* Adaptive mobile readability scrim over full-bleed Canvas video */}
              <div className="sm:hidden absolute inset-0 bg-gradient-to-b from-black/22 via-black/5 to-black/42 pointer-events-none" />
            </>
          )}

          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              background: cinemaFullscreen
                ? `rgba(4, 5, 9, ${Math.min(0.85, Math.max(0.12, (settings.cinemaBgDim ?? 38) / 100))})`
                : 'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.04) 0%, rgba(4,6,10,0.38) 100%)',
            }}
          />
        </div>
      )}
    </>
  );
}

