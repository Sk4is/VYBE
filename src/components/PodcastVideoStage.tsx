import {
  Headphones,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Radio,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function sanitizeDirectVideoUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return null;
}

export function PodcastVideoStage() {
  const {
    currentTrack,
    podcastMediaMode,
    setPodcastMediaMode,
    registerPodcastVideoElement,
    getPlaybackTimingSnapshot,
    navigateTo,
    isMobileViewport,
  } = useVybe();
  const { t } = useTranslation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoNodeRef = useRef<HTMLVideoElement | null>(null);
  const [compactDock, setCompactDock] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [videoError, setVideoError] = useState(false);

  const safeYoutubeId = useMemo(() => {
    const candidate = currentTrack?.youtubeVideoId?.trim() || '';
    return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }, [currentTrack?.youtubeVideoId]);

  const safeVideoUrl = useMemo(
    () => sanitizeDirectVideoUrl(currentTrack?.videoUrl),
    [currentTrack?.videoUrl]
  );

  const isActive = Boolean(
    currentTrack?.sourceType === 'podcast' &&
      podcastMediaMode === 'video' &&
      (safeVideoUrl || safeYoutubeId)
  );

  useEffect(() => {
    setVideoError(false);
  }, [currentTrack?.id, podcastMediaMode]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    setPipSupported(
      Boolean(
        'pictureInPictureEnabled' in document &&
          document.pictureInPictureEnabled
      )
    );
  }, []);

  // Ensure registered HTML5 video ref clears cleanly on unmount or track switch
  useEffect(() => {
    if (!isActive || !safeVideoUrl) {
      registerPodcastVideoElement(null);
    }
    return () => {
      registerPodcastVideoElement(null);
    };
  }, [isActive, safeVideoUrl, registerPodcastVideoElement]);

  // Escape switches video overlay back to audio-only mode cleanly
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPodcastMediaMode('audio');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, setPodcastMediaMode]);

  const youtubeStartSec = useMemo(() => {
    if (!isActive || !safeYoutubeId) return 0;
    const snap = getPlaybackTimingSnapshot();
    return Math.max(0, Math.floor(snap.currentTime || 0));
  }, [isActive, safeYoutubeId, getPlaybackTimingSnapshot]);

  if (!isActive || !currentTrack) return null;

  const youtubeEmbedUrl = safeYoutubeId
    ? `https://www.youtube-nocookie.com/embed/${safeYoutubeId}?autoplay=1&start=${youtubeStartSec}&rel=0`
    : null;

  const handleTogglePiP = async () => {
    const el = videoNodeRef.current;
    if (!el || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement === el) {
        await document.exitPictureInPicture();
      } else if (typeof el.requestPictureInPicture === 'function') {
        await el.requestPictureInPicture();
      }
    } catch {
      // Non-fatal browser restriction
    }
  };

  const handleFullscreen = async () => {
    const target = videoNodeRef.current || containerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleOpenShow = () => {
    setCompactDock(true);
    navigateTo('podcast', {
      podcastId: currentTrack.podcastId || currentTrack.albumId || undefined,
      podcastFeedUrl: currentTrack.feedUrl || undefined,
    });
  };

  return (
    <div
      ref={containerRef}
      data-testid="podcast-video-stage"
      data-no-immersive="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={
        compactDock
          ? `fixed ${
              isMobileViewport
                ? 'bottom-[96px] right-3 w-[min(320px,calc(100vw-24px))]'
                : 'bottom-[116px] right-5 w-[380px]'
            } z-[180] rounded-2xl vybe-glass-strong border border-white/20 shadow-2xl overflow-hidden pointer-events-auto`
          : 'fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 top-[max(68px,calc(env(safe-area-inset-top,0px)+64px))] sm:w-[min(920px,calc(100vw-48px))] z-[180] rounded-3xl vybe-glass-strong border border-white/20 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden pointer-events-auto'
      }
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-black/50 border-b border-white/10">
        <button
          type="button"
          onClick={handleOpenShow}
          className="flex items-center gap-2 min-w-0 text-left hover:opacity-90 transition-opacity"
        >
          <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-amber-300">
            <Radio className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {currentTrack.title}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {currentTrack.podcastTitle || currentTrack.artistName}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="podcast-video-switch-audio"
            onClick={() => setPodcastMediaMode('audio')}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/12 hover:bg-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('podcast.switchToAudio')}</span>
            <span className="sm:hidden">{t('podcast.modeAudio')}</span>
          </button>

          {safeVideoUrl && pipSupported && (
            <button
              type="button"
              onClick={() => void handleTogglePiP()}
              aria-label={t('podcast.videoPiP')}
              title={t('podcast.videoPiP')}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}

          {safeVideoUrl && (
            <button
              type="button"
              onClick={() => void handleFullscreen()}
              aria-label={t('podcast.videoFullscreen')}
              title={t('podcast.videoFullscreen')}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCompactDock((d) => !d)}
            aria-label={compactDock ? t('podcast.videoFullscreen') : t('common.minimize')}
            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
          >
            {compactDock ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            data-testid="podcast-video-close-btn"
            onClick={() => setPodcastMediaMode('audio')}
            aria-label={t('common.close')}
            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Single Media Surface (RSS Video Enclosure OR Validated YouTube Embed) */}
      <div className="relative w-full aspect-video bg-black flex items-center justify-center">
        {safeVideoUrl && !videoError ? (
          <video
            key={`${currentTrack.id}-${safeVideoUrl}`}
            ref={(el) => {
              videoNodeRef.current = el;
              registerPodcastVideoElement(el);
            }}
            src={safeVideoUrl}
            poster={currentTrack.artwork || undefined}
            controls
            playsInline
            autoPlay
            onError={() => {
              if (youtubeEmbedUrl) {
                setVideoError(true);
              } else {
                setPodcastMediaMode('audio');
              }
            }}
            className="w-full h-full object-contain bg-black"
          />
        ) : youtubeEmbedUrl ? (
          <iframe
            key={`${currentTrack.id}-${safeYoutubeId}`}
            src={youtubeEmbedUrl}
            title={currentTrack.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-full border-0"
          />
        ) : null}
      </div>
    </div>
  );
}
