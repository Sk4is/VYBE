import { useEffect, useRef } from 'react';

/**
 * Living atmospheric lighting stage for VYBE Landing V2:
 * - Layered restrained electric-violet (#4800FF / #7538FF / #A66BFF) drift lighting
 *   so the translucent glass navbar visibly refracts depth even before scrolling.
 * - Interactive mouse-following radial ambient light driven via CSS custom properties
 *   inside requestAnimationFrame with smooth spring inertia (zero React rerenders).
 * - Automatically pauses when hidden, simplifies on touch screens, and honors reduced-motion.
 * - Subtle monochromatic procedural film grain overlay for tactile depth.
 */
export function HeroAtmosphericBackdrop() {
  const lightLayerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const el = lightLayerRef.current;
    if (!el || !finePointer.matches || reducedMotion.matches) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.28;
    let currentX = targetX;
    let currentY = targetY;
    let currentOpacity = 0;
    let targetOpacity = 0;
    let rafId = 0;

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = () => {
      if (document.hidden || !finePointer.matches || reducedMotion.matches) {
        stopLoop();
        return;
      }

      const dx = targetX - currentX;
      const dy = targetY - currentY;
      const dOp = targetOpacity - currentOpacity;

      currentX += dx * 0.085;
      currentY += dy * 0.085;
      currentOpacity += dOp * 0.1;

      el.style.setProperty('--vybe-cursor-x', `${currentX.toFixed(1)}px`);
      el.style.setProperty('--vybe-cursor-y', `${currentY.toFixed(1)}px`);
      el.style.setProperty('--vybe-cursor-opacity', currentOpacity.toFixed(3));

      if (
        Math.abs(dx) > 0.4 ||
        Math.abs(dy) > 0.4 ||
        Math.abs(dOp) > 0.01
      ) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        stopLoop();
      }
    };

    const ensureLoop = () => {
      if (!rafId && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (targetOpacity < 1) {
        targetOpacity = 1;
      }
      ensureLoop();
    };

    const onPointerLeave = () => {
      targetOpacity = 0;
      ensureLoop();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 vybe-landing-aura-enter"
    >
      {/* Top atmospheric violet glow band (ensures glass navbar refracts visible color depth) */}
      <div
        className="absolute -top-[18%] left-1/2 -translate-x-1/2 w-[1180px] max-w-[175vw] h-[540px] rounded-full blur-[125px] opacity-75 vybe-landing-ambient-drift"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(72, 0, 255, 0.34) 0%, rgba(117, 56, 255, 0.18) 44%, rgba(166, 107, 255, 0.06) 64%, transparent 80%)',
        }}
      />

      {/* Soft lavender focal bloom behind upper hero axis */}
      <div
        className="absolute top-[6%] left-1/2 -translate-x-1/2 w-[680px] max-w-[140vw] h-[340px] rounded-full blur-[110px] opacity-55"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(166, 107, 255, 0.22), rgba(117, 56, 255, 0.1) 52%, transparent 76%)',
        }}
      />

      {/* Secondary lower-right nocturnal violet depth for subtle vertical rhythm */}
      <div
        className="hidden sm:block absolute -bottom-[22%] -right-[8%] w-[700px] h-[520px] rounded-full blur-[150px] opacity-45"
        style={{
          background:
            'radial-gradient(circle, rgba(72, 0, 255, 0.24), rgba(117, 56, 255, 0.1) 52%, transparent 78%)',
        }}
      />

      {/* Interactive Cursor-Following Diffused Illumination Layer (desktop mouse only) */}
      <div
        ref={lightLayerRef}
        className="hidden md:block absolute inset-0"
        style={{
          opacity: 'var(--vybe-cursor-opacity, 0)',
          background:
            'radial-gradient(760px circle at var(--vybe-cursor-x, 50%) var(--vybe-cursor-y, 28%), rgba(166, 107, 255, 0.14) 0%, rgba(117, 56, 255, 0.11) 24%, rgba(72, 0, 255, 0.07) 48%, transparent 74%)',
        }}
      />

      {/* Mobile Calm Ambient Aura Fallback (lightweight, zero pointer tracking) */}
      <div
        className="md:hidden absolute top-[22%] left-1/2 -translate-x-1/2 w-[420px] h-[420px] rounded-full blur-[90px] opacity-40"
        style={{
          background:
            'radial-gradient(circle, rgba(117, 56, 255, 0.28) 0%, rgba(72, 0, 255, 0.14) 50%, transparent 76%)',
        }}
      />

      {/* Subtle Monochromatic Film Grain Overlay */}
      <div className="vybe-landing-grain-layer absolute inset-0" />
    </div>
  );
}

/**
 * Restrained orbital concentric SVG backdrop framing the hero VYBE focal centerpiece.
 */
export function HeroOrbitalHorizon() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Subtle rotating concentric rings centered on the hero brand lockup */}
      <div className="absolute top-[36%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] sm:w-[760px] aspect-square opacity-50">
        <svg
          viewBox="0 0 800 800"
          fill="none"
          className="w-full h-full vybe-landing-orbit-spin"
        >
          <defs>
            <linearGradient id="vybeOrbitRingA" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#A66BFF" stopOpacity="0.42" />
              <stop offset="45%" stopColor="#7538FF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#4800FF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="vybeOrbitRingB" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#7538FF" stopOpacity="0.34" />
              <stop offset="60%" stopColor="#A66BFF" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#4800FF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle
            cx="400"
            cy="400"
            r="350"
            stroke="url(#vybeOrbitRingA)"
            strokeWidth="1"
          />
          <circle
            cx="400"
            cy="400"
            r="268"
            stroke="url(#vybeOrbitRingB)"
            strokeWidth="1"
            strokeDasharray="3 10"
          />
          <circle
            cx="400"
            cy="400"
            r="186"
            stroke="#A66BFF"
            strokeOpacity="0.14"
            strokeWidth="0.9"
          />
        </svg>
      </div>

      {/* Curved horizon arc connecting hero smoothly toward Section B */}
      <div className="absolute inset-x-0 bottom-0 h-[44%] overflow-hidden">
        <svg
          viewBox="0 0 1200 320"
          fill="none"
          preserveAspectRatio="none"
          className="w-full h-full opacity-80"
        >
          <defs>
            <linearGradient id="vybeHorizonStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4800FF" stopOpacity="0" />
              <stop offset="28%" stopColor="#7538FF" stopOpacity="0.42" />
              <stop offset="50%" stopColor="#A66BFF" stopOpacity="0.88" />
              <stop offset="72%" stopColor="#7538FF" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#4800FF" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="vybeHorizonGlow" cx="50%" cy="100%" r="55%">
              <stop offset="0%" stopColor="#4800FF" stopOpacity="0.24" />
              <stop offset="55%" stopColor="#7538FF" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#08070D" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="600" cy="340" rx="560" ry="220" fill="url(#vybeHorizonGlow)" />
          <path
            d="M 40 310 Q 600 95 1160 310"
            stroke="url(#vybeHorizonStroke)"
            strokeWidth="1.35"
          />
          <path
            d="M 180 318 Q 600 165 1020 318"
            stroke="url(#vybeHorizonStroke)"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
        </svg>
      </div>
    </div>
  );
}

/**
 * Abstract glass stage composition for Section B (Personal Experience).
 */
export function ExperienceSpatialComposition({ isEs }: { isEs: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-[460px] aspect-[5/4] flex items-center justify-center"
    >
      <div
        className="absolute inset-6 rounded-full blur-[68px] opacity-65 vybe-landing-halo-breathe"
        style={{
          background:
            'radial-gradient(circle at 48% 45%, rgba(72, 0, 255, 0.4), rgba(117, 56, 255, 0.16) 55%, transparent 78%)',
        }}
      />

      <div className="absolute inset-x-8 top-6 bottom-8 rounded-[28px] border border-[#7538FF]/25 bg-[#110E19]/50 -rotate-3 transition-transform duration-500" />

      <div className="relative w-full h-full rounded-[28px] border border-[#F7F4FF]/[0.12] hover:border-[#A66BFF]/35 transition-colors duration-300 bg-gradient-to-b from-[#171226]/86 via-[#110E19]/82 to-[#0B0912]/92 backdrop-blur-xl p-7 sm:p-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_28px_72px_rgba(3,2,10,0.75)] flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#4800FF]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#7538FF]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#A66BFF]" />
          </div>
          <span className="text-[11px] tracking-[0.2em] uppercase text-[#AAA4B6]/80 font-medium">
            {isEs ? 'Escenario adaptable' : 'Adaptive Stage'}
          </span>
        </div>

        <div className="relative my-auto flex items-center justify-center py-4">
          <svg
            viewBox="0 0 240 240"
            fill="none"
            className="w-44 h-44 sm:w-52 sm:h-52"
          >
            <defs>
              <linearGradient id="vybeDiscArc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A66BFF" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#7538FF" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#4800FF" stopOpacity="0.15" />
              </linearGradient>
              <radialGradient id="vybeDiscCore" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#7538FF" stopOpacity="0.58" />
                <stop offset="70%" stopColor="#4800FF" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#110E19" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="120" cy="120" r="102" stroke="#F7F4FF" strokeOpacity="0.08" strokeWidth="1" />
            <circle cx="120" cy="120" r="78" stroke="url(#vybeDiscArc)" strokeWidth="1.6" />
            <circle cx="120" cy="120" r="54" stroke="#A66BFF" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="4 6" />
            <circle cx="120" cy="120" r="46" fill="url(#vybeDiscCore)" />
            <circle cx="120" cy="120" r="16" fill="#08070D" stroke="#A66BFF" strokeOpacity="0.55" strokeWidth="1.5" />
            <circle cx="120" cy="120" r="4" fill="#F7F4FF" />
          </svg>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-16 rounded-full bg-[#A66BFF]/80" />
            <div className="h-1.5 flex-1 rounded-full bg-[#F7F4FF]/[0.08]" />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="h-7 rounded-xl bg-[#4800FF]/20 border border-[#7538FF]/35" />
            <div className="h-7 rounded-xl bg-[#F7F4FF]/[0.04] border border-[#F7F4FF]/[0.08]" />
            <div className="h-7 rounded-xl bg-[#F7F4FF]/[0.04] border border-[#F7F4FF]/[0.08]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Abstract lyrical cadence & atmospheric light composition for Section C.
 */
export function ImmersionHarmonicComposition({ isEs }: { isEs: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-[460px] aspect-[5/4] flex items-center justify-center"
    >
      <div
        className="absolute inset-8 rounded-full blur-[72px] opacity-60 vybe-landing-halo-breathe"
        style={{
          background:
            'radial-gradient(circle at 52% 50%, rgba(117, 56, 255, 0.36), rgba(72, 0, 255, 0.18) 55%, transparent 78%)',
        }}
      />

      <div className="relative w-full h-full rounded-[28px] border border-[#F7F4FF]/[0.12] hover:border-[#A66BFF]/35 transition-colors duration-300 bg-gradient-to-br from-[#141022]/88 via-[#0E0B16]/88 to-[#08070D]/94 backdrop-blur-xl p-7 sm:p-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_28px_72px_rgba(3,2,10,0.75)] flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between">
          <span className="text-[11px] tracking-[0.2em] uppercase text-[#A66BFF] font-medium">
            LRCLIB · Canvas
          </span>
          <span className="text-[11px] text-[#AAA4B6]/80 font-medium">
            {isEs ? 'Sincronía visual' : 'Visual Sync'}
          </span>
        </div>

        <div className="space-y-4 my-auto py-4">
          <div className="h-2.5 w-[64%] rounded-full bg-[#F7F4FF]/[0.12]" />
          <div className="h-3.5 w-[88%] rounded-full bg-gradient-to-r from-[#F7F4FF] via-[#D8C2FF] to-[#A66BFF] shadow-[0_0_24px_rgba(166,107,255,0.48)]" />
          <div className="h-2.5 w-[72%] rounded-full bg-[#A66BFF]/35" />
          <div className="h-2 w-[52%] rounded-full bg-[#F7F4FF]/[0.1]" />
        </div>

        <svg
          viewBox="0 0 400 56"
          fill="none"
          className="w-full h-12 opacity-90"
        >
          <defs>
            <linearGradient id="vybeWaveStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4800FF" stopOpacity="0" />
              <stop offset="30%" stopColor="#7538FF" stopOpacity="0.68" />
              <stop offset="50%" stopColor="#A66BFF" stopOpacity="0.98" />
              <stop offset="70%" stopColor="#7538FF" stopOpacity="0.68" />
              <stop offset="100%" stopColor="#4800FF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 8 34 C 70 10, 120 50, 200 28 C 280 6, 330 46, 392 22"
            stroke="url(#vybeWaveStroke)"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M 8 24 C 85 44, 135 8, 200 32 C 265 54, 315 12, 392 34"
            stroke="url(#vybeWaveStroke)"
            strokeOpacity="0.4"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
