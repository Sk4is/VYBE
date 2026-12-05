import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  depth: number;
  phase: number;
  pulseSpeed: number;
  color: string;
  baseAlpha: number;
}

const PARTICLE_COLORS = [
  '185, 174, 255', // #B9AEFF soft lavender
  '121, 105, 245', // #7969F5 bright accent purple
  '74, 59, 209', // #4A3BD1 primary VYBE purple
];

export function LandingParticlesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );
    const finePointerQuery = window.matchMedia(
      '(hover: hover) and (pointer: fine)'
    );

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let rafId = 0;
    let scrollY = 0;
    let targetMouseX = -9999;
    let targetMouseY = -9999;
    let smoothMouseX = -9999;
    let smoothMouseY = -9999;
    let mouseActive = false;

    const getScrollHost = () => document.getElementById('root');

    const updateScroll = () => {
      const rootEl = getScrollHost();
      scrollY = Math.max(window.scrollY || 0, rootEl?.scrollTop || 0);
    };

    const seedParticles = () => {
      const isCompact = width < 768;
      const count = reducedMotionQuery.matches
        ? isCompact
          ? 16
          : 28
        : isCompact
          ? 22
          : 44;

      particles = Array.from({ length: count }, (_, i) => {
        const depth = 0.28 + (i % 3) * 0.32 + Math.random() * 0.14;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.16 * depth,
          vy: (-0.06 - Math.random() * 0.14) * depth,
          radius: (0.8 + Math.random() * 1.45) * (0.65 + depth * 0.45),
          depth,
          phase: Math.random() * Math.PI * 2,
          pulseSpeed: 0.008 + Math.random() * 0.015,
          color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
          baseAlpha: 0.22 + depth * 0.32,
        };
      });
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.5 : 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedParticles();
    };

    const renderFrame = (timeMs: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);

      if (mouseActive) {
        smoothMouseX += (targetMouseX - smoothMouseX) * 0.12;
        smoothMouseY += (targetMouseY - smoothMouseY) * 0.12;
      }

      const connectDistSq = width < 768 ? 0 : 128 * 128;
      const pointerDistSq = 155 * 155;
      const screenPoints: { x: number; y: number; alpha: number; color: string }[] = [];

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (animate) {
          p.x += p.vx;
          p.y += p.vy;
          p.phase += p.pulseSpeed;

          if (mouseActive && finePointerQuery.matches) {
            const dx = p.x - smoothMouseX;
            const dy = p.y - smoothMouseY;
            const dSq = dx * dx + dy * dy;
            if (dSq > 1 && dSq < pointerDistSq) {
              const dist = Math.sqrt(dSq);
              const force = (1 - dist / 155) * 0.34 * p.depth;
              p.x += (dx / dist) * force;
              p.y += (dy / dist) * force;
            }
          }

          if (p.x < -12) p.x = width + 12;
          else if (p.x > width + 12) p.x = -12;
          if (p.y < -12) p.y = height + 12;
          else if (p.y > height + 12) p.y = -12;
        }

        const parallaxY = ((scrollY * p.depth * 0.14) % (height + 24));
        let drawY = p.y - parallaxY;
        if (drawY < -12) drawY += height + 24;
        if (drawY > height + 12) drawY -= height + 24;

        const parallaxX =
          mouseActive && finePointerQuery.matches
            ? ((smoothMouseX - width * 0.5) / Math.max(width, 1)) * 12 * p.depth
            : 0;
        const drawX = p.x - parallaxX;

        const twinkle =
          0.68 + 0.32 * Math.sin(p.phase + (animate ? 0 : timeMs * 0.001));
        const alpha = Math.min(0.85, p.baseAlpha * twinkle);

        screenPoints.push({ x: drawX, y: drawY, alpha, color: p.color });

        // Soft outer halo on brighter foreground particles
        if (p.depth > 0.72) {
          ctx.beginPath();
          ctx.arc(drawX, drawY, p.radius * 3.1, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${p.color}, ${alpha * 0.14})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(drawX, drawY, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${alpha})`;
        ctx.fill();
      }

      // Occasional delicate constellation links on desktop only
      if (connectDistSq > 0 && !reducedMotionQuery.matches) {
        ctx.lineWidth = 0.75;
        for (let i = 0; i < screenPoints.length; i++) {
          const a = screenPoints[i];
          for (let j = i + 1; j < screenPoints.length; j++) {
            const b = screenPoints[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < connectDistSq) {
              const fade = 1 - Math.sqrt(dSq) / 128;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.strokeStyle = `rgba(121, 105, 245, ${fade * 0.13})`;
              ctx.stroke();
            }
          }
        }
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (ts: number) => {
      if (document.hidden || reducedMotionQuery.matches) {
        stopLoop();
        return;
      }
      renderFrame(ts, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      stopLoop();
      if (document.hidden) return;
      if (reducedMotionQuery.matches) {
        renderFrame(0, false);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      targetMouseX = e.clientX;
      targetMouseY = e.clientY;
      if (!mouseActive) {
        smoothMouseX = targetMouseX;
        smoothMouseY = targetMouseY;
        mouseActive = true;
      }
    };

    const handlePointerLeave = () => {
      mouseActive = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    resize();
    updateScroll();
    startLoop();

    const rootEl = getScrollHost();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('scroll', updateScroll, { passive: true });
    rootEl?.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    reducedMotionQuery.addEventListener('change', startLoop);

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', updateScroll);
      rootEl?.removeEventListener('scroll', updateScroll);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery.removeEventListener('change', startLoop);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[1] overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute inset-0 vybe-landing-grain opacity-[0.035]" />
    </div>
  );
}
