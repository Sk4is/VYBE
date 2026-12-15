import {
  AlignLeft,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Disc3,
  ExternalLink,
  Film,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  MicOff,
  Minimize2,
  MonitorSpeaker,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Star,
  Headphones,
  Upload,
  User,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePlaybackTime, useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  canvasBelongsToCurrentTrack,
  extractSpotifyTrackId,
  lookupAuthorizedCanvasDetailed,
} from '../services/authorizedCanvasProvider';
import { formatTime } from '../services/musicProvider';
import {
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
} from '../services/spotifyProvider';
import {
  PodcastEpisode,
  SpotifyAlbumDetailData,
  SpotifyArtistProfileData,
  Track,
} from '../types/music';
import { formatCompactCount } from '../utils/musicHubData';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';
import { ImmersiveMusicCanvas } from './ImmersiveMusicCanvas';
import { LyricsEngine } from './LyricsEngine';
import { MobileCanvasLyricsStage } from './MobileCanvasLyricsStage';
import { RatingBadge } from './RatingBadge';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

const PODCAST_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

function trackToPodcastEpisodeFallback(t: Track): PodcastEpisode {
  return {
    id: t.id,
    podcastId: t.podcastId || t.albumId || '',
    podcastTitle: t.podcastTitle || t.albumTitle || t.artistName,
    publisher: t.artistName,
    feedUrl: t.feedUrl || '',
    guid: t.episodeGuid || t.id,
    title: t.title,
    description: t.episodeDescription || '',
    artwork: t.artwork,
    enclosureUrl: t.audioUrl || '',
    durationSec: t.duration || 0,
    publishedAt: t.publishedAt ?? null,
    playable: Boolean(t.audioUrl),
    videoUrl: t.videoUrl,
    videoType: t.videoType,
    youtubeVideoId: t.youtubeVideoId,
    hasVideo: Boolean(t.hasVideo || t.videoUrl || t.youtubeVideoId),
  };
}

function cleanPlainDescription(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function MobileSeekProgressBar({
  track,
  duration,
  seek,
  isPodcast = false,
  disabled = false,
  adDurationSec = 0,
}: {
  track: Track | null;
  duration: number;
  seek: (seconds: number) => void;
  isPodcast?: boolean;
  disabled?: boolean;
  adDurationSec?: number;
}) {
  const { t } = useTranslation();
  const currentTime = usePlaybackTime(true, 150);
  const safeDuration = disabled
    ? adDurationSec > 0
      ? adDurationSec
      : 30
    : duration > 0
      ? duration
      : track?.duration || 0;
  const remainingSec = Math.max(0, safeDuration - currentTime);
  const pct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100))
      : 0;

  return (
    <div className="w-full space-y-1" data-no-immersive="true">
      <div className="relative h-7 flex items-center group">
        <div
          className="w-full h-1.5 rounded-full overflow-hidden backdrop-blur-sm"
          style={{ backgroundColor: 'var(--music-progress-inactive)' }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${pct}%`,
              background:
                'linear-gradient(90deg, rgba(var(--music-primary-rgb), 0.92) 0%, var(--music-progress-active) 100%)',
              boxShadow: '0 0 12px rgba(var(--music-accent-rgb), 0.45)',
            }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={safeDuration || 1}
          step={0.1}
          value={Math.min(currentTime, safeDuration || currentTime)}
          disabled={disabled || safeDuration <= 0}
          onChange={(e) => {
            if (!disabled) seek(Number(e.target.value));
          }}
          aria-label={disabled ? t('player.adControlsDisabled') : t('player.seek')}
          className="vybe-slider absolute inset-0 w-full h-full opacity-90 disabled:cursor-default"
        />
      </div>
      <div
        className="flex items-center justify-between text-[11px] font-mono-tabular tabular-nums"
        style={{ color: 'var(--music-text-secondary)' }}
      >
        <span>{formatTime(currentTime)}</span>
        <span data-testid="mobile-np-right-time">
          {isPodcast && safeDuration > 0
            ? `-${formatTime(remainingSec)}`
            : formatTime(safeDuration)}
        </span>
      </div>
    </div>
  );
}

export function MobileNowPlaying() {
  const {
    isMobileViewport,
    isMobileNowPlayingOpen,
    closeMobileNowPlaying,
    currentTrack,
    adState,
    isSpotifyFree,
    devicePlaybackState,
    duration,
    isPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    shuffle,
    toggleShuffle,
    repeat,
    cycleRepeat,
    isFavoriteTrack,
    toggleFavoriteTrack,
    lyricsState,
    lyricsOffset,
    settings,
    updateSettings,
    setCanvasBackgroundMode,
    setVisualMode,
    activePalette,
    lastPlaylistContext,
    isQueueOpen,
    setIsQueueOpen,
    navigateTo,
    playTrack,
    playLocalMediaFile,
    spotifyStatus,
    spotifyDevices,
    activeConnectDevice,
    spotifyDevicesLoading,
    selectedConnectDeviceId,
    setSelectedConnectDeviceId,
    refreshSpotifyDevices,
    transferToConnectDevice,
    playOnConnectDevice,
    playbackOwnership,
    takeOverPlaybackHere,
    shareModalTrack,
    openShareTrack,
    closeShareModal,
    skipForwardSec,
    skipBackwardSec,
    podcastPlaybackSpeed,
    setPodcastPlaybackSpeed,
    isEpisodeSaved,
    savePodcastEpisodeAction,
    unsavePodcastEpisodeAction,
    podcastMediaMode,
    setPodcastMediaMode,
    podcastVideoResolving,
    availablePodcastVideoSources,
    isFullscreenActive,
    toggleImmersiveFullscreen,
    getTrackRating,
    openRatingModal,
  } = useVybe();
  const { t, locale } = useTranslation();

  const [controlsHidden, setControlsHidden] = useState(false);
  const [scrolledDown, setScrolledDown] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [canvasState, setCanvasState] = useState<{
    id: string;
    url: string;
  } | null>(null);
  const [readyCanvasUrl, setReadyCanvasUrl] = useState<string | null>(null);
  const [failedCanvasUrl, setFailedCanvasUrl] = useState<string | null>(null);
  const [dragY, setDragY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);

  const [artistProfile, setArtistProfile] =
    useState<SpotifyArtistProfileData | null>(null);
  const [albumDetail, setAlbumDetail] = useState<SpotifyAlbumDetailData | null>(
    null
  );
  const [metadataLoading, setMetadataLoading] = useState(false);

const MOBILE_NON_IMMERSIVE_SELECTOR =
  'button, a, input, select, textarea, [role="button"], [role="slider"], [role="tab"], [role="menuitem"], [role="dialog"]:not([data-testid="mobile-now-playing-overlay"]), [data-no-immersive="true"]';

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const wasImmersiveHiddenRef = useRef<boolean>(false);
  const canvasVideoRef = useRef<HTMLVideoElement | null>(null);
  const localMediaInputRef = useRef<HTMLInputElement | null>(null);
  const headerTouchRef = useRef<{
    x: number;
    y: number;
    startMs: number;
    tracking: boolean;
  } | null>(null);
  const stageTapRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
    startMs: number;
    wasHidden: boolean;
  } | null>(null);

  const isAdActive = adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;

  const isVisible = Boolean(
    isMobileViewport && isMobileNowPlayingOpen && (currentTrack || isAdActive)
  );

  const mobileMode: 'canvas' | 'lyrics-only' =
    !isAdActive && settings.mobileNowPlayingMode === 'lyrics-only'
      ? 'lyrics-only'
      : 'canvas';
  const lyricsOverlayPref = settings.mobileLyricsOverlay ?? true;
  const wantsSpotifyCanvas =
    !isAdActive &&
    (settings.canvasBackgroundMode ?? 'spotify-canvas') === 'spotify-canvas';

  const spotifyTrackId =
    !isAdActive && currentTrack?.sourceType === 'spotify'
      ? extractSpotifyTrackId(currentTrack.spotifyId) ||
        extractSpotifyTrackId(currentTrack.id)
      : null;

  // Reset transient overlays, hidden controls state, and scroll top when opening/closing
  useEffect(() => {
    setControlsHidden(false);
    savedScrollTopRef.current = 0;
    wasImmersiveHiddenRef.current = false;
    if (!isVisible) {
      setScrolledDown(false);
      closeShareModal();
      setOverflowOpen(false);
      setDragY(0);
      setIsDraggingSheet(false);
      return;
    }
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isVisible, closeShareModal]);

  // Ensure scrolled-down artist view or modals always restore controls cleanly
  useEffect(() => {
    if (scrolledDown || overflowOpen || Boolean(shareModalTrack) || isQueueOpen) {
      setControlsHidden(false);
    }
  }, [scrolledDown, overflowOpen, shareModalTrack, isQueueOpen]);

  const effectiveHidden = Boolean(
    isVisible &&
      !overflowOpen &&
      !shareModalTrack &&
      !isQueueOpen &&
      !scrolledDown &&
      controlsHidden
  );

  // Lock background page scroll while the fullscreen mobile player is open
  useEffect(() => {
    if (!isVisible || typeof document === 'undefined') return;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyOverflow = bodyEl.style.overflow;
    const prevBodyOverscroll = bodyEl.style.overscrollBehavior;

    htmlEl.style.overflow = 'hidden';
    bodyEl.style.overflow = 'hidden';
    bodyEl.style.overscrollBehavior = 'none';

    return () => {
      htmlEl.style.overflow = prevHtmlOverflow;
      bodyEl.style.overflow = prevBodyOverflow;
      bodyEl.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [isVisible]);

  // Strictly lock scrolling & preserve scroll position when immersive mode hides controls
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!isVisible || !container) return;

    if (effectiveHidden) {
      wasImmersiveHiddenRef.current = true;
      const blockGesture = (ev: Event) => {
        if (ev.cancelable) ev.preventDefault();
      };
      container.addEventListener('touchmove', blockGesture, { passive: false });
      container.addEventListener('wheel', blockGesture, { passive: false });
      return () => {
        container.removeEventListener('touchmove', blockGesture);
        container.removeEventListener('wheel', blockGesture);
      };
    }

    if (wasImmersiveHiddenRef.current) {
      wasImmersiveHiddenRef.current = false;
      const restoreTop = savedScrollTopRef.current;
      const rafId = window.requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = restoreTop;
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [isVisible, effectiveHidden]);

  // Escape key closes share/overflow or the full-screen player
  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (shareModalTrack) closeShareModal();
      else if (overflowOpen) setOverflowOpen(false);
      else closeMobileNowPlaying();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isVisible, shareModalTrack, closeShareModal, overflowOpen, closeMobileNowPlaying]);

  // Lookup Spotify Canvas for current track while player is open
  useEffect(() => {
    setCanvasState(null);
    setReadyCanvasUrl(null);
    setFailedCanvasUrl(null);
    if (!isVisible || !spotifyTrackId || !wantsSpotifyCanvas) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    lookupAuthorizedCanvasDetailed(
      {
        trackId: spotifyTrackId,
        title: currentTrack?.title ?? '',
        artist: currentTrack?.artistName ?? '',
        album: currentTrack?.albumTitle,
        durationMs: currentTrack?.duration
          ? currentTrack.duration * 1000
          : undefined,
      },
      controller.signal
    )
      .then(({ url }) => {
        if (controller.signal.aborted || !url) return;
        setCanvasState({ id: spotifyTrackId, url });
      })
      .catch(() => {
        // Reactive background handles fallback seamlessly
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    isVisible,
    spotifyTrackId,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.albumTitle,
    currentTrack?.duration,
    wantsSpotifyCanvas,
  ]);

  const activeCanvasUrl =
    wantsSpotifyCanvas &&
    canvasBelongsToCurrentTrack(canvasState?.id, spotifyTrackId)
      ? canvasState!.url
      : null;

  const showCanvasVideo = Boolean(
    isVisible &&
      mobileMode === 'canvas' &&
      activeCanvasUrl &&
      readyCanvasUrl === activeCanvasUrl &&
      failedCanvasUrl !== activeCanvasUrl
  );

  // Sync Canvas video playback with play/pause & visibility without resetting time
  useEffect(() => {
    const video = canvasVideoRef.current;
    if (!video || !activeCanvasUrl) return;
    if (!isPlaying || mobileMode !== 'canvas') {
      video.pause();
    } else {
      void video.play().catch(() => {});
    }
  }, [isPlaying, activeCanvasUrl, mobileMode]);

  useEffect(() => {
    if (!isVisible || !activeCanvasUrl) return;
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        isPlaying &&
        mobileMode === 'canvas' &&
        canvasVideoRef.current?.paused
      ) {
        void canvasVideoRef.current.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isVisible, activeCanvasUrl, isPlaying, mobileMode]);

  // Fetch real Spotify Artist & Album metadata for the scrollable details section
  useEffect(() => {
    if (!isVisible || isAdActive || !currentTrack) return;
    if (currentTrack.sourceType !== 'spotify' || !spotifyStatus?.authenticated) {
      setArtistProfile(null);
      setAlbumDetail(null);
      setMetadataLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setMetadataLoading(true);

    const artistPromise =
      currentTrack.artistId || currentTrack.artistName
        ? fetchSpotifyArtistProfile(
            {
              id: currentTrack.artistId || undefined,
              name: currentTrack.artistName,
            },
            controller.signal
          ).catch(() => null)
        : Promise.resolve(null);

    const albumIdClean =
      currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')
        ? currentTrack.albumId
        : null;
    const albumPromise = albumIdClean
      ? fetchSpotifyAlbum(albumIdClean, controller.signal).catch(() => null)
      : Promise.resolve(null);

    Promise.all([artistPromise, albumPromise])
      .then(([artistData, albumData]) => {
        if (cancelled) return;
        setArtistProfile(artistData);
        setAlbumDetail(albumData);
      })
      .finally(() => {
        if (!cancelled) setMetadataLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    isVisible,
    currentTrack?.id,
    currentTrack?.artistId,
    currentTrack?.artistName,
    currentTrack?.albumId,
    currentTrack?.sourceType,
    spotifyStatus?.authenticated,
  ]);

  const hasSyncedLyrics = Boolean(
    lyricsState.status === 'loaded' &&
      lyricsState.lines &&
      lyricsState.lines.length > 0
  );
  const hasPlainLyrics = Boolean(
    lyricsState.status === 'loaded' &&
      (!lyricsState.lines || lyricsState.lines.length === 0) &&
      lyricsState.plainLyrics
  );
  const hasAnyLyrics = hasSyncedLyrics || hasPlainLyrics;

  const isPodcast = !isAdActive && currentTrack?.sourceType === 'podcast';

  const sourceHeading = useMemo(() => {
    if (isAdActive) return 'Spotify';
    if (!currentTrack) return '';
    if (isPodcast) {
      return currentTrack.podcastTitle || currentTrack.albumTitle || currentTrack.artistName;
    }
    if (currentTrack.albumTitle) return currentTrack.albumTitle;
    if (lastPlaylistContext?.kind === 'spotify') return t('playlist.spotifyBadge');
    return currentTrack.sourceLabel || 'VYBE';
  }, [isAdActive, currentTrack, isPodcast, lastPlaylistContext, t]);

  const liked = currentTrack ? isFavoriteTrack(currentTrack.id) : false;
  const episodeSaved =
    isPodcast && currentTrack ? isEpisodeSaved(currentTrack.id) : false;

  const cyclePodcastSpeed = () => {
    const idx = PODCAST_SPEEDS.findIndex(
      (s) => Math.abs(s - podcastPlaybackSpeed) < 0.01
    );
    const nextSpeed = PODCAST_SPEEDS[(idx + 1) % PODCAST_SPEEDS.length];
    setPodcastPlaybackSpeed(nextSpeed);
  };

  const toggleEpisodeSaved = () => {
    if (!currentTrack || !isPodcast) return;
    if (episodeSaved) {
      void unsavePodcastEpisodeAction(currentTrack.id);
    } else {
      void savePodcastEpisodeAction(trackToPodcastEpisodeFallback(currentTrack));
    }
  };

  const moreReleases = useMemo(() => {
    if (!artistProfile) return [];
    const seen = new Set<string>();
    const combined = [...artistProfile.albums, ...artistProfile.singlesAndEps];
    return combined
      .filter((alb) => {
        if (seen.has(alb.id)) return false;
        seen.add(alb.id);
        return true;
      })
      .slice(0, 8);
  }, [artistProfile]);

  const ambientBgStyle: React.CSSProperties = {
    background: `radial-gradient(circle at 30% 22%, rgba(${activePalette.primary.join(',')}, 0.42) 0%, transparent 58%), radial-gradient(circle at 75% 70%, rgba(${activePalette.accent.join(',')}, 0.28) 0%, transparent 62%), linear-gradient(180deg, #0b0d14 0%, #07080d 100%)`,
    transition: settings.reducedMotion ? undefined : 'background 1.2s ease',
  };

  if (typeof document === 'undefined') return null;

  const navigateAway = (fn: () => void) => {
    setOverflowOpen(false);
    closeMobileNowPlaying();
    fn();
  };

  const openPodcastPage = () => {
    if (!currentTrack) return;
    navigateAway(() =>
      navigateTo('podcast', {
        podcastId: currentTrack.podcastId || currentTrack.albumId || undefined,
        podcastFeedUrl: currentTrack.feedUrl || undefined,
      })
    );
  };

  const openArtistPage = () => {
    if (!currentTrack) return;
    if (isPodcast) {
      openPodcastPage();
      return;
    }
    navigateAway(() =>
      navigateTo('artist', {
        artistId: currentTrack.artistId || artistProfile?.id || undefined,
        artistName: currentTrack.artistName,
      })
    );
  };

  const openAlbumPage = (albumIdOverride?: string) => {
    if (isPodcast && !albumIdOverride) {
      openPodcastPage();
      return;
    }
    const targetAlb = albumIdOverride || currentTrack?.albumId;
    if (!targetAlb || !targetAlb.startsWith('sp-alb-')) {
      openArtistPage();
      return;
    }
    navigateAway(() => navigateTo('album', { albumId: targetAlb }));
  };

  return createPortal(
    <>
      <AnimatePresence>
        {isVisible && (currentTrack || isAdActive) && (
          <motion.div
            key="mobile-now-playing-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={
              isAdActive
                ? adState.label || t('player.adPlaying')
                : currentTrack?.title || t('player.readyToPlay')
            }
            data-testid="mobile-now-playing-overlay"
            data-allow-immersive="true"
            data-immersive-suspend={
              overflowOpen || Boolean(shareModalTrack) || isQueueOpen || scrolledDown
                ? 'true'
                : undefined
            }
            initial={settings.reducedMotion ? false : { y: '100%', opacity: 0.92 }}
            animate={{ y: dragY, opacity: 1 }}
            exit={settings.reducedMotion ? { opacity: 0 } : { y: '100%', opacity: 0.9 }}
            transition={
              isDraggingSheet
                ? { duration: 0 }
                : { duration: 0.34, ease: [0.16, 1, 0.3, 1] }
            }
            style={{ willChange: 'transform, opacity' }}
            className="fixed inset-0 z-[150] md:hidden bg-[#040509] text-[#F8F7FF] flex flex-col overflow-hidden"
          >
            {/* Scrollable Root: Section 1 (100dvh Player) + Section 2 (About Artist & Track Details) */}
            <div
              ref={scrollContainerRef}
              onScroll={(e) => {
                if (effectiveHidden) return;
                const top = e.currentTarget.scrollTop;
                savedScrollTopRef.current = top;
                setScrolledDown((prev) => (top > 40 ? true : prev ? false : prev));
              }}
              data-testid="mobile-np-scroll-container"
              data-scroll-locked={effectiveHidden ? 'true' : 'false'}
              style={effectiveHidden ? { touchAction: 'none' } : undefined}
              className={`flex-1 min-h-0 w-full ${
                effectiveHidden
                  ? 'overflow-hidden overscroll-none select-none'
                  : 'overflow-y-auto overflow-x-hidden vybe-scroll overscroll-y-contain scroll-smooth'
              }`}
            >
              {/* =============================================================== */}
              {/* SECTION 1: FULL-SCREEN NOW PLAYING (100dvh)                     */}
              {/* =============================================================== */}
              <section
                data-testid="mobile-np-primary-stage"
                onPointerDown={(e) => {
                  if (overflowOpen || Boolean(shareModalTrack) || isQueueOpen || scrolledDown) {
                    stageTapRef.current = null;
                    return;
                  }
                  if (e.pointerType === 'mouse' && e.button !== 0) {
                    stageTapRef.current = null;
                    return;
                  }
                  if (!effectiveHidden) {
                    const target = e.target as HTMLElement | null;
                    if (target?.closest(MOBILE_NON_IMMERSIVE_SELECTOR)) {
                      stageTapRef.current = null;
                      return;
                    }
                  }
                  stageTapRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    pointerId: e.pointerId,
                    startMs: performance.now(),
                    wasHidden: effectiveHidden,
                  };
                }}
                onPointerCancel={() => {
                  stageTapRef.current = null;
                }}
                onClick={(e) => {
                  const start = stageTapRef.current;
                  stageTapRef.current = null;
                  if (!start) return;
                  if (
                    scrolledDown ||
                    (!start.wasHidden &&
                      (scrollContainerRef.current?.scrollTop ?? 0) > 40)
                  ) {
                    return;
                  }
                  const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
                  const elapsed = performance.now() - start.startMs;
                  if (dist > 10 || elapsed > 650) return;

                  if (start.wasHidden || effectiveHidden) {
                    setControlsHidden(false);
                    return;
                  }

                  const target = e.target as HTMLElement | null;
                  if (target?.closest(MOBILE_NON_IMMERSIVE_SELECTOR)) {
                    return;
                  }

                  savedScrollTopRef.current =
                    scrollContainerRef.current?.scrollTop ?? 0;
                  setControlsHidden(true);
                }}
                className="relative w-full h-full min-h-full overflow-hidden shrink-0"
              >
                {/* Reactive Ambient Layer (Always Ready Fallback) */}
                <div
                  aria-hidden="true"
                  style={ambientBgStyle}
                  className="absolute inset-0 pointer-events-none"
                />
                {!isAdActive && !settings.reducedMotion && (
                  <ImmersiveMusicCanvas
                    embedded
                    suspended={
                      !isVisible || showCanvasVideo || scrolledDown || isQueueOpen
                    }
                  />
                )}

                {/* Soft Artwork Backdrop Blur when in Canvas mode without video */}
                {!isAdActive &&
                  mobileMode === 'canvas' &&
                  !showCanvasVideo &&
                  currentTrack?.artwork && (
                    <img
                      src={currentTrack.artwork}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-35 saturate-125 pointer-events-none"
                    />
                  )}

                {/* Persistent Spotify Canvas Video Layer (mounted for entire Canvas session so toggling controls/lyrics NEVER reloads!) */}
                {!isAdActive &&
                  mobileMode === 'canvas' &&
                  activeCanvasUrl &&
                  failedCanvasUrl !== activeCanvasUrl && (
                    <video
                      ref={canvasVideoRef}
                      key={activeCanvasUrl}
                      src={activeCanvasUrl}
                      data-testid="mobile-np-canvas-video"
                      autoPlay={isPlaying}
                      loop
                      muted
                      playsInline
                      disableRemotePlayback
                      preload="auto"
                      aria-hidden="true"
                      onCanPlay={() => setReadyCanvasUrl(activeCanvasUrl)}
                      onLoadedData={() => setReadyCanvasUrl(activeCanvasUrl)}
                      onError={() => {
                        setFailedCanvasUrl(activeCanvasUrl);
                        setReadyCanvasUrl(null);
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-opacity duration-500 ${
                        showCanvasVideo ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  )}

                {/* Editorial Dimming in Lyrics-Only Mode */}
                {mobileMode === 'lyrics-only' && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#08070D]/72 backdrop-blur-2xl pointer-events-none"
                  />
                )}

                {/* Contrast Vignette (shifts from bottom-heavy controls scrim to balanced full-bleed contrast scrim when hidden) */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
                    effectiveHidden ? 'opacity-0' : 'opacity-100'
                  }`}
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(4,5,9,0.18) 0%, rgba(4,5,9,0.03) 22%, rgba(4,5,9,0.12) 58%, rgba(4,5,9,0.70) 86%, rgba(4,5,9,0.88) 100%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
                    effectiveHidden ? 'opacity-100' : 'opacity-0'
                  }`}
                  style={{
                    background:
                      'radial-gradient(ellipse at center, rgba(8,7,13,0.14) 0%, rgba(8,7,13,0.38) 100%)',
                  }}
                />

                {/* CENTER STAGE: Full-viewport Centered Lyrics over Canvas OR Full Lyrics-Only Mode */}
                <div
                  data-testid="mobile-np-center-stage"
                  className={`absolute inset-0 z-10 w-full h-full flex items-center justify-center overflow-hidden transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    effectiveHidden
                      ? mobileMode === 'canvas'
                        ? 'p-0 pointer-events-none'
                        : 'py-[max(20px,env(safe-area-inset-top,0px))] pointer-events-none'
                      : 'pt-[calc(env(safe-area-inset-top,0px)+68px)] pb-[calc(env(safe-area-inset-bottom,0px)+286px)] pointer-events-auto'
                  }`}
                >
                  {isAdActive ? (
                    <div
                      data-testid="mobile-np-ad-stage"
                      className="flex flex-col items-center justify-center gap-4 px-6 text-center"
                    >
                      <div className="w-[min(62vw,240px)] h-[min(62vw,240px)] rounded-3xl overflow-hidden ring-1 ring-white/20 shadow-2xl">
                        <SpotifyAdArtwork variant="stage" className="w-full h-full" />
                      </div>
                      <p className="text-xs text-white/70 max-w-xs leading-relaxed">
                        {t('player.adControlsDisabled')}
                      </p>
                    </div>
                  ) : mobileMode === 'canvas' ? (
                    lyricsOverlayPref && hasAnyLyrics && currentTrack ? (
                      <MobileCanvasLyricsStage
                        trackId={currentTrack.id}
                        lines={lyricsState.lines}
                        plainLyrics={lyricsState.plainLyrics}
                        lyricsOffset={lyricsOffset}
                        reducedMotion={settings.reducedMotion}
                        config={settings.mobileCanvasLyrics}
                        seek={seek}
                        immersiveHidden={effectiveHidden}
                      />
                    ) : null
                  ) : (
                    <div
                      data-testid="mobile-np-lyrics-only-stage"
                      className="w-full h-full px-3.5 pt-2 pb-2 overflow-x-clip overflow-y-hidden"
                    >
                      <LyricsEngine
                        variant="scrolling"
                        compactStage
                        forceHideChrome={effectiveHidden}
                      />
                    </div>
                  )}
                </div>

                {/* DEDICATED TOP DRAG HEADER OVERLAY (Fades smoothly without offsetting Canvas/Lyrics) */}
                <div
                  aria-hidden={effectiveHidden}
                  className={`absolute top-0 inset-x-0 z-20 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    effectiveHidden
                      ? 'opacity-0 -translate-y-2 pointer-events-none'
                      : 'opacity-100 translate-y-0 pointer-events-auto'
                  }`}
                >
                  <header
                    data-testid="mobile-np-drag-header"
                    data-no-immersive="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => {
                      const t0 = e.touches[0];
                      if (!t0) return;
                      headerTouchRef.current = {
                        x: t0.clientX,
                        y: t0.clientY,
                        startMs: performance.now(),
                        tracking: true,
                      };
                      setIsDraggingSheet(true);
                    }}
                    onTouchMove={(e) => {
                      const tr = headerTouchRef.current;
                      const t1 = e.touches[0];
                      if (!tr || !tr.tracking || !t1) return;
                      const dy = t1.clientY - tr.y;
                      const dx = Math.abs(t1.clientX - tr.x);
                      if (dy > 0 && dy > dx) {
                        setDragY(dy);
                      }
                    }}
                    onTouchEnd={(e) => {
                      const tr = headerTouchRef.current;
                      const t1 = e.changedTouches[0];
                      headerTouchRef.current = null;
                      setIsDraggingSheet(false);
                      if (!tr || !t1) {
                        setDragY(0);
                        return;
                      }
                      const dy = t1.clientY - tr.y;
                      const elapsed = Math.max(1, performance.now() - tr.startMs);
                      const velocityDown = dy / elapsed;
                      if (dy > 90 || velocityDown > 0.42) {
                        setDragY(0);
                        closeMobileNowPlaying();
                      } else {
                        setDragY(0);
                      }
                    }}
                    onTouchCancel={() => {
                      headerTouchRef.current = null;
                      setIsDraggingSheet(false);
                      setDragY(0);
                    }}
                    className="px-3 pt-[max(10px,env(safe-area-inset-top,0px))] pb-2"
                  >
                    <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-1.5" />
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        data-testid="mobile-np-close-btn"
                        tabIndex={effectiveHidden ? -1 : 0}
                        onClick={closeMobileNowPlaying}
                        aria-label={t('mobilePlayer.collapseAria')}
                        className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#F8F7FF] hover:bg-white/10 active:scale-95 transition-all shrink-0"
                      >
                        <ChevronDown className="w-6 h-6" />
                      </button>

                      <div className="min-w-0 flex-1 text-center px-1">
                        <p
                          className="text-[10px] font-semibold uppercase tracking-[0.16em] truncate"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {t('mobilePlayer.playingFrom')}
                        </p>
                        <p
                          className="text-xs font-semibold truncate"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {sourceHeading}
                        </p>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          data-testid="mobile-np-fullscreen-btn"
                          tabIndex={effectiveHidden ? -1 : 0}
                          onClick={() => void toggleImmersiveFullscreen()}
                          aria-pressed={isFullscreenActive}
                          aria-label={
                            isFullscreenActive
                              ? t('nav.exitFullscreen')
                              : t('nav.enterFullscreen')
                          }
                          title={
                            isFullscreenActive
                              ? t('nav.exitFullscreen')
                              : t('nav.enterFullscreen')
                          }
                          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#F8F7FF] hover:bg-white/10 active:scale-95 transition-all shrink-0"
                        >
                          {isFullscreenActive ? (
                            <Minimize2 className="w-4 h-4" />
                          ) : (
                            <Maximize2 className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          data-testid="mobile-np-overflow-btn"
                          tabIndex={effectiveHidden ? -1 : 0}
                          onClick={() => {
                            setOverflowOpen(true);
                            if (spotifyStatus?.authenticated && !isSpotifyFree) {
                              void refreshSpotifyDevices();
                            }
                          }}
                          aria-label={t('mobilePlayer.optionsBtn')}
                          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#F8F7FF] hover:bg-white/10 active:scale-95 transition-all shrink-0"
                        >
                          <MoreHorizontal className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </header>
                </div>

                {/* LOWER PLAYBACK CONTROLS OVERLAY (Fades smoothly without pushing lyrics/Canvas off-center) */}
                <div
                  data-testid="mobile-np-lower-controls"
                  aria-hidden={effectiveHidden}
                  className={`absolute bottom-0 inset-x-0 z-20 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    effectiveHidden
                      ? 'opacity-0 translate-y-3 pointer-events-none'
                      : 'opacity-100 translate-y-0 pointer-events-auto'
                  }`}
                >
                  <div
                    data-no-immersive="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className="px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom,0px))] space-y-3"
                  >
                  {/* Track Row: Artwork + Title/Artist + Favorite */}
                  {isAdActive ? (
                    <div className="flex items-center gap-3 min-w-0" data-no-immersive="true">
                      <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 ring-1 ring-white/20 bg-white/[0.08] shadow-lg">
                        <SpotifyAdArtwork variant="thumb" className="w-full h-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h1
                          className="font-display text-lg font-bold truncate leading-tight"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {adState.label || t('player.adPlaying')}
                        </h1>
                        <p
                          style={{ color: 'var(--music-text-secondary)' }}
                          className="text-xs font-medium truncate max-w-full text-left mt-0.5"
                        >
                          {t('player.adSubtitleSpotify')}
                        </p>
                      </div>
                    </div>
                  ) : currentTrack ? (
                    <div className="flex items-center gap-3 min-w-0" data-no-immersive="true">
                      <button
                        type="button"
                        onClick={() => openAlbumPage()}
                        aria-label={currentTrack.albumTitle || currentTrack.title}
                        className="w-12 h-12 rounded-xl overflow-hidden shrink-0 ring-1 ring-white/20 bg-white/[0.08] shadow-lg"
                      >
                        {currentTrack.artwork ? (
                          <ArtworkImage
                            src={currentTrack.artwork}
                            alt={currentTrack.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            {isPodcast ? (
                              <Radio className="w-5 h-5 text-white/70" />
                            ) : (
                              <Disc3 className="w-5 h-5 text-white/70" />
                            )}
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <h1
                          className="font-display text-lg font-bold truncate leading-tight"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {currentTrack.title}
                        </h1>
                        <button
                          type="button"
                          onClick={openArtistPage}
                          style={{ color: 'var(--music-text-secondary)' }}
                          className="text-xs font-medium hover:text-white truncate max-w-full block text-left mt-0.5 transition-colors"
                        >
                          {isPodcast
                            ? currentTrack.podcastTitle || currentTrack.artistName
                            : currentTrack.artistName}
                          {devicePlaybackState.audioOutputMode === 'spotify-preview'
                            ? ` · ${t('player.previewOnly30s')}`
                            : ''}
                        </button>
                      </div>

                      {isPodcast ? (
                        <button
                          type="button"
                          data-testid="mobile-np-podcast-bookmark-btn"
                          onClick={toggleEpisodeSaved}
                          aria-pressed={episodeSaved}
                          aria-label={
                            episodeSaved
                              ? t('podcast.savedEpisode')
                              : t('podcast.saveEpisode')
                          }
                          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-white/10 transition-colors shrink-0"
                        >
                          {episodeSaved ? (
                            <BookmarkCheck className="w-5 h-5 text-amber-300" />
                          ) : (
                            <Bookmark className="w-5 h-5 text-zinc-200" />
                          )}
                        </button>
                      ) : (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <RatingBadge
                            track={currentTrack}
                            showWhenUnrated
                            compact
                            className="min-h-[40px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              toggleFavoriteTrack(currentTrack.id, currentTrack)
                            }
                            aria-label={
                              liked ? t('common.removeFavorite') : t('common.favorite')
                            }
                            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-white/10 transition-colors shrink-0"
                          >
                            <Heart
                              className={`w-5 h-5 transition-colors ${
                                liked ? 'fill-rose-400 text-rose-400' : 'text-zinc-200'
                              }`}
                            />
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {!isAdActive &&
                    playbackOwnership.hasOtherActiveOwner &&
                    playbackOwnership.ownerDeviceLabel && (
                      <div
                        data-no-immersive="true"
                        className="rounded-2xl bg-sky-500/15 border border-sky-400/30 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] font-medium text-sky-100 truncate">
                          {t(
                            playbackOwnership.remoteIsPlaying
                              ? 'sync.playingElsewhere'
                              : 'sync.pausedElsewhere',
                            {
                              device: playbackOwnership.ownerDeviceLabel,
                            }
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => void takeOverPlaybackHere()}
                          className="px-2.5 py-1 rounded-xl bg-sky-500/30 hover:bg-sky-500/40 text-[11px] font-semibold text-white shrink-0"
                        >
                          {t('sync.takeOverHere')}
                        </button>
                      </div>
                    )}

                  {/* Seekable Progress Bar */}
                  <MobileSeekProgressBar
                    track={isAdActive ? null : currentTrack}
                    duration={duration}
                    seek={seek}
                    isPodcast={isPodcast}
                    disabled={isAdActive}
                    adDurationSec={adState.durationSec}
                  />

                  {/* Main Transport Controls */}
                  {isPodcast ? (
                    <div
                      className="flex items-center justify-between gap-2 pt-0.5"
                      data-no-immersive="true"
                    >
                      <button
                        type="button"
                        data-testid="mobile-np-podcast-speed-btn"
                        onClick={cyclePodcastSpeed}
                        aria-label={`${t('podcast.speedLabel')}: ${podcastPlaybackSpeed}x`}
                        className="min-w-[48px] min-h-[44px] px-2 rounded-full flex items-center justify-center text-xs font-mono-tabular font-semibold border border-white/15 bg-white/[0.08] text-white active:scale-95 transition-all"
                      >
                        {podcastPlaybackSpeed}x
                      </button>

                      <button
                        type="button"
                        data-testid="mobile-np-podcast-back15-btn"
                        onClick={() => skipBackwardSec(15)}
                        aria-label={t('podcast.skipBack15')}
                        className="min-w-[48px] min-h-[48px] px-2 rounded-full flex items-center justify-center gap-0.5 text-white hover:bg-white/10 active:scale-95 transition-all"
                      >
                        <RotateCcw className="w-5 h-5" />
                        <span className="text-xs font-mono-tabular font-semibold">15</span>
                      </button>

                      <button
                        type="button"
                        data-testid="mobile-np-play-btn"
                        onClick={togglePlay}
                        aria-label={isPlaying ? t('common.pause') : t('common.play')}
                        style={{
                          backgroundColor: 'var(--music-accent)',
                          color: 'var(--music-accent-contrast)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.28), 0 12px 30px -6px rgba(var(--music-accent-rgb), 0.48), 0 8px 22px rgba(0,0,0,0.45)',
                        }}
                        className="w-15 h-15 min-w-[60px] min-h-[60px] rounded-full flex items-center justify-center active:scale-95 transition-[transform,background-color,color,box-shadow] duration-300"
                      >
                        {isPlaying ? (
                          <Pause className="w-6 h-6 fill-current" />
                        ) : (
                          <Play className="w-6 h-6 fill-current ml-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid="mobile-np-podcast-fwd30-btn"
                        onClick={() => skipForwardSec(30)}
                        aria-label={t('podcast.skipForward30')}
                        className="min-w-[48px] min-h-[48px] px-2 rounded-full flex items-center justify-center gap-0.5 text-white hover:bg-white/10 active:scale-95 transition-all"
                      >
                        <span className="text-xs font-mono-tabular font-semibold">30</span>
                        <RotateCw className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        data-testid="mobile-np-podcast-show-btn"
                        onClick={openPodcastPage}
                        aria-label={t('podcast.openShow')}
                        className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Radio className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <div
                      className="flex items-center justify-between gap-2 pt-0.5"
                      data-no-immersive="true"
                    >
                      <button
                        type="button"
                        disabled={isAdActive}
                        onClick={toggleShuffle}
                        aria-pressed={shuffle}
                        aria-label={
                          shuffle ? t('player.shuffleOn') : t('player.shuffleOff')
                        }
                        style={
                          shuffle
                            ? {
                                backgroundColor: 'var(--music-accent-soft)',
                                borderColor: 'var(--music-border)',
                                color: 'var(--music-accent)',
                              }
                            : undefined
                        }
                        className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-[colors,background-color,border-color] duration-200 border disabled:opacity-35 disabled:pointer-events-none ${
                          shuffle
                            ? ''
                            : 'text-white/65 hover:text-white border-transparent'
                        }`}
                      >
                        <Shuffle className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        disabled={isAdActive}
                        onClick={prevTrack}
                        aria-label={t('player.previous')}
                        className="min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-white hover:bg-white/10 active:scale-95 transition-all disabled:opacity-35 disabled:pointer-events-none"
                      >
                        <SkipBack className="w-6 h-6 fill-current" />
                      </button>

                      <button
                        type="button"
                        data-testid="mobile-np-play-btn"
                        disabled={adPauseBlocked}
                        onClick={() => {
                          if (!adPauseBlocked) togglePlay();
                        }}
                        aria-label={isPlaying ? t('common.pause') : t('common.play')}
                        style={{
                          backgroundColor: 'var(--music-accent)',
                          color: 'var(--music-accent-contrast)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.28), 0 12px 30px -6px rgba(var(--music-accent-rgb), 0.48), 0 8px 22px rgba(0,0,0,0.45)',
                        }}
                        className="w-15 h-15 min-w-[60px] min-h-[60px] rounded-full flex items-center justify-center active:scale-95 transition-[transform,background-color,color,box-shadow] duration-300 disabled:opacity-40 disabled:pointer-events-none"
                      >
                        {isPlaying ? (
                          <Pause className="w-6 h-6 fill-current" />
                        ) : (
                          <Play className="w-6 h-6 fill-current ml-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isAdActive}
                        onClick={nextTrack}
                        aria-label={t('player.next')}
                        className="min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-white hover:bg-white/10 active:scale-95 transition-all disabled:opacity-35 disabled:pointer-events-none"
                      >
                        <SkipForward className="w-6 h-6 fill-current" />
                      </button>

                      <button
                        type="button"
                        disabled={isAdActive}
                        onClick={cycleRepeat}
                        aria-label={
                          repeat === 'one'
                            ? t('player.repeatOne')
                            : repeat === 'all'
                              ? t('player.repeatAll')
                              : t('player.repeatOff')
                        }
                        style={
                          repeat !== 'off'
                            ? {
                                backgroundColor: 'var(--music-accent-soft)',
                                borderColor: 'var(--music-border)',
                                color: 'var(--music-accent)',
                              }
                            : undefined
                        }
                        className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-[colors,background-color,border-color] duration-200 border disabled:opacity-35 disabled:pointer-events-none ${
                          repeat !== 'off'
                            ? ''
                            : 'text-white/65 hover:text-white border-transparent'
                        }`}
                      >
                        {repeat === 'one' ? (
                          <Repeat1 className="w-5 h-5" />
                        ) : (
                          <Repeat className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  )}

                  {/* Secondary Cluster: Podcast Audio/Video & Show OR Music Lyrics/Canvas/Share + Queue */}
                  <div
                    className="flex items-center justify-between gap-2 pt-1"
                    data-no-immersive="true"
                  >
                    {isPodcast ? (
                      (availablePodcastVideoSources.length > 0 ||
                        podcastMediaMode === 'video') ? (
                        <div className="flex items-center gap-1.5">
                          <div
                            data-testid="mobile-np-podcast-media-toggle"
                            role="group"
                            aria-label={t('podcast.chooseVideoSource')}
                            className="inline-flex items-center p-0.5 rounded-xl bg-white/[0.07] border border-white/12"
                          >
                            <button
                              type="button"
                              onClick={() => setPodcastMediaMode('audio')}
                              aria-pressed={podcastMediaMode === 'audio'}
                              className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors ${
                                podcastMediaMode === 'audio'
                                  ? 'bg-white text-zinc-950 font-semibold'
                                  : 'text-zinc-200 hover:text-white'
                              }`}
                            >
                              <Headphones className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('podcast.modeAudio')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPodcastMediaMode('video');
                                closeMobileNowPlaying();
                              }}
                              aria-pressed={podcastMediaMode === 'video'}
                              className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors ${
                                podcastMediaMode === 'video'
                                  ? 'bg-white text-zinc-950 font-semibold'
                                  : 'text-zinc-200 hover:text-white'
                              }`}
                            >
                              {podcastVideoResolving && podcastMediaMode === 'video' ? (
                                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                              ) : (
                                <Video className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{t('podcast.modeVideo')}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div />
                      )
                    ) : isAdActive ? (
                      <div />
                    ) : (
                    <div className="flex items-center gap-1.5">
                      {/* Quick Lyrics Overlay Toggle (Mic icon — remembers preference, zero Canvas reload) */}
                      <button
                        type="button"
                        data-testid="mobile-np-lyrics-toggle"
                        disabled={!hasAnyLyrics}
                        onClick={() => {
                          if (mobileMode !== 'canvas') {
                            updateSettings({
                              mobileNowPlayingMode: 'canvas',
                              mobileLyricsOverlay: true,
                            });
                          } else {
                            updateSettings({
                              mobileLyricsOverlay: !lyricsOverlayPref,
                            });
                          }
                        }}
                        aria-pressed={
                          mobileMode === 'canvas' && lyricsOverlayPref && hasAnyLyrics
                        }
                        aria-label={
                          lyricsOverlayPref
                            ? t('mobilePlayer.lyricsHide')
                            : t('mobilePlayer.lyricsShow')
                        }
                        title={
                          !hasAnyLyrics
                            ? t('mobilePlayer.lyricsUnavailableTip')
                            : lyricsOverlayPref
                              ? t('mobilePlayer.lyricsHide')
                              : t('mobilePlayer.lyricsShow')
                        }
                        style={
                          hasAnyLyrics && mobileMode === 'canvas' && lyricsOverlayPref
                            ? {
                                backgroundColor: 'var(--music-accent-soft)',
                                borderColor: 'rgba(var(--music-accent-rgb), 0.45)',
                                color: '#FFFFFF',
                              }
                            : undefined
                        }
                        className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium border transition-[colors,background-color,border-color] duration-200 ${
                          !hasAnyLyrics
                            ? 'bg-white/[0.04] border-white/8 text-zinc-500 opacity-50'
                            : mobileMode === 'canvas' && lyricsOverlayPref
                              ? ''
                              : 'bg-white/[0.07] border-white/12 text-zinc-200'
                        }`}
                      >
                        {mobileMode === 'canvas' && lyricsOverlayPref && hasAnyLyrics ? (
                          <Mic2
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--music-accent)' }}
                          />
                        ) : (
                          <MicOff className="w-4 h-4 shrink-0" />
                        )}
                      </button>

                      {/* Direct Compact Mode Switch: Canvas <-> Lyrics-Only */}
                      <button
                        type="button"
                        data-testid="mobile-np-view-switch"
                        onClick={() =>
                          updateSettings({
                            mobileNowPlayingMode:
                              mobileMode === 'canvas' ? 'lyrics-only' : 'canvas',
                          })
                        }
                        aria-pressed={mobileMode === 'lyrics-only'}
                        aria-label={
                          mobileMode === 'canvas'
                            ? t('mobilePlayer.switchToLyricsOnly')
                            : t('mobilePlayer.switchToCanvas')
                        }
                        style={
                          mobileMode === 'lyrics-only'
                            ? {
                                backgroundColor: 'var(--music-accent-soft)',
                                borderColor: 'rgba(var(--music-accent-rgb), 0.45)',
                                color: '#FFFFFF',
                              }
                            : undefined
                        }
                        className={`min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium border transition-[colors,background-color,border-color] duration-200 ${
                          mobileMode === 'lyrics-only'
                            ? ''
                            : 'bg-white/[0.07] border-white/12 text-zinc-200'
                        }`}
                      >
                        {mobileMode === 'lyrics-only' ? (
                          <>
                            <Film
                              className="w-4 h-4 shrink-0"
                              style={{ color: 'var(--music-accent)' }}
                            />
                            <span className="whitespace-nowrap">
                              {t('mobilePlayer.modeCanvasOnly')}
                            </span>
                          </>
                        ) : (
                          <>
                            <AlignLeft className="w-4 h-4 shrink-0 text-white/85" />
                            <span className="whitespace-nowrap">
                              {t('mobilePlayer.modeLyricsOnly')}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {!isPodcast && !isAdActive && currentTrack && (
                        <>
                          <button
                            type="button"
                            data-testid="mobile-np-cinema-btn"
                            onClick={() => {
                              setVisualMode('cinema');
                              closeMobileNowPlaying();
                            }}
                            aria-label={t('nav.cinema')}
                            title={t('nav.cinema')}
                            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.07] border border-white/12 flex items-center justify-center text-white hover:bg-white/15 transition-colors"
                          >
                            <Clapperboard className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            data-testid="mobile-np-share-btn"
                            onClick={() => openShareTrack(currentTrack, activeCanvasUrl)}
                            aria-label={t('mobilePlayer.shareBtn')}
                            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.07] border border-white/12 flex items-center justify-center text-white hover:bg-white/15 transition-colors"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        data-testid="mobile-np-queue-btn"
                        onClick={() => setIsQueueOpen(!isQueueOpen)}
                        aria-label={t('player.toggleQueue')}
                        aria-pressed={isQueueOpen}
                        style={
                          isQueueOpen
                            ? {
                                backgroundColor: 'var(--music-accent-soft)',
                                borderColor: 'rgba(var(--music-accent-rgb), 0.45)',
                                color: 'var(--music-accent)',
                              }
                            : undefined
                        }
                        className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-[colors,background-color,border-color] duration-200 ${
                          isQueueOpen
                            ? ''
                            : 'bg-white/[0.07] border-white/12 text-white hover:bg-white/15'
                        }`}
                      >
                        <ListMusic className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Subtle Scroll Hint to Below-the-Fold Artist & Release Info */}
                  <button
                    type="button"
                    data-no-immersive="true"
                    onClick={() => {
                      if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTo({
                          top: window.innerHeight * 0.85,
                          behavior: settings.reducedMotion ? 'auto' : 'smooth',
                        });
                      }
                    }}
                    className="w-full py-1 flex items-center justify-center gap-1.5 text-[11px] font-medium text-white/60 hover:text-white transition-colors"
                  >
                  <span>{t('mobilePlayer.scrollForArtistInfo')}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
        </section>

              {/* =============================================================== */}
              {/* SECTION 2: PODCAST SHOW DETAILS OR SPOTIFY ARTIST & TRACK INFO  */}
              {/* =============================================================== */}
              <section
                data-testid="mobile-np-artist-section"
                aria-hidden={effectiveHidden}
                className={`relative bg-gradient-to-b from-[#08070D] via-[#0c0e15] to-[#08070D] px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom,0px))] space-y-5 transition-opacity duration-300 ${
                  effectiveHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                {isAdActive ? (
                  <div
                    className="rounded-3xl vybe-liquid-glass-card p-5 flex items-center gap-3.5 shadow-xl"
                    style={{ borderColor: 'var(--music-border)' }}
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
                      <SpotifyAdArtwork variant="thumb" className="w-full h-full" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate">
                        {adState.label || t('player.adPlaying')}
                      </p>
                      <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                        {t('player.adControlsDisabled')}
                      </p>
                    </div>
                  </div>
                ) : isPodcast && currentTrack ? (
                  <div
                    data-testid="mobile-np-podcast-details-card"
                    className="rounded-3xl vybe-liquid-glass-card p-5 space-y-4 shadow-xl"
                    style={{ borderColor: 'var(--music-border)' }}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-white/[0.06] shrink-0 ring-1 ring-white/15">
                        {currentTrack.artwork ? (
                          <ArtworkImage
                            src={currentTrack.artwork}
                            alt={currentTrack.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Radio className="w-6 h-6 text-white/65" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {t('podcast.aboutShow')}
                        </p>
                        <h2
                          className="font-display text-base font-bold truncate"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {currentTrack.podcastTitle || currentTrack.albumTitle}
                        </h2>
                        <p
                          className="text-xs truncate"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {[
                            currentTrack.artistName,
                            formatTime(duration || currentTrack.duration),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>

                    {cleanPlainDescription(currentTrack.episodeDescription) && (
                      <p
                        className="text-xs leading-relaxed whitespace-pre-line"
                        style={{ color: 'var(--music-text-secondary)' }}
                      >
                        {cleanPlainDescription(currentTrack.episodeDescription)}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={openPodcastPage}
                      style={{
                        backgroundColor: 'var(--music-accent-soft)',
                        borderColor: 'var(--music-border)',
                        color: 'var(--music-text-primary)',
                      }}
                      className="w-full min-h-[44px] px-4 rounded-xl border text-xs font-semibold flex items-center justify-between hover:brightness-110 transition-all"
                    >
                      <span>{t('podcast.openShow')}</span>
                      <ChevronRight
                        className="w-4 h-4"
                        style={{ color: 'var(--music-accent)' }}
                      />
                    </button>
                  </div>
                ) : currentTrack ? (
                  <>
                    {/* About the Artist Card (Real Spotify metadata only) */}
                    {artistProfile ? (
                  <div
                    className="rounded-3xl vybe-liquid-glass-card overflow-hidden shadow-xl"
                    style={{ borderColor: 'var(--music-border)' }}
                  >
                    <div className="relative h-44 w-full bg-white/[0.05] overflow-hidden">
                      {artistProfile.artwork ? (
                        <ArtworkImage
                          src={artistProfile.artwork}
                          alt={artistProfile.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <User className="w-12 h-12 text-white/45" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d14] via-[#0b0d14]/40 to-transparent" />
                      <div className="absolute bottom-3 left-4 right-4">
                        <p
                          className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {t('mobilePlayer.aboutArtist')}
                        </p>
                        <h2
                          className="font-display text-xl font-bold truncate"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {artistProfile.name}
                        </h2>
                      </div>
                    </div>

                    <div className="p-4 space-y-3">
                      {(() => {
                        const followersText =
                          typeof artistProfile.followers === 'number' &&
                          Number.isFinite(artistProfile.followers) &&
                          artistProfile.followers > 0
                            ? t('mobilePlayer.followersCount', {
                                count: formatCompactCount(
                                  artistProfile.followers,
                                  locale
                                ),
                              })
                            : null;
                        const genresText =
                          artistProfile.genres.length > 0
                            ? artistProfile.genres.slice(0, 3).join(' · ')
                            : null;
                        const summary = [followersText, genresText]
                          .filter(Boolean)
                          .join(' · ');
                        return summary ? (
                          <p
                            className="text-xs leading-relaxed"
                            style={{ color: 'var(--music-text-secondary)' }}
                          >
                            {summary}
                          </p>
                        ) : null;
                      })()}

                      <button
                        type="button"
                        onClick={openArtistPage}
                        style={{
                          backgroundColor: 'var(--music-accent-soft)',
                          borderColor: 'var(--music-border)',
                          color: 'var(--music-text-primary)',
                        }}
                        className="w-full min-h-[44px] px-4 rounded-xl border text-xs font-semibold flex items-center justify-between hover:brightness-110 transition-all"
                      >
                        <span>{t('mobilePlayer.viewArtistProfile')}</span>
                        <ChevronRight
                          className="w-4 h-4"
                          style={{ color: 'var(--music-accent)' }}
                        />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="rounded-3xl vybe-liquid-glass-card p-4 space-y-3"
                    style={{ borderColor: 'var(--music-border)' }}
                  >
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                      style={{ color: 'var(--music-text-secondary)' }}
                    >
                      {t('mobilePlayer.sourceTrackInfo')}
                    </p>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/[0.07] shrink-0">
                        {currentTrack.artwork ? (
                          <ArtworkImage
                            src={currentTrack.artwork}
                            alt={currentTrack.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Music2 className="w-5 h-5 text-white/65" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="font-display text-sm font-bold truncate"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {currentTrack.title}
                        </p>
                        <p
                          className="text-xs truncate"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {currentTrack.artistName}
                          {currentTrack.albumTitle ? ` · ${currentTrack.albumTitle}` : ''}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {t('mobilePlayer.durationLabel')}: {formatTime(duration || currentTrack.duration)} ·{' '}
                      {currentTrack.sourceLabel}
                    </p>
                    {metadataLoading && (
                      <div className="h-2 w-24 rounded-full bg-white/10 animate-pulse" />
                    )}
                  </div>
                )}

                {/* Release / Album Card */}
                {(albumDetail || currentTrack.albumTitle) && (
                  <div
                    className="rounded-3xl vybe-liquid-glass-card p-4 space-y-3"
                    style={{ borderColor: 'var(--music-border)' }}
                  >
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                      style={{ color: 'var(--music-text-secondary)' }}
                    >
                      {t('mobilePlayer.albumDetails')}
                    </p>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-16 h-16 rounded-xl overflow-hidden bg-white/[0.07] shrink-0 ring-1 ring-white/15">
                        {albumDetail?.artwork || currentTrack.artwork ? (
                          <ArtworkImage
                            src={albumDetail?.artwork || currentTrack.artwork}
                            alt={albumDetail?.title || currentTrack.albumTitle}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Disc3 className="w-6 h-6 text-white/65" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className="font-display text-sm font-bold truncate"
                          style={{ color: 'var(--music-text-primary)' }}
                        >
                          {albumDetail?.title || currentTrack.albumTitle}
                        </p>
                        <p
                          className="text-xs truncate"
                          style={{ color: 'var(--music-text-secondary)' }}
                        >
                          {[
                            albumDetail?.albumType || currentTrack.releaseType,
                            albumDetail?.releaseDate || currentTrack.releaseDate,
                            albumDetail?.totalTracks
                              ? t('common.songsCount', {
                                  count: albumDetail.totalTracks,
                                })
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {albumDetail?.label && (
                          <p className="text-[11px] text-zinc-400 truncate">
                            {albumDetail.label}
                          </p>
                        )}
                      </div>
                    </div>

                    {currentTrack.albumId?.startsWith('sp-alb-') && (
                      <button
                        type="button"
                        onClick={() => openAlbumPage()}
                        style={{
                          backgroundColor: 'var(--music-accent-soft)',
                          borderColor: 'var(--music-border)',
                          color: 'var(--music-text-primary)',
                        }}
                        className="w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between hover:brightness-110 transition-all"
                      >
                        <span>{t('mobilePlayer.viewAlbum')}</span>
                        <ChevronRight
                          className="w-4 h-4"
                          style={{ color: 'var(--music-accent)' }}
                        />
                      </button>
                    )}
                  </div>
                )}

                {/* Popular Tracks by Artist */}
                {artistProfile && artistProfile.popularTracks.length > 0 && (
                  <div className="space-y-2.5">
                    <h3
                      className="px-1 font-display text-sm font-bold truncate"
                      style={{ color: 'var(--music-text-primary)' }}
                    >
                      {t('mobilePlayer.popularTracks', {
                        artist: artistProfile.name,
                      })}
                    </h3>
                    <div
                      className="rounded-2xl bg-white/[0.04] border divide-y divide-white/[0.06] overflow-hidden"
                      style={{ borderColor: 'var(--music-border)' }}
                    >
                      {artistProfile.popularTracks.slice(0, 5).map((trk) => {
                        const active = trk.id === currentTrack.id;
                        return (
                          <button
                            key={trk.id}
                            type="button"
                            onClick={() => playTrack(trk.id, undefined, trk)}
                            style={
                              active
                                ? { backgroundColor: 'var(--music-accent-soft)' }
                                : undefined
                            }
                            className="w-full min-h-[56px] px-3 py-2 flex items-center gap-3 text-left hover:bg-white/[0.06] transition-colors"
                          >
                            <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.07] shrink-0">
                              <ArtworkImage
                                src={trk.artwork}
                                alt={trk.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-xs font-semibold truncate"
                                style={{
                                  color: active ? 'var(--music-accent)' : 'rgba(255,255,255,0.88)',
                                }}
                              >
                                {trk.title}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                {trk.albumTitle}
                              </p>
                            </div>
                            <span className="text-[11px] font-mono-tabular tabular-nums text-zinc-400 shrink-0">
                              {formatTime(trk.duration)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* More Releases by Artist */}
                {moreReleases.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="px-1 font-display text-sm font-bold text-white">
                      {t('mobilePlayer.moreReleases')}
                    </h3>
                    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                      {moreReleases.map((alb) => (
                        <button
                          key={alb.id}
                          type="button"
                          onClick={() => openAlbumPage(alb.id)}
                          className="w-32 shrink-0 text-left space-y-1.5 group"
                        >
                          <div className="w-32 h-32 rounded-2xl overflow-hidden bg-white/[0.07] ring-1 ring-white/12 group-active:scale-[0.97] transition-transform">
                            <ArtworkImage
                              src={alb.artwork}
                              alt={alb.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <p className="text-xs font-semibold text-white truncate">
                            {alb.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {[alb.primaryType, alb.releaseDate?.slice(0, 4)]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                  </>
                ) : null}
              </section>
            </div>

            {/* Hidden Local Media Picker */}
            <input
              ref={localMediaInputRef}
              type="file"
              accept="audio/mpeg,.mp3,audio/*,video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  playLocalMediaFile(file);
                  setOverflowOpen(false);
                }
                e.target.value = '';
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overflow Options Bottom Sheet */}
      {overflowOpen &&
        isVisible &&
        (currentTrack || isAdActive) &&
        createPortal(
          <div
            className="fixed inset-0 z-[190] flex flex-col justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={t('mobilePlayer.optionsBtn')}
          >
            <div
              onClick={() => setOverflowOpen(false)}
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-h-[82dvh] overflow-y-auto vybe-scroll rounded-t-3xl vybe-glass-strong border-t border-white/15 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl overflow-hidden bg-white/[0.07] shrink-0">
                    {isAdActive ? (
                      <SpotifyAdArtwork variant="thumb" className="w-full h-full" />
                    ) : currentTrack?.artwork ? (
                      <ArtworkImage
                        src={currentTrack.artwork}
                        alt={currentTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc3 className="w-5 h-5 text-white/70" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {isAdActive
                        ? adState.label || t('player.adPlaying')
                        : currentTrack?.title}
                    </p>
                    <p className="text-xs text-white/65 truncate">
                      {isAdActive
                        ? t('player.adSubtitleSpotify')
                        : currentTrack?.artistName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOverflowOpen(false)}
                  aria-label={t('common.close')}
                  className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Background Source Switch (Canvas vs Reactive) */}
              {!isAdActive && !isPodcast && (
                <div className="space-y-1.5">
                  <p
                    className="text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--music-text-secondary)' }}
                  >
                    {t('canvasBg.backgroundType')}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCanvasBackgroundMode('spotify-canvas')}
                      style={
                        wantsSpotifyCanvas
                          ? {
                              backgroundColor: 'var(--music-accent-soft)',
                              borderColor: 'rgba(var(--music-accent-rgb), 0.45)',
                              color: '#FFFFFF',
                            }
                          : undefined
                      }
                      className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border transition-colors ${
                        wantsSpotifyCanvas
                          ? ''
                          : 'bg-white/[0.06] border-white/10 text-zinc-200'
                      }`}
                    >
                      <Film
                        className="w-4 h-4 shrink-0"
                        style={wantsSpotifyCanvas ? { color: 'var(--music-accent)' } : undefined}
                      />
                      <span className="truncate">{t('canvasBg.spotifyCanvas')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasBackgroundMode('reactive')}
                      style={
                        !wantsSpotifyCanvas
                          ? {
                              backgroundColor: 'var(--music-accent-soft)',
                              borderColor: 'rgba(var(--music-accent-rgb), 0.45)',
                              color: '#FFFFFF',
                            }
                          : undefined
                      }
                      className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border transition-colors ${
                        !wantsSpotifyCanvas
                          ? ''
                          : 'bg-white/[0.06] border-white/10 text-zinc-200'
                      }`}
                    >
                      <Sparkles
                        className="w-4 h-4 shrink-0"
                        style={!wantsSpotifyCanvas ? { color: 'var(--music-accent)' } : undefined}
                      />
                      <span className="truncate">{t('canvasBg.reactive')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Actions */}
              {isAdActive ? null : isPodcast ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <p
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--music-text-secondary)' }}
                    >
                      {t('podcast.speedLabel')}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {PODCAST_SPEEDS.map((spd) => {
                        const activeSpd = Math.abs(podcastPlaybackSpeed - spd) < 0.01;
                        return (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPodcastPlaybackSpeed(spd)}
                            aria-pressed={activeSpd}
                            className={`min-h-[40px] rounded-xl text-xs font-mono-tabular font-semibold border transition-colors ${
                              activeSpd
                                ? 'bg-white text-zinc-950 border-white'
                                : 'bg-white/[0.06] border-white/10 text-zinc-200'
                            }`}
                          >
                            {spd}x
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={toggleEpisodeSaved}
                      aria-pressed={episodeSaved}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 ${
                        episodeSaved
                          ? 'bg-amber-500/20 border-amber-400/35 text-amber-100'
                          : 'bg-white/[0.06] border-white/10 text-white'
                      }`}
                    >
                      {episodeSaved ? (
                        <BookmarkCheck className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                      <span className="truncate">
                        {episodeSaved
                          ? t('podcast.savedEpisode')
                          : t('podcast.saveEpisode')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={openPodcastPage}
                      className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                    >
                      <Radio className="w-4 h-4 text-white/75" />
                      <span className="truncate">{t('podcast.openShow')}</span>
                    </button>

                    {(availablePodcastVideoSources.length > 0 ||
                      podcastMediaMode === 'video') && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextMode =
                            podcastMediaMode === 'video' ? 'audio' : 'video';
                          setPodcastMediaMode(nextMode);
                          setOverflowOpen(false);
                          if (nextMode === 'video') {
                            closeMobileNowPlaying();
                          }
                        }}
                        aria-pressed={podcastMediaMode === 'video'}
                        className={`col-span-2 min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                          podcastMediaMode === 'video'
                            ? 'bg-white text-zinc-950 border-white'
                            : 'bg-white/[0.08] border-white/15 text-white'
                        }`}
                      >
                        <Video className="w-4 h-4" />
                        <span>
                          {podcastMediaMode === 'video'
                            ? t('podcast.switchToAudio')
                            : t('podcast.watchVideo')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ) : currentTrack ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-h-[44px] rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center px-2">
                    <AddToPlaylistButton
                      trackId={currentTrack.id}
                      trackObj={currentTrack}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOverflowOpen(false);
                      openShareTrack(currentTrack, activeCanvasUrl);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Share2 className="w-4 h-4 text-white/75" />
                    <span className="truncate">{t('mobileShare.title')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={openArtistPage}
                    className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <User className="w-4 h-4 text-white/75" />
                    <span className="truncate">{t('songMenu.viewArtist')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openAlbumPage()}
                    className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Disc3 className="w-4 h-4 text-white/75" />
                    <span className="truncate">{t('songMenu.viewAlbum')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOverflowOpen(false);
                      openRatingModal(currentTrack);
                    }}
                    className="col-span-2 min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Star className="w-4 h-4 vybe-adaptive-text shrink-0" />
                    <span className="truncate">
                      {(() => {
                        const existing = getTrackRating(currentTrack);
                        return existing
                          ? `${t('rankings.editRating')} (${existing.score.toFixed(1)})`
                          : t('rankings.rateSong');
                      })()}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOverflowOpen(false);
                      setVisualMode('cinema');
                      closeMobileNowPlaying();
                    }}
                    className="col-span-2 min-h-[44px] px-3 rounded-xl vybe-adaptive-subtle border text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Clapperboard className="w-4 h-4" />
                    <span className="truncate">{t('cinema.title')}</span>
                  </button>
                </div>
              ) : null}

              {/* Spotify Connect Devices */}
              {!isPodcast && spotifyStatus?.authenticated && (
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <MonitorSpeaker className="w-4 h-4 text-emerald-400" />
                      <span>
                        {activeConnectDevice && !isSpotifyFree
                          ? t('mobilePlayer.playingOnDevice', {
                              device: activeConnectDevice.name,
                            })
                          : t('player.connectDevices')}
                      </span>
                    </span>
                    {!isSpotifyFree && (
                      <button
                        type="button"
                        onClick={() => void refreshSpotifyDevices()}
                        disabled={spotifyDevicesLoading}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/10 text-[11px] text-zinc-200 flex items-center gap-1"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${spotifyDevicesLoading ? 'animate-spin' : ''}`}
                        />
                        <span>{t('common.refresh')}</span>
                      </button>
                    )}
                  </div>

                  {isSpotifyFree ? (
                    <p className="text-xs text-zinc-300 leading-snug">
                      {t('player.freeConnectNotice')}
                    </p>
                  ) : spotifyDevices.length === 0 ? (
                    <p className="text-xs text-zinc-400">
                      {t('player.noDevicesFound')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto vybe-scroll">
                      {spotifyDevices.map((dev) => (
                        <button
                          key={dev.id}
                          type="button"
                          disabled={dev.isRestricted}
                          onClick={() => {
                            setSelectedConnectDeviceId(dev.id);
                            if (currentTrack?.spotifyUri) {
                              void playOnConnectDevice(currentTrack, dev.id);
                            } else {
                              void transferToConnectDevice(dev.id, true);
                            }
                            setOverflowOpen(false);
                          }}
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs ${
                            dev.isActive || selectedConnectDeviceId === dev.id
                              ? 'bg-emerald-500/20 border border-emerald-400/35 text-white'
                              : 'bg-white/[0.06] text-zinc-200'
                          }`}
                        >
                          <span className="truncate font-medium">{dev.name}</span>
                          <span className="text-[11px] text-emerald-300 shrink-0">
                            {dev.isActive
                              ? t('player.deviceActive')
                              : t('player.useDevice')}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Shortcuts */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => localMediaInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span className="truncate">{t('library.uploadLocal')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateAway(() => navigateTo('settings'))}
                  className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2"
                >
                  <Settings className="w-4 h-4" />
                  <span className="truncate">{t('nav.settings')}</span>
                </button>
              </div>

              {!isAdActive && currentTrack?.externalUrl && (
                <a
                  href={currentTrack.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
                >
                  <span>{t('common.openInSpotify')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>,
          document.body
        )}
    </>,
    document.body
  );
}
