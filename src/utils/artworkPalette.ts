import { RGBTuple, ThemePalette } from '../types/music';

export interface ShareColorOption {
  id: string;
  kind: 'dominant' | 'gradient' | 'cinematic' | 'pastel' | 'vybe';
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  isLightSurface: boolean;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex([r, g, b]: RGBTuple): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hexToRgb(hex: string): RGBTuple {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return [74, 59, 209];
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [74, 59, 209];
  return [r, g, b];
}

function rgbToHsl([r, g, b]: RGBTuple): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]: [number, number, number]): RGBTuple {
  const hn = ((h % 1) + 1) % 1;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  if (sn === 0) {
    const g = clampByte(ln * 255);
    return [g, g, g];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    clampByte(hue2rgb(p, q, hn + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, hn) * 255),
    clampByte(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function relativeLuminance([r, g, b]: RGBTuple): number {
  const linear = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function buildSuggestionsFromColors(
  dominant: RGBTuple,
  accent: RGBTuple,
  deep: RGBTuple
): ShareColorOption[] {
  const [domH, domS] = rgbToHsl(dominant);
  const [accH] = rgbToHsl(accent);

  const richDominant = hslToRgb([domH, Math.max(0.45, Math.min(0.86, domS || 0.62)), 0.32]);
  const richDomDeep = hslToRgb([domH, Math.max(0.42, domS || 0.55), 0.14]);

  const vibrantStart = hslToRgb([domH, Math.max(0.62, domS || 0.72), 0.44]);
  const complementaryHue = Math.abs(accH - domH) > 0.08 ? accH : (domH + 0.14) % 1;
  const vibrantEnd = hslToRgb([complementaryHue, 0.72, 0.3]);

  const darkCinematic = hslToRgb([domH, Math.min(0.45, domS || 0.35), 0.11]);
  const darkCinematicSec: RGBTuple = [
    clampByte(deep[0] * 0.45 + 8),
    clampByte(deep[1] * 0.45 + 7),
    clampByte(deep[2] * 0.55 + 14),
  ];

  const softPastel = hslToRgb([domH, Math.max(0.32, Math.min(0.58, domS || 0.46)), 0.84]);
  const softPastelSec = hslToRgb([
    complementaryHue,
    Math.max(0.28, Math.min(0.54, domS || 0.42)),
    0.76,
  ]);

  return [
    {
      id: 'dominant',
      kind: 'dominant',
      primaryHex: rgbToHex(richDominant),
      secondaryHex: rgbToHex(richDomDeep),
      accentHex: rgbToHex(accent),
      isLightSurface: false,
    },
    {
      id: 'gradient',
      kind: 'gradient',
      primaryHex: rgbToHex(vibrantStart),
      secondaryHex: rgbToHex(vibrantEnd),
      accentHex: rgbToHex(hslToRgb([complementaryHue, 0.85, 0.72])),
      isLightSurface: false,
    },
    {
      id: 'cinematic',
      kind: 'cinematic',
      primaryHex: rgbToHex(darkCinematic),
      secondaryHex: rgbToHex(darkCinematicSec),
      accentHex: rgbToHex(hslToRgb([domH, 0.78, 0.72])),
      isLightSurface: false,
    },
    {
      id: 'pastel',
      kind: 'pastel',
      primaryHex: rgbToHex(softPastel),
      secondaryHex: rgbToHex(softPastelSec),
      accentHex: rgbToHex(hslToRgb([domH, 0.55, 0.32])),
      isLightSurface: true,
    },
    {
      id: 'vybe',
      kind: 'vybe',
      primaryHex: '#4A3BD1',
      secondaryHex: '#14111F',
      accentHex: '#B9AEFF',
      isLightSurface: false,
    },
  ];
}

export function getFallbackShareColors(palette: ThemePalette): ShareColorOption[] {
  return buildSuggestionsFromColors(
    palette.primary,
    palette.accent,
    palette.deep ?? [16, 14, 28]
  );
}

const extractedCache = new Map<string, ShareColorOption[]>();

export async function extractArtworkShareSuggestions(
  artworkUrl: string | null | undefined,
  fallbackPalette: ThemePalette
): Promise<ShareColorOption[]> {
  if (!artworkUrl) {
    return getFallbackShareColors(fallbackPalette);
  }
  const cached = extractedCache.get(artworkUrl);
  if (cached) return cached;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = artworkUrl;
    });

    const size = 24;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return getFallbackShareColors(fallbackPalette);
    }
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    interface Bucket {
      rSum: number;
      gSum: number;
      bSum: number;
      weight: number;
      sat: number;
    }
    const buckets = new Map<string, Bucket>();

    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 140) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [, sat, light] = rgbToHsl([r, g, b]);
      // Skip washed-out near-white and crushed black pixels when seeking palette colors
      if (light < 0.06 || light > 0.94) continue;
      const key = `${Math.floor(r / 32)}-${Math.floor(g / 32)}-${Math.floor(b / 32)}`;
      const score = 1 + sat * 2.2;
      const prev = buckets.get(key);
      if (prev) {
        prev.rSum += r * score;
        prev.gSum += g * score;
        prev.bSum += b * score;
        prev.weight += score;
        prev.sat = Math.max(prev.sat, sat);
      } else {
        buckets.set(key, {
          rSum: r * score,
          gSum: g * score,
          bSum: b * score,
          weight: score,
          sat,
        });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.weight - a.weight);
    if (sorted.length === 0) {
      return getFallbackShareColors(fallbackPalette);
    }

    const top = sorted[0];
    const dominant: RGBTuple = [
      clampByte(top.rSum / top.weight),
      clampByte(top.gSum / top.weight),
      clampByte(top.bSum / top.weight),
    ];

    const vibrantBucket =
      sorted
        .slice(0, 8)
        .sort((a, b) => b.sat * Math.sqrt(b.weight) - a.sat * Math.sqrt(a.weight))[0] ??
      top;

    const accent: RGBTuple = [
      clampByte(vibrantBucket.rSum / vibrantBucket.weight),
      clampByte(vibrantBucket.gSum / vibrantBucket.weight),
      clampByte(vibrantBucket.bSum / vibrantBucket.weight),
    ];

    const deep: RGBTuple = [
      clampByte(dominant[0] * 0.25),
      clampByte(dominant[1] * 0.25),
      clampByte(dominant[2] * 0.3),
    ];

    const options = buildSuggestionsFromColors(dominant, accent, deep);
    extractedCache.set(artworkUrl, options);
    return options;
  } catch {
    return getFallbackShareColors(fallbackPalette);
  }
}
