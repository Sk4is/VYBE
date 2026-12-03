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

  const stateRef = useRef({ isPlaying, intensity, reducedMotion: settings.reducedMotion });
  stateRef.current = {
    isPlaying,
    intensity,
    reducedMotion: settings.reducedMotion,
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

    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    let phase1 = 0;
    let phase2 = 0;
    let phase3 = 0;
    let lastTime = performance.now();

    const buildWavePoints = (
      w: number,
      h: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      p1: number,
      p2: number,
      p3: number,
      baseInset: number,
      phaseOffset = 0
    ): Array<{ x: number; y: number }> => {
      const points: Array<{ x: number; y: number }> = [];
      const perim = 2 * (w + h);
      const steps = 220;

      const waveAt = (sNorm: number) => {
        const angle = sNorm * Math.PI * 2;
        const w1 = Math.sin(angle * 5 + p1 + phaseOffset) * ampBass * 0.62;
        const w2 = Math.cos(angle * 8 - p2 + phaseOffset * 0.7) * ampBass * 0.38;
        const w3 = Math.sin(angle * 13 + p2 * 1.4 - phaseOffset) * ampMid;
        const w4 = Math.cos(angle * 21 - p3 + phaseOffset * 1.3) * ampTreble;
        return baseInset + Math.max(0, w1 + w2 + w3 + w4 + ampBass * 0.35);
      };

      for (let i = 0; i < steps; i++) {
        const sNorm = i / steps;
        const d = sNorm * perim;
        const disp = waveAt(sNorm);

        let x = 0;
        let y = 0;

        if (d < w) {
          // Top edge
          const cornerBlend = Math.min(d, w - d, 48) / 48;
          x = d;
          y = disp * (0.45 + 0.55 * cornerBlend);
        } else if (d < w + h) {
          // Right edge
          const local = d - w;
          const cornerBlend = Math.min(local, h - local, 48) / 48;
          x = w - disp * (0.45 + 0.55 * cornerBlend);
          y = local;
        } else if (d < 2 * w + h) {
          // Bottom edge
          const local = d - (w + h);
          const cornerBlend = Math.min(local, w - local, 48) / 48;
          x = w - local;
          y = h - disp * (0.45 + 0.55 * cornerBlend);
        } else {
          // Left edge
          const local = d - (2 * w + h);
          const cornerBlend = Math.min(local, h - local, 48) / 48;
          x = disp * (0.45 + 0.55 * cornerBlend);
          y = h - local;
        }

        points.push({ x, y });
      }

      return points;
    };

    const traceSmoothClosedWave = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      const last = pts[pts.length - 1];
      const first = pts[0];
      ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);

      for (let i = 0; i < pts.length; i++) {
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        const mx = (curr.x + next.x) * 0.5;
        const my = (curr.y + next.y) * 0.5;
        ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
      }
      ctx.closePath();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const { isPlaying: playing, intensity: int, reducedMotion } = stateRef.current;
      const bands = readAudioBands();

      if (reducedMotion) {
        smoothBass = 0.22;
        smoothMid = 0.12;
        smoothTreble = 0.08;
      } else if (bands.live) {
        // Real Web Audio API AnalyserNode band smoothing
        smoothBass = smoothBass * 0.76 + bands.bass * 0.24;
        smoothMid = smoothMid * 0.8 + bands.mid * 0.2;
        smoothTreble = smoothTreble * 0.78 + bands.treble * 0.22;
      } else {
        // Gentle organic ambient wave fallback (for YouTube or paused state)
        const t = now / 1000;
        const targetEnergy = playing ? 0.36 : 0.16;
        const breathe = (Math.sin(t * 0.85) + 1) * 0.5;
        const drift = (Math.cos(t * 0.55) + 1) * 0.5;
        smoothBass = smoothBass * 0.92 + (targetEnergy * (0.55 + breathe * 0.45)) * 0.08;
        smoothMid = smoothMid * 0.92 + (targetEnergy * (0.45 + drift * 0.55)) * 0.08;
        smoothTreble = smoothTreble * 0.92 + (targetEnergy * 0.4) * 0.08;
      }

      if (!reducedMotion) {
        phase1 += dt * (0.85 + smoothMid * 1.9);
        phase2 += dt * (1.25 + smoothMid * 2.4);
        phase3 += dt * (1.8 + smoothTreble * 3.1);
      }

      ctx.clearRect(0, 0, width, height);

      const primaryRgb = readCssRgbVar('--vybe-primary', '212, 134, 58');
      const accentRgb = readCssRgbVar('--vybe-accent', '245, 178, 102');
      const glowRgb = readCssRgbVar('--vybe-glow', '224, 142, 66');

      const ampBass = (8 + smoothBass * 34) * int;
      const ampMid = (3 + smoothMid * 12) * int;
      const ampTreble = (1.5 + smoothTreble * 7) * int;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Soft outer corner & edge diffusion clouds
      const cornerAlpha = (0.14 + smoothBass * 0.22) * int;
      const drawCornerGlow = (cx: number, cy: number, r: number, rgb: string) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(${rgb}, ${cornerAlpha.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(${rgb}, ${(cornerAlpha * 0.35).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(Math.max(0, cx - r), Math.max(0, cy - r), r * 2, r * 2);
      };

      const cornerRadius = Math.max(200, Math.min(width, height) * 0.36);
      drawCornerGlow(0, 0, cornerRadius, accentRgb);
      drawCornerGlow(width, 0, cornerRadius, glowRgb);
      drawCornerGlow(0, height, cornerRadius, primaryRgb);
      drawCornerGlow(width, height, cornerRadius, accentRgb);

      // Primary flowing wave ribbon
      const mainPts = buildWavePoints(
        width,
        height,
        ampBass,
        ampMid,
        ampTreble,
        phase1,
        phase2,
        phase3,
        4,
        0
      );

      // Soft diffusion outer stroke (evenodd fill between viewport edge & wave curve)
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      const lastM = mainPts[mainPts.length - 1];
      const firstM = mainPts[0];
      ctx.moveTo((lastM.x + firstM.x) * 0.5, (lastM.y + firstM.y) * 0.5);
      for (let i = 0; i < mainPts.length; i++) {
        const curr = mainPts[i];
        const next = mainPts[(i + 1) % mainPts.length];
        ctx.quadraticCurveTo(
          curr.x,
          curr.y,
          (curr.x + next.x) * 0.5,
          (curr.y + next.y) * 0.5
        );
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${primaryRgb}, ${((0.13 + smoothBass * 0.16) * int).toFixed(3)})`;
      ctx.fill('evenodd');

      // Layer 1: Wide diffused glow wave
      traceSmoothClosedWave(mainPts);
      ctx.strokeStyle = `rgba(${glowRgb}, ${((0.2 + smoothBass * 0.24) * int).toFixed(3)})`;
      ctx.lineWidth = 22 * int + 4;
      ctx.shadowColor = `rgba(${glowRgb}, ${(0.55 * int).toFixed(3)})`;
      ctx.shadowBlur = 26;
      ctx.stroke();

      // Layer 2: Mid-width luminous ribbon
      traceSmoothClosedWave(mainPts);
      ctx.strokeStyle = `rgba(${accentRgb}, ${((0.36 + smoothBass * 0.32) * int).toFixed(3)})`;
      ctx.lineWidth = 7 * int + 1.5;
      ctx.shadowColor = `rgba(${accentRgb}, ${(0.75 * int).toFixed(3)})`;
      ctx.shadowBlur = 14;
      ctx.stroke();

      // Layer 3: Secondary phase-shifted harmonic crest wave
      const secondaryPts = buildWavePoints(
        width,
        height,
        ampBass * 0.78,
        ampMid * 1.15,
        ampTreble * 1.25,
        phase1 * 0.9,
        phase2 * 1.1,
        phase3,
        3,
        1.55
      );
      traceSmoothClosedWave(secondaryPts);
      ctx.strokeStyle = `rgba(${accentRgb}, ${((0.46 + smoothTreble * 0.36) * int).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.shadowBlur = 8;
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
