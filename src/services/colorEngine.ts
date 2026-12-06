import { RGBTuple, ThemePalette } from '../types/music';

const paletteCache = new Map<string, ThemePalette>();
const albumPaletteCache = new Map<string, ThemePalette>();

export const DEFAULT_OBSIDIAN_PALETTE: ThemePalette = {
  primary: [118, 132, 156],
  secondary: [28, 32, 44],
  accent: [212, 220, 234],
  glow: [136, 152, 178],
  deep: [10, 12, 18],
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function relativeLuminanceRgb([r, g, b]: RGBTuple): number {
  const linear = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatioRgb(a: RGBTuple, b: RGBTuple): number {
  const la = relativeLuminanceRgb(a);
  const lb = relativeLuminanceRgb(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickAccessibleContrastHex(bg: RGBTuple): '#0A0C12' | '#F8FAFC' {
  const darkInk: RGBTuple = [10, 12, 18];
  const lightInk: RGBTuple = [248, 250, 252];
  return contrastRatioRgb(bg, darkInk) >= contrastRatioRgb(bg, lightInk)
    ? '#0A0C12'
    : '#F8FAFC';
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
  artworkIsMonochrome = false
): ThemePalette {
  const [ph, ps, pl] = rgbToHsl(rawPrimary[0], rawPrimary[1], rawPrimary[2]);

  // Preserve the genuine artwork color temperature rather than inventing unrelated hues.
  // For predominantly white/gray/black/monochrome covers, stay refined neutral/slate/off-white.
  const isNeutral = artworkIsMonochrome || ps < 0.11;
  const neutralHue = ps < 0.04 ? 0.6 : ph; // subtle cool blue-gray if purely achromatic
  const primarySat = isNeutral
    ? Math.max(0.03, Math.min(0.14, ps * 1.15 + 0.04))
    : Math.max(0.28, Math.min(0.9, ps * 1.1));
  const primaryLum = isNeutral
    ? Math.max(0.42, Math.min(0.68, pl < 0.25 ? 0.5 : pl))
    : Math.max(0.36, Math.min(0.64, pl));
  const primary = hslToRgb(isNeutral ? neutralHue : ph, primarySat, primaryLum);

  let secondary: RGBTuple;
  if (rawSecondary && !isNeutral) {
    const [sh, ss, sl] = rgbToHsl(
      rawSecondary[0],
      rawSecondary[1],
      rawSecondary[2]
    );
    const secIsNeutral = ss < 0.1;
    secondary = hslToRgb(
      secIsNeutral ? ph : sh,
      secIsNeutral
        ? Math.max(0.06, primarySat * 0.85)
        : Math.max(0.24, Math.min(0.82, ss * 1.05)),
      Math.max(0.16, Math.min(0.36, sl * 0.78))
    );
  } else {
    secondary = hslToRgb(
      isNeutral ? neutralHue : (ph + 0.05) % 1,
      isNeutral ? Math.min(0.1, primarySat * 0.85) : Math.max(0.12, primarySat * 0.8),
      isNeutral ? 0.19 : 0.23
    );
  }

  let accentSourceHue = isNeutral ? neutralHue : ph;
  let accentSat = isNeutral ? 0.11 : Math.min(0.94, primarySat + 0.1);
  let accentLum = isNeutral ? 0.82 : Math.max(0.62, Math.min(0.78, pl + 0.18));
  if (rawThird && !isNeutral) {
    const [th, ts, tl] = rgbToHsl(rawThird[0], rawThird[1], rawThird[2]);
    if (ts >= 0.16) {
      accentSourceHue = th;
      accentSat = Math.max(0.38, Math.min(0.94, ts * 1.1));
      accentLum = Math.max(0.62, Math.min(0.78, tl + 0.14));
    }
  }
  const accent = hslToRgb(accentSourceHue, accentSat, Math.max(0.58, accentLum));
  const glow = hslToRgb(
    isNeutral ? neutralHue : ph,
    isNeutral ? 0.1 : Math.min(0.92, primarySat + 0.06),
    Math.max(0.46, Math.min(0.64, primaryLum + 0.05))
  );

  const [secH, secS] = rgbToHsl(secondary[0], secondary[1], secondary[2]);
  const deep = hslToRgb(
    secH,
    isNeutral ? 0.08 : Math.max(0.22, Math.min(0.62, secS)),
    0.075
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
  // Refined neutral-cinematic fallbacks (zero hardcoded purple)
  const palettes: ThemePalette[] = [
    DEFAULT_OBSIDIAN_PALETTE,
    {
      primary: [132, 144, 162],
      secondary: [30, 34, 42],
      accent: [218, 224, 234],
      glow: [148, 162, 184],
      deep: [10, 12, 16],
    },
    {
      primary: [148, 142, 134],
      secondary: [38, 36, 34],
      accent: [228, 222, 214],
      glow: [164, 158, 148],
      deep: [12, 12, 14],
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

async function extractSingleArtworkPalette(
  artworkUrl: string
): Promise<ThemePalette | null> {
  const cached = paletteCache.get(artworkUrl);
  if (cached) return cached;

  if (typeof document === 'undefined' || !artworkUrl) {
    return null;
  }

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const readableUrl = resolveCanvasReadableUrl(artworkUrl);

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error('Image load timeout')),
        7500
      );
      img.onload = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Image failed to load'));
      };
      img.src = readableUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW <= 0 || natH <= 0) return null;

    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, natW, natH, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    interface Bucket {
      r: number;
      g: number;
      b: number;
      count: number;
      score: number;
    }

    const buckets = new Map<string, Bucket>();
    const fallbackBuckets = new Map<string, Bucket>();
    let sampledPixels = 0;
    let chromaticPixels = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 128) continue;

      sampledPixels += 1;
      const [, sat, lum] = rgbToHsl(r, g, b);
      if (sat > 0.14 && lum > 0.06 && lum < 0.94) {
        chromaticPixels += 1;
      }

      const qr = Math.round(r / 18) * 18;
      const qg = Math.round(g / 18) * 18;
      const qb = Math.round(b / 18) * 18;
      const key = `${qr},${qg},${qb}`;

      const existingFb = fallbackBuckets.get(key);
      if (existingFb) {
        existingFb.r += r;
        existingFb.g += g;
        existingFb.b += b;
        existingFb.count += 1;
        existingFb.score += 1;
      } else {
        fallbackBuckets.set(key, { r, g, b, count: 1, score: 1 });
      }

      if (lum < 0.03 || lum > 0.97) continue;

      // Balance genuine area dominance with chromatic richness so both vibrant
      // album covers and predominantly white/gray/black covers remain faithful
      const chromaBoost = Math.pow(sat, 1.25) * 2.8 + (sat > 0.16 ? 0.85 : 0.42);
      const lumWeight = 1 - Math.abs(lum - 0.46) * 0.78;
      const pixelScore = chromaBoost * Math.max(0.32, lumWeight);

      const existing = buckets.get(key);
      if (existing) {
        existing.r += r;
        existing.g += g;
        existing.b += b;
        existing.count += 1;
        existing.score += pixelScore;
      } else {
        buckets.set(key, { r, g, b, count: 1, score: pixelScore });
      }
    }

    const activeBuckets = buckets.size > 0 ? buckets : fallbackBuckets;
    if (activeBuckets.size === 0) return null;

    const artworkIsMonochrome =
      sampledPixels > 0 && chromaticPixels / sampledPixels < 0.14;

    const ranked = Array.from(activeBuckets.values())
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

    const neutralPrimary =
      artworkIsMonochrome && fallbackBuckets.size > 0
        ? Array.from(fallbackBuckets.values())
            .sort((a, b) => b.count - a.count)
            .map((b) => [
              Math.round(b.r / b.count),
              Math.round(b.g / b.count),
              Math.round(b.b / b.count),
            ] as RGBTuple)[0]
        : ranked[0].rgb;

    const primaryEntry = {
      rgb: neutralPrimary,
      h: rgbToHsl(neutralPrimary[0], neutralPrimary[1], neutralPrimary[2])[0],
      s: rgbToHsl(neutralPrimary[0], neutralPrimary[1], neutralPrimary[2])[1],
    };

    const secondaryEntry =
      ranked.find(
        (c) =>
          colorDistance(c.rgb, primaryEntry.rgb) > 42 &&
          (hueDistance(c.h, primaryEntry.h) > 0.07 || c.s > 0.22)
      ) ?? null;

    const thirdEntry =
      ranked.find(
        (c) =>
          colorDistance(c.rgb, primaryEntry.rgb) > 36 &&
          (!secondaryEntry || colorDistance(c.rgb, secondaryEntry.rgb) > 36)
      ) ?? null;

    const extracted = harmonizePaletteFromColors(
      primaryEntry.rgb,
      secondaryEntry?.rgb ?? null,
      thirdEntry?.rgb ?? null,
      artworkIsMonochrome
    );

    paletteCache.set(artworkUrl, extracted);
    return extracted;
  } catch {
    // Never poison paletteCache with a fallback on transient load/CORS error
    return null;
  }
}

/**
 * Extracts a vivid, coherent 5-color palette from official album artwork
 * via the allowlisted server thumbnail proxy, with URL & album-ID caching.
 */
export async function extractPaletteFromArtwork(
  artworkSources: string | string[],
  fallback: ThemePalette,
  albumCacheKey?: string
): Promise<ThemePalette> {
  const cleanAlbumKey = albumCacheKey?.trim() || '';
  if (cleanAlbumKey) {
    const albumHit = albumPaletteCache.get(cleanAlbumKey);
    if (albumHit) return albumHit;
  }

  const candidates = Array.from(
    new Set(
      (Array.isArray(artworkSources) ? artworkSources : [artworkSources])
        .map((s) => (s || '').trim())
        .filter(Boolean)
    )
  );

  for (const url of candidates) {
    const palette = await extractSingleArtworkPalette(url);
    if (palette) {
      if (cleanAlbumKey) {
        if (albumPaletteCache.size > 400) {
          const oldest = albumPaletteCache.keys().next().value;
          if (oldest) albumPaletteCache.delete(oldest);
        }
        albumPaletteCache.set(cleanAlbumKey, palette);
      }
      return palette;
    }
  }

  return fallback;
}

export function lerpRgb(a: RGBTuple, b: RGBTuple, t: number): RGBTuple {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export interface MusicAdaptiveThemeTokens {
  accentRgb: RGBTuple;
  primaryRgb: RGBTuple;
  accent: string;
  accentSoft: string;
  accentContrast: '#0A0C12' | '#F8FAFC';
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  progressActive: string;
  progressInactive: string;
}

export function computeMusicAdaptiveTheme(
  palette: ThemePalette
): MusicAdaptiveThemeTokens {
  const accentRgb = palette.accent;
  const primaryRgb = palette.primary;
  const deepRgb = palette.deep ?? [10, 12, 18];
  const secRgb = palette.secondary ?? [26, 30, 42];

  // Ensure secondary readable text stays bright and harmonious on dark glass
  const softSecRgb: RGBTuple = [
    clampByte(accentRgb[0] * 0.45 + 140),
    clampByte(accentRgb[1] * 0.45 + 140),
    clampByte(accentRgb[2] * 0.45 + 142),
  ];

  const accentContrast = pickAccessibleContrastHex(accentRgb);

  return {
    accentRgb,
    primaryRgb,
    accent: `rgb(${accentRgb.join(', ')})`,
    accentSoft: `rgba(${accentRgb.join(', ')}, 0.18)`,
    accentContrast,
    surface: `rgba(${deepRgb.join(', ')}, 0.64)`,
    surfaceElevated: `rgba(${secRgb.join(', ')}, 0.74)`,
    border: `rgba(${accentRgb.join(', ')}, 0.22)`,
    textPrimary: '#F8FAFC',
    textSecondary: `rgba(${softSecRgb.join(', ')}, 0.8)`,
    progressActive: `rgb(${accentRgb.join(', ')})`,
    progressInactive: 'rgba(255, 255, 255, 0.16)',
  };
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
    (palette.deep ?? [10, 12, 18]).join(', ')
  );

  const musicTheme = computeMusicAdaptiveTheme(palette);
  root.style.setProperty('--music-accent-rgb', musicTheme.accentRgb.join(', '));
  root.style.setProperty('--music-primary-rgb', musicTheme.primaryRgb.join(', '));
  root.style.setProperty('--music-accent', musicTheme.accent);
  root.style.setProperty('--music-accent-soft', musicTheme.accentSoft);
  root.style.setProperty('--music-accent-contrast', musicTheme.accentContrast);
  root.style.setProperty('--music-surface', musicTheme.surface);
  root.style.setProperty('--music-surface-elevated', musicTheme.surfaceElevated);
  root.style.setProperty('--music-border', musicTheme.border);
  root.style.setProperty('--music-text-primary', musicTheme.textPrimary);
  root.style.setProperty('--music-text-secondary', musicTheme.textSecondary);
  root.style.setProperty('--music-progress-active', musicTheme.progressActive);
  root.style.setProperty(
    '--music-progress-inactive',
    musicTheme.progressInactive
  );
}
