import { useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

export function ReactiveBorders() {
  const { settings, readAudioBands } = useVybe();

  const frameRef = useRef<HTMLDivElement | null>(null);
  const topGlowRef = useRef<HTMLDivElement | null>(null);
  const bottomGlowRef = useRef<HTMLDivElement | null>(null);
  const leftGlowRef = useRef<HTMLDivElement | null>(null);
  const rightGlowRef = useRef<HTMLDivElement | null>(null);
  const cornerSwirlRef = useRef<HTMLDivElement | null>(null);

  const intensity = Math.max(0, Math.min(1, settings.borderIntensity / 100));
  const enabled = settings.borderEnabled && intensity > 0.01;

  useEffect(() => {
    if (!enabled) return;

    let rafId = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const bands = readAudioBands();
      const t = (now - startTime) / 1000;

      if (bands.live && !settings.reducedMotion) {
        // Real Web Audio AnalyserNode smoothing
        smoothBass = smoothBass * 0.78 + bands.bass * 0.22;
        smoothMid = smoothMid * 0.82 + bands.mid * 0.18;
        smoothTreble = smoothTreble * 0.8 + bands.treble * 0.2;
      } else if (!settings.reducedMotion) {
        // Graceful ambient fallback when paused or signal restricted
        const ambientPulse = (Math.sin(t * 0.9) + 1) * 0.5;
        const ambientDrift = (Math.cos(t * 0.55) + 1) * 0.5;
        smoothBass = smoothBass * 0.92 + ambientPulse * 0.28 * 0.08;
        smoothMid = smoothMid * 0.92 + ambientDrift * 0.24 * 0.08;
        smoothTreble = smoothTreble * 0.92 + ambientPulse * 0.18 * 0.08;
      } else {
        smoothBass = 0.15;
        smoothMid = 0.12;
        smoothTreble = 0.1;
      }

      const bassGain = 0.72 + smoothBass * 1.15;
      const baseAlpha = Math.min(1, (0.34 + intensity * 0.56) * bassGain);
      const spreadPx = Math.round(28 + intensity * 42 + smoothBass * 34);
      const midShiftX = Math.sin(t * 0.65 + smoothMid * 2.5) * 14;
      const trebleShiftY = Math.cos(t * 0.8 + smoothTreble * 3.0) * 12;

      if (frameRef.current) {
        frameRef.current.style.opacity = baseAlpha.toFixed(3);
        frameRef.current.style.boxShadow = `
          inset 0 0 0 1.5px rgba(var(--vybe-accent), ${(0.32 + smoothBass * 0.35).toFixed(3)}),
          inset 0 0 ${spreadPx}px rgba(var(--vybe-glow), ${(0.28 * intensity + smoothBass * 0.26).toFixed(3)}),
          inset 0 0 ${Math.round(spreadPx * 1.7)}px rgba(var(--vybe-primary), ${(0.16 * intensity + smoothMid * 0.14).toFixed(3)})
        `;
      }

      if (topGlowRef.current) {
        topGlowRef.current.style.opacity = Math.min(
          1,
          0.35 + intensity * 0.45 + smoothBass * 0.35
        ).toFixed(3);
        topGlowRef.current.style.transform = `translate3d(${midShiftX.toFixed(1)}px, 0, 0)`;
      }

      if (bottomGlowRef.current) {
        bottomGlowRef.current.style.opacity = Math.min(
          1,
          0.42 + intensity * 0.45 + smoothBass * 0.38
        ).toFixed(3);
        bottomGlowRef.current.style.transform = `translate3d(${(-midShiftX).toFixed(1)}px, 0, 0)`;
      }

      if (leftGlowRef.current) {
        leftGlowRef.current.style.opacity = Math.min(
          1,
          0.32 + intensity * 0.42 + smoothMid * 0.28
        ).toFixed(3);
        leftGlowRef.current.style.transform = `translate3d(0, ${trebleShiftY.toFixed(1)}px, 0)`;
      }

      if (rightGlowRef.current) {
        rightGlowRef.current.style.opacity = Math.min(
          1,
          0.32 + intensity * 0.42 + smoothTreble * 0.28
        ).toFixed(3);
        rightGlowRef.current.style.transform = `translate3d(0, ${(-trebleShiftY).toFixed(1)}px, 0)`;
      }

      if (cornerSwirlRef.current) {
        cornerSwirlRef.current.style.opacity = Math.min(
          1,
          0.25 + intensity * 0.4 + smoothBass * 0.35
        ).toFixed(3);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, intensity, readAudioBands, settings.reducedMotion]);

  if (!enabled) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Perimeter Neon/Ambient Edge Glow */}
      <div
        ref={frameRef}
        className="absolute inset-1 sm:inset-1.5 rounded-[22px] transition-colors duration-700"
      />

      {/* Top & Bottom Edge Blooms */}
      <div
        ref={topGlowRef}
        className="absolute inset-x-[-10%] top-0 h-28"
        style={{
          background:
            'radial-gradient(ellipse 65% 100% at 50% 0%, rgba(var(--vybe-accent), 0.42) 0%, rgba(var(--vybe-glow), 0.16) 48%, transparent 100%)',
        }}
      />
      <div
        ref={bottomGlowRef}
        className="absolute inset-x-[-10%] bottom-0 h-32"
        style={{
          background:
            'radial-gradient(ellipse 65% 100% at 50% 100%, rgba(var(--vybe-primary), 0.48) 0%, rgba(var(--vybe-glow), 0.2) 50%, transparent 100%)',
        }}
      />

      {/* Left & Right Edge Blooms */}
      <div
        ref={leftGlowRef}
        className="absolute inset-y-[-10%] left-0 w-24"
        style={{
          background:
            'radial-gradient(ellipse 100% 60% at 0% 50%, rgba(var(--vybe-accent), 0.36) 0%, transparent 100%)',
        }}
      />
      <div
        ref={rightGlowRef}
        className="absolute inset-y-[-10%] right-0 w-24"
        style={{
          background:
            'radial-gradient(ellipse 100% 60% at 100% 50%, rgba(var(--vybe-primary), 0.36) 0%, transparent 100%)',
        }}
      />

      {/* Corner Accent Flares (brightest near corners as in Images 1 & 3) */}
      <div
        ref={cornerSwirlRef}
        className="absolute inset-0"
        style={{
          background: `
            radial-gradient(circle at 0% 0%, rgba(var(--vybe-accent), 0.32) 0%, transparent 22%),
            radial-gradient(circle at 100% 0%, rgba(var(--vybe-glow), 0.3) 0%, transparent 22%),
            radial-gradient(circle at 0% 100%, rgba(var(--vybe-primary), 0.34) 0%, transparent 24%),
            radial-gradient(circle at 100% 100%, rgba(var(--vybe-accent), 0.34) 0%, transparent 24%)
          `,
        }}
      />
    </div>
  );
}
