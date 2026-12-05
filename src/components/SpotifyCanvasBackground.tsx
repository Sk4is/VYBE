import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { canvasBelongsToCurrentTrack, extractSpotifyTrackId, lookupAuthorizedCanvas } from '../services/authorizedCanvasProvider';

/**
 * Spotify audio remains entirely in the Spotify SDK.
 * This is a muted, decorative video or animated *real album artwork*.
 * No YouTube embeds, stock footage or thematic videos.
 */
type CanvasLayout = 'original' | 'ambient' | 'fullscreen';
const CANVAS_LAYOUT_KEY = 'vybe_canvas_desktop_layout_v1';

export function SpotifyCanvasBackground() {
  const { currentTrack, activeView, settings } = useVybe();
  const trackId = currentTrack?.sourceType === 'spotify'
    ? (extractSpotifyTrackId(currentTrack.spotifyId) || extractSpotifyTrackId(currentTrack.id)) : null;
  const canvasModeEnabled = settings.visualMode === 'canvas-lyrics' || settings.backgroundMode === 'video';
  const [layout, setLayout] = useState<CanvasLayout>(() => {
    try { const saved = localStorage.getItem(CANVAS_LAYOUT_KEY); return saved === 'ambient' || saved === 'fullscreen' ? saved : 'original'; }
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

  const portraitFrame = layout !== 'fullscreen';
  const isOriginal = layout === 'original';
  const isAmbient = layout === 'ambient';
  const frameStyle = isOriginal
    ? { width: 'min(46vw, 48vh, 470px)', height: 'min(82vh, 760px)' }
    : { width: 'min(56vw, 58vh, 580px)', height: 'min(88vh, 830px)' };

  return (
    <>
      {visible && showVideo && (
        <div className="fixed top-14 right-4 z-[45] hidden sm:flex items-center gap-1 rounded-full border border-white/15 bg-black/55 p-1 shadow-xl backdrop-blur-xl" role="group" aria-label="Desktop Canvas layout">
          {(['original', 'ambient', 'fullscreen'] as const).map((option) => (
            <button key={option} type="button" onClick={() => changeLayout(option)}
              aria-pressed={layout === option}
              className={`pointer-events-auto rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${layout === option ? 'bg-white/25 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}>
              {option === 'original' ? 'Original' : option === 'ambient' ? 'Ambient' : 'Fullscreen'}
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
            {/* The same Canvas fills the desktop edges softly, without unrelated stock footage. */}
            <div className={`absolute inset-[-12%] overflow-hidden transition-opacity duration-700 ${showVideo ? 'opacity-100' : 'opacity-0'}`}>
              <video src={videoUrl} autoPlay loop muted playsInline preload="metadata" aria-hidden="true"
                className={`h-full w-full scale-125 object-cover saturate-125 ${isAmbient ? 'blur-[30px] opacity-80' : isOriginal ? 'blur-[70px] opacity-65' : 'blur-[65px] opacity-30'}`} />
              <div className={`absolute inset-0 ${isAmbient ? 'bg-black/20' : isOriginal ? 'bg-black/30' : 'bg-black/10'}`} />
            </div>
            <div className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${showVideo ? 'opacity-100' : 'opacity-0'}`}>
              <div className={`relative overflow-hidden transition-all duration-700 max-sm:!h-full max-sm:!w-full max-sm:!rounded-none max-sm:!border-0 max-sm:!shadow-none ${
                isOriginal
                  ? 'rounded-[42px] shadow-[0_0_110px_35px_rgba(0,0,0,0.28)]'
                  : isAmbient
                    ? 'rounded-[30px] border border-white/10 shadow-[0_0_110px_30px_rgba(0,0,0,0.35)]'
                    : 'h-full w-full'
              }`}
                style={portraitFrame ? { ...frameStyle, ...(isOriginal ? { maskImage: 'linear-gradient(to bottom, transparent 0%, black 9%, black 88%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 9%, black 88%, transparent 100%)' } : {}) } : undefined}>
                <video key={videoUrl} src={videoUrl} autoPlay loop muted playsInline preload="auto"
                  onCanPlay={() => setReadyUrl(videoUrl)}
                  onPlaying={() => setPlayingUrl(videoUrl)}
                  onStalled={() => setPlayingUrl(null)}
                  onWaiting={() => setPlayingUrl(null)}
                  onPause={() => setPlayingUrl(null)}
                  onError={() => { setFailedUrl(videoUrl); setReadyUrl(null); setPlayingUrl(null); }}
                  className="h-full w-full object-cover" />
                {isAmbient && <div className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/15" />}
                {isOriginal && <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/20 to-transparent" />}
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
