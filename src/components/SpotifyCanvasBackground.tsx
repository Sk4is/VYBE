import { Film, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
    isPlaying,
    isUiHidden,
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

  const isOriginal = layout === 'original';
  const isLateral = layout === 'lateral';
  const isDiffuse = layout === 'diffuse';
  const isStage = layout === 'stage';
  const showForeground = !isDiffuse;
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
          className="fixed top-[calc(env(safe-area-inset-top,0px)+58px)] sm:top-14 right-3 sm:right-5 z-[38] flex flex-col items-end gap-1.5 max-w-[calc(100vw-24px)] pointer-events-auto"
          data-testid="canvas-background-controls"
        >
          {/* Canvas Background Mode Switch: Spotify Canvas vs Reactive Background */}
          <div
            role="group"
            aria-label={t('canvasBg.title')}
            className="inline-flex items-center gap-0.5 rounded-2xl border border-white/15 bg-black/55 p-1 backdrop-blur-xl shadow-xl"
          >
            <button
              type="button"
              data-testid="canvas-bg-spotify-btn"
              aria-pressed={wantsSpotifyCanvas}
              onClick={() => setCanvasBackgroundMode('spotify-canvas')}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 min-h-[34px] max-md:min-h-[38px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                wantsSpotifyCanvas
                  ? 'bg-white/22 text-white shadow-sm'
                  : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>{t('canvasBg.spotifyCanvas')}</span>
            </button>
            <button
              type="button"
              data-testid="canvas-bg-reactive-btn"
              aria-pressed={!wantsSpotifyCanvas}
              onClick={() => setCanvasBackgroundMode('reactive')}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 min-h-[34px] max-md:min-h-[38px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                !wantsSpotifyCanvas
                  ? 'bg-white/22 text-white shadow-sm'
                  : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{t('canvasBg.reactive')}</span>
            </button>
          </div>

          {/* Desktop 5-Layout Selector when Spotify Canvas video is active */}
          {visible && showVideo && (
            <div
              className="hidden sm:flex flex-wrap items-center justify-end gap-1 rounded-2xl border border-white/15 bg-black/60 p-1 shadow-xl backdrop-blur-xl"
              role="group"
              aria-label={t('canvasBg.desktopLayoutAria')}
            >
              {LAYOUT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => changeLayout(option.id)}
                  aria-pressed={layout === option.id}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    layout === option.id
                      ? 'bg-white/25 text-white'
                      : 'text-white/65 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {t(option.labelKey)}
                </button>
              ))}
            </div>
          )}

          {/* Subtle notice / desktop diagnostic when Spotify Canvas is selected but unavailable */}
          {visible && !showVideo && lookupStatus !== 'loading' && (
            <div className="flex flex-col items-end gap-1.5">
              <button
                type="button"
                className="rounded-xl border border-white/12 bg-black/50 px-2.5 py-1 text-[10px] sm:text-[11px] text-zinc-300/85 backdrop-blur-xl hover:text-white transition-colors"
                onClick={() => setShowDiagnostics((value) => !value)}
                aria-expanded={showDiagnostics}
              >
                {t('canvasBg.unavailableFallback')}
              </button>
              {showDiagnostics && (
                <div
                  role="status"
                  className="max-w-[260px] sm:max-w-xs rounded-xl border border-white/15 bg-black/85 p-3 text-[11px] text-white/85 backdrop-blur-xl leading-relaxed"
                >
                  {lookupStatus === 'endpoint-unavailable'
                    ? t('canvasBg.diagEndpointUnavailable')
                    : lookupStatus === 'not-found'
                      ? t('canvasBg.diagNotFound')
                      : lookupStatus === 'invalid-response'
                        ? t('canvasBg.diagInvalidResponse')
                        : lookupStatus === 'network-error'
                          ? t('canvasBg.diagNetworkError')
                          : lookupStatus === 'not-configured'
                            ? t('canvasBg.diagNotConfigured')
                            : t('canvasBg.diagVideoUnavailable')}
                </div>
              )}
            </div>
          )}
        </div>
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

