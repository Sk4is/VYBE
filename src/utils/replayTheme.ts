import { ThemePalette, RGBTuple } from '../types/music';

function rgbToHex(rgb: RGBTuple): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function relativeLuminance(rgb: RGBTuple): number {
  const ch = rgb.map((v) => {
    const s = Math.max(0, Math.min(255, v)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function mixRgb(a: RGBTuple, b: RGBTuple, t: number): RGBTuple {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Ensures an accent color maintains WCAG AA readability (>= 4.5:1) against dark obsidian glass
 * while lifting text ink on bright accents.
 */
export function resolveReplayThemeTokens(palette: ThemePalette) {
  const basePrimary = palette.primary;
  let accent = palette.accent;
  const darkSurfaceLum = relativeLuminance([14, 16, 24]);

  // Lift overly dark accents toward bright white-tinted hue for legible icons/text on dark cards
  let guard = 0;
  while (contrastRatio(relativeLuminance(accent), darkSurfaceLum) < 4.5 && guard < 10) {
    accent = mixRgb(accent, [248, 250, 255], 0.16);
    guard += 1;
  }

  // Ensure filled accent buttons have crisp >= 4.5:1 foreground ink
  const accentLum = relativeLuminance(accent);
  const darkInkLum = relativeLuminance([10, 12, 18]);
  const whiteInkLum = relativeLuminance([248, 250, 255]);
  const accentContrastHex =
    contrastRatio(accentLum, darkInkLum) >= contrastRatio(accentLum, whiteInkLum)
      ? '#0A0C12'
      : '#F8FAFF';

  const primaryStr = `${basePrimary[0]}, ${basePrimary[1]}, ${basePrimary[2]}`;
  const secondaryStr = `${palette.secondary[0]}, ${palette.secondary[1]}, ${palette.secondary[2]}`;
  const accentStr = `${accent[0]}, ${accent[1]}, ${accent[2]}`;
  const glowStr = `${palette.glow[0]}, ${palette.glow[1]}, ${palette.glow[2]}`;

  const deepRgb = palette.deep ?? [10, 12, 18];

  return {
    primaryRgb: basePrimary,
    secondaryRgb: palette.secondary,
    accentRgb: accent,
    glowRgb: palette.glow,
    deepRgb,
    primaryHex: rgbToHex(basePrimary),
    secondaryHex: rgbToHex(palette.secondary),
    accentHex: rgbToHex(accent),
    glowHex: rgbToHex(palette.glow),
    deepHex: rgbToHex(deepRgb),
    accentContrastHex,
    primaryStr,
    secondaryStr,
    accentStr,
    glowStr,
    heroBackground: `radial-gradient(ellipse at 12% 10%, rgba(${primaryStr}, 0.24) 0%, transparent 56%), radial-gradient(ellipse at 88% 18%, rgba(${glowStr}, 0.18) 0%, transparent 54%), linear-gradient(155deg, rgba(17, 19, 28, 0.88) 0%, rgba(10, 12, 18, 0.92) 100%)`,
    activePillStyle: {
      backgroundColor: `rgb(${accentStr})`,
      color: accentContrastHex,
      boxShadow: `0 6px 20px -6px rgba(${glowStr}, 0.55)`,
    },
    barGradient: `linear-gradient(90deg, rgba(${primaryStr}, 0.92) 0%, rgba(${accentStr}, 1) 100%)`,
    barVerticalGradient: `linear-gradient(180deg, rgba(${accentStr}, 0.96) 0%, rgba(${primaryStr}, 0.58) 100%)`,
    cardBorderColor: `rgba(${accentStr}, 0.22)`,
  };
}

export type ReplayThemeTokens = ReturnType<typeof resolveReplayThemeTokens>;
