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
    // Low-res canvas + two-pass downscale/blur creates a rich silky atmospheric backdrop
    // cached once per album cover so animations only transform on the GPU layer.
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if ('filter' in ctx) {
      ctx.filter = 'blur(12px) saturate(1.28) brightness(0.76)';
    }
    ctx.drawImage(img, -12, -12, size + 24, size + 24);
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(6, 7, 13, 0.24)';
    ctx.fillRect(0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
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
    deepHex: '#07080e',
    glowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.42)`,
    softGlowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.16)`,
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
      deepHex: cinematic?.secondaryHex || '#07080e',
      glowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.44)`,
      softGlowRgba: `rgba(${ar}, ${ag}, ${ab}, 0.17)`,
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
