import { useEffect, useMemo, useRef } from 'react';
import { useVybe } from '../context/VybeContext';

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

// Domain-warped fluid color fields + layered luminous volumetric waves + slowly shifting 3D metaball field
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform float u_energy;
uniform float u_intensity;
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

// Smooth 3D organic spatial sculpture field (shifting volumetric forms)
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

  // Subtle slow 3D folded wave displacement
  float fold = sin(p.x * 2.1 + t * 0.45) * cos(p.y * 1.9 - t * 0.35) * 0.16;
  return blob + fold;
}

void main() {
  vec2 aspectUv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  vec2 ptr = u_pointer * 0.16;
  float t = u_time;
  float seedOff = u_seed * 6.2831;

  // 1. Deep Liquid Domain-Warped Color Fields
  vec2 warpP = aspectUv * (1.25 + u_mode * 0.18) + ptr * 0.65;
  vec2 q = vec2(
    fbm(warpP + vec2(0.0, t * 0.08 + seedOff)),
    fbm(warpP + vec2(5.2, -t * 0.07 + seedOff * 0.5))
  );
  vec2 r = vec2(
    fbm(warpP + 2.4 * q + vec2(1.7, 9.2) + t * 0.055),
    fbm(warpP + 2.4 * q + vec2(8.3, 2.8) - t * 0.048)
  );
  float field = fbm(warpP + 2.1 * r);
  float ridge = smoothstep(0.22, 0.86, abs(q.x - r.y) * 1.85);

  vec3 baseCol = mix(u_deep * 0.72, u_secondary, smoothstep(0.12, 0.78, field));
  baseCol = mix(baseCol, u_primary, smoothstep(0.28, 0.92, dot(q, r) * 1.45));
  baseCol += u_glow * pow(ridge, 2.1) * (0.34 + u_energy * 0.28);

  // 2. Layered Luminous Volumetric Waves (composition shifts subtly per song)
  float waveAccum = 0.0;
  float waveSecondary = 0.0;
  float freqScale = mix(2.2, 3.8, u_mode / 3.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float phase = t * (0.28 + fi * 0.09) + fi * 1.45 + seedOff;
    float curve =
      sin(aspectUv.x * (freqScale + fi * 0.55) + phase + q.x * 2.2) * (0.24 + u_energy * 0.14) +
      cos(aspectUv.x * 1.4 - phase * 0.7 + r.y * 1.8) * 0.16;
    float yTarget = -0.32 + fi * 0.22 + ptr.y * 0.4;
    float dist = abs(aspectUv.y - yTarget - curve);
    float band = exp(-dist * (7.5 - fi * 1.0));
    waveAccum += band * (0.26 + 0.06 * sin(t + fi));
    waveSecondary += exp(-dist * 18.0) * 0.22;
  }

  // 3. Slowly Shifting 3D Spatial Structure + Soft Volumetric Lighting
  vec3 ro = vec3(ptr.x * 1.2, ptr.y * 0.9, 2.85);
  vec3 rd = normalize(vec3(aspectUv * 1.08, -1.65));
  float depth = 0.6;
  float volGlow = 0.0;
  float volRim = 0.0;

  if (u_lyricsOnly < 0.5) {
    for (int i = 0; i < 14; i++) {
      vec3 pos = ro + rd * depth;
      float d = map3D(pos, t, seedOff);
      // Soft volumetric density near surface without hard geometric edges
      float fog = exp(-max(d, 0.0) * 3.1);
      volGlow += fog * 0.085;
      volRim += exp(-abs(d) * 7.5) * 0.09;
      depth += max(0.13, d * 0.52);
    }
  }

  vec3 col = baseCol;
  col += mix(u_primary, u_accent, 0.55) * waveAccum * (0.58 + u_energy * 0.42);
  col += u_accent * waveSecondary * (0.35 + u_energy * 0.35);

  if (u_lyricsOnly < 0.5) {
    vec3 lightColor = mix(u_glow, u_accent, 0.45);
    col += lightColor * volGlow * (0.52 + u_energy * 0.45);
    col += u_accent * volRim * (0.38 + u_energy * 0.45);
  } else {
    // Richer, tranquil liquid color field for Lyrics Only mode
    col = mix(col, mix(u_primary, u_secondary, 0.5), 0.22);
    col += u_glow * pow(field, 2.0) * 0.24;
  }

  // 4. Soft Volumetric Atmospheric Vignette (preserves UI contrast without flattening)
  float vig = smoothstep(1.38, 0.25, length(aspectUv * vec2(0.88, 1.05)));
  col *= mix(0.46, 1.0, vig);

  // Subtle highlight boost & master intensity scaling
  float master = mix(0.45, 1.05, u_intensity) * mix(1.0, 0.44, u_videoDim);
  col = mix(u_deep * 0.42, col, master);

  // Soft tone-mapping to keep highlights silky rather than clipped
  col = col / (1.0 + col * 0.22);
  col = pow(max(col, vec3(0.0)), vec3(0.95));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function ImmersiveMusicCanvas() {
  const { currentTrack, settings, isPlaying, readAudioBands, activeView } =
    useVybe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ nx: 0, ny: 0, tx: 0, ty: 0 });

  const isLyricsOnly = settings.visualMode === 'lyrics-only';
  const hasYouTubeVideo =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const hasHtml5Video = Boolean(currentTrack.videoUrl);
  const isVideoBg =
    activeView === 'home' &&
    settings.backgroundMode === 'video' &&
    (hasYouTubeVideo || hasHtml5Video);
  const intensity = Math.max(0, Math.min(1, settings.backgroundIntensity / 100));
  const motionEnabled = !settings.reducedMotion && intensity > 0.03 && !isVideoBg;

  const trackVisualSignature = useMemo(() => {
    const seedInt = hashSeed(
      `${currentTrack.id}:${currentTrack.title}:${currentTrack.artistName}`
    );
    return {
      mode: (seedInt % 4) as CompositionMode,
      seedNorm: (seedInt % 1000) / 1000,
    };
  }, [currentTrack.id, currentTrack.title, currentTrack.artistName]);

  const stateRef = useRef({
    intensity,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    mode: trackVisualSignature.mode,
    seedNorm: trackVisualSignature.seedNorm,
  });
  stateRef.current = {
    intensity,
    motionEnabled,
    isPlaying,
    isLyricsOnly,
    isVideoBg,
    mode: trackVisualSignature.mode,
    seedNorm: trackVisualSignature.seedNorm,
  };

  useEffect(() => {
    if (!motionEnabled) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [motionEnabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    // If WebGL is unavailable, render a smooth Canvas 2D liquid-wave fallback
    if (!gl) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let raf = 0;
      let width = 0;
      let height = 0;
      let t = 0;
      let last = performance.now();

      const resize2d = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize2d();
      window.addEventListener('resize', resize2d);

      const draw2d = (now: number) => {
        if (document.hidden) {
          raf = requestAnimationFrame(draw2d);
          return;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const st = stateRef.current;
        if (st.motionEnabled) t += dt * (st.isPlaying ? 0.6 : 0.25);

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
          { x: width * (0.28 + Math.sin(t * 0.5) * 0.14), y: height * (0.32 + Math.cos(t * 0.4) * 0.14), c: p, r: Math.max(width, height) * 0.55 },
          { x: width * (0.72 + Math.cos(t * 0.37) * 0.14), y: height * (0.66 + Math.sin(t * 0.46) * 0.14), c: s, r: Math.max(width, height) * 0.58 },
          { x: width * (0.5 + Math.sin(t * 0.62 + 1.2) * 0.18), y: height * (0.48 + Math.cos(t * 0.42) * 0.16), c: a, r: Math.max(width, height) * 0.42 },
        ];
        for (const b of blobs) {
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
          g.addColorStop(0, `rgba(${b.c[0]}, ${b.c[1]}, ${b.c[2]}, 0.52)`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }
        raf = requestAnimationFrame(draw2d);
      };
      raf = requestAnimationFrame(draw2d);
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize2d);
      };
    }

    // Compile WebGL shader pipeline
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

    // Adaptive quality scaling keeps desktop rendering silky at 60 FPS
    let adaptiveScale = 1.0;
    const applyResize = () => {
      const baseDpr = Math.min(window.devicePixelRatio || 1, 1.15);
      const scale = Math.max(0.6, baseDpr * adaptiveScale);
      const w = Math.max(320, Math.floor(window.innerWidth * scale));
      const h = Math.max(200, Math.floor(window.innerHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    applyResize();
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

      // Adaptive performance guard: lower internal shader scale slightly if frames sustain >28ms
      if (rawDt > 0.028) {
        slowFrames += 1;
        if (slowFrames > 25 && adaptiveScale > 0.7) {
          adaptiveScale = Math.max(0.68, adaptiveScale - 0.14);
          slowFrames = 0;
          applyResize();
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }

      const st = stateRef.current;
      const bands = readAudioBands();
      const targetEnergy = bands.live
        ? 0.24 + bands.bass * 0.62 + bands.mid * 0.28
        : st.isPlaying
          ? 0.44 +
            (Math.sin(now * 0.0011) + 1) * 0.12 +
            (Math.cos(now * 0.00063) + 1) * 0.08
          : 0.18;

      smoothEnergy += (targetEnergy - smoothEnergy) * 0.06;

      if (st.motionEnabled) {
        simTime += dt * (0.45 + smoothEnergy * 0.55);
      }

      // Smooth cross-fades across track & visual mode switches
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

      gl.uniform2f(uniforms.res, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, simTime);
      gl.uniform1f(uniforms.energy, smoothEnergy);
      gl.uniform1f(uniforms.intensity, st.intensity);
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
      window.removeEventListener('resize', applyResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [readAudioBands]);

  return (
    <div
      className={`fixed inset-0 z-0 overflow-hidden bg-[#040509] pointer-events-none select-none transition-opacity duration-500 ${
        isVideoBg ? 'opacity-0' : 'opacity-100'
      }`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Subtle legibility gradient without hiding or muddying the living canvas */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background: isLyricsOnly
            ? 'radial-gradient(circle at 72% 48%, rgba(6,6,10,0.06) 0%, rgba(4,5,8,0.44) 100%)'
            : 'radial-gradient(circle at 50% 48%, rgba(4,5,9,0.04) 0%, rgba(3,4,8,0.38) 84%, rgba(2,3,6,0.62) 100%)',
        }}
      />
    </div>
  );
}
