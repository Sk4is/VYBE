import { useEffect, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

function readCssRgbVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

type EdgeSide = 'top' | 'bottom' | 'left' | 'right';

export function AudioReactiveBorder() {
  const { settings, readAudioBands, isPlaying, currentTrack, audioAnalyserAvailable } =
    useVybe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const intensity = Math.max(0, Math.min(1, settings.borderIntensity / 100));
  const enabled = settings.borderEnabled && intensity > 0.01;
  const diagnosticMode =
    currentTrack.sourceType === 'demo' &&
    audioAnalyserAvailable &&
    isPlaying &&
    settings.borderAudioReactive
      ? 'REAL AUDIO ANALYSIS'
      : 'AMBIENT FALLBACK';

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
    let phase2 = 2.1;
    let phase3 = 4.2;
    let lastTime = performance.now();

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Fine organic waveform displacement (2px to ~14px inward from screen perimeter)
    const sampleThinEdgeOffset = (
      u: number,
      edgeSeed: number,
      baseMargin: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      p1: number,
      p2: number,
      p3: number
    ) => {
      const packetA = (Math.sin(p1 * 0.34 + edgeSeed) + 1) * 0.5;
      const packetB = (Math.cos(p1 * 0.23 + edgeSeed * 1.9) + 1) * 0.5;
      const localizedEnv =
        0.38 +
        0.62 * Math.exp(-Math.pow((u - packetA) * 5.2, 2)) +
        0.48 * Math.exp(-Math.pow((u - packetB) * 6.4, 2));

      const lowWave =
        (Math.sin(u * Math.PI * 5.0 + p1 + edgeSeed) * 0.5 + 0.5) *
        ampBass *
        localizedEnv;
      const midWave =
        (Math.sin(u * Math.PI * 11.0 + p2 * 1.15 + edgeSeed * 0.7) * 0.55 +
          Math.cos(u * Math.PI * 17.0 - p2 * 0.9) * 0.45 +
          0.5) *
        ampMid *
        0.55;
      const microRipple =
        (Math.sin(u * Math.PI * 29.0 + p3 * 1.35 + edgeSeed) * 0.5 + 0.5) *
        ampTreble;

      // Taper smoothly right at screen corners for crisp continuity
      const edgeTaper = 0.45 + 0.55 * Math.sin(u * Math.PI);

      return Math.max(
        1.5,
        baseMargin + (lowWave + midWave + microRipple) * edgeTaper
      );
    };

    const drawThinNeonEdge = (
      side: EdgeSide,
      edgeSeed: number,
      baseMargin: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      lineRgb: string,
      glowRgb: string,
      lineAlpha: number,
      lineWidth: number,
      glowRadius: number,
      washAlpha: number,
      phaseShift: number
    ) => {
      const steps = 84;
      const isHoriz = side === 'top' || side === 'bottom';
      const span = isHoriz ? width : height;
      const pts: Array<{ x: number; y: number }> = [];

      let maxOffset = 0;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const pos = u * span;
        const off = sampleThinEdgeOffset(
          u,
          edgeSeed,
          baseMargin,
          ampBass,
          ampMid,
          ampTreble,
          phase1 + phaseShift,
          phase2 - phaseShift * 0.7,
          phase3 + phaseShift * 1.2
        );
        if (off > maxOffset) maxOffset = off;

        if (side === 'top') pts.push({ x: pos, y: off });
        else if (side === 'bottom') pts.push({ x: pos, y: height - off });
        else if (side === 'left') pts.push({ x: off, y: pos });
        else pts.push({ x: width - off, y: pos });
      }

      // 1. Subtle ultra-thin inner halo wash (stays within ~2-16px of edge)
      if (washAlpha > 0.005) {
        ctx.beginPath();
        if (side === 'top') ctx.moveTo(0, 0);
        else if (side === 'bottom') ctx.moveTo(0, height);
        else if (side === 'left') ctx.moveTo(0, 0);
        else ctx.moveTo(width, 0);

        ctx.lineTo(pts[0].x, pts[0].y);
        for (let i = 0; i < pts.length - 1; i++) {
          const xc = (pts[i].x + pts[i + 1].x) * 0.5;
          const yc = (pts[i].y + pts[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);

        if (side === 'top') ctx.lineTo(width, 0);
        else if (side === 'bottom') ctx.lineTo(width, height);
        else if (side === 'left') ctx.lineTo(0, height);
        else ctx.lineTo(width, height);
        ctx.closePath();

        const g =
          side === 'top'
            ? ctx.createLinearGradient(0, 0, 0, maxOffset + 4)
            : side === 'bottom'
              ? ctx.createLinearGradient(0, height, 0, height - maxOffset - 4)
              : side === 'left'
                ? ctx.createLinearGradient(0, 0, maxOffset + 4, 0)
                : ctx.createLinearGradient(width, 0, width - maxOffset - 4, 0);
        g.addColorStop(0, `rgba(${glowRgb}, ${washAlpha.toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fill();
      }

      // 2. Fine luminous neon filament
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) * 0.5;
        const yc = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.strokeStyle = `rgba(${lineRgb}, ${lineAlpha.toFixed(3)})`;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = `rgba(${glowRgb}, ${Math.min(0.85, lineAlpha * 1.15).toFixed(3)})`;
      ctx.shadowBlur = glowRadius;
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    const render = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = requestAnimationFrame(render);
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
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
        smoothBass = 0.16;
        smoothMid = 0.1;
        smoothTreble = 0.06;
      } else if (bands.live) {
        // Real Web Audio AnalyserNode frequency response for authorized local demo audio
        const attack = bands.bass > smoothBass ? 0.36 : 0.14;
        smoothBass = smoothBass + (bands.bass - smoothBass) * attack;
        smoothMid = smoothMid * 0.78 + bands.mid * 0.22;
        smoothTreble = smoothTreble * 0.74 + bands.treble * 0.26;
      } else {
        // Expressive procedural ambient fallback (YouTube IFrame does not expose audio frequencies)
        const t = now / 1000;
        const activity = playing ? 0.55 : 0.18;
        const swell =
          (Math.sin(t * 1.12) + 1) * 0.26 +
          (Math.sin(t * 0.48 + 1.3) + 1) * 0.22;
        const ripple =
          (Math.sin(t * 1.65 + 0.7) + 1) * 0.22 +
          (Math.cos(t * 0.85 + 2.1) + 1) * 0.18;
        const shimmer = (Math.sin(t * 2.7) + 1) * 0.22 + 0.1;

        smoothBass = smoothBass * 0.92 + activity * swell * 0.08;
        smoothMid = smoothMid * 0.92 + activity * ripple * 0.08;
        smoothTreble = smoothTreble * 0.92 + activity * shimmer * 0.08;
      }

      if (!reducedMotion) {
        phase1 += dt * (0.85 + smoothMid * 1.4);
        phase2 += dt * (1.28 + smoothMid * 1.9);
        phase3 += dt * (1.95 + smoothTreble * 2.5);
      }

      ctx.clearRect(0, 0, width, height);

      const primaryRgb = readCssRgbVar('--vybe-primary', '212, 134, 58');
      const accentRgb = readCssRgbVar('--vybe-accent', '245, 182, 110');
      const glowRgb = readCssRgbVar('--vybe-glow', '224, 142, 66');

      // Constrained fine edge range: max ~14px inward peak so video remains completely unobstructed
      const baseMargin = 2.0;
      const ampBass = (3.5 + smoothBass * 7.5) * int;
      const ampMid = (2.0 + smoothMid * 4.5) * int;
      const ampTreble = (0.8 + smoothTreble * 2.4) * int;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const edges: Array<{ side: EdgeSide; seed: number }> = [
        { side: 'top', seed: 0.3 },
        { side: 'right', seed: 1.7 },
        { side: 'bottom', seed: 3.1 },
        { side: 'left', seed: 4.5 },
      ];

      for (const edge of edges) {
        // Primary crisp luminous line with subtle inner halo
        drawThinNeonEdge(
          edge.side,
          edge.seed,
          baseMargin,
          ampBass,
          ampMid,
          ampTreble,
          primaryRgb,
          glowRgb,
          (0.42 + smoothBass * 0.34) * int,
          1.4,
          12 * int + 4,
          (0.11 + smoothBass * 0.09) * int,
          0
        );

        // Secondary delicate harmonic filament
        drawThinNeonEdge(
          edge.side,
          edge.seed + 1.15,
          baseMargin + 1.0,
          ampBass * 0.68,
          ampMid * 1.15,
          ampTreble * 1.25,
          accentRgb,
          accentRgb,
          (0.28 + smoothMid * 0.28) * int,
          0.95,
          7 * int + 2,
          0,
          1.65
        );
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, readAudioBands]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      data-audio-analysis={diagnosticMode}
      className="fixed inset-0 z-10 w-full h-full pointer-events-none select-none"
      aria-hidden="true"
    />
  );
}
