import { AlertCircle, Loader2, LocateFixed, MicOff } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';

interface LyricsEngineProps {
  variant?: 'scrolling' | 'dimensional-3d';
}

export function LyricsEngine({ variant = 'scrolling' }: LyricsEngineProps) {
  const { currentTrack, currentTime, seek, settings, lyricsState } = useVybe();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [manualScrolling, setManualScrolling] = useState(false);

  const lines = lyricsState.lines;

  const activeIndex = useMemo(() => {
    if (!lines || lines.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= currentTime + 0.15) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lines, currentTime]);

  useEffect(() => {
    setManualScrolling(false);
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [currentTrack.id]);

  useEffect(() => {
    if (variant !== 'scrolling' || manualScrolling || activeIndex < 0) return;
    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop -
      container.clientHeight * 0.42 +
      activeEl.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: settings.reducedMotion ? 'auto' : 'smooth',
    });
  }, [variant, activeIndex, manualScrolling, settings.reducedMotion]);

  const handleReturnToCurrent = () => {
    setManualScrolling(false);
    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (container && activeEl) {
      const targetTop =
        activeEl.offsetTop -
        container.clientHeight * 0.42 +
        activeEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: settings.reducedMotion ? 'auto' : 'smooth',
      });
    }
  };

  if (lyricsState.status === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-7 py-6 flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-zinc-200 animate-spin" />
          <p className="text-sm text-zinc-200 font-medium">
            Retrieving synchronized lyrics...
          </p>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-8 py-6 max-w-md flex flex-col items-center gap-2.5">
          <AlertCircle className="w-6 h-6 text-amber-300" />
          <h3 className="font-display text-base font-semibold text-white">
            Lyrics Temporarily Unavailable
          </h3>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {lyricsState.errorMessage || 'Could not reach lyrics provider.'}
          </p>
        </div>
      </div>
    );
  }

  // Plain Lyrics Fallback when synchronized timestamps are absent
  if (
    lyricsState.status === 'loaded' &&
    (!lines || lines.length === 0) &&
    lyricsState.plainLyrics
  ) {
    const plainLines = lyricsState.plainLyrics.split(/\r?\n/).filter(Boolean);
    return (
      <div className="relative w-full h-full flex flex-col min-h-0">
        <div className="px-6 pt-2 pb-1 text-center lg:text-left">
          <span className="text-[11px] font-medium text-zinc-400">
            Plain lyrics · Timestamp synchronization unavailable ({lyricsState.source})
          </span>
        </div>
        <div className="flex-1 overflow-y-auto vybe-scroll px-6 py-8 space-y-3">
          {plainLines.map((row, idx) => (
            <p
              key={idx}
              className="font-display text-lg sm:text-xl font-medium text-zinc-100/90 leading-relaxed"
            >
              {row}
            </p>
          ))}
        </div>
      </div>
    );
  }

  if (!lines || lines.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-8 py-7 max-w-md flex flex-col items-center gap-3">
          <MicOff className="w-6 h-6 text-zinc-400" />
          <h3 className="font-display text-lg font-medium text-white">
            {lyricsState.instrumental ? 'Instrumental Track' : 'Lyrics Not Found'}
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {lyricsState.instrumental
              ? `${currentTrack.title} has no vocal lyrics.`
              : `No matching synchronized lyrics found on LRCLIB for "${currentTrack.title}".`}
          </p>
        </div>
      </div>
    );
  }

  // MODE 2 — DIMENSIONAL, CURVED CYLINDRICAL 3D LYRIC STAGE
  if (variant === 'dimensional-3d') {
    const visibleOffsets = [-2, -1, 0, 1, 2];

    return (
      <div
        className="relative w-full h-full flex items-center justify-center px-4 sm:px-10 select-none overflow-hidden"
        style={{ perspective: '1150px' }}
      >
        <div
          className="relative w-full max-w-4xl h-[340px] sm:h-[380px] flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {visibleOffsets.map((offset) => {
            const lineIndex = activeIndex + offset;
            if (lineIndex < 0 || lineIndex >= lines.length) return null;
            const line = lines[lineIndex];
            const isCenter = offset === 0;
            const absOff = Math.abs(offset);

            // Cylindrical arc positioning: center line projects forward, neighbors curve back along cylinder
            const translateY =
              offset === 0 ? 0 : offset * (absOff === 1 ? 94 : 84);
            const translateZ =
              offset === 0 ? 75 : absOff === 1 ? -70 : -180;
            const rotateX =
              offset === 0 ? 0 : offset * (absOff === 1 ? -22 : -36);
            const rotateY = offset === 0 ? 0 : offset * 2.5;
            const scale = isCenter ? 1 : absOff === 1 ? 0.72 : 0.52;
            const opacity = isCenter ? 1 : absOff === 1 ? 0.44 : 0.16;
            const blurPx = isCenter ? 0 : absOff === 1 ? 0.8 : 2;

            return (
              <motion.button
                key={`${currentTrack.id}-${lineIndex}`}
                type="button"
                onClick={() => seek(line.time)}
                initial={
                  settings.reducedMotion
                    ? false
                    : {
                        opacity: 0,
                        y: translateY + 42,
                        z: translateZ - 60,
                        rotateX: rotateX - 16,
                        scale: scale * 0.88,
                      }
                }
                animate={{
                  opacity,
                  y: translateY,
                  z: translateZ,
                  rotateX,
                  rotateY,
                  scale,
                }}
                exit={{ opacity: 0 }}
                transition={
                  settings.reducedMotion
                    ? { duration: 0 }
                    : {
                        type: 'spring',
                        stiffness: 175,
                        damping: 24,
                        mass: 0.9,
                      }
                }
                style={{
                  transformStyle: 'preserve-3d',
                  filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                  zIndex: 30 - absOff * 10,
                }}
                className="absolute w-full px-3 text-center cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`font-display block leading-[1.14] tracking-tight text-balance ${
                    isCenter
                      ? 'font-extrabold text-3xl sm:text-5xl xl:text-[54px] text-white vybe-lyric-3d'
                      : 'font-bold text-xl sm:text-2xl text-zinc-100 hover:text-white'
                  }`}
                  style={
                    isCenter
                      ? {
                          textShadow:
                            '0 3px 0 rgba(0,0,0,0.32), 0 7px 0 rgba(0,0,0,0.22), 0 18px 38px rgba(0,0,0,0.6), 0 0 46px rgba(var(--vybe-glow), 0.72)',
                        }
                      : undefined
                  }
                >
                  {line.text}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY SYNCHRONIZED SCROLLING LIST
  return (
    <div className="relative w-full h-full flex flex-col min-h-0">
      <div
        ref={containerRef}
        onWheel={() => setManualScrolling(true)}
        onTouchMove={() => setManualScrolling(true)}
        className="flex-1 overflow-y-auto vybe-scroll px-2 sm:px-6 py-[24vh] space-y-5"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
        }}
      >
        {lines.map((line, index) => {
          const isActive = index === activeIndex;
          const isPast = index < activeIndex;

          return (
            <motion.button
              key={`${currentTrack.id}-${line.time}-${index}`}
              ref={(el) => {
                lineRefs.current[index] = el;
              }}
              type="button"
              onClick={() => {
                seek(line.time);
                setManualScrolling(false);
              }}
              animate={{
                opacity: isActive ? 1 : isPast ? 0.24 : 0.34,
                scale: isActive ? 1.01 : 1,
              }}
              transition={{ duration: settings.reducedMotion ? 0 : 0.35 }}
              className="block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30 rounded-lg py-0.5 origin-left"
            >
              <span
                className={`font-display block leading-snug tracking-tight transition-all duration-300 ${
                  isActive
                    ? 'text-2xl sm:text-[30px] font-bold text-white'
                    : 'text-xl sm:text-[25px] font-semibold text-white/65 hover:text-white/90'
                }`}
                style={
                  isActive
                    ? {
                        textShadow:
                          '0 0 28px rgba(255, 255, 255, 0.45), 0 0 42px rgba(var(--vybe-glow), 0.55)',
                      }
                    : undefined
                }
              >
                {line.text}
              </span>
            </motion.button>
          );
        })}
      </div>

      {manualScrolling && (
        <div className="absolute bottom-4 left-6 z-20">
          <button
            type="button"
            onClick={handleReturnToCurrent}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-white vybe-glass hover:bg-white/15 transition-colors shadow-lg whitespace-nowrap"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>Sync to current line</span>
          </button>
        </div>
      )}
    </div>
  );
}
