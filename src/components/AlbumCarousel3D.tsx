import { ChevronLeft, ChevronRight, Disc3, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';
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
    navigateTo,
    togglePlay,
    settings,
  } = useVybe();

  const total = carouselEntries.length;
  const safeIndex = total > 0 ? carouselIndex % total : 0;
  const wheelLockRef = useRef<number>(0);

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

  if (artistReleasesLoading && total <= 1) {
    return (
      <section
        aria-label="Loading artist discography"
        className={`relative flex flex-col items-center justify-center w-full ${
          embedded ? 'h-full' : 'py-6'
        }`}
      >
        <div className="w-[186px] h-[186px] xl:w-[200px] xl:h-[200px] rounded-xl vybe-glass-subtle flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-6 h-6 text-zinc-200 animate-spin" />
          <span className="text-[11px] text-zinc-300 px-3 text-center">
            Loading {currentTrack.artistName} releases...
          </span>
        </div>
      </section>
    );
  }

  if (total === 0) return null;

  const selected = carouselEntries[safeIndex] ?? carouselEntries[0];

  const handleActivateCenter = () => {
    if (selected.kind === 'mb-release' && selected.mbRelease) {
      navigateTo('mb-album', { mbReleaseId: selected.mbRelease.id });
    } else if (selected.kind === 'album' && selected.albumId) {
      navigateTo('album', { albumId: selected.albumId });
    } else if (selected.kind === 'track-fallback') {
      togglePlay();
    }
  };

  return (
    <section
      aria-label="Curved 3D artist album carousel"
      onWheel={handleWheel}
      className={`relative flex flex-col items-center justify-center w-full select-none ${
        embedded ? 'h-full' : 'py-1'
      }`}
    >
      {/* Compact Curved CoverFlow 3D Perspective Stage */}
      <div
        className="relative w-full max-w-4xl h-[218px] sm:h-[238px] xl:h-[256px] flex items-center justify-center"
        style={{
          perspective: '1320px',
          transformStyle: 'preserve-3d',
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
          const translateX =
            offset === 0
              ? 0
              : sign * (absOffset === 1 ? 162 : absOffset === 2 ? 286 : 382);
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
              className="absolute cursor-pointer group"
              role="button"
              tabIndex={isCenter ? 0 : -1}
              aria-label={
                isCenter
                  ? `Open ${entry.title} by ${entry.subtitle}`
                  : `Select ${entry.title} by ${entry.subtitle}`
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
              {/* Compact 176-206px Square Cover with Top-Edge Specular Glaze */}
              <div
                className={`relative w-[176px] h-[176px] sm:w-[194px] sm:h-[194px] xl:w-[206px] xl:h-[206px] rounded-2xl overflow-hidden transition-shadow duration-500 ${
                  entry.isCurrentRelease
                    ? 'ring-2 ring-white/60'
                    : isCenter
                      ? 'ring-1 ring-white/35'
                      : 'ring-1 ring-white/15'
                }`}
                style={{
                  boxShadow: isCenter
                    ? '0 26px 58px -12px rgba(0, 0, 0, 0.85), 0 0 46px -8px rgba(var(--vybe-glow), 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
                    : '0 18px 38px -10px rgba(0, 0, 0, 0.76)',
                }}
              >
                <ArtworkImage
                  src={entry.artwork}
                  alt={`${entry.title} artwork`}
                  fallbackLabel={entry.title}
                  className="w-full h-full object-cover"
                />

                {/* Soft top-glass edge sheen */}
                <div
                  className="absolute inset-0 pointer-events-none"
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
                    title="Currently playing release"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                  {isCenter && entry.kind === 'mb-release' && (
                    <div className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-[11px] font-medium text-white border border-white/20 flex items-center gap-1.5">
                      <Disc3 className="w-3.5 h-3.5" />
                      <span>Tracklist</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Sculpted Mirror Reflection */}
              {absOffset <= 2 && entry.artwork && (
                <div
                  className="hidden sm:block w-full h-11 mt-1.5 rounded-2xl overflow-hidden pointer-events-none opacity-30"
                  style={{
                    transform: 'scaleY(-1)',
                    maskImage:
                      'linear-gradient(to bottom, rgba(0,0,0,0.68) 0%, transparent 92%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, rgba(0,0,0,0.68) 0%, transparent 92%)',
                  }}
                  aria-hidden="true"
                >
                  <img
                    src={entry.artwork}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-[194px] xl:h-[206px] object-cover blur-[1.5px]"
                  />
                </div>
              )}
            </motion.div>
          );
        })}

        {/* Prev / Next Arrows */}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label="Previous cover in carousel"
              className="absolute left-2 sm:left-6 z-50 p-2 rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-70 hover:opacity-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label="Next cover in carousel"
              className="absolute right-2 sm:right-6 z-50 p-2 rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-70 hover:opacity-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Minimal Caption & Pagination Dots */}
      <div className="mt-1 flex flex-col items-center gap-2 z-20 max-w-md px-4">
        <button
          type="button"
          onClick={handleActivateCenter}
          className="text-[11px] font-medium tracking-wide text-zinc-200/90 hover:text-white transition-colors truncate max-w-xs drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
        >
          {selected.title}
        </button>

        {total > 1 && (
          <div
            className="flex items-center gap-1.5"
            role="tablist"
            aria-label="Carousel selection"
          >
            {carouselEntries.map((entry, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Select ${entry.title}`}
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
