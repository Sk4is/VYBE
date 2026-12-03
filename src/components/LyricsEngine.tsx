import { LocateFixed, MicOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';

interface LyricsEngineProps {
  variant?: 'scrolling' | 'dimensional-3d';
}

export function LyricsEngine({ variant = 'scrolling' }: LyricsEngineProps) {
  const { currentTrack, currentTime, seek, settings } = useVybe();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [manualScrolling, setManualScrolling] = useState(false);

  const lyrics = currentTrack.lyrics;

  const activeIndex = useMemo(() => {
    if (!lyrics || lyrics.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].time <= currentTime + 0.15) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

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

  if (!lyrics || lyrics.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-8 py-7 max-w-md flex flex-col items-center gap-3">
          <MicOff className="w-6 h-6 text-zinc-400" />
          <h3 className="font-display text-lg font-medium text-white">
            Lyrics Unavailable
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {currentTrack.title} is an instrumental demonstration piece with no synchronized vocal lines.
          </p>
        </div>
      </div>
    );
  }

  // MODE 2 — CINEMATIC 3D DIMENSIONAL LYRIC STAGE (Image 3)
  if (variant === 'dimensional-3d') {
    const activeLine = lyrics[activeIndex] ?? lyrics[0];
    const prevLine = activeIndex > 0 ? lyrics[activeIndex - 1] : null;
    const nextLine =
      activeIndex < lyrics.length - 1 ? lyrics[activeIndex + 1] : null;

    return (
      <div
        className="relative w-full h-full flex flex-col items-center justify-center px-4 sm:px-10 select-none"
        style={{ perspective: '1000px' }}
      >
        {/* Subtle previous line receding */}
        <div className="h-10 flex items-center justify-center mb-3">
          {prevLine && (
            <button
              type="button"
              onClick={() => seek(prevLine.time)}
              className="font-display text-sm sm:text-base font-semibold text-white/30 hover:text-white/60 transition-colors truncate max-w-xl"
            >
              {prevLine.text}
            </button>
          )}
        </div>

        {/* Hero Dimensional 3D Active Lyric */}
        <div
          className="relative w-full max-w-3xl min-h-[160px] flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${currentTrack.id}-${activeIndex}`}
              initial={
                settings.reducedMotion
                  ? false
                  : {
                      opacity: 0,
                      y: 34,
                      scale: 0.86,
                      rotateX: 18,
                    }
              }
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                rotateX: 0,
              }}
              exit={
                settings.reducedMotion
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      y: -36,
                      scale: 0.88,
                      rotateX: -16,
                    }
              }
              transition={{
                duration: settings.reducedMotion ? 0 : 0.48,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="text-center px-2"
            >
              <p className="font-display font-extrabold text-3xl sm:text-5xl xl:text-[58px] leading-[1.12] tracking-tight text-white text-balance vybe-lyric-3d">
                {activeLine.text}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Subtle upcoming line */}
        <div className="h-10 flex items-center justify-center mt-4">
          {nextLine && (
            <button
              type="button"
              onClick={() => seek(nextLine.time)}
              className="font-display text-sm sm:text-base font-semibold text-white/40 hover:text-white/75 transition-colors truncate max-w-xl"
            >
              {nextLine.text}
            </button>
          )}
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY SCROLLING LIST (Image 2)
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
        {lyrics.map((line, index) => {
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
