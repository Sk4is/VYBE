import {
  ClockConfig,
  ClockFontStyle,
  ClockSizePreset,
  LayoutModuleId,
  LayoutPresetId,
  PanelGeometry,
  PlaybackBarConfig,
  PlaybackBarPresetId,
  VisualizerConfig,
} from '../types/music';

export interface LayoutPresetMeta {
  id: LayoutPresetId;
  name: string;
  tagline: string;
  subtitle: string;
  recommended?: boolean;
  defaultBarPreset: PlaybackBarPresetId;
  modules: LayoutModuleId[];
}

export const LAYOUT_PRESETS: LayoutPresetMeta[] = [
  {
    id: 'cinematic-minimal',
    name: 'Cinematic Minimal',
    tagline: 'Top-Center Clock · 3D Carousel · Floating Left Queue',
    subtitle:
      'Large top-center clock, full-viewport centered 3D carousel, translucent left queue, and slim glass console bar.',
    recommended: true,
    defaultBarPreset: 'glass-console',
    modules: ['clock', 'carousel', 'queue', 'progress', 'controls'],
  },
  {
    id: 'ultra-minimal',
    name: 'Ultra Minimal',
    tagline: 'Transparent Controls · Pure Artwork · Zero Clutter',
    subtitle:
      'Whisper-light floating stage with transparent unboxed controls, centered artwork, queue tucked away until requested, and zero visual distractions.',
    defaultBarPreset: 'transparent-float',
    modules: ['clock', 'aetherStage', 'queue', 'progress', 'controls'],
  },
  {
    id: 'aether',
    name: 'Aether',
    tagline: 'Luminous Minimalism · Centered Artwork · Floating Pill',
    subtitle:
      'Airy gallery-grade minimalism framing a centered square cover with whisper-light typography, compact left queue, and a slim Floating Pill bar.',
    defaultBarPreset: 'floating-pill',
    modules: ['clock', 'aetherStage', 'queue', 'progress', 'controls'],
  },
  {
    id: 'nocturne',
    name: 'Nocturne',
    tagline: 'Architectural Cinema · Editorial Serif · Cinematic Dock',
    subtitle:
      'Dark architectural framing with hairline corner ticks, editorial serif clock, right-docked queue, and a wide low-profile Cinematic Dock bar.',
    defaultBarPreset: 'cinematic-dock',
    modules: ['clock', 'nocturneStage', 'queue', 'progress', 'controls'],
  },
  {
    id: 'orbit-player',
    name: 'Orbit Player',
    tagline: 'Radial Artwork Wheel · Orbital Releases · Progress Ring',
    subtitle:
      'Circular central artwork with optional progress ring surrounded by live-synchronized radial releases and floating queue.',
    defaultBarPreset: 'floating-pill',
    modules: ['clock', 'orbit', 'queue', 'progress', 'controls'],
  },
  {
    id: 'floating-studio',
    name: 'Floating Studio',
    tagline: 'Multi-Panel Spatial Console · Live Lyrics · 3D Carousel',
    subtitle:
      'Spatial multi-panel studio combining clock, carousel, independent queue, now playing card, and synchronized live lyrics.',
    defaultBarPreset: 'glass-console',
    modules: [
      'clock',
      'queue',
      'carousel',
      'nowPlaying',
      'lyrics',
      'progress',
      'controls',
    ],
  },
  {
    id: 'music-hub',
    name: 'Music Hub',
    tagline: 'Discovery Explorer · Source Selector · Minimal Line',
    subtitle:
      'Music-first discovery console with floating source selector, album/track explorer, and compact Minimal Line playback bar.',
    defaultBarPreset: 'minimal-line',
    modules: [
      'sourceSelector',
      'searchPanel',
      'queue',
      'nowPlaying',
      'progress',
      'controls',
    ],
  },
];

export interface ModuleConstraint {
  label: string;
  resizable: boolean;
  minW: number; // % viewport
  maxW: number;
  minH: number; // % viewport
  maxH: number;
}

export const MODULE_CONSTRAINTS: Record<LayoutModuleId, ModuleConstraint> = {
  clock: {
    label: 'Clock',
    resizable: true,
    minW: 16,
    maxW: 56,
    minH: 12,
    maxH: 36,
  },
  queue: {
    label: 'Playback Queue',
    resizable: true,
    minW: 16,
    maxW: 36,
    minH: 28,
    maxH: 72,
  },
  carousel: {
    label: 'Album Carousel',
    resizable: true,
    minW: 42,
    maxW: 94,
    minH: 28,
    maxH: 60,
  },
  aetherStage: {
    label: 'Aether Centerpiece',
    resizable: true,
    minW: 32,
    maxW: 68,
    minH: 38,
    maxH: 66,
  },
  nocturneStage: {
    label: 'Nocturne Cinema Frame',
    resizable: true,
    minW: 34,
    maxW: 72,
    minH: 42,
    maxH: 68,
  },
  orbit: {
    label: 'Orbit Artwork Wheel',
    resizable: true,
    minW: 36,
    maxW: 76,
    minH: 42,
    maxH: 78,
  },
  controls: {
    label: 'Playback Controls',
    resizable: true,
    minW: 40,
    maxW: 94,
    minH: 6,
    maxH: 15,
  },
  progress: {
    label: 'Progress Bar',
    resizable: true,
    minW: 28,
    maxW: 90,
    minH: 3.5,
    maxH: 10,
  },
  lyrics: {
    label: 'Lyrics Panel',
    resizable: true,
    minW: 22,
    maxW: 54,
    minH: 26,
    maxH: 72,
  },
  nowPlaying: {
    label: 'Currently Playing',
    resizable: true,
    minW: 18,
    maxW: 38,
    minH: 14,
    maxH: 34,
  },
  sourceSelector: {
    label: 'Music Sources',
    resizable: true,
    minW: 18,
    maxW: 34,
    minH: 26,
    maxH: 66,
  },
  searchPanel: {
    label: 'Music Discovery',
    resizable: true,
    minW: 34,
    maxW: 66,
    minH: 36,
    maxH: 74,
  },
};

// Normalized positions: xPct & yPct represent the CENTER of each module in viewport % (0..100).
// Keeping center anchors preserves viewport-relative centering cleanly across screen sizes!
export const DEFAULT_LAYOUT_GEOMETRIES: Record<
  LayoutPresetId,
  Partial<Record<LayoutModuleId, PanelGeometry>>
> = {
  'cinematic-minimal': {
    clock: { xPct: 50, yPct: 17.5, wPct: 32, hPct: 16, visible: true },
    carousel: { xPct: 50, yPct: 54, wPct: 54, hPct: 40, visible: true },
    queue: { xPct: 11.5, yPct: 50, wPct: 19, hPct: 52, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 54, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 68, hPct: 8.5, visible: true },
  },
  'ultra-minimal': {
    clock: { xPct: 50, yPct: 16.5, wPct: 28, hPct: 14, visible: true },
    aetherStage: { xPct: 50, yPct: 51.5, wPct: 44, hPct: 48, visible: true },
    queue: { xPct: 11.5, yPct: 50, wPct: 18.5, hPct: 48, visible: true },
    progress: { xPct: 50, yPct: 85.8, wPct: 48, hPct: 4.0, visible: true },
    controls: { xPct: 50, yPct: 92.6, wPct: 62, hPct: 7.6, visible: true },
  },
  aether: {
    clock: { xPct: 50, yPct: 15.5, wPct: 28, hPct: 14, visible: true },
    aetherStage: { xPct: 50, yPct: 51.5, wPct: 46, hPct: 50, visible: true },
    queue: { xPct: 11.5, yPct: 50, wPct: 18.5, hPct: 48, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 46, hPct: 4.2, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 58, hPct: 8.2, visible: true },
  },
  nocturne: {
    clock: { xPct: 13.5, yPct: 16.5, wPct: 21, hPct: 15, visible: true },
    nocturneStage: { xPct: 50, yPct: 47.5, wPct: 48, hPct: 58, visible: true },
    queue: { xPct: 87.5, yPct: 48, wPct: 20, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 85.0, wPct: 68, hPct: 4.2, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 78, hPct: 8.8, visible: true },
  },
  'orbit-player': {
    clock: { xPct: 12, yPct: 17, wPct: 20, hPct: 14, visible: true },
    orbit: { xPct: 50, yPct: 47.5, wPct: 54, hPct: 63, visible: true },
    queue: { xPct: 88, yPct: 48, wPct: 20, hPct: 52, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 50, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 64, hPct: 8.5, visible: true },
  },
  'floating-studio': {
    clock: { xPct: 13.5, yPct: 16, wPct: 22, hPct: 15, visible: true },
    nowPlaying: { xPct: 13.5, yPct: 34, wPct: 22, hPct: 18, visible: true },
    queue: { xPct: 13.5, yPct: 62.5, wPct: 22, hPct: 35, visible: true },
    carousel: { xPct: 50, yPct: 46, wPct: 46, hPct: 44, visible: true },
    lyrics: { xPct: 86, yPct: 47, wPct: 24, hPct: 58, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 52, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 68, hPct: 8.5, visible: true },
  },
  'music-hub': {
    sourceSelector: { xPct: 13, yPct: 32, wPct: 21, hPct: 38, visible: true },
    nowPlaying: { xPct: 13, yPct: 65, wPct: 21, hPct: 22, visible: true },
    searchPanel: { xPct: 50, yPct: 46, wPct: 48, hPct: 64, visible: true },
    queue: { xPct: 86.5, yPct: 46, wPct: 22, hPct: 64, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 52, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 66, hPct: 8.5, visible: true },
  },
};

export const MOBILE_DEFAULT_LAYOUT_GEOMETRIES: Record<
  LayoutPresetId,
  Partial<Record<LayoutModuleId, PanelGeometry>>
> = {
  'cinematic-minimal': {
    clock: { xPct: 50, yPct: 17, wPct: 88, hPct: 16, visible: true },
    carousel: { xPct: 50, yPct: 49, wPct: 94, hPct: 43, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.5, visible: true },
  },
  'ultra-minimal': {
    clock: { xPct: 50, yPct: 16.5, wPct: 86, hPct: 15, visible: true },
    aetherStage: { xPct: 50, yPct: 49, wPct: 92, hPct: 46, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.2, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.2, visible: true },
  },
  aether: {
    clock: { xPct: 50, yPct: 16.5, wPct: 86, hPct: 15, visible: true },
    aetherStage: { xPct: 50, yPct: 49, wPct: 92, hPct: 46, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.2, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.2, visible: true },
  },
  nocturne: {
    clock: { xPct: 50, yPct: 16.5, wPct: 86, hPct: 15, visible: true },
    nocturneStage: { xPct: 50, yPct: 49, wPct: 92, hPct: 46, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.2, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.5, visible: true },
  },
  'orbit-player': {
    clock: { xPct: 50, yPct: 16, wPct: 86, hPct: 14, visible: true },
    orbit: { xPct: 50, yPct: 48.5, wPct: 92, hPct: 48, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.5, visible: true },
  },
  'floating-studio': {
    clock: { xPct: 50, yPct: 15.5, wPct: 88, hPct: 14, visible: true },
    nowPlaying: { xPct: 50, yPct: 31, wPct: 90, hPct: 15, visible: false },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: false },
    carousel: { xPct: 50, yPct: 38, wPct: 94, hPct: 30, visible: true },
    lyrics: { xPct: 50, yPct: 65, wPct: 92, hPct: 24, visible: true },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.5, visible: true },
  },
  'music-hub': {
    sourceSelector: { xPct: 50, yPct: 21, wPct: 92, hPct: 18, visible: false },
    nowPlaying: { xPct: 50, yPct: 22, wPct: 92, hPct: 16, visible: true },
    searchPanel: { xPct: 50, yPct: 53, wPct: 92, hPct: 44, visible: true },
    queue: { xPct: 50, yPct: 50, wPct: 90, hPct: 54, visible: false },
    progress: { xPct: 50, yPct: 80.5, wPct: 90, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 89.5, wPct: 94, hPct: 8.5, visible: true },
  },
};

export interface PlaybackBarPresetMeta {
  id: PlaybackBarPresetId;
  name: string;
  desc: string;
  defaults: Omit<PlaybackBarConfig, 'preset'>;
}

export const PLAYBACK_BAR_PRESETS: PlaybackBarPresetMeta[] = [
  {
    id: 'floating-pill',
    name: 'Floating Pill',
    desc: 'Sleek weightless capsule with gentle glass halo and airy spacing.',
    defaults: {
      transparency: 42,
      glassIntensity: 72,
      cornerRadius: 999,
      widthPct: 58,
      heightPx: 50,
      spacing: 'spacious',
      artworkSize: 'sm',
      infoAlign: 'left',
      typography: 'modern',
      accentSource: 'artwork',
      customAccentColor: '#f5b266',
      progressStyle: 'line',
      buttonStyle: 'soft',
      shadowIntensity: 48,
      glowIntensity: 28,
      density: 'compact',
    },
  },
  {
    id: 'minimal-line',
    name: 'Minimal Line',
    desc: 'Hairline borderless surface with crisp tabular controls and zero visual weight.',
    defaults: {
      transparency: 60,
      glassIntensity: 38,
      cornerRadius: 16,
      widthPct: 66,
      heightPx: 52,
      spacing: 'balanced',
      artworkSize: 'sm',
      infoAlign: 'left',
      typography: 'mono',
      accentSource: 'song',
      customAccentColor: '#f5b266',
      progressStyle: 'segmented',
      buttonStyle: 'outlined',
      shadowIntensity: 28,
      glowIntensity: 24,
      density: 'compact',
    },
  },
  {
    id: 'transparent-float',
    name: 'Transparent Float',
    desc: 'Unboxed transparent transport floating directly over the animated canvas.',
    defaults: {
      transparency: 100,
      glassIntensity: 0,
      cornerRadius: 999,
      widthPct: 64,
      heightPx: 50,
      spacing: 'spacious',
      artworkSize: 'sm',
      infoAlign: 'left',
      typography: 'modern',
      accentSource: 'artwork',
      customAccentColor: '#f5b266',
      progressStyle: 'line',
      buttonStyle: 'soft',
      shadowIntensity: 0,
      glowIntensity: 28,
      density: 'compact',
    },
  },
  {
    id: 'cinematic-dock',
    name: 'Cinematic Dock',
    desc: 'Wide architectural console with structured corners, editorial text, and deep contrast.',
    defaults: {
      transparency: 22,
      glassIntensity: 55,
      cornerRadius: 14,
      widthPct: 78,
      heightPx: 62,
      spacing: 'balanced',
      artworkSize: 'lg',
      infoAlign: 'left',
      typography: 'editorial',
      accentSource: 'song',
      customAccentColor: '#f5b266',
      progressStyle: 'integrated',
      buttonStyle: 'outlined',
      shadowIntensity: 75,
      glowIntensity: 42,
      density: 'expanded',
    },
  },
  {
    id: 'glass-console',
    name: 'Glass Console',
    desc: 'Sculpted translucent glass bar with luminous song glow and tactile transport depth.',
    defaults: {
      transparency: 34,
      glassIntensity: 78,
      cornerRadius: 999,
      widthPct: 68,
      heightPx: 54,
      spacing: 'balanced',
      artworkSize: 'md',
      infoAlign: 'left',
      typography: 'modern',
      accentSource: 'song',
      customAccentColor: '#f5b266',
      progressStyle: 'glow',
      buttonStyle: 'soft',
      shadowIntensity: 62,
      glowIntensity: 55,
      density: 'compact',
    },
  },
];

export function createDefaultPlaybackBarConfig(
  preset: LayoutPresetId = 'cinematic-minimal'
): PlaybackBarConfig {
  const layoutMeta = LAYOUT_PRESETS.find((p) => p.id === preset);
  const targetBarId: PlaybackBarPresetId =
    layoutMeta?.defaultBarPreset ?? 'glass-console';
  const barMeta =
    PLAYBACK_BAR_PRESETS.find((b) => b.id === targetBarId) ??
    PLAYBACK_BAR_PRESETS[3];

  const base: PlaybackBarConfig = {
    preset: barMeta.id,
    ...barMeta.defaults,
  };

  if (preset === 'orbit-player') {
    return {
      ...base,
      widthPct: 64,
      heightPx: 54,
      artworkSize: 'md',
      progressStyle: 'glow',
      glowIntensity: 44,
    };
  }

  if (preset === 'floating-studio') {
    return {
      ...base,
      transparency: 30,
      glassIntensity: 84,
      cornerRadius: 24,
      widthPct: 68,
      heightPx: 58,
      buttonStyle: 'solid',
    };
  }

  return base;
}

export const CLOCK_FONT_STYLES: {
  id: ClockFontStyle;
  name: string;
  desc: string;
}[] = [
  {
    id: 'cinematic-thin',
    name: 'Cinematic Thin',
    desc: 'Tall, condensed architectural numerals',
  },
  {
    id: 'crystal-glass',
    name: 'Crystal Glass',
    desc: 'Translucent frosted digits with specular rim',
  },
  {
    id: 'neon-glow',
    name: 'Neon Glow',
    desc: 'Luminous atmospheric edge-lit lettering',
  },
  {
    id: 'digital-minimal',
    name: 'Digital Minimal',
    desc: 'Crisp monospaced tabular precision',
  },
  {
    id: 'bold-modern',
    name: 'Bold Modern',
    desc: 'Heavy contemporary geometric presence',
  },
  {
    id: 'classic-elegant',
    name: 'Classic Elegant',
    desc: 'Refined editorial serif numerals',
  },
];

export const CLOCK_SIZE_PRESET_PX: Record<ClockSizePreset, number> = {
  small: 58,
  medium: 82,
  large: 108,
  xlarge: 136,
};

export function createDefaultClockConfig(
  preset: LayoutPresetId = 'cinematic-minimal'
): ClockConfig {
  if (preset === 'aether' || preset === 'ultra-minimal') {
    return {
      visible: true,
      format: '12h',
      showSeconds: false,
      showDate: preset !== 'ultra-minimal',
      dateSize: 11,
      fontStyle: 'cinematic-thin',
      sizePreset: 'medium',
      fontSizePx: preset === 'ultra-minimal' ? 88 : 84,
      letterSpacingEm: 0.08,
      scaleX: 1,
      scaleY: 1,
      lineHeight: 0.94,
      colorSource: 'artwork',
      customColor: '#f5b266',
      gradientText: false,
      opacity: preset === 'ultra-minimal' ? 70 : 76,
      glassPanel: false,
      glassTransparency: 20,
      glowIntensity: preset === 'ultra-minimal' ? 18 : 24,
      shadowDepth: preset === 'ultra-minimal' ? 18 : 25,
      extrusion: 0,
      reflectionIntensity: 0,
      backdropContrast: 0,
    };
  }

  if (preset === 'nocturne') {
    return {
      visible: true,
      format: '24h',
      showSeconds: false,
      showDate: true,
      dateSize: 11,
      fontStyle: 'classic-elegant',
      sizePreset: 'medium',
      fontSizePx: 74,
      letterSpacingEm: 0.03,
      scaleX: 1,
      scaleY: 1,
      lineHeight: 0.88,
      colorSource: 'song',
      customColor: '#f5b266',
      gradientText: false,
      opacity: 88,
      glassPanel: false,
      glassTransparency: 22,
      glowIntensity: 32,
      shadowDepth: 65,
      extrusion: 0,
      reflectionIntensity: 0,
      backdropContrast: 0,
    };
  }

  const isCompactCorner =
    preset === 'orbit-player' || preset === 'floating-studio';
  return {
    visible: true,
    format: '12h',
    showSeconds: false,
    showDate: true,
    dateSize: isCompactCorner ? 11 : 12,
    fontStyle: 'cinematic-thin',
    sizePreset: isCompactCorner ? 'medium' : 'large',
    fontSizePx: isCompactCorner ? 76 : 104,
    letterSpacingEm: 0.02,
    scaleX: 1,
    scaleY: 1,
    lineHeight: 0.88,
    colorSource: 'song',
    customColor: '#f5b266',
    gradientText: false,
    opacity: 82,
    glassPanel: false,
    glassTransparency: 26,
    glowIntensity: 55,
    shadowDepth: 55,
    extrusion: 0,
    reflectionIntensity: 0,
    backdropContrast: 0,
  };
}

export function getModuleDefaultGeometry(
  preset: LayoutPresetId,
  moduleId: LayoutModuleId,
  isMobile = false
): PanelGeometry {
  if (isMobile) {
    return (
      MOBILE_DEFAULT_LAYOUT_GEOMETRIES[preset]?.[moduleId] ??
      MOBILE_DEFAULT_LAYOUT_GEOMETRIES['cinematic-minimal'][moduleId] ??
      DEFAULT_LAYOUT_GEOMETRIES[preset]?.[moduleId] ?? {
        xPct: 50,
        yPct: 50,
        wPct: 90,
        hPct: 28,
        visible: true,
      }
    );
  }
  return (
    DEFAULT_LAYOUT_GEOMETRIES[preset]?.[moduleId] ??
    DEFAULT_LAYOUT_GEOMETRIES['cinematic-minimal'][moduleId] ?? {
      xPct: 50,
      yPct: 50,
      wPct: 26,
      hPct: 24,
      visible: true,
    }
  );
}

export function createDefaultVisualizerConfig(
  preset: LayoutPresetId = 'cinematic-minimal'
): VisualizerConfig {
  const base: VisualizerConfig = {
    enabled: true,
    presentation: 'fullscreen',
    centeredSizePx: 380,
    centeredRadiusPx: 28,
    centeredGlassFrame: true,
    performanceProfile: 'balanced',
    intensity: 85,
    speed: 100,
    particleDensity: 65,
    waveSmoothness: 76,
    glowIntensity: 72,
    blurPx: 0,
    artworkColorAdaptation: true,
    edgeWavesVisible: true,
    edgeWaveIntensity: 72,
    reducedMotionMode: 'system',
  };

  if (preset === 'aether' || preset === 'ultra-minimal') {
    return {
      ...base,
      intensity: preset === 'ultra-minimal' ? 72 : 76,
      speed: preset === 'ultra-minimal' ? 82 : 88,
      particleDensity: preset === 'ultra-minimal' ? 38 : 45,
      waveSmoothness: 88,
      glowIntensity: preset === 'ultra-minimal' ? 48 : 56,
      blurPx: preset === 'ultra-minimal' ? 6 : 4,
      edgeWaveIntensity: preset === 'ultra-minimal' ? 42 : 54,
    };
  }

  if (preset === 'nocturne') {
    return {
      ...base,
      intensity: 82,
      speed: 82,
      particleDensity: 52,
      waveSmoothness: 84,
      glowIntensity: 64,
      centeredRadiusPx: 14,
      edgeWaveIntensity: 68,
    };
  }

  if (preset === 'orbit-player') {
    return {
      ...base,
      intensity: 88,
      speed: 105,
      particleDensity: 78,
      glowIntensity: 82,
      edgeWaveIntensity: 78,
    };
  }

  if (preset === 'music-hub') {
    return {
      ...base,
      intensity: 74,
      particleDensity: 48,
      blurPx: 6,
      edgeWaveIntensity: 58,
    };
  }

  return base;
}
