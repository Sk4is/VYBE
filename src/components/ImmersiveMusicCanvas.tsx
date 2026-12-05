import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { VisualizerConfig } from '../types/music';

type CompositionMode = 0 | 1 | 2 | 3;

const TWO_PI = Math.PI * 2;

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function readCssRgbNorm(
  name: string,
  fallback: [number, number, number]
): [number, number, number] {
  if (typeof document === 'undefined') {
    return [fallback[0] / 255, fallback[1] / 255, fallback[2] / 255];
  }
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const parts = raw.split(',').map((n) => Number(n.trim()));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [
      Math.max(0, Math.min(1, parts[0] / 255)),
      Math.max(0, Math.min(1, parts[1] / 255)),
      Math.max(0, Math.min(1, parts[2] / 255)),
    ];
  }
  return [fallback[0] / 255, fallback[1] / 255, fallback[2] / 255];
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Domain-warped fluid color fields + layered volumetric waves + spatial 3D field + multi-depth organic particles
const FRAGMENT_SHADER_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 v_uv;

uniform vec2 u_res;
uniform vec4 u_wavePhase;
uniform vec4 u_auxPhase;
uniform vec2 u_particleFlow;
uniform float u_energy;
uniform float u_intensity;
uniform float u_glowScale;
uniform float u_smoothness;
uniform float u_particles;
uniform float u_quality;
uniform float u_mobile;
uniform float u_seed;
uniform float u_mode;
uniform float u_lyricsOnly;
uniform float u_videoDim;
uniform vec2 u_pointer;

uniform vec3 u_primary;
uniform vec3 u_secondary;
uniform vec3 u_accent;
uniform vec3 u_glow;
uniform vec3 u_deep;

float hash21(vec2 p) {
  vec2 q = mod(p, 289.0);
  q = fract(q * vec2(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  v += a * noise(p); p = rot * p * 2.02 + vec2(1.7, 9.2); a *= 0.5;
  v += a * noise(p);
  return v;
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  v += a * noise(p); p = rot * p * 2.02 + vec2(1.7, 9.2); a *= 0.5;
  v += a * noise(p); p = rot * p * 2.02 + vec2(1.7, 9.2); a *= 0.5;
  v += a * noise(p);
  return v;
}

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float map3D(vec3 p, float seedOffset) {
  float d0 = u_auxPhase.x + seedOffset;
  float d1p = u_auxPhase.y + seedOffset * 0.7;
  vec3 p1 = p - vec3(
    sin(d0 * 0.9) * 1.15,
    cos(d0 * 0.72) * 0.68,
    sin(d0 * 0.55) * 0.55
  );
  vec3 p2 = p - vec3(
    cos(d1p + 2.1) * 1.25,
    sin(d0 * 0.85 + 1.4) * 0.72,
    cos(d1p * 0.9 + 0.9) * 0.6
  );
  vec3 p3 = p - vec3(
    sin(d1p * 0.8 + 4.0) * 0.85,
    cos(d0 * 0.64 + 3.1) * 0.88,
    sin(d0 * 0.78 + 2.2) * 0.48
  );

  float d1 = length(p1) - (0.68 + 0.14 * sin(u_auxPhase.z + p.y * 2.0));
  float d2 = length(p2) - (0.60 + 0.12 * cos(u_auxPhase.z * 0.85 + p.x * 2.2));
  float d3 = length(p3) - 0.54;

  float blob = smin(smin(d1, d2, 0.85), d3, 0.85);
  float fold = sin(p.x * 2.1 + u_auxPhase.z * 0.9) * cos(p.y * 1.9 - u_auxPhase.w) * 0.16;
  return blob + fold;
}

float particleField(vec2 uv, float density, float seedOff) {
  if (density <= 0.02) return 0.0;
  float accum = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float scale = 3.4 + fl * 2.6;
    vec2 flow = mod(u_particleFlow * (1.0 + fl * 0.55), 64.0);
    vec2 gridUv = uv * scale + flow + vec2(seedOff * (0.4 + fl * 0.25));
    vec2 id = mod(floor(gridUv), 64.0);
    vec2 gv = fract(gridUv) - 0.5;
    float rnd = hash21(id + fl * 19.37);
    if (rnd < density * 0.88) {
      vec2 offset = vec2(
        sin(u_auxPhase.z + rnd * 6.283) * 0.26,
        cos(u_auxPhase.z * 0.85 + rnd * 12.566) * 0.26
      );
      float dist = length(gv - offset);
      float radius = mix(0.024, 0.065, hash21(id * 2.1 + 7.4));
      float glow = exp(-dist * dist / (radius * radius));
      float twinkle = 0.55 + 0.45 * sin(u_auxPhase.w + rnd * 15.0);
      accum += glow * twinkle * (0.38 - fl * 0.1);
    }
  }
  return accum;
}

void main() {
  float portraitFactor = clamp((u_res.y / max(u_res.x, 1.0)) - 1.0, 0.0, 1.0);
  float refDim = mix(min(u_res.x, u_res.y), sqrt(u_res.x * u_res.y), portraitFactor * 0.62);
  vec2 aspectUv = (gl_FragCoord.xy - 0.5 * u_res) / max(refDim, 1.0);
  vec2 ptr = u_pointer * 0.16;
  float seedOff = u_seed * 6.2831;

  // Bounded periodic domain-warp vectors (immune to float16/mediump time drift)
  vec2 driftQ = vec2(cos(u_auxPhase.w * 0.5 + seedOff), sin(u_auxPhase.w * 0.5 + seedOff)) * 1.45;
  vec2 driftR = vec2(sin(u_auxPhase.z * 0.5 - seedOff * 0.4), cos(u_auxPhase.z * 0.5 + seedOff * 0.3)) * 1.15;

  // 1. Deep Liquid Domain-Warped Color Fields
  vec2 warpP = aspectUv * mix(1.22 + u_mode * 0.16, 1.05 + u_mode * 0.12, portraitFactor) + ptr * 0.65;
  vec2 q;
  vec2 r;
  float field;
  if (u_mobile > 0.5) {
    q = vec2(fbm2(warpP + driftQ), fbm2(warpP + vec2(5.2, 1.3) - driftQ * 0.85));
    r = vec2(fbm2(warpP + 2.1 * q + vec2(1.7, 9.2) + driftR), q.y * 0.85 + sin(driftR.x + warpP.x) * 0.15);
    field = fbm3(warpP + 2.05 * r);
  } else {
    q = vec2(fbm4(warpP + driftQ), fbm4(warpP + vec2(5.2, 1.3) - driftQ * 0.85));
    r = vec2(
      fbm4(warpP + 2.35 * q + vec2(1.7, 9.2) + driftR),
      fbm4(warpP + 2.35 * q + vec2(8.3, 2.8) - driftR * 0.9)
    );
    field = fbm4(warpP + 2.05 * r);
  }
  float ridge = smoothstep(0.22, 0.86, abs(q.x - r.y) * 1.85);

  vec3 baseCol = mix(u_deep * 0.72, u_secondary, smoothstep(0.12, 0.78, field));
  baseCol = mix(baseCol, u_primary, smoothstep(0.28, 0.92, dot(q, r) * 1.45));
  baseCol += u_glow * pow(ridge, 2.1) * (0.25 + u_energy * 0.28) * u_glowScale;

  // 2. Layered Luminous Volumetric Waves (portrait-adaptive vertical distribution)
  float waveAccum = 0.0;
  float waveSecondary = 0.0;
  float freqScale = mix(2.0, 3.6, u_mode / 3.0) * mix(1.0, 0.86, portraitFactor);
  float sharpness = mix(9.5, 4.6, u_smoothness);
  float ribbonWidth = mix(22.0, 11.5, u_smoothness);
  float waveYBase = mix(-0.32, -0.46, portraitFactor);
  float waveYStep = mix(0.22, 0.31, portraitFactor);
  float waveAmp = mix(1.0, 1.18, portraitFactor);

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float bandP = i == 0 ? u_wavePhase.x : (i == 1 ? u_wavePhase.y : (i == 2 ? u_wavePhase.z : u_wavePhase.w));
    float phase = bandP + fi * 1.45 + seedOff;
    float curve =
      (sin(aspectUv.x * (freqScale + fi * 0.55) + phase + q.x * 2.1) * (0.24 + u_energy * 0.14) +
      cos(aspectUv.x * 1.4 - phase * 0.7 + r.y * 1.7) * 0.16) * waveAmp;
    float yTarget = waveYBase + fi * waveYStep + ptr.y * 0.4;
    float dist = abs(aspectUv.y - yTarget - curve);
    float band = exp(-dist * (sharpness - fi * 0.75));
    waveAccum += band * (0.26 + 0.06 * sin(u_auxPhase.w + fi));
    waveSecondary += exp(-dist * ribbonWidth) * 0.22;
  }

  // 3. Slowly Shifting 3D Spatial Structure + Soft Volumetric Lighting
  vec3 ro = vec3(ptr.x * 1.2, ptr.y * 0.9, 2.85);
  vec3 rd = normalize(vec3(aspectUv * 1.08, -1.65));
  float depth = 0.6;
  float volGlow = 0.0;
  float volRim = 0.0;

  if (u_lyricsOnly < 0.5 && u_quality > 0.2) {
    if (u_mobile > 0.5) {
      for (int i = 0; i < 4; i++) {
        vec3 pos = ro + rd * depth;
        float d = map3D(pos, seedOff);
        float fog = exp(-max(d, 0.0) * 3.1);
        volGlow += fog * 0.19;
        volRim += exp(-abs(d) * 7.5) * 0.20;
        depth += max(0.24, d * 0.95);
      }
    } else {
      float stepBudget = u_quality * 14.0;
      for (int i = 0; i < 14; i++) {
        if (float(i) >= stepBudget) break;
        vec3 pos = ro + rd * depth;
        float d = map3D(pos, seedOff);
        float fog = exp(-max(d, 0.0) * 3.1);
        volGlow += fog * 0.085;
        volRim += exp(-abs(d) * 7.5) * 0.09;
        depth += max(0.13, d * 0.52);
      }
    }
  }

  vec3 col = baseCol;
  col += mix(u_primary, u_accent, 0.55) * waveAccum * (0.55 + u_energy * 0.42);
  col += u_accent * waveSecondary * (0.32 + u_energy * 0.35) * u_glowScale;

  if (u_lyricsOnly < 0.5) {
    vec3 lightColor = mix(u_glow, u_accent, 0.45);
    col += lightColor * volGlow * (0.48 + u_energy * 0.42) * u_glowScale;
    col += u_accent * volRim * (0.34 + u_energy * 0.42) * u_glowScale;
  } else {
    col = mix(col, mix(u_primary, u_secondary, 0.5), 0.22);
    col += u_glow * pow(field, 2.0) * 0.24 * u_glowScale;
  }

  // 4. Organic Atmospheric Drifting Particles
  float pDust = particleField(aspectUv + ptr * 0.35, u_particles, seedOff);
  col += mix(u_accent, vec3(1.0), 0.35) * pDust * (0.42 + u_energy * 0.45) * u_glowScale;

  // 5. Soft Atmospheric Vignette (aspect-adaptive on portrait to avoid black bands)
  vec2 vigScale = vec2(0.88, mix(1.05, 0.64, portraitFactor));
  float vigOuter = mix(1.42, 1.54, portraitFactor);
  float vig = smoothstep(vigOuter, 0.25, length(aspectUv * vigScale));
  col *= mix(mix(0.46, 0.58, portraitFactor), 1.0, vig);

  float master = mix(0.35, 1.08, u_intensity) * mix(1.0, 0.42, u_videoDim);
  col = mix(u_deep * 0.4, col, master);

  col = col / (1.0 + col * 0.22);
  col = pow(max(col, vec3(0.0)), vec3(0.95));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function ImmersiveMusicCanvas({
  configOverride,
  previewMode = false,
}: {
  configOverride?: VisualizerConfig;
  previewMode?: boolean;
}) {
  const {
    currentTrack,
    settings,
    isPlaying,
    readAudioBands,
    getPlaybackTimingSnapshot,
    activeView,
    activeVisualizerConfig,
    activePalette,
    isMobileViewport,
    isCanvasVideoCoveringStage,
  } = useVybe();

  const visConfig = configOverride ?? activeVisualizerConfig;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ nx: 0, ny: 0, tx: 0, ty: 0 });
  const [glRecoveryTick, setGlRecoveryTick] = useState(0);

  const isLyricsOnly = !previewMode && settings.visualMode === 'lyrics-only';
  const isCanvasLyricsMode = !previewMode && settings.visualMode === 'canvas-lyrics';
  const hasHtml5Video = Boolean(currentTrack?.videoUrl);
  const isStaticArtworkBg =
    !previewMode && settings.backgroundMode === 'static-artwork' &&
    !isCanvasLyricsMode;
  const isVideoBg =
    !previewMode &&
    activeView === 'home' &&
    settings.backgroundMode === 'video' &&
    hasHtml5Video;

  const isVisualizerActive =
    (visConfig.enabled || isCanvasLyricsMode) && !isVideoBg && !isStaticArtworkBg;
  const isOccluded =
    !previewMode &&
    (isCanvasVideoCoveringStage || (activeView === 'settings' && isMobileViewport));

  const effectiveReducedMotion =
    visConfig.reducedMotionMode === 'always'
      ? true
      : visConfig.reducedMotionMode === 'off'
        ? false
        : settings.reducedMotion;

  const intensity = Math.max(0, Math.min(1, visConfig.intensity / 100));
  const speedNorm = Math.max(0.15, Math.min(1.6, visConfig.speed / 100));
  const glowScale = Math.max(0.15, Math.min(1.35, visConfig.glowIntensity / 100));
  // Softly absorb blur on mobile viewports in shader smoothness instead of expensive CSS filter pass
  const mobileSoftBoost =
    isMobileViewport && !previewMode && visConfig.blurPx > 0
      ? Math.min(0.22, visConfig.blurPx / 60)
      : 0;
  const waveSmoothness = Math.max(
    0,
    Math.min(1, visConfig.waveSmoothness / 100 + mobileSoftBoost)
  );
  const particleDensity = effectiveReducedMotion
    ? 0
    : Math.max(0, Math.min(1, visConfig.particleDensity / 100));
  const motionEnabled =
    !effectiveReducedMotion && intensity > 0.02 && isVisualizerActive;

  const deepPalette = activePalette.deep ?? [14, 18, 28];

  // Cache normalized CSS/palette colors outside the rAF render loop
  const paletteRgbRef = useRef<{
    primary: [number, number, number];
    secondary: [number, number, number];
    accent: [number, number, number];
    glow: [number, number, number];
    deep: [number, number, number];
  }>({
    primary: [
      activePalette.primary[0] / 255,
      activePalette.primary[1] / 255,
      activePalette.primary[2] / 255,
    ],
    secondary: [
      activePalette.secondary[0] / 255,
      activePalette.secondary[1] / 255,
      activePalette.secondary[2] / 255,
    ],
    accent: [
      activePalette.accent[0] / 255,
      activePalette.accent[1] / 255,
      activePalette.accent[2] / 255,
    ],
    glow: [
      activePalette.glow[0] / 255,
      activePalette.glow[1] / 255,
      activePalette.glow[2] / 255,
    ],
    deep: [
      deepPalette[0] / 255,
      deepPalette[1] / 255,
      deepPalette[2] / 255,
    ],
  });

  useEffect(() => {
    const fallbackDeep: [number, number, number] = activePalette.deep ?? [14, 18, 28];
    const syncPaletteCache = () => {
      paletteRgbRef.current = {
        primary: readCssRgbNorm('--vybe-primary', activePalette.primary),
        secondary: readCssRgbNorm('--vybe-secondary', activePalette.secondary),
        accent: readCssRgbNorm('--vybe-accent', activePalette.accent),
        glow: readCssRgbNorm('--vybe-glow', activePalette.glow),
        deep: readCssRgbNorm('--vybe-deep', fallbackDeep),
      };
    };
    syncPaletteCache();
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const mo = new MutationObserver(syncPaletteCache);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });
    return () => mo.disconnect();
  }, [activePalette]);

  const trackVisualSignature = useMemo(() => {
    const seedInt = hashSeed(
      `${currentTrack?.id || 'idle'}:${currentTrack?.title || 'vybe'}:${currentTrack?.artistName || 'stage'}`
    );
    return {
      mode: (seedInt % 4) as CompositionMode,
      seedNorm: (seedInt % 1000) / 1000,
    };
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artistName]);

  const stateRef = useRef({
    intensity,
    speedNorm,
    glowScale,
    waveSmoothness,
    particleDensity,
    performanceProfile: visConfig.performanceProfile,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    isOccluded,
    mode: trackVisualSignature.mode,
    seedNorm: trackVisualSignature.seedNorm,
  });
  stateRef.current = {
    intensity,
    speedNorm,
    glowScale,
    waveSmoothness,
    particleDensity,
    performanceProfile: visConfig.performanceProfile,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    isOccluded,
    mode: trackVisualSignature.mode,
    seedNorm: trackVisualSignature.seedNorm,
  };

  useEffect(() => {
    if (!motionEnabled || previewMode || isOccluded) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [motionEnabled, previewMode, isOccluded]);

  // Ref to wake up suspended rAF loop immediately when occlusion clears
  const resumeLoopRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!isOccluded) {
      resumeLoopRef.current?.();
    }
  }, [isOccluded]);

  useEffect(() => {
    if (!isVisualizerActive) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const getMeasureBounds = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width || window.innerWidth));
      const h = Math.max(120, Math.round(rect.height || window.innerHeight));
      return { w, h };
    };

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    // Canvas 2D liquid-wave + drifting bokeh fallback when WebGL is unavailable
    if (!gl) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let raf = 0;
      let disposed = false;
      let width = 0;
      let height = 0;
      let t = 0;
      let last = performance.now();

      const resize2d = () => {
        const bounds = getMeasureBounds();
        const prof = stateRef.current.performanceProfile;
        const rawCap = prof === 'performance' ? 0.85 : prof === 'quality' ? 1.35 : 1.05;
        const dprCap = bounds.w < 768 ? Math.min(rawCap, 0.9) : rawCap;
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        width = bounds.w;
        height = bounds.h;
        canvas.width = Math.max(120, Math.floor(width * dpr));
        canvas.height = Math.max(120, Math.floor(height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize2d();
      const ro =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => resize2d())
          : null;
      ro?.observe(container);
      window.addEventListener('resize', resize2d);
      window.addEventListener('orientationchange', resize2d);
      window.visualViewport?.addEventListener('resize', resize2d);

      const draw2d = (now: number) => {
        raf = 0;
        if (disposed || document.hidden || stateRef.current.isOccluded) {
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;
        const st = stateRef.current;
        const snap = getPlaybackTimingSnapshot();
        const playingNow = snap.isPlaying;
        if (st.motionEnabled) {
          t += dt * st.speedNorm * (playingNow ? 0.65 : 0.25);
        }

        const pal = paletteRgbRef.current;
        const p = [Math.round(pal.primary[0] * 255), Math.round(pal.primary[1] * 255), Math.round(pal.primary[2] * 255)];
        const s = [Math.round(pal.secondary[0] * 255), Math.round(pal.secondary[1] * 255), Math.round(pal.secondary[2] * 255)];
        const a = [Math.round(pal.accent[0] * 255), Math.round(pal.accent[1] * 255), Math.round(pal.accent[2] * 255)];
        const d = [Math.round(pal.deep[0] * 255), Math.round(pal.deep[1] * 255), Math.round(pal.deep[2] * 255)];

        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
        ctx.fillRect(0, 0, width, height);

        ctx.globalCompositeOperation = 'screen';
        const blobs = [
          {
            x: width * (0.28 + Math.sin(t * 0.5) * 0.14),
            y: height * (0.32 + Math.cos(t * 0.4) * 0.14),
            c: p,
            r: Math.max(width, height) * 0.55,
          },
          {
            x: width * (0.72 + Math.cos(t * 0.37) * 0.14),
            y: height * (0.66 + Math.sin(t * 0.46) * 0.14),
            c: s,
            r: Math.max(width, height) * 0.58,
          },
          {
            x: width * (0.5 + Math.sin(t * 0.62 + 1.2) * 0.18),
            y: height * (0.48 + Math.cos(t * 0.42) * 0.16),
            c: a,
            r: Math.max(width, height) * 0.42,
          },
        ];
        for (const b of blobs) {
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
          g.addColorStop(
            0,
            `rgba(${b.c[0]}, ${b.c[1]}, ${b.c[2]}, ${(0.48 * st.intensity).toFixed(3)})`
          );
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }

        if (st.particleDensity > 0.04) {
          const count = Math.round(st.particleDensity * 22);
          for (let i = 0; i < count; i++) {
            const px = (Math.sin(i * 12.9898 + t * 0.16) * 0.5 + 0.5) * width;
            const py = (Math.cos(i * 78.233 - t * 0.13) * 0.5 + 0.5) * height;
            const pr = 1.4 + (i % 3) * 0.9;
            ctx.fillStyle = `rgba(${a[0]}, ${a[1]}, ${a[2]}, ${(0.28 * st.glowScale).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        raf = requestAnimationFrame(draw2d);
      };

      const start2dLoop = () => {
        if (disposed || raf !== 0 || document.hidden || stateRef.current.isOccluded) {
          return;
        }
        last = performance.now();
        raf = requestAnimationFrame(draw2d);
      };

      resumeLoopRef.current = start2dLoop;
      document.addEventListener('visibilitychange', start2dLoop);
      start2dLoop();

      return () => {
        disposed = true;
        resumeLoopRef.current = null;
        if (raf) cancelAnimationFrame(raf);
        ro?.disconnect();
        window.removeEventListener('resize', resize2d);
        window.removeEventListener('orientationchange', resize2d);
        window.visualViewport?.removeEventListener('resize', resize2d);
        document.removeEventListener('visibilitychange', start2dLoop);
      };
    }

    const compileShader = (type: number, source: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      wavePhase: gl.getUniformLocation(prog, 'u_wavePhase'),
      auxPhase: gl.getUniformLocation(prog, 'u_auxPhase'),
      particleFlow: gl.getUniformLocation(prog, 'u_particleFlow'),
      energy: gl.getUniformLocation(prog, 'u_energy'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      glowScale: gl.getUniformLocation(prog, 'u_glowScale'),
      smoothness: gl.getUniformLocation(prog, 'u_smoothness'),
      particles: gl.getUniformLocation(prog, 'u_particles'),
      quality: gl.getUniformLocation(prog, 'u_quality'),
      mobile: gl.getUniformLocation(prog, 'u_mobile'),
      seed: gl.getUniformLocation(prog, 'u_seed'),
      mode: gl.getUniformLocation(prog, 'u_mode'),
      lyricsOnly: gl.getUniformLocation(prog, 'u_lyricsOnly'),
      videoDim: gl.getUniformLocation(prog, 'u_videoDim'),
      pointer: gl.getUniformLocation(prog, 'u_pointer'),
      primary: gl.getUniformLocation(prog, 'u_primary'),
      secondary: gl.getUniformLocation(prog, 'u_secondary'),
      accent: gl.getUniformLocation(prog, 'u_accent'),
      glow: gl.getUniformLocation(prog, 'u_glow'),
      deep: gl.getUniformLocation(prog, 'u_deep'),
    };

    let adaptiveScale = 1.0;
    let isMobileBounds = false;

    const applyResize = () => {
      const bounds = getMeasureBounds();
      isMobileBounds = bounds.w < 768;
      const prof = stateRef.current.performanceProfile;
      const rawCap =
        prof === 'performance' ? 0.78 : prof === 'quality' ? 1.32 : 1.04;
      const mobileCap =
        prof === 'performance' ? 0.5 : prof === 'quality' ? 0.85 : 0.65;
      const profileDpr = isMobileBounds ? mobileCap : rawCap;
      const baseDpr = Math.min(window.devicePixelRatio || 1, profileDpr);
      const scale = Math.max(0.45, baseDpr * adaptiveScale);
      const w = Math.max(180, Math.floor(bounds.w * scale));
      const h = Math.max(135, Math.floor(bounds.h * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    applyResize();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => applyResize())
        : null;
    ro?.observe(container);
    window.addEventListener('resize', applyResize);
    window.addEventListener('orientationchange', applyResize);
    window.visualViewport?.addEventListener('resize', applyResize);

    let rafId = 0;
    let disposed = false;
    let contextLost = false;
    let simTime = 0;
    let lastTime = performance.now();
    let smoothEnergy = 0.25;
    let smoothMode = Number(stateRef.current.mode);
    let smoothSeed = stateRef.current.seedNorm;
    let smoothLyrics = stateRef.current.isLyricsOnly ? 1 : 0;
    let smoothVideoDim = stateRef.current.isVideoBg ? 1 : 0;
    let slowFrames = 0;
    let healthyFrames = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || contextLost || document.hidden || stateRef.current.isOccluded) {
        return;
      }

      const rawDt = (now - lastTime) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      lastTime = now;

      if (rawDt > 0.028) {
        slowFrames += 1;
        healthyFrames = 0;
        if (slowFrames > 20 && adaptiveScale > 0.55) {
          adaptiveScale = Math.max(0.55, adaptiveScale - 0.12);
          slowFrames = 0;
          applyResize();
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
        if (rawDt < 0.017 && adaptiveScale < 1.0) {
          healthyFrames += 1;
          if (healthyFrames > 90) {
            adaptiveScale = Math.min(1.0, adaptiveScale + 0.08);
            healthyFrames = 0;
            applyResize();
          }
        }
      }

      const st = stateRef.current;
      const bands = readAudioBands();
      const snap = getPlaybackTimingSnapshot();
      const interpolatedPosSec = snap.isPlaying
        ? snap.currentTime + Math.max(0, (now - snap.lastUpdatedPerfMs) / 1000)
        : snap.currentTime;

      // Capability-aware reactivity:
      // 1) real-audio: genuine Web Audio AnalyserNode bands on local non-DRM audio/video
      // 2) playback-sync: smooth harmonic motion paced by playback position & track phrase for Spotify DRM
      // 3) ambient: serene breathing motion when paused or idle
      const targetEnergy = bands.live
        ? 0.24 + bands.bass * 0.62 + bands.mid * 0.28 + bands.transient * 0.22
        : snap.isPlaying
          ? 0.36 +
            (Math.sin(interpolatedPosSec * 0.85 + st.seedNorm * 6.28) + 1) * 0.14 +
            (Math.cos(interpolatedPosSec * 0.37) + 1) * 0.08
          : 0.16;

      smoothEnergy += (targetEnergy - smoothEnergy) * 0.06;

      if (st.motionEnabled) {
        simTime += dt * st.speedNorm * (0.42 + smoothEnergy * 0.56);
      }

      smoothMode += (st.mode - smoothMode) * 0.03;
      smoothSeed += (st.seedNorm - smoothSeed) * 0.03;
      smoothLyrics += ((st.isLyricsOnly ? 1 : 0) - smoothLyrics) * 0.06;
      smoothVideoDim += ((st.isVideoBg ? 1 : 0) - smoothVideoDim) * 0.06;

      pointerRef.current.nx +=
        (pointerRef.current.tx - pointerRef.current.nx) * 0.04;
      pointerRef.current.ny +=
        (pointerRef.current.ty - pointerRef.current.ny) * 0.04;

      const pal = paletteRgbRef.current;

      const qualityFactor =
        st.performanceProfile === 'performance'
          ? 0.55
          : st.performanceProfile === 'quality'
            ? 1.0
            : isMobileBounds
              ? 0.72
              : 0.85;

      // Pre-wrap periodic phases on CPU in 64-bit float so mediump mobile GPUs never suffer time precision decay
      const wp0 = (simTime * 0.28) % TWO_PI;
      const wp1 = (simTime * 0.37) % TWO_PI;
      const wp2 = (simTime * 0.46) % TWO_PI;
      const wp3 = (simTime * 0.55) % TWO_PI;

      const ap0 = (simTime * 0.28) % TWO_PI;
      const ap1 = (simTime * 0.19) % TWO_PI;
      const ap2 = (simTime * 0.6) % TWO_PI;
      const ap3 = (simTime * 0.9) % TWO_PI;

      const pfX = (simTime * 0.045) % 64;
      const pfY = -((simTime * 0.035) % 64);

      gl.uniform2f(uniforms.res, canvas.width, canvas.height);
      gl.uniform4f(uniforms.wavePhase, wp0, wp1, wp2, wp3);
      gl.uniform4f(uniforms.auxPhase, ap0, ap1, ap2, ap3);
      gl.uniform2f(uniforms.particleFlow, pfX, pfY);
      gl.uniform1f(uniforms.energy, smoothEnergy);
      gl.uniform1f(uniforms.intensity, st.intensity);
      gl.uniform1f(uniforms.glowScale, st.glowScale);
      gl.uniform1f(uniforms.smoothness, st.waveSmoothness);
      gl.uniform1f(uniforms.particles, st.particleDensity);
      gl.uniform1f(uniforms.quality, qualityFactor);
      gl.uniform1f(uniforms.mobile, isMobileBounds ? 1 : 0);
      gl.uniform1f(uniforms.seed, smoothSeed);
      gl.uniform1f(uniforms.mode, smoothMode);
      gl.uniform1f(uniforms.lyricsOnly, smoothLyrics);
      gl.uniform1f(uniforms.videoDim, smoothVideoDim);
      gl.uniform2f(
        uniforms.pointer,
        pointerRef.current.nx * st.intensity,
        -pointerRef.current.ny * st.intensity
      );

      gl.uniform3f(uniforms.primary, pal.primary[0], pal.primary[1], pal.primary[2]);
      gl.uniform3f(uniforms.secondary, pal.secondary[0], pal.secondary[1], pal.secondary[2]);
      gl.uniform3f(uniforms.accent, pal.accent[0], pal.accent[1], pal.accent[2]);
      gl.uniform3f(uniforms.glow, pal.glow[0], pal.glow[1], pal.glow[2]);
      gl.uniform3f(uniforms.deep, pal.deep[0], pal.deep[1], pal.deep[2]);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (
        disposed ||
        contextLost ||
        rafId !== 0 ||
        document.hidden ||
        stateRef.current.isOccluded
      ) {
        return;
      }
      lastTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        startLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleContextRestored = () => {
      contextLost = false;
      setGlRecoveryTick((v) => v + 1);
    };

    resumeLoopRef.current = startLoop;
    document.addEventListener('visibilitychange', handleVisibility);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    startLoop();

    return () => {
      disposed = true;
      resumeLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', applyResize);
      window.removeEventListener('orientationchange', applyResize);
      window.visualViewport?.removeEventListener('resize', applyResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      if (!contextLost) {
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    };
  }, [isVisualizerActive, glRecoveryTick, readAudioBands, getPlaybackTimingSnapshot]);

  const isCenteredMode =
    visConfig.presentation === 'centered' && !isCanvasLyricsMode;

  const staticArtworkSrc =
    currentTrack?.officialArtwork || currentTrack?.artwork || '';

  // Static Artwork Background Mode: calm atmospheric still backdrop from current track artwork
  if (isStaticArtworkBg) {
    return (
      <div
        data-testid="static-artwork-backdrop"
        className={`${previewMode ? 'absolute' : 'fixed'} inset-0 z-0 overflow-hidden bg-[#040509] pointer-events-none select-none`}
        aria-hidden="true"
      >
        {staticArtworkSrc && (
          <img
            src={staticArtworkSrc}
            alt=""
            className="w-full h-full object-cover opacity-35 blur-3xl scale-110 transition-opacity duration-700"
          />
        )}
        <div
          className="absolute inset-0 transition-colors duration-700"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, rgba(var(--vybe-primary), 0.24) 0%, rgba(var(--vybe-deep), 0.72) 60%, rgba(4, 5, 9, 0.92) 100%)',
          }}
        />
      </div>
    );
  }

  // When visualizer is disabled or local HTML5 video is covering the stage, render clean obsidian base with zero GPU work
  if (!isVisualizerActive) {
    return (
      <div
        className={`${previewMode ? 'absolute' : 'fixed'} inset-0 z-0 bg-[#040509] pointer-events-none select-none`}
        aria-hidden="true"
      />
    );
  }

  const centeredFrameSize = previewMode
    ? 'min(176px, 68%)'
    : `min(${visConfig.centeredSizePx}px, calc(100vw - 48px), 58vh)`;

  // Skip full-screen CSS filter: blur(...) pass on mobile viewports to avoid compositor frame drops
  const applyCssBlur = visConfig.blurPx > 0 && (!isMobileViewport || previewMode);

  return (
    <div
      data-testid={previewMode ? 'visualizer-preview-stage' : 'visualizer-stage'}
      data-visualizer-presentation={visConfig.presentation}
      data-visualizer-suspended={isOccluded ? 'true' : 'false'}
      className={`${previewMode ? 'absolute' : 'fixed'} inset-0 z-0 overflow-hidden bg-[#040509] pointer-events-none select-none flex items-center justify-center transition-all duration-500`}
      style={
        !previewMode && isCenteredMode
          ? {
              paddingTop: 'max(64px, 8vh)',
              paddingBottom: 'clamp(132px, 17vh, 168px)',
            }
          : undefined
      }
      aria-hidden="true"
    >
      {/* Subtle outer ambient aura when Centered presentation is active */}
      {isCenteredMode && (
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(var(--vybe-primary), 0.18) 0%, rgba(var(--vybe-deep), 0.72) 52%, #040509 100%)',
          }}
        />
      )}

      <div
        ref={containerRef}
        className={`relative overflow-hidden transition-all duration-500 ${
          isCenteredMode ? 'aspect-square shrink-0' : 'w-full h-full'
        }`}
        style={
          isCenteredMode
            ? {
                width: centeredFrameSize,
                height: centeredFrameSize,
                borderRadius: `${visConfig.centeredRadiusPx}px`,
                border: visConfig.centeredGlassFrame
                  ? '1px solid rgba(255, 255, 255, 0.18)'
                  : '1px solid rgba(255, 255, 255, 0.06)',
                boxShadow: visConfig.centeredGlassFrame
                  ? '0 28px 80px -16px rgba(0,0,0,0.82), 0 0 60px -14px rgba(var(--vybe-glow), 0.34)'
                  : '0 22px 60px -18px rgba(0,0,0,0.75)',
              }
            : {
                borderRadius: '0px',
              }
        }
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block transition-[filter] duration-300"
          style={
            applyCssBlur
              ? { filter: `blur(${visConfig.blurPx}px) scale(1.06)` }
              : undefined
          }
        />

        {/* Subtle legibility gradient without hiding or muddying the living canvas */}
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{
            background: isLyricsOnly
              ? 'radial-gradient(circle at 72% 48%, rgba(6,6,10,0.06) 0%, rgba(4,5,8,0.44) 100%)'
              : 'radial-gradient(circle at 50% 48%, rgba(4,5,9,0.04) 0%, rgba(3,4,8,0.34) 84%, rgba(2,3,6,0.58) 100%)',
          }}
        />
      </div>
    </div>
  );
}
