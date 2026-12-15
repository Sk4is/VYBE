import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { computeVisualShaderTargets } from '../services/audioReactivityController';
import { VisualizerConfig } from '../types/music';

type CompositionMode = 0 | 1 | 2 | 3;

const TWO_PI = Math.PI * 2;

export function expSmoothFactor(ratePerSec: number, dt: number): number {
  if (dt <= 0) return 0;
  return 1 - Math.exp(-ratePerSec * dt);
}

export interface ContinuousShaderPhaseUniforms {
  driftVec: [number, number, number, number];
  blob1: [number, number, number];
  blob2: [number, number, number];
  blob3: [number, number, number];
  wavePhase: [number, number, number, number];
  waveCosPhase: [number, number, number, number];
  auxPhase: [number, number, number, number];
  particleFlow: [number, number, number, number];
}

/**
 * Computes strictly continuous shader uniforms from unbounded 64-bit simTime.
 * Every wrapped [0, 2π) phase is multiplied ONLY by 1.0 in GLSL, and all multi-harmonic
 * drift / 3D blob trajectories are evaluated via CPU sin/cos — eliminating loop cuts,
 * wrap discontinuities, and mobile mediump precision drift.
 */
export function computeContinuousShaderPhaseUniforms(
  simTime: number,
  smoothSeed: number
): ContinuousShaderPhaseUniforms {
  const s0 = smoothSeed * TWO_PI;
  const s1 = smoothSeed * TWO_PI * 0.7;

  const qAngle = simTime * 0.175 + s0;
  const rAngle = simTime * 0.132 - smoothSeed * 2.513;

  return {
    driftVec: [
      Math.cos(qAngle),
      Math.sin(qAngle),
      Math.sin(rAngle),
      Math.cos(rAngle),
    ],
    blob1: [
      Math.sin(simTime * 0.185 + s0) * 1.02,
      Math.cos(simTime * 0.152 + s0) * 0.60,
      Math.sin(simTime * 0.118 + s0) * 0.46,
    ],
    blob2: [
      Math.cos(simTime * 0.142 + s1 + 2.1) * 1.08,
      Math.sin(simTime * 0.174 + s0 + 1.4) * 0.62,
      Math.cos(simTime * 0.128 + s1 + 0.9) * 0.50,
    ],
    blob3: [
      Math.sin(simTime * 0.116 + s1 + 4.0) * 0.76,
      Math.cos(simTime * 0.138 + s0 + 3.1) * 0.76,
      Math.sin(simTime * 0.162 + s0 + 2.2) * 0.42,
    ],
    wavePhase: [
      (simTime * 0.19) % TWO_PI,
      (simTime * 0.24) % TWO_PI,
      (simTime * 0.29) % TWO_PI,
      (simTime * 0.34) % TWO_PI,
    ],
    waveCosPhase: [
      (simTime * 0.135) % TWO_PI,
      (simTime * 0.175) % TWO_PI,
      (simTime * 0.215) % TWO_PI,
      (simTime * 0.255) % TWO_PI,
    ],
    auxPhase: [
      (simTime * 0.21) % TWO_PI,
      (simTime * 0.17) % TWO_PI,
      (simTime * 0.19) % TWO_PI,
      (simTime * 0.24) % TWO_PI,
    ],
    particleFlow: [
      (simTime * 0.058) % 64,
      -((simTime * 0.044) % 64),
      (simTime * 0.082) % 64,
      -((simTime * 0.060) % 64),
    ],
  };
}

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

function lerpRgbTuple(
  current: [number, number, number],
  target: [number, number, number],
  alpha: number
) {
  current[0] += (target[0] - current[0]) * alpha;
  current[1] += (target[1] - current[1]) * alpha;
  current[2] += (target[2] - current[2]) * alpha;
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
uniform vec4 u_driftVec;
uniform vec3 u_blob1;
uniform vec3 u_blob2;
uniform vec3 u_blob3;
uniform vec4 u_wavePhase;
uniform vec4 u_waveCosPhase;
uniform vec4 u_auxPhase;
uniform vec4 u_particleFlow;
uniform float u_energy;
uniform float u_bass;
uniform float u_mid;
uniform float u_treble;
uniform float u_ambientWave;
uniform float u_ambientDepth;
uniform float u_ambientEdge;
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

float map3D(vec3 p) {
  vec3 p1 = p - u_blob1;
  vec3 p2 = p - u_blob2;
  vec3 p3 = p - u_blob3;

  float bassExpand = u_bass * 0.048 * mix(1.0, 0.65, u_lyricsOnly);
  float ambientExpand = u_ambientDepth * 0.044 * mix(1.0, 0.70, u_lyricsOnly);
  float d1 = length(p1) - (0.68 + bassExpand + ambientExpand + 0.12 * sin(u_auxPhase.x + p.y * 2.0));
  float d2 = length(p2) - (0.60 + bassExpand * 0.85 + ambientExpand * 0.90 + 0.10 * cos(u_auxPhase.y + p.x * 2.2));
  float d3 = length(p3) - (0.54 + bassExpand * 0.70 + ambientExpand * 0.75);

  float blob = smin(smin(d1, d2, 0.88), d3, 0.88);
  float fold = sin(p.x * 2.0 + u_auxPhase.z) * cos(p.y * 1.8 - u_auxPhase.w) * (0.13 + u_ambientWave * 0.035);
  return blob + fold;
}

float particleField(vec2 uv, float density, float seedOff) {
  if (density <= 0.02) return 0.0;
  float accum = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float scale = 3.4 + fl * 2.6;
    vec2 flow = layer == 0 ? u_particleFlow.xy : u_particleFlow.zw;
    vec2 gridUv = uv * scale + flow + vec2(seedOff * (0.4 + fl * 0.25));
    vec2 id = mod(floor(gridUv), 64.0);
    vec2 gv = fract(gridUv) - 0.5;
    float rnd = hash21(id + fl * 19.37);
    if (rnd < density * 0.88) {
      vec2 offset = vec2(
        sin(u_auxPhase.z + rnd * 6.283) * 0.24,
        cos(u_auxPhase.y + rnd * 12.566) * 0.24
      );
      float dist = length(gv - offset);
      float radius = mix(0.024, 0.065, hash21(id * 2.1 + 7.4));
      float glow = exp(-dist * dist / (radius * radius));
      float twinkle = 0.62 + 0.38 * sin(u_auxPhase.w + rnd * 15.0);
      accum += glow * twinkle * (0.36 - fl * 0.1);
    }
  }
  return accum;
}

void main() {
  float portraitFactor = clamp((u_res.y / max(u_res.x, 1.0)) - 1.0, 0.0, 1.0);
  float refDim = mix(min(u_res.x, u_res.y), sqrt(u_res.x * u_res.y), portraitFactor * 0.62);
  vec2 aspectUv = (gl_FragCoord.xy - 0.5 * u_res) / max(refDim, 1.0);
  vec2 ptr = u_pointer * 0.14;
  float seedOff = u_seed * 6.2831;

  // CPU-precomputed continuous drift vectors (immune to phase wraps and mediump drift)
  vec2 driftQ = u_driftVec.xy * 1.18;
  vec2 driftR = u_driftVec.zw * 0.94;

  // 1. Deep Liquid Domain-Warped Color Fields
  vec2 warpP = aspectUv * mix(1.18 + u_mode * 0.14, 1.02 + u_mode * 0.10, portraitFactor) + ptr * 0.60;
  vec2 q;
  vec2 r;
  float field;
  if (u_mobile > 0.5) {
    q = vec2(fbm2(warpP + driftQ), fbm2(warpP + vec2(5.2, 1.3) - driftQ * 0.85));
    r = vec2(fbm2(warpP + 1.95 * q + vec2(1.7, 9.2) + driftR), q.y * 0.85 + sin(driftR.x + warpP.x) * 0.12);
    field = fbm3(warpP + 1.90 * r);
  } else {
    q = vec2(fbm4(warpP + driftQ), fbm4(warpP + vec2(5.2, 1.3) - driftQ * 0.85));
    r = vec2(
      fbm4(warpP + 2.15 * q + vec2(1.7, 9.2) + driftR),
      fbm4(warpP + 2.15 * q + vec2(8.3, 2.8) - driftR * 0.9)
    );
    field = fbm4(warpP + 1.92 * r);
  }
  float ridge = smoothstep(0.22, 0.86, abs(q.x - r.y) * 1.80);

  float reactScale = mix(1.0, 0.72, u_lyricsOnly);
  float e = u_energy * reactScale;
  float bass = u_bass * reactScale;
  float mid = u_mid * reactScale;
  float treble = u_treble * reactScale;
  float ambWave = u_ambientWave * reactScale;
  float ambDepth = u_ambientDepth * reactScale;
  float ambEdge = u_ambientEdge * reactScale;

  vec3 baseCol = mix(u_deep * 0.72, u_secondary, smoothstep(0.12, 0.78, field));
  baseCol = mix(baseCol, u_primary, smoothstep(0.28, 0.92, dot(q, r) * 1.42));
  baseCol += u_glow * pow(ridge, 2.1) * (0.24 + e * 0.22 + bass * 0.10 + treble * 0.08 + ambEdge * 0.14) * u_glowScale;

  // 2. Layered Luminous Volumetric Waves (strict 1.0 phase multipliers — zero loop seams)
  float waveAccum = 0.0;
  float waveSecondary = 0.0;
  float freqScale = mix(1.85, 3.1, u_mode / 3.0) * mix(1.0, 0.86, portraitFactor);
  float sharpness = mix(8.8, 4.4, u_smoothness);
  float ribbonWidth = mix(20.0, 10.8, u_smoothness);
  float waveYBase = mix(-0.32, -0.46, portraitFactor);
  float waveYStep = mix(0.22, 0.31, portraitFactor);
  float waveAmp = mix(1.0, 1.15, portraitFactor);
  float waveMainAmp = 0.238 * (1.0 + bass * 0.22 + e * 0.14 + ambWave * 0.26);
  float waveSecAmp = 0.148 * (1.0 + mid * 0.24 + e * 0.12 + ambDepth * 0.28);

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float bandP = i == 0 ? u_wavePhase.x : (i == 1 ? u_wavePhase.y : (i == 2 ? u_wavePhase.z : u_wavePhase.w));
    float cosBandP = i == 0 ? u_waveCosPhase.x : (i == 1 ? u_waveCosPhase.y : (i == 2 ? u_waveCosPhase.z : u_waveCosPhase.w));
    float phase = bandP + fi * 1.45 + seedOff;
    float cosPhase = cosBandP + fi * 1.05 + seedOff * 0.7;
    float midPhaseBend = mid * 0.22 * sin(u_auxPhase.y + fi * 1.15) + ambWave * 0.18 * cos(u_auxPhase.x + fi * 1.35);
    float curve =
      (sin(aspectUv.x * (freqScale + fi * 0.48) + phase + q.x * 1.85) * waveMainAmp +
      cos(aspectUv.x * 1.32 - cosPhase + r.y * (1.45 + mid * 0.26 + ambDepth * 0.18) + midPhaseBend) * waveSecAmp) * waveAmp;
    float yTarget = waveYBase + fi * waveYStep + ptr.y * 0.38;
    float dist = abs(aspectUv.y - yTarget - curve);
    float band = exp(-dist * (sharpness - fi * 0.72));
    waveAccum += band * (0.26 + 0.055 * sin(u_auxPhase.w + fi) + ambWave * 0.06);
    waveSecondary += exp(-dist * ribbonWidth) * (0.21 + treble * 0.045 + e * 0.035 + ambEdge * 0.055);
  }

  // 3. Slowly Shifting 3D Spatial Structure + Soft Volumetric Lighting
  vec3 ro = vec3(ptr.x * 1.1, ptr.y * 0.85, 2.85);
  vec3 rd = normalize(vec3(aspectUv * 1.08, -1.65));
  float depth = 0.6;
  float volGlow = 0.0;
  float volRim = 0.0;

  if (u_lyricsOnly < 0.5 && u_quality > 0.2) {
    if (u_mobile > 0.5) {
      for (int i = 0; i < 4; i++) {
        vec3 pos = ro + rd * depth;
        float d = map3D(pos);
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
        float d = map3D(pos);
        float fog = exp(-max(d, 0.0) * 3.1);
        volGlow += fog * 0.085;
        volRim += exp(-abs(d) * 7.5) * 0.09;
        depth += max(0.13, d * 0.52);
      }
    }
  }

  vec3 col = baseCol;
  col += mix(u_primary, u_accent, 0.55) * waveAccum * (0.54 + bass * 0.18 + e * 0.28 + ambWave * 0.22);
  col += u_accent * waveSecondary * (0.31 + mid * 0.14 + treble * 0.10 + e * 0.20 + ambEdge * 0.18) * u_glowScale;

  if (u_lyricsOnly < 0.5) {
    vec3 lightColor = mix(u_glow, u_accent, 0.45);
    col += lightColor * volGlow * (0.46 + bass * 0.16 + e * 0.26 + ambDepth * 0.22) * u_glowScale;
    col += u_accent * volRim * (0.32 + treble * 0.14 + bass * 0.10 + e * 0.22 + ambEdge * 0.20) * u_glowScale;
  } else {
    col = mix(col, mix(u_primary, u_secondary, 0.5), 0.22);
    col += u_glow * pow(field, 2.0) * (0.24 + e * 0.12 + ambEdge * 0.12) * u_glowScale;
  }

  // 4. Organic Atmospheric Drifting Particles
  float pDust = particleField(aspectUv + ptr * 0.32, u_particles, seedOff);
  col += mix(u_accent, vec3(1.0), 0.35) * pDust * (0.40 + treble * 0.18 + e * 0.24 + ambEdge * 0.16) * u_glowScale;

  // 5. Soft Atmospheric Vignette + Palette Perimeter Breathing (aspect-adaptive on portrait to avoid black bands)
  vec2 vigScale = vec2(0.88, mix(1.05, 0.64, portraitFactor));
  float vigOuter = mix(1.42, 1.54, portraitFactor);
  float vigDist = length(aspectUv * vigScale);
  float vig = smoothstep(vigOuter, 0.25, vigDist);
  float rimAura = smoothstep(0.32, 1.18, vigDist) * (1.0 - smoothstep(1.18, 1.65, vigDist));
  col += mix(u_primary, u_accent, 0.55) * rimAura * ambEdge * 0.12 * u_glowScale;
  col *= mix(mix(0.46, 0.58, portraitFactor), 1.0, vig);

  float master = mix(0.35, 1.08, u_intensity) * mix(1.0, 0.42, u_videoDim);
  col = mix(u_deep * 0.4, col, master);

  // Subtle music-driven vibrancy & luminance envelope (preserving palette fidelity & softness)
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float vibrancyBoost = 1.0 + clamp(e * 0.14 + bass * 0.04 + ambEdge * 0.05, 0.0, 0.18);
  col = max(mix(vec3(lum), col, vibrancyBoost), vec3(0.0));
  col *= 1.0 + clamp(e * 0.12 + bass * 0.04 + ambDepth * 0.04, 0.0, 0.15);

  col = col / (1.0 + col * 0.22);
  col = pow(max(col, vec3(0.0)), vec3(0.95));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function ImmersiveMusicCanvas({
  configOverride,
  previewMode = false,
  embedded = false,
  suspended = false,
}: {
  configOverride?: VisualizerConfig;
  previewMode?: boolean;
  embedded?: boolean;
  suspended?: boolean;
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
    activeMoodAtmosphere,
    isMobileViewport,
    isMobileNowPlayingOpen,
    isCanvasVideoCoveringStage,
  } = useVybe();

  const visConfig = configOverride ?? activeVisualizerConfig;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ nx: 0, ny: 0, tx: 0, ty: 0 });
  const [glRecoveryTick, setGlRecoveryTick] = useState(0);

  // Keep function references stable so track/setting updates never tear down or restart the WebGL loop
  const readAudioBandsRef = useRef(readAudioBands);
  readAudioBandsRef.current = readAudioBands;
  const getPlaybackTimingSnapshotRef = useRef(getPlaybackTimingSnapshot);
  getPlaybackTimingSnapshotRef.current = getPlaybackTimingSnapshot;

  const isLyricsOnly = !previewMode && settings.visualMode === 'lyrics-only';
  const isCanvasLyricsMode = !previewMode && settings.visualMode === 'canvas-lyrics';
  const isCinemaMode = !previewMode && settings.visualMode === 'cinema';
  const cinemaSubMode = settings.cinemaSubMode ?? 'canvas';
  const hasHtml5Video = Boolean(currentTrack?.videoUrl);
  const isStaticArtworkBg =
    !previewMode &&
    settings.backgroundMode === 'static-artwork' &&
    !isCanvasLyricsMode &&
    !isCinemaMode;
  const isVideoBg =
    !previewMode &&
    activeView === 'home' &&
    settings.backgroundMode === 'video' &&
    hasHtml5Video;

  const isVisualizerActive =
    (visConfig.enabled || isCanvasLyricsMode || isCinemaMode || embedded) &&
    !isVideoBg &&
    !isStaticArtworkBg;
  const isOccluded =
    Boolean(suspended) ||
    (!previewMode &&
      !embedded &&
      (isCanvasVideoCoveringStage ||
        (activeView === 'settings' && isMobileViewport) ||
        (isMobileViewport && isMobileNowPlayingOpen)));

  const effectiveReducedMotion =
    visConfig.reducedMotionMode === 'always'
      ? true
      : visConfig.reducedMotionMode === 'off'
        ? false
        : settings.reducedMotion;

  const baseIntensity = Math.max(0, Math.min(1, visConfig.intensity / 100));
  const cinemaIntensityFactor = isCinemaMode
    ? Math.max(0.18, Math.min(1.25, (settings.cinemaEffectIntensity ?? 78) / 72))
    : 1;
  const cinemaDimFactor = isCinemaMode
    ? Math.max(0.32, 1 - ((settings.cinemaBgDim ?? 38) / 100) * 0.65)
    : 1;
  const intensity = Math.max(
    0,
    Math.min(1, baseIntensity * cinemaIntensityFactor * cinemaDimFactor)
  );
  const moodSpeedMult = activeMoodAtmosphere?.motionSpeed ?? 1;
  const moodGlowMult = activeMoodAtmosphere?.glowBoost ?? 1;
  const speedNorm = Math.max(
    0.15,
    Math.min(1.8, (visConfig.speed / 100) * moodSpeedMult)
  );
  const glowScale = Math.max(
    0.15,
    Math.min(1.5, (visConfig.glowIntensity / 100) * moodGlowMult * (isCinemaMode ? 1.08 : 1))
  );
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
    : Math.max(
        0,
        Math.min(
          1,
          (visConfig.particleDensity / 100) * (isCinemaMode && cinemaSubMode === 'ambient' ? 1.15 : 1)
        )
      );
  const motionEnabled =
    !effectiveReducedMotion && intensity > 0.02 && isVisualizerActive;

  const deepPalette = activePalette.deep ?? [14, 18, 28];

  // Cache target normalized CSS/palette colors outside the rAF render loop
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
    const parseHexNorm = (hex?: string | null): [number, number, number] | null => {
      if (!hex) return null;
      const clean = hex.replace('#', '');
      if (clean.length !== 6) return null;
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      if ([r, g, b].some((n) => Number.isNaN(n))) return null;
      return [r / 255, g / 255, b / 255];
    };

    const blendNorm = (
      base: [number, number, number],
      tint: [number, number, number] | null,
      weight: number
    ): [number, number, number] => {
      if (!tint) return base;
      return [
        base[0] * (1 - weight) + tint[0] * weight,
        base[1] * (1 - weight) + tint[1] * weight,
        base[2] * (1 - weight) + tint[2] * weight,
      ];
    };

    const moodPrimary = parseHexNorm(activeMoodAtmosphere?.accentHex);
    const moodSecondary = parseHexNorm(activeMoodAtmosphere?.secondaryHex);
    const fallbackDeep: [number, number, number] = activePalette.deep ?? [14, 18, 28];
    const syncPaletteCache = () => {
      const baseP = readCssRgbNorm('--vybe-primary', activePalette.primary);
      const baseS = readCssRgbNorm('--vybe-secondary', activePalette.secondary);
      const baseA = readCssRgbNorm('--vybe-accent', activePalette.accent);
      const baseG = readCssRgbNorm('--vybe-glow', activePalette.glow);
      const baseD = readCssRgbNorm('--vybe-deep', fallbackDeep);
      paletteRgbRef.current = {
        primary: blendNorm(baseP, moodPrimary, 0.56),
        secondary: blendNorm(baseS, moodSecondary, 0.52),
        accent: blendNorm(baseA, moodPrimary, 0.62),
        glow: blendNorm(baseG, moodSecondary ?? moodPrimary, 0.54),
        deep: blendNorm(baseD, moodSecondary, 0.25),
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
  }, [activePalette, activeMoodAtmosphere]);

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
    sourceType: currentTrack?.sourceType ?? null,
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
    sourceType: currentTrack?.sourceType ?? null,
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

  // Ref to wake up suspended rAF loop or sync canvas dimensions on mode/fullscreen transitions
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const resizeNowRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!isOccluded) {
      resumeLoopRef.current?.();
    }
  }, [isOccluded]);

  useEffect(() => {
    if (!isVisualizerActive) return;
    resizeNowRef.current?.();
    const raf = requestAnimationFrame(() => resizeNowRef.current?.());
    const settleTimer = window.setTimeout(() => resizeNowRef.current?.(), 540);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
    };
  }, [isVisualizerActive, isCinemaMode, isCanvasLyricsMode, settings.visualMode, isMobileViewport]);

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

    // Canvas 2D calm liquid-wave + drifting bokeh fallback when WebGL is unavailable
    if (!gl) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let raf = 0;
      let disposed = false;
      let width = 0;
      let height = 0;
      let t = 0;
      let energy2d = 0.1;
      let bass2d = 0;
      let mid2d = 0;
      let treble2d = 0;
      let ambientWave2d = 0;
      let ambientDepth2d = 0;
      let ambientEdge2d = 0;
      let last = performance.now();

      const renderedPal = {
        primary: [...paletteRgbRef.current.primary] as [number, number, number],
        secondary: [...paletteRgbRef.current.secondary] as [number, number, number],
        accent: [...paletteRgbRef.current.accent] as [number, number, number],
        deep: [...paletteRgbRef.current.deep] as [number, number, number],
      };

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

      resizeNowRef.current = resize2d;
      resize2d();
      const ro =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => resize2d())
          : null;
      ro?.observe(container);
      if (!previewMode && typeof document !== 'undefined') {
        ro?.observe(document.documentElement);
      }
      window.addEventListener('resize', resize2d);
      window.addEventListener('orientationchange', resize2d);
      window.visualViewport?.addEventListener('resize', resize2d);
      document.addEventListener('fullscreenchange', resize2d);
      document.addEventListener('webkitfullscreenchange', resize2d);

      const draw2d = (now: number) => {
        raf = 0;
        if (disposed || document.hidden || stateRef.current.isOccluded) {
          return;
        }
        const rawDt = (now - last) / 1000;
        last = now;
        if (rawDt <= 0) {
          raf = requestAnimationFrame(draw2d);
          return;
        }
        const dt = Math.min(0.05, rawDt);
        const st = stateRef.current;
        const bands = readAudioBandsRef.current();
        const snap = getPlaybackTimingSnapshotRef.current();
        const playingNow = snap.isPlaying;
        const interpolatedPosSec = playingNow
          ? snap.currentTime + Math.max(0, (now - snap.lastUpdatedPerfMs) / 1000)
          : snap.currentTime;

        const targets2d = computeVisualShaderTargets({
          sourceType: st.sourceType,
          bands,
          posSec: interpolatedPosSec,
          seedNorm: st.seedNorm,
          isPlaying: playingNow,
          motionEnabled: st.motionEnabled,
          isLyricsOnly: st.isLyricsOnly,
        });

        bass2d +=
          (targets2d.targetBass - bass2d) *
          expSmoothFactor(targets2d.targetBass > bass2d ? 6.5 : 2.3, dt);
        mid2d +=
          (targets2d.targetMid - mid2d) *
          expSmoothFactor(targets2d.targetMid > mid2d ? 4.2 : 2.0, dt);
        treble2d +=
          (targets2d.targetTreble - treble2d) *
          expSmoothFactor(targets2d.targetTreble > treble2d ? 5.2 : 2.8, dt);
        energy2d +=
          (targets2d.targetEnergy - energy2d) *
          expSmoothFactor(targets2d.targetEnergy > energy2d ? 3.2 : 1.5, dt);
        ambientWave2d +=
          (targets2d.targetAmbientWave - ambientWave2d) *
          expSmoothFactor(targets2d.targetAmbientWave > ambientWave2d ? 2.6 : 1.4, dt);
        ambientDepth2d +=
          (targets2d.targetAmbientDepth - ambientDepth2d) *
          expSmoothFactor(targets2d.targetAmbientDepth > ambientDepth2d ? 2.4 : 1.4, dt);
        ambientEdge2d +=
          (targets2d.targetAmbientEdge - ambientEdge2d) *
          expSmoothFactor(targets2d.targetAmbientEdge > ambientEdge2d ? 2.8 : 1.5, dt);

        if (st.motionEnabled) {
          t +=
            dt *
            st.speedNorm *
            0.48 *
            (1 + energy2d * 0.38 + mid2d * 0.14 + ambientWave2d * 0.22);
        }

        const palAlpha = expSmoothFactor(2.8, dt);
        const targetPal = paletteRgbRef.current;
        lerpRgbTuple(renderedPal.primary, targetPal.primary, palAlpha);
        lerpRgbTuple(renderedPal.secondary, targetPal.secondary, palAlpha);
        lerpRgbTuple(renderedPal.accent, targetPal.accent, palAlpha);
        lerpRgbTuple(renderedPal.deep, targetPal.deep, palAlpha);

        const p = [Math.round(renderedPal.primary[0] * 255), Math.round(renderedPal.primary[1] * 255), Math.round(renderedPal.primary[2] * 255)];
        const s = [Math.round(renderedPal.secondary[0] * 255), Math.round(renderedPal.secondary[1] * 255), Math.round(renderedPal.secondary[2] * 255)];
        const a = [Math.round(renderedPal.accent[0] * 255), Math.round(renderedPal.accent[1] * 255), Math.round(renderedPal.accent[2] * 255)];
        const d = [Math.round(renderedPal.deep[0] * 255), Math.round(renderedPal.deep[1] * 255), Math.round(renderedPal.deep[2] * 255)];

        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
        ctx.fillRect(0, 0, width, height);

        ctx.globalCompositeOperation = 'screen';
        const energyScale =
          1 + bass2d * 0.1 + energy2d * 0.09 + ambientDepth2d * 0.12;
        const midDrift =
          1 + mid2d * 0.18 + energy2d * 0.08 + ambientWave2d * 0.24;
        const blobs = [
          {
            x: width * (0.28 + Math.sin(t * 0.38) * 0.17 * midDrift),
            y: height * (0.32 + Math.cos(t * 0.32) * 0.16 * midDrift),
            c: p,
            r: Math.max(width, height) * 0.56 * energyScale,
          },
          {
            x: width * (0.72 + Math.cos(t * 0.29) * 0.17 * midDrift),
            y: height * (0.66 + Math.sin(t * 0.35) * 0.16 * midDrift),
            c: s,
            r: Math.max(width, height) * 0.59 * energyScale,
          },
          {
            x: width * (0.5 + Math.sin(t * 0.42 + 1.2) * 0.21 * midDrift),
            y: height * (0.48 + Math.cos(t * 0.34) * 0.18 * midDrift),
            c: a,
            r: Math.max(width, height) * (0.44 + ambientEdge2d * 0.08) * energyScale,
          },
        ];
        const blobAlpha = Math.min(
          0.74,
          (0.4 + energy2d * 0.22 + bass2d * 0.1 + ambientEdge2d * 0.11) * st.intensity
        );
        for (const b of blobs) {
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
          g.addColorStop(
            0,
            `rgba(${b.c[0]}, ${b.c[1]}, ${b.c[2]}, ${blobAlpha.toFixed(3)})`
          );
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }

        if (st.particleDensity > 0.04) {
          const count = Math.round(st.particleDensity * 22);
          const pAlpha = Math.min(0.45, (0.26 + treble2d * 0.08 + energy2d * 0.05) * st.glowScale);
          for (let i = 0; i < count; i++) {
            const px = (Math.sin(i * 12.9898 + t * 0.09) * 0.5 + 0.5) * width;
            const py = (Math.cos(i * 78.233 - t * 0.07) * 0.5 + 0.5) * height;
            const pr = 1.4 + (i % 3) * 0.9;
            ctx.fillStyle = `rgba(${a[0]}, ${a[1]}, ${a[2]}, ${pAlpha.toFixed(2)})`;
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
        resizeNowRef.current = null;
        if (raf) cancelAnimationFrame(raf);
        ro?.disconnect();
        window.removeEventListener('resize', resize2d);
        window.removeEventListener('orientationchange', resize2d);
        window.visualViewport?.removeEventListener('resize', resize2d);
        document.removeEventListener('fullscreenchange', resize2d);
        document.removeEventListener('webkitfullscreenchange', resize2d);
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
      driftVec: gl.getUniformLocation(prog, 'u_driftVec'),
      blob1: gl.getUniformLocation(prog, 'u_blob1'),
      blob2: gl.getUniformLocation(prog, 'u_blob2'),
      blob3: gl.getUniformLocation(prog, 'u_blob3'),
      wavePhase: gl.getUniformLocation(prog, 'u_wavePhase'),
      waveCosPhase: gl.getUniformLocation(prog, 'u_waveCosPhase'),
      auxPhase: gl.getUniformLocation(prog, 'u_auxPhase'),
      particleFlow: gl.getUniformLocation(prog, 'u_particleFlow'),
      energy: gl.getUniformLocation(prog, 'u_energy'),
      bass: gl.getUniformLocation(prog, 'u_bass'),
      mid: gl.getUniformLocation(prog, 'u_mid'),
      treble: gl.getUniformLocation(prog, 'u_treble'),
      ambientWave: gl.getUniformLocation(prog, 'u_ambientWave'),
      ambientDepth: gl.getUniformLocation(prog, 'u_ambientDepth'),
      ambientEdge: gl.getUniformLocation(prog, 'u_ambientEdge'),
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

    resizeNowRef.current = applyResize;
    applyResize();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => applyResize())
        : null;
    ro?.observe(container);
    if (!previewMode && typeof document !== 'undefined') {
      ro?.observe(document.documentElement);
    }
    window.addEventListener('resize', applyResize);
    window.addEventListener('orientationchange', applyResize);
    window.visualViewport?.addEventListener('resize', applyResize);
    document.addEventListener('fullscreenchange', applyResize);
    document.addEventListener('webkitfullscreenchange', applyResize);

    let rafId = 0;
    let disposed = false;
    let contextLost = false;
    let simTime = 0;
    let lastTime = performance.now();
    let smoothEnergy = 0.1;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    let smoothAmbientWave = 0;
    let smoothAmbientDepth = 0;
    let smoothAmbientEdge = 0;
    let smoothMode = Number(stateRef.current.mode);
    let smoothSeed = stateRef.current.seedNorm;
    let smoothLyrics = stateRef.current.isLyricsOnly ? 1 : 0;
    let smoothVideoDim = stateRef.current.isVideoBg ? 1 : 0;
    let slowFrames = 0;
    let healthyFrames = 0;

    const renderedPal = {
      primary: [...paletteRgbRef.current.primary] as [number, number, number],
      secondary: [...paletteRgbRef.current.secondary] as [number, number, number],
      accent: [...paletteRgbRef.current.accent] as [number, number, number],
      glow: [...paletteRgbRef.current.glow] as [number, number, number],
      deep: [...paletteRgbRef.current.deep] as [number, number, number],
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || contextLost || document.hidden || stateRef.current.isOccluded) {
        return;
      }

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      if (rawDt <= 0) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      // Strictly monotonic elapsed time with delta clamping so tab sleep / stalls never jump motion
      const dt = Math.min(0.05, rawDt);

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
      const bands = readAudioBandsRef.current();
      const snap = getPlaybackTimingSnapshotRef.current();
      const interpolatedPosSec = snap.isPlaying
        ? snap.currentTime + Math.max(0, (now - snap.lastUpdatedPerfMs) / 1000)
        : snap.currentTime;

      // Provider-aware reactivity with smooth attack/release:
      // Mode A ('real-audio'): genuine Web Audio AnalyserNode bands on local non-DRM audio/video
      // Mode B ('verified-rhythmic'): reserved only for verified provider rhythmic data
      // Mode C ('ambient-fallback'): honest aesthetic wave, depth & glow modulation during Spotify/podcast playback
      const targets = computeVisualShaderTargets({
        sourceType: st.sourceType,
        bands,
        posSec: interpolatedPosSec,
        seedNorm: st.seedNorm,
        isPlaying: snap.isPlaying,
        motionEnabled: st.motionEnabled,
        isLyricsOnly: st.isLyricsOnly,
      });

      // FPS-independent asymmetric attack/release smoothing across 30/60/90/120/144/240Hz
      const bassAlpha = expSmoothFactor(targets.targetBass > smoothBass ? 6.5 : 2.3, dt);
      const midAlpha = expSmoothFactor(targets.targetMid > smoothMid ? 4.2 : 2.0, dt);
      const trebleAlpha = expSmoothFactor(targets.targetTreble > smoothTreble ? 5.2 : 2.8, dt);
      const energyAlpha = expSmoothFactor(targets.targetEnergy > smoothEnergy ? 3.0 : 1.5, dt);
      const ambWaveAlpha = expSmoothFactor(targets.targetAmbientWave > smoothAmbientWave ? 2.6 : 1.4, dt);
      const ambDepthAlpha = expSmoothFactor(targets.targetAmbientDepth > smoothAmbientDepth ? 2.4 : 1.4, dt);
      const ambEdgeAlpha = expSmoothFactor(targets.targetAmbientEdge > smoothAmbientEdge ? 2.8 : 1.5, dt);
      const paramAlpha = expSmoothFactor(1.6, dt);
      const toggleAlpha = expSmoothFactor(3.6, dt);
      const pointerAlpha = expSmoothFactor(2.4, dt);
      const palAlpha = expSmoothFactor(2.8, dt);

      smoothBass += (targets.targetBass - smoothBass) * bassAlpha;
      smoothMid += (targets.targetMid - smoothMid) * midAlpha;
      smoothTreble += (targets.targetTreble - smoothTreble) * trebleAlpha;
      smoothEnergy += (targets.targetEnergy - smoothEnergy) * energyAlpha;
      smoothAmbientWave += (targets.targetAmbientWave - smoothAmbientWave) * ambWaveAlpha;
      smoothAmbientDepth += (targets.targetAmbientDepth - smoothAmbientDepth) * ambDepthAlpha;
      smoothAmbientEdge += (targets.targetAmbientEdge - smoothAmbientEdge) * ambEdgeAlpha;

      if (st.motionEnabled) {
        // Noticeable yet graceful continuous flow; accelerates smoothly during active playback
        const flowLift =
          1 + smoothEnergy * 0.42 + smoothMid * 0.18 + smoothAmbientWave * 0.24;
        simTime += dt * st.speedNorm * 0.56 * flowLift;
      }

      smoothMode += (st.mode - smoothMode) * paramAlpha;
      smoothSeed += (st.seedNorm - smoothSeed) * paramAlpha;
      smoothLyrics += ((st.isLyricsOnly ? 1 : 0) - smoothLyrics) * toggleAlpha;
      smoothVideoDim += ((st.isVideoBg ? 1 : 0) - smoothVideoDim) * toggleAlpha;

      pointerRef.current.nx +=
        (pointerRef.current.tx - pointerRef.current.nx) * pointerAlpha;
      pointerRef.current.ny +=
        (pointerRef.current.ty - pointerRef.current.ny) * pointerAlpha;

      const targetPal = paletteRgbRef.current;
      lerpRgbTuple(renderedPal.primary, targetPal.primary, palAlpha);
      lerpRgbTuple(renderedPal.secondary, targetPal.secondary, palAlpha);
      lerpRgbTuple(renderedPal.accent, targetPal.accent, palAlpha);
      lerpRgbTuple(renderedPal.glow, targetPal.glow, palAlpha);
      lerpRgbTuple(renderedPal.deep, targetPal.deep, palAlpha);

      const qualityFactor =
        st.performanceProfile === 'performance'
          ? 0.55
          : st.performanceProfile === 'quality'
            ? 1.0
            : isMobileBounds
              ? 0.72
              : 0.85;

      const uPhase = computeContinuousShaderPhaseUniforms(simTime, smoothSeed);

      gl.uniform2f(uniforms.res, canvas.width, canvas.height);
      gl.uniform4f(
        uniforms.driftVec,
        uPhase.driftVec[0],
        uPhase.driftVec[1],
        uPhase.driftVec[2],
        uPhase.driftVec[3]
      );
      gl.uniform3f(uniforms.blob1, uPhase.blob1[0], uPhase.blob1[1], uPhase.blob1[2]);
      gl.uniform3f(uniforms.blob2, uPhase.blob2[0], uPhase.blob2[1], uPhase.blob2[2]);
      gl.uniform3f(uniforms.blob3, uPhase.blob3[0], uPhase.blob3[1], uPhase.blob3[2]);
      gl.uniform4f(
        uniforms.wavePhase,
        uPhase.wavePhase[0],
        uPhase.wavePhase[1],
        uPhase.wavePhase[2],
        uPhase.wavePhase[3]
      );
      gl.uniform4f(
        uniforms.waveCosPhase,
        uPhase.waveCosPhase[0],
        uPhase.waveCosPhase[1],
        uPhase.waveCosPhase[2],
        uPhase.waveCosPhase[3]
      );
      gl.uniform4f(
        uniforms.auxPhase,
        uPhase.auxPhase[0],
        uPhase.auxPhase[1],
        uPhase.auxPhase[2],
        uPhase.auxPhase[3]
      );
      gl.uniform4f(
        uniforms.particleFlow,
        uPhase.particleFlow[0],
        uPhase.particleFlow[1],
        uPhase.particleFlow[2],
        uPhase.particleFlow[3]
      );
      gl.uniform1f(uniforms.energy, smoothEnergy);
      gl.uniform1f(uniforms.bass, smoothBass);
      gl.uniform1f(uniforms.mid, smoothMid);
      gl.uniform1f(uniforms.treble, smoothTreble);
      gl.uniform1f(uniforms.ambientWave, smoothAmbientWave);
      gl.uniform1f(uniforms.ambientDepth, smoothAmbientDepth);
      gl.uniform1f(uniforms.ambientEdge, smoothAmbientEdge);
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

      gl.uniform3f(
        uniforms.primary,
        renderedPal.primary[0],
        renderedPal.primary[1],
        renderedPal.primary[2]
      );
      gl.uniform3f(
        uniforms.secondary,
        renderedPal.secondary[0],
        renderedPal.secondary[1],
        renderedPal.secondary[2]
      );
      gl.uniform3f(
        uniforms.accent,
        renderedPal.accent[0],
        renderedPal.accent[1],
        renderedPal.accent[2]
      );
      gl.uniform3f(
        uniforms.glow,
        renderedPal.glow[0],
        renderedPal.glow[1],
        renderedPal.glow[2]
      );
      gl.uniform3f(
        uniforms.deep,
        renderedPal.deep[0],
        renderedPal.deep[1],
        renderedPal.deep[2]
      );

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
      resizeNowRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', applyResize);
      window.removeEventListener('orientationchange', applyResize);
      window.visualViewport?.removeEventListener('resize', applyResize);
      document.removeEventListener('fullscreenchange', applyResize);
      document.removeEventListener('webkitfullscreenchange', applyResize);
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
  }, [isVisualizerActive, glRecoveryTick]);

  const isCenteredMode =
    visConfig.presentation === 'centered' && !isCanvasLyricsMode && !isCinemaMode;

  const staticArtworkSrc =
    currentTrack?.officialArtwork || currentTrack?.artwork || '';

  // Static Artwork Background Mode: calm atmospheric still backdrop from current track artwork
  if (isStaticArtworkBg) {
    return (
      <div
        data-testid="static-artwork-backdrop"
        className={`${
          previewMode || embedded
            ? 'absolute inset-0'
            : 'fixed inset-0 w-full h-full min-w-full min-h-full'
        } z-0 overflow-hidden bg-[#040509] pointer-events-none select-none`}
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
        className={`${
          previewMode || embedded
            ? 'absolute inset-0'
            : 'fixed inset-0 w-full h-full min-w-full min-h-full'
        } z-0 bg-[#040509] pointer-events-none select-none`}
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
      data-testid={
        previewMode
          ? 'visualizer-preview-stage'
          : embedded
            ? 'visualizer-embedded-stage'
            : 'visualizer-stage'
      }
      data-visualizer-presentation={visConfig.presentation}
      data-visualizer-suspended={isOccluded ? 'true' : 'false'}
      className={`${
        previewMode || embedded
          ? 'absolute inset-0'
          : 'fixed inset-0 w-full h-full min-w-full min-h-full'
      } z-0 overflow-hidden bg-[#040509] pointer-events-none select-none flex items-center justify-center`}
      style={
        !previewMode && !embedded && isCenteredMode
          ? {
              paddingTop: 'max(64px, calc(env(safe-area-inset-top, 0px) + 56px), 8vh)',
              paddingBottom: 'max(132px, calc(env(safe-area-inset-bottom, 0px) + 112px), 17vh)',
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
        className={`relative overflow-hidden ${
          isCenteredMode
            ? 'aspect-square shrink-0 transition-all duration-500'
            : 'w-full h-full'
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
              ? {
                  filter: `blur(${visConfig.blurPx}px)`,
                  transform: 'scale(1.06)',
                  transformOrigin: 'center center',
                }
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
