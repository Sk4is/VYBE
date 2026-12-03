import { RGBTuple, ThemePalette } from '../types/music';

const paletteCache = new Map<string, ThemePalette>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h, s, l];
}

function boostLuminance(rgb: RGBTuple, factor: number): RGBTuple {
  return [
    Math.min(255, Math.round(rgb[0] * factor + (factor > 1 ? 16 : 0))),
    Math.min(255, Math.round(rgb[1] * factor + (factor > 1 ? 16 : 0))),
    Math.min(255, Math.round(rgb[2] * factor + (factor > 1 ? 16 : 0))),
  ];
}

function darkenColor(rgb: RGBTuple, factor: number): RGBTuple {
  return [
    Math.max(8, Math.round(rgb[0] * factor)),
    Math.max(8, Math.round(rgb[1] * factor)),
    Math.max(12, Math.round(rgb[2] * factor)),
  ];
}

function colorDistance(a: RGBTuple, b: RGBTuple): number {
  return Math.sqrt(
    Math.pow(a[0] - b[0], 2) +
      Math.pow(a[1] - b[1], 2) +
      Math.pow(a[2] - b[2], 2)
  );
}

export function buildDeterministicFallbackPalette(seed: string): ThemePalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const palettes: ThemePalette[] = [
    {
      primary: [212, 134, 58],
      secondary: [36, 48, 66],
      accent: [245, 182, 110],
      glow: [224, 142, 66],
      deep: [18, 22, 32],
    },
    {
      primary: [58, 128, 186],
      secondary: [22, 38, 62],
      accent: [124, 192, 238],
      glow: [78, 152, 212],
      deep: [12, 20, 34],
    },
    {
      primary: [204, 68, 56],
      secondary: [32, 22, 28],
      accent: [242, 118, 92],
      glow: [222, 78, 62],
      deep: [18, 12, 16],
    },
    {
      primary: [76, 156, 134],
      secondary: [24, 46, 52],
      accent: [134, 212, 186],
      glow: [88, 174, 148],
      deep: [12, 24, 28],
    },
    {
      primary: [162, 118, 198],
      secondary: [32, 24, 46],
      accent: [210, 174, 236],
      glow: [178, 134, 212],
      deep: [16, 14, 24],
    },
  ];
  return palettes[hash % palettes.length];
}

function resolveCanvasReadableUrl(artworkUrl: string): string {
  if (artworkUrl.startsWith('https://')) {
    return `/api/thumbnail?url=${encodeURIComponent(artworkUrl)}`;
  }
  return artworkUrl;
}

/**
 * Extracts 4-5 harmonized dominant colors from an artwork URL using an offscreen canvas.
 * Routes external YouTube thumbnails through the strict allowlisted proxy to prevent CORS issues,
 * and falls back gracefully if extraction fails.
 */
export async function extractPaletteFromArtwork(
  artworkUrl: string,
  fallback: ThemePalette
): Promise<ThemePalette> {
  const cached = paletteCache.get(artworkUrl);
  if (cached) {
    return cached;
  }

  if (typeof document === 'undefined' || !artworkUrl) {
    return fallback;
  }

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const readableUrl = resolveCanvasReadableUrl(artworkUrl);

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = readableUrl;
    });

    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    interface Bucket {
      r: number;
      g: number;
      b: number;
      count: number;
      score: number;
    }

    const buckets = new Map<string, Bucket>();

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 128) continue;

      const [, sat, lum] = rgbToHsl(r, g, b);
      if (lum < 0.06 || lum > 0.92) continue;

      const qr = Math.round(r / 24) * 24;
      const qg = Math.round(g / 24) * 24;
      const qb = Math.round(b / 24) * 24;
      const key = `${qr},${qg},${qb}`;

      const vibrancyScore = (sat * 2.4 + (1 - Math.abs(lum - 0.5) * 1.3)) * 10;
      const existing = buckets.get(key);
      if (existing) {
        existing.r += r;
        existing.g += g;
        existing.b += b;
        existing.count += 1;
        existing.score += vibrancyScore;
      } else {
        buckets.set(key, { r, g, b, count: 1, score: vibrancyScore });
      }
    }

    if (buckets.size === 0) {
      paletteCache.set(artworkUrl, fallback);
      return fallback;
    }

    const ranked = Array.from(buckets.values())
      .map((b) => ({
        rgb: [
          Math.round(b.r / b.count),
          Math.round(b.g / b.count),
          Math.round(b.b / b.count),
        ] as RGBTuple,
        score: b.score,
      }))
      .sort((a, b) => b.score - a.score);

    const primary = ranked[0].rgb;
    const secondary =
      ranked.find((c) => colorDistance(c.rgb, primary) > 52)?.rgb ??
      fallback.secondary;
    const thirdCandidate =
      ranked.find(
        (c) =>
          colorDistance(c.rgb, primary) > 40 &&
          colorDistance(c.rgb, secondary) > 40
      )?.rgb ?? boostLuminance(primary, 1.25);

    const accent = boostLuminance(thirdCandidate, 1.15);
    const glow = boostLuminance(primary, 1.12);
    const deep = darkenColor(secondary, 0.45);

    const extracted: ThemePalette = {
      primary,
      secondary,
      accent,
      glow,
      deep,
    };

    paletteCache.set(artworkUrl, extracted);
    return extracted;
  } catch {
    paletteCache.set(artworkUrl, fallback);
    return fallback;
  }
}

export function lerpRgb(a: RGBTuple, b: RGBTuple, t: number): RGBTuple {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export function applyPaletteToCssVars(palette: ThemePalette): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--vybe-primary', palette.primary.join(', '));
  root.style.setProperty('--vybe-secondary', palette.secondary.join(', '));
  root.style.setProperty('--vybe-accent', palette.accent.join(', '));
  root.style.setProperty('--vybe-glow', palette.glow.join(', '));
  root.style.setProperty(
    '--vybe-deep',
    (palette.deep ?? darkenColor(palette.secondary, 0.45)).join(', ')
  );
}
