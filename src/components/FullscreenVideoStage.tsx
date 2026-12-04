import { useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

/**
 * Fullscreen edge-to-edge HTML5 <video> background renderer strictly for
 * authorized local/HTML5 video files.
 */
export function AuthorizedHtml5VideoBackground() {
  const { currentTrack, settings, registerLocalVideoElement, activeView } =
    useVybe();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    registerLocalVideoElement(videoRef.current);
    return () => registerLocalVideoElement(null);
  }, [registerLocalVideoElement]);

  const hasAuthorizedVideo = Boolean(currentTrack?.videoUrl);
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
