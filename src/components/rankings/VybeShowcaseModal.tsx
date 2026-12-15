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

  // Fast (~2.1s) 4-stage unified reveal rAF clock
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

  const backdropZoomScale = reducedMotion
    ? 1
    : 1.09 - snapshot.backdropProgress * 0.09;
  const ambientBgSrc = showcaseAlbum.artwork || theme.blurredArtworkUrl;

  const renderShowcaseTrackRow = (tr: ShowcaseTrackItem, idx: number) => {
    const reveal = snapshot.trackReveals[idx] ?? 1;
    const rowStyle = reducedMotion
      ? undefined
      : {
          opacity: reveal,
          transform: `translate3d(0, ${(1 - reveal) * 7}px, 0)`,
        };

    return (
      <div
        key={`${tr.canonicalTrackKey}-${idx}`}
        style={rowStyle}
        className="flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl bg-[rgba(10,9,17,0.34)] hover:bg-[rgba(255,255,255,0.08)] border border-white/[0.08] hover:border-white/[0.18] transition-colors duration-200"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-5 text-[11px] font-mono-tabular text-white/55 shrink-0">
            {String(tr.trackNumber).padStart(2, '0')}
          </span>
          <span
            className={`text-xs sm:text-[13px] font-medium truncate ${
              tr.rated ? 'text-white/95' : 'text-white/45'
            }`}
          >
            {tr.title}
          </span>
        </div>

        <div className="shrink-0">
          {tr.rated && tr.score !== null ? (
            <CompactScorePill score={tr.score} size="xs" />
          ) : (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-dashed border-white/15 text-[10px] font-medium text-white/50">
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
      className="fixed inset-0 z-[220] overflow-y-auto vybe-scroll bg-[#07060c] text-white select-none flex flex-col"
    >
      {/* Layered Album-Art Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        data-testid="showcase-ambient-backdrop"
        className="fixed inset-0 pointer-events-none overflow-hidden"
        style={{
          backgroundColor: theme.deepHex,
          opacity: snapshot.backdropProgress,
        }}
      >
        {/* Layer 1: Enlarged blurred actual album artwork preserving cover colors */}
        {ambientBgSrc && (
          <div
            className="absolute inset-0"
            style={{
              transform: `scale(${backdropZoomScale.toFixed(4)})`,
            }}
          >
            <img
              src={ambientBgSrc}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-90 vybe-showcase-artwork-bg vybe-showcase-ambient-drift"
            />
          </div>
        )}

        {/* Layer 2: Soft translucent contrast gradient keeping artwork hues clearly luminous */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 30% 24%, rgba(8,7,14,0.16) 0%, rgba(8,7,14,0.42) 55%, rgba(6,5,11,0.68) 100%), linear-gradient(180deg, rgba(8,7,14,0.28) 0%, rgba(8,7,14,0.44) 55%, rgba(6,5,11,0.72) 100%)',
          }}
        />

        {/* Layer 3: Album-derived & score-derived ambient light washes (ensures monochrome covers still glow softly) */}
        <div
          className="absolute -top-[14%] -left-[8%] w-[64vw] h-[64vw] max-w-[780px] max-h-[780px] rounded-full blur-[90px] opacity-60"
          style={{
            background: `radial-gradient(circle, ${theme.primaryHex}66 0%, ${theme.softGlowRgba} 46%, transparent 74%)`,
          }}
        />
        <div
          className="absolute -bottom-[18%] -right-[8%] w-[58vw] h-[58vw] max-w-[720px] max-h-[720px] rounded-full blur-[100px] opacity-55"
          style={{
            background: `radial-gradient(circle, ${
              albumColorSpec?.glowRgba || theme.glowRgba
            } 0%, ${theme.secondaryHex}44 50%, transparent 76%)`,
          }}
        />

        {/* Layer 4: Subtle monochromatic film grain */}
        <div className="vybe-landing-grain-layer absolute inset-0" />
      </div>

      {/* Top Controls Bar */}
      <header className="relative z-20 shrink-0 px-4 sm:px-8 pt-[max(0.85rem,env(safe-area-inset-top,0px))] pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/90 drop-shadow">
            <Sparkles
              className="w-3.5 h-3.5"
              style={{ color: albumColorSpec?.hex || theme.accentHex }}
            />
            <span>VYBE · {t('rankings.showcaseEyebrow')}</span>
          </span>
          {fetchingFullTracks && (
            <span className="hidden sm:inline text-[11px] text-white/65 truncate">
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
            className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-[rgba(12,10,20,0.42)] hover:bg-[rgba(255,255,255,0.14)] backdrop-blur-md border border-white/15 text-xs font-semibold text-white transition-colors"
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
              className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-[rgba(12,10,20,0.42)] hover:bg-[rgba(255,255,255,0.14)] backdrop-blur-md border border-white/15 text-xs font-semibold text-white transition-colors"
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
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[rgba(12,10,20,0.42)] hover:bg-[rgba(255,255,255,0.14)] backdrop-blur-md border border-white/15 text-white/90 transition-colors"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-white/55" />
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
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[rgba(12,10,20,0.42)] hover:bg-[rgba(255,255,255,0.14)] backdrop-blur-md border border-white/15 text-white/90 transition-colors"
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
            className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-[rgba(12,10,20,0.48)] hover:bg-[rgba(255,255,255,0.18)] backdrop-blur-md border border-white/18 text-xs font-semibold text-white transition-colors"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t('common.close')}</span>
          </button>
        </div>
      </header>

      {/* Main Translucent Glass Editorial Presentation */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-3 sm:px-8 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))]">
        <div
          data-testid="showcase-glass-panel"
          className="w-full max-w-5xl rounded-[28px] bg-[rgba(12,10,20,0.34)] backdrop-blur-[24px] saturate-150 border border-white/[0.15] p-5 sm:p-8 space-y-6"
          style={{
            opacity: reducedMotion ? 1 : snapshot.compositionProgress,
            filter:
              reducedMotion || snapshot.compositionBlurPx <= 0.1
                ? 'none'
                : `blur(${snapshot.compositionBlurPx.toFixed(2)}px)`,
            transform: reducedMotion
              ? 'none'
              : `translate3d(0, ${(1 - snapshot.compositionProgress) * 14}px, 0)`,
            boxShadow:
              albumColorSpec && snapshot.settleProgress > 0
                ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 32px 96px rgba(0,0,0,0.52), 0 0 ${Math.round(
                    48 * snapshot.settleProgress
                  )}px ${albumColorSpec.glowRgba}`
                : 'inset 0 1px 0 rgba(255,255,255,0.16), 0 32px 96px rgba(0,0,0,0.52)',
          }}
        >
          {/* Editorial Header: Prominent Album Artwork + Metadata + Focal Score */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6 min-w-0 flex-1 text-center sm:text-left">
              <div className="relative shrink-0">
                <div
                  aria-hidden="true"
                  className="absolute -inset-4 rounded-3xl blur-2xl opacity-75"
                  style={{
                    background: `radial-gradient(circle, ${
                      theme.glowRgba
                    } 0%, ${
                      albumColorSpec?.glowRgba || 'transparent'
                    } 68%, transparent 100%)`,
                  }}
                />
                <div className="relative w-36 h-36 sm:w-44 sm:h-44 lg:w-48 lg:h-48 rounded-2xl overflow-hidden border border-white/25 shadow-[0_24px_56px_rgba(0,0,0,0.55)] bg-[#110E19]">
                  {showcaseAlbum.artwork ? (
                    <img
                      src={showcaseAlbum.artwork}
                      alt={showcaseAlbum.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/40">
                      <Disc3 className="w-12 h-12" />
                    </div>
                  )}
                </div>
              </div>

              <div className="min-w-0 space-y-2 flex-1">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/75">
                  <span>{statusCopy}</span>
                  {showcaseAlbum.editionLabel && (
                    <>
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>
                      <span className="text-white/90">
                        {showcaseAlbum.editionLabel}
                      </span>
                    </>
                  )}
                </div>

                <h1
                  className="font-bold tracking-tight text-white leading-[1.06] text-balance font-[family-name:var(--font-display)]"
                  style={{ fontSize: 'clamp(1.65rem, 3.3vw, 2.75rem)' }}
                >
                  {showcaseAlbum.title}
                </h1>

                <p className="text-sm sm:text-lg text-white/80 font-medium">
                  {showcaseAlbum.artistName}
                  {showcaseAlbum.releaseYear
                    ? ` · ${showcaseAlbum.releaseYear}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex sm:flex-row md:flex-col items-center justify-center gap-3 shrink-0">
              <div
                className="relative flex items-center justify-center"
                style={{
                  filter:
                    albumColorSpec && snapshot.settleProgress > 0
                      ? `drop-shadow(0 0 ${Math.round(
                          18 * snapshot.settleProgress
                        )}px ${albumColorSpec.glowRgba})`
                      : undefined,
                }}
              >
                <CircularAlbumScore
                  score={showcaseAlbum.averageScore}
                  formattedScore={showcaseAlbum.formattedAverage}
                  size="xl"
                  externalProgress={snapshot.scoreProgress}
                  reducedMotion={reducedMotion}
                />
              </div>

              {catLabel && albumColorSpec && (
                <span
                  className="px-3.5 py-1 rounded-xl text-xs font-extrabold tracking-wide transition-shadow duration-300"
                  style={{
                    backgroundColor: albumColorSpec.hex,
                    color: albumColorSpec.solidTextHex,
                    boxShadow:
                      snapshot.settleProgress > 0.5
                        ? `0 0 18px ${albumColorSpec.strongGlowRgba}`
                        : `0 0 8px ${albumColorSpec.glowRgba}`,
                  }}
                >
                  {catLabel}
                </span>
              )}
            </div>
          </div>

          {/* Continuous Color-Coded 0–10 Scale Bar */}
          <div>
            <RatingScaleBar
              score={showcaseAlbum.averageScore}
              animatedScore={snapshot.animatedMarkerScore}
              compact
            />
          </div>

          {/* Complete Canonical Tracklist Revealed Together */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-white/65 font-semibold">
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
              <div className="space-y-1.5">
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
              style={{ opacity: snapshot.isSettled ? 1 : 0.72 }}
            >
              {highlights.bestTracks.length > 0 && (
                <div className="rounded-2xl bg-[rgba(10,9,17,0.34)] border border-white/[0.1] px-3.5 py-2.5 flex items-center justify-between gap-3">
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
                <div className="rounded-2xl bg-[rgba(10,9,17,0.34)] border border-white/[0.1] px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white/75 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-white/55 shrink-0" />
                      <span>{t('rankings.showcaseLowestTrack')}</span>
                    </p>
                    <p className="text-xs font-medium text-white/90 truncate mt-0.5">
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
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/[0.12]">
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
                  className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl bg-[rgba(10,9,17,0.38)] hover:bg-[rgba(255,255,255,0.14)] border border-white/15 text-xs font-semibold text-white transition-colors"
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
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[rgba(10,9,17,0.38)] hover:bg-[rgba(255,255,255,0.14)] border border-white/15 text-xs font-semibold text-white/90 transition-colors"
              >
                {t('rankings.showcaseViewRankings')}
              </button>
              <button
                type="button"
                onClick={() => void handleExit()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-xs font-medium text-white/80 transition-colors"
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
