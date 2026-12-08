import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';

/**
 * Fullscreen edge-to-edge HTML5 <video> background renderer strictly for
 * authorized local/HTML5 video files or authorized video URLs.
 */
export function AuthorizedHtml5VideoBackground() {
  const { currentTrack, settings, registerLocalVideoElement, activeView } =
    useVybe();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    setVideoError(false);
  }, [currentTrack?.id, currentTrack?.videoUrl]);

  useEffect(() => {
    registerLocalVideoElement(videoRef.current);
    return () => registerLocalVideoElement(null);
  }, [registerLocalVideoElement]);

  const hasAuthorizedVideo = Boolean(currentTrack?.videoUrl) && !videoError;
  const isNonLocalStream = currentTrack?.sourceType !== 'local';
  const showFullscreenVideoBg =
    hasAuthorizedVideo &&
    activeView === 'home' &&
    settings.backgroundMode === 'video';

  return (
    <div
      data-authorized-video-bg={showFullscreenVideoBg ? 'active' : 'hidden'}
      className={`fixed inset-0 min-w-full min-h-full w-[100dvw] h-[100dvh] z-[1] pointer-events-none select-none overflow-hidden transition-opacity duration-500 ${
        showFullscreenVideoBg ? 'opacity-100' : 'opacity-0'
      }`}
      aria-hidden={!showFullscreenVideoBg}
    >
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        loop={isNonLocalStream}
        muted={isNonLocalStream}
        onError={() => setVideoError(true)}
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
