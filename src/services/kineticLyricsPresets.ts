import {
  ClassicLyricStylePreset,
  KineticLyricStylePreset,
  LyricColorMode,
  LyricContrastTreatment,
  LyricFontFamilyId,
  LyricIntensityLevel,
  LyricLine,
  LyricStyleConfigMap,
  LyricStyleCustomization,
  LyricStylePreset,
  LyricTextAlign,
  LyricTextPosition,
  VybeSettings,
} from '../types/music';

export const CLASSIC_LYRIC_STYLE_IDS: readonly ClassicLyricStylePreset[] = [
  'curved-carousel',
  'cinematic-3d',
  'floating-depth',
  'cinematic-reveal',
  'smooth-flow',
  'karaoke-glow',
] as const;

export const KINETIC_LYRIC_STYLE_IDS: readonly KineticLyricStylePreset[] = [
  'cinematic-kinetic',
  'spatial-typography',
  'cinematic-impact',
  'dimension-echo',
  'editorial-motion',
  'holographic-3d',
  'brutalist-type',
  'kinetic-split',
  'retro-vhs',
  'typewriter-cinema',
  'word-explosion',
  'vertical-flow',
] as const;

export function isSingleLineOnlyLyricStyle(styleId: LyricStylePreset): boolean {
  return isKineticLyricStyle(styleId);
}

export const ALL_LYRIC_STYLE_IDS: readonly LyricStylePreset[] = [
  ...CLASSIC_LYRIC_STYLE_IDS,
  ...KINETIC_LYRIC_STYLE_IDS,
];

export const VALID_LYRIC_STYLE_SET = new Set<string>([
  ...ALL_LYRIC_STYLE_IDS,
  'minimal',
]);

export const REMOVED_LYRIC_STYLE_IDS = new Set<string>([
  'floating-emotion',
  'dreamy-handwriting',
]);

export function resolveSupportedLyricStyle(
  rawStyle: unknown,
  fallback: LyricStylePreset = 'cinematic-3d'
): LyricStylePreset {
  if (typeof rawStyle === 'string' && VALID_LYRIC_STYLE_SET.has(rawStyle)) {
    return rawStyle as LyricStylePreset;
  }
  return fallback;
}

export function isKineticLyricStyle(
  styleId: LyricStylePreset
): styleId is KineticLyricStylePreset {
  return (KINETIC_LYRIC_STYLE_IDS as readonly string[]).includes(styleId);
}

export interface LyricFontDefinition {
  id: LyricFontFamilyId;
  labelKey: string;
  fallbackName: string;
  cssFamily: string;
  category:
    | 'inherit'
    | 'geometric'
    | 'condensed'
    | 'brutalist'
    | 'serif'
    | 'script'
    | 'retro'
    | 'futuristic'
    | 'mono';
  supportedWeights: readonly (300 | 400 | 500 | 600 | 700 | 800)[];
}

export const LYRIC_FONT_CATALOG: readonly LyricFontDefinition[] = [
  {
    id: 'default',
    labelKey: 'lyricFont.default',
    fallbackName: 'Style Default',
    cssFamily: 'var(--font-display)',
    category: 'inherit',
    supportedWeights: [300, 400, 500, 600, 700, 800],
  },
  {
    id: 'outfit',
    labelKey: 'lyricFont.outfit',
    fallbackName: 'Outfit (VYBE Geometric)',
    cssFamily: "'Outfit', system-ui, sans-serif",
    category: 'geometric',
    supportedWeights: [300, 400, 500, 600, 700, 800],
  },
  {
    id: 'anton',
    labelKey: 'lyricFont.anton',
    fallbackName: 'Anton (Cinema Poster)',
    cssFamily: "'Anton', 'Barlow Condensed', system-ui, sans-serif",
    category: 'condensed',
    supportedWeights: [400, 700],
  },
  {
    id: 'antonio',
    labelKey: 'lyricFont.antonio',
    fallbackName: 'Antonio (Condensed Display)',
    cssFamily: "'Antonio', 'Barlow Condensed', system-ui, sans-serif",
    category: 'condensed',
    supportedWeights: [400, 600, 700],
  },
  {
    id: 'barlow-condensed',
    labelKey: 'lyricFont.barlowCondensed',
    fallbackName: 'Barlow Condensed',
    cssFamily: "'Barlow Condensed', system-ui, sans-serif",
    category: 'condensed',
    supportedWeights: [300, 400, 600, 700],
  },
  {
    id: 'syne',
    labelKey: 'lyricFont.syne',
    fallbackName: 'Syne (Avant-Garde Heavy)',
    cssFamily: "'Syne', system-ui, sans-serif",
    category: 'brutalist',
    supportedWeights: [600, 700, 800],
  },
  {
    id: 'playfair-display',
    labelKey: 'lyricFont.playfair',
    fallbackName: 'Playfair Display (Editorial Serif)',
    cssFamily: "'Playfair Display', 'Cormorant Garamond', Georgia, serif",
    category: 'serif',
    supportedWeights: [500, 700],
  },
  {
    id: 'cormorant-garamond',
    labelKey: 'lyricFont.cormorant',
    fallbackName: 'Cormorant Garamond (Classic Serif)',
    cssFamily: "'Cormorant Garamond', Georgia, serif",
    category: 'serif',
    supportedWeights: [300, 400, 500, 600, 700],
  },
  {
    id: 'caveat',
    labelKey: 'lyricFont.caveat',
    fallbackName: 'Caveat (Handwritten Script)',
    cssFamily: "'Caveat', cursive, system-ui, sans-serif",
    category: 'script',
    supportedWeights: [500, 600, 700],
  },
  {
    id: 'chakra-petch',
    labelKey: 'lyricFont.chakra',
    fallbackName: 'Chakra Petch (Retro Tech)',
    cssFamily: "'Chakra Petch', system-ui, sans-serif",
    category: 'retro',
    supportedWeights: [500, 600, 700],
  },
  {
    id: 'unbounded',
    labelKey: 'lyricFont.unbounded',
    fallbackName: 'Unbounded (Futuristic 3D)',
    cssFamily: "'Unbounded', 'Outfit', system-ui, sans-serif",
    category: 'futuristic',
    supportedWeights: [500, 700, 800],
  },
  {
    id: 'jetbrains-mono',
    labelKey: 'lyricFont.jetbrainsMono',
    fallbackName: 'JetBrains Mono (Typewriter)',
    cssFamily: "'JetBrains Mono', ui-monospace, monospace",
    category: 'mono',
    supportedWeights: [300, 400, 500, 700],
  },
  {
    id: 'plus-jakarta',
    labelKey: 'lyricFont.plusJakarta',
    fallbackName: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    category: 'geometric',
    supportedWeights: [400, 500, 600, 700],
  },
];

const FONT_MAP = new Map<LyricFontFamilyId, LyricFontDefinition>(
  LYRIC_FONT_CATALOG.map((f) => [f.id, f])
);

export type LyricStyleControlKey =
  | 'fontFamily'
  | 'fontWeight'
  | 'fontSizeScale'
  | 'animationSpeed'
  | 'animationIntensity'
  | 'textAlign'
  | 'textPosition'
  | 'perspectiveDepth'
  | 'glowIntensity'
  | 'blurIntensity'
  | 'letterSpacing'
  | 'lineSpacing'
  | 'colorMode'
  | 'contrastTreatment'
  | 'typewriterJitter'
  | 'chromaticSplit';

export interface LyricStyleMeta {
  id: LyricStylePreset;
  group: 'classic' | 'kinetic';
  defaultFont: Exclude<LyricFontFamilyId, 'default'>;
  defaultConfig: LyricStyleCustomization;
  relevantControls: readonly LyricStyleControlKey[];
  supportsAsymmetricAlign?: boolean;
}

const makeConfig = (
  overrides: Partial<LyricStyleCustomization>
): LyricStyleCustomization => ({
  fontFamily: 'default',
  fontWeight: 700,
  fontSizeScale: 100,
  animationSpeed: 1.0,
  animationIntensity: 'medium',
  textAlign: 'center',
  textPosition: 'center',
  perspectiveDepth: 55,
  glowIntensity: 55,
  blurIntensity: 35,
  letterSpacing: -0.015,
  lineSpacing: 1.18,
  colorMode: 'white',
  customColor: '#E2E8F0',
  contrastTreatment: 'shadow',
  typewriterJitter: false,
  chromaticSplit: 0,
  ...overrides,
});

export const LYRIC_STYLE_META: Record<
  Exclude<LyricStylePreset, 'minimal'>,
  LyricStyleMeta
> = {
  // === 6 PRESERVED CLASSIC STYLES ===
  'curved-carousel': {
    id: 'curved-carousel',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      perspectiveDepth: 72,
      glowIntensity: 58,
      blurIntensity: 48,
      letterSpacing: -0.02,
      lineSpacing: 1.18,
      colorMode: 'white',
    }),
    relevantControls: [
      'fontFamily',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'cinematic-3d': {
    id: 'cinematic-3d',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      perspectiveDepth: 82,
      glowIntensity: 70,
      blurIntensity: 52,
      letterSpacing: -0.02,
      lineSpacing: 1.18,
      colorMode: 'white',
    }),
    relevantControls: [
      'fontFamily',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'floating-depth': {
    id: 'floating-depth',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      perspectiveDepth: 78,
      glowIntensity: 58,
      blurIntensity: 40,
      letterSpacing: -0.015,
      lineSpacing: 1.18,
      colorMode: 'white',
    }),
    relevantControls: [
      'fontFamily',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'cinematic-reveal': {
    id: 'cinematic-reveal',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      perspectiveDepth: 0,
      glowIntensity: 48,
      blurIntensity: 24,
      letterSpacing: -0.015,
      lineSpacing: 1.18,
      colorMode: 'white',
    }),
    relevantControls: [
      'fontFamily',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'glowIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'smooth-flow': {
    id: 'smooth-flow',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 600,
      perspectiveDepth: 0,
      glowIntensity: 32,
      blurIntensity: 44,
      letterSpacing: -0.01,
      lineSpacing: 1.22,
      colorMode: 'white',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'karaoke-glow': {
    id: 'karaoke-glow',
    group: 'classic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      perspectiveDepth: 56,
      glowIntensity: 84,
      blurIntensity: 28,
      letterSpacing: -0.015,
      lineSpacing: 1.18,
      colorMode: 'adaptive',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },

  // === 12 NEXT-GEN KINETIC & CINEMATIC TYPOGRAPHY STYLES ===
  'cinematic-kinetic': {
    id: 'cinematic-kinetic',
    group: 'kinetic',
    defaultFont: 'antonio',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 116,
      animationSpeed: 1.1,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 52,
      glowIntensity: 42,
      blurIntensity: 18,
      letterSpacing: -0.015,
      lineSpacing: 1.14,
      colorMode: 'white',
      contrastTreatment: 'shadow',
    }),
    supportsAsymmetricAlign: true,
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'spatial-typography': {
    id: 'spatial-typography',
    group: 'kinetic',
    defaultFont: 'plus-jakarta',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 108,
      animationSpeed: 1.0,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 76,
      glowIntensity: 62,
      blurIntensity: 38,
      letterSpacing: -0.01,
      lineSpacing: 1.18,
      colorMode: 'adaptive',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'cinematic-impact': {
    id: 'cinematic-impact',
    group: 'kinetic',
    defaultFont: 'anton',
    defaultConfig: makeConfig({
      fontWeight: 400,
      fontSizeScale: 114,
      animationSpeed: 1.15,
      animationIntensity: 'high',
      textAlign: 'center',
      perspectiveDepth: 38,
      glowIntensity: 34,
      blurIntensity: 10,
      letterSpacing: 0.015,
      lineSpacing: 1.12,
      colorMode: 'white',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'glowIntensity',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'dimension-echo': {
    id: 'dimension-echo',
    group: 'kinetic',
    defaultFont: 'outfit',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 108,
      animationSpeed: 0.96,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 78,
      glowIntensity: 66,
      blurIntensity: 18,
      letterSpacing: 0.055,
      lineSpacing: 1.2,
      colorMode: 'adaptive',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'editorial-motion': {
    id: 'editorial-motion',
    group: 'kinetic',
    defaultFont: 'playfair-display',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 108,
      animationSpeed: 0.95,
      animationIntensity: 'medium',
      textAlign: 'asymmetric',
      perspectiveDepth: 12,
      glowIntensity: 24,
      blurIntensity: 12,
      letterSpacing: -0.015,
      lineSpacing: 1.14,
      colorMode: 'white',
      contrastTreatment: 'shadow',
    }),
    supportsAsymmetricAlign: true,
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'glowIntensity',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'holographic-3d': {
    id: 'holographic-3d',
    group: 'kinetic',
    defaultFont: 'unbounded',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 102,
      animationSpeed: 1.0,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 82,
      glowIntensity: 78,
      blurIntensity: 22,
      letterSpacing: 0.035,
      lineSpacing: 1.15,
      colorMode: 'adaptive',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'brutalist-type': {
    id: 'brutalist-type',
    group: 'kinetic',
    defaultFont: 'syne',
    defaultConfig: makeConfig({
      fontWeight: 800,
      fontSizeScale: 112,
      animationSpeed: 1.25,
      animationIntensity: 'high',
      textAlign: 'asymmetric',
      perspectiveDepth: 0,
      glowIntensity: 14,
      blurIntensity: 0,
      letterSpacing: -0.03,
      lineSpacing: 1.12,
      colorMode: 'white',
      contrastTreatment: 'scrim',
    }),
    supportsAsymmetricAlign: true,
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'kinetic-split': {
    id: 'kinetic-split',
    group: 'kinetic',
    defaultFont: 'barlow-condensed',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 116,
      animationSpeed: 1.1,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 48,
      glowIntensity: 36,
      blurIntensity: 0,
      letterSpacing: 0.02,
      lineSpacing: 1.16,
      colorMode: 'white',
      contrastTreatment: 'shadow',
    }),
    supportsAsymmetricAlign: true,
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'retro-vhs': {
    id: 'retro-vhs',
    group: 'kinetic',
    defaultFont: 'chakra-petch',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 106,
      animationSpeed: 1.0,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 16,
      glowIntensity: 54,
      blurIntensity: 18,
      letterSpacing: 0.05,
      lineSpacing: 1.15,
      colorMode: 'white',
      contrastTreatment: 'scrim',
      chromaticSplit: 62,
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textAlign',
      'textPosition',
      'glowIntensity',
      'chromaticSplit',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'typewriter-cinema': {
    id: 'typewriter-cinema',
    group: 'kinetic',
    defaultFont: 'jetbrains-mono',
    defaultConfig: makeConfig({
      fontWeight: 500,
      fontSizeScale: 94,
      animationSpeed: 1.0,
      animationIntensity: 'medium',
      textAlign: 'left',
      perspectiveDepth: 0,
      glowIntensity: 28,
      blurIntensity: 0,
      letterSpacing: 0.025,
      lineSpacing: 1.36,
      colorMode: 'white',
      contrastTreatment: 'scrim',
      typewriterJitter: false,
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'textAlign',
      'textPosition',
      'glowIntensity',
      'typewriterJitter',
      'letterSpacing',
      'lineSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'word-explosion': {
    id: 'word-explosion',
    group: 'kinetic',
    defaultFont: 'barlow-condensed',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 114,
      animationSpeed: 1.15,
      animationIntensity: 'high',
      textAlign: 'center',
      perspectiveDepth: 76,
      glowIntensity: 56,
      blurIntensity: 26,
      letterSpacing: 0.015,
      lineSpacing: 1.12,
      colorMode: 'adaptive',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
  'vertical-flow': {
    id: 'vertical-flow',
    group: 'kinetic',
    defaultFont: 'barlow-condensed',
    defaultConfig: makeConfig({
      fontWeight: 700,
      fontSizeScale: 108,
      animationSpeed: 1.0,
      animationIntensity: 'medium',
      textAlign: 'center',
      perspectiveDepth: 48,
      glowIntensity: 50,
      blurIntensity: 22,
      letterSpacing: 0.06,
      lineSpacing: 1.1,
      colorMode: 'adaptive',
      contrastTreatment: 'shadow',
    }),
    relevantControls: [
      'fontFamily',
      'fontWeight',
      'fontSizeScale',
      'animationSpeed',
      'animationIntensity',
      'textPosition',
      'perspectiveDepth',
      'glowIntensity',
      'blurIntensity',
      'letterSpacing',
      'colorMode',
      'contrastTreatment',
    ],
  },
};

export function normalizeCanonicalLyricStyle(
  styleId: LyricStylePreset
): Exclude<LyricStylePreset, 'minimal'> {
  if (styleId === 'minimal') return 'smooth-flow';
  const key = styleId as string;
  if (key in LYRIC_STYLE_META) {
    return key as Exclude<LyricStylePreset, 'minimal'>;
  }
  return 'cinematic-3d';
}

export function getLyricStyleMeta(styleId: LyricStylePreset): LyricStyleMeta {
  return LYRIC_STYLE_META[normalizeCanonicalLyricStyle(styleId)];
}

export function getDefaultStyleCustomization(
  styleId: LyricStylePreset
): LyricStyleCustomization {
  return { ...getLyricStyleMeta(styleId).defaultConfig };
}

export function getLyricFontDefinition(
  fontId: LyricFontFamilyId | undefined,
  styleId: LyricStylePreset
): LyricFontDefinition {
  const effectiveId =
    !fontId || fontId === 'default'
      ? getLyricStyleMeta(styleId).defaultFont
      : fontId;
  return FONT_MAP.get(effectiveId) ?? FONT_MAP.get('outfit')!;
}

export function getLyricFontCssFamily(
  fontId: LyricFontFamilyId | undefined,
  styleId: LyricStylePreset
): string {
  return getLyricFontDefinition(fontId, styleId).cssFamily;
}

const VALID_WEIGHTS = new Set([300, 400, 500, 600, 700, 800]);
const VALID_ALIGN = new Set<LyricTextAlign>([
  'left',
  'center',
  'right',
  'asymmetric',
]);
const VALID_POSITION = new Set<LyricTextPosition>(['upper', 'center', 'lower']);
const VALID_COLOR_MODE = new Set<LyricColorMode>(['adaptive', 'white', 'custom']);
const VALID_CONTRAST = new Set<LyricContrastTreatment>([
  'none',
  'shadow',
  'scrim',
]);
const VALID_INTENSITY = new Set<LyricIntensityLevel>(['low', 'medium', 'high']);

function clampNum(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  decimals = 0
): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const clamped = Math.max(min, Math.min(max, n));
  if (decimals <= 0) return Math.round(clamped);
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function normalizeLyricStyleConfigPatch(
  styleId: LyricStylePreset,
  raw?: Partial<LyricStyleCustomization> | null
): Partial<LyricStyleCustomization> {
  if (!raw || typeof raw !== 'object') return {};
  const def = getDefaultStyleCustomization(styleId);
  const out: Partial<LyricStyleCustomization> = {};

  if (typeof raw.fontFamily === 'string' && FONT_MAP.has(raw.fontFamily as LyricFontFamilyId)) {
    out.fontFamily = raw.fontFamily as LyricFontFamilyId;
  }
  if (typeof raw.fontWeight === 'number' && VALID_WEIGHTS.has(raw.fontWeight)) {
    out.fontWeight = raw.fontWeight as LyricStyleCustomization['fontWeight'];
  }
  if (raw.fontSizeScale !== undefined) {
    out.fontSizeScale = clampNum(raw.fontSizeScale, 70, 170, def.fontSizeScale);
  }
  if (raw.animationSpeed !== undefined) {
    out.animationSpeed = clampNum(raw.animationSpeed, 0.5, 1.8, def.animationSpeed, 2);
  }
  if (
    typeof raw.animationIntensity === 'string' &&
    VALID_INTENSITY.has(raw.animationIntensity as LyricIntensityLevel)
  ) {
    out.animationIntensity = raw.animationIntensity as LyricIntensityLevel;
  }
  if (typeof raw.textAlign === 'string' && VALID_ALIGN.has(raw.textAlign as LyricTextAlign)) {
    out.textAlign = raw.textAlign as LyricTextAlign;
  }
  if (
    typeof raw.textPosition === 'string' &&
    VALID_POSITION.has(raw.textPosition as LyricTextPosition)
  ) {
    out.textPosition = raw.textPosition as LyricTextPosition;
  }
  if (raw.perspectiveDepth !== undefined) {
    out.perspectiveDepth = clampNum(raw.perspectiveDepth, 0, 100, def.perspectiveDepth);
  }
  if (raw.glowIntensity !== undefined) {
    out.glowIntensity = clampNum(raw.glowIntensity, 0, 100, def.glowIntensity);
  }
  if (raw.blurIntensity !== undefined) {
    out.blurIntensity = clampNum(raw.blurIntensity, 0, 100, def.blurIntensity);
  }
  if (raw.letterSpacing !== undefined) {
    out.letterSpacing = clampNum(raw.letterSpacing, -0.06, 0.2, def.letterSpacing, 3);
  }
  if (raw.lineSpacing !== undefined) {
    out.lineSpacing = clampNum(raw.lineSpacing, 0.95, 1.75, def.lineSpacing, 2);
  }
  if (typeof raw.colorMode === 'string' && VALID_COLOR_MODE.has(raw.colorMode as LyricColorMode)) {
    out.colorMode = raw.colorMode as LyricColorMode;
  }
  if (raw.customColor !== undefined) {
    out.customColor = normalizeHexColor(raw.customColor, def.customColor);
  }
  if (
    typeof raw.contrastTreatment === 'string' &&
    VALID_CONTRAST.has(raw.contrastTreatment as LyricContrastTreatment)
  ) {
    out.contrastTreatment = raw.contrastTreatment as LyricContrastTreatment;
  }
  if (typeof raw.typewriterJitter === 'boolean') {
    out.typewriterJitter = raw.typewriterJitter;
  }
  if (raw.chromaticSplit !== undefined) {
    out.chromaticSplit = clampNum(
      raw.chromaticSplit,
      0,
      100,
      def.chromaticSplit ?? 50
    );
  }

  return out;
}

export function normalizeLyricStyleConfigMap(
  raw: unknown
): LyricStyleConfigMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: LyricStyleConfigMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_LYRIC_STYLE_SET.has(key)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const styleId = key as LyricStylePreset;
    const cleaned = normalizeLyricStyleConfigPatch(
      styleId,
      val as Partial<LyricStyleCustomization>
    );
    if (Object.keys(cleaned).length > 0) {
      result[styleId] = cleaned;
    }
  }
  return result;
}

export function resolveLyricStyleConfig(
  styleId: LyricStylePreset,
  settings?: Pick<
    VybeSettings,
    | 'lyricStyleConfigs'
    | 'lyricsFontSize'
    | 'lyricsCustomScale'
    | 'lyricsAnimationIntensity'
    | 'lyricsBackdropContrast'
  > | null
): LyricStyleCustomization {
  const def = getDefaultStyleCustomization(styleId);
  const override =
    settings?.lyricStyleConfigs?.[styleId] ??
    (styleId === 'minimal'
      ? settings?.lyricStyleConfigs?.['smooth-flow']
      : undefined);

  const normalizedOverride = normalizeLyricStyleConfigPatch(styleId, override);

  // Global size preset scales cleanly unless per-style fontSizeScale was explicitly tuned
  let globalScaleFactor = 1;
  if (settings?.lyricsFontSize === 'small') globalScaleFactor = 0.85;
  else if (settings?.lyricsFontSize === 'large') globalScaleFactor = 1.18;
  else if (settings?.lyricsFontSize === 'xlarge') globalScaleFactor = 1.34;
  else if (settings?.lyricsFontSize === 'custom') {
    globalScaleFactor = Math.max(
      0.75,
      Math.min(1.6, (settings.lyricsCustomScale ?? 100) / 100)
    );
  }

  const effectiveSizeScale =
    normalizedOverride.fontSizeScale !== undefined
      ? normalizedOverride.fontSizeScale
      : Math.round(Math.max(70, Math.min(170, def.fontSizeScale * globalScaleFactor)));

  const effectiveAnimIntensity =
    normalizedOverride.animationIntensity ??
    settings?.lyricsAnimationIntensity ??
    def.animationIntensity;

  const effectiveContrast: LyricContrastTreatment =
    normalizedOverride.contrastTreatment ??
    (settings?.lyricsBackdropContrast === 'high' && def.contrastTreatment === 'none'
      ? 'shadow'
      : def.contrastTreatment);

  return {
    ...def,
    ...normalizedOverride,
    fontSizeScale: effectiveSizeScale,
    animationIntensity: effectiveAnimIntensity,
    contrastTreatment: effectiveContrast,
  };
}

export function resolveLyricTextColor(
  config: LyricStyleCustomization,
  isActive: boolean
): string {
  if (!isActive) return 'rgba(248, 250, 252, 0.92)';
  if (config.colorMode === 'custom') {
    return config.customColor || '#FFFFFF';
  }
  if (config.colorMode === 'adaptive') {
    return 'rgb(var(--vybe-accent-text-rgb, var(--vybe-accent)))';
  }
  return '#FFFFFF';
}

export interface KineticWordToken {
  word: string;
  index: number;
  startRatio: number; // 0..1 within line duration
  endRatio: number; // 0..1 within line duration
  isKeyWord: boolean;
}

const FUNCTION_WORDS = new Set([
  // English
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'by',
  'for', 'from', 'with', 'is', 'am', 'are', 'was', 'were', 'be', 'been',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'she', 'it', 'its',
  'they', 'them', 'this', 'that', 'these', 'those', 'so', 'as', 'if', 'no', 'not',
  // Spanish
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'pero',
  'de', 'del', 'al', 'a', 'en', 'con', 'por', 'para', 'sin', 'sobre', 'es',
  'son', 'fue', 'era', 'ser', 'yo', 'tu', 'tú', 'mi', 'su', 'sus', 'te', 'me',
  'se', 'nos', 'lo', 'le', 'les', 'que', 'qué', 'si', 'sí', 'ni', 'ya', 'más',
]);

export function computeEditorialWordRoles(words: string[]): boolean[] {
  if (words.length === 0) return [];
  if (words.length === 1) return [true];

  const clean = (w: string) =>
    w
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const scores = words.map((w, idx) => {
    const c = clean(w);
    if (!c) return -1;
    let score = c.length;
    if (FUNCTION_WORDS.has(c)) score -= 6;
    if (idx === words.length - 1) score += 1.5;
    if (idx === 0 && !FUNCTION_WORDS.has(c)) score += 0.8;
    return score;
  });

  const maxScore = Math.max(...scores);
  const maxKeyCount = words.length <= 3 ? 1 : Math.min(3, Math.ceil(words.length * 0.34));
  const indexed = scores
    .map((score, idx) => ({ score, idx }))
    .sort((a, b) => b.score - a.score);

  const chosen = new Set<number>();
  for (const item of indexed) {
    if (chosen.size >= maxKeyCount) break;
    if (item.score >= Math.max(2, maxScore - 2.5) || chosen.size === 0) {
      chosen.add(item.idx);
    }
  }
  return words.map((_, i) => chosen.has(i));
}

export function getWordTimingsOrFallback(
  line: LyricLine,
  nextLineTime?: number
): KineticWordToken[] {
  const durationSec = Math.max(
    1.1,
    Math.min(12, nextLineTime !== undefined ? nextLineTime - line.time : 3.2)
  );

  if (line.words && line.words.length > 0) {
    const tokensText = line.words.map((w) => w.text.trim()).filter(Boolean);
    const roles = computeEditorialWordRoles(tokensText);
    return line.words
      .filter((w) => w.text.trim().length > 0)
      .map((w, idx, arr) => {
        const startRatio = Math.max(
          0,
          Math.min(0.95, (w.time - line.time) / durationSec)
        );
        const rawEnd =
          w.endTime !== undefined
            ? (w.endTime - line.time) / durationSec
            : idx < arr.length - 1
              ? (arr[idx + 1].time - line.time) / durationSec
              : 0.96;
        const endRatio = Math.max(startRatio + 0.04, Math.min(1, rawEnd));
        return {
          word: w.text.trim(),
          index: idx,
          startRatio,
          endRatio,
          isKeyWord: roles[idx] ?? false,
        };
      });
  }

  const rawWords = line.text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];
  const roles = computeEditorialWordRoles(rawWords);
  // Distribute across first 78% of line duration so phrase completes comfortably before next line
  const activeSpan = 0.78;
  const totalChars = rawWords.reduce((sum, w) => sum + Math.max(2, w.length), 0);
  let cursor = 0;

  return rawWords.map((word, idx) => {
    const share = (Math.max(2, word.length) / Math.max(1, totalChars)) * activeSpan;
    const startRatio = cursor;
    const endRatio = Math.min(0.96, cursor + share);
    cursor += share;
    return {
      word,
      index: idx,
      startRatio,
      endRatio,
      isKeyWord: roles[idx] ?? false,
    };
  });
}

export function getActiveFontSupportsWeight(
  fontId: LyricFontFamilyId,
  styleId: LyricStylePreset,
  weight: 300 | 400 | 500 | 600 | 700 | 800
): 300 | 400 | 500 | 600 | 700 | 800 {
  const def = getLyricFontDefinition(fontId, styleId);
  if (def.supportedWeights.includes(weight)) return weight;
  // Pick closest supported weight
  let closest = def.supportedWeights[0];
  let minDiff = Math.abs(closest - weight);
  for (const w of def.supportedWeights) {
    const diff = Math.abs(w - weight);
    if (diff < minDiff) {
      closest = w;
      minDiff = diff;
    }
  }
  return closest;
}

export interface LyricAnimationTimingBudget {
  totalDurationSec: number;
  remainingSec: number;
  tier: 'very-short' | 'normal' | 'long';
  entranceSec: number;
  wordStaggerSec: number;
  revealDurationSec: number;
  exitSec: number;
}

export function computeSafeLyricAnimationBudget(params: {
  lineTime: number;
  nextLineTime?: number;
  effectivePlaybackTime: number;
  speedMultiplier: number;
  wordCount: number;
  reducedMotion: boolean;
}): LyricAnimationTimingBudget {
  const rawTotal =
    params.nextLineTime !== undefined
      ? params.nextLineTime - params.lineTime
      : 3.4;
  const totalDurationSec = Math.max(0.25, Math.min(14, rawTotal));
  const elapsed = Math.max(0, params.effectivePlaybackTime - params.lineTime);
  const remainingSec = Math.max(0.16, totalDurationSec - elapsed);

  if (params.reducedMotion) {
    return {
      totalDurationSec,
      remainingSec,
      tier: 'very-short',
      entranceSec: 0,
      wordStaggerSec: 0,
      revealDurationSec: 0,
      exitSec: 0,
    };
  }

  const speed = Math.max(0.5, Math.min(1.8, params.speedMultiplier));
  const tier: LyricAnimationTimingBudget['tier'] =
    remainingSec < 0.85 ? 'very-short' : remainingSec <= 3.2 ? 'normal' : 'long';

  // Cap entrance so the active phrase becomes fully readable immediately within the safe window
  const safeMaxEntrance = Math.min(0.35, remainingSec * 0.32);
  const desiredEntrance =
    tier === 'very-short'
      ? 0.08
      : tier === 'normal'
        ? 0.23 / speed
        : 0.31 / speed;
  const entranceSec = Number(
    Math.max(0.05, Math.min(safeMaxEntrance, desiredEntrance)).toFixed(3)
  );

  // Word stagger finishes comfortably early so no word arrives late
  const totalStaggerSpan =
    tier === 'very-short'
      ? 0
      : Math.min(0.16, Math.max(0.03, remainingSec * 0.14));
  const wordStaggerSec =
    params.wordCount > 1 && totalStaggerSpan > 0
      ? Number(
          Math.min(0.03, totalStaggerSpan / (params.wordCount - 1)).toFixed(3)
        )
      : 0;

  // Reveal duration (Handwriting / Typewriter / Vertical Flow) NEVER exceeds remaining display time
  const revealCap = Math.max(0.18, remainingSec * 0.62);
  const desiredReveal = Math.max(0.32, (totalDurationSec * 0.56) / speed);
  const revealDurationSec = Number(Math.min(revealCap, desiredReveal).toFixed(3));

  // Exit is strictly short and non-blocking
  const exitSec = Number(Math.min(0.13, entranceSec * 0.55).toFixed(3));

  return {
    totalDurationSec,
    remainingSec,
    tier,
    entranceSec,
    wordStaggerSec,
    revealDurationSec,
    exitSec,
  };
}

export function getSafeLyricLineHeight(
  fontId: LyricFontFamilyId | undefined,
  styleId: LyricStylePreset,
  requestedLineHeight: number
): number {
  const def = getLyricFontDefinition(fontId, styleId);
  const floor =
    def.category === 'script' || def.category === 'serif'
      ? 1.28
      : def.category === 'brutalist' || def.category === 'futuristic'
        ? 1.18
        : 1.14;
  return Number(Math.max(floor, requestedLineHeight).toFixed(2));
}

export function getInterpolatedSnapshotTimeSec(
  snap: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    lastUpdatedPerfMs: number;
  },
  nowMs?: number
): number {
  const perfNow =
    typeof nowMs === 'number'
      ? nowMs
      : typeof performance !== 'undefined'
        ? performance.now()
        : 0;
  if (!snap.isPlaying || snap.lastUpdatedPerfMs <= 0 || perfNow <= 0) {
    return snap.currentTime;
  }
  const dt = Math.min(
    0.65,
    Math.max(0, (perfNow - snap.lastUpdatedPerfMs) / 1000)
  );
  const raw = snap.currentTime + dt;
  return snap.duration > 0 ? Math.min(snap.duration, raw) : raw;
}

