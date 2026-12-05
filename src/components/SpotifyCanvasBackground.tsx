import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { canvasBelongsToCurrentTrack, extractSpotifyTrackId, lookupAuthorizedCanvas } from '../services/authorizedCanvasProvider';

/**
 * Spotify audio remains entirely in the Spotify SDK.
 * This is a muted, decorative video or animated *real album artwork*.
 * No YouTube embeds, stock footage or thematic videos.
 */
type CanvasLayout = 'original' | 'lateral' | 'diffuse' | 'stage' | 'fullscreen';
const LAYOUT_OPTIONS: { id: CanvasLayout; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'lateral', label: 'Lateral' },
  { id: 'diffuse', label: 'Difuso' },
  { id: 'stage', label: 'Escenario' },
  { id: 'fullscreen', label: 'Fullscreen' },
];
const CANVAS_LAYOUT_KEY = 'vybe_canvas_desktop_layout_v1';

export function SpotifyCanvasBackground() {
  const { currentTrack, activeView, settings } = useVybe();
  const trackId = currentTrack?.sourceType === 'spotify'
    ? (extractSpotifyTrackId(currentTrack.spotifyId) || extractSpotifyTrackId(currentTrack.id)) : null;
  const canvasModeEnabled = settings.visualMode === 'canvas-lyrics' || settings.backgroundMode === 'video';
  const [layout, setLayout] = useState<CanvasLayout>(() => {
    try { const saved = localStorage.getItem(CANVAS_LAYOUT_KEY); return LAYOUT_OPTIONS.some(option => option.id === saved) ? saved as CanvasLayout : 'original'; }
    catch { return 'original'; }
  });
  const changeLayout = (next: CanvasLayout) => {
    setLayout(next);
    try { localStorage.setItem(CANVAS_LAYOUT_KEY, next); } catch { /* Storage may be disabled */ }
  };
  const [canvas, setCanvas] = useState<{ id: string; url: string } | null>(null);
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);

  useEffect(() => {
    setCanvas(null);
    setReadyUrl(null);
    setFailedUrl(null);
    setPlayingUrl(null);
    if (!trackId || !canvasModeEnabled) return;
    const controller = new AbortController();
    // Avoid hanging forever when an authorized provider is unreachable.
    const requestTimeout = window.setTimeout(() => controller.abort(), 8000);
    lookupAuthorizedCanvas({
      trackId,
      title: currentTrack?.title ?? '',
      artist: currentTrack?.artistName ?? '',
      album: currentTrack?.albumTitle,
      durationMs: currentTrack?.duration ? currentTrack.duration * 1000 : undefined,
    }, controller.signal).then((url) => {
      if (!controller.signal.aborted && url) setCanvas({ id: trackId, url });
    }).catch(() => { /* Preserve artwork on provider failure */ })
      .finally(() => window.clearTimeout(requestTimeout));
    return () => { window.clearTimeout(requestTimeout); controller.abort(); };
  }, [trackId, currentTrack?.title, currentTrack?.artistName, currentTrack?.albumTitle,
      currentTrack?.duration, canvasModeEnabled]);

  // A slow or blocked media request must never leave the background waiting forever.
  useEffect(() => {
    if (!canvas?.url || playingUrl === canvas.url || failedUrl === canvas.url) return;
    const timeout = window.setTimeout(() => setFailedUrl(canvas.url), 12000);
    return () => window.clearTimeout(timeout);
  }, [canvas?.url, playingUrl, failedUrl]);

  const visible = Boolean(trackId && currentTrack?.sourceType === 'spotify' &&
    activeView === 'home' && canvasModeEnabled);
  const videoUrl = canvasBelongsToCurrentTrack(canvas?.id, trackId) ? canvas!.url : null;
  const showVideo = Boolean(videoUrl && readyUrl === videoUrl && playingUrl === videoUrl && failedUrl !== videoUrl);
  const artwork = currentTrack?.officialArtwork || currentTrack?.artwork || null;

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
  const framePosition = 'none';
  const featherMask = isOriginal
    ? 'linear-gradient(to bottom, transparent 0%, black 9%, black 88%, transparent 100%)'
    : isLateral
      ? 'radial-gradient(ellipse 75% 67% at center, black 64%, transparent 100%)'
      : isStage
        ? 'linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)'
        : undefined;

  return (
    <>
      {visible && showVideo && (
        <div className="fixed top-14 right-4 z-[45] hidden sm:flex max-w-[calc(100vw-2rem)] flex-wrap items-center justify-end gap-1 rounded-2xl border border-white/15 bg-black/65 p-1 shadow-xl backdrop-blur-xl" role="group" aria-label="Desktop Canvas layout">
          {LAYOUT_OPTIONS.map((option) => (
            <button key={option.id} type="button" onClick={() => changeLayout(option.id)}
              aria-pressed={layout === option.id}
              className={`pointer-events-auto rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${layout === option.id ? 'bg-white/25 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}>
              {option.label}
            </button>
          ))}
        </div>
      )}
      <div
        className={`fixed inset-0 z-[1] pointer-events-none overflow-hidden transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}
        aria-hidden="true"
        data-spotify-canvas={showVideo && visible ? 'video' : visible ? 'artwork' : 'hidden'}
        data-canvas-layout={layout}
      >
        {visible && artwork && (
          <div className="absolute inset-0">
            <img src={artwork} alt="" className="absolute inset-[-12%] h-[124%] w-[124%] object-cover blur-3xl opacity-70"
              style={{ animation: 'vybe-artwork-drift 24s ease-in-out infinite alternate' }} />
            <img src={artwork} alt=""
              className={`absolute left-1/2 top-1/2 aspect-square w-[min(72vw,65vh)] max-w-[680px] rounded-2xl object-cover shadow-2xl transition-opacity duration-700 ${showVideo ? 'opacity-0' : 'opacity-75'}`}
              style={{ animation: 'vybe-artwork-float 18s ease-in-out infinite alternate' }} />
          </div>
        )}
        {visible && videoUrl && failedUrl !== videoUrl && (
          <>
            {/* The background always uses the same song's Canvas, not stock footage. */}
            <div className={`absolute inset-[-12%] overflow-hidden transition-opacity duration-700 ${showVideo ? 'opacity-100' : 'opacity-0'}`}>
              <video src={videoUrl} autoPlay loop muted playsInline preload="metadata" aria-hidden="true"
                className={`h-full w-full scale-125 object-cover saturate-125 transition-all duration-700 ${
                  isDiffuse ? 'blur-[24px] opacity-90' : isStage ? 'blur-[45px] opacity-65' : isLateral ? 'blur-[60px] opacity-50' : isOriginal ? 'blur-[70px] opacity-65' : 'blur-[65px] opacity-30'
                }`} />
              <div className={`absolute inset-0 transition-colors duration-700 ${isDiffuse ? 'bg-black/45' : isLateral ? 'bg-black/45' : 'bg-black/30'}`} />
              {isLateral && <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/45 to-transparent" />}
              {isDiffuse && <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.48)_0%,transparent_80%)]" />}
              {isStage && <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/50" />}
            </div>
            <div className={`absolute inset-0 flex items-center transition-opacity duration-700 ${isLateral ? 'justify-end pr-[max(3vw,24px)]' : 'justify-center'} ${isStage ? 'pt-[12vh]' : ''} ${showVideo && showForeground ? 'opacity-100' : 'opacity-0'} max-sm:!justify-center max-sm:!p-0 max-sm:!opacity-100`}>
              <div
                className={`relative overflow-hidden transition-all duration-700 max-sm:!h-full max-sm:!w-full max-sm:!rounded-none max-sm:!shadow-none max-sm:!transform-none max-sm:!mask-none ${
                  isOriginal ? 'rounded-[42px] shadow-[0_0_110px_35px_rgba(0,0,0,0.28)]'
                  : isLateral ? 'rounded-[42px] shadow-[0_0_110px_25px_rgba(0,0,0,0.3)]'
                  : isStage ? 'rounded-[36px] shadow-[0_0_110px_35px_rgba(0,0,0,0.35)]'
                  : 'h-full w-full'
                }`}
                style={{
                  ...frameStyle,
                  transform: framePosition,
                  ...(featherMask ? { maskImage: featherMask, WebkitMaskImage: featherMask } : {}),
                }}>
                {(isStage || layout === 'fullscreen') && <video src={videoUrl} autoPlay loop muted playsInline preload="metadata" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover blur-[35px] opacity-50" />}
                <video key={videoUrl} src={videoUrl} autoPlay loop muted playsInline preload="auto"
                  onCanPlay={() => setReadyUrl(videoUrl)}
                  onPlaying={() => setPlayingUrl(videoUrl)}
                  onStalled={() => setPlayingUrl(null)}
                  onWaiting={() => setPlayingUrl(null)}
                  onPause={() => setPlayingUrl(null)}
                  onError={() => { setFailedUrl(videoUrl); setReadyUrl(null); setPlayingUrl(null); }}
                  className={`h-full w-full ${isStage || layout === 'fullscreen' ? 'object-contain' : 'object-cover'}`} />
                {isStage && <div className="absolute inset-0 bg-black/15" />}
              </div>
            </div>
          </>
        )}
        <div className="absolute inset-0" style={{
          background: 'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.03) 0%, rgba(4,6,10,0.34) 100%)',
        }} />
        <style>{`
          @keyframes vybe-artwork-drift {
            from { transform: scale(1) translate(-1%, -1%); }
            to { transform: scale(1.13) translate(2%, 1%); }
          }
          @keyframes vybe-artwork-float {
            from { transform: translate(-50%, -50%) scale(0.94) rotate(-1deg); }
            to { transform: translate(-50%, -50%) scale(1.04) rotate(1deg); }
          }
          @media (prefers-reduced-motion: reduce) {
            [data-spotify-canvas] img { animation: none !important; }
          }
        `}</style>
      </div>
    </>
  );
}
