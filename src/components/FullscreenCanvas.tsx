import { useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

export function FullscreenCanvas() {
  const { currentTrack, currentAlbum, settings, isPlaying } = useVybe();
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isLyricsOnly = settings.visualMode === 'lyrics-only';
  const intensity = Math.max(0, Math.min(1, settings.backgroundIntensity / 100));
  const motionEnabled = !settings.reducedMotion && intensity > 0.05;
  const activeArtwork = currentTrack.artwork || currentAlbum?.artwork || '';

  // Gentle GPU pointer parallax for artwork backdrop
  useEffect(() => {
    if (!motionEnabled || isLyricsOnly) return;

    const handleMove = (e: PointerEvent) => {
      if (!parallaxRef.current) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * -24 * intensity;
      const ny = (e.clientY / window.innerHeight - 0.5) * -18 * intensity;
      parallaxRef.current.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0) scale(1.06)`;
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, [motionEnabled, isLyricsOnly, intensity]);

  // Ambient floating particles in Normal & Canvas + Lyrics modes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || isLyricsOnly || !motionEnabled) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const count = Math.round(30 * intensity) + 10;
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.7 + 0.5,
      vx: (Math.random() - 0.5) * 0.24,
      vy: (Math.random() - 0.5) * 0.2 - 0.07,
      alpha: Math.random() * 0.34 + 0.08,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const speedMult = isPlaying ? 1.25 : 0.55;

      for (const p of particles) {
        p.x += p.vx * speedMult;
        p.y += p.vy * speedMult;

        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.alpha * intensity).toFixed(3)})`;
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isLyricsOnly, motionEnabled, intensity, isPlaying]);

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#05060a] pointer-events-none select-none"
      aria-hidden="true"
    >
      {/* MODE 1 & MODE 2: Fullscreen Song-Specific Animated Artwork Canvas */}
      {!isLyricsOnly && activeArtwork && (
        <div
          ref={parallaxRef}
          className="absolute inset-[-7%] transition-transform duration-700 ease-out"
          style={{ willChange: 'transform' }}
        >
          <img
            key={activeArtwork}
            src={activeArtwork}
            alt=""
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-opacity duration-1000 ${
              motionEnabled ? 'animate-vybe-ken-burns' : ''
            }`}
            style={{
              opacity: 0.6 + intensity * 0.26,
              filter: `blur(${Math.round(10 + (1 - intensity) * 14)}px) saturate(1.22) brightness(0.82)`,
            }}
          />
        </div>
      )}

      {/* Organic Moving Color Gradient Blobs derived from song palette */}
      <div
        className={`absolute inset-[-25%] ${
          motionEnabled ? 'animate-vybe-drift-a' : ''
        }`}
        style={{
          opacity: isLyricsOnly ? 0.96 : 0.36 + intensity * 0.24,
          background: `
            radial-gradient(circle at 74% 26%, rgba(var(--vybe-primary), ${
              isLyricsOnly ? '0.72' : '0.42'
            }) 0%, transparent 52%),
            radial-gradient(circle at 22% 72%, rgba(var(--vybe-accent), ${
              isLyricsOnly ? '0.45' : '0.28'
            }) 0%, transparent 54%)
          `,
        }}
      />

      <div
        className={`absolute inset-[-20%] ${
          motionEnabled ? 'animate-vybe-drift-b' : ''
        }`}
        style={{
          opacity: isLyricsOnly ? 0.92 : 0.32 + intensity * 0.2,
          background: `
            radial-gradient(circle at 24% 22%, rgba(var(--vybe-secondary), ${
              isLyricsOnly ? '0.78' : '0.46'
            }) 0%, transparent 56%),
            radial-gradient(circle at 80% 78%, rgba(var(--vybe-glow), ${
              isLyricsOnly ? '0.52' : '0.30'
            }) 0%, transparent 54%)
          `,
        }}
      />

      {isLyricsOnly && (
        <div
          className={`absolute inset-[-18%] ${
            motionEnabled ? 'animate-vybe-drift-c' : ''
          }`}
          style={{
            opacity: 0.85,
            background: `
              radial-gradient(circle at 52% 48%, rgba(var(--vybe-deep), 0.72) 0%, transparent 65%),
              radial-gradient(circle at 66% 58%, rgba(var(--vybe-primary), 0.32) 0%, transparent 48%)
            `,
          }}
        />
      )}

      {/* Ambient Atmospheric Particles */}
      {!isLyricsOnly && motionEnabled && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full opacity-75"
        />
      )}

      {/* Balanced Readability Scrim */}
      <div
        className="absolute inset-0"
        style={{
          background: isLyricsOnly
            ? 'radial-gradient(circle at 72% 45%, rgba(8,6,8,0.16) 0%, rgba(5,5,7,0.72) 100%)'
            : 'radial-gradient(circle at 50% 45%, rgba(6,7,11,0.14) 0%, rgba(6,7,11,0.44) 62%, rgba(4,5,8,0.74) 100%)',
        }}
      />
    </div>
  );
}
