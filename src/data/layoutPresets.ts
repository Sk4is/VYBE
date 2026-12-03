import {
  ClockConfig,
  ClockFontStyle,
  ClockSizePreset,
  LayoutModuleId,
  LayoutPresetId,
  PanelGeometry,
} from '../types/music';

export interface LayoutPresetMeta {
  id: LayoutPresetId;
  name: string;
  subtitle: string;
  recommended?: boolean;
  legacy?: boolean;
  modules: LayoutModuleId[];
}

export const LAYOUT_PRESETS: LayoutPresetMeta[] = [
  {
    id: 'cinematic-minimal',
    name: 'Cinematic Minimal',
    subtitle:
      'Large top-center clock, full-viewport centered 3D carousel, translucent left queue, and slim bottom capsule.',
    recommended: true,
    modules: ['clock', 'carousel', 'queue', 'progress', 'controls'],
  },
  {
    id: 'orbit-player',
    name: 'Orbit Player',
    subtitle:
      'Circular central artwork with optional progress ring surrounded by interactive radial releases and floating queue.',
    modules: ['clock', 'orbit', 'queue', 'progress', 'controls'],
  },
  {
    id: 'floating-studio',
    name: 'Floating Studio',
    subtitle:
      'Spatial multi-panel studio combining clock, carousel, independent queue, now playing card, and live lyrics.',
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
    subtitle:
      'Music-first discovery console with floating source selector, album/track explorer, and compact playback bar.',
    modules: [
      'sourceSelector',
      'searchPanel',
      'queue',
      'nowPlaying',
      'progress',
      'controls',
    ],
  },
  {
    id: 'artist-studio',
    name: 'Artist Studio',
    subtitle:
      'Translucent artist profile, popular tracks, official discography releases, now playing card, and queue.',
    modules: [
      'artistInfo',
      'artistTracks',
      'artistReleases',
      'nowPlaying',
      'queue',
      'progress',
      'controls',
    ],
  },
  {
    id: 'legacy',
    name: 'VYBE Classic',
    subtitle: 'Original VYBE spatial layout preserved as a classic fallback.',
    legacy: true,
    modules: ['clock', 'carousel', 'queue', 'progress', 'controls'],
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
    maxW: 86,
    minH: 7,
    maxH: 15,
  },
  progress: {
    label: 'Progress Bar',
    resizable: true,
    minW: 28,
    maxW: 78,
    minH: 4,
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
  artistInfo: {
    label: 'Artist Profile',
    resizable: true,
    minW: 20,
    maxW: 38,
    minH: 24,
    maxH: 52,
  },
  artistTracks: {
    label: 'Popular Tracks',
    resizable: true,
    minW: 22,
    maxW: 42,
    minH: 26,
    maxH: 60,
  },
  artistReleases: {
    label: 'Albums & Releases',
    resizable: true,
    minW: 26,
    maxW: 60,
    minH: 24,
    maxH: 48,
  },
};

// Normalized positions: xPct & yPct represent the CENTER of each module in viewport % (0..100).
// Keeping center anchors preserves viewport-relative centering cleanly across screen sizes!
export const DEFAULT_LAYOUT_GEOMETRIES: Record<
  LayoutPresetId,
  Partial<Record<LayoutModuleId, PanelGeometry>>
> = {
  'cinematic-minimal': {
    clock: { xPct: 50, yPct: 18, wPct: 30, hPct: 16, visible: true },
    carousel: { xPct: 58.5, yPct: 52, wPct: 68, hPct: 40, visible: true },
    queue: { xPct: 11.5, yPct: 50, wPct: 19, hPct: 52, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 54, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 68, hPct: 8.5, visible: true },
  },
  'orbit-player': {
    clock: { xPct: 12, yPct: 17, wPct: 20, hPct: 14, visible: true },
    orbit: { xPct: 50, yPct: 47, wPct: 50, hPct: 64, visible: true },
    queue: { xPct: 88, yPct: 48, wPct: 20, hPct: 52, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 50, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 66, hPct: 8.5, visible: true },
  },
  'floating-studio': {
    clock: { xPct: 13.5, yPct: 16, wPct: 22, hPct: 15, visible: true },
    nowPlaying: { xPct: 13.5, yPct: 34, wPct: 22, hPct: 18, visible: true },
    queue: { xPct: 13.5, yPct: 62.5, wPct: 22, hPct: 35, visible: true },
    carousel: { xPct: 50, yPct: 46, wPct: 46, hPct: 44, visible: true },
    lyrics: { xPct: 86, yPct: 47, wPct: 24, hPct: 58, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 52, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 66, hPct: 8.5, visible: true },
  },
  'music-hub': {
    sourceSelector: { xPct: 13, yPct: 32, wPct: 21, hPct: 38, visible: true },
    nowPlaying: { xPct: 13, yPct: 65, wPct: 21, hPct: 22, visible: true },
    searchPanel: { xPct: 50, yPct: 46, wPct: 48, hPct: 64, visible: true },
    queue: { xPct: 86.5, yPct: 46, wPct: 22, hPct: 64, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 52, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 66, hPct: 8.5, visible: true },
  },
  'artist-studio': {
    artistInfo: { xPct: 14.5, yPct: 28, wPct: 24, hPct: 34, visible: true },
    nowPlaying: { xPct: 14.5, yPct: 60, wPct: 24, hPct: 22, visible: true },
    artistTracks: { xPct: 49, yPct: 29, wPct: 40, hPct: 36, visible: true },
    artistReleases: { xPct: 49, yPct: 64, wPct: 40, hPct: 30, visible: true },
    queue: { xPct: 85, yPct: 46, wPct: 24, hPct: 64, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 52, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 66, hPct: 8.5, visible: true },
  },
  legacy: {
    clock: { xPct: 50, yPct: 18, wPct: 28, hPct: 16, visible: true },
    carousel: { xPct: 58.5, yPct: 53, wPct: 66, hPct: 38, visible: true },
    queue: { xPct: 11.5, yPct: 50, wPct: 19, hPct: 54, visible: true },
    progress: { xPct: 50, yPct: 85.5, wPct: 54, hPct: 4.5, visible: true },
    controls: { xPct: 50, yPct: 92.5, wPct: 68, hPct: 8.5, visible: true },
  },
};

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
    backdropContrast: 24,
  };
}

export function getModuleDefaultGeometry(
  preset: LayoutPresetId,
  moduleId: LayoutModuleId
): PanelGeometry {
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
