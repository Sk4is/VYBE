import { useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

function readCssRgbVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

export function AudioReactiveBorder() {
  const { settings, readAudioBands, isPlaying } = useVybe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const intensity = Math.max(0, Math.min(1, settings.borderIntensity / 100));
  const enabled = settings.borderEnabled && intensity > 0.01;

  const stateRef = useRef({
    isPlaying,
    intensity,
    reducedMotion: settings.reducedMotion,
    audioReactive: settings.borderAudioReactive,
  });
  stateRef.current = {
    isPlaying,
    intensity,
    reducedMotion: settings.reducedMotion,
    audioReactive: settings.borderAudioReactive,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let smoothBass = 0.2;
    let smoothMid = 0.14;
    let smoothTreble = 0.1;
    let phase1 = 0;
    let phase2 = 1.7;
    let phase3 = 3.1;
    let lastTime = performance.now();

    const buildOrganicPerimeterWave = (
      w: number,
      h: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      p1: number,
      p2: number,
      p3: number,
      phaseShift: number,
      envelopeGain = 1
    ): Array<{ x: number; y: number }> => {
      const points: Array<{ x: number; y: number }> = [];
      const perim = 2 * (w + h);
      const steps = 260;

      for (let i = 0; i < steps; i++) {
        const sNorm = i / steps;
        const d = sNorm * perim;
        const theta = sNorm * Math.PI * 2;

        // Multi-harmonic organic peaks & valleys (incommensurate frequencies prevent rigid symmetry)
        const swell =
          Math.sin(theta * 3 + p1 * 0.8 + phaseShift) * 0.55 +
          Math.cos(theta * 5 - p1 * 1.15 + phaseShift * 0.6) * 0.45;
        const midWave =
          Math.sin(theta * 9 + p2 * 1.25 - phaseShift) * 0.6 +
          Math.cos(theta * 14 - p2 * 0.9 + phaseShift * 1.3) * 0.4;
        const fineRipple =
          Math.sin(theta * 23 + p3 * 1.5 + phaseShift) * 0.55 +
          Math.cos(theta * 31 - p3 * 1.2) * 0.45;

        // Rectified organic cresting so waves surge inward like live audio energy
        const rawWave =
          Math.max(-0.25, swell) * ampBass +
          midWave * ampMid +
          fineRipple * ampTreble;

        const disp = Math.max(2, (6 + ampBass * 0.42 + rawWave) * envelopeGain);

        let x = 0;
        let y = 0;

        if (d < w) {
          const cornerEase = Math.min(d, w - d, 72) / 72;
          const eased = 0.5 + 0.5 * cornerEase;
          x = d;
          y = disp * eased;
        } else if (d < w + h) {
          const local = d - w;
          const cornerEase = Math.min(local, h - local, 72) / 72;
          const eased = 0.5 + 0.5 * cornerEase;
          x = w - disp * eased;
          y = local;
        } else if (d < 2 * w + h) {
          const local = d - (w + h);
          const cornerEase = Math.min(local, w - local, 72) / 72;
          const eased = 0.5 + 0.5 * cornerEase;
          x = w - local;
          y = h - disp * eased;
        } else {
          const local = d - (2 * w + h);
          const cornerEase = Math.min(local, h - local, 72) / 72;
          const eased = 0.5 + 0.5 * cornerEase;
          x = disp * eased;
          y = h - local;
        }

        points.push({ x, y });
      }

      return points;
    };

    const traceClosedSpline = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      const last = pts[pts.length - 1];
      const first = pts[0];
      ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
      for (let i = 0; i < pts.length; i++) {
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        ctx.quadraticCurveTo(
          curr.x,
          curr.y,
          (curr.x + next.x) * 0.5,
          (curr.y + next.y) * 0.5
        );
      }
      ctx.closePath();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const {
        isPlaying: playing,
        intensity: int,
        reducedMotion,
        audioReactive,
      } = stateRef.current;

      const bands = audioReactive
        ? readAudioBands()
        : { bass: 0, mid: 0, treble: 0, overall: 0, live: false };

      if (reducedMotion) {
        smoothBass = 0.24;
        smoothMid = 0.14;
        smoothTreble = 0.08;
      } else if (bands.live) {
        // Real Web Audio AnalyserNode frequency smoothing (fast attack, musical release)
        const attack = bands.bass > smoothBass ? 0.34 : 0.14;
        smoothBass = smoothBass + (bands.bass - smoothBass) * attack;
        smoothMid = smoothMid * 0.8 + bands.mid * 0.2;
        smoothTreble = smoothTreble * 0.75 + bands.treble * 0.25;
      } else {
        // Procedural multi-oscillator ambient fallback (used for cross-origin YouTube or paused)
        const t = now / 1000;
        const energy = playing ? 0.48 : 0.18;
        const pulse =
          Math.pow((Math.sin(t * 1.45) + 1) * 0.5, 1.8) * 0.6 +
          (Math.sin(t * 0.67 + 1.1) + 1) * 0.2;
        const midDrift =
          (Math.sin(t * 2.1 + 0.5) + 1) * 0.28 +
          (Math.cos(t * 0.93) + 1) * 0.22;
        const shimmer = (Math.sin(t * 3.8) + 1) * 0.25 + 0.15;

        smoothBass = smoothBass * 0.9 + energy * (0.42 + pulse * 0.58) * 0.1;
        smoothMid = smoothMid * 0.9 + energy * (0.35 + midDrift) * 0.1;
        smoothTreble = smoothTreble * 0.9 + energy * shimmer * 0.1;
      }

      if (!reducedMotion) {
        phase1 += dt * (1.05 + smoothMid * 2.3);
        phase2 += dt * (1.6 + smoothMid * 2.9);
        phase3 += dt * (2.4 + smoothTreble * 3.8);
      }

      ctx.clearRect(0, 0, width, height);

      const primaryRgb = readCssRgbVar('--vybe-primary', '212, 134, 58');
      const secondaryRgb = readCssRgbVar('--vybe-secondary', '48, 56, 84');
      const accentRgb = readCssRgbVar('--vybe-accent', '245, 178, 102');
      const glowRgb = readCssRgbVar('--vybe-glow', '224, 142, 66');

      const ampBass = (10 + smoothBass * 42) * int;
      const ampMid = (4 + smoothMid * 16) * int;
      const ampTreble = (1.8 + smoothTreble * 9.5) * int;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Corner atmospheric light diffusion blooms
      const cornerAlpha = (0.16 + smoothBass * 0.24) * int;
      const drawCornerBloom = (cx: number, cy: number, r: number, rgb: string) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(${rgb}, ${cornerAlpha.toFixed(3)})`);
        g.addColorStop(0.45, `rgba(${rgb}, ${(cornerAlpha * 0.36).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(Math.max(0, cx - r), Math.max(0, cy - r), r * 2, r * 2);
      };

      const cornerR = Math.max(220, Math.min(width, height) * 0.4);
      drawCornerBloom(0, 0, cornerR, accentRgb);
      drawCornerBloom(width, 0, cornerR, glowRgb);
      drawCornerBloom(0, height, cornerR, primaryRgb);
      drawCornerBloom(width, height, cornerR, secondaryRgb);

      // Wave Ribbon A (primary surging sound wave)
      const waveA = buildOrganicPerimeterWave(
        width,
        height,
        ampBass,
        ampMid,
        ampTreble,
        phase1,
        phase2,
        phase3,
        0,
        1
      );

      // Soft translucent plasma band from viewport edge inward to wave A
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      const lastA = waveA[waveA.length - 1];
      const firstA = waveA[0];
      ctx.moveTo((lastA.x + firstA.x) * 0.5, (lastA.y + firstA.y) * 0.5);
      for (let i = 0; i < waveA.length; i++) {
        const curr = waveA[i];
        const next = waveA[(i + 1) % waveA.length];
        ctx.quadraticCurveTo(
          curr.x,
          curr.y,
          (curr.x + next.x) * 0.5,
          (curr.y + next.y) * 0.5
        );
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${primaryRgb}, ${((0.14 + smoothBass * 0.18) * int).toFixed(3)})`;
      ctx.fill('evenodd');

      // Outer wide diffused glow halo
      traceClosedSpline(waveA);
      ctx.strokeStyle = `rgba(${glowRgb}, ${((0.22 + smoothBass * 0.25) * int).toFixed(3)})`;
      ctx.lineWidth = 26 * int + 5;
      ctx.shadowColor = `rgba(${glowRgb}, ${(0.62 * int).toFixed(3)})`;
      ctx.shadowBlur = 32;
      ctx.stroke();

      // Core primary luminous filament
      traceClosedSpline(waveA);
      ctx.strokeStyle = `rgba(${accentRgb}, ${((0.42 + smoothBass * 0.36) * int).toFixed(3)})`;
      ctx.lineWidth = 6 * int + 1.5;
      ctx.shadowColor = `rgba(${accentRgb}, ${(0.82 * int).toFixed(3)})`;
      ctx.shadowBlur = 14;
      ctx.stroke();

      // Wave Ribbon B (counter-flowing secondary harmonic ribbon)
      const waveB = buildOrganicPerimeterWave(
        width,
        height,
        ampBass * 0.85,
        ampMid * 1.25,
        ampTreble * 1.35,
        -phase1 * 0.85,
        phase2 * 1.15,
        -phase3,
        2.15,
        0.82
      );
      traceClosedSpline(waveB);
      ctx.strokeStyle = `rgba(${primaryRgb}, ${((0.35 + smoothMid * 0.34) * int).toFixed(3)})`;
      ctx.lineWidth = 3 * int + 1;
      ctx.shadowColor = `rgba(${primaryRgb}, ${(0.65 * int).toFixed(3)})`;
      ctx.shadowBlur = 12;
      ctx.stroke();

      // Wave Ribbon C (fine treble energy filament)
      const waveC = buildOrganicPerimeterWave(
        width,
        height,
        ampBass * 0.62,
        ampMid * 0.9,
        ampTreble * 1.75,
        phase1 * 1.3,
        -phase2 * 0.8,
        phase3 * 1.35,
        4.1,
        0.65
      );
      traceClosedSpline(waveC);
      ctx.strokeStyle = `rgba(${accentRgb}, ${((0.48 + smoothTreble * 0.4) * int).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.shadowBlur = 7;
      ctx.stroke();

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, readAudioBands]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-10 w-full h-full pointer-events-none select-none"
      aria-hidden="true"
    />
  );
}
