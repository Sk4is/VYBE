import { ChevronLeft, ChevronRight, Disc3, Loader2, Search, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { startSpotifyAuthPopup } from '../services/spotifyProvider';
import { ArtworkImage } from './ArtworkImage';

function getCircularOffset(index: number, active: number, total: number): number {
  let diff = index - active;
  const half = total / 2;
  if (diff > half) diff -= total;
  if (diff < -half) diff += total;
  return diff;
}

export function AlbumCarousel3D({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const {
    carouselEntries,
    carouselIndex,
    setCarouselIndex,
    artistReleasesLoading,
    currentTrack,
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeedLoading,
    setHomeSurfaceMode,
    navigateTo,
    togglePlay,
    settings,
  } = useVybe();
  const { t } = useTranslation();

  const total = carouselEntries.length;
  const safeIndex = total > 0 ? carouselIndex % total : 0;
  const wheelLockRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(860);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setStageWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [total, artistReleasesLoading]);

  const spacingScale =
    stageWidth > 0 ? Math.min(1, Math.max(0.58, stageWidth / 860)) : 1;

  const stepCarousel = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      setCarouselIndex((safeIndex + delta + total) % total);
    },
    [safeIndex, setCarouselIndex, total]
  );

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCarousel(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepCarousel(1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [stepCarousel]);

  const handleWheel = (e: React.WheelEvent) => {
    const now = performance.now();
    if (now - wheelLockRef.current < 150) return;
    const dominantDelta =
      Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dominantDelta) < 12) return;
    wheelLockRef.current = now;
    stepCarousel(dominantDelta > 0 ? 1 : -1);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' || total <= 1) return;
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.pointerType !== 'touch' || total <= 1) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      stepCarousel(dx < 0 ? 1 : -1);
    }
  };

  if (artistReleasesLoading && total <= 1) {
    return (
      <section
        aria-label={t('carousel.loadingReleases')}
        className={`relative flex flex-col items-center justify-center w-full ${
          embedded ? 'h-full' : 'py-6'
        }`}
      >
        <div className="w-[172px] h-[172px] sm:w-[186px] sm:h-[186px] xl:w-[200px] xl:h-[200px] rounded-xl vybe-glass-subtle flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-6 h-6 text-zinc-200 animate-spin" />
          <span className="text-[11px] text-zinc-300 px-3 text-center">
            {t('carousel.loadingReleases')}
          </span>
        </div>
      </section>
    );
  }

  if (total === 0) {
    return (
      <section
        aria-label={t('carousel.emptyTitle')}
        className={`relative flex flex-col items-center justify-center w-full ${
          embedded ? 'h-full' : 'py-6'
        }`}
      >
        <div className="w-[270px] sm:w-[310px] rounded-3xl vybe-glass-floating p-5 text-center space-y-3">
          {!spotifyStatus?.authenticated ? (
            <>
              <div className="w-10 h-10 rounded-2xl mx-auto flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
                <Sparkles className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {t('nav.connectSpotify')}
                </p>
                <p className="text-[11px] text-zinc-300/85 leading-relaxed">
                  {t('carousel.emptyBody')}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void startSpotifyAuthPopup().then(() =>
                      refreshSpotifyStatus()
                    );
                  }}
                  className="px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  {t('nav.connectSpotify')}
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('settings')}
                  className="px-3.5 py-1.5 rounded-full vybe-glass-subtle hover:bg-white/15 text-zinc-200 text-xs font-medium transition-colors"
                >
                  {t('nav.settings')}
                </button>
              </div>
            </>
          ) : homeFeedLoading ? (
            <div className="flex flex-col items-center gap-2 py-4">
              <Loader2 className="w-5 h-5 text-zinc-200 animate-spin" />
              <p className="text-xs text-zinc-300">{t('common.loading')}</p>
            </div>
          ) : (
            <>
              <div className="w-10 h-10 rounded-2xl mx-auto flex items-center justify-center bg-white/10">
                <Disc3 className="w-5 h-5 text-zinc-200" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {t('carousel.emptyTitle')}
                </p>
                <p className="text-[11px] text-zinc-300/85 leading-relaxed">
                  {t('carousel.emptyBody')}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{t('nav.search')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHomeSurfaceMode('feed')}
                  className="px-3.5 py-1.5 rounded-full vybe-glass-subtle hover:bg-white/15 text-zinc-200 text-xs font-medium transition-colors"
                >
                  {t('nav.forYou')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    );
  }

  const selected = carouselEntries[safeIndex] ?? carouselEntries[0];

  const handleActivateCenter = () => {
    if (selected.kind === 'spotify-album' && selected.spotifyAlbum) {
      navigateTo('album', { albumId: selected.spotifyAlbum.id });
    } else if (selected.kind === 'track-fallback') {
      togglePlay();
    }
  };

  return (
    <section
      aria-label={t('panel.carousel')}
      onWheel={handleWheel}
      className={`relative flex flex-col items-center justify-center w-full select-none overflow-hidden ${
        embedded ? 'h-full' : 'py-1'
      }`}
    >
      {/* Compact Curved CoverFlow 3D Perspective Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          touchStartRef.current = null;
        }}
        className="relative w-full max-w-4xl h-[196px] sm:h-[214px] xl:h-[232px] flex items-center justify-center"
        style={{
          perspective: '1320px',
          transformStyle: 'preserve-3d',
          touchAction: 'pan-y',
        }}
      >
        {/* Ambient spotlight behind centered cover */}
        <div
          className="absolute w-[240px] h-[240px] rounded-full pointer-events-none blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--vybe-glow), 0.42) 0%, rgba(var(--vybe-primary), 0.16) 45%, transparent 74%)',
          }}
          aria-hidden="true"
        />

        {carouselEntries.map((entry, idx) => {
          const offset = getCircularOffset(idx, safeIndex, total);
          const absOffset = Math.abs(offset);
          const isCenter = offset === 0;
          const visible = absOffset <= 3;

          if (!visible) return null;

          const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;
          const baseOffsetX = absOffset === 1 ? 162 : absOffset === 2 ? 286 : 382;
          const translateX =
            offset === 0 ? 0 : sign * Math.round(baseOffsetX * spacingScale);
          const translateY = absOffset * absOffset * 3.8;
          const translateZ = isCenter
            ? 34
            : absOffset === 1
              ? -98
              : absOffset === 2
                ? -220
                : -330;
          const rotateY =
            offset === 0
              ? 0
              : sign * (absOffset === 1 ? -36 : absOffset === 2 ? -46 : -52);
          const rotateX = isCenter ? 0 : absOffset * 2.2;
          const scale = isCenter
            ? 1.02
            : absOffset === 1
              ? 0.84
              : absOffset === 2
                ? 0.68
                : 0.53;
          const opacity = isCenter
            ? 1
            : absOffset === 1
              ? 0.88
              : absOffset === 2
                ? 0.64
                : 0.3;
          const zIndex = 40 - absOffset * 10;

          return (
            <motion.div
              key={entry.id}
              initial={false}
              animate={{
                x: translateX,
                y: translateY,
                z: translateZ,
                rotateY,
                rotateX,
                scale,
                opacity,
              }}
              transition={
                settings.reducedMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 235,
                      damping: 26,
                      mass: 0.85,
                    }
              }
              whileHover={
                isCenter
                  ? { scale: 1.05, y: -4 }
                  : {
                      scale: scale * 1.06,
                      opacity: Math.min(1, opacity + 0.14),
                    }
              }
              onClick={() => {
                if (isCenter) {
                  handleActivateCenter();
                } else {
                  setCarouselIndex(idx);
                }
              }}
              style={{
                zIndex,
                transformStyle: 'preserve-3d',
              }}
              className="absolute cursor-pointer group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              role="button"
              tabIndex={isCenter ? 0 : -1}
              aria-label={
                isCenter
                  ? t('carousel.openReleaseAria', {
                      title: entry.title,
                      artist: entry.subtitle,
                    })
                  : t('carousel.selectReleaseAria', {
                      title: entry.title,
                    })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isCenter) {
                    handleActivateCenter();
                  } else {
                    setCarouselIndex(idx);
                  }
                }
              }}
            >
              {/* Exact Square Cover with Clipped Rounded Frame */}
              <div
                className={`relative aspect-square w-[154px] h-[154px] sm:w-[194px] sm:h-[194px] xl:w-[206px] xl:h-[206px] rounded-2xl overflow-hidden isolate transition-shadow duration-500 ${
                  entry.isCurrentRelease
                    ? 'ring-2 ring-white/60'
                    : isCenter
                      ? 'ring-1 ring-white/35'
                      : 'ring-1 ring-white/15'
                }`}
                style={{
                  boxShadow: isCenter
                    ? '0 22px 48px -12px rgba(0, 0, 0, 0.8), 0 0 40px -10px rgba(var(--vybe-glow), 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
                    : '0 16px 34px -10px rgba(0, 0, 0, 0.72)',
                }}
              >
                <ArtworkImage
                  src={entry.artwork}
                  alt={`${entry.title} — ${entry.subtitle}`}
                  fallbackLabel={entry.title}
                  className="w-full h-full object-cover object-center"
                />

                {/* Soft top-glass edge sheen clipped strictly to cover */}
                <div
                  className="absolute inset-0 rounded-2xl pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(155deg, rgba(255,255,255,0.18) 0%, transparent 32%, rgba(0,0,0,0.22) 100%)',
                  }}
                />

                {entry.isCurrentRelease && (
                  <div
                    className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-white shadow"
                    style={{
                      boxShadow: '0 0 12px rgb(var(--vybe-accent))',
                    }}
                    title={t('carousel.currentPlayingRelease')}
                  />
                )}

                <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-black/25 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                  {isCenter && entry.kind === 'spotify-album' && (
                    <div className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-[11px] font-medium text-white border border-white/20 flex items-center gap-1.5">
                      <Disc3 className="w-3.5 h-3.5" />
                      <span>{t('carousel.openAlbum')}</span>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}

        {/* Prev / Next Arrows */}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label={t('carousel.prevRelease')}
              className="absolute left-1.5 sm:left-3 z-50 w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-80 hover:opacity-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label={t('carousel.nextRelease')}
              className="absolute right-1.5 sm:right-3 z-50 w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-80 hover:opacity-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Minimal Caption & Pagination Dots */}
      <div className="mt-2 flex flex-col items-center gap-2 z-20 max-w-[min(86vw,28rem)] px-4">
        <button
          type="button"
          onClick={handleActivateCenter}
          className="text-[11px] font-medium tracking-wide text-zinc-200/90 hover:text-white transition-colors truncate max-w-[min(86vw,20rem)] drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
        >
          {selected.title}
        </button>

        {total > 1 && (
          <div
            className="flex items-center gap-1.5"
            role="tablist"
            aria-label={t('carousel.selectionAria')}
          >
            {carouselEntries.map((entry, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={t('carousel.selectReleaseAria', { title: entry.title })}
                  onClick={() => setCarouselIndex(idx)}
                  className={`rounded-full transition-all ${
                    active
                      ? 'w-4 h-1.5 bg-white'
                      : 'w-1.5 h-1.5 bg-white/35 hover:bg-white/65'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
