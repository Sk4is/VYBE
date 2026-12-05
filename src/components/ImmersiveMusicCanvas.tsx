import { useEffect, useMemo, useRef } from 'react';
import { useVybe } from '../context/VybeContext';
import { VisualizerConfig } from '../types/music';

type CompositionMode = 0 | 1 | 2 | 3;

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
precision highp float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform float u_energy;
uniform float u_intensity;
uniform float u_glowScale;
uniform float u_smoothness;
uniform float u_particles;
uniform float u_quality;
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
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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

float fbm(vec2 p) {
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

float map3D(vec3 p, float t, float seedOffset) {
  float drift = t * 0.28 + seedOffset;
  vec3 p1 = p - vec3(
    sin(drift * 0.9) * 1.15,
    cos(drift * 0.72) * 0.68,
    sin(drift * 0.55) * 0.55
  );
  vec3 p2 = p - vec3(
    cos(drift * 0.68 + 2.1) * 1.25,
    sin(drift * 0.85 + 1.4) * 0.72,
    cos(drift * 0.61 + 0.9) * 0.6
  );
  vec3 p3 = p - vec3(
    sin(drift * 0.52 + 4.0) * 0.85,
    cos(drift * 0.64 + 3.1) * 0.88,
    sin(drift * 0.78 + 2.2) * 0.48
  );

  float d1 = length(p1) - (0.68 + 0.14 * sin(t * 0.6 + p.y * 2.0));
  float d2 = length(p2) - (0.60 + 0.12 * cos(t * 0.5 + p.x * 2.2));
  float d3 = length(p3) - 0.54;

  float blob = smin(smin(d1, d2, 0.85), d3, 0.85);
  float fold = sin(p.x * 2.1 + t * 0.45) * cos(p.y * 1.9 - t * 0.35) * 0.16;
  return blob + fold;
}

float particleField(vec2 uv, float t, float density, float seedOff) {
  if (density <= 0.02) return 0.0;
  float accum = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float scale = 3.4 + fl * 2.6;
    vec2 flow = vec2(t * (0.045 + fl * 0.03), -t * (0.035 + fl * 0.025));
    vec2 gridUv = uv * scale + flow + vec2(seedOff * (0.4 + fl * 0.25));
    vec2 id = floor(gridUv);
    vec2 gv = fract(gridUv) - 0.5;
    float rnd = hash21(id + fl * 19.37);
    if (rnd < density * 0.88) {
      vec2 offset = vec2(
        sin(t * 0.55 + rnd * 6.283) * 0.26,
        cos(t * 0.48 + rnd * 12.566) * 0.26
      );
      float dist = length(gv - offset);
      float radius = mix(0.024, 0.065, hash21(id * 2.1 + 7.4));
      float glow = exp(-dist * dist / (radius * radius));
      float twinkle = 0.55 + 0.45 * sin(t * (0.9 + rnd) + rnd * 15.0);
      accum += glow * twinkle * (0.38 - fl * 0.1);
    }
  }
  return accum;
}

void main() {
  vec2 aspectUv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  vec2 ptr = u_pointer * 0.16;
  float t = u_time;
  float seedOff = u_seed * 6.2831;

  // 1. Deep Liquid Domain-Warped Color Fields
  vec2 warpP = aspectUv * (1.22 + u_mode * 0.16) + ptr * 0.65;
  vec2 q = vec2(
    fbm(warpP + vec2(0.0, t * 0.08 + seedOff)),
    fbm(warpP + vec2(5.2, -t * 0.07 + seedOff * 0.5))
  );
  vec2 r = vec2(
    fbm(warpP + 2.35 * q + vec2(1.7, 9.2) + t * 0.055),
    fbm(warpP + 2.35 * q + vec2(8.3, 2.8) - t * 0.048)
  );
  float field = fbm(warpP + 2.05 * r);
  float ridge = smoothstep(0.22, 0.86, abs(q.x - r.y) * 1.85);

  vec3 baseCol = mix(u_deep * 0.72, u_secondary, smoothstep(0.12, 0.78, field));
  baseCol = mix(baseCol, u_primary, smoothstep(0.28, 0.92, dot(q, r) * 1.45));
  baseCol += u_glow * pow(ridge, 2.1) * (0.25 + u_energy * 0.28) * u_glowScale;

  // 2. Layered Luminous Volumetric Waves (waveSmoothness tunes ribbon softness)
  float waveAccum = 0.0;
  float waveSecondary = 0.0;
  float freqScale = mix(2.0, 3.6, u_mode / 3.0);
  float sharpness = mix(9.5, 4.6, u_smoothness);
  float ribbonWidth = mix(22.0, 11.5, u_smoothness);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float phase = t * (0.28 + fi * 0.09) + fi * 1.45 + seedOff;
    float curve =
      sin(aspectUv.x * (freqScale + fi * 0.55) + phase + q.x * 2.1) * (0.24 + u_energy * 0.14) +
      cos(aspectUv.x * 1.4 - phase * 0.7 + r.y * 1.7) * 0.16;
    float yTarget = -0.32 + fi * 0.22 + ptr.y * 0.4;
    float dist = abs(aspectUv.y - yTarget - curve);
    float band = exp(-dist * (sharpness - fi * 0.75));
    waveAccum += band * (0.26 + 0.06 * sin(t + fi));
    waveSecondary += exp(-dist * ribbonWidth) * 0.22;
  }

  // 3. Slowly Shifting 3D Spatial Structure + Soft Volumetric Lighting
  vec3 ro = vec3(ptr.x * 1.2, ptr.y * 0.9, 2.85);
  vec3 rd = normalize(vec3(aspectUv * 1.08, -1.65));
  float depth = 0.6;
  float volGlow = 0.0;
  float volRim = 0.0;

  if (u_lyricsOnly < 0.5 && u_quality > 0.2) {
    for (int i = 0; i < 14; i++) {
      if (float(i) >= u_quality * 14.0) break;
      vec3 pos = ro + rd * depth;
      float d = map3D(pos, t, seedOff);
      float fog = exp(-max(d, 0.0) * 3.1);
      volGlow += fog * 0.085;
      volRim += exp(-abs(d) * 7.5) * 0.09;
      depth += max(0.13, d * 0.52);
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
  float pDust = particleField(aspectUv + ptr * 0.35, t, u_particles, seedOff);
  col += mix(u_accent, vec3(1.0), 0.35) * pDust * (0.42 + u_energy * 0.45) * u_glowScale;

  // 5. Soft Atmospheric Vignette
  float vig = smoothstep(1.42, 0.25, length(aspectUv * vec2(0.88, 1.05)));
  col *= mix(0.46, 1.0, vig);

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
  } = useVybe();

  const visConfig = configOverride ?? activeVisualizerConfig;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ nx: 0, ny: 0, tx: 0, ty: 0 });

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
  const effectiveReducedMotion =
    visConfig.reducedMotionMode === 'always'
      ? true
      : visConfig.reducedMotionMode === 'off'
        ? false
        : settings.reducedMotion;

  const intensity = Math.max(0, Math.min(1, visConfig.intensity / 100));
  const speedNorm = Math.max(0.15, Math.min(1.6, visConfig.speed / 100));
  const glowScale = Math.max(0.15, Math.min(1.35, visConfig.glowIntensity / 100));
  const waveSmoothness = Math.max(0, Math.min(1, visConfig.waveSmoothness / 100));
  const particleDensity = effectiveReducedMotion
    ? 0
    : Math.max(0, Math.min(1, visConfig.particleDensity / 100));
  const motionEnabled = !effectiveReducedMotion && intensity > 0.02 && isVisualizerActive;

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
    mode: trackVisualSignature.mode,
    seedNorm: trackVisualSignature.seedNorm,
  };

  useEffect(() => {
    if (!motionEnabled || previewMode) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [motionEnabled, previewMode]);

  useEffect(() => {
    if (!isVisualizerActive) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    const getMeasureBounds = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width || window.innerWidth));
      const h = Math.max(120, Math.round(rect.height || window.innerHeight));
      return { w, h };
    };

    // Canvas 2D liquid-wave + drifting bokeh fallback when WebGL is unavailable
    if (!gl) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let raf = 0;
      let width = 0;
      let height = 0;
      let t = 0;
      let last = performance.now();

      const resize2d = () => {
        const bounds = getMeasureBounds();
        const prof = stateRef.current.performanceProfile;
        const rawCap = prof === 'performance' ? 0.85 : prof === 'quality' ? 1.35 : 1.05;
        const dprCap = bounds.w < 768 ? Math.min(rawCap, 0.92) : rawCap;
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

      const draw2d = (now: number) => {
        if (document.hidden) {
          last = now;
          raf = requestAnimationFrame(draw2d);
          return;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const st = stateRef.current;
        const snap = getPlaybackTimingSnapshot();
        const playingNow = snap.isPlaying;
        if (st.motionEnabled) {
          t += dt * st.speedNorm * (playingNow ? 0.65 : 0.25);
        }

        const p = readCssRgbNorm('--vybe-primary', [212, 134, 58]).map((v) =>
          Math.round(v * 255)
        );
        const s = readCssRgbNorm('--vybe-secondary', [36, 48, 66]).map((v) =>
          Math.round(v * 255)
        );
        const a = readCssRgbNorm('--vybe-accent', [245, 182, 110]).map((v) =>
          Math.round(v * 255)
        );
        const d = readCssRgbNorm('--vybe-deep', [14, 18, 28]).map((v) =>
          Math.round(v * 255)
        );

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
            const px =
              ((Math.sin(i * 12.9898 + t * 0.16) * 0.5 + 0.5) * width);
            const py =
              ((Math.cos(i * 78.233 - t * 0.13) * 0.5 + 0.5) * height);
            const pr = 1.4 + (i % 3) * 0.9;
            ctx.fillStyle = `rgba(${a[0]}, ${a[1]}, ${a[2]}, ${(0.28 * st.glowScale).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        raf = requestAnimationFrame(draw2d);
      };
      raf = requestAnimationFrame(draw2d);
      return () => {
        cancelAnimationFrame(raf);
        ro?.disconnect();
        window.removeEventListener('resize', resize2d);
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
      time: gl.getUniformLocation(prog, 'u_time'),
      energy: gl.getUniformLocation(prog, 'u_energy'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      glowScale: gl.getUniformLocation(prog, 'u_glowScale'),
      smoothness: gl.getUniformLocation(prog, 'u_smoothness'),
      particles: gl.getUniformLocation(prog, 'u_particles'),
      quality: gl.getUniformLocation(prog, 'u_quality'),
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
    const applyResize = () => {
      const bounds = getMeasureBounds();
      const prof = stateRef.current.performanceProfile;
      const rawCap =
        prof === 'performance' ? 0.78 : prof === 'quality' ? 1.32 : 1.04;
      const profileDpr = bounds.w < 768 ? Math.min(rawCap, 0.95) : rawCap;
      const baseDpr = Math.min(window.devicePixelRatio || 1, profileDpr);
      const scale = Math.max(0.55, baseDpr * adaptiveScale);
      const w = Math.max(200, Math.floor(bounds.w * scale));
      const h = Math.max(150, Math.floor(bounds.h * scale));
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

    let rafId = 0;
    let simTime = 0;
    let lastTime = performance.now();
    let smoothEnergy = 0.25;
    let smoothMode = Number(stateRef.current.mode);
    let smoothSeed = stateRef.current.seedNorm;
    let smoothLyrics = stateRef.current.isLyricsOnly ? 1 : 0;
    let smoothVideoDim = stateRef.current.isVideoBg ? 1 : 0;
    let slowFrames = 0;

    const renderFrame = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const rawDt = (now - lastTime) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      lastTime = now;

      if (rawDt > 0.03) {
        slowFrames += 1;
        if (slowFrames > 24 && adaptiveScale > 0.65) {
          adaptiveScale = Math.max(0.65, adaptiveScale - 0.12);
          slowFrames = 0;
          applyResize();
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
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

      const primary = readCssRgbNorm('--vybe-primary', [212, 134, 58]);
      const secondary = readCssRgbNorm('--vybe-secondary', [36, 48, 66]);
      const accent = readCssRgbNorm('--vybe-accent', [245, 182, 110]);
      const glow = readCssRgbNorm('--vybe-glow', [224, 142, 66]);
      const deep = readCssRgbNorm('--vybe-deep', [14, 18, 28]);

      const qualityFactor =
        st.performanceProfile === 'performance'
          ? 0.55
          : st.performanceProfile === 'quality'
            ? 1.0
            : 0.8;

      gl.uniform2f(uniforms.res, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, simTime);
      gl.uniform1f(uniforms.energy, smoothEnergy);
      gl.uniform1f(uniforms.intensity, st.intensity);
      gl.uniform1f(uniforms.glowScale, st.glowScale);
      gl.uniform1f(uniforms.smoothness, st.waveSmoothness);
      gl.uniform1f(uniforms.particles, st.particleDensity);
      gl.uniform1f(uniforms.quality, qualityFactor);
      gl.uniform1f(uniforms.seed, smoothSeed);
      gl.uniform1f(uniforms.mode, smoothMode);
      gl.uniform1f(uniforms.lyricsOnly, smoothLyrics);
      gl.uniform1f(uniforms.videoDim, smoothVideoDim);
      gl.uniform2f(
        uniforms.pointer,
        pointerRef.current.nx * st.intensity,
        -pointerRef.current.ny * st.intensity
      );

      gl.uniform3f(uniforms.primary, primary[0], primary[1], primary[2]);
      gl.uniform3f(uniforms.secondary, secondary[0], secondary[1], secondary[2]);
      gl.uniform3f(uniforms.accent, accent[0], accent[1], accent[2]);
      gl.uniform3f(uniforms.glow, glow[0], glow[1], glow[2]);
      gl.uniform3f(uniforms.deep, deep[0], deep[1], deep[2]);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(renderFrame);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', applyResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isVisualizerActive, readAudioBands, getPlaybackTimingSnapshot]);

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

  return (
    <div
      data-testid={previewMode ? 'visualizer-preview-stage' : 'visualizer-stage'}
      data-visualizer-presentation={visConfig.presentation}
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
            visConfig.blurPx > 0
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
