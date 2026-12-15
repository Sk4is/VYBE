import {
  Award,
  Disc3,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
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
import type { ComputedAlbumRanking, Track } from '../../types/music';
import {
  buildShowcaseAlbumFromSources,
  evaluateUnifiedShowcaseReveal,
  getShowcaseAlbumHighlights,
  UNIFIED_SHOWCASE_DURATION_MS,
  type ShowcaseTrackItem,
} from '../../utils/rankingsExtendedLogic';
import { getRatingCategoryLabel } from '../../utils/rankingsLogic';
import { getRatingColorSpec } from '../../utils/ratingColors';
import { playShowcaseCue } from '../../utils/showcaseAudio';
import {
  buildFallbackShowcaseTheme,
  resolveShowcasePaletteTheme,
  type ShowcasePaletteTheme,
} from '../../utils/showcasePalette';
import {
  CircularAlbumScore,
  CompactScorePill,
  RatingScaleBar,
} from './RatingVisuals';

interface VybeShowcaseModalProps {
  onShareAlbum?: (album: ComputedAlbumRanking, tracks: ShowcaseTrackItem[]) => void;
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
  const [fetchedTracks, setFetchedTracks] = useState<Track[] | undefined>(
    undefined
  );
  const [fetchingFullTracks, setFetchingFullTracks] = useState(false);
  const [theme, setTheme] = useState<ShowcasePaletteTheme>(() =>
    buildFallbackShowcaseTheme(activePalette)
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    rankingPreferences.extended.showcaseSoundEnabled
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  const finaleCuePlayedRef = useRef(false);
  const introCuePlayedRef = useRef(false);

  const album = showcaseTarget?.album ?? null;
  const reducedMotion = Boolean(settings.reducedMotion);

  // Initialize state when showcase opens
  useEffect(() => {
    if (!showcaseTarget) return;
    setSoundEnabled(rankingPreferences.extended.showcaseSoundEnabled);
    setFetchedTracks(showcaseTarget.fullTracks);
    setElapsedMs(reducedMotion ? UNIFIED_SHOWCASE_DURATION_MS : 0);
    introCuePlayedRef.current = false;
    finaleCuePlayedRef.current = false;
    setReplayNonce((n) => n + 1);
  }, [
    showcaseTarget,
    rankingPreferences.extended.showcaseSoundEnabled,
    reducedMotion,
  ]);

  // Fetch full Spotify album tracks in canonical order when launched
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
        // Fallback gracefully to rated tracks already on ComputedAlbumRanking
      })
      .finally(() => {
        if (!cancelled) setFetchingFullTracks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [album, showcaseTarget?.fullTracks, spotifyStatus?.authenticated]);

  // Artwork palette theme
  useEffect(() => {
    if (!album) return;
    let cancelled = false;
    setTheme(buildFallbackShowcaseTheme(activePalette));
    resolveShowcasePaletteTheme(album.artwork, activePalette).then(
      (resolved) => {
        if (!cancelled) setTheme(resolved);
      }
    );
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

  // Fast (~1.95s) unified reveal rAF clock
  useEffect(() => {
    if (!showcaseTarget || !showcaseAlbum) return;
    if (reducedMotion) {
      setElapsedMs(UNIFIED_SHOWCASE_DURATION_MS);
      return;
    }

    setElapsedMs(0);
    introCuePlayedRef.current = false;
    finaleCuePlayedRef.current = false;

    let rafId = 0;
    let startTs: number | null = null;

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (startTs === null) startTs = now;
      const next = Math.min(UNIFIED_SHOWCASE_DURATION_MS, now - startTs);
      setElapsedMs(next);
      if (next < UNIFIED_SHOWCASE_DURATION_MS) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [showcaseTarget, showcaseAlbum?.canonicalAlbumKey, replayNonce, reducedMotion]);

  const snapshot = useMemo(() => {
    if (!showcaseAlbum) return null;
    return evaluateUnifiedShowcaseReveal(
      showcaseAlbum,
      elapsedMs,
      reducedMotion
    );
  }, [showcaseAlbum, elapsedMs, reducedMotion]);

  // Subtle audio cues on intro & score settle
  useEffect(() => {
    if (!showcaseTarget || !snapshot || !soundEnabled) return;
    if (!introCuePlayedRef.current && snapshot.elapsedMs >= 40) {
      introCuePlayedRef.current = true;
      playShowcaseCue('intro', true);
    }
    if (!finaleCuePlayedRef.current && snapshot.scoreProgress >= 0.99) {
      finaleCuePlayedRef.current = true;
      playShowcaseCue('finale', true);
    }
  }, [showcaseTarget, snapshot, soundEnabled]);

  useEffect(() => {
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleReplay = useCallback(() => {
    if (reducedMotion) {
      setElapsedMs(UNIFIED_SHOWCASE_DURATION_MS);
      return;
    }
    setReplayNonce((n) => n + 1);
  }, [reducedMotion]);

  const handleToggleSound = useCallback(() => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    void updateRankingPreferences({
      extended: {
        ...rankingPreferences.extended,
        showcaseSoundEnabled: next,
      },
    });
  }, [soundEnabled, rankingPreferences.extended, updateRankingPreferences]);

  const supportsFullscreen =
    typeof document !== 'undefined' &&
    Boolean(document.documentElement.requestFullscreen);

  const handleToggleFullscreen = useCallback(async () => {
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
  }, [supportsFullscreen]);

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

  useEffect(() => {
    if (!showcaseTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void handleExit();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleReplay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showcaseTarget, handleExit, handleReplay]);

  const highlights = useMemo(() => {
    if (!showcaseAlbum) return { bestTracks: [], lowestTracks: [] };
    return getShowcaseAlbumHighlights(showcaseAlbum.tracks);
  }, [showcaseAlbum]);

  const isMultiDisc = useMemo(() => {
    if (!showcaseAlbum) return false;
    return new Set(showcaseAlbum.tracks.map((tr) => tr.discNumber || 1)).size > 1;
  }, [showcaseAlbum]);

  if (!showcaseTarget || !showcaseAlbum || !snapshot) return null;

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

  const albumColorSpec =
    showcaseAlbum.averageScore !== null
      ? getRatingColorSpec(showcaseAlbum.averageScore)
      : null;
  const catLabel = showcaseAlbum.category
    ? getRatingCategoryLabel(showcaseAlbum.category, language)
    : '';

  const useTwoCol = !isMultiDisc && showcaseAlbum.tracks.length >= 6;
  const splitIdx = Math.ceil(showcaseAlbum.tracks.length / 2);
  const leftTracks = useTwoCol
    ? showcaseAlbum.tracks.slice(0, splitIdx)
    : showcaseAlbum.tracks;
  const rightTracks = useTwoCol ? showcaseAlbum.tracks.slice(splitIdx) : [];

  const renderShowcaseTrackRow = (tr: ShowcaseTrackItem, idx: number) => {
    const reveal = snapshot.trackReveals[idx] ?? 1;
    const rowStyle = reducedMotion
      ? undefined
      : {
          opacity: reveal,
          transform: `translate3d(0, ${(1 - reveal) * 8}px, 0)`,
        };

    return (
      <div
        key={`${tr.canonicalTrackKey}-${idx}`}
        style={rowStyle}
        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/[0.035] border border-white/[0.06]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 text-[11px] font-mono-tabular text-zinc-400 shrink-0">
            {String(tr.trackNumber).padStart(2, '0')}
          </span>
          <span
            className={`text-xs sm:text-[13px] font-medium truncate ${
              tr.rated ? 'text-white' : 'text-zinc-400'
            }`}
          >
            {tr.title}
          </span>
        </div>

        <div className="shrink-0">
          {tr.rated && tr.score !== null ? (
            <CompactScorePill score={tr.score} size="xs" />
          ) : (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-dashed border-white/15 text-[10px] font-medium text-zinc-400">
              {t('rankings.showcaseUnrated')}
            </span>
          )}
        </div>
      </div>
    );
  };

  return createPortal(
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${t('rankings.showcaseEyebrow')} — ${showcaseAlbum.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) void handleExit();
      }}
      className="fixed inset-0 z-[220] overflow-y-auto vybe-scroll bg-[#05060b] text-white select-none flex flex-col"
    >
      {/* Dynamic Artwork Backdrop + Rating Color Aura */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden"
        style={{ backgroundColor: theme.deepHex }}
      >
        {theme.blurredArtworkUrl && (
          <img
            src={theme.blurredArtworkUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-70 scale-110"
          />
        )}
        <div
          className="absolute -top-[16%] -left-[10%] w-[62vw] h-[62vw] max-w-[760px] max-h-[760px] rounded-full opacity-55"
          style={{
            background: `radial-gradient(circle, ${
              albumColorSpec?.glowRgba || theme.glowRgba
            } 0%, ${theme.softGlowRgba} 48%, transparent 72%)`,
          }}
        />
        <div
          className="absolute -bottom-[20%] -right-[8%] w-[56vw] h-[56vw] max-w-[700px] max-h-[700px] rounded-full opacity-45"
          style={{
            background: `radial-gradient(circle, ${theme.primaryHex}66 0%, transparent 72%)`,
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,6,11,0.58) 0%, rgba(5,6,11,0.78) 52%, rgba(4,5,9,0.94) 100%)',
          }}
        />
      </div>

      {/* Top Controls Bar */}
      <header className="relative z-20 shrink-0 px-4 sm:px-8 pt-[max(0.85rem,env(safe-area-inset-top,0px))] pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-200/90">
            <Sparkles
              className="w-3.5 h-3.5"
              style={{ color: albumColorSpec?.hex || theme.accentHex }}
            />
            <span>VYBE · {t('rankings.showcaseEyebrow')}</span>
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
            onClick={handleReplay}
            aria-label={t('rankings.showcaseReplay')}
            title={t('rankings.showcaseReplay')}
            className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('rankings.showcaseReplay')}</span>
          </button>

          {onShareAlbum && album && (
            <button
              type="button"
              onClick={() => onShareAlbum(album, showcaseAlbum.tracks)}
              aria-label={t('rankings.showcaseShare')}
              title={t('rankings.showcaseShare')}
              className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('rankings.shareBtn')}</span>
            </button>
          )}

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
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-200 transition-colors"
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
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-200 transition-colors"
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
            onClick={() => void handleExit()}
            aria-label={t('rankings.showcaseExit')}
            className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.12] hover:bg-white/[0.22] border border-white/15 text-xs font-semibold text-white transition-colors"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t('common.close')}</span>
          </button>
        </div>
      </header>

      {/* Main Unified Presentation Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-3 sm:px-8 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))]">
        <div
          className="w-full max-w-5xl rounded-3xl bg-black/50 backdrop-blur-2xl border border-white/15 p-5 sm:p-8 shadow-[0_28px_90px_rgba(0,0,0,0.65)] space-y-6"
          style={{
            boxShadow:
              albumColorSpec?.isElite
                ? `0 28px 90px rgba(0,0,0,0.7), 0 0 60px ${albumColorSpec.glowRgba}`
                : undefined,
          }}
        >
          {/* Album Header + Circular Overall Score */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center sm:items-center gap-5 min-w-0 flex-1 text-center sm:text-left">
              <div className="relative shrink-0">
                <div
                  aria-hidden="true"
                  className="absolute -inset-3 rounded-3xl blur-xl opacity-65"
                  style={{
                    background: albumColorSpec?.glowRgba || theme.glowRgba,
                  }}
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

              <div className="min-w-0 space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-300">
                    {statusCopy}
                  </span>
                  {showcaseAlbum.editionLabel && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/12 text-[10px] text-zinc-200">
                      {showcaseAlbum.editionLabel}
                    </span>
                  )}
                </div>

                <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.1] font-[family-name:var(--font-display)]">
                  {showcaseAlbum.title}
                </h1>

                <p className="text-sm sm:text-lg text-zinc-300 font-medium">
                  {showcaseAlbum.artistName}
                  {showcaseAlbum.releaseYear
                    ? ` · ${showcaseAlbum.releaseYear}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex sm:flex-row md:flex-col items-center justify-center gap-3 shrink-0">
              <CircularAlbumScore
                score={showcaseAlbum.averageScore}
                formattedScore={showcaseAlbum.formattedAverage}
                size="xl"
                externalProgress={snapshot.scoreProgress}
                reducedMotion={reducedMotion}
              />
              {catLabel && albumColorSpec && (
                <span
                  className="px-3.5 py-1 rounded-xl text-xs font-extrabold tracking-wide"
                  style={{
                    backgroundColor: albumColorSpec.hex,
                    color: albumColorSpec.solidTextHex,
                    boxShadow: albumColorSpec.isPerfect
                      ? `0 0 16px ${albumColorSpec.strongGlowRgba}`
                      : undefined,
                  }}
                >
                  {catLabel}
                </span>
              )}
            </div>
          </div>

          {/* Color-Coded 0–10 Scale Bar */}
          <div className="space-y-1.5">
            <RatingScaleBar
              score={showcaseAlbum.averageScore}
              animatedScore={snapshot.animatedMarkerScore}
              compact
            />
          </div>

          {/* Complete Canonical Tracklist Revealed Simultaneously */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">
              <span>
                {showcaseAlbum.tracks.length} {t('rankings.tabSongs')}
              </span>
              <span className="font-mono-tabular">
                {showcaseAlbum.ratedTracksCount}/{totalCount}{' '}
                {t('rankings.ratedBadge')}
              </span>
            </div>

            {useTwoCol ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5">
                <div className="space-y-1.5">
                  {leftTracks.map((tr, i) => renderShowcaseTrackRow(tr, i))}
                </div>
                <div className="space-y-1.5">
                  {rightTracks.map((tr, i) =>
                    renderShowcaseTrackRow(tr, splitIdx + i)
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[42vh] overflow-y-auto vybe-scroll pr-1">
                {showcaseAlbum.tracks.map((tr, idx) =>
                  renderShowcaseTrackRow(tr, idx)
                )}
              </div>
            )}
          </div>

          {/* Best & Lowest Highlights Strip */}
          {(highlights.bestTracks.length > 0 ||
            highlights.lowestTracks.length > 0) && (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 transition-opacity duration-300"
              style={{ opacity: snapshot.isSettled ? 1 : 0.65 }}
            >
              {highlights.bestTracks.length > 0 && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('rankings.showcaseBestTrack')}</span>
                    </p>
                    <p className="text-xs font-medium text-white truncate mt-0.5">
                      {highlights.bestTracks.map((b) => b.title).join(' · ')}
                    </p>
                  </div>
                  {highlights.bestTracks[0].score !== null && (
                    <CompactScorePill
                      score={highlights.bestTracks[0].score}
                      size="xs"
                    />
                  )}
                </div>
              )}

              {highlights.lowestTracks.length > 0 && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>{t('rankings.showcaseLowestTrack')}</span>
                    </p>
                    <p className="text-xs font-medium text-zinc-200 truncate mt-0.5">
                      {highlights.lowestTracks.map((l) => l.title).join(' · ')}
                    </p>
                  </div>
                  {highlights.lowestTracks[0].score !== null && (
                    <CompactScorePill
                      score={highlights.lowestTracks[0].score}
                      size="xs"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReplay}
                className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('rankings.showcaseReplay')}</span>
              </button>

              {onShareAlbum && album && (
                <button
                  type="button"
                  onClick={() => onShareAlbum(album, showcaseAlbum.tracks)}
                  className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('rankings.showcaseShare')}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleExit();
                  navigateTo('rankings');
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-zinc-100 transition-colors"
              >
                {t('rankings.showcaseViewRankings')}
              </button>
              <button
                type="button"
                onClick={() => void handleExit()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-xs font-medium text-zinc-300 transition-colors"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>,
    document.body
  );
}
