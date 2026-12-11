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

export function harmonizePaletteFromColors(
  rawPrimary: RGBTuple,
  rawSecondary: RGBTuple | null,
  rawThird: RGBTuple | null,
  artworkIsMonochrome = false
): ThemePalette {
  const [ph, ps, pl] = rgbToHsl(rawPrimary[0], rawPrimary[1], rawPrimary[2]);
  const rawChroma =
    (Math.max(rawPrimary[0], rawPrimary[1], rawPrimary[2]) -
      Math.min(rawPrimary[0], rawPrimary[1], rawPrimary[2])) /
    255;

  // Preserve the genuine artwork color temperature rather than inventing unrelated hues.
  // For predominantly white/gray/black/monochrome covers, stay refined neutral/slate/off-white.
  const isNeutral = artworkIsMonochrome || ps < 0.1 || rawChroma < 0.06;
  const neutralHue = ps < 0.04 || rawChroma < 0.04 ? 0.6 : ph; // subtle cool blue-gray if purely achromatic
  const primarySat = isNeutral
    ? Math.max(0.03, Math.min(0.14, ps * 1.15 + 0.04))
    : Math.max(0.3, Math.min(0.92, ps * 1.12));
  const primaryLum = isNeutral
    ? Math.max(0.42, Math.min(0.68, pl < 0.25 ? 0.5 : pl))
    : Math.max(0.36, Math.min(0.66, pl));
  const primary = hslToRgb(isNeutral ? neutralHue : ph, primarySat, primaryLum);

  let secondary: RGBTuple;
  if (rawSecondary && !isNeutral) {
    const [sh, ss, sl] = rgbToHsl(
      rawSecondary[0],
      rawSecondary[1],
      rawSecondary[2]
    );
    const secIsNeutral = ss < 0.1;
    // Shift warm yellow-amber fallback slightly warmer instead of olive-green
    const warmDerivedHue = ph >= 0.09 && ph <= 0.19 ? Math.max(0.055, ph - 0.04) : ph;
    secondary = hslToRgb(
      secIsNeutral ? warmDerivedHue : sh,
      secIsNeutral
        ? Math.max(0.14, primarySat * 0.85)
        : Math.max(0.26, Math.min(0.84, ss * 1.06)),
      Math.max(0.18, Math.min(0.38, sl * 0.8))
    );
  } else {
    const derivedHue = isNeutral
      ? neutralHue
      : ph >= 0.09 && ph <= 0.19
        ? Math.max(0.055, ph - 0.045)
        : (ph + 0.05) % 1;
    secondary = hslToRgb(
      derivedHue,
      isNeutral ? Math.min(0.1, primarySat * 0.85) : Math.max(0.18, primarySat * 0.84),
      isNeutral ? 0.19 : 0.24
    );
  }

  let accentSourceHue = isNeutral ? neutralHue : ph;
  let accentSat = isNeutral ? 0.11 : Math.min(0.95, primarySat + 0.1);
  let accentLum = isNeutral ? 0.82 : Math.max(0.62, Math.min(0.78, pl + 0.18));
  if (rawThird && !isNeutral) {
    const [th, ts, tl] = rgbToHsl(rawThird[0], rawThird[1], rawThird[2]);
    if (ts >= 0.16) {
      accentSourceHue = th;
      accentSat = Math.max(0.38, Math.min(0.95, ts * 1.1));
      accentLum = Math.max(0.62, Math.min(0.78, tl + 0.14));
    }
  }
  const accent = hslToRgb(accentSourceHue, accentSat, Math.max(0.58, accentLum));
  const glow = hslToRgb(
    isNeutral ? neutralHue : ph,
    isNeutral ? 0.1 : Math.min(0.94, primarySat + 0.06),
    Math.max(0.46, Math.min(0.65, primaryLum + 0.05))
  );

  const [secH, secS] = rgbToHsl(secondary[0], secondary[1], secondary[2]);
  const deep = hslToRgb(
    secH,
    isNeutral ? 0.08 : Math.max(0.24, Math.min(0.66, secS)),
    isNeutral ? 0.075 : 0.09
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
  const trimmed = artworkUrl.trim();
  if (trimmed.startsWith('https://')) {
    return `/api/thumbnail?url=${encodeURIComponent(trimmed)}`;
  }
  if (trimmed.startsWith('http://')) {
    return `/api/thumbnail?url=${encodeURIComponent(`https://${trimmed.slice(7)}`)}`;
  }
  return artworkUrl;
}

function loadCorsImage(src: string, timeoutMs = 7500): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(
      () => reject(new Error('Image load timeout')),
      timeoutMs
    );
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('Image failed to load'));
    };
    img.src = src;
  });
}

export function extractPaletteFromRgbaPixels(
  data: Uint8ClampedArray | number[]
): ThemePalette | null {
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
  let vividChromaticPixels = 0;

  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 128) continue;

    sampledPixels += 1;
    const [, sat, lum] = rgbToHsl(r, g, b);
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if (sat > 0.14 && chroma > 0.06 && lum > 0.06 && lum < 0.94) {
      chromaticPixels += 1;
    }
    if (sat > 0.32 && chroma > 0.14 && lum > 0.08 && lum < 0.9) {
      vividChromaticPixels += 1;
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

    // Balance genuine area dominance with chromatic richness while preventing
    // large near-white / near-black JPEG backgrounds from suppressing bold cover colors
    const chromaBoost =
      chroma < 0.08
        ? 0.28
        : Math.pow(sat, 1.2) * 3.4 + (sat > 0.3 && chroma > 0.14 ? 2.4 : 0.9);
    const lumWeight = 1 - Math.abs(lum - 0.48) * 0.72;
    const pixelScore = chromaBoost * Math.max(0.34, lumWeight);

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

  const chromaticRatio = sampledPixels > 0 ? chromaticPixels / sampledPixels : 0;
  const vividRatio = sampledPixels > 0 ? vividChromaticPixels / sampledPixels : 0;
  // Recognize covers with bold colored badges/typography/artwork on neutral backgrounds (>= 2.5% vivid OR >= 7% chromatic)
  const artworkIsMonochrome =
    sampledPixels > 0 && chromaticRatio < 0.07 && vividRatio < 0.025;

  const ranked = Array.from(activeBuckets.values())
    .map((b) => {
      const rgb: RGBTuple = [
        Math.round(b.r / b.count),
        Math.round(b.g / b.count),
        Math.round(b.b / b.count),
      ];
      const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
      const chroma = (Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2])) / 255;
      return { rgb, h, s, chroma, score: b.score };
    })
    .sort((a, b) => b.score - a.score);

  const selectedPrimaryRgb = artworkIsMonochrome
    ? (fallbackBuckets.size > 0
        ? Array.from(fallbackBuckets.values())
            .sort((a, b) => b.count - a.count)
            .map((b) => [
              Math.round(b.r / b.count),
              Math.round(b.g / b.count),
              Math.round(b.b / b.count),
            ] as RGBTuple)[0]
        : ranked[0].rgb)
    : ranked[0].chroma < 0.1
      ? (ranked.find((c) => c.chroma >= 0.14 && c.s >= 0.25)?.rgb ?? ranked[0].rgb)
      : ranked[0].rgb;

  const primaryEntry = {
    rgb: selectedPrimaryRgb,
    h: rgbToHsl(selectedPrimaryRgb[0], selectedPrimaryRgb[1], selectedPrimaryRgb[2])[0],
    s: rgbToHsl(selectedPrimaryRgb[0], selectedPrimaryRgb[1], selectedPrimaryRgb[2])[1],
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

  return harmonizePaletteFromColors(
    primaryEntry.rgb,
    secondaryEntry?.rgb ?? null,
    thirdEntry?.rgb ?? null,
    artworkIsMonochrome
  );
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
    const readableUrl = resolveCanvasReadableUrl(artworkUrl);
    let img: HTMLImageElement;
    try {
      img = await loadCorsImage(readableUrl, 7500);
    } catch {
      const trimmed = artworkUrl.trim();
      const directHttps = trimmed.startsWith('http://')
        ? `https://${trimmed.slice(7)}`
        : trimmed;
      if (directHttps !== readableUrl && directHttps.startsWith('https://')) {
        img = await loadCorsImage(directHttps, 6500);
      } else {
        return null;
      }
    }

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

    const extracted = extractPaletteFromRgbaPixels(data);
    if (!extracted) return null;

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
  accentPrimaryRgb: RGBTuple;
  accentTextRgb: RGBTuple;
  accent: string;
  accentSoft: string;
  accentContrast: '#0A0C12' | '#F8FAFC';
  accentPrimary: string;
  accentHover: string;
  accentPressed: string;
  accentSubtle: string;
  accentForeground: '#0A0C12' | '#F8FAFC';
  accentText: string;
  accentBorder: string;
  selectedBackground: string;
  selectedForeground: '#0A0C12' | '#F8FAFC';
  glassSurface: string;
  glassBorder: string;
  focusRing: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  progressActive: string;
  progressInactive: string;
}

function tuneRgbContrastWithInk(
  hue: number,
  sat: number,
  startLum: number,
  ink: RGBTuple,
  minContrast: number,
  direction: 'up' | 'down'
): RGBTuple {
  let lum = startLum;
  let candidate = hslToRgb(hue, sat, lum);
  for (let i = 0; i < 18; i++) {
    if (contrastRatioRgb(candidate, ink) >= minContrast) {
      return candidate;
    }
    lum = direction === 'up' ? Math.min(0.92, lum + 0.03) : Math.max(0.18, lum - 0.025);
    candidate = hslToRgb(hue, sat, lum);
  }
  return candidate;
}

export function computeMusicAdaptiveTheme(
  palette: ThemePalette
): MusicAdaptiveThemeTokens {
  const accentRgb = palette.accent;
  const primaryRgb = palette.primary;
  const deepRgb = palette.deep ?? [10, 12, 18];
  const secRgb = palette.secondary ?? [26, 30, 42];
  const bgRefRgb = lerpRgb(deepRgb, secRgb, 0.55);
  const darkSurfaceRef: RGBTuple = [14, 16, 24];

  const [ah, as] = rgbToHsl(accentRgb[0], accentRgb[1], accentRgb[2]);
  const [ph, ps] = rgbToHsl(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  const isMonochrome = as < 0.16 && ps < 0.16;

  const darkInk: RGBTuple = [10, 12, 18];
  const lightInk: RGBTuple = [248, 250, 252];

  let accentPrimaryRgb: RGBTuple;
  let accentHoverRgb: RGBTuple;
  let accentPressedRgb: RGBTuple;
  let accentForeground: '#0A0C12' | '#F8FAFC';
  let accentTextRgb: RGBTuple;

  if (isMonochrome) {
    // Neutral crisp white glass treatment for monochrome / white / obsidian artwork
    accentPrimaryRgb = [241, 245, 249];
    accentHoverRgb = [255, 255, 255];
    accentPressedRgb = [218, 224, 234];
    accentForeground = '#0A0C12';
    accentTextRgb = [241, 245, 249];
  } else {
    const useHue = as >= 0.18 ? ah : ph;
    const hueDeg = ((useHue * 360) % 360 + 360) % 360;
    const calibratedSat = Math.max(0.54, Math.min(0.88, Math.max(as, ps)));

    // Yellow, gold, lime, mint, and cyan hues stay vivid and clean with dark ink on a bright fill
    const prefersBrightWithDarkInk = hueDeg >= 40 && hueDeg <= 198;

    const brightFill = tuneRgbContrastWithInk(
      useHue,
      Math.min(0.9, calibratedSat),
      hueDeg >= 45 && hueDeg <= 72 ? 0.62 : 0.64,
      darkInk,
      6.0,
      'up'
    );
    const deepFill = tuneRgbContrastWithInk(
      useHue,
      Math.min(0.84, calibratedSat),
      0.44,
      lightInk,
      4.75,
      'down'
    );

    const deepVsBg = contrastRatioRgb(deepFill, bgRefRgb);
    const brightVsBg = contrastRatioRgb(brightFill, bgRefRgb);

    if (prefersBrightWithDarkInk || deepVsBg < 2.2) {
      accentPrimaryRgb = brightFill;
      accentForeground = '#0A0C12';
      const [, bs, bl] = rgbToHsl(
        accentPrimaryRgb[0],
        accentPrimaryRgb[1],
        accentPrimaryRgb[2]
      );
      accentHoverRgb = tuneRgbContrastWithInk(
        useHue,
        bs,
        Math.min(0.9, bl + 0.06),
        darkInk,
        6.0,
        'up'
      );
      accentPressedRgb = tuneRgbContrastWithInk(
        useHue,
        bs,
        Math.max(0.52, bl - 0.06),
        darkInk,
        4.6,
        'up'
      );
      // Fallback to high-contrast neutral ink/surface if bright chromatic fill lacks bg separation
      if (brightVsBg < 2.6) {
        if (relativeLuminanceRgb(bgRefRgb) > 0.35) {
          accentPrimaryRgb = [15, 23, 42];
          accentHoverRgb = [30, 41, 59];
          accentPressedRgb = [2, 6, 23];
          accentForeground = '#F8FAFC';
        } else {
          accentPrimaryRgb = [241, 245, 249];
          accentHoverRgb = [255, 255, 255];
          accentPressedRgb = [218, 224, 234];
          accentForeground = '#0A0C12';
        }
      }
    } else {
      accentPrimaryRgb = deepFill;
      accentForeground = '#F8FAFC';
      const [, ds, dl] = rgbToHsl(
        accentPrimaryRgb[0],
        accentPrimaryRgb[1],
        accentPrimaryRgb[2]
      );
      accentHoverRgb = tuneRgbContrastWithInk(
        useHue,
        Math.min(0.88, ds + 0.04),
        Math.min(0.52, dl + 0.045),
        lightInk,
        4.55,
        'down'
      );
      accentPressedRgb = tuneRgbContrastWithInk(
        useHue,
        ds,
        Math.max(0.24, dl - 0.05),
        lightInk,
        5.2,
        'down'
      );
    }

    // Readable tinted accent text/icon color guaranteed >= 5.2:1 against dark glass
    accentTextRgb = tuneRgbContrastWithInk(
      useHue,
      Math.max(0.42, Math.min(0.88, calibratedSat * 0.92)),
      0.74,
      darkSurfaceRef,
      5.2,
      'up'
    );
  }

  // Ensure secondary readable text stays bright and harmonious on dark glass
  const softSecRgb: RGBTuple = [
    clampByte(accentTextRgb[0] * 0.42 + 148),
    clampByte(accentTextRgb[1] * 0.42 + 148),
    clampByte(accentTextRgb[2] * 0.42 + 150),
  ];

  const accentContrast = pickAccessibleContrastHex(accentRgb);

  return {
    accentRgb,
    primaryRgb,
    accentPrimaryRgb,
    accentTextRgb,
    accent: `rgb(${accentRgb.join(', ')})`,
    accentSoft: `rgba(${accentTextRgb.join(', ')}, 0.16)`,
    accentContrast,
    accentPrimary: `rgb(${accentPrimaryRgb.join(', ')})`,
    accentHover: `rgb(${accentHoverRgb.join(', ')})`,
    accentPressed: `rgb(${accentPressedRgb.join(', ')})`,
    accentSubtle: `rgba(${accentTextRgb.join(', ')}, 0.16)`,
    accentForeground,
    accentText: `rgb(${accentTextRgb.join(', ')})`,
    accentBorder: `rgba(${accentTextRgb.join(', ')}, 0.34)`,
    selectedBackground: `rgb(${accentPrimaryRgb.join(', ')})`,
    selectedForeground: accentForeground,
    glassSurface: `rgba(${secRgb.join(', ')}, 0.56)`,
    glassBorder: `rgba(${accentTextRgb.join(', ')}, 0.24)`,
    focusRing: `rgba(${accentTextRgb.join(', ')}, 0.65)`,
    surface: `rgba(${deepRgb.join(', ')}, 0.64)`,
    surfaceElevated: `rgba(${secRgb.join(', ')}, 0.74)`,
    border: `rgba(${accentTextRgb.join(', ')}, 0.22)`,
    textPrimary: '#F8FAFC',
    textSecondary: `rgba(${softSecRgb.join(', ')}, 0.84)`,
    progressActive: `rgb(${accentTextRgb.join(', ')})`,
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
  root.style.setProperty('--vybe-accent-primary-rgb', musicTheme.accentPrimaryRgb.join(', '));
  root.style.setProperty('--vybe-accent-text-rgb', musicTheme.accentTextRgb.join(', '));
  root.style.setProperty('--vybe-accent-primary', musicTheme.accentPrimary);
  root.style.setProperty('--vybe-accent-hover', musicTheme.accentHover);
  root.style.setProperty('--vybe-accent-pressed', musicTheme.accentPressed);
  root.style.setProperty('--vybe-accent-subtle', musicTheme.accentSubtle);
  root.style.setProperty('--vybe-accent-foreground', musicTheme.accentForeground);
  root.style.setProperty('--vybe-accent-text', musicTheme.accentText);
  root.style.setProperty('--vybe-accent-border', musicTheme.accentBorder);
  root.style.setProperty('--vybe-selected-bg', musicTheme.selectedBackground);
  root.style.setProperty('--vybe-selected-fg', musicTheme.selectedForeground);
  root.style.setProperty('--vybe-glass-surface', musicTheme.glassSurface);
  root.style.setProperty('--vybe-glass-border', musicTheme.glassBorder);
  root.style.setProperty('--vybe-focus-ring', musicTheme.focusRing);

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
