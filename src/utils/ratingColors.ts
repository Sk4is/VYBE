export interface RatingColorStop {
  score: number;
  hex: string;
}

export const RATING_COLOR_STOPS: readonly RatingColorStop[] = [
  { score: 0, hex: '#680018' },
  { score: 1, hex: '#A50027' },
  { score: 2, hex: '#E32735' },
  { score: 3, hex: '#F06B24' },
  { score: 4, hex: '#E5A523' },
  { score: 5, hex: '#D9C64B' },
  { score: 6, hex: '#39B8D7' },
  { score: 7, hex: '#2875D7' },
  { score: 8, hex: '#7650E8' },
  { score: 9, hex: '#A329E8' },
  { score: 10, hex: '#ED3CA8' },
] as const;

export interface RatingColorSpec {
  score: number;
  hex: string;
  rgb: [number, number, number];
  /** High-contrast foreground text color for solid badge fills (#FFFFFF or #090A0F) */
  solidTextHex: '#FFFFFF' | '#090A0F';
  /** Luminous readable foreground color for dark glass surfaces */
  onDarkTextHex: string;
  /** Translucent badge fill */
  softBgRgba: string;
  /** Border accent */
  borderRgba: string;
  /** Soft outer glow */
  glowRgba: string;
  /** Stronger aura for 9.5+ / 10.0 highlights */
  strongGlowRgba: string;
  isPerfect: boolean;
  isElite: boolean;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [118, 80, 232];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb;
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

export function getContrastRatio(
  rgbA: [number, number, number],
  rgbB: [number, number, number]
): number {
  const lumA = getRelativeLuminance(rgbA);
  const lumB = getRelativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
  ];
}

/**
 * Computes a smooth, interpolated color spec along the 0.0–10.0 reference rating scale.
 * Guarantees crisp WCAG contrast on both solid colored pills and dark glass surfaces.
 */
export function getRatingColorSpec(rawScore: number): RatingColorSpec {
  const score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(10, rawScore))
    : 0;
  const lowIdx = Math.min(9, Math.floor(score));
  const highIdx = Math.min(10, lowIdx + 1);
  const frac = score - lowIdx;

  const lowRgb = parseHexRgb(RATING_COLOR_STOPS[lowIdx].hex);
  const highRgb = parseHexRgb(RATING_COLOR_STOPS[highIdx].hex);
  const rgb = mixRgb(lowRgb, highRgb, frac);
  const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);

  const whiteContrast = getContrastRatio(rgb, [255, 255, 255]);
  const darkContrast = getContrastRatio(rgb, [9, 10, 15]);
  const solidTextHex: '#FFFFFF' | '#090A0F' =
    darkContrast >= whiteContrast ? '#090A0F' : '#FFFFFF';

  // Ensure text rendered on dark glass (~#0B0D14) stays well above 4.5:1
  let onDarkRgb = rgb;
  const darkGlassBg: [number, number, number] = [13, 15, 22];
  if (getContrastRatio(onDarkRgb, darkGlassBg) < 5.0) {
    // Lift dark crimson stops toward a luminous readable tint while keeping hue identity
    let mix = 0.25;
    while (mix <= 0.75 && getContrastRatio(onDarkRgb, darkGlassBg) < 5.0) {
      onDarkRgb = mixRgb(rgb, [255, 210, 220], mix);
      mix += 0.12;
    }
  }
  const onDarkTextHex = rgbToHex(onDarkRgb[0], onDarkRgb[1], onDarkRgb[2]);

  const isPerfect = score >= 9.95;
  const isElite = score >= 9.0;

  return {
    score,
    hex,
    rgb,
    solidTextHex,
    onDarkTextHex,
    softBgRgba: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isPerfect ? 0.24 : 0.16})`,
    borderRgba: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isPerfect ? 0.72 : 0.48})`,
    glowRgba: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isPerfect ? 0.55 : 0.32})`,
    strongGlowRgba: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isPerfect ? 0.72 : 0.45})`,
    isPerfect,
    isElite,
  };
}

export function getRatingColorSpecFromTenths(tenths: number): RatingColorSpec {
  const safe = Number.isFinite(tenths)
    ? Math.max(0, Math.min(100, Math.round(tenths)))
    : 0;
  return getRatingColorSpec(safe / 10);
}
