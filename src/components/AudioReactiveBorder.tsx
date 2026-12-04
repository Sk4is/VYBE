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
  const {
    settings,
    activeVisualizerConfig,
    readAudioBands,
    getPlaybackTimingSnapshot,
    isPlaying,
    currentTrack,
    audioAnalyserAvailable,
    isUiHidden,
  } = useVybe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const effectiveReducedMotion =
    activeVisualizerConfig.reducedMotionMode === 'always'
      ? true
      : activeVisualizerConfig.reducedMotionMode === 'off'
        ? false
        : settings.reducedMotion;

  const masterIntensity = Math.max(
    0,
    Math.min(1, activeVisualizerConfig.edgeWaveIntensity / 100)
  );
  const glowScale = Math.max(
    0,
    Math.min(1.3, activeVisualizerConfig.glowIntensity / 100)
  );
  const ampScale = Math.max(0.08, Math.min(1.35, settings.borderWaveAmplitude / 100));
  const enabled = activeVisualizerConfig.edgeWavesVisible && masterIntensity > 0.01;

  const isRealAnalysisActive =
    currentTrack?.sourceType === 'local' &&
    audioAnalyserAvailable &&
    isPlaying &&
    settings.borderAudioReactive;

  const diagnosticMode = isRealAnalysisActive
    ? 'REAL AUDIO ANALYSIS'
    : isPlaying
      ? 'PLAYBACK-SYNCED AMBIENT'
      : 'AMBIENT MOTION';

  const stateRef = useRef({
    isPlaying,
    masterIntensity,
    glowScale,
    ampScale,
    reducedMotion: effectiveReducedMotion,
    audioReactive: settings.borderAudioReactive,
  });
  stateRef.current = {
    isPlaying,
    masterIntensity,
    glowScale,
    ampScale,
    reducedMotion: effectiveReducedMotion,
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

    let smoothBass = 0.08;
    let smoothMid = 0.06;
    let smoothTreble = 0.05;
    let smoothOverall = 0.08;
    let smoothTransient = 0;
    let phase1 = 0;
    let phase2 = 2.1;
    let phase3 = 4.2;
    let lastTime = performance.now();
    const smoothSpec = new Array(24).fill(0) as number[];

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Sample live spectrum symmetrically along an edge so low->mid->high bins dance organically
    const sampleSpectrumAt = (u: number, seed: number): number => {
      // Mirror from center (0.5) outward so corners taper cleanly and bass blooms centrally
      const distFromCenter = Math.abs(u - 0.5) * 2;
      const shifted = (distFromCenter + (seed * 0.17) % 0.35) % 1;
      const fIdx = shifted * (smoothSpec.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(smoothSpec.length - 1, i0 + 1);
      const frac = fIdx - i0;
      return smoothSpec[i0] * (1 - frac) + smoothSpec[i1] * frac;
    };

    // Thin organic waveform displacement (2px calm baseline up to ~18px peak on drops)
    const sampleThinEdgeOffset = (
      u: number,
      edgeSeed: number,
      baseMargin: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      ampSpectrum: number,
      hasLiveSpectrum: boolean,
      p1: number,
      p2: number,
      p3: number
    ) => {
      const edgeTaper = Math.pow(Math.sin(u * Math.PI), 0.72);
      if (edgeTaper < 0.01) return baseMargin;

      const packetA = (Math.sin(p1 * 0.34 + edgeSeed) + 1) * 0.5;
      const packetB = (Math.cos(p1 * 0.23 + edgeSeed * 1.9) + 1) * 0.5;
      const localizedEnv =
        0.35 +
        0.65 * Math.exp(-Math.pow((u - packetA) * 5.0, 2)) +
        0.48 * Math.exp(-Math.pow((u - packetB) * 6.2, 2));

      const lowWave =
        (Math.sin(u * Math.PI * 4.5 + p1 + edgeSeed) * 0.5 + 0.5) *
        ampBass *
        localizedEnv;
      const midWave =
        (Math.sin(u * Math.PI * 10.0 + p2 * 1.15 + edgeSeed * 0.7) * 0.55 +
          Math.cos(u * Math.PI * 16.0 - p2 * 0.9) * 0.45 +
          0.5) *
        ampMid *
        0.52;
      const microRipple =
        (Math.sin(u * Math.PI * 28.0 + p3 * 1.35 + edgeSeed) * 0.5 + 0.5) *
        ampTreble;

      const specLift = hasLiveSpectrum
        ? sampleSpectrumAt(u, edgeSeed) *
          (0.65 + 0.35 * Math.sin(u * Math.PI * 14.0 + p2 * 0.8)) *
          ampSpectrum
        : 0;

      const total =
        baseMargin + (lowWave + midWave + microRipple + specLift) * edgeTaper;

      return Math.max(1.5, Math.min(22, total));
    };

    const drawThinNeonEdge = (
      side: EdgeSide,
      edgeSeed: number,
      baseMargin: number,
      ampBass: number,
      ampMid: number,
      ampTreble: number,
      ampSpectrum: number,
      hasLiveSpectrum: boolean,
      lineRgb: string,
      glowRgb: string,
      lineAlpha: number,
      lineWidth: number,
      glowRadius: number,
      washAlpha: number,
      phaseShift: number
    ) => {
      const steps = 92;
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
          ampSpectrum,
          hasLiveSpectrum,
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

      // 1. Delicate inner halo wash strictly bounded near the thin perimeter
      if (washAlpha > 0.004) {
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

      // 2. Razor-thin luminous neon waveform filament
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
      ctx.shadowColor = `rgba(${glowRgb}, ${Math.min(0.92, lineAlpha * 1.2).toFixed(3)})`;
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
        masterIntensity: masterInt,
        glowScale: gScale,
        ampScale: aScale,
        reducedMotion,
        audioReactive,
      } = stateRef.current;

      const bands = audioReactive
        ? readAudioBands()
        : {
            bass: 0,
            mid: 0,
            treble: 0,
            overall: 0,
            transient: 0,
            spectrum: smoothSpec,
            live: false,
          };

      if (reducedMotion) {
        smoothBass = 0.08;
        smoothMid = 0.05;
        smoothTreble = 0.03;
        smoothOverall = 0.1;
        smoothTransient = 0;
        for (let i = 0; i < smoothSpec.length; i++) smoothSpec[i] *= 0.85;
      } else if (bands.live) {
        // Real Web Audio AnalyserNode frequency & transient attack/release response
        const bassRate = bands.bass > smoothBass ? 0.42 : 0.14;
        const midRate = bands.mid > smoothMid ? 0.34 : 0.15;
        const trebRate = bands.treble > smoothTreble ? 0.38 : 0.18;
        const rmsRate = bands.overall > smoothOverall ? 0.28 : 0.12;
        const transRate = bands.transient > smoothTransient ? 0.65 : 0.18;

        smoothBass += (bands.bass - smoothBass) * bassRate;
        smoothMid += (bands.mid - smoothMid) * midRate;
        smoothTreble += (bands.treble - smoothTreble) * trebRate;
        smoothOverall += (bands.overall - smoothOverall) * rmsRate;
        smoothTransient += (bands.transient - smoothTransient) * transRate;

        for (let i = 0; i < smoothSpec.length; i++) {
          const target = bands.spectrum[i] ?? 0;
          const r = target > smoothSpec[i] ? 0.46 : 0.18;
          smoothSpec[i] += (target - smoothSpec[i]) * r;
        }
      } else {
        // Playback-synchronized ambient modulation for Spotify DRM playback (never fakes spectrum hits)
        const snap = getPlaybackTimingSnapshot();
        const t = snap.isPlaying
          ? snap.currentTime + Math.max(0, (now - snap.lastUpdatedPerfMs) / 1000)
          : now / 1000;
        const playFactor = snap.isPlaying ? 1 : 0.14;
        const swell =
          ((Math.sin(t * 1.1) + 1) * 0.25 +
            (Math.sin(t * 0.48 + 1.3) + 1) * 0.2) *
          playFactor;
        const ripple =
          ((Math.sin(t * 1.65 + 0.7) + 1) * 0.2 +
            (Math.cos(t * 0.84 + 2.1) + 1) * 0.16) *
          playFactor;
        const shimmer = ((Math.sin(t * 2.4) + 1) * 0.18 + 0.06) * playFactor;

        smoothBass += (swell - smoothBass) * 0.08;
        smoothMid += (ripple - smoothMid) * 0.08;
        smoothTreble += (shimmer - smoothTreble) * 0.09;
        smoothOverall += ((snap.isPlaying ? 0.42 : 0.12) - smoothOverall) * 0.06;
        smoothTransient *= 0.85;
        for (let i = 0; i < smoothSpec.length; i++) smoothSpec[i] *= 0.88;
      }

      if (!reducedMotion) {
        const speedMult = bands.live
          ? 0.9 + smoothMid * 1.35 + smoothTransient * 0.8
          : playing
            ? 0.85 + smoothMid * 1.1
            : 0.25;
        phase1 += dt * speedMult;
        phase2 += dt * speedMult * 1.48;
        phase3 += dt * speedMult * 2.15;
      }

      ctx.clearRect(0, 0, width, height);

      const primaryRgb = readCssRgbVar('--vybe-primary', '212, 134, 58');
      const accentRgb = readCssRgbVar('--vybe-accent', '245, 182, 110');
      const glowRgb = readCssRgbVar('--vybe-glow', '224, 142, 66');

      const ampScaleFactor = masterInt * aScale;
      const baseMargin = 2.0;

      // Quiet sections stay calm (~2.5-4px); drops/bass + transients expand inward smoothly
      const ampBass =
        (bands.live
          ? 1.4 + smoothBass * 8.4 + smoothTransient * 4.2
          : 1.5 + smoothBass * 6.5) * ampScaleFactor;
      const ampMid =
        (bands.live ? 0.8 + smoothMid * 4.2 : 1.0 + smoothMid * 3.8) *
        ampScaleFactor;
      const ampTreble =
        (bands.live ? 0.4 + smoothTreble * 2.5 : 0.5 + smoothTreble * 2.0) *
        ampScaleFactor;
      const ampSpectrum = (bands.live ? 4.8 : 0) * ampScaleFactor;

      const loudnessAlpha = 0.26 + smoothOverall * 0.42 + smoothTransient * 0.26;
      const glowRadiusPrimary =
        (5 + smoothOverall * 11 + smoothTransient * 9) * masterInt * gScale;
      const glowRadiusSecondary =
        (3 + smoothMid * 7 + smoothTransient * 5) * masterInt * gScale;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const edges: Array<{ side: EdgeSide; seed: number }> = [
        { side: 'top', seed: 0.3 },
        { side: 'right', seed: 1.7 },
        { side: 'bottom', seed: 3.1 },
        { side: 'left', seed: 4.5 },
      ];

      for (const edge of edges) {
        // Primary crisp thin neon filament
        drawThinNeonEdge(
          edge.side,
          edge.seed,
          baseMargin,
          ampBass,
          ampMid,
          ampTreble,
          ampSpectrum,
          bands.live,
          primaryRgb,
          glowRgb,
          Math.min(0.95, loudnessAlpha * masterInt),
          1.35,
          glowRadiusPrimary,
          Math.min(0.22, (0.04 + smoothOverall * 0.1 + smoothTransient * 0.08) * masterInt * gScale),
          0
        );

        // Secondary delicate harmonic neon filament
        drawThinNeonEdge(
          edge.side,
          edge.seed + 1.15,
          baseMargin + 0.9,
          ampBass * 0.62,
          ampMid * 1.18,
          ampTreble * 1.32,
          ampSpectrum * 0.72,
          bands.live,
          accentRgb,
          accentRgb,
          Math.min(0.85, (0.2 + smoothMid * 0.36 + smoothTransient * 0.22) * masterInt),
          0.9,
          glowRadiusSecondary,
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
  }, [enabled, readAudioBands, getPlaybackTimingSnapshot]);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        data-audio-analysis={diagnosticMode}
        className="fixed inset-0 z-10 w-full h-full pointer-events-none select-none"
        aria-hidden="true"
      />
      {settings.showAudioDiagnostic && !isUiHidden && (
        <div
          aria-live="polite"
          className="fixed top-[62px] left-5 z-30 pointer-events-none select-none px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md border border-white/10 text-[10px] font-mono-tabular tracking-wider text-zinc-200 flex items-center gap-1.5"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isRealAnalysisActive ? 'bg-emerald-400' : 'bg-amber-300/80'
            }`}
          />
          <span>{diagnosticMode}</span>
        </div>
      )}
    </>
  );
}
