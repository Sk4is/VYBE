import {
  Bookmark,
  BookmarkCheck,
  ChevronUp,
  Check,
  Disc3,
  ExternalLink,
  Film,
  Heart,
  Layers,
  ListMusic,
  Loader2,
  Mic2,
  MonitorSpeaker,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Star,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePlaybackTime, useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { TranslationKey } from '../i18n/translations';
import { formatTime } from '../services/musicProvider';
import {
  PlaybackBarConfig,
  PodcastEpisode,
  RGBTuple,
  ThemePalette,
  Track,
  VisualMode,
} from '../types/music';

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
import {
  computePlaybackCapsuleLayoutPlan,
  PlaybackCapsuleLayoutMode,
} from '../utils/playbackBarLayout';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';
import { RatingBadge } from './RatingBadge';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';
import {
  useMenuCoordination,
  usePortalDismissal,
  useViewportPortalPosition,
} from './PortalMenu';

const VISUAL_MODES: { id: VisualMode; labelKey: TranslationKey }[] = [
  { id: 'normal', labelKey: 'player.modeNormalShort' },
  { id: 'canvas-lyrics', labelKey: 'player.modeCanvasShort' },
  { id: 'lyrics-only', labelKey: 'player.modeLyricsShort' },
  { id: 'cinema', labelKey: 'player.modeCinemaShort' },
];

function hexToRgbTuple(hex: string): RGBTuple {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [245, 178, 102];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [245, 178, 102];
  return [r, g, b];
}

function resolveBarRgb(
  cfg: PlaybackBarConfig,
  activePalette: ThemePalette
): { primary: string; accent: string; glow: string } {
  if (cfg.accentSource === 'custom') {
    const [r, g, b] = hexToRgbTuple(cfg.customAccentColor);
    const rgb = `${r}, ${g}, ${b}`;
    return { primary: rgb, accent: rgb, glow: rgb };
  }
  if (cfg.accentSource === 'artwork') {
    return {
      primary: activePalette.primary.join(', '),
      accent: activePalette.accent.join(', '),
      glow: activePalette.glow.join(', '),
    };
  }
  return {
    primary: 'var(--vybe-primary)',
    accent: 'var(--vybe-accent)',
    glow: 'var(--vybe-glow)',
  };
}

function ScrollingTitleMarquee({
  text,
  reducedMotion = false,
  align = 'left',
  className = '',
  style,
  testId,
}: {
  text: string;
  reducedMotion?: boolean;
  align?: 'left' | 'center';
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
}) {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);
  const [sysReducedMotion, setSysReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSysReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const isReduced = reducedMotion || sysReducedMotion;

  const measure = useCallback(() => {
    const container = containerRef.current;
    const textEl = measureRef.current;
    if (!container || !textEl) return;
    const containerW = Math.floor(container.clientWidth);
    const contentW = Math.ceil(textEl.scrollWidth);
    const delta = Math.max(0, contentW - containerW);
    setOverflowPx(delta > 2 ? delta : 0);
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    if (containerRef.current) ro.observe(containerRef.current);
    if (measureRef.current) ro.observe(measureRef.current);
    return () => ro.disconnect();
  }, [text, measure]);

  useEffect(() => {
    if (animRef.current) {
      try {
        animRef.current.cancel();
      } catch {
        // Ignore
      }
      animRef.current = null;
    }

    const track = trackRef.current;
    if (!track) return;
    track.style.transform = 'translate3d(0px, 0, 0)';

    if (isReduced || overflowPx <= 2 || typeof track.animate !== 'function') {
      return;
    }

    // Calm timeline: pause start -> scroll to end -> pause end -> smooth return -> pause
    const pxPerSec = 30;
    const returnPxPerSec = 36;
    const startPauseMs = 1350;
    const endPauseMs = 1500;
    const resetPauseMs = 700;
    const scrollOutMs = Math.max(1800, Math.round((overflowPx / pxPerSec) * 1000));
    const returnMs = Math.max(1200, Math.round((overflowPx / returnPxPerSec) * 1000));
    const totalMs = startPauseMs + scrollOutMs + endPauseMs + returnMs + resetPauseMs;

    const p1 = startPauseMs / totalMs;
    const p2 = (startPauseMs + scrollOutMs) / totalMs;
    const p3 = (startPauseMs + scrollOutMs + endPauseMs) / totalMs;
    const p4 = (startPauseMs + scrollOutMs + endPauseMs + returnMs) / totalMs;

    const anim = track.animate(
      [
        { transform: 'translate3d(0px, 0, 0)', offset: 0 },
        { transform: 'translate3d(0px, 0, 0)', offset: p1, easing: 'ease-in-out' },
        {
          transform: `translate3d(-${overflowPx}px, 0, 0)`,
          offset: p2,
          easing: 'linear',
        },
        {
          transform: `translate3d(-${overflowPx}px, 0, 0)`,
          offset: p3,
          easing: 'ease-in-out',
        },
        { transform: 'translate3d(0px, 0, 0)', offset: p4, easing: 'ease-in-out' },
        { transform: 'translate3d(0px, 0, 0)', offset: 1 },
      ],
      {
        duration: totalMs,
        iterations: Infinity,
      }
    );

    animRef.current = anim;

    return () => {
      try {
        anim.cancel();
      } catch {
        // Ignore
      }
      if (animRef.current === anim) animRef.current = null;
    };
  }, [text, overflowPx, isReduced]);

  const shouldAnimate = !isReduced && overflowPx > 2;

  return (
    <span
      ref={containerRef}
      data-testid={testId}
      data-marquee-active={shouldAnimate ? 'true' : 'false'}
      style={style}
      className={`relative block w-full overflow-hidden whitespace-nowrap ${
        align === 'center' && !shouldAnimate ? 'text-center' : 'text-left'
      } ${className}`}
    >
      {/* Hidden natural-width probe for reliable overflow measurement */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap"
      >
        {text}
      </span>

      <span
        ref={trackRef}
        className={
          shouldAnimate
            ? 'inline-block whitespace-nowrap will-change-transform'
            : 'block w-full truncate'
        }
      >
        {text}
      </span>
    </span>
  );
}

export function PlaybackProgressBar({
  embedded = false,
  configOverride,
  previewMode = false,
}: {
  embedded?: boolean;
  configOverride?: PlaybackBarConfig;
  previewMode?: boolean;
}) {
  const {
    currentTrack,
    adState,
    duration,
    seek,
    activePlaybackBarConfig,
    activePalette,
  } = useVybe();
  const currentTime = usePlaybackTime(!previewMode, 180);
  const { t } = useTranslation();

  const cfg = configOverride ?? activePlaybackBarConfig;
  const rgb = resolveBarRgb(cfg, activePalette);
  const isAdActive = !previewMode && adState.active;

  const safeDuration = isAdActive
    ? adState.durationSec > 0
      ? adState.durationSec
      : 30
    : currentTrack && duration > 0
      ? duration
      : previewMode
        ? 214
        : 0;
  const safeTime = isAdActive || currentTrack ? currentTime : previewMode ? 82 : 0;
  const isPodcast = !isAdActive && currentTrack?.sourceType === 'podcast';
  const remainingSec = Math.max(0, safeDuration - safeTime);
  const rightTimeLabel =
    isPodcast && safeDuration > 0
      ? `-${formatTime(remainingSec)}`
      : formatTime(safeDuration);
  const progressPct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100))
      : 0;

  const glowAlpha = Math.max(0, Math.min(0.95, cfg.glowIntensity / 100));
  const segmentsCount = 28;
  const activeSegments = Math.round((progressPct / 100) * segmentsCount);

  const timeFontClass =
    cfg.typography === 'editorial'
      ? 'font-clock-serif text-xs'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[10px]'
        : 'font-mono-tabular text-[11px]';

  return (
    <div
      data-testid="playback-progress-bar"
      className={
        embedded
          ? 'w-full h-full flex items-center gap-1.5 sm:gap-3 px-1.5 sm:px-3 rounded-full'
          : 'w-full max-w-[820px] flex items-center gap-1.5 sm:gap-3 px-1.5 sm:px-2'
      }
    >
      <span
        className={`${timeFontClass} text-zinc-200/80 ${isPodcast ? 'w-10 sm:w-14' : 'w-7 sm:w-10'} text-right shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] tabular-nums`}
      >
        {formatTime(safeTime)}
      </span>

      <div className="relative flex-1 h-6 sm:h-4 flex items-center group">
        {cfg.progressStyle === 'segmented' ? (
          <div className="w-full flex items-center gap-[3px]">
            {Array.from({ length: segmentsCount }, (_, idx) => {
              const filled = idx < activeSegments;
              return (
                <span
                  key={idx}
                  className="flex-1 h-[4px] rounded-full transition-colors duration-150"
                  style={{
                    backgroundColor: filled
                      ? `rgb(${rgb.accent})`
                      : 'rgba(255, 255, 255, 0.16)',
                    boxShadow:
                      filled && glowAlpha > 0.15
                        ? `0 0 8px rgba(${rgb.glow}, ${glowAlpha * 0.65})`
                        : undefined,
                  }}
                />
              );
            })}
          </div>
        ) : (
          <div
            className={`w-full rounded-full overflow-hidden backdrop-blur-sm ${
              cfg.progressStyle === 'integrated'
                ? 'h-[2px] bg-white/14'
                : cfg.progressStyle === 'line'
                  ? 'h-[2.5px] bg-white/18'
                  : 'h-[4px] bg-white/20'
            }`}
          >
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${progressPct}%`,
                background:
                  cfg.progressStyle === 'line'
                    ? `rgb(${rgb.accent})`
                    : `linear-gradient(90deg, rgba(${rgb.primary}, 0.95) 0%, rgba(${rgb.accent}, 1) 100%)`,
                boxShadow:
                  cfg.progressStyle === 'glow'
                    ? `0 0 ${8 + Math.round(glowAlpha * 14)}px rgba(${rgb.glow}, ${0.35 + glowAlpha * 0.55})`
                    : cfg.progressStyle === 'integrated'
                      ? undefined
                      : `0 0 8px rgba(${rgb.glow}, ${glowAlpha * 0.45})`,
              }}
            />
          </div>
        )}

        <input
          type="range"
          min={0}
          max={safeDuration || 1}
          step={0.1}
          value={safeTime}
          disabled={isAdActive || !currentTrack || safeDuration <= 0}
          onChange={(e) => {
            if (!isAdActive) seek(Number(e.target.value));
          }}
          aria-label={isAdActive ? t('player.adControlsDisabled') : t('player.seek')}
          className="vybe-slider absolute inset-0 w-full h-full opacity-0 group-hover:opacity-100 focus:opacity-100 disabled:cursor-default"
        />
      </div>

      <span
        data-testid="playback-progress-right-time"
        className={`${timeFontClass} text-zinc-200/80 ${isPodcast ? 'w-10 sm:w-14' : 'w-7 sm:w-10'} shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] tabular-nums`}
      >
        {rightTimeLabel}
      </span>
    </div>
  );
}


function MobileMiniProgressBar({
  hasTrack,
  duration,
}: {
  hasTrack: boolean;
  duration: number;
}) {
  const currentTime = usePlaybackTime(hasTrack, 220);
  const safeDuration = hasTrack && duration > 0 ? duration : 0;
  const pct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100))
      : 0;

  return (
    <div
      aria-hidden="true"
      className="absolute bottom-0 inset-x-3.5 h-[2.5px] rounded-full overflow-hidden pointer-events-none"
      style={{ backgroundColor: 'var(--music-progress-inactive)' }}
    >
      <div
        className="h-full rounded-full transition-[width] duration-150"
        style={{
          width: `${pct}%`,
          background:
            'linear-gradient(90deg, rgba(var(--music-primary-rgb), 0.9) 0%, var(--music-progress-active) 100%)',
        }}
      />
    </div>
  );
}

function MobileExpandableMiniPlayer() {
  const {
    currentTrack,
    adState,
    devicePlaybackState,
    duration,
    queue,
    isPlaying,
    togglePlay,
    openMobileNowPlaying,
    navigateTo,
    settings,
  } = useVybe();
  const { t } = useTranslation();
  const [swipeOffsetY, setSwipeOffsetY] = useState(0);
  const touchTrackerRef = useRef<{
    x: number;
    y: number;
    startMs: number;
    swiped: boolean;
  } | null>(null);

  const isAdActive = adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;
  const canPlayOrExpand = isAdActive || Boolean(currentTrack) || queue.length > 0;
  const displayTitle = isAdActive
    ? adState.label || t('player.adPlaying')
    : currentTrack?.title || t('player.readyToPlay');
  const baseArtistDisplay = isAdActive
    ? t('player.adSubtitleSpotify')
    : currentTrack
      ? currentTrack.featuredArtists &&
        currentTrack.featuredArtists.length > 0 &&
        !currentTrack.artistName.toLowerCase().includes('ft.') &&
        !currentTrack.artistName.toLowerCase().includes('feat.')
        ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
        : currentTrack.artistName
      : t('player.selectTrackHint');
  const artistDisplay =
    !isAdActive &&
    currentTrack &&
    devicePlaybackState.audioOutputMode === 'spotify-preview'
      ? `${baseArtistDisplay} · ${t('player.previewOnly30s')}`
      : baseArtistDisplay;

  const handleExpandAction = () => {
    if (canPlayOrExpand) {
      openMobileNowPlaying();
    } else {
      navigateTo('search');
    }
  };

  return (
    <div
      data-testid="mobile-expandable-mini-player"
      role="button"
      tabIndex={0}
      aria-label={
        isAdActive || currentTrack
          ? `${t('mobilePlayer.expandAria')}: ${displayTitle}`
          : t('player.searchSpotifyCta')
      }
      onClick={() => {
        if (touchTrackerRef.current?.swiped) {
          touchTrackerRef.current = null;
          return;
        }
        handleExpandAction();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleExpandAction();
        }
      }}
      onTouchStart={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-mini-action="true"]')) return;
        const t0 = e.touches[0];
        if (!t0) return;
        touchTrackerRef.current = {
          x: t0.clientX,
          y: t0.clientY,
          startMs: performance.now(),
          swiped: false,
        };
      }}
      onTouchMove={(e) => {
        const tracker = touchTrackerRef.current;
        const t1 = e.touches[0];
        if (!tracker || !t1) return;
        const dy = t1.clientY - tracker.y;
        const dx = Math.abs(t1.clientX - tracker.x);
        if (dy < -8 && Math.abs(dy) > dx) {
          tracker.swiped = true;
          if (!settings.reducedMotion) {
            setSwipeOffsetY(Math.max(-28, dy * 0.45));
          }
        }
      }}
      onTouchEnd={(e) => {
        const tracker = touchTrackerRef.current;
        const t1 = e.changedTouches[0];
        setSwipeOffsetY(0);
        if (!tracker || !t1) return;
        const dy = t1.clientY - tracker.y;
        const dx = Math.abs(t1.clientX - tracker.x);
        const elapsed = Math.max(1, performance.now() - tracker.startMs);
        const velocityUp = -dy / elapsed;
        if ((dy < -26 || velocityUp > 0.35) && Math.abs(dy) > dx) {
          handleExpandAction();
          window.setTimeout(() => {
            if (touchTrackerRef.current) touchTrackerRef.current.swiped = false;
          }, 80);
        } else {
          touchTrackerRef.current = null;
        }
      }}
      onTouchCancel={() => {
        setSwipeOffsetY(0);
        touchTrackerRef.current = null;
      }}
      style={{
        transform: `translate3d(0, ${swipeOffsetY}px, 0)`,
        background:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.11) 0%, var(--music-surface) 58%, rgba(8, 10, 15, 0.72) 100%)',
        borderColor: 'var(--music-border)',
        boxShadow:
          'inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(255, 255, 255, 0.05), 0 16px 38px -10px rgba(0, 0, 0, 0.72), 0 0 28px -12px rgba(var(--music-accent-rgb), 0.28)',
      }}
      className="relative w-full min-h-[62px] px-2.5 py-2 rounded-[22px] border backdrop-blur-xl saturate-140 flex items-center justify-between gap-2.5 cursor-pointer select-none transition-[transform,border-color,box-shadow] duration-200 ease-out active:scale-[0.99] overflow-hidden"
    >
      {/* Subtle top drag indicator */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-full bg-white/30"
      />

      {/* Artwork + Title + Artist */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1 pt-0.5">
        <div
          className="w-10 h-10 rounded-xl overflow-hidden shrink-0 ring-1 bg-white/[0.08] flex items-center justify-center shadow-md"
          style={{ borderColor: 'var(--music-border)' }}
        >
          {isAdActive ? (
            <SpotifyAdArtwork variant="thumb" className="w-full h-full" />
          ) : currentTrack?.artwork ? (
            <ArtworkImage
              src={currentTrack.artwork}
              alt={`${currentTrack.albumTitle} artwork`}
              className="w-full h-full object-cover"
            />
          ) : currentTrack?.sourceType === 'podcast' ? (
            <Radio className="w-4 h-4 text-white/70" />
          ) : (
            <Disc3 className="w-4 h-4 text-white/70" />
          )}
        </div>
        <div className="min-w-0 flex-1 text-left">
          <ScrollingTitleMarquee
            testId="mobile-mini-title-marquee"
            text={displayTitle}
            reducedMotion={settings.reducedMotion}
            className="font-display text-[13px] font-semibold leading-tight"
            style={{ color: 'var(--music-text-primary)' }}
          />
          <p
            className="text-[11px] truncate leading-tight mt-0.5"
            style={{ color: 'var(--music-text-secondary)' }}
          >
            {artistDisplay}
          </p>
        </div>
      </div>

      {/* Play/Pause + Expand Up Chevron */}
      <div className="flex items-center gap-1 shrink-0 pt-0.5">
        <button
          type="button"
          data-mini-action="true"
          data-testid="mobile-mini-play-btn"
          onClick={(e) => {
            e.stopPropagation();
            if (!adPauseBlocked) togglePlay();
          }}
          disabled={!canPlayOrExpand || adPauseBlocked}
          aria-label={isPlaying ? t('common.pause') : t('common.play')}
          style={{
            backgroundColor: 'var(--music-accent)',
            color: 'var(--music-accent-contrast)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 6px 18px -4px rgba(var(--music-accent-rgb), 0.42)',
          }}
          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center transition-[transform,background-color,color,box-shadow] duration-300 active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {canPlayOrExpand && (
          <button
            type="button"
            data-mini-action="true"
            data-testid="mobile-mini-expand-btn"
            onClick={(e) => {
              e.stopPropagation();
              openMobileNowPlaying();
            }}
            aria-label={t('mobilePlayer.expandAria')}
            className="min-w-[40px] min-h-[44px] w-10 h-11 rounded-xl flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
        )}
      </div>

      <MobileMiniProgressBar
        hasTrack={Boolean(currentTrack || isAdActive)}
        duration={isAdActive ? (adState.durationSec > 0 ? adState.durationSec : 30) : duration}
      />
    </div>
  );
}

export function PlaybackControlsCapsule({
  embedded = false,
  configOverride,
  previewMode = false,
}: {
  embedded?: boolean;
  configOverride?: PlaybackBarConfig;
  previewMode?: boolean;
}) {
  const {
    currentTrack,
    adState,
    isSpotifyFree,
    devicePlaybackState,
    duration,
    queue,
    isPlaying,
    shuffle,
    repeat,
    isMuted,
    settings,
    isQueueOpen,
    setIsQueueOpen,
    shouldOverlayQueuePanel,
    isCompactQueueOpen,
    setIsCompactQueueOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    isFavoriteTrack,
    toggleFavoriteTrack,
    setVisualMode,
    setCanvasBackgroundMode,
    playLocalMediaFile,
    isMobileViewport,
    navigateTo,
    activePlaybackBarConfig,
    activePalette,
    spotifyStatus,
    spotifySdkReady,
    spotifyCompatibility,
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
    setMenuInteracting,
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
    getTrackRating,
    openRatingModal,
  } = useVybe();
  const { t, language } = useTranslation();
  const isAdActive = !previewMode && adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;

  const [connectOpen, setConnectOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const localMediaInputRef = useRef<HTMLInputElement | null>(null);
  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const centerRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const modeBtnRef = useRef<HTMLButtonElement | null>(null);
  const overflowPopoverRef = useRef<HTMLDivElement | null>(null);
  const modePopoverRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuId = `playback-overflow-${useId()}`;
  const modeMenuId = `playback-mode-${useId()}`;

  const cfg = configOverride ?? activePlaybackBarConfig;
  const hasActiveDeviceBadge = Boolean(activeConnectDevice && !spotifySdkReady);

  const [capsuleWidth, setCapsuleWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 1120;
    return embedded && !previewMode
      ? Math.round(window.innerWidth * (cfg.widthPct / 100))
      : Math.round(window.innerWidth * (cfg.widthPct / 100));
  });
  const [measuredCenterWidth, setMeasuredCenterWidth] = useState<number | null>(null);
  const [measuredRightInlineWidth, setMeasuredRightInlineWidth] = useState<number | null>(null);
  const previousModeRef = useRef<PlaybackCapsuleLayoutMode | undefined>(undefined);

  useEffect(() => {
    const el = capsuleRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const evaluateWidth = (w: number) => {
      if (w <= 0) return;
      const rounded = Math.round(w);
      setCapsuleWidth((prev) => (Math.abs(prev - rounded) <= 1 ? prev : rounded));
    };
    evaluateWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        evaluateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobileViewport, previewMode, cfg.widthPct]);

  const layoutPlan = computePlaybackCapsuleLayoutPlan({
    capsuleWidth,
    language,
    spacing: cfg.spacing,
    density: cfg.density,
    hasCurrentTrack: Boolean(isAdActive || currentTrack || previewMode),
    spotifyAuthenticated: Boolean(spotifyStatus?.authenticated),
    previewMode,
    hasActiveConnectDeviceBadge: hasActiveDeviceBadge,
    measuredCenterWidth,
    measuredRightInlineWidth,
    previousMode: previousModeRef.current,
  });

  useLayoutEffect(() => {
    previousModeRef.current = layoutPlan.mode;
    const cWidth = centerRef.current
      ? Math.ceil(centerRef.current.getBoundingClientRect().width)
      : null;
    if (layoutPlan.showFullTransport && cWidth && cWidth > 150) {
      setMeasuredCenterWidth((prev) => (prev === cWidth ? prev : cWidth));
    }
    if (layoutPlan.showInlineModes && !layoutPlan.showInlineDeviceName && rightRef.current) {
      const rWidth = Math.ceil(rightRef.current.getBoundingClientRect().width);
      if (rWidth > 260) {
        setMeasuredRightInlineWidth((prev) =>
          prev !== null && Math.abs(prev - rWidth) <= 2 ? prev : rWidth
        );
      }
    }
  }, [
    layoutPlan.mode,
    layoutPlan.showFullTransport,
    layoutPlan.showInlineModes,
    layoutPlan.showInlineDeviceName,
    language,
    cfg.spacing,
    cfg.density,
    spotifyStatus?.authenticated,
    capsuleWidth,
  ]);

  // Keep inline width caches fresh when language, auth, spacing, or density change
  useEffect(() => {
    setMeasuredRightInlineWidth(null);
    setMeasuredCenterWidth(null);
  }, [language, cfg.spacing, cfg.density, spotifyStatus?.authenticated]);

  const capsuleTier: 'compact' | 'condensed' | 'wide' = layoutPlan.showInlineModes
    ? 'wide'
    : layoutPlan.mode === 'condensed'
      ? 'condensed'
      : 'compact';

  const closeOverflowMenu = useCallback(() => {
    setMobileMoreOpen(false);
  }, []);

  const closeModeMenu = useCallback(() => {
    setModeMenuOpen(false);
  }, []);

  useMenuCoordination(overflowMenuId, mobileMoreOpen, closeOverflowMenu);
  useMenuCoordination(modeMenuId, modeMenuOpen, closeModeMenu);
  usePortalDismissal({
    open: mobileMoreOpen && !isMobileViewport,
    anchorEl: moreBtnRef.current,
    menuRef: overflowPopoverRef,
    onDismiss: closeOverflowMenu,
  });
  usePortalDismissal({
    open: modeMenuOpen && !isMobileViewport,
    anchorEl: modeBtnRef.current,
    menuRef: modePopoverRef,
    onDismiss: closeModeMenu,
  });

  const overflowCoords = useViewportPortalPosition({
    open: mobileMoreOpen && !isMobileViewport,
    anchorEl: moreBtnRef.current,
    menuRef: overflowPopoverRef,
    preferredWidth: 344,
    estimatedHeight: 420,
    align: 'right',
    recalcKey: `${capsuleTier}-${spotifyDevices.length}-${settings.visualMode}-${currentTrack?.id ?? ''}`,
  });

  const modeCoords = useViewportPortalPosition({
    open: modeMenuOpen && !isMobileViewport,
    anchorEl: modeBtnRef.current,
    menuRef: modePopoverRef,
    preferredWidth: 210,
    estimatedHeight: 190,
    align: 'right',
    recalcKey: `${capsuleTier}-${settings.visualMode}-${language}`,
  });

  useEffect(() => {
    setMenuInteracting(mobileMoreOpen || connectOpen || modeMenuOpen);
    return () => setMenuInteracting(false);
  }, [mobileMoreOpen, connectOpen, modeMenuOpen, setMenuInteracting]);

  useEffect(() => {
    if (!mobileMoreOpen && !connectOpen && !modeMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMoreOpen(false);
        setConnectOpen(false);
        setModeMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMoreOpen, connectOpen, modeMenuOpen]);
  const rgb = resolveBarRgb(cfg, activePalette);
  const currentCanvasBg = settings.canvasBackgroundMode ?? 'spotify-canvas';

  const isPodcast = !isAdActive && currentTrack?.sourceType === 'podcast';
  const liked = !isAdActive && currentTrack ? isFavoriteTrack(currentTrack.id) : false;
  const episodeSaved =
    isPodcast && currentTrack ? isEpisodeSaved(currentTrack.id) : false;
  const activeVol = isMuted ? 0 : settings.volume;
  const canPlayOrControl = isAdActive || Boolean(currentTrack) || queue.length > 0;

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

  const artistDisplay = isAdActive
    ? t('player.adSubtitleSpotify')
    : currentTrack
      ? isPodcast
        ? currentTrack.podcastTitle || currentTrack.albumTitle || currentTrack.artistName
        : currentTrack.featuredArtists &&
            currentTrack.featuredArtists.length > 0 &&
            !currentTrack.artistName.toLowerCase().includes('ft.') &&
            !currentTrack.artistName.toLowerCase().includes('feat.')
          ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
          : currentTrack.artistName
      : previewMode
        ? 'Artist Preview'
        : '';

  const openPodcastShow = () => {
    if (!currentTrack) return;
    navigateTo('podcast', {
      podcastId: currentTrack.podcastId || currentTrack.albumId || undefined,
      podcastFeedUrl: currentTrack.feedUrl || undefined,
    });
  };

  const openArtist = () => {
    if (!currentTrack) return;
    if (isPodcast) {
      openPodcastShow();
      return;
    }
    navigateTo('artist', {
      artistId: currentTrack.artistId || undefined,
      artistName: currentTrack.artistName,
    });
  };

  const openAlbumOrDetails = () => {
    if (!currentTrack) {
      if (!previewMode) navigateTo('search');
      return;
    }
    if (isPodcast) {
      openPodcastShow();
      return;
    }
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else if (currentTrack.artistId || currentTrack.artistName) {
      openArtist();
    }
  };

  // Derived visual metrics from PlaybackBarConfig
  const isTransparentFloat =
    cfg.preset === 'transparent-float' || cfg.transparency >= 96;
  const surfaceAlpha = isTransparentFloat
    ? 0
    : Math.max(0.03, Math.min(0.95, 1 - cfg.transparency / 100));
  const rawBlurPx = isTransparentFloat
    ? 0
    : Math.round((cfg.glassIntensity / 100) * 32);
  const blurPx = isMobileViewport ? Math.min(16, rawBlurPx) : rawBlurPx;
  const sheenAlpha = isTransparentFloat
    ? 0
    : Math.max(0.03, (cfg.glassIntensity / 100) * 0.24);
  const shadowAlpha = isTransparentFloat
    ? 0
    : Math.max(0, (cfg.shadowIntensity / 100) * 0.72);
  const glowAlpha = Math.max(0, (cfg.glowIntensity / 100) * 0.48);

  const cornerRadiusCss =
    cfg.cornerRadius >= 100 ? '9999px' : `${cfg.cornerRadius}px`;
  const thumbRadiusCss =
    cfg.cornerRadius >= 100
      ? '9999px'
      : cfg.cornerRadius >= 12
        ? '10px'
        : '4px';

  const spacingClasses =
    cfg.spacing === 'spacious'
      ? 'px-2.5 sm:px-5 gap-1.5 sm:gap-5'
      : cfg.spacing === 'compact'
        ? 'px-2 sm:px-3 gap-1 sm:gap-2'
        : 'px-2 sm:px-4 gap-1 sm:gap-3.5';

  const maxThumbForHeight = cfg.heightPx < 50 ? 'w-7 h-7' : null;
  const thumbSizeClass =
    maxThumbForHeight ??
    (cfg.artworkSize === 'lg'
      ? 'w-10 h-10 sm:w-11 sm:h-11'
      : cfg.artworkSize === 'sm'
        ? 'w-7 h-7 sm:w-8 sm:h-8'
        : 'w-9 h-9');

  const titleFontClass =
    cfg.typography === 'editorial'
      ? 'font-clock-serif text-sm sm:text-base font-normal tracking-wide'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[11px] sm:text-xs font-medium tracking-tight'
        : 'font-display text-xs sm:text-sm font-medium';

  const subtitleFontClass =
    cfg.typography === 'editorial'
      ? 'text-[10px] uppercase tracking-[0.16em]'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[10px]'
        : 'text-[11px]';

  const isMinimalLine = cfg.preset === 'minimal-line';
  const isCinematicDock = cfg.preset === 'cinematic-dock';

  const containerStyle: React.CSSProperties = {
    borderRadius: cornerRadiusCss,
    ...(isMobileViewport
      ? { minHeight: `${Math.max(48, Math.min(52, cfg.heightPx))}px` }
      : { height: `${cfg.heightPx}px` }),
    ...(embedded && !previewMode
      ? { width: '100%' }
      : { width: `${cfg.widthPct}%`, maxWidth: '100%' }),
    background: isTransparentFloat
      ? 'transparent'
      : isMinimalLine
        ? `rgba(10, 12, 18, ${Math.min(0.68, surfaceAlpha * 0.72)})`
        : isCinematicDock
          ? `linear-gradient(180deg, rgba(255,255,255,${(sheenAlpha * 0.45).toFixed(3)}) 0%, rgba(12, 14, 20, ${surfaceAlpha.toFixed(3)}) 24%, rgba(6, 7, 12, ${Math.min(0.97, surfaceAlpha + 0.08).toFixed(3)}) 100%)`
          : `linear-gradient(180deg, rgba(255,255,255,${(sheenAlpha * 0.6).toFixed(3)}) 0%, rgba(16, 18, 26, ${surfaceAlpha.toFixed(3)}) 32%, rgba(8, 10, 16, ${Math.min(0.96, surfaceAlpha + 0.08).toFixed(3)}) 100%)`,
    backdropFilter: blurPx > 0 ? `blur(${blurPx}px) saturate(145%)` : undefined,
    WebkitBackdropFilter:
      blurPx > 0 ? `blur(${blurPx}px) saturate(145%)` : undefined,
    border: isTransparentFloat
      ? '1px solid transparent'
      : isMinimalLine
        ? '1px solid rgba(255, 255, 255, 0.14)'
        : isCinematicDock
          ? '1px solid rgba(255, 255, 255, 0.12)'
          : '1px solid rgba(255, 255, 255, 0.15)',
    boxShadow: isTransparentFloat
      ? 'none'
      : [
          `inset 0 1px 0 rgba(255, 255, 255, ${sheenAlpha.toFixed(3)})`,
          shadowAlpha > 0.02
            ? `0 ${Math.round(10 + shadowAlpha * 20)}px ${Math.round(24 + shadowAlpha * 34)}px -10px rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`
            : '',
          glowAlpha > 0.02
            ? `0 0 ${Math.round(18 + glowAlpha * 28)}px -10px rgba(${rgb.glow}, ${glowAlpha.toFixed(3)})`
            : '',
        ]
          .filter(Boolean)
          .join(', '),
    textShadow: isTransparentFloat
      ? '0 2px 10px rgba(0, 0, 0, 0.88)'
      : undefined,
  };

  const playBtnRadius =
    cfg.cornerRadius >= 100
      ? 'rounded-full'
      : cfg.cornerRadius <= 6
        ? 'rounded-md'
        : 'rounded-xl';

  const playButtonStyle: React.CSSProperties = isTransparentFloat
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.14)',
        border: '1px solid rgba(255, 255, 255, 0.28)',
        color: '#ffffff',
        boxShadow:
          glowAlpha > 0.05
            ? `0 0 18px rgba(${rgb.glow}, ${(glowAlpha * 0.65).toFixed(2)})`
            : undefined,
      }
    : cfg.buttonStyle === 'outlined'
      ? {
          backgroundColor: 'transparent',
          border: `1.5px solid rgb(${rgb.accent})`,
          color: '#ffffff',
          boxShadow:
            glowAlpha > 0.05
              ? `0 0 16px rgba(${rgb.glow}, ${(glowAlpha * 0.7).toFixed(2)})`
              : undefined,
        }
      : cfg.buttonStyle === 'solid'
        ? {
            backgroundColor: `rgb(${rgb.accent})`,
            color: '#090a0f',
            boxShadow: `0 6px 20px rgba(${rgb.glow}, ${(0.25 + glowAlpha * 0.65).toFixed(2)})`,
          }
        : {
            backgroundColor: `rgb(${rgb.primary})`,
            color: '#ffffff',
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.4), 0 6px 20px rgba(${rgb.glow}, ${(0.25 + glowAlpha * 0.7).toFixed(2)})`,
          };

  const transportWellClass = isTransparentFloat
    ? 'bg-transparent border border-transparent hover:bg-white/[0.04]'
    : cfg.buttonStyle === 'outlined'
      ? 'border border-white/15 bg-black/15'
      : cfg.buttonStyle === 'solid'
        ? 'bg-white/[0.08] border border-white/12'
        : 'vybe-transport-well';

  const iconBtnStyleClass =
    cfg.buttonStyle === 'outlined'
      ? 'border border-transparent hover:border-white/25 hover:bg-white/[0.06]'
      : cfg.buttonStyle === 'solid'
        ? 'hover:bg-white/18'
        : 'hover:bg-white/12';

  const displayTitle = isAdActive
    ? adState.label || t('player.adPlaying')
    : currentTrack?.title ||
      (previewMode ? 'Midnight Horizon' : t('player.readyToPlay'));

  if (isMobileViewport && !previewMode) {
    return <MobileExpandableMiniPlayer />;
  }

  const isWideCapsule = layoutPlan.showInlineModes;
  const isCondensedCapsule = layoutPlan.mode === 'condensed';
  const isCompactCapsule = layoutPlan.mode === 'compact';
  const activeVisualModeMeta =
    VISUAL_MODES.find((m) => m.id === settings.visualMode) ?? VISUAL_MODES[0];
  const queueToggleActive = shouldOverlayQueuePanel
    ? isCompactQueueOpen
    : isQueueOpen && (isMobileViewport || settings.visualMode !== 'lyrics-only');

  return (
    <div
      ref={capsuleRef}
      data-testid="playback-controls-capsule"
      data-bar-preset={cfg.preset}
      data-capsule-tier={capsuleTier}
      data-capsule-layout={layoutPlan.mode}
      style={containerStyle}
      className={`relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center overflow-visible transition-[border-radius,height,background,box-shadow] duration-200 ${spacingClasses} ${
        isCompactCapsule
          ? '!px-2.5 !gap-2'
          : isCondensedCapsule
            ? '!px-3 !gap-2'
            : ''
      } ${
        isTransparentFloat ? 'hover:bg-white/[0.03]' : ''
      } ${cfg.density === 'expanded' ? 'py-1 sm:py-2' : 'py-0.5 sm:py-1'}`}
    >
      {/* Left: Artwork, Track Info, Favorite & Playlist */}
      <div
        data-testid="playback-left-cluster"
        className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 w-full max-w-[320px] justify-self-start overflow-hidden"
      >
        {isAdActive ? (
          <>
            <div
              style={{ borderRadius: thumbRadiusCss }}
              className={`${thumbSizeClass} overflow-hidden shrink-0 ring-1 ring-white/25 shadow-md bg-white/10 flex items-center justify-center`}
            >
              <SpotifyAdArtwork variant="thumb" className="w-full h-full" />
            </div>
            <div
              className={`min-w-0 flex-1 flex flex-col ${
                cfg.infoAlign === 'center'
                  ? 'items-center text-center'
                  : 'items-start text-left'
              }`}
            >
              <p
                data-testid="playback-ad-title"
                className={`block ${titleFontClass} text-white max-w-full w-full truncate`}
              >
                {displayTitle}
              </p>
              <p
                data-testid="playback-ad-subtitle"
                className={`block ${subtitleFontClass} text-zinc-300/80 truncate max-w-full`}
              >
                {artistDisplay}
              </p>
            </div>
          </>
        ) : currentTrack || previewMode ? (
          <>
            <button
              type="button"
              onClick={openAlbumOrDetails}
              style={{ borderRadius: thumbRadiusCss }}
              className={`${thumbSizeClass} overflow-hidden shrink-0 ring-1 ring-white/25 hover:scale-105 transition-transform shadow-md bg-white/10 flex items-center justify-center`}
              aria-label={`Open ${displayTitle}`}
            >
              {currentTrack?.artwork ? (
                <ArtworkImage
                  src={currentTrack.artwork}
                  alt={`${currentTrack.albumTitle} artwork`}
                  className="w-full h-full object-cover"
                />
              ) : isPodcast ? (
                <Radio className="w-4 h-4 text-zinc-300" />
              ) : (
                <Disc3 className="w-4 h-4 text-zinc-300" />
              )}
            </button>

            <div
              className={`min-w-0 flex-1 flex flex-col ${
                cfg.infoAlign === 'center'
                  ? 'items-center text-center'
                  : 'items-start text-left'
              }`}
            >
              <button
                type="button"
                onClick={openAlbumOrDetails}
                className={`block ${titleFontClass} text-white hover:underline underline-offset-2 max-w-full w-full overflow-hidden`}
              >
                <ScrollingTitleMarquee
                  testId="desktop-player-title-marquee"
                  text={displayTitle}
                  reducedMotion={settings.reducedMotion}
                  align={cfg.infoAlign === 'center' ? 'center' : 'left'}
                />
              </button>
              <button
                type="button"
                onClick={openArtist}
                className={`block ${subtitleFontClass} text-zinc-300/80 truncate hover:text-white transition-colors max-w-full`}
              >
                {artistDisplay}
                {!isPodcast && cfg.density === 'expanded' && currentTrack?.albumTitle
                  ? ` · ${currentTrack.albumTitle}`
                  : ''}
                {!previewMode &&
                currentTrack &&
                devicePlaybackState.audioOutputMode === 'spotify-preview'
                  ? ` · ${t('player.previewOnly30s')}`
                  : ''}
              </button>
            </div>

            {currentTrack && (
              <>
                {isPodcast ? (
                  layoutPlan.showInlineFavorite && (
                    <button
                      type="button"
                      data-testid="playback-podcast-bookmark-btn"
                      onClick={toggleEpisodeSaved}
                      aria-pressed={episodeSaved}
                      aria-label={
                        episodeSaved
                          ? t('podcast.savedEpisode')
                          : t('podcast.saveEpisode')
                      }
                      title={
                        episodeSaved
                          ? t('podcast.savedEpisode')
                          : t('podcast.saveEpisode')
                      }
                      className={`inline-flex items-center justify-center p-1.5 rounded-full transition-all shrink-0 hover:-translate-y-0.5 ${
                        episodeSaved
                          ? 'text-amber-300 hover:bg-white/10'
                          : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {episodeSaved ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )
                ) : (
                  <>
                    {layoutPlan.showInlineFavorite && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleFavoriteTrack(currentTrack.id, currentTrack)
                        }
                        aria-label={
                          liked ? t('common.removeFavorite') : t('common.favorite')
                        }
                        className={`inline-flex items-center justify-center p-1.5 rounded-full transition-all shrink-0 hover:-translate-y-0.5 ${
                          liked
                            ? 'text-rose-400 hover:bg-white/10'
                            : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                        />
                      </button>
                    )}

                    {layoutPlan.showInlineAddToPlaylist && (
                      <div className="inline-flex shrink-0">
                        <AddToPlaylistButton
                          trackId={currentTrack.id}
                          trackObj={currentTrack}
                          compact
                        />
                      </div>
                    )}

                    {currentTrack.sourceType !== 'podcast' && (
                      <RatingBadge
                        track={currentTrack}
                        showWhenUnrated={layoutPlan.showInlineAddToPlaylist}
                        compact
                      />
                    )}
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className={`flex items-center gap-2 sm:gap-2.5 min-w-0 group ${
              cfg.infoAlign === 'center' ? 'text-center' : 'text-left'
            }`}
          >
            <div
              style={{ borderRadius: thumbRadiusCss }}
              className={`${thumbSizeClass} bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-zinc-300 group-hover:text-white transition-colors`}
            >
              <Disc3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className={`${titleFontClass} text-zinc-200 group-hover:text-white truncate`}>
                {t('player.readyToPlay')}
              </p>
              <p className={`${subtitleFontClass} text-zinc-400 truncate hidden sm:block`}>
                {t('player.selectTrackHint')}
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Center: Sculpted Transport Well */}
      <div
        ref={centerRef}
        data-testid="playback-transport-well"
        className={`${transportWellClass} ${playBtnRadius} px-1 sm:px-2.5 py-0.5 sm:py-1 flex items-center justify-center shrink-0 justify-self-center ${
          cfg.spacing === 'spacious'
            ? 'gap-0.5 sm:gap-3'
            : cfg.spacing === 'compact'
              ? 'gap-0.5 sm:gap-1.5'
              : 'gap-0.5 sm:gap-2.5'
        }`}
      >
        {isPodcast ? (
          <>
            <button
              type="button"
              data-testid="playback-podcast-speed-btn"
              onClick={cyclePodcastSpeed}
              aria-label={`${t('podcast.speedLabel')}: ${podcastPlaybackSpeed}x`}
              title={`${t('podcast.speedLabel')}: ${podcastPlaybackSpeed}x`}
              className={`${!layoutPlan.showFullTransport ? 'hidden' : 'inline-flex'} items-center justify-center px-2 py-1 rounded-full text-[11px] font-mono-tabular font-semibold transition-all hover:-translate-y-0.5 shrink-0 ${
                Math.abs(podcastPlaybackSpeed - 1) > 0.01
                  ? 'bg-white/16 ring-1 ring-white/20 text-white'
                  : `text-zinc-200/85 hover:text-white ${iconBtnStyleClass}`
              }`}
            >
              {podcastPlaybackSpeed}x
            </button>

            <button
              type="button"
              data-testid="playback-podcast-back15-btn"
              onClick={() => skipBackwardSec(15)}
              disabled={!canPlayOrControl}
              aria-label={t('podcast.skipBack15')}
              title={t('podcast.skipBack15')}
              className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center gap-0.5 rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${iconBtnStyleClass}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="text-[10px] font-mono-tabular font-semibold">15</span>
            </button>

            <button
              type="button"
              data-testid="playback-play-pause-btn"
              onClick={togglePlay}
              disabled={!canPlayOrControl}
              aria-label={isPlaying ? t('common.pause') : t('common.play')}
              className={`relative before:content-[''] before:absolute before:-inset-1 sm:before:hidden ${
                cfg.density === 'expanded' ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-9 h-9 sm:w-9 sm:h-9'
              } ${playBtnRadius} flex items-center justify-center transition-transform active:scale-95 hover:scale-105 disabled:opacity-40 disabled:pointer-events-none shrink-0`}
              style={playButtonStyle}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              data-testid="playback-podcast-fwd30-btn"
              onClick={() => skipForwardSec(30)}
              disabled={!canPlayOrControl}
              aria-label={t('podcast.skipForward30')}
              title={t('podcast.skipForward30')}
              className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center gap-0.5 rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${iconBtnStyleClass}`}
            >
              <span className="text-[10px] font-mono-tabular font-semibold">30</span>
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="playback-podcast-show-btn"
              onClick={openPodcastShow}
              aria-label={t('podcast.openShow')}
              title={t('podcast.openShow')}
              className={`${!layoutPlan.showFullTransport ? 'hidden' : 'inline-flex'} items-center justify-center p-1.5 rounded-full text-zinc-300/80 hover:text-white transition-all hover:-translate-y-0.5 shrink-0 ${iconBtnStyleClass}`}
            >
              <Radio className="w-3.5 h-3.5" />
            </button>

            {(availablePodcastVideoSources.length > 0 ||
              podcastMediaMode === 'video') && (
              <button
                type="button"
                data-testid="playback-podcast-media-toggle"
                onClick={() =>
                  setPodcastMediaMode(
                    podcastMediaMode === 'video' ? 'audio' : 'video'
                  )
                }
                aria-pressed={podcastMediaMode === 'video'}
                aria-label={
                  podcastMediaMode === 'video'
                    ? t('podcast.switchToAudio')
                    : t('podcast.watchVideo')
                }
                title={
                  podcastMediaMode === 'video'
                    ? t('podcast.switchToAudio')
                    : t('podcast.watchVideo')
                }
                className={`${!layoutPlan.showFullTransport ? 'hidden' : 'inline-flex'} items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold transition-all hover:-translate-y-0.5 shrink-0 ${
                  podcastMediaMode === 'video'
                    ? 'bg-white/20 ring-1 ring-white/25 text-white'
                    : `text-zinc-200/85 hover:text-white ${iconBtnStyleClass}`
                }`}
              >
                {podcastVideoResolving && podcastMediaMode === 'video' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Video className="w-3.5 h-3.5" />
                )}
                <span>
                  {podcastMediaMode === 'video'
                    ? t('podcast.modeVideo')
                    : t('podcast.modeAudio')}
                </span>
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleShuffle}
              disabled={isAdActive}
              aria-label={shuffle ? t('player.shuffleOn') : t('player.shuffleOff')}
              title={isAdActive ? t('player.adControlsDisabled') : shuffle ? t('player.shuffleOn') : t('player.shuffleOff')}
              aria-pressed={shuffle}
              data-testid="playback-shuffle-btn"
              className={`${!layoutPlan.showFullTransport ? 'hidden' : 'inline-flex'} relative items-center justify-center p-1.5 rounded-full transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${
                shuffle
                  ? 'bg-white/16 ring-1 ring-white/20'
                  : `text-zinc-300/75 hover:text-white ${iconBtnStyleClass}`
              }`}
              style={shuffle ? { color: `rgb(${rgb.accent})` } : undefined}
            >
              <Shuffle className="w-3.5 h-3.5" />
              {shuffle && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                  style={{ backgroundColor: `rgb(${rgb.accent})` }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={prevTrack}
              disabled={isAdActive || (!canPlayOrControl && !previewMode)}
              aria-label={t('player.previous')}
              title={isAdActive ? t('player.adControlsDisabled') : t('player.previous')}
              className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${iconBtnStyleClass}`}
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              data-testid="playback-play-pause-btn"
              onClick={togglePlay}
              disabled={adPauseBlocked || (!canPlayOrControl && !previewMode)}
              aria-label={isPlaying ? t('common.pause') : t('common.play')}
              className={`relative before:content-[''] before:absolute before:-inset-1 sm:before:hidden ${
                cfg.density === 'expanded' ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-9 h-9 sm:w-9 sm:h-9'
              } ${playBtnRadius} flex items-center justify-center transition-transform active:scale-95 hover:scale-105 disabled:opacity-40 disabled:pointer-events-none shrink-0`}
              style={playButtonStyle}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={nextTrack}
              disabled={isAdActive || (!canPlayOrControl && !previewMode)}
              aria-label={t('player.next')}
              title={isAdActive ? t('player.adControlsDisabled') : t('player.next')}
              className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${iconBtnStyleClass}`}
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              disabled={isAdActive}
              data-testid="playback-repeat-btn"
              data-repeat-mode={repeat}
              aria-label={
                repeat === 'one'
                  ? t('player.repeatOne')
                  : repeat === 'all'
                    ? t('player.repeatAll')
                    : t('player.repeatOff')
              }
              title={
                isAdActive
                  ? t('player.adControlsDisabled')
                  : repeat === 'one'
                    ? t('player.repeatOne')
                    : repeat === 'all'
                      ? t('player.repeatAll')
                      : t('player.repeatOff')
              }
              className={`${!layoutPlan.showFullTransport ? 'hidden' : 'inline-flex'} relative items-center justify-center p-1.5 rounded-full transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none shrink-0 ${
                repeat !== 'off'
                  ? 'bg-white/16 ring-1 ring-white/20'
                  : `text-zinc-300/75 hover:text-white ${iconBtnStyleClass}`
              }`}
              style={repeat !== 'off' ? { color: `rgb(${rgb.accent})` } : undefined}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5" />
              ) : (
                <Repeat className="w-3.5 h-3.5" />
              )}
              {repeat !== 'off' && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                  style={{ backgroundColor: `rgb(${rgb.accent})` }}
                />
              )}
            </button>
          </>
        )}
      </div>

      {/* Right: Mode Selector, Lyrics, Devices, Queue, Volume */}
      <div
        ref={rightRef}
        data-testid="playback-right-cluster"
        className={`flex items-center justify-end justify-self-end min-w-0 shrink-0 ${
          cfg.spacing === 'spacious' && isWideCapsule
            ? 'gap-1.5 sm:gap-2.5'
            : 'gap-1 sm:gap-2'
        }`}
      >
        {isWideCapsule ? (
          <div
            role="group"
            aria-label={t('player.visualModeHeading')}
            className={`flex items-center p-0.5 rounded-full shrink-0 ${
              isTransparentFloat
                ? 'bg-transparent border border-transparent'
                : 'bg-white/[0.07] border border-white/[0.08]'
            }`}
          >
            {VISUAL_MODES.map((mode) => {
              const active = settings.visualMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setVisualMode(mode.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? isTransparentFloat
                        ? 'bg-white/15 text-white border border-white/20'
                        : 'bg-white/20 text-white shadow-sm'
                      : 'text-zinc-300/75 hover:text-white'
                  }`}
                >
                  {t(mode.labelKey)}
                </button>
              );
            })}
          </div>
        ) : (
          <button
            ref={modeBtnRef}
            type="button"
            data-testid="playback-mode-dropdown-btn"
            onClick={() => {
              setConnectOpen(false);
              setMobileMoreOpen(false);
              setModeMenuOpen((v) => !v);
            }}
            aria-label={t('player.visualModeHeading')}
            aria-expanded={modeMenuOpen}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              modeMenuOpen
                ? 'bg-white/20 text-white'
                : isTransparentFloat
                  ? 'bg-white/[0.08] border border-white/15 text-zinc-100 hover:bg-white/15'
                  : 'bg-white/[0.08] border border-white/[0.1] text-zinc-100 hover:bg-white/15'
            }`}
          >
            <Layers className="w-3 h-3 shrink-0 text-zinc-300" />
            {layoutPlan.showModeLabel && (
              <span className="max-w-[92px] truncate">
                {t(activeVisualModeMeta.labelKey)}
              </span>
            )}
            <ChevronUp
              className={`w-3 h-3 shrink-0 transition-transform ${
                modeMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}

        {layoutPlan.showInlineLyricsBtn && (
          <button
            type="button"
            onClick={() =>
              setVisualMode(
                settings.visualMode === 'normal' ? 'canvas-lyrics' : 'normal'
              )
            }
            aria-label={t('player.toggleLyrics')}
            title={t('player.toggleLyrics')}
            className={`inline-flex p-1.5 rounded-full transition-colors shrink-0 ${
              settings.visualMode !== 'normal'
                ? 'bg-white/20 text-white'
                : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <Mic2 className="w-3.5 h-3.5" />
          </button>
        )}

        {layoutPlan.showInlineConnectBtn && (
          <div className="relative block shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !connectOpen;
                setMobileMoreOpen(false);
                setModeMenuOpen(false);
                setConnectOpen(next);
                if (next && !isSpotifyFree) void refreshSpotifyDevices();
              }}
              aria-label={t('player.connectDevices')}
              aria-expanded={connectOpen}
              title={
                activeConnectDevice
                  ? t('player.listeningOn', { device: activeConnectDevice.name })
                  : t('player.connectDevices')
              }
              className={`flex items-center gap-1.5 rounded-full transition-colors shrink-0 ${
                activeConnectDevice && !spotifySdkReady
                  ? layoutPlan.showInlineDeviceName
                    ? 'px-2.5 py-1 bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/30'
                    : 'p-1.5 bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/30'
                  : connectOpen
                    ? 'p-1.5 bg-white/20 text-white'
                    : !spotifyCompatibility.drmSupported && !isSpotifyFree
                      ? 'p-1.5 text-amber-300 hover:bg-white/10'
                      : 'p-1.5 text-zinc-300/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <MonitorSpeaker className="w-3.5 h-3.5 shrink-0" />
              {activeConnectDevice && !spotifySdkReady && layoutPlan.showInlineDeviceName && (
                <span className="max-w-[96px] truncate text-[10px] font-medium">
                  {activeConnectDevice.name}
                </span>
              )}
            </button>

            {connectOpen && (
              <div
                role="dialog"
                aria-label={t('player.connectDevices')}
                className="absolute bottom-full right-0 mb-3 w-72 max-w-[calc(100vw-24px)] rounded-2xl vybe-glass-floating border border-white/15 p-3 shadow-2xl z-50 space-y-2.5 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {t('player.connectDevices')}
                  </span>
                  {!isSpotifyFree && (
                    <button
                      type="button"
                      onClick={() => void refreshSpotifyDevices()}
                      disabled={spotifyDevicesLoading}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] bg-white/10 hover:bg-white/20 text-zinc-200"
                    >
                      <RefreshCw
                        className={`w-2.5 h-2.5 ${
                          spotifyDevicesLoading ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{t('common.refresh')}</span>
                    </button>
                  )}
                </div>

                {isSpotifyFree ? (
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    {t('player.freeConnectNotice')}
                  </p>
                ) : (
                  <>
                    {playbackOwnership.hasOtherActiveOwner &&
                      playbackOwnership.ownerDeviceLabel && (
                        <div className="rounded-xl bg-sky-500/12 border border-sky-400/25 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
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
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void takeOverPlaybackHere();
                              setConnectOpen(false);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 text-[11px] font-semibold text-white transition-colors"
                          >
                            {t('sync.takeOverHere')}
                          </button>
                        </div>
                      )}

                    {!spotifyCompatibility.drmSupported && (
                      <p className="text-[11px] text-amber-200/90 leading-snug">
                        {t('settings.drmFallbackDesc', {
                          browser: spotifyCompatibility.browserName,
                        })}
                      </p>
                    )}

                    {spotifyDevices.length === 0 ? (
                      <p className="text-[11px] text-zinc-400 leading-snug">
                        {t('player.noDevicesFound')}
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto vybe-scroll">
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
                              setConnectOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                              dev.isActive || selectedConnectDeviceId === dev.id
                                ? 'bg-emerald-500/20 text-white border border-emerald-400/35'
                                : 'bg-white/[0.06] hover:bg-white/12 text-zinc-200'
                            }`}
                          >
                            <div className="min-w-0 text-left">
                              <p className="font-medium truncate">{dev.name}</p>
                              <p className="text-[10px] text-zinc-400">
                                {dev.type}
                                {dev.isActive ? ` · ${t('player.deviceActive')}` : ''}
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold text-emerald-300 shrink-0">
                              {currentTrack?.spotifyUri
                                ? t('player.playHere')
                                : t('player.useDevice')}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <a
                  href={currentTrack?.externalUrl || 'https://open.spotify.com/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 w-full px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  <span>{t('common.openInSpotify')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          data-testid="player-queue-btn"
          onClick={() => {
            setMobileMoreOpen(false);
            setModeMenuOpen(false);
            if (shouldOverlayQueuePanel) {
              setIsCompactQueueOpen(!isCompactQueueOpen);
            } else {
              setIsQueueOpen(!isQueueOpen);
            }
          }}
          aria-label={t('player.toggleQueue')}
          aria-pressed={queueToggleActive}
          title={t('player.toggleQueue')}
          className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden flex items-center justify-center w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 rounded-full transition-colors shrink-0 ${
            queueToggleActive
              ? 'bg-white/20 text-white'
              : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          <ListMusic className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>

        {/* Overflow Player Controls Trigger (Compact & Condensed capsule tiers) */}
        {!previewMode && !isWideCapsule && (
          <button
            ref={moreBtnRef}
            type="button"
            data-testid="mobile-player-options-btn"
            onClick={() => {
              setConnectOpen(false);
              setModeMenuOpen(false);
              const next = !mobileMoreOpen;
              setMobileMoreOpen(next);
              if (next && spotifyStatus?.authenticated && !isSpotifyFree) {
                void refreshSpotifyDevices();
              }
            }}
            aria-label={t('player.moreControls')}
            aria-expanded={mobileMoreOpen}
            className={`relative before:content-[''] before:absolute before:-inset-1.5 sm:before:hidden flex items-center justify-center w-8 h-9 sm:w-auto sm:h-auto sm:p-1.5 rounded-full transition-colors shrink-0 ${
              mobileMoreOpen
                ? 'bg-white/20 text-white'
                : 'text-zinc-200/85 hover:text-white hover:bg-white/10'
            }`}
          >
            <MoreHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            {!layoutPlan.showFullTransport && (shuffle || repeat !== 'off') && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 sm:top-0.5 sm:right-0.5 w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: `rgb(${rgb.accent})` }}
              />
            )}
          </button>
        )}

        {/* Inline Mute + Volume Slider (Wide & Condensed capsule tiers) */}
        {layoutPlan.showInlineVolume && (
          <div className="flex items-center gap-1.5 pl-0.5 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? t('player.unmute') : t('player.mute')}
              className="p-1.5 rounded-full text-zinc-200/85 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              {isMuted || activeVol === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            <div
              className={`relative ${
                layoutPlan.useCompactVolumeSlider ? 'w-12' : 'w-16'
              } h-4 flex items-center`}
            >
              <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-white/90"
                  style={{ width: `${Math.round(activeVol * 100)}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={activeVol}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label={t('player.volume')}
                className="vybe-slider absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus:opacity-100"
              />
            </div>
          </div>
        )}
      </div>

      {/* Compact/Condensed Visual Mode Portal Menu */}
      {modeMenuOpen &&
        !previewMode &&
        !isMobileViewport &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={modePopoverRef}
            role="menu"
            aria-label={t('player.visualModeHeading')}
            data-portal-menu="true"
            onClick={(e) => e.stopPropagation()}
            style={
              modeCoords
                ? {
                    position: 'fixed',
                    top: modeCoords.top,
                    left: modeCoords.left,
                    width: modeCoords.width,
                  }
                : {
                    position: 'fixed',
                    bottom: '84px',
                    right: '24px',
                    width: '210px',
                  }
            }
            className="rounded-2xl vybe-glass-strong border border-white/16 p-1.5 z-[130] shadow-2xl space-y-0.5 pointer-events-auto"
          >
            <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {t('player.visualModeHeading')}
            </p>
            {VISUAL_MODES.map((mode) => {
              const active = settings.visualMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setVisualMode(mode.id);
                    setModeMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors text-left ${
                    active
                      ? 'bg-white/18 text-white'
                      : 'text-zinc-200 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{t(mode.labelKey)}</span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}

      {/* Hidden local audio/video picker for Overflow Options */}
      <input
        ref={localMediaInputRef}
        type="file"
        accept="audio/mpeg,.mp3,audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            playLocalMediaFile(file);
            setMobileMoreOpen(false);
          }
          e.target.value = '';
        }}
      />

      {/* Responsive Player Options Portal (Desktop Floating Popover OR Mobile Bottom Sheet) */}
      {mobileMoreOpen &&
        !previewMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={
              isMobileViewport
                ? 'fixed inset-0 z-[125] flex flex-col justify-end'
                : 'fixed inset-0 z-[125] pointer-events-none'
            }
          >
            {isMobileViewport && (
              <div
                onClick={() => setMobileMoreOpen(false)}
                className="absolute inset-0 bg-black/75"
              />
            )}
            <div
              ref={overflowPopoverRef}
              role="dialog"
              aria-label={t('player.moreControls')}
              data-testid="mobile-player-options-sheet"
              data-portal-menu="true"
              onClick={(e) => e.stopPropagation()}
              style={
                isMobileViewport
                  ? undefined
                  : overflowCoords
                    ? {
                        position: 'fixed',
                        top: overflowCoords.top,
                        left: overflowCoords.left,
                        width: overflowCoords.width,
                        maxHeight: overflowCoords.maxHeight,
                      }
                    : {
                        position: 'fixed',
                        bottom: '92px',
                        right: '16px',
                        width: 'min(344px, calc(100vw - 24px))',
                        maxHeight: '72dvh',
                      }
              }
              className={
                isMobileViewport
                  ? 'relative w-full rounded-t-3xl bg-[#0b0d16]/96 backdrop-blur-md border-t border-white/15 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] max-h-[82dvh] overflow-y-auto vybe-scroll space-y-4 shadow-2xl pointer-events-auto'
                  : 'rounded-2xl vybe-glass-strong border border-white/16 p-3.5 overflow-y-auto vybe-scroll space-y-3.5 shadow-2xl pointer-events-auto'
              }
            >
              {/* Sheet Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl overflow-hidden bg-white/10 shrink-0">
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
                        {isPodcast ? (
                          <Radio className="w-5 h-5 text-zinc-400" />
                        ) : (
                          <Disc3 className="w-5 h-5 text-zinc-400" />
                        )}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {displayTitle}
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {artistDisplay || t('player.selectTrackHint')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMoreOpen(false)}
                  aria-label={t('common.close')}
                  className="w-11 h-11 rounded-xl flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Track & Transport Actions */}
              {isPodcast && currentTrack ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={toggleEpisodeSaved}
                      aria-pressed={episodeSaved}
                      className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border text-xs font-medium transition-colors ${
                        episodeSaved
                          ? 'bg-amber-500/20 border-amber-400/35 text-amber-100'
                          : 'bg-white/[0.06] border-white/10 text-zinc-200'
                      }`}
                    >
                      {episodeSaved ? (
                        <BookmarkCheck className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                      <span>
                        {episodeSaved
                          ? t('podcast.savedEpisode')
                          : t('podcast.saveEpisode')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        openPodcastShow();
                      }}
                      className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200 hover:bg-white/12 transition-colors"
                    >
                      <Radio className="w-4 h-4" />
                      <span className="truncate">{t('podcast.openShow')}</span>
                    </button>

                    {(availablePodcastVideoSources.length > 0 ||
                      podcastMediaMode === 'video') && (
                      <button
                        type="button"
                        data-testid="playback-overflow-podcast-video-btn"
                        onClick={() => {
                          setPodcastMediaMode(
                            podcastMediaMode === 'video' ? 'audio' : 'video'
                          );
                          setMobileMoreOpen(false);
                        }}
                        aria-pressed={podcastMediaMode === 'video'}
                        className={`col-span-2 min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border text-xs font-semibold transition-colors ${
                          podcastMediaMode === 'video'
                            ? 'bg-white text-zinc-950 border-white'
                            : 'bg-white/[0.08] border-white/15 text-white hover:bg-white/15'
                        }`}
                      >
                        {podcastVideoResolving && podcastMediaMode === 'video' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Video className="w-4 h-4" />
                        )}
                        <span>
                          {podcastMediaMode === 'video'
                            ? t('podcast.switchToAudio')
                            : t('podcast.watchVideo')}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      {t('podcast.speedLabel')}
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {PODCAST_SPEEDS.map((spd) => {
                        const activeSpd = Math.abs(podcastPlaybackSpeed - spd) < 0.01;
                        return (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPodcastPlaybackSpeed(spd)}
                            aria-pressed={activeSpd}
                            className={`min-h-[38px] rounded-xl text-xs font-mono-tabular font-semibold transition-colors ${
                              activeSpd
                                ? 'bg-white text-zinc-950'
                                : 'bg-white/[0.07] text-zinc-200 border border-white/10 hover:bg-white/[0.12]'
                            }`}
                          >
                            {spd}x
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {!isAdActive && currentTrack && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleFavoriteTrack(currentTrack.id, currentTrack)
                      }
                      className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border text-xs font-medium transition-colors ${
                        liked
                          ? 'bg-rose-500/20 border-rose-400/35 text-rose-200'
                          : 'bg-white/[0.06] border-white/10 text-zinc-200'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400 text-rose-400' : ''}`} />
                      <span>{liked ? t('common.removeFavorite') : t('common.favorite')}</span>
                    </button>
                  )}

                  {!isAdActive && currentTrack && (
                    <div className="min-h-[44px] rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center px-2">
                      <AddToPlaylistButton
                        trackId={currentTrack.id}
                        trackObj={currentTrack}
                      />
                    </div>
                  )}

                  {!isAdActive && currentTrack && !isPodcast && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        openRatingModal(currentTrack);
                      }}
                      className="col-span-2 min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-zinc-100 transition-colors"
                    >
                      <Star className="w-4 h-4 vybe-adaptive-text shrink-0" />
                      <span>
                        {(() => {
                          const existing = getTrackRating(currentTrack);
                          return existing
                            ? `${t('rankings.editRating')} (${existing.score.toFixed(1)})`
                            : t('rankings.rateSong');
                        })()}
                      </span>
                    </button>
                  )}

                  {!isAdActive &&
                    playbackOwnership.hasOtherActiveOwner &&
                    playbackOwnership.ownerDeviceLabel && (
                      <div className="col-span-2 rounded-2xl bg-sky-500/12 border border-sky-400/25 p-2.5 flex items-center justify-between gap-2">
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
                          onClick={() => {
                            void takeOverPlaybackHere();
                            setMobileMoreOpen(false);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 text-[11px] font-semibold text-white shrink-0"
                        >
                          {t('sync.takeOverHere')}
                        </button>
                      </div>
                    )}

                  <button
                    type="button"
                    disabled={isAdActive}
                    onClick={toggleShuffle}
                    aria-pressed={shuffle}
                    style={
                      shuffle
                        ? {
                            color: `rgb(${rgb.accent})`,
                            borderColor: `rgba(${rgb.accent}, 0.42)`,
                            backgroundColor: `rgba(${rgb.accent}, 0.14)`,
                          }
                        : undefined
                    }
                    className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border text-xs font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none ${
                      shuffle
                        ? ''
                        : 'bg-white/[0.06] border-white/10 text-zinc-200'
                    }`}
                  >
                    <Shuffle className="w-4 h-4 shrink-0" />
                    <span className="truncate">{shuffle ? t('player.shuffleOn') : t('player.shuffleOff')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAdActive}
                    onClick={cycleRepeat}
                    style={
                      repeat !== 'off'
                        ? {
                            color: `rgb(${rgb.accent})`,
                            borderColor: `rgba(${rgb.accent}, 0.42)`,
                            backgroundColor: `rgba(${rgb.accent}, 0.14)`,
                          }
                        : undefined
                    }
                    className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border text-xs font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none ${
                      repeat !== 'off'
                        ? ''
                        : 'bg-white/[0.06] border-white/10 text-zinc-200'
                    }`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="w-4 h-4 shrink-0" />
                    ) : (
                      <Repeat className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">
                      {repeat === 'one'
                        ? t('player.repeatOne')
                        : repeat === 'all'
                          ? t('player.repeatAll')
                          : t('player.repeatOff')}
                    </span>
                  </button>
                </div>
              )}

              {/* Visual Mode Switch */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {t('player.visualModeHeading')}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {VISUAL_MODES.map((mode) => {
                    const active = settings.visualMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setVisualMode(mode.id)}
                        aria-pressed={active}
                        className={`min-h-[38px] flex items-center justify-center px-2 py-1.5 rounded-xl text-[11px] font-medium transition-colors truncate ${
                          active
                            ? 'bg-white text-zinc-950 font-semibold'
                            : 'bg-white/[0.07] text-zinc-200 border border-white/10 hover:bg-white/[0.12]'
                        }`}
                      >
                        <span className="truncate">{t(mode.labelKey)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Canvas Background Switch */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {t('canvasBg.title')}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCanvasBackgroundMode('spotify-canvas')}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-2xl text-xs font-medium transition-colors ${
                      currentCanvasBg === 'spotify-canvas'
                        ? 'bg-white text-zinc-950'
                        : 'bg-white/[0.07] text-zinc-200 border border-white/10'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('canvasBg.spotifyCanvas')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasBackgroundMode('reactive')}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-2xl text-xs font-medium transition-colors ${
                      currentCanvasBg === 'reactive'
                        ? 'bg-white text-zinc-950'
                        : 'bg-white/[0.07] text-zinc-200 border border-white/10'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('canvasBg.reactive')}</span>
                  </button>
                </div>
              </div>

              {/* Volume Control */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <span>{t('player.volumeControl')}</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {Math.round(activeVol * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-3 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? t('player.unmute') : t('player.mute')}
                    className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/[0.08] text-white shrink-0"
                  >
                    {isMuted || activeVol === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={activeVol}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label={t('player.volume')}
                    className="flex-1 h-8 accent-white"
                  />
                </div>
              </div>

              {/* Spotify Connect Devices */}
              {!isPodcast && spotifyStatus?.authenticated && (
                <div className="space-y-2 rounded-2xl bg-white/[0.05] border border-white/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <MonitorSpeaker className="w-4 h-4 text-emerald-400" />
                      <span>{t('player.connectDevices')}</span>
                    </span>
                    {!isSpotifyFree && (
                      <button
                        type="button"
                        onClick={() => void refreshSpotifyDevices()}
                        disabled={spotifyDevicesLoading}
                        className="min-h-[34px] flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] bg-white/10 text-zinc-200"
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
                  ) : (
                    <>
                      {!spotifyCompatibility.drmSupported && (
                        <p className="text-[11px] text-amber-200/90 leading-snug">
                          {t('settings.drmFallbackDesc', {
                            browser: spotifyCompatibility.browserName,
                          })}
                        </p>
                      )}

                      {spotifyDevices.length === 0 ? (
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
                                setMobileMoreOpen(false);
                              }}
                              className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors ${
                                dev.isActive || selectedConnectDeviceId === dev.id
                                  ? 'bg-emerald-500/20 text-white border border-emerald-400/35'
                                  : 'bg-white/[0.06] text-zinc-200'
                              }`}
                            >
                              <div className="min-w-0 text-left">
                                <p className="font-medium truncate">{dev.name}</p>
                                <p className="text-[10px] text-zinc-400">
                                  {dev.type}
                                  {dev.isActive ? ` · ${t('player.deviceActive')}` : ''}
                                </p>
                              </div>
                              <span className="text-[11px] font-semibold text-emerald-300 shrink-0">
                                {currentTrack?.spotifyUri
                                  ? t('player.playHere')
                                  : t('player.useDevice')}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Bottom Shortcuts: Upload Local Media & Settings */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => localMediaInputRef.current?.click()}
                  className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200"
                >
                  <Upload className="w-4 h-4" />
                  <span className="truncate">{t('library.uploadLocal')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    navigateTo('settings');
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200"
                >
                  <Settings className="w-4 h-4" />
                  <span className="truncate">{t('nav.settings')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export function PlaybackBar() {
  return (
    <footer className="w-full px-4 sm:px-6 pb-4 pt-1 flex flex-col items-center gap-2 z-30">
      <PlaybackProgressBar />
      <PlaybackControlsCapsule />
    </footer>
  );
}
