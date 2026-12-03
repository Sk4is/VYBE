import { RGBTuple, ThemePalette } from '../types/music';

const paletteCache = new Map<string, ThemePalette>();

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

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

function hslToRgb(h: number, s: number, l: number): RGBTuple {
  const hue = ((h % 1) + 1) % 1;
  const sat = Math.max(0, Math.min(1, s));
  const lum = Math.max(0, Math.min(1, l));

  if (sat === 0) {
    const v = clampByte(lum * 255);
    return [v, v, v];
  }

  const q = lum < 0.5 ? lum * (1 + sat) : lum + sat - lum * sat;
  const p = 2 * lum - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  return [
    clampByte(hue2rgb(hue + 1 / 3) * 255),
    clampByte(hue2rgb(hue) * 255),
    clampByte(hue2rgb(hue - 1 / 3) * 255),
  ];
}

function hueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2);
  return Math.min(d, 1 - d);
}

function colorDistance(a: RGBTuple, b: RGBTuple): number {
  return Math.sqrt(
    Math.pow(a[0] - b[0], 2) +
      Math.pow(a[1] - b[1], 2) +
      Math.pow(a[2] - b[2], 2)
  );
}

function harmonizePaletteFromColors(
  rawPrimary: RGBTuple,
  rawSecondary: RGBTuple | null,
  rawThird: RGBTuple | null,
  seedHint = ''
): ThemePalette {
  const [ph, ps, pl] = rgbToHsl(rawPrimary[0], rawPrimary[1], rawPrimary[2]);

  // If artwork primary is near-grayscale, nudge subtly with a deterministic warm/cool hue so tracks never look identical slate
  let seedHueOffset = 0;
  for (let i = 0; i < seedHint.length; i++) {
    seedHueOffset = (seedHueOffset * 31 + seedHint.charCodeAt(i)) % 360;
  }
  const effectiveHue = ps < 0.12 ? (seedHueOffset / 360) : ph;
  const primarySat = ps < 0.12 ? 0.36 : Math.max(0.48, Math.min(0.92, ps * 1.15));
  const primaryLum = Math.max(0.42, Math.min(0.64, pl));
  const primary = hslToRgb(effectiveHue, primarySat, primaryLum);

  let secondary: RGBTuple;
  if (rawSecondary) {
    const [sh, ss, sl] = rgbToHsl(
      rawSecondary[0],
      rawSecondary[1],
      rawSecondary[2]
    );
    secondary = hslToRgb(
      ss < 0.1 ? (effectiveHue + 0.38) % 1 : sh,
      Math.max(0.42, Math.min(0.84, ss * 1.12)),
      Math.max(0.2, Math.min(0.36, sl * 0.72))
    );
  } else {
    secondary = hslToRgb(
      (effectiveHue + 0.36) % 1,
      Math.max(0.45, primarySat * 0.85),
      0.24
    );
  }

  let accentSourceHue = (effectiveHue + 0.08) % 1;
  let accentSat = Math.min(0.96, primarySat + 0.14);
  if (rawThird) {
    const [th, ts] = rgbToHsl(rawThird[0], rawThird[1], rawThird[2]);
    if (ts >= 0.18) {
      accentSourceHue = th;
      accentSat = Math.max(0.62, Math.min(0.96, ts * 1.18));
    }
  }
  const accent = hslToRgb(accentSourceHue, accentSat, 0.7);
  const glow = hslToRgb(effectiveHue, Math.min(0.96, primarySat + 0.12), 0.56);

  const [secH, secS] = rgbToHsl(secondary[0], secondary[1], secondary[2]);
  const deep = hslToRgb(
    secH,
    Math.max(0.42, Math.min(0.75, secS)),
    0.09
  );

  return {
    primary,
    secondary,
    accent,
    glow,
    deep,
  };
}

export function buildDeterministicFallbackPalette(seed: string): ThemePalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const palettes: ThemePalette[] = [
    // Burnt Amber & Obsidian
    {
      primary: [222, 134, 48],
      secondary: [76, 34, 22],
      accent: [252, 194, 108],
      glow: [238, 146, 54],
      deep: [26, 12, 10],
    },
    // Crimson Rose & Plum
    {
      primary: [216, 56, 78],
      secondary: [68, 22, 46],
      accent: [250, 122, 142],
      glow: [232, 68, 92],
      deep: [24, 10, 18],
    },
    // Emerald Jade & Deep Forest
    {
      primary: [46, 182, 136],
      secondary: [18, 62, 54],
      accent: [122, 238, 196],
      glow: [58, 202, 154],
      deep: [8, 24, 22],
    },
    // Electric Violet & Orchid
    {
      primary: [168, 92, 236],
      secondary: [54, 24, 88],
      accent: [216, 162, 255],
      glow: [182, 108, 246],
      deep: [18, 10, 32],
    },
    // Sunset Coral & Terracotta
    {
      primary: [236, 98, 64],
      secondary: [82, 28, 36],
      accent: [255, 164, 124],
      glow: [246, 114, 78],
      deep: [28, 11, 14],
    },
    // Cyan Lagoon & Petrol
    {
      primary: [44, 186, 212],
      secondary: [18, 56, 76],
      accent: [126, 232, 248],
      glow: [58, 202, 228],
      deep: [8, 22, 30],
    },
    // Magenta Neon & Indigo
    {
      primary: [224, 68, 166],
      secondary: [64, 20, 72],
      accent: [252, 138, 212],
      glow: [236, 84, 180],
      deep: [24, 9, 28],
    },
    // Solar Gold & Bronze
    {
      primary: [226, 178, 48],
      secondary: [72, 52, 18],
      accent: [252, 222, 112],
      glow: [238, 190, 58],
      deep: [24, 18, 8],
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
 * Extracts a vivid, coherent 5-color palette from official album artwork
 * (or the YouTube thumbnail fallback) via the allowlisted server thumbnail proxy.
 * Never touches cross-origin YouTube video frames.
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

    const size = 64;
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
      if (lum < 0.05 || lum > 0.94) continue;

      const qr = Math.round(r / 20) * 20;
      const qg = Math.round(g / 20) * 20;
      const qb = Math.round(b / 20) * 20;
      const key = `${qr},${qg},${qb}`;

      // Strongly prioritize genuinely chromatic colors over grays/slates
      const chromaWeight = Math.pow(sat, 1.35) * 4.5 + (sat > 0.2 ? 0.8 : 0.05);
      const lumWeight = 1 - Math.abs(lum - 0.48) * 1.15;
      const vibrancyScore = chromaWeight * Math.max(0.25, lumWeight) * 10;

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
      .map((b) => {
        const rgb: RGBTuple = [
          Math.round(b.r / b.count),
          Math.round(b.g / b.count),
          Math.round(b.b / b.count),
        ];
        const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        return { rgb, h, s, score: b.score };
      })
      .sort((a, b) => b.score - a.score);

    const primaryEntry = ranked[0];
    const secondaryEntry =
      ranked.find(
        (c) =>
          colorDistance(c.rgb, primaryEntry.rgb) > 48 &&
          (hueDistance(c.h, primaryEntry.h) > 0.08 || c.s > 0.25)
      ) ?? null;

    const thirdEntry =
      ranked.find(
        (c) =>
          colorDistance(c.rgb, primaryEntry.rgb) > 42 &&
          (!secondaryEntry || colorDistance(c.rgb, secondaryEntry.rgb) > 42)
      ) ?? null;

    const extracted = harmonizePaletteFromColors(
      primaryEntry.rgb,
      secondaryEntry?.rgb ?? null,
      thirdEntry?.rgb ?? null,
      artworkUrl
    );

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
    (palette.deep ?? [12, 14, 20]).join(', ')
  );
}
