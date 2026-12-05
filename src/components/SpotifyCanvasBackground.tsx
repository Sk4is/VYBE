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

  // Isolate Spotify Canvas strictly to Canvas + Lyrics mode
  const canvasModeEnabled = settings.visualMode === 'canvas-lyrics';
  const canvasBgMode: CanvasBackgroundMode =
    settings.canvasBackgroundMode === 'reactive' ? 'reactive' : 'spotify-canvas';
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
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [controlsAutoHidden, setControlsAutoHidden] = useState(false);
  const [controlsHovered, setControlsHovered] = useState(false);
  const [controlsFocused, setControlsFocused] = useState(false);
  const autoHideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMenuInteracting(mobileSheetOpen || showDiagnostics);
    return () => setMenuInteracting(false);
  }, [mobileSheetOpen, showDiagnostics, setMenuInteracting]);

  useEffect(() => {
    if (!canvasModeEnabled || activeView !== 'home') {
      setMobileSheetOpen(false);
      setShowDiagnostics(false);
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
      mobileSheetOpen ||
      showDiagnostics ||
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
    mobileSheetOpen,
    showDiagnostics,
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
    if (!mobileSheetOpen && !showDiagnostics) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
        setShowDiagnostics(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [mobileSheetOpen, showDiagnostics]);

  const showControls = canvasModeEnabled && activeView === 'home' && !isUiHidden;
  const visible = Boolean(
    trackId &&
      currentTrack?.sourceType === 'spotify' &&
      activeView === 'home' &&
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
  const showForeground = !isDiffuse;

  const coversStage = Boolean(
    visible && showVideo && (isMobileViewport || isDiffuse || layout === 'fullscreen')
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
          className={`fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[56px] right-2.5 sm:right-5 z-[38] flex flex-col items-end gap-1 transition-opacity duration-300 ${
            controlsAutoHidden && !mobileSheetOpen && !showDiagnostics
              ? 'opacity-0 pointer-events-none'
              : 'opacity-100 pointer-events-auto'
          }`}
        >
          {/* MOBILE (< sm): Single Compact 44x44px Floating Background Trigger */}
          <button
            type="button"
            data-testid="mobile-canvas-controls-trigger"
            onClick={() => {
              bumpCanvasControlsActivity();
              setMobileSheetOpen((v) => !v);
            }}
            aria-label={t('canvasBg.controlsTrigger')}
            aria-expanded={mobileSheetOpen}
            className={`sm:hidden relative w-11 h-11 rounded-2xl border backdrop-blur-xl flex items-center justify-center shadow-lg transition-colors ${
              mobileSheetOpen
                ? 'bg-white/20 border-white/30 text-white'
                : 'bg-black/45 border-white/15 text-zinc-100 hover:bg-black/60'
            }`}
          >
            {wantsSpotifyCanvas ? (
              <Film className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4 text-sky-300" />
            )}
            <span
              aria-hidden="true"
              className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${
                !wantsSpotifyCanvas
                  ? 'bg-sky-400'
                  : showVideo
                    ? 'bg-emerald-400'
                    : lookupStatus !== 'loading'
                      ? 'bg-amber-400'
                      : 'bg-zinc-400'
              }`}
            />
          </button>

          {/* DESKTOP (>= sm): Compact Minimalist Mode Toggle + 5-Layout Selector */}
          <div className="hidden sm:flex flex-col items-end gap-1">
            <div
              role="group"
              aria-label={t('canvasBg.title')}
              className="inline-flex items-center gap-0.5 rounded-xl border border-white/12 bg-black/45 p-0.5 backdrop-blur-xl shadow-lg"
            >
              <button
                type="button"
                data-testid="canvas-bg-spotify-btn"
                aria-pressed={wantsSpotifyCanvas}
                onClick={() => setCanvasBackgroundMode('spotify-canvas')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  wantsSpotifyCanvas
                    ? 'bg-white/20 text-white shadow-sm'
                    : 'text-zinc-300/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <Film className="w-3 h-3 shrink-0" />
                <span>{t('canvasBg.spotifyCanvas')}</span>
              </button>
              <button
                type="button"
                data-testid="canvas-bg-reactive-btn"
                aria-pressed={!wantsSpotifyCanvas}
                onClick={() => setCanvasBackgroundMode('reactive')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  !wantsSpotifyCanvas
                    ? 'bg-white/20 text-white shadow-sm'
                    : 'text-zinc-300/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>{t('canvasBg.reactive')}</span>
              </button>
              {visible && !showVideo && lookupStatus !== 'loading' && (
                <button
                  type="button"
                  onClick={() => setShowDiagnostics((v) => !v)}
                  aria-label={t('canvasBg.unavailableFallback')}
                  aria-expanded={showDiagnostics}
                  title={t('canvasBg.unavailableFallback')}
                  className={`p-1 rounded-lg transition-colors ${
                    showDiagnostics
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'text-amber-300/80 hover:text-amber-200 hover:bg-white/10'
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {visible && showVideo && (
              <div
                className="flex items-center justify-end gap-0.5 rounded-xl border border-white/12 bg-black/45 p-0.5 shadow-lg backdrop-blur-xl"
                role="group"
                aria-label={t('canvasBg.desktopLayoutAria')}
              >
                {LAYOUT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => changeLayout(option.id)}
                    aria-pressed={layout === option.id}
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      layout === option.id
                        ? 'bg-white/22 text-white'
                        : 'text-white/60 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {t(option.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {visible && !showVideo && lookupStatus !== 'loading' && showDiagnostics && (
              <div
                role="status"
                className="max-w-xs rounded-xl border border-white/15 bg-black/85 p-3 text-[11px] text-white/85 backdrop-blur-xl leading-relaxed shadow-xl"
              >
                {diagnosticMessage}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Compact Canvas Background Popover Sheet */}
      {mobileSheetOpen &&
        showControls &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[135] sm:hidden flex flex-col justify-end">
            <div
              onClick={() => setMobileSheetOpen(false)}
              className="absolute inset-0 bg-black/70"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('canvasBg.title')}
              data-testid="mobile-canvas-controls-sheet"
              onClick={(e) => e.stopPropagation()}
              className="relative w-full rounded-t-3xl bg-[#0e0c18]/96 backdrop-blur-md border-t border-white/15 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] space-y-3.5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-[#B9AEFF] shrink-0" />
                  <h3 className="font-display text-sm font-semibold text-white truncate">
                    {t('canvasBg.title')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label={t('common.close')}
                  className="w-11 h-11 rounded-xl flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  data-testid="canvas-bg-spotify-btn"
                  aria-pressed={wantsSpotifyCanvas}
                  onClick={() => {
                    setCanvasBackgroundMode('spotify-canvas');
                    setMobileSheetOpen(false);
                  }}
                  className={`min-h-[48px] w-full px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                    wantsSpotifyCanvas
                      ? 'bg-[#4A3BD1]/25 border-[#7969F5]/55 text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Film className="w-4 h-4 text-emerald-300 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {t('canvasBg.spotifyCanvas')}
                      </p>
                      <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                        {t('canvasBg.spotifyCanvasDesc')}
                      </p>
                    </div>
                  </div>
                  {wantsSpotifyCanvas && (
                    <Check className="w-4 h-4 text-[#B9AEFF] shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  data-testid="canvas-bg-reactive-btn"
                  aria-pressed={!wantsSpotifyCanvas}
                  onClick={() => {
                    setCanvasBackgroundMode('reactive');
                    setMobileSheetOpen(false);
                  }}
                  className={`min-h-[48px] w-full px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                    !wantsSpotifyCanvas
                      ? 'bg-[#4A3BD1]/25 border-[#7969F5]/55 text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {t('canvasBg.reactive')}
                      </p>
                      <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                        {t('canvasBg.reactiveDesc')}
                      </p>
                    </div>
                  </div>
                  {!wantsSpotifyCanvas && (
                    <Check className="w-4 h-4 text-[#B9AEFF] shrink-0" />
                  )}
                </button>
              </div>

              {visible && !showVideo && lookupStatus !== 'loading' && (
                <div
                  role="status"
                  className="rounded-2xl bg-amber-500/12 border border-amber-400/25 px-3.5 py-2.5 text-[11px] text-amber-100/90 leading-relaxed"
                >
                  {diagnosticMessage}
                </div>
              )}

              <div className="rounded-2xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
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
                    autoHideEnabled ? 'bg-[#4A3BD1]' : 'bg-white/15'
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
          className={`fixed inset-0 z-[1] pointer-events-none overflow-hidden transition-opacity duration-500 ${
            visible && showVideo ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
          data-spotify-canvas={showVideo && visible ? 'video' : 'hidden'}
          data-canvas-layout={layout}
        >
          {visible && videoUrl && failedUrl !== videoUrl && (
            <>
              {!isMobileViewport && (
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
                className={`absolute inset-0 flex items-center transition-opacity duration-700 ${
                  isLateral ? 'justify-end pr-[max(3vw,24px)]' : 'justify-center'
                } ${isStage ? 'pt-[6vh]' : ''} ${
                  showVideo && showForeground ? 'opacity-100' : 'opacity-0'
                } max-sm:!justify-center max-sm:!p-0 max-sm:!opacity-100`}
              >
                <div
                  className={`relative overflow-hidden transition-all duration-700 max-sm:!h-full max-sm:!w-full max-sm:!rounded-none max-sm:!shadow-none max-sm:!transform-none max-sm:!mask-none ${
                    isOriginal
                      ? 'rounded-[42px] shadow-[0_0_110px_35px_rgba(0,0,0,0.28)]'
                      : isLateral
                        ? 'rounded-[42px] shadow-[0_0_110px_25px_rgba(0,0,0,0.3)]'
                        : isStage
                          ? 'rounded-[36px] shadow-[0_0_110px_35px_rgba(0,0,0,0.35)]'
                          : 'h-full w-full'
                  }`}
                  style={{
                    ...frameStyle,
                    ...(featherMask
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
                    preload="auto"
                    onCanPlay={() => setReadyUrl(videoUrl)}
                    onLoadedData={() => setReadyUrl(videoUrl)}
                    onError={() => {
                      setFailedUrl(videoUrl);
                      setReadyUrl(null);
                    }}
                    className="h-full w-full object-cover object-center"
                  />
                  {isStage && <div className="hidden sm:block absolute inset-0 bg-black/15" />}
                </div>
              </div>

              {/* Adaptive mobile readability scrim over full-bleed Canvas video */}
              <div className="sm:hidden absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/60 pointer-events-none" />
            </>
          )}

          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.04) 0%, rgba(4,6,10,0.38) 100%)',
            }}
          />
        </div>
      )}
    </>
  );
}

