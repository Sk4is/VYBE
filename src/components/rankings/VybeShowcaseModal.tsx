import {
  Award,
  Disc3,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { fetchSpotifyAlbum } from '../../services/spotifyProvider';
import type { ComputedAlbumRanking, ShowcaseSpeed, Track } from '../../types/music';
import { playShowcaseCue } from '../../utils/showcaseAudio';
import {
  buildFallbackShowcaseTheme,
  resolveShowcasePaletteTheme,
  type ShowcasePaletteTheme,
} from '../../utils/showcasePalette';
import {
  buildShowcaseAlbumFromSources,
  buildShowcaseTimeline,
  evaluateShowcaseTimeline,
  getShowcaseAlbumHighlights,
  remapElapsedMsForSpeedChange,
  type ShowcaseTrackItem,
} from '../../utils/rankingsExtendedLogic';

interface VybeShowcaseModalProps {
  onShareAlbum?: (album: ComputedAlbumRanking, tracks: ShowcaseTrackItem[]) => void;
}

const SPEED_OPTIONS: ShowcaseSpeed[] = ['fast', 'normal', 'cinematic'];

function formatDurationClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VybeShowcaseModal({ onShareAlbum }: VybeShowcaseModalProps) {
  const {
    showcaseTarget,
    closeShowcase,
    songRatingsMap,
    rankingPreferences,
    updateRankingPreferences,
    activePalette,
    settings,
    spotifyStatus,
    navigateTo,
  } = useVybe();
  const { t, language } = useTranslation();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const tracklistScrollRef = useRef<HTMLDivElement | null>(null);
  const activeTrackRowRef = useRef<HTMLButtonElement | null>(null);

  const [fetchedTracks, setFetchedTracks] = useState<Track[] | undefined>(undefined);
  const [fetchingFullTracks, setFetchingFullTracks] = useState(false);
  const [theme, setTheme] = useState<ShowcasePaletteTheme>(() =>
    buildFallbackShowcaseTheme(activePalette)
  );

  const [speed, setSpeed] = useState<ShowcaseSpeed>(
    rankingPreferences.extended.showcaseSpeed || 'normal'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    rankingPreferences.extended.showcaseSoundEnabled
  );
  const [controlsAlwaysHidden, setControlsAlwaysHidden] = useState<boolean>(
    !rankingPreferences.extended.showcaseShowControls
  );
  const [controlsAwake, setControlsAwake] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const elapsedRef = useRef(0);
  const isPlayingRef = useRef(true);
  const lastCuePhaseRef = useRef<string>('');
  const lastCueTrackSettledRef = useRef<number>(-1);
  const inactivityTimerRef = useRef<number | null>(null);

  const album = showcaseTarget?.album ?? null;
  const reducedMotion = Boolean(settings.reducedMotion);

  // Sync speed/sound defaults when showcase opens
  useEffect(() => {
    if (!showcaseTarget) return;
    const initSpeed =
      showcaseTarget.initialSpeed ||
      rankingPreferences.extended.showcaseSpeed ||
      'normal';
    setSpeed(initSpeed);
    setSoundEnabled(rankingPreferences.extended.showcaseSoundEnabled);
    setControlsAlwaysHidden(!rankingPreferences.extended.showcaseShowControls);
    setControlsAwake(true);
    setIsPlaying(true);
    isPlayingRef.current = true;
    setElapsedMs(0);
    elapsedRef.current = 0;
    lastCuePhaseRef.current = '';
    lastCueTrackSettledRef.current = -1;
    setFetchedTracks(showcaseTarget.fullTracks);
    setTilt({ rx: 0, ry: 0 });
  }, [showcaseTarget]);

  // Fetch full Spotify album tracks in canonical order when launched from Rankings cards
  useEffect(() => {
    if (!album) return;
    if (showcaseTarget?.fullTracks && showcaseTarget.fullTracks.length > 0) {
      return;
    }
    if (!album.spotifyAlbumId || !spotifyStatus?.authenticated) return;

    let cancelled = false;
    setFetchingFullTracks(true);
    fetchSpotifyAlbum(album.spotifyAlbumId)
      .then((detail) => {
        if (cancelled) return;
        if (Array.isArray(detail?.tracks) && detail.tracks.length > 0) {
          setFetchedTracks(detail.tracks);
        }
      })
      .catch(() => {
        // Fallback gracefully to rated tracks already present on ComputedAlbumRanking
      })
      .finally(() => {
        if (!cancelled) setFetchingFullTracks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [album, showcaseTarget?.fullTracks, spotifyStatus?.authenticated]);

  // Extract artwork palette & pre-blurred backdrop once per artwork URL
  useEffect(() => {
    if (!album) return;
    let cancelled = false;
    setTheme(buildFallbackShowcaseTheme(activePalette));
    resolveShowcasePaletteTheme(album.artwork, activePalette).then((resolved) => {
      if (!cancelled) setTheme(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [album?.artwork, activePalette]);

  const showcaseAlbum = useMemo(() => {
    if (!album) return null;
    return buildShowcaseAlbumFromSources({
      computedAlbum: album,
      fullAlbumTracks: fetchedTracks,
      ratingsByKey: songRatingsMap,
    });
  }, [album, fetchedTracks, songRatingsMap]);

  const timeline = useMemo(() => {
    if (!showcaseAlbum) return null;
    return buildShowcaseTimeline(showcaseAlbum.tracks, speed);
  }, [showcaseAlbum, speed]);

  // Keep prev timeline ref so changing speed or receiving full tracklist remaps proportionally
  const prevTimelineRef = useRef(timeline);
  useEffect(() => {
    const prev = prevTimelineRef.current;
    prevTimelineRef.current = timeline;
    if (!prev || !timeline || prev === timeline) return;
    const remapped = remapElapsedMsForSpeedChange(
      prev,
      timeline,
      elapsedRef.current
    );
    elapsedRef.current = remapped;
    setElapsedMs(remapped);
  }, [timeline]);

  const snapshot = useMemo(() => {
    if (!showcaseAlbum || !timeline) return null;
    return evaluateShowcaseTimeline(
      showcaseAlbum,
      timeline,
      elapsedMs,
      reducedMotion
    );
  }, [showcaseAlbum, timeline, elapsedMs, reducedMotion]);

  const highlights = useMemo(() => {
    if (!showcaseAlbum) return { bestTracks: [], lowestTracks: [] };
    return getShowcaseAlbumHighlights(showcaseAlbum.tracks);
  }, [showcaseAlbum]);

  // Centralized requestAnimationFrame clock synchronized with tab visibility & reducedMotion
  useEffect(() => {
    if (!showcaseTarget || !timeline || !isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const delta = Math.min(80, Math.max(0, now - lastTime));
      lastTime = now;

      const nextElapsed = Math.min(
        timeline.totalDurationMs,
        elapsedRef.current + delta
      );
      elapsedRef.current = nextElapsed;
      setElapsedMs(nextElapsed);

      if (nextElapsed >= timeline.totalDurationMs) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [showcaseTarget, timeline, isPlaying]);

  // Subtle Web Audio cues on phase / track settle transitions
  useEffect(() => {
    if (!snapshot || !showcaseAlbum || !isPlaying) return;

    if (snapshot.phase !== lastCuePhaseRef.current) {
      lastCuePhaseRef.current = snapshot.phase;
      if (snapshot.phase === 'intro') {
        playShowcaseCue('intro', soundEnabled);
      } else if (snapshot.phase === 'finale') {
        playShowcaseCue('finale', soundEnabled);
      }
    }

    if (
      snapshot.phase === 'tracks' &&
      snapshot.activeTrackSettled &&
      snapshot.activeTrackIndex >= 0 &&
      lastCueTrackSettledRef.current !== snapshot.activeTrackIndex
    ) {
      lastCueTrackSettledRef.current = snapshot.activeTrackIndex;
      const tr = showcaseAlbum.tracks[snapshot.activeTrackIndex];
      if (tr) {
        if (tr.rated && tr.score !== null) {
          playShowcaseCue('reveal', soundEnabled, tr.score / 10);
        } else {
          playShowcaseCue('unrated', soundEnabled);
        }
      }
    }
  }, [snapshot, showcaseAlbum, isPlaying, soundEnabled]);

  // Auto-scroll growing tracklist smoothly as tracks reveal
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'tracks') return;
    const row = activeTrackRowRef.current;
    if (row) {
      row.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [snapshot?.activeTrackIndex, snapshot?.phase, reducedMotion]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const wakeControls = useCallback(() => {
    setControlsAwake(true);
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
    if (isPlayingRef.current) {
      inactivityTimerRef.current = window.setTimeout(() => {
        setControlsAwake(false);
      }, 3400);
    }
  }, []);

  useEffect(() => {
    if (!showcaseTarget) return;
    wakeControls();
    return () => {
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
      }
    };
  }, [showcaseTarget, isPlaying, snapshot?.phase, wakeControls]);

  const handleTogglePlay = useCallback(() => {
    if (!timeline) return;
    wakeControls();
    if (elapsedRef.current >= timeline.totalDurationMs) {
      elapsedRef.current = 0;
      setElapsedMs(0);
      lastCuePhaseRef.current = '';
      lastCueTrackSettledRef.current = -1;
      isPlayingRef.current = true;
      setIsPlaying(true);
      return;
    }
    const next = !isPlayingRef.current;
    isPlayingRef.current = next;
    setIsPlaying(next);
  }, [timeline, wakeControls]);

  const handleRestart = useCallback(() => {
    wakeControls();
    elapsedRef.current = 0;
    setElapsedMs(0);
    lastCuePhaseRef.current = '';
    lastCueTrackSettledRef.current = -1;
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, [wakeControls]);

  const jumpToTrackIndex = useCallback(
    (idx: number) => {
      if (!timeline) return;
      wakeControls();
      if (idx < 0) {
        elapsedRef.current = 0;
        setElapsedMs(0);
        lastCueTrackSettledRef.current = -1;
        return;
      }
      if (idx >= timeline.segments.length) {
        elapsedRef.current = timeline.finaleStartMs;
        setElapsedMs(timeline.finaleStartMs);
        return;
      }
      const seg = timeline.segments[idx];
      elapsedRef.current = seg.startMs;
      setElapsedMs(seg.startMs);
      lastCueTrackSettledRef.current = idx - 1;
    },
    [timeline, wakeControls]
  );

  const handlePrevTrack = useCallback(() => {
    if (!snapshot || !timeline) return;
    if (snapshot.phase === 'intro') {
      jumpToTrackIndex(-1);
    } else if (snapshot.phase === 'finale') {
      jumpToTrackIndex(Math.max(0, timeline.segments.length - 1));
    } else if (snapshot.activeTrackIndex > 0) {
      jumpToTrackIndex(snapshot.activeTrackIndex - 1);
    } else {
      jumpToTrackIndex(-1);
    }
  }, [snapshot, timeline, jumpToTrackIndex]);

  const handleNextTrack = useCallback(() => {
    if (!snapshot || !timeline) return;
    if (snapshot.phase === 'intro') {
      if (timeline.segments.length > 0) {
        jumpToTrackIndex(0);
      } else {
        jumpToTrackIndex(0);
      }
    } else if (snapshot.phase === 'tracks') {
      if (snapshot.activeTrackIndex + 1 < timeline.segments.length) {
        jumpToTrackIndex(snapshot.activeTrackIndex + 1);
      } else {
        elapsedRef.current = timeline.finaleStartMs;
        setElapsedMs(timeline.finaleStartMs);
      }
    }
  }, [snapshot, timeline, jumpToTrackIndex]);

  const handleChangeSpeed = useCallback(
    (nextSpeed: ShowcaseSpeed) => {
      wakeControls();
      setSpeed(nextSpeed);
      void updateRankingPreferences({
        extended: {
          ...rankingPreferences.extended,
          showcaseSpeed: nextSpeed,
        },
      });
    },
    [rankingPreferences.extended, updateRankingPreferences, wakeControls]
  );

  const handleToggleSound = useCallback(() => {
    wakeControls();
    const next = !soundEnabled;
    setSoundEnabled(next);
    void updateRankingPreferences({
      extended: {
        ...rankingPreferences.extended,
        showcaseSoundEnabled: next,
      },
    });
  }, [soundEnabled, rankingPreferences.extended, updateRankingPreferences, wakeControls]);

  const handleToggleControlsVisibility = useCallback(() => {
    const nextHidden = !controlsAlwaysHidden;
    setControlsAlwaysHidden(nextHidden);
    if (!nextHidden) wakeControls();
    void updateRankingPreferences({
      extended: {
        ...rankingPreferences.extended,
        showcaseShowControls: !nextHidden,
      },
    });
  }, [controlsAlwaysHidden, rankingPreferences.extended, updateRankingPreferences, wakeControls]);

  const supportsFullscreen =
    typeof document !== 'undefined' &&
    Boolean(document.documentElement.requestFullscreen);

  const handleToggleFullscreen = useCallback(async () => {
    wakeControls();
    if (!supportsFullscreen) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      }
    } catch {
      // Optional fullscreen API rejected
    }
  }, [supportsFullscreen, wakeControls]);

  const handleExit = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }
    closeShowcase();
  }, [closeShowcase]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!showcaseTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void handleExit();
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextTrack();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showcaseTarget,
    handleExit,
    handleTogglePlay,
    handleNextTrack,
    handlePrevTrack,
  ]);

  if (!showcaseTarget || !showcaseAlbum || !timeline || !snapshot) return null;

  const isProvisional = showcaseAlbum.status === 'provisional';
  const totalCount =
    showcaseAlbum.totalTracks ?? showcaseAlbum.tracks.length ?? 0;
  const statusCopy = isProvisional
    ? t('rankings.showcaseProvisionalStatus', {
        rated: showcaseAlbum.ratedTracksCount,
        total: totalCount,
      })
    : t('rankings.showcaseCompletedStatus', {
        rated: showcaseAlbum.ratedTracksCount,
        total: totalCount,
      });

  const controlsVisible =
    !controlsAlwaysHidden &&
    (snapshot.phase === 'finale' || !isPlaying || controlsAwake);

  const activeTrack =
    snapshot.activeTrackIndex >= 0
      ? showcaseAlbum.tracks[snapshot.activeTrackIndex] ?? null
      : null;

  const revealedCount = Math.max(
    0,
    Math.min(showcaseAlbum.tracks.length, snapshot.revealedTrackCount)
  );
  const revealedTracks = showcaseAlbum.tracks.slice(0, revealedCount);

  return createPortal(
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${t('rankings.showcaseEyebrow')} — ${showcaseAlbum.title}`}
      onMouseMove={wakeControls}
      onTouchStart={wakeControls}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        wakeControls();
      }}
      className="fixed inset-0 z-[220] overflow-hidden bg-[#05060b] text-white select-none flex flex-col"
    >
      {/* Dynamic Cached Pre-Blurred Artwork Backdrop & Soft GPU Ambient Blooms */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none overflow-hidden"
        style={{ backgroundColor: theme.deepHex }}
      >
        {theme.blurredArtworkUrl && (
          <img
            src={theme.blurredArtworkUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-80 transition-transform duration-[2600ms] ease-out"
            style={{
              transform: reducedMotion
                ? 'scale(1.14)'
                : snapshot.phase === 'intro'
                  ? 'scale(1.18) translate3d(0, -1%, 0)'
                  : snapshot.phase === 'finale'
                    ? 'scale(1.22) translate3d(0, 1%, 0)'
                    : 'scale(1.15) translate3d(-1%, 0, 0)',
              willChange: 'transform',
            }}
          />
        )}

        {/* Primary & Accent Ambient Light Blooms */}
        <div
          className="absolute -top-[18%] -left-[12%] w-[64vw] h-[64vw] max-w-[780px] max-h-[780px] rounded-full opacity-55 transition-transform duration-[3200ms] ease-out"
          style={{
            background: `radial-gradient(circle, ${theme.glowRgba} 0%, ${theme.softGlowRgba} 46%, transparent 72%)`,
            transform: reducedMotion
              ? 'none'
              : `translate3d(${snapshot.phase === 'finale' ? '8%' : '0%'}, ${
                  snapshot.phase === 'tracks' ? '4%' : '0%'
                }, 0)`,
          }}
        />
        <div
          className="absolute -bottom-[22%] -right-[10%] w-[58vw] h-[58vw] max-w-[720px] max-h-[720px] rounded-full opacity-45 transition-transform duration-[3400ms] ease-out"
          style={{
            background: `radial-gradient(circle, ${theme.primaryHex}66 0%, transparent 70%)`,
            transform: reducedMotion
              ? 'none'
              : `translate3d(${snapshot.phase === 'tracks' ? '-5%' : '0%'}, 0, 0)`,
          }}
        />

        {/* Editorial Contrast Scrim */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,6,11,0.52) 0%, rgba(5,6,11,0.68) 48%, rgba(4,5,9,0.92) 100%)',
          }}
        />
      </div>

      {/* Top Stage Chrome Bar */}
      <header
        className={`relative z-20 shrink-0 px-4 sm:px-8 pt-[max(0.85rem,env(safe-area-inset-top,0px))] pb-2 flex items-center justify-between gap-3 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-200/90"
          >
            <Sparkles className="w-3.5 h-3.5" style={{ color: theme.accentHex }} />
            <span>{t('rankings.showcaseEyebrow')}</span>
          </span>
          {fetchingFullTracks && (
            <span className="hidden sm:inline text-[11px] text-zinc-400 truncate">
              · {t('rankings.showcaseFetchingTracks')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={
              soundEnabled
                ? t('rankings.showcaseSoundOn')
                : t('rankings.showcaseSoundOff')
            }
            title={
              soundEnabled
                ? t('rankings.showcaseSoundOn')
                : t('rankings.showcaseSoundOff')
            }
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-200 transition-colors"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-zinc-400" />
            )}
          </button>

          {supportsFullscreen && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label={
                isBrowserFullscreen
                  ? t('rankings.showcaseExitFullscreen')
                  : t('rankings.showcaseFullscreen')
              }
              title={
                isBrowserFullscreen
                  ? t('rankings.showcaseExitFullscreen')
                  : t('rankings.showcaseFullscreen')
              }
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-200 transition-colors"
            >
              {isBrowserFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleControlsVisibility}
            aria-label={t('rankings.showcaseHideControls')}
            title={t('rankings.showcaseHideControls')}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-200 transition-colors"
          >
            <EyeOff className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleExit()}
            aria-label={t('rankings.showcaseExit')}
            className="min-h-[40px] flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.2] border border-white/15 text-xs font-semibold text-white transition-colors"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t('rankings.showcaseExit')}</span>
          </button>
        </div>
      </header>

      {/* Restore controls button when explicitly hidden */}
      {controlsAlwaysHidden && (
        <button
          type="button"
          onClick={handleToggleControlsVisibility}
          aria-label={t('rankings.showcaseShowControls')}
          className="fixed top-[max(0.85rem,env(safe-area-inset-top,0px))] right-4 z-30 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-black/45 hover:bg-black/70 border border-white/15 text-zinc-200 transition-opacity opacity-50 hover:opacity-100"
        >
          <Eye className="w-4 h-4" />
        </button>
      )}

      {/* Main Presentation Stage */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-4 sm:px-8 py-2 overflow-hidden">
        {/* PHASE 1: CINEMATIC INTRO */}
        {snapshot.phase === 'intro' && (
          <div className="w-full max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-center gap-6 sm:gap-10 py-4">
            <div
              onMouseMove={(e) => {
                if (reducedMotion) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = (e.clientX - rect.left) / rect.width - 0.5;
                const ny = (e.clientY - rect.top) / rect.height - 0.5;
                setTilt({ rx: -ny * 10, ry: nx * 12 });
              }}
              onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
              className="relative shrink-0"
              style={{ perspective: '1100px' }}
            >
              <div
                aria-hidden="true"
                className="absolute -inset-6 rounded-[36px] blur-2xl opacity-65 transition-opacity duration-700"
                style={{ background: theme.glowRgba }}
              />
              <div
                className="relative w-48 h-48 sm:w-64 sm:h-64 md:w-72 md:h-72 rounded-3xl overflow-hidden border border-white/20 shadow-[0_28px_80px_rgba(0,0,0,0.65)] bg-zinc-900 transition-transform duration-500 ease-out"
                style={{
                  transform: reducedMotion
                    ? 'none'
                    : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${
                        0.92 + Math.min(1, snapshot.introProgress * 1.4) * 0.08
                      })`,
                }}
              >
                {showcaseAlbum.artwork ? (
                  <img
                    src={showcaseAlbum.artwork}
                    alt={showcaseAlbum.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-500">
                    <Disc3 className="w-16 h-16" />
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 max-w-lg text-center md:text-left space-y-3 sm:space-y-4">
              {showcaseAlbum.releaseYear && (
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-300/85 font-mono-tabular">
                  {showcaseAlbum.releaseYear}
                  {showcaseAlbum.editionLabel ? ` · ${showcaseAlbum.editionLabel}` : ''}
                </p>
              )}

              <h1 className="text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight text-white leading-[1.08] font-[family-name:var(--font-display)]">
                {showcaseAlbum.title}
              </h1>

              <p className="text-base sm:text-xl text-zinc-200 font-medium">
                {showcaseAlbum.artistName}
              </p>

              {/* Animated 0.00 -> Exact Album Average Counter */}
              <div className="pt-2 flex flex-col sm:flex-row items-center md:items-baseline gap-3 justify-center md:justify-start">
                <span
                  className="text-5xl sm:text-6xl font-extrabold tracking-tight font-mono-tabular"
                  style={{
                    color: showcaseAlbum.category?.accentHex || theme.accentHex,
                    textShadow: `0 0 32px ${theme.glowRgba}`,
                  }}
                >
                  {snapshot.introCounterValue}
                </span>
                <div className="flex flex-col items-center md:items-start gap-1">
                  {showcaseAlbum.category && (
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg border ${showcaseAlbum.category.badgeBgClass} ${showcaseAlbum.category.badgeTextClass} ${showcaseAlbum.category.badgeBorderClass}`}
                    >
                      {language === 'es'
                        ? showcaseAlbum.category.labelEs
                        : showcaseAlbum.category.labelEn}
                    </span>
                  )}
                  <span className="text-xs text-zinc-300">{statusCopy}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PHASE 2: TRACK-BY-TRACK REVEAL + GROWING TRACKLIST */}
        {snapshot.phase === 'tracks' && activeTrack && (
          <div className="w-full max-w-5xl mx-auto h-full flex flex-col gap-3 sm:gap-4 py-1 min-h-0">
            {/* Compact Stable Album Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-black/40 backdrop-blur-xl border border-white/12">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0">
                  {showcaseAlbum.artwork ? (
                    <img
                      src={showcaseAlbum.artwork}
                      alt={showcaseAlbum.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-500">
                      <Disc3 className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {showcaseAlbum.title}
                  </p>
                  <p className="text-xs text-zinc-300 truncate">
                    {showcaseAlbum.artistName} · {statusCopy}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                    {t('rankings.albumAvgLabel')}
                  </p>
                  <p
                    className="text-lg font-extrabold font-mono-tabular leading-tight"
                    style={{
                      color: showcaseAlbum.category?.accentHex || '#fff',
                    }}
                  >
                    {showcaseAlbum.formattedAverage ?? '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Split Presentation Grid: Spotlight Card + Growing Canonical Tracklist */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-3 sm:gap-5 overflow-hidden">
              {/* Spotlight Track Reveal Card */}
              <div className="shrink-0 lg:shrink lg:h-full flex flex-col justify-center rounded-3xl bg-black/45 backdrop-blur-2xl border border-white/14 p-5 sm:p-7 relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none transition-opacity duration-300"
                  style={{
                    opacity: snapshot.activeTrackSettled ? 0.28 : 0.12,
                    background: activeTrack.category
                      ? `radial-gradient(circle at 80% 30%, ${activeTrack.category.accentHex}44 0%, transparent 64%)`
                      : `radial-gradient(circle at 80% 30%, ${theme.softGlowRgba} 0%, transparent 64%)`,
                  }}
                />

                <div className="relative z-10 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300 font-mono-tabular">
                      {t('rankings.showcaseTrackCount', {
                        current: snapshot.activeTrackIndex + 1,
                        total: showcaseAlbum.tracks.length,
                      })}
                    </span>
                    {activeTrack.durationSec > 0 && (
                      <span className="text-xs text-zinc-400 font-mono-tabular">
                        {formatDurationClock(activeTrack.durationSec)}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline gap-2.5">
                      <span className="text-lg sm:text-xl font-bold text-zinc-400 font-mono-tabular">
                        {String(activeTrack.trackNumber).padStart(2, '0')}
                      </span>
                      <h2 className="text-xl sm:text-3xl font-bold text-white leading-tight font-[family-name:var(--font-display)] line-clamp-2">
                        {activeTrack.title}
                      </h2>
                    </div>
                    {activeTrack.artistName &&
                      activeTrack.artistName !== showcaseAlbum.artistName && (
                        <p className="text-sm text-zinc-300 pl-8">
                          {activeTrack.artistName}
                        </p>
                      )}
                  </div>

                  {/* Animated Score Reveal or Neutral Unrated State */}
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-4">
                    {activeTrack.rated && activeTrack.category ? (
                      <>
                        <div className="flex items-baseline gap-3">
                          <span
                            className={`text-4xl sm:text-5xl font-extrabold font-mono-tabular transition-transform duration-200 ${
                              snapshot.activeTrackSettled ? 'scale-105' : 'scale-100'
                            }`}
                            style={{ color: activeTrack.category.accentHex }}
                          >
                            {snapshot.activeTrackScoreDisplay ?? '0.0'}
                          </span>
                          <span className="text-sm text-zinc-400 font-mono-tabular">
                            / 10
                          </span>
                        </div>
                        <span
                          className={`text-xs font-semibold px-3 py-1 rounded-xl border transition-opacity duration-300 ${
                            snapshot.activeTrackSettled ? 'opacity-100' : 'opacity-65'
                          } ${activeTrack.category.badgeBgClass} ${
                            activeTrack.category.badgeTextClass
                          } ${activeTrack.category.badgeBorderClass}`}
                        >
                          {language === 'es'
                            ? activeTrack.category.labelEs
                            : activeTrack.category.labelEn}
                        </span>
                      </>
                    ) : (
                      <div className="flex items-center justify-between w-full py-1">
                        <span className="text-xl sm:text-2xl font-semibold text-zinc-400">
                          {t('rankings.showcaseUnrated')}
                        </span>
                        <span className="text-xs px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-zinc-400">
                          — / 10
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Track Progress Line */}
                  <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-75"
                      style={{
                        width: `${Math.round(snapshot.activeTrackProgress * 100)}%`,
                        backgroundColor:
                          activeTrack.category?.accentHex || theme.accentHex,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Growing Tracklist (Strictly Original Album Tracklist Order) */}
              <div className="flex-1 min-h-0 flex flex-col rounded-3xl bg-black/38 backdrop-blur-xl border border-white/12 overflow-hidden">
                <div className="shrink-0 px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">
                  <span>
                    {showcaseAlbum.tracks.length} {t('rankings.tabSongs')}
                  </span>
                  <span className="font-mono-tabular">
                    {revealedTracks.length}/{showcaseAlbum.tracks.length}
                  </span>
                </div>

                <div
                  ref={tracklistScrollRef}
                  className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-1"
                >
                  {showcaseAlbum.tracks.map((tr, idx) => {
                    const isActive = idx === snapshot.activeTrackIndex;
                    const isRevealed = idx < revealedCount || isActive;
                    if (!isRevealed) return null;
                    const showFinalScore = idx < revealedCount || snapshot.activeTrackSettled;

                    return (
                      <button
                        key={tr.canonicalTrackKey}
                        ref={isActive ? activeTrackRowRef : undefined}
                        type="button"
                        onClick={() => jumpToTrackIndex(idx)}
                        className={`w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                          isActive
                            ? 'bg-white/[0.12] border-white/25 text-white'
                            : 'bg-white/[0.03] hover:bg-white/[0.07] border-transparent text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 text-xs font-mono-tabular text-zinc-400 shrink-0">
                            {String(tr.trackNumber).padStart(2, '0')}
                          </span>
                          <span className="text-xs sm:text-sm font-medium truncate">
                            {tr.title}
                          </span>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          {tr.rated && tr.score !== null && tr.category ? (
                            <span
                              className={`min-w-[44px] text-center text-xs font-bold font-mono-tabular px-2 py-0.5 rounded-lg border ${
                                tr.category.badgeBgClass
                              } ${tr.category.badgeTextClass} ${tr.category.badgeBorderClass}`}
                            >
                              {showFinalScore
                                ? tr.score.toFixed(1)
                                : snapshot.activeTrackScoreDisplay ?? '0.0'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400 px-2 py-0.5 rounded-lg bg-white/[0.05]">
                              {t('rankings.showcaseUnrated')}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PHASE 3: CINEMATIC FINALE */}
        {snapshot.phase === 'finale' && (
          <div className="w-full max-w-4xl mx-auto overflow-y-auto max-h-full py-2 px-1">
            <div className="rounded-3xl bg-black/50 backdrop-blur-2xl border border-white/15 p-5 sm:p-8 shadow-2xl space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-7">
                <div className="relative shrink-0">
                  <div
                    aria-hidden="true"
                    className="absolute -inset-4 rounded-3xl blur-xl opacity-70"
                    style={{ background: theme.glowRgba }}
                  />
                  <div className="relative w-32 h-32 sm:w-40 sm:h-40 rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900">
                    {showcaseAlbum.artwork ? (
                      <img
                        src={showcaseAlbum.artwork}
                        alt={showcaseAlbum.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-500">
                        <Disc3 className="w-12 h-12" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-300">
                    {statusCopy}
                  </p>
                  <h2 className="text-2xl sm:text-4xl font-bold text-white leading-tight font-[family-name:var(--font-display)]">
                    {showcaseAlbum.title}
                  </h2>
                  <p className="text-sm sm:text-lg text-zinc-300">
                    {showcaseAlbum.artistName}
                    {showcaseAlbum.releaseYear ? ` · ${showcaseAlbum.releaseYear}` : ''}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                    <span
                      className="text-4xl sm:text-5xl font-extrabold font-mono-tabular"
                      style={{
                        color:
                          showcaseAlbum.category?.accentHex || theme.accentHex,
                      }}
                    >
                      {showcaseAlbum.formattedAverage ?? '—'}
                    </span>
                    {showcaseAlbum.category && (
                      <span
                        className={`text-xs font-semibold px-3 py-1 rounded-xl border ${showcaseAlbum.category.badgeBgClass} ${showcaseAlbum.category.badgeTextClass} ${showcaseAlbum.category.badgeBorderClass}`}
                      >
                        {language === 'es'
                          ? showcaseAlbum.category.labelEs
                          : showcaseAlbum.category.labelEn}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Highest & Lowest Rated Tracks (Ties Preserved) */}
              {(highlights.bestTracks.length > 0 ||
                highlights.lowestTracks.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {highlights.bestTracks.length > 0 && (
                    <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-emerald-300 font-semibold">
                        <span className="flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5" />
                          <span>{t('rankings.showcaseBestTrack')}</span>
                        </span>
                        <span className="font-mono-tabular">
                          {highlights.bestTracks[0].score?.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-white line-clamp-2">
                        {highlights.bestTracks.map((b) => b.title).join(' · ')}
                      </p>
                    </div>
                  )}

                  {highlights.lowestTracks.length > 0 && (
                    <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-300 font-semibold">
                        <span className="flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t('rankings.showcaseLowestTrack')}</span>
                        </span>
                        <span className="font-mono-tabular">
                          {highlights.lowestTracks[0].score?.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-zinc-200 line-clamp-2">
                        {highlights.lowestTracks.map((l) => l.title).join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Finale Actions */}
              <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2.5 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="min-h-[42px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('rankings.showcaseReplay')}</span>
                  </button>

                  {onShareAlbum && album && (
                    <button
                      type="button"
                      onClick={() => onShareAlbum(album, showcaseAlbum.tracks)}
                      className="min-h-[42px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{t('rankings.showcaseShare')}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void handleExit();
                      navigateTo('rankings');
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-zinc-100 transition-colors"
                  >
                    {t('rankings.showcaseViewRankings')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExit()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-xs font-medium text-zinc-300 transition-colors"
                  >
                    {t('common.close')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Transport & Speed Controls */}
      <footer
        className={`relative z-20 shrink-0 px-4 sm:px-8 pb-[max(0.85rem,env(safe-area-inset-bottom,0px))] pt-2 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="max-w-3xl mx-auto rounded-2xl bg-black/55 backdrop-blur-2xl border border-white/14 px-3.5 py-2.5 space-y-2.5 shadow-2xl">
          {/* Global Presentation Timeline Progress */}
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${Math.round(snapshot.progress * 100)}%`,
                backgroundColor: theme.accentHex,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Transport Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevTrack}
                aria-label={t('rankings.showcasePrevTrack')}
                title={t('rankings.showcasePrevTrack')}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] text-zinc-200 transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={
                  isPlaying
                    ? t('rankings.showcasePause')
                    : t('rankings.showcasePlay')
                }
                className="min-h-[40px] flex items-center gap-1.5 px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>{t('rankings.showcasePause')}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>{t('rankings.showcasePlay')}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNextTrack}
                aria-label={t('rankings.showcaseNextTrack')}
                title={t('rankings.showcaseNextTrack')}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] text-zinc-200 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label={t('rankings.showcaseRestart')}
                title={t('rankings.showcaseRestart')}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/[0.07] hover:bg-white/[0.15] text-zinc-200 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Speed Selector */}
            <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1 border border-white/10">
              {SPEED_OPTIONS.map((sp) => {
                const active = speed === sp;
                const labelKey =
                  sp === 'fast'
                    ? 'rankings.showcaseSpeedFast'
                    : sp === 'cinematic'
                      ? 'rankings.showcaseSpeedCinematic'
                      : 'rankings.showcaseSpeedNormal';
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => handleChangeSpeed(sp)}
                    aria-pressed={active}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {t(labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </footer>
    </div>,
    document.body
  );
}
