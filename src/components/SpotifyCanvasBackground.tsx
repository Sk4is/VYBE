import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { canvasBelongsToCurrentTrack, extractSpotifyTrackId, lookupAuthorizedCanvas } from '../services/authorizedCanvasProvider';

/**
 * Spotify audio remains entirely in the Spotify SDK.
 * This is a muted, decorative video or animated *real album artwork*.
 * No YouTube embeds, stock footage or thematic videos.
 */
export function SpotifyCanvasBackground() {
  const { currentTrack, activeView, settings } = useVybe();
  const trackId = currentTrack?.sourceType === 'spotify'
    ? (extractSpotifyTrackId(currentTrack.spotifyId) || extractSpotifyTrackId(currentTrack.id)) : null;
  const canvasModeEnabled = settings.visualMode === 'canvas-lyrics' || settings.backgroundMode === 'video';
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

  return (
    <div
      className={`fixed inset-0 z-[1] pointer-events-none overflow-hidden transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden="true"
      data-spotify-canvas={showVideo && visible ? 'video' : visible ? 'artwork' : 'hidden'}
    >
      {visible && artwork && (
        <div className="absolute inset-0">
          <img
            src={artwork}
            alt=""
            className="absolute inset-[-12%] w-[124%] h-[124%] object-cover blur-3xl opacity-70"
            style={{ animation: 'vybe-artwork-drift 24s ease-in-out infinite alternate' }}
          />
          <img
            src={artwork}
            alt=""
            className={`absolute left-1/2 top-1/2 w-[min(72vw,65vh)] max-w-[680px] aspect-square object-cover rounded-2xl shadow-2xl opacity-75 transition-opacity duration-700 ${showVideo ? 'opacity-0' : 'opacity-75'}`}
            style={{ animation: 'vybe-artwork-float 18s ease-in-out infinite alternate' }}
          />
        </div>
      )}
      {visible && videoUrl && failedUrl !== videoUrl && (
        <video
          key={videoUrl}
          src={videoUrl}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onCanPlay={() => setReadyUrl(videoUrl)}
          onPlaying={() => setPlayingUrl(videoUrl)}
          onStalled={() => setPlayingUrl(null)}
          onWaiting={() => setPlayingUrl(null)}
          onPause={() => setPlayingUrl(null)}
          onError={() => { setFailedUrl(videoUrl); setReadyUrl(null); setPlayingUrl(null); }}
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-700 ${showVideo ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      <div className="absolute inset-0" style={{
        background: 'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.12) 0%, rgba(4,6,10,0.45) 100%)',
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
  );
}
