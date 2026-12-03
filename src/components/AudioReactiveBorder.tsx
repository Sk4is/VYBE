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
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let smoothBass = 0.24;
    let smoothMid = 0.16;
    let smoothTreble = 0.12;
    let phase1 = 0;
    let phase2 = 1.9;
    let phase3 = 3.7;
    let lastTime = performance.now();

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Evaluates thick organic wave depth (in pixels inward from an edge)
    const sampleWaveDepth = (
      u: number, // 0..1 along edge
      edgeSeed: number,
      baseDepth: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      p1: number,
      p2: number,
      p3: number
    ) => {
      // Traveling swell packets create organic peaks & valleys rather than uniform sinusoids
      const packetCenterA = (Math.sin(p1 * 0.27 + edgeSeed) + 1) * 0.5;
      const packetCenterB = (Math.cos(p1 * 0.19 + edgeSeed * 2.1) + 1) * 0.5;
      const swellEnv =
        0.52 +
        0.68 * Math.exp(-Math.pow((u - packetCenterA) * 3.1, 2)) +
        0.55 * Math.exp(-Math.pow((u - packetCenterB) * 3.6, 2));

      const broadSwell =
        (Math.sin(u * Math.PI * 3.1 + p1 + edgeSeed) * 0.55 +
          Math.cos(u * Math.PI * 4.7 - p1 * 0.8 + edgeSeed * 1.4) * 0.45 +
          0.65) *
        ampBass *
        swellEnv;

      const midUndulation =
        (Math.sin(u * Math.PI * 7.3 + p2 * 1.2 + edgeSeed * 0.7) * 0.6 +
          Math.cos(u * Math.PI * 10.9 - p2 * 0.85) * 0.4) *
        ampMid;

      const trebleCrest =
        Math.sin(u * Math.PI * 16.5 + p3 * 1.4 + edgeSeed) * ampTreble;

      // Softly flare near corners so corners blend seamlessly instead of forming hard boxes
      const cornerFlare =
        1 + 0.35 * Math.pow(Math.abs(u - 0.5) * 2, 2.2);

      return Math.max(
        10,
        (baseDepth + broadSwell + midUndulation + trebleCrest) * cornerFlare
      );
    };

    const drawEdgeOrganicLayer = (
      side: EdgeSide,
      edgeSeed: number,
      baseDepth: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      fillColorRgb: string,
      crestColorRgb: string,
      fillAlpha: number,
      crestAlpha: number,
      crestWidth: number,
      shadowRadius: number,
      phaseShift: number
    ) => {
      const steps = 64;
      const isHoriz = side === 'top' || side === 'bottom';
      const span = isHoriz ? width : height;
      const pts: Array<{ x: number; y: number }> = [];

      let maxReach = 0;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const posAlong = u * span;
        const depth = sampleWaveDepth(
          u,
          edgeSeed,
          baseDepth,
          ampBass,
          ampMid,
          ampTreble,
          phase1 + phaseShift,
          phase2 - phaseShift * 0.8,
          phase3 + phaseShift * 1.3
        );
        if (depth > maxReach) maxReach = depth;

        if (side === 'top') {
          pts.push({ x: posAlong, y: depth });
        } else if (side === 'bottom') {
          pts.push({ x: posAlong, y: height - depth });
        } else if (side === 'left') {
          pts.push({ x: depth, y: posAlong });
        } else {
          pts.push({ x: width - depth, y: posAlong });
        }
      }

      // 1. Volumetric translucent plasma fill from outer edge dissolving smoothly inward
      ctx.beginPath();
      if (side === 'top') {
        ctx.moveTo(-20, -20);
        ctx.lineTo(pts[0].x, pts[0].y);
      } else if (side === 'bottom') {
        ctx.moveTo(-20, height + 20);
        ctx.lineTo(pts[0].x, pts[0].y);
      } else if (side === 'left') {
        ctx.moveTo(-20, -20);
        ctx.lineTo(pts[0].x, pts[0].y);
      } else {
        ctx.moveTo(width + 20, -20);
        ctx.lineTo(pts[0].x, pts[0].y);
      }

      for (let i = 0; i < pts.length - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) * 0.5;
        const yc = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
      }
      const lastPt = pts[pts.length - 1];
      ctx.lineTo(lastPt.x, lastPt.y);

      if (side === 'top') {
        ctx.lineTo(width + 20, -20);
      } else if (side === 'bottom') {
        ctx.lineTo(width + 20, height + 20);
      } else if (side === 'left') {
        ctx.lineTo(-20, height + 20);
      } else {
        ctx.lineTo(width + 20, height + 20);
      }
      ctx.closePath();

      const grad =
        side === 'top'
          ? ctx.createLinearGradient(0, 0, 0, maxReach + 24)
          : side === 'bottom'
            ? ctx.createLinearGradient(0, height, 0, height - maxReach - 24)
            : side === 'left'
              ? ctx.createLinearGradient(0, 0, maxReach + 24, 0)
              : ctx.createLinearGradient(width, 0, width - maxReach - 24, 0);

      grad.addColorStop(0, `rgba(${fillColorRgb}, ${fillAlpha.toFixed(3)})`);
      grad.addColorStop(
        0.55,
        `rgba(${crestColorRgb}, ${(fillAlpha * 0.52).toFixed(3)})`
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fill();

      // 2. Soft thick neon fluid crest ribbon along the wave ridge
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) * 0.5;
        const yc = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
      }
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.strokeStyle = `rgba(${crestColorRgb}, ${crestAlpha.toFixed(3)})`;
      ctx.lineWidth = crestWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = `rgba(${crestColorRgb}, ${Math.min(0.95, crestAlpha * 1.4).toFixed(3)})`;
      ctx.shadowBlur = shadowRadius;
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
        smoothBass = 0.22;
        smoothMid = 0.14;
        smoothTreble = 0.08;
      } else if (bands.live) {
        // Real Web Audio AnalyserNode frequency response for authorized local audio
        const attack = bands.bass > smoothBass ? 0.36 : 0.14;
        smoothBass = smoothBass + (bands.bass - smoothBass) * attack;
        smoothMid = smoothMid * 0.78 + bands.mid * 0.22;
        smoothTreble = smoothTreble * 0.74 + bands.treble * 0.26;
      } else {
        // Expressive irregular procedural animation (YouTube IFrame does not expose audio frequencies)
        const t = now / 1000;
        const activity = playing ? 0.62 : 0.2;
        const surge =
          Math.pow((Math.sin(t * 1.18) + 1) * 0.5, 1.7) * 0.55 +
          Math.pow((Math.sin(t * 0.53 + 1.4) + 1) * 0.5, 1.4) * 0.45;
        const midDrift =
          (Math.sin(t * 1.72 + 0.8) + 1) * 0.28 +
          (Math.cos(t * 0.89 + 2.3) + 1) * 0.22;
        const shimmer = (Math.sin(t * 2.95) + 1) * 0.25 + 0.14;

        smoothBass = smoothBass * 0.91 + activity * (0.35 + surge * 0.65) * 0.09;
        smoothMid = smoothMid * 0.91 + activity * (0.3 + midDrift) * 0.09;
        smoothTreble = smoothTreble * 0.91 + activity * shimmer * 0.09;
      }

      if (!reducedMotion) {
        phase1 += dt * (0.88 + smoothMid * 1.85);
        phase2 += dt * (1.35 + smoothMid * 2.3);
        phase3 += dt * (2.05 + smoothTreble * 3.1);
      }

      ctx.clearRect(0, 0, width, height);

      const primaryRgb = readCssRgbVar('--vybe-primary', '222, 134, 48');
      const secondaryRgb = readCssRgbVar('--vybe-secondary', '76, 34, 22');
      const accentRgb = readCssRgbVar('--vybe-accent', '252, 194, 108');
      const glowRgb = readCssRgbVar('--vybe-glow', '238, 146, 54');

      // Responsive inward scale so waves visibly expand inward on pulses
      const baseDepth = (14 + smoothBass * 22) * int;
      const ampBass = (18 + smoothBass * 44) * int;
      const ampMid = (7 + smoothMid * 20) * int;
      const ampTreble = (2.5 + smoothTreble * 10) * int;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Soft volumetric corner aura pools so the wave edges melt seamlessly into the canvas
      const cornerAlpha = (0.18 + smoothBass * 0.26) * int;
      const drawCornerPool = (cx: number, cy: number, r: number, rgb: string) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(${rgb}, ${cornerAlpha.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(${rgb}, ${(cornerAlpha * 0.35).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(Math.max(0, cx - r), Math.max(0, cy - r), r * 2, r * 2);
      };

      const cornerR = Math.max(240, Math.min(width, height) * 0.44);
      drawCornerPool(0, 0, cornerR, accentRgb);
      drawCornerPool(width, 0, cornerR, glowRgb);
      drawCornerPool(0, height, cornerR, primaryRgb);
      drawCornerPool(width, height, cornerR, secondaryRgb);

      const edges: Array<{ side: EdgeSide; seed: number }> = [
        { side: 'top', seed: 0.4 },
        { side: 'right', seed: 1.9 },
        { side: 'bottom', seed: 3.3 },
        { side: 'left', seed: 4.8 },
      ];

      for (const edge of edges) {
        // Layer 1: Deep wide volumetric wave curtain
        drawEdgeOrganicLayer(
          edge.side,
          edge.seed,
          baseDepth * 1.15,
          ampBass,
          ampMid,
          ampTreble,
          primaryRgb,
          glowRgb,
          (0.18 + smoothBass * 0.22) * int,
          (0.24 + smoothBass * 0.26) * int,
          14 * int + 4,
          28,
          0
        );

        // Layer 2: Counter-flowing luminous harmonic crest
        drawEdgeOrganicLayer(
          edge.side,
          edge.seed + 1.25,
          baseDepth * 0.72,
          ampBass * 0.78,
          ampMid * 1.28,
          ampTreble * 1.45,
          glowRgb,
          accentRgb,
          (0.14 + smoothMid * 0.16) * int,
          (0.34 + smoothBass * 0.34) * int,
          4.5 * int + 1.5,
          14,
          1.75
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
      className="fixed inset-0 z-10 w-full h-full pointer-events-none select-none"
      aria-hidden="true"
    />
  );
}
