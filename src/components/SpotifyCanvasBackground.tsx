import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { lookupAuthorizedCanvas } from '../services/authorizedCanvasProvider';

/**
 * A silent decorative layer. Never touches local video refs, Spotify playback,
 * queue advancement, audio analysers or the track's local videoUrl.
 */
export function SpotifyCanvasBackground() {
  const { currentTrack, activeView, settings } = useVybe();
  const trackId = currentTrack?.sourceType === 'spotify'
    ? (currentTrack.spotifyId || currentTrack.id)
    : null;
  const [canvas, setCanvas] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    setCanvas(null);
    if (!trackId || settings.backgroundMode !== 'video') return;
    const controller = new AbortController();
    lookupAuthorizedCanvas({ trackId, title: currentTrack?.title ?? '', artist: currentTrack?.artistName ?? '', album: currentTrack?.albumTitle, durationMs: currentTrack?.duration ? currentTrack.duration * 1000 : undefined }, controller.signal).then((url) => {
      if (!controller.signal.aborted && url) setCanvas({ id: trackId, url });
    });
    return () => controller.abort();
  }, [trackId, currentTrack?.title, currentTrack?.artistName, currentTrack?.albumTitle, currentTrack?.duration, settings.backgroundMode]);

  const visible = Boolean(
    canvas && canvas.id === trackId &&
    currentTrack?.sourceType === 'spotify' &&
    activeView === 'home' &&
    settings.backgroundMode === 'video'
  );

  return (
    <div
      className={`fixed inset-0 z-[1] pointer-events-none overflow-hidden transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden="true"
      data-spotify-canvas={visible ? 'active' : 'hidden'}
    >
      {visible && canvas && (
        <video
          key={canvas.id}
          src={canvas.url}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          className="w-full h-full object-cover"
        />
      )}
      <div className="absolute inset-0" style={{
        background: 'radial-gradient(circle at 50% 48%, rgba(4,6,10,0.22) 0%, rgba(4,6,10,0.52) 100%)'
      }} />
    </div>
  );
}
