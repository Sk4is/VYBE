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

/**
 * Extracts 4-5 harmonized dominant colors from an artwork URL using an offscreen canvas.
 */
export async function extractPaletteFromArtwork(
  artworkUrl: string,
  fallback: ThemePalette
): Promise<ThemePalette> {
  const cached = paletteCache.get(artworkUrl);
  if (cached) {
    return cached;
  }

  if (typeof document === 'undefined') {
    return fallback;
  }

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = artworkUrl;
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
