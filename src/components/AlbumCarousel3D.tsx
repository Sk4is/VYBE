import { ChevronLeft, ChevronRight } from 'lucide-react';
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

export function AlbumCarousel3D() {
  const {
    albums,
    carouselIndex,
    setCarouselIndex,
    navigateTo,
    settings,
  } = useVybe();

  const total = albums.length;
  const wheelLockRef = useRef<number>(0);

  const stepCarousel = useCallback(
    (delta: number) => {
      setCarouselIndex((carouselIndex + delta + total) % total);
    },
    [carouselIndex, setCarouselIndex, total]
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

  const selectedAlbum = albums[carouselIndex] ?? albums[0];

  return (
    <section
      aria-label="Curved 3D album carousel"
      onWheel={handleWheel}
      className="relative flex flex-col items-center justify-center w-full select-none py-1"
    >
      {/* Compact Curved CoverFlow 3D Perspective Stage */}
      <div
        className="relative w-full max-w-4xl h-[230px] sm:h-[246px] xl:h-[260px] flex items-center justify-center"
        style={{
          perspective: '1150px',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Subtle ambient spotlight behind center cover */}
        <div
          className="absolute w-[220px] h-[220px] rounded-full pointer-events-none blur-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--vybe-glow), 0.34) 0%, transparent 72%)',
          }}
          aria-hidden="true"
        />

        {albums.map((album, idx) => {
          const offset = getCircularOffset(idx, carouselIndex, total);
          const absOffset = Math.abs(offset);
          const isCenter = offset === 0;
          // Display 5-6 overlapping covers along a shallow curved arc
          const visible = absOffset <= 3;

          if (!visible) return null;

          // Curved CoverFlow arc math: compact central cover (~204px) + receding angled neighbors
          const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;
          const translateX =
            offset === 0
              ? 0
              : sign * (absOffset === 1 ? 158 : absOffset === 2 ? 278 : 374);
          const translateY = absOffset * absOffset * 3.5; // shallow downward arc
          const translateZ = isCenter
            ? 24
            : absOffset === 1
              ? -95
              : absOffset === 2
                ? -210
                : -310;
          const rotateY =
            offset === 0
              ? 0
              : sign * (absOffset === 1 ? -34 : absOffset === 2 ? -44 : -50);
          const scale = isCenter
            ? 1
            : absOffset === 1
              ? 0.84
              : absOffset === 2
                ? 0.68
                : 0.54;
          const opacity = isCenter
            ? 1
            : absOffset === 1
              ? 0.86
              : absOffset === 2
                ? 0.62
                : 0.28;
          const zIndex = 40 - absOffset * 10;

          return (
            <motion.div
              key={album.id}
              initial={false}
              animate={{
                x: translateX,
                y: translateY,
                z: translateZ,
                rotateY,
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
                  ? { scale: 1.03, y: -3 }
                  : {
                      scale: scale * 1.05,
                      opacity: Math.min(1, opacity + 0.14),
                    }
              }
              onClick={() => {
                if (isCenter) {
                  navigateTo('album', { albumId: album.id });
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
                  ? `Open ${album.title} by ${album.artistName}`
                  : `Select ${album.title} by ${album.artistName}`
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isCenter) {
                    navigateTo('album', { albumId: album.id });
                  } else {
                    setCarouselIndex(idx);
                  }
                }
              }}
            >
              {/* Compact 195-210px Square Album Cover */}
              <div
                className={`relative w-[176px] h-[176px] sm:w-[196px] sm:h-[196px] xl:w-[208px] xl:h-[208px] rounded-xl overflow-hidden transition-shadow duration-500 ${
                  isCenter
                    ? 'ring-1 ring-white/30'
                    : 'ring-1 ring-white/12'
                }`}
                style={{
                  boxShadow: isCenter
                    ? '0 22px 52px -10px rgba(0, 0, 0, 0.8), 0 0 42px -8px rgba(var(--vybe-glow), 0.36)'
                    : '0 16px 36px -10px rgba(0, 0, 0, 0.72)',
                }}
              >
                <ArtworkImage
                  src={album.artwork}
                  alt={`${album.title} album artwork`}
                  fallbackLabel={album.title}
                  className="w-full h-full object-cover"
                />

                <div className="absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              </div>

              {/* Subtle Mirror Reflection */}
              {absOffset <= 2 && (
                <div
                  className="hidden sm:block w-full h-9 mt-1.5 rounded-xl overflow-hidden pointer-events-none opacity-25"
                  style={{
                    transform: 'scaleY(-1)',
                    maskImage:
                      'linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, transparent 90%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, transparent 90%)',
                  }}
                  aria-hidden="true"
                >
                  <img
                    src={album.artwork}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-[196px] xl:h-[208px] object-cover blur-[1.5px]"
                  />
                </div>
              )}
            </motion.div>
          );
        })}

        {/* Subtle Hover-Focused Side Arrows */}
        <button
          type="button"
          onClick={() => stepCarousel(-1)}
          aria-label="Previous album in carousel"
          className="absolute left-1 sm:left-4 z-50 p-2 rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-70 hover:opacity-100"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => stepCarousel(1)}
          aria-label="Next album in carousel"
          className="absolute right-1 sm:right-4 z-50 p-2 rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all opacity-70 hover:opacity-100"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Minimal Caption & Pagination Dots (no large card below carousel) */}
      <div className="mt-1 flex flex-col items-center gap-2 z-20">
        <button
          type="button"
          onClick={() => navigateTo('album', { albumId: selectedAlbum.id })}
          className="text-[11px] font-medium tracking-wide text-zinc-200/85 hover:text-white transition-colors drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]"
        >
          {selectedAlbum.title}
        </button>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="Album selector">
          {albums.map((album, idx) => {
            const active = idx === carouselIndex;
            return (
              <button
                key={album.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Select ${album.title}`}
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
      </div>
    </section>
  );
}
