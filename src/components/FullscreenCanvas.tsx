import { useEffect, useMemo, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

type VisualizerScene = 'aurora' | 'nebula' | 'caustics' | 'horizon';

function hashTrackSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function readCssRgbTuple(name: string, fallback: [number, number, number]): [number, number, number] {
  if (typeof document === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const parts = raw.split(',').map((n) => Number(n.trim()));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

export function FullscreenCanvas() {
  const { currentTrack, currentAlbum, settings, isPlaying, readAudioBands } =
    useVybe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ nx: 0, ny: 0, tx: 0, ty: 0 });

  const isLyricsOnly = settings.visualMode === 'lyrics-only';
  const isVideoBg =
    settings.backgroundMode === 'video' &&
    currentTrack.sourceType === 'youtube' &&
    !isLyricsOnly;
  const intensity = Math.max(0, Math.min(1, settings.backgroundIntensity / 100));
  const motionEnabled = !settings.reducedMotion && intensity > 0.04;
  const activeArtwork = currentTrack.artwork || currentAlbum?.artwork || '';

  const sceneStyle: VisualizerScene = useMemo(() => {
    const scenes: VisualizerScene[] = ['aurora', 'nebula', 'caustics', 'horizon'];
    const seed = hashTrackSeed(`${currentTrack.id}:${currentTrack.title}`);
    return scenes[seed % scenes.length];
  }, [currentTrack.id, currentTrack.title]);

  const stateRef = useRef({
    intensity,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    sceneStyle,
  });
  stateRef.current = {
    intensity,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    sceneStyle,
  };

  // Smooth GPU pointer tracking for scene parallax
  useEffect(() => {
    if (!motionEnabled) return;
    const handleMove = (e: PointerEvent) => {
      pointerRef.current.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, [motionEnabled]);

  // 60 FPS Generative Living Music Visualizer Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      // Half-res HiDPI scaling keeps fluid gradients & waves razor-smooth at 60 FPS
      const scale = Math.min(window.devicePixelRatio || 1, 1.25);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * scale);
      canvas.height = Math.floor(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const dustParticles = Array.from({ length: 48 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: (i % 4) * 0.55 + 0.65,
      speed: 0.018 + (i % 7) * 0.008,
      driftPhase: i * 0.7,
      alpha: 0.14 + (i % 5) * 0.08,
    }));

    let t = 0;
    let lastTime = performance.now();
    let smoothEnergy = 0.25;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const {
        intensity: int,
        motionEnabled: motion,
        isPlaying: playing,
        isLyricsOnly: lyricsOnly,
        isVideoBg: videoBg,
        sceneStyle: scene,
      } = stateRef.current;

      const bands = readAudioBands();
      const targetEnergy = bands.live
        ? 0.2 + bands.overall * 0.9
        : playing
          ? 0.42 + (Math.sin(now * 0.0014) + 1) * 0.14
          : 0.18;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.08;

      if (motion) {
        t += dt * (0.48 + smoothEnergy * 0.85);
      }

      pointerRef.current.nx += (pointerRef.current.tx - pointerRef.current.nx) * 0.04;
      pointerRef.current.ny += (pointerRef.current.ty - pointerRef.current.ny) * 0.04;
      const px = pointerRef.current.nx * 36 * int;
      const py = pointerRef.current.ny * 28 * int;

      const primary = readCssRgbTuple('--vybe-primary', [212, 134, 58]);
      const secondary = readCssRgbTuple('--vybe-secondary', [36, 48, 66]);
      const accent = readCssRgbTuple('--vybe-accent', [245, 182, 110]);
      const glow = readCssRgbTuple('--vybe-glow', [224, 142, 66]);
      const deep = readCssRgbTuple('--vybe-deep', [14, 18, 28]);

      const rgba = (rgb: [number, number, number], a: number) =>
        `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;

      // Base deep chromatic atmosphere
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, rgba(deep, 1));
      bgGrad.addColorStop(0.55, rgba([Math.max(6, Math.round(deep[0] * 0.7)), Math.max(8, Math.round(deep[1] * 0.7)), Math.max(12, Math.round(deep[2] * 0.85))], 1));
      bgGrad.addColorStop(1, 'rgb(4, 5, 9)');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const masterAlpha = (videoBg ? 0.38 : 0.75 + int * 0.25);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Fluid organic gradient blobs present across all scenes
      const blobs = [
        {
          cx: width * (0.24 + Math.sin(t * 0.42) * 0.12) + px * 0.8,
          cy: height * (0.3 + Math.cos(t * 0.36) * 0.14) + py * 0.8,
          r: Math.max(width, height) * (0.48 + smoothEnergy * 0.12),
          rgb: primary,
          alpha: (lyricsOnly ? 0.56 : 0.42) * masterAlpha,
        },
        {
          cx: width * (0.76 + Math.cos(t * 0.31) * 0.14) - px * 0.6,
          cy: height * (0.68 + Math.sin(t * 0.47) * 0.12) - py * 0.6,
          r: Math.max(width, height) * (0.52 + smoothEnergy * 0.1),
          rgb: secondary,
          alpha: (lyricsOnly ? 0.62 : 0.46) * masterAlpha,
        },
        {
          cx: width * (0.52 + Math.sin(t * 0.55 + 1.8) * 0.16) + px * 0.4,
          cy: height * (0.45 + Math.cos(t * 0.38 + 0.9) * 0.16) + py * 0.4,
          r: Math.max(width, height) * 0.42,
          rgb: accent,
          alpha: (lyricsOnly ? 0.32 : 0.28 + smoothEnergy * 0.14) * masterAlpha,
        },
      ];

      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, b.r);
        g.addColorStop(0, rgba(b.rgb, b.alpha));
        g.addColorStop(0.5, rgba(b.rgb, b.alpha * 0.36));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      // Scene-specific luminous animated visual structures (distinct compositions per track!)
      if (!lyricsOnly && !videoBg) {
        if (scene === 'aurora') {
          // Sweeping aurora light curtains & flowing luminous waves
          for (let band = 0; band < 4; band++) {
            const baseY = height * (0.28 + band * 0.16) + py * (0.4 + band * 0.12);
            ctx.beginPath();
            ctx.moveTo(-40, height);
            for (let x = -40; x <= width + 40; x += 48) {
              const nx = x / width;
              const y =
                baseY +
                Math.sin(nx * 4.5 + t * (0.7 + band * 0.18) + band) *
                  (42 + smoothEnergy * 46) +
                Math.cos(nx * 8.2 - t * 0.5 + band * 1.4) * 22;
              ctx.lineTo(x, y);
            }
            ctx.lineTo(width + 40, height);
            ctx.closePath();

            const curGrad = ctx.createLinearGradient(0, baseY - 90, 0, height);
            const curRgb = band % 2 === 0 ? glow : accent;
            curGrad.addColorStop(0, rgba(curRgb, (0.15 + smoothEnergy * 0.12) * int));
            curGrad.addColorStop(0.32, rgba(primary, 0.06 * int));
            curGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = curGrad;
            ctx.fill();
          }
        } else if (scene === 'nebula') {
          // Orbital luminous arcs & caustic rings
          const cx = width * 0.5 + px * 0.7;
          const cy = height * 0.48 + py * 0.7;
          const baseRadius = Math.min(width, height) * 0.24;
          for (let ring = 0; ring < 5; ring++) {
            const r = baseRadius + ring * 54 + Math.sin(t * 0.9 + ring) * 18;
            ctx.beginPath();
            for (let a = 0; a <= Math.PI * 2 + 0.12; a += 0.12) {
              const wobble =
                Math.sin(a * 4 + t * (0.8 + ring * 0.12)) * (10 + smoothEnergy * 20) +
                Math.cos(a * 7 - t * 0.6 + ring) * 7;
              const rx = cx + Math.cos(a) * (r + wobble);
              const ry = cy + Math.sin(a) * (r * 0.68 + wobble * 0.7);
              if (a === 0) ctx.moveTo(rx, ry);
              else ctx.lineTo(rx, ry);
            }
            ctx.closePath();
            ctx.strokeStyle = rgba(
              ring % 2 === 0 ? accent : glow,
              (0.14 + smoothEnergy * 0.12) * int
            );
            ctx.lineWidth = 2.5 + (4 - ring) * 0.7;
            ctx.stroke();
          }
        } else if (scene === 'caustics') {
          // Overlapping fluid interference waves across the viewport
          for (let wIdx = 0; wIdx < 6; wIdx++) {
            ctx.beginPath();
            const yCenter = height * (0.2 + wIdx * 0.12) + py * 0.5;
            for (let x = 0; x <= width; x += 32) {
              const nx = x / width;
              const y =
                yCenter +
                Math.sin(nx * 6 + t * 0.9 + wIdx * 0.9) * (28 + smoothEnergy * 32) +
                Math.sin(nx * 13 - t * 1.2 + wIdx) * 12;
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = rgba(
              wIdx % 2 === 0 ? glow : accent,
              (0.16 + smoothEnergy * 0.14) * int
            );
            ctx.lineWidth = 3.5;
            ctx.stroke();
          }
        } else {
          // Prismatic horizon beams + luminous radial horizon sweep
          const originX = width * 0.5 + px;
          const originY = height * 0.54 + py;
          for (let b = 0; b < 7; b++) {
            const angle = -Math.PI * 0.85 + b * 0.25 + Math.sin(t * 0.4 + b) * 0.08;
            const len = Math.max(width, height) * 0.95;
            const spread = 0.09 + smoothEnergy * 0.05;
            ctx.beginPath();
            ctx.moveTo(originX, originY);
            ctx.lineTo(
              originX + Math.cos(angle - spread) * len,
              originY + Math.sin(angle - spread) * len
            );
            ctx.lineTo(
              originX + Math.cos(angle + spread) * len,
              originY + Math.sin(angle + spread) * len
            );
            ctx.closePath();

            const beamGrad = ctx.createRadialGradient(
              originX,
              originY,
              20,
              originX,
              originY,
              len
            );
            const c = b % 2 === 0 ? accent : primary;
            beamGrad.addColorStop(0, rgba(c, (0.16 + smoothEnergy * 0.12) * int));
            beamGrad.addColorStop(0.55, rgba(glow, 0.05 * int));
            beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = beamGrad;
            ctx.fill();
          }
        }
      }

      // Luminous drifting parallax dust particles
      if (!lyricsOnly && motion) {
        const speedMult = (playing ? 1 : 0.35) * (0.7 + smoothEnergy * 0.9);
        for (const p of dustParticles) {
          p.y -= p.speed * dt * speedMult;
          p.x += Math.sin(t * 0.6 + p.driftPhase) * 0.004 * dt;
          if (p.y < -0.04) p.y = 1.04;
          if (p.x < -0.04) p.x = 1.04;
          if (p.x > 1.04) p.x = -0.04;

          const dx = p.x * width + px * (p.r * 0.4);
          const dy = p.y * height + py * (p.r * 0.4);
          ctx.beginPath();
          ctx.arc(dx, dy, p.r, 0, Math.PI * 2);
          ctx.fillStyle = rgba(accent, p.alpha * int * (videoBg ? 0.5 : 1));
          ctx.fill();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [readAudioBands]);

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#040509] pointer-events-none select-none"
      aria-hidden="true"
    >
      {/* Generative Living Music Visualizer Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle Low-Opacity Artwork Atmosphere Blend (never a flat blurred cover) */}
      {!isLyricsOnly && !isVideoBg && activeArtwork && (
        <img
          key={activeArtwork}
          src={activeArtwork}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-[-6%] w-[112%] h-[112%] object-cover mix-blend-soft-light transition-opacity duration-1000"
          style={{
            opacity: 0.16 + intensity * 0.14,
            filter: 'blur(38px) saturate(1.35)',
          }}
        />
      )}

      {/* Balanced Contrast Vignette for Crisp Typography */}
      <div
        className="absolute inset-0"
        style={{
          background: isLyricsOnly
            ? 'radial-gradient(circle at 72% 45%, rgba(8,6,10,0.14) 0%, rgba(4,5,8,0.68) 100%)'
            : 'radial-gradient(circle at 50% 45%, rgba(5,6,10,0.1) 0%, rgba(4,5,9,0.45) 68%, rgba(3,4,7,0.78) 100%)',
        }}
      />
    </div>
  );
}
