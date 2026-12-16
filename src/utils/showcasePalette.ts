import type { ThemePalette } from '../types/music';
import {
  extractArtworkShareSuggestions,
  getFallbackShareColors,
  hexToRgb,
} from './artworkPalette';

export interface ShowcasePaletteTheme {
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  deepHex: string;
  glowRgba: string;
  softGlowRgba: string;
  blurredArtworkUrl: string | null;
}

const showcaseThemeCache = new Map<string, ShowcasePaletteTheme>();
const canvasBlurredBackdropCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
let cachedGrainPatternCanvas: HTMLCanvasElement | null = null;

function resolveProxiedArtworkUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://')) {
    return `/api/artwork?url=${encodeURIComponent(trimmed)}`;
  }
  if (trimmed.startsWith('http://')) {
    return `/api/artwork?url=${encodeURIComponent(`https://${trimmed.slice(7)}`)}`;
  }
  return trimmed;
}

export async function loadImageForCanvas(
  url: string | null | undefined,
  timeoutMs = 6000
): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const src = resolveProxiedArtworkUrl(url);
  if (!src) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    let settled = false;
    const done = (res: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Proceed with loaded natural dimensions
      }
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        done(img);
      } else {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = src;
  });
}

function createPreBlurredArtworkDataUrl(img: HTMLImageElement | null): string | null {
  if (!img || typeof document === 'undefined') return null;
  try {
    // Pre-blurred, saturated offscreen image cached per album artwork so
    // views & animations display genuine cover shapes/colors without heavy runtime blur.
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if ('filter' in ctx) {
      ctx.filter = 'blur(12px) saturate(1.42) brightness(0.95)';
    }
    ctx.drawImage(img, -16, -16, size + 32, size + 32);
    ctx.filter = 'none';
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  }
}

function getOrCreateCanvasBlurredBackdrop(
  img: HTMLImageElement
): HTMLCanvasElement | null {
  const existing = canvasBlurredBackdropCache.get(img);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;
  try {
    const size = 220;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (!octx) return null;
    if ('filter' in octx) {
      octx.filter = 'blur(16px) saturate(1.46) brightness(0.96)';
    }
    octx.drawImage(img, -22, -22, size + 44, size + 44);
    octx.filter = 'none';
    canvasBlurredBackdropCache.set(img, off);
    return off;
  } catch {
    return null;
  }
}

function getOrCreateGrainCanvas(): HTMLCanvasElement | null {
  if (cachedGrainPatternCanvas) return cachedGrainPatternCanvas;
  if (typeof document === 'undefined') return null;
  try {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    if (!gctx) return null;
    const imgData = gctx.createImageData(size, size);
    const data = imgData.data;
    // Deterministic lightweight monochrome grain
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = (seed >>> 24) & 0xff;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 10;
    }
    gctx.putImageData(imgData, 0, 0);
    cachedGrainPatternCanvas = c;
    return c;
  } catch {
    return null;
  }
}

/**
 * Shared 5-layer luminous album-art atmospheric backdrop renderer for Canvas exports
 * (PNG sharing cards and WebM animated videos):
 *  1. Base deep chromatic tone
 *  2. Enlarged, strongly blurred & saturated cover artwork
 *  3. Album-derived radial ambient lighting washes
 *  4. Balanced translucent contrast scrim (preserves artwork visibility!)
 *  5. Subtle film grain texture
 */
export function drawCanvasAlbumArtAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  img: HTMLImageElement | null,
  theme: ShowcasePaletteTheme,
  accentGlowRgba?: string | null
): void {
  // Layer 0: Base gradient fallback
  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0, theme.primaryHex);
  baseGrad.addColorStop(0.55, theme.secondaryHex);
  baseGrad.addColorStop(1, theme.deepHex);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Layer 1: Enlarged blurred album artwork (cover fill with generous zoom)
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const blurred = getOrCreateCanvasBlurredBackdrop(img);
    const source: CanvasImageSource = blurred || img;
    const srcW = blurred ? blurred.width : img.naturalWidth;
    const srcH = blurred ? blurred.height : img.naturalHeight;
    const scale = Math.max(w / srcW, h / srcH) * 1.12;
    const dw = srcW * scale;
    const dh = srcH * scale;
    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  // Layer 2: Album-derived radial ambient lighting
  const glow1 = ctx.createRadialGradient(
    w * 0.2,
    h * 0.16,
    8,
    w * 0.2,
    h * 0.16,
    Math.max(w, h) * 0.62
  );
  glow1.addColorStop(0, theme.glowRgba);
  glow1.addColorStop(0.48, theme.softGlowRgba);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(
    w * 0.84,
    h * 0.82,
    8,
    w * 0.84,
    h * 0.82,
    Math.max(w, h) * 0.56
  );
  glow2.addColorStop(0, accentGlowRgba || theme.glowRgba);
  glow2.addColorStop(0.5, theme.softGlowRgba);
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  // Layer 3: Balanced translucent contrast scrim (keeps cover bright & visible)
  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  scrim.addColorStop(0, 'rgba(7, 9, 16, 0.22)');
  scrim.addColorStop(0.52, 'rgba(7, 9, 16, 0.36)');
  scrim.addColorStop(1, 'rgba(5, 6, 12, 0.56)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  // Layer 4: Subtle film grain texture
  const grainCanvas = getOrCreateGrainCanvas();
  if (grainCanvas) {
    const pat = ctx.createPattern(grainCanvas, 'repeat');
    if (pat) {
      ctx.save();
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}

export function buildFallbackShowcaseTheme(
  palette: ThemePalette
): ShowcasePaletteTheme {
  const options = getFallbackShareColors(palette);
  const dominant = options[0] ?? {
    primaryHex: '#2b3248',
    secondaryHex: '#0d1018',
    accentHex: '#94a3b8',
  };
  const cinematic = options[2] ?? dominant;
  const [ar, ag, ab] = hexToRgb(dominant.accentHex);

  return {
    primaryHex: dominant.primaryHex,
    secondaryHex: cinematic.secondaryHex,
    accentHex: dominant.accentHex,
    deepHex: '#080910',
    glowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.44)`,
    softGlowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.18)`,
    blurredArtworkUrl: null,
  };
}

export async function resolveShowcasePaletteTheme(
  artworkUrl: string | null | undefined,
  fallbackPalette: ThemePalette
): Promise<ShowcasePaletteTheme> {
  const key = artworkUrl?.trim() || '__fallback__';
  const cached = showcaseThemeCache.get(key);
  if (cached) return cached;

  const fallback = buildFallbackShowcaseTheme(fallbackPalette);
  if (!artworkUrl) return fallback;

  try {
    const [suggestions, loadedImg] = await Promise.all([
      extractArtworkShareSuggestions(artworkUrl, fallbackPalette),
      loadImageForCanvas(artworkUrl),
    ]);
    const dominant = suggestions.find((s) => s.id === 'dominant') ?? suggestions[0];
    const gradient = suggestions.find((s) => s.id === 'gradient') ?? dominant;
    const cinematic = suggestions.find((s) => s.id === 'cinematic') ?? dominant;
    const blurredArtworkUrl = createPreBlurredArtworkDataUrl(loadedImg);

    const accentHex = gradient?.accentHex || dominant?.accentHex || fallback.accentHex;
    const [ar, ag, ab] = hexToRgb(accentHex);

    const resolved: ShowcasePaletteTheme = {
      primaryHex: dominant?.primaryHex || fallback.primaryHex,
      secondaryHex: cinematic?.primaryHex || fallback.secondaryHex,
      accentHex,
      deepHex: cinematic?.secondaryHex || '#080910',
      glowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.46)`,
      softGlowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.19)`,
      blurredArtworkUrl,
    };

    if (showcaseThemeCache.size >= 40) {
      const oldestKey = showcaseThemeCache.keys().next().value;
      if (oldestKey) showcaseThemeCache.delete(oldestKey);
    }
    showcaseThemeCache.set(key, resolved);
    return resolved;
  } catch {
    return fallback;
  }
}
