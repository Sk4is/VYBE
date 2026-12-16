import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Hls from 'hls.js';
import {
  applyPaletteToCssVars,
  DEFAULT_OBSIDIAN_PALETTE,
  extractPaletteFromArtwork,
  lerpRgb,
} from '../services/colorEngine';
import { fetchLyricsForTrack } from '../services/lyricsService';
import {
  computeMobileStatusBarThemeColor,
  isMobileDeviceContext,
  MediaSessionDisallows,
  PlaybackSourceMode,
} from '../services/mediaSessionService';
import {
  exitNativeFullscreen,
  getFullscreenElement,
  requestImmersiveNativeFullscreen,
  shouldAutoExitFullscreen,
  supportsNativeFullscreen,
} from '../services/fullscreenService';
import {
  createAudioTrackerState,
  resetAudioTrackerState,
} from '../services/audioReactivityController';
import { useMobileMediaSession } from '../hooks/useMobileMediaSession';
import {
  enqueueSpotifyPlaybackQueue,
  fetchSpotifyArtistProfile,
  fetchSpotifyCarouselPool,
  fetchSpotifyDevices,
  fetchSpotifyDiscover,
  fetchSpotifyHome,
  fetchSpotifyPlayerState,
  fetchSpotifyRecentlyPlayed,
  fetchSpotifyRemoteQueue,
  fetchSpotifyStatusStrict,
  nextSpotifyRemote,
  pauseSpotifyRemote,
  playSpotifyOnDevice,
  previousSpotifyRemote,
  refreshSpotifySession,
  resumeSpotifyRemote,
  seekSpotifyRemote,
  setSpotifyConnectVolume,
  SpotifyServiceError,
  startSpotifyAuthPopup,
  transferSpotifyPlayback,
  normalizeSpotifyTier,
  setSpotifyClientCacheScope,
} from '../services/spotifyProvider';
import {
  buildUnifiedCarouselSelection,
  CarouselSourceBucket,
  DiscoveryAlbumCandidate,
  pickNextCarouselReserveCandidate,
  readRecentCarouselAlbumIds,
  recordShownCarouselAlbumIds,
} from '../services/carouselDiscovery';
import {
  probeDrmPlaybackCapabilities,
  SpotifySdkFailureCode,
  SpotifySdkStatus,
  SpotifyWebPlaybackController,
  SpotifyWebPlayerState,
} from '../services/spotifyWebPlayback';
import {
  clampQuickPreviewDurationSec,
  evaluateMainPlaybackAutoRestore,
  normalizeQuickPreviewStartMode,
  type MainPlaybackCurrentState,
  type MainPlaybackProviderKind,
  type MainPlaybackSnapshot,
} from '../utils/quickPreviewLogic';
import {
  appendManualQueue,
  computeDualQueueNextStep,
  computeDualQueuePrevManualStep,
  computePrevPlayableQueueIndex,
  insertManualPlayNextAfter,
  isNearEndPauseCandidate,
  moveManualQueueEntry,
  moveQueueTrack,
  removeManualQueueByUid,
  removeTrackFromQueueAt,
  resolveCurrentQueueIndex,
  resolvePlayTrackListSelection,
  shouldTriggerSdkTrackEnd,
} from '../utils/queueLogic';
import {
  clampVolume01,
  toPerceptualGain,
  toSpotifyConnectVolumePercent,
} from '../utils/volumeCurve';
import {
  ResponsiveViewportProfile,
  shouldOverlayQueue,
  useResponsiveViewport,
} from '../utils/responsiveLayout';
import { computeCanvasLyricsQueueGeometry } from '../utils/canvasLyricsLayout';
import {
  DEFAULT_PLAYLIST_SORT,
  loadAllPlaylistSortPreferences,
  PlaylistSortPreference,
  savePlaylistSortPreference,
} from '../utils/playlistSort';
import { translate } from '../i18n/translations';
import {
  classifyAuthSessionResponse,
  type StartupPhase,
} from '../utils/startupLifecycle';
import {
  createDefaultClockConfig,
  createDefaultPlaybackBarConfig,
  createDefaultVisualizerConfig,
  DEFAULT_LAYOUT_GEOMETRIES,
  getModuleDefaultGeometry,
  LAYOUT_PRESETS,
  MODULE_CONSTRAINTS,
  PLAYBACK_BAR_PRESETS,
} from '../data/layoutPresets';
import { clearAllPersistentCache } from '../services/persistentCache';
import {
  normalizeLyricStyleConfigMap,
  resolveSupportedLyricStyle,
  VALID_LYRIC_STYLE_SET,
} from '../services/kineticLyricsPresets';
import {
  AccountHydrationStatus,
  AccountSaveStatus,
  Album,
  AppLanguage,
  AppView,
  Artist,
  AudioBandLevels,
  BackgroundMode,
  CanvasBackgroundMode,
  CanvasLayout,
  CarouselDiscoveryMode,
  ClockConfig,
  ConnectedPlaybackDevice,
  DevicePlaybackState,
  HomeSurfaceMode,
  LayoutModuleId,
  LayoutPresetId,
  LeftPanelMode,
  LibraryPlaylistSortMode,
  LibraryTabId,
  LocalMigrationSummary,
  LocalStorageDiagnostics,
  LocalTracksLibraryResponse,
  LyricsCandidate,
  LyricsState,
  LyricStylePreset,
  ManualQueueItem,
  MobileCanvasLyricsConfig,
  MobileLyricsAnimationStyle,
  MobileLyricsEmphasis,
  MobileLyricsPosition,
  MobileLyricsSpacing,
  MobileLyricsSpeed,
  MoodAtmosphereOverride,
  MusicSourceFilter,
  PanelGeometry,
  PersistedPlaybackQueueState,
  PlaybackBarAccentSource,
  PlaybackBarArtworkSize,
  PlaybackBarButtonStyle,
  PlaybackBarConfig,
  PlaybackBarDensity,
  PlaybackBarInfoAlign,
  PlaybackBarPresetId,
  PlaybackBarProgressStyle,
  PlaybackBarSpacing,
  PlaybackBarTypography,
  PlaybackDevicePlatform,
  PlaybackOwnershipState,
  Playlist,
  PlaylistSortPrefsMap,
  PlaylistUsageRecord,
  PodcastEpisode,
  PodcastEpisodeProgress,
  PodcastExternalController,
  PodcastLibraryResponse,
  PodcastShowSummary,
  PodcastVideoResolutionResponse,
  PodcastVideoSource,
  QueueActionResult,
  QueueNotice,
  RepeatMode,
  ReplayRange,
  RGBTuple,
  SavedCustomLayout,
  SpotifyAdPlaybackState,
  SpotifyAlbumSummary,
  SpotifyCarouselPool,
  SpotifyConnectDevice,
  SpotifyDiscoverData,
  SpotifyHomeFeed,
  SpotifyPlaybackCompatibility,
  SpotifyStatusInfo,
  SpotifySubscriptionTier,
  ThemePalette,
  Track,
  TrackLyricsOverride,
  TrackMetadataOverride,
  UserAccountDataPayload,
  VideoDockCorner,
  VideoSizePreset,
  VideoWindowState,
  VisibilityMode,
  VisualMode,
  VisualStateSnapshot,
  VisualizerConfig,
  VisualizerPerformanceProfile,
  VisualizerPresentation,
  VisualizerReducedMotionMode,
  VybeSettings,
  VybeUserProfile,
  ComputedAlbumRanking,
  RankingAlbumCatalogEntry,
  RankingReviewRecord,
  RankingsPreferencesState,
  ShowcaseSpeed,
  TrackRatingHistoryEntry,
  TrackRatingRecord,
  VyboRankingsTarget,
} from '../types/music';
import {
  computeAlbumRankings,
  createDefaultRankingsPreferences,
  deduplicateTrackKeys,
  findTrackRatingInMap,
  resolveCanonicalAlbumKey,
  resolveCanonicalTrackIdentity,
  sanitizeRankingsPreferences,
} from '../utils/rankingsLogic';
import {
  deleteRankingReviewApi,
  deleteSongRatingApi,
  fetchRankingsBundle,
  RankingsApiError,
  saveRankingAlbumMetadataApi,
  saveRankingPreferencesApi,
  saveRankingReviewApi,
  saveSongRatingApi,
  type RankingsBundleResponse,
} from '../services/rankingsService';
import type { RankingsSharePayload } from '../components/rankings/RankingsShareModal';
import {
  clearPodcastHistoryApi,
  episodeToPlayableTrack,
  fetchPodcastLibraryApi,
  followPodcastApi,
  postPodcastHeartbeatApi,
  resolvePodcastEpisodeVideoApi,
  saveEpisodeProgressApi,
  savePodcastEpisodeApi,
  unfollowPodcastApi,
  unsavePodcastEpisodeApi,
} from '../services/podcastProvider';

const STORAGE_KEYS = {
  settings: 'vybe_settings_v1',
  favorites: 'vybe_favorites_v1',
  savedAlbums: 'vybe_saved_albums_v1',
  playlists: 'vybe_playlists_v1',
  trackCache: 'vybe_saved_tracks_v1',
  lyricsOverrides: 'vybe_lyrics_overrides_v1',
  metadataOverrides: 'vybe_metadata_overrides_v1',
  ambientDefaultMigration: 'vybe_ambient_default_v3',
  layoutCenterMigration: 'vybe_layout_center_migration_v1',
  spotifyOnlyMigration: 'vybe_spotify_only_migration_v1',
} as const;

const LEGACY_DEMO_TRACK_PREFIXES = [
  'trk-sol-',
  'trk-tid-',
  'trk-ver-',
  'trk-mos-',
  'trk-ecl-',
  'trk-chr-',
];
const LEGACY_DEMO_ALBUM_IDS = new Set([
  'album-solstice',
  'album-tidal',
  'album-vermilion',
  'album-moss',
  'album-eclipse',
  'album-chrome',
]);

const prefersReducedMotionOS = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const DEFAULT_VIDEO_WINDOW: VideoWindowState = {
  xPct: 3.5,
  yPct: 16,
  widthPx: 440,
  heightPx: 248,
  sizePreset: 'medium',
  dockCorner: 'free',
  minimized: false,
  hidden: false,
  hasCustomPosition: false,
  showSongInfo: true,
};

export const VIDEO_SIZE_PRESETS: Record<
  Exclude<VideoSizePreset, 'custom'>,
  { widthPx: number; heightPx: number }
> = {
  small: { widthPx: 320, heightPx: 180 },
  medium: { widthPx: 440, heightPx: 248 },
  large: { widthPx: 620, heightPx: 349 },
};

const LANG_PREF_KEY = 'vybe_lang_choice_v2';

export const DEFAULT_MOBILE_CANVAS_LYRICS: MobileCanvasLyricsConfig = {
  fontSizeScale: 116,
  lineSpacing: 'normal',
  animationStyle: 'smooth-flow',
  animationSpeed: 'normal',
  emphasis: 'balanced',
  position: 'center',
};

export function normalizeMobileCanvasLyricsConfig(
  raw?: Partial<MobileCanvasLyricsConfig> | null
): MobileCanvasLyricsConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MOBILE_CANVAS_LYRICS };
  }
  const fontSizeScale =
    typeof raw.fontSizeScale === 'number' && Number.isFinite(raw.fontSizeScale)
      ? Math.round(Math.max(85, Math.min(150, raw.fontSizeScale)))
      : DEFAULT_MOBILE_CANVAS_LYRICS.fontSizeScale;
  const lineSpacing: MobileLyricsSpacing =
    raw.lineSpacing === 'compact' ||
    raw.lineSpacing === 'spacious' ||
    raw.lineSpacing === 'normal'
      ? raw.lineSpacing
      : DEFAULT_MOBILE_CANVAS_LYRICS.lineSpacing;
  const animationStyle: MobileLyricsAnimationStyle =
    raw.animationStyle === 'smooth-flow' ||
    raw.animationStyle === 'soft-fade' ||
    raw.animationStyle === 'floating' ||
    raw.animationStyle === 'focus' ||
    raw.animationStyle === 'minimal'
      ? raw.animationStyle
      : DEFAULT_MOBILE_CANVAS_LYRICS.animationStyle;
  const animationSpeed: MobileLyricsSpeed =
    raw.animationSpeed === 'slow' ||
    raw.animationSpeed === 'fast' ||
    raw.animationSpeed === 'normal'
      ? raw.animationSpeed
      : DEFAULT_MOBILE_CANVAS_LYRICS.animationSpeed;
  const emphasis: MobileLyricsEmphasis =
    raw.emphasis === 'subtle' ||
    raw.emphasis === 'strong' ||
    raw.emphasis === 'balanced'
      ? raw.emphasis
      : DEFAULT_MOBILE_CANVAS_LYRICS.emphasis;
  const position: MobileLyricsPosition =
    raw.position === 'above-center' ||
    raw.position === 'below-center' ||
    raw.position === 'center'
      ? raw.position
      : DEFAULT_MOBILE_CANVAS_LYRICS.position;

  return {
    ...(raw as Record<string, unknown>),
    fontSizeScale,
    lineSpacing,
    animationStyle,
    animationSpeed,
    emphasis,
    position,
  } as MobileCanvasLyricsConfig;
}

const CURRENT_SETTINGS_SCHEMA_VERSION = 2;

const DEFAULT_SETTINGS: VybeSettings = {
  schemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
  language: 'es',
  visualMode: 'normal',
  canvasLayout: 'original',
  canvasBackgroundMode: 'spotify-canvas',
  canvasControlsAutoHide: true,
  backgroundMode: 'visualizer',
  visibilityMode: 'always',
  layoutPreset: 'cinematic-minimal',
  activeCustomLayoutId: null,
  customLayouts: [],
  snapToGrid: false,
  preventLayoutOverlap: false,
  layoutsByPreset: {},
  mobileLayoutsByPreset: {},
  clockByPreset: {},
  playbackBarByPreset: {},
  visualizer: createDefaultVisualizerConfig('cinematic-minimal'),
  visualizerByPreset: {},
  lyricsHiddenInLyricsMode: false,
  videoWindow: DEFAULT_VIDEO_WINDOW,
  activeMusicSource: 'spotify',
  leftPanelMode: 'queue',
  leftPanelCollapsed: false,
  orbitProgressRing: true,
  showClock: true,
  clockFormat: '12h',
  clockOpacity: 78,
  backgroundIntensity: 85,
  lyricsStyle: 'cinematic-3d',
  lyricStyleConfigs: {},
  lyricsFontSize: 'medium',
  lyricsCustomScale: 100,
  lyricsAnimationIntensity: 'medium',
  lyricsBackdropContrast: 'medium',
  lyricsInactiveOpacity: 42,
  reducedMotion: prefersReducedMotionOS(),
  volume: 0.75,
  carouselMode: 'personalized',
  carouselContentType: 'albums',
  carouselAutoRotate: true,
  libraryPlaylistSort: 'recently-played',
  repeatQueue: false,
  mobileLyricsOverlay: true,
  mobileNowPlayingMode: 'canvas',
  mobileCanvasLyrics: { ...DEFAULT_MOBILE_CANVAS_LYRICS },
  cinemaSubMode: 'canvas',
  cinemaShowLyrics: true,
  cinemaEffectIntensity: 78,
  cinemaBgDim: 38,
  cinemaLyricsSize: 'large',
  cinemaLyricsPosition: 'center',
  cinemaAutoHideDesktop: true,
  vyboVoiceEnabled: true,
  vyboVoiceAutoSpeak: false,
  vyboVoiceLang: 'auto',
  vyboVoiceName: 'Puck',
  vyboVoiceVolume: 0.9,
  vyboSfxEnabled: true,
  vyboSfxVolume: 0.45,
  vyboTutorialCompleted: false,
  vyboMicDeviceId: '',
  vyboHandsFreeEnabled: false,
  vyboHandsFreeConsentGranted: false,
  vyboMicMuted: false,
  vyboSilenceTimeoutMs: 1500,
  podcastPlaybackSpeed: 1,
  quickPreviewDurationSec: 0,
  quickPreviewStartMode: 'start',
};

const VALID_LAYOUT_PRESETS = new Set<LayoutPresetId>(
  LAYOUT_PRESETS.map((p) => p.id)
);
const VALID_BAR_PRESETS = new Set<PlaybackBarPresetId>(
  PLAYBACK_BAR_PRESETS.map((b) => b.id)
);

function normalizePlaybackBarConfig(
  preset: LayoutPresetId,
  raw?: Partial<PlaybackBarConfig> | null
): PlaybackBarConfig {
  const base = createDefaultPlaybackBarConfig(preset);
  if (!raw || typeof raw !== 'object') return base;

  const clampNum = (val: unknown, min: number, max: number, fb: number) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? val : fb;
    return Math.round(Math.max(min, Math.min(max, n)));
  };

  const barPreset: PlaybackBarPresetId =
    raw.preset && VALID_BAR_PRESETS.has(raw.preset) ? raw.preset : base.preset;
  const spacing: PlaybackBarSpacing =
    raw.spacing === 'compact' ||
    raw.spacing === 'balanced' ||
    raw.spacing === 'spacious'
      ? raw.spacing
      : base.spacing;
  const artworkSize: PlaybackBarArtworkSize =
    raw.artworkSize === 'sm' ||
    raw.artworkSize === 'md' ||
    raw.artworkSize === 'lg'
      ? raw.artworkSize
      : base.artworkSize;
  const infoAlign: PlaybackBarInfoAlign =
    raw.infoAlign === 'left' || raw.infoAlign === 'center'
      ? raw.infoAlign
      : base.infoAlign;
  const typography: PlaybackBarTypography =
    raw.typography === 'modern' ||
    raw.typography === 'editorial' ||
    raw.typography === 'mono'
      ? raw.typography
      : base.typography;
  const accentSource: PlaybackBarAccentSource =
    raw.accentSource === 'song' ||
    raw.accentSource === 'artwork' ||
    raw.accentSource === 'custom'
      ? raw.accentSource
      : base.accentSource;
  const progressStyle: PlaybackBarProgressStyle =
    raw.progressStyle === 'line' ||
    raw.progressStyle === 'glow' ||
    raw.progressStyle === 'segmented' ||
    raw.progressStyle === 'integrated'
      ? raw.progressStyle
      : base.progressStyle;
  const buttonStyle: PlaybackBarButtonStyle =
    raw.buttonStyle === 'soft' ||
    raw.buttonStyle === 'outlined' ||
    raw.buttonStyle === 'solid'
      ? raw.buttonStyle
      : base.buttonStyle;
  const density: PlaybackBarDensity =
    raw.density === 'compact' || raw.density === 'expanded'
      ? raw.density
      : base.density;
  const customAccentColor =
    typeof raw.customAccentColor === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(raw.customAccentColor.trim())
      ? raw.customAccentColor.trim()
      : base.customAccentColor;

  const rawRadius =
    typeof raw.cornerRadius === 'number' && Number.isFinite(raw.cornerRadius)
      ? raw.cornerRadius >= 100
        ? 999
        : Math.max(0, Math.min(36, Math.round(raw.cornerRadius)))
      : base.cornerRadius;

  return {
    ...(raw as Record<string, unknown>),
    preset: barPreset,
    transparency: clampNum(raw.transparency, 0, 100, base.transparency),
    glassIntensity: clampNum(raw.glassIntensity, 0, 100, base.glassIntensity),
    cornerRadius: rawRadius,
    widthPct: clampNum(raw.widthPct, 48, 94, base.widthPct),
    heightPx: clampNum(raw.heightPx, 44, 78, base.heightPx),
    spacing,
    artworkSize,
    infoAlign,
    typography,
    accentSource,
    customAccentColor,
    progressStyle,
    buttonStyle,
    shadowIntensity: clampNum(raw.shadowIntensity, 0, 100, base.shadowIntensity),
    glowIntensity: clampNum(raw.glowIntensity, 0, 100, base.glowIntensity),
    density,
  } as PlaybackBarConfig;
}

function normalizeVisualizerConfig(
  preset: LayoutPresetId,
  raw?: Partial<VisualizerConfig> | null
): VisualizerConfig {
  const base = createDefaultVisualizerConfig(preset);
  if (!raw || typeof raw !== 'object') return base;

  const clampNum = (val: unknown, min: number, max: number, fb: number) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? val : fb;
    return Math.round(Math.max(min, Math.min(max, n)));
  };

  const presentation: VisualizerPresentation =
    raw.presentation === 'centered' || raw.presentation === 'fullscreen'
      ? raw.presentation
      : base.presentation;

  const performanceProfile: VisualizerPerformanceProfile =
    raw.performanceProfile === 'performance' ||
    raw.performanceProfile === 'balanced' ||
    raw.performanceProfile === 'quality'
      ? raw.performanceProfile
      : base.performanceProfile;

  const reducedMotionMode: VisualizerReducedMotionMode =
    raw.reducedMotionMode === 'system' ||
    raw.reducedMotionMode === 'always' ||
    raw.reducedMotionMode === 'off'
      ? raw.reducedMotionMode
      : base.reducedMotionMode;

  return {
    ...(raw as Record<string, unknown>),
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    presentation,
    centeredSizePx: clampNum(raw.centeredSizePx, 240, 560, base.centeredSizePx),
    centeredRadiusPx: clampNum(raw.centeredRadiusPx, 0, 64, base.centeredRadiusPx),
    centeredGlassFrame:
      typeof raw.centeredGlassFrame === 'boolean'
        ? raw.centeredGlassFrame
        : base.centeredGlassFrame,
    performanceProfile,
    intensity: clampNum(raw.intensity, 0, 100, base.intensity),
    speed: clampNum(raw.speed, 15, 160, base.speed),
    particleDensity: clampNum(raw.particleDensity, 0, 100, base.particleDensity),
    waveSmoothness: clampNum(raw.waveSmoothness, 0, 100, base.waveSmoothness),
    glowIntensity: clampNum(raw.glowIntensity, 0, 100, base.glowIntensity),
    blurPx: clampNum(raw.blurPx, 0, 24, base.blurPx),
    artworkColorAdaptation:
      typeof raw.artworkColorAdaptation === 'boolean'
        ? raw.artworkColorAdaptation
        : base.artworkColorAdaptation,
    reducedMotionMode,
  } as VisualizerConfig;
}

function clampVideoWindow(
  raw?: Partial<VideoWindowState> | null
): VideoWindowState {
  const merged: VideoWindowState = {
    ...DEFAULT_VIDEO_WINDOW,
    ...(raw && typeof raw === 'object' ? raw : {}),
  };

  const validPreset: VideoSizePreset =
    merged.sizePreset === 'small' ||
    merged.sizePreset === 'medium' ||
    merged.sizePreset === 'large' ||
    merged.sizePreset === 'custom'
      ? merged.sizePreset
      : 'medium';

  const validDock: VideoDockCorner =
    merged.dockCorner === 'top-left' ||
    merged.dockCorner === 'top-right' ||
    merged.dockCorner === 'bottom-left' ||
    merged.dockCorner === 'bottom-right' ||
    merged.dockCorner === 'free'
      ? merged.dockCorner
      : 'free';

  const rawW = Number.isFinite(merged.widthPx) ? merged.widthPx : 440;
  const widthPx = Math.round(Math.max(240, Math.min(860, rawW)));
  const rawH = Number.isFinite(merged.heightPx)
    ? merged.heightPx
    : Math.round((widthPx * 9) / 16);
  const heightPx = Math.round(Math.max(135, Math.min(540, rawH)));

  const vw =
    typeof window !== 'undefined' ? Math.max(480, window.innerWidth) : 1280;
  const vh =
    typeof window !== 'undefined' ? Math.max(480, window.innerHeight) : 800;

  const winWidthPct = (widthPx / vw) * 100;
  const maxXPct = Math.max(1.5, 98.5 - winWidthPct);
  const xPct = Number(
    Math.max(
      1.5,
      Math.min(maxXPct, Number.isFinite(merged.xPct) ? merged.xPct : 3.5)
    ).toFixed(2)
  );

  const totalHeightPx = merged.minimized
    ? 44
    : heightPx + (merged.showSongInfo ? 72 : 36);
  const winHeightPct = (totalHeightPx / vh) * 100;
  const minYPct = Math.max(7.5, (64 / vh) * 100);
  const maxYPct = Math.max(minYPct, Math.min(82, 86 - winHeightPct));
  const yPct = Number(
    Math.max(
      minYPct,
      Math.min(maxYPct, Number.isFinite(merged.yPct) ? merged.yPct : 16)
    ).toFixed(2)
  );

  return {
    ...(raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}),
    xPct,
    yPct,
    widthPx,
    heightPx,
    sizePreset: validPreset,
    dockCorner: validDock,
    minimized: Boolean(merged.minimized),
    hidden: Boolean(merged.hidden),
    hasCustomPosition: Boolean(merged.hasCustomPosition),
    showSongInfo: merged.showSongInfo !== false,
  } as VideoWindowState;
}

function clampGeometry(
  moduleId: LayoutModuleId,
  geom: PanelGeometry,
  isMobile = false
): PanelGeometry {
  const c = MODULE_CONSTRAINTS[moduleId];
  const rawW = Number.isFinite(geom.wPct) ? (geom.wPct as number) : isMobile ? 90 : 26;
  const rawH = Number.isFinite(geom.hPct) ? (geom.hPct as number) : 24;
  const minW = isMobile ? Math.min(c.minW, 44) : c.minW;
  const maxW = isMobile ? 98 : c.maxW;
  const minH = isMobile ? Math.min(c.minH, 10) : c.minH;
  const maxH = isMobile ? Math.max(c.maxH, 68) : c.maxH;
  const wPct = Math.max(minW, Math.min(maxW, rawW));
  const hPct = Math.max(minH, Math.min(maxH, rawH));
  const halfW = wPct / 2;
  const halfH = hPct / 2;
  const rawX = Number.isFinite(geom.xPct) ? geom.xPct : 50;
  const rawY = Number.isFinite(geom.yPct) ? geom.yPct : 50;
  const xPct = Math.max(halfW + 0.5, Math.min(99.5 - halfW, rawX));
  const yPct = Math.max(halfH + 6.5, Math.min(99.2 - halfH, rawY));
  return {
    ...(geom as unknown as Record<string, unknown>),
    xPct: Number(xPct.toFixed(2)),
    yPct: Number(yPct.toFixed(2)),
    wPct: Number(wPct.toFixed(2)),
    hPct: Number(hPct.toFixed(2)),
    visible: geom.visible !== false,
  } as PanelGeometry;
}

function normalizeModuleGeometryMap(
  rawMap: unknown,
  isMobile: boolean
): Partial<Record<LayoutModuleId, PanelGeometry>> {
  const safeModMap: Partial<Record<LayoutModuleId, PanelGeometry>> = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return safeModMap;
  }
  for (const [modKey, geom] of Object.entries(rawMap)) {
    if (!geom || typeof geom !== 'object' || Array.isArray(geom)) continue;
    const g = geom as Record<string, unknown>;
    if (
      modKey in MODULE_CONSTRAINTS &&
      typeof g.xPct === 'number' &&
      typeof g.yPct === 'number'
    ) {
      safeModMap[modKey as LayoutModuleId] = clampGeometry(
        modKey as LayoutModuleId,
        g as unknown as PanelGeometry,
        isMobile
      );
    } else {
      // Preserve unknown future module entries without stripping
      (safeModMap as Record<string, unknown>)[modKey] = geom;
    }
  }
  return safeModMap;
}

function normalizeSavedCustomLayouts(rawList: unknown): SavedCustomLayout[] {
  if (!Array.isArray(rawList)) return [];
  const out: SavedCustomLayout[] = [];
  const seenIds = new Set<string>();
  const now = Date.now();
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : '';
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    const rawBase = typeof raw.basePreset === 'string' ? raw.basePreset : '';
    const basePreset: LayoutPresetId = VALID_LAYOUT_PRESETS.has(
      rawBase as LayoutPresetId
    )
      ? (rawBase as LayoutPresetId)
      : 'cinematic-minimal';

    const layouts = normalizeModuleGeometryMap(raw.layouts, false);
    const mobileLayouts = raw.mobileLayouts
      ? normalizeModuleGeometryMap(raw.mobileLayouts, true)
      : undefined;

    const clockConfig =
      raw.clockConfig && typeof raw.clockConfig === 'object'
        ? {
            ...createDefaultClockConfig(basePreset),
            ...(raw.clockConfig as Partial<ClockConfig>),
          }
        : undefined;
    const playbackBarConfig =
      raw.playbackBarConfig && typeof raw.playbackBarConfig === 'object'
        ? normalizePlaybackBarConfig(
            basePreset,
            raw.playbackBarConfig as Partial<PlaybackBarConfig>
          )
        : undefined;
    const visualizerConfig =
      raw.visualizerConfig && typeof raw.visualizerConfig === 'object'
        ? normalizeVisualizerConfig(
            basePreset,
            raw.visualizerConfig as Partial<VisualizerConfig>
          )
        : undefined;

    out.push({
      ...raw,
      id,
      name,
      basePreset,
      layouts,
      ...(mobileLayouts ? { mobileLayouts } : {}),
      ...(clockConfig ? { clockConfig } : {}),
      ...(playbackBarConfig ? { playbackBarConfig } : {}),
      ...(visualizerConfig ? { visualizerConfig } : {}),
      ...(typeof raw.snapToGrid === 'boolean' ? { snapToGrid: raw.snapToGrid } : {}),
      ...(typeof raw.preventLayoutOverlap === 'boolean'
        ? { preventLayoutOverlap: raw.preventLayoutOverlap }
        : {}),
      createdAt:
        typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
          ? raw.createdAt
          : now,
      updatedAt:
        typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
          ? raw.updatedAt
          : now,
    } as SavedCustomLayout);
    if (out.length >= 50) break;
  }
  return out;
}

function readPreferredLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANG_PREF_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'es';
}

function savePreferredLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(LANG_PREF_KEY, lang);
  } catch {
    // Ignore storage access errors
  }
}

export function normalizeVybeSettings(
  parsedRaw?: Partial<VybeSettings> | null
): VybeSettings {
  try {
    if (!parsedRaw || typeof parsedRaw !== 'object') {
      return { ...DEFAULT_SETTINGS, language: readPreferredLanguage() };
    }
    const parsed = parsedRaw as Partial<VybeSettings> & {
      visibilityMode?: string;
      activeMusicSource?: string;
    };
    let visibilityMode: VisibilityMode = DEFAULT_SETTINGS.visibilityMode;
    if (
      parsed.visibilityMode === 'always' ||
      parsed.visibilityMode === 'auto-3s' ||
      parsed.visibilityMode === 'auto-5s' ||
      parsed.visibilityMode === 'auto-10s' ||
      parsed.visibilityMode === 'auto-15s' ||
      parsed.visibilityMode === 'manual-immersive'
    ) {
      visibilityMode = parsed.visibilityMode;
    } else if (parsed.visibilityMode === 'auto-hide') {
      visibilityMode = 'auto-5s';
    }

    const backgroundMode: BackgroundMode =
      parsed.backgroundMode === 'video'
        ? 'video'
        : parsed.backgroundMode === 'static-artwork'
          ? 'static-artwork'
          : 'visualizer';

    const validLyricsStyle: LyricStylePreset = resolveSupportedLyricStyle(
      parsed.lyricsStyle,
      DEFAULT_SETTINGS.lyricsStyle
    );

    const normalizedLyricStyleConfigs = normalizeLyricStyleConfigMap(
      parsed.lyricStyleConfigs
    );

    const validFontSize =
      parsed.lyricsFontSize === 'small' ||
      parsed.lyricsFontSize === 'medium' ||
      parsed.lyricsFontSize === 'large' ||
      parsed.lyricsFontSize === 'xlarge' ||
      parsed.lyricsFontSize === 'custom'
        ? parsed.lyricsFontSize
        : DEFAULT_SETTINGS.lyricsFontSize;

    const validCustomScale =
      typeof parsed.lyricsCustomScale === 'number' &&
      Number.isFinite(parsed.lyricsCustomScale)
        ? Math.round(Math.max(75, Math.min(160, parsed.lyricsCustomScale)))
        : DEFAULT_SETTINGS.lyricsCustomScale ?? 100;

    const validAnimInt =
      parsed.lyricsAnimationIntensity === 'low' ||
      parsed.lyricsAnimationIntensity === 'medium' ||
      parsed.lyricsAnimationIntensity === 'high'
        ? parsed.lyricsAnimationIntensity
        : DEFAULT_SETTINGS.lyricsAnimationIntensity;

    const validContrast =
      parsed.lyricsBackdropContrast === 'low' ||
      parsed.lyricsBackdropContrast === 'medium' ||
      parsed.lyricsBackdropContrast === 'high'
        ? parsed.lyricsBackdropContrast
        : DEFAULT_SETTINGS.lyricsBackdropContrast;

    const rawLayoutPreset = parsed.layoutPreset as string | undefined;
    const validPreset: LayoutPresetId =
      rawLayoutPreset === 'artist-studio' || rawLayoutPreset === 'legacy'
        ? 'cinematic-minimal'
        : rawLayoutPreset &&
            VALID_LAYOUT_PRESETS.has(rawLayoutPreset as LayoutPresetId)
          ? (rawLayoutPreset as LayoutPresetId)
          : DEFAULT_SETTINGS.layoutPreset;

    const validMusicSource: MusicSourceFilter =
      parsed.activeMusicSource === 'local'
        ? 'local'
        : parsed.activeMusicSource === 'all'
          ? 'all'
          : 'spotify';

    const layoutsByPreset: VybeSettings['layoutsByPreset'] = {};
    if (parsed.layoutsByPreset && typeof parsed.layoutsByPreset === 'object') {
      for (const [presetKey, modMap] of Object.entries(parsed.layoutsByPreset)) {
        if (!modMap || typeof modMap !== 'object') continue;
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId)) {
          // Preserve unknown preset layouts across updates
          (layoutsByPreset as Record<string, unknown>)[presetKey] = modMap;
          continue;
        }
        layoutsByPreset[presetKey as LayoutPresetId] = normalizeModuleGeometryMap(
          modMap,
          false
        );
      }
    }

    const mobileLayoutsByPreset: NonNullable<VybeSettings['mobileLayoutsByPreset']> = {};
    if (parsed.mobileLayoutsByPreset && typeof parsed.mobileLayoutsByPreset === 'object') {
      for (const [presetKey, modMap] of Object.entries(parsed.mobileLayoutsByPreset)) {
        if (!modMap || typeof modMap !== 'object') continue;
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId)) {
          (mobileLayoutsByPreset as Record<string, unknown>)[presetKey] = modMap;
          continue;
        }
        mobileLayoutsByPreset[presetKey as LayoutPresetId] =
          normalizeModuleGeometryMap(modMap, true);
      }
    }

    const clockByPreset: VybeSettings['clockByPreset'] = {};
    if (parsed.clockByPreset && typeof parsed.clockByPreset === 'object') {
      for (const [presetKey, cfg] of Object.entries(parsed.clockByPreset)) {
        if (!cfg || typeof cfg !== 'object') continue;
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId)) {
          (clockByPreset as Record<string, unknown>)[presetKey] = cfg;
          continue;
        }
        const base = createDefaultClockConfig(presetKey as LayoutPresetId);
        clockByPreset[presetKey as LayoutPresetId] = {
          ...base,
          ...cfg,
        };
      }
    }

    const playbackBarByPreset: VybeSettings['playbackBarByPreset'] = {};
    if (
      parsed.playbackBarByPreset &&
      typeof parsed.playbackBarByPreset === 'object'
    ) {
      for (const [presetKey, barCfg] of Object.entries(
        parsed.playbackBarByPreset
      )) {
        if (!barCfg || typeof barCfg !== 'object') continue;
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId)) {
          (playbackBarByPreset as Record<string, unknown>)[presetKey] = barCfg;
          continue;
        }
        playbackBarByPreset[presetKey as LayoutPresetId] =
          normalizePlaybackBarConfig(presetKey as LayoutPresetId, barCfg);
      }
    }

    const visualizerByPreset: VybeSettings['visualizerByPreset'] = {};
    if (
      parsed.visualizerByPreset &&
      typeof parsed.visualizerByPreset === 'object'
    ) {
      for (const [presetKey, visCfg] of Object.entries(
        parsed.visualizerByPreset
      )) {
        if (!visCfg || typeof visCfg !== 'object') continue;
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId)) {
          (visualizerByPreset as Record<string, unknown>)[presetKey] = visCfg;
          continue;
        }
        visualizerByPreset[presetKey as LayoutPresetId] =
          normalizeVisualizerConfig(presetKey as LayoutPresetId, visCfg);
      }
    }

    const legacyVisualizerSeed: Partial<VisualizerConfig> = {
      ...(parsed.visualizer && typeof parsed.visualizer === 'object'
        ? parsed.visualizer
        : {}),
      ...(typeof parsed.backgroundIntensity === 'number' && !parsed.visualizer
        ? { intensity: parsed.backgroundIntensity }
        : {}),
    };

    const normalizedActiveVis =
      visualizerByPreset[validPreset] ??
      normalizeVisualizerConfig(validPreset, legacyVisualizerSeed);

    const validLeftPanelMode: LeftPanelMode =
      parsed.leftPanelMode === 'album' ||
      parsed.leftPanelMode === 'artist' ||
      parsed.leftPanelMode === 'playlist' ||
      parsed.leftPanelMode === 'queue'
        ? parsed.leftPanelMode
        : DEFAULT_SETTINGS.leftPanelMode;

    const validLanguage: AppLanguage =
      parsed.language === 'en'
        ? 'en'
        : parsed.language === 'es'
          ? 'es'
          : readPreferredLanguage();

    const validCanvasLayout: CanvasLayout =
      parsed.canvasLayout === 'lateral' ||
      parsed.canvasLayout === 'diffuse' ||
      parsed.canvasLayout === 'stage' ||
      parsed.canvasLayout === 'fullscreen' ||
      parsed.canvasLayout === 'original'
        ? parsed.canvasLayout
        : 'original';

    const validCanvasBackgroundMode: CanvasBackgroundMode =
      parsed.canvasBackgroundMode === 'reactive' ? 'reactive' : 'spotify-canvas';

    const validCarouselMode: CarouselDiscoveryMode =
      parsed.carouselMode === 'library' ||
      parsed.carouselMode === 'discover' ||
      parsed.carouselMode === 'random'
        ? parsed.carouselMode
        : 'personalized';

    const validCarouselContentType =
      parsed.carouselContentType === 'songs' ? 'songs' : 'albums';

    const validLibraryPlaylistSort: LibraryPlaylistSortMode =
      parsed.libraryPlaylistSort === 'most-played' ||
      parsed.libraryPlaylistSort === 'alphabetical' ||
      parsed.libraryPlaylistSort === 'recently-added' ||
      parsed.libraryPlaylistSort === 'recently-played'
        ? parsed.libraryPlaylistSort
        : 'recently-played';

    const customLayouts = normalizeSavedCustomLayouts(parsed.customLayouts);
    const activeCustomLayoutId =
      typeof parsed.activeCustomLayoutId === 'string' &&
      customLayouts.some((l) => l.id === parsed.activeCustomLayoutId)
        ? parsed.activeCustomLayoutId
        : null;

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      schemaVersion:
        typeof parsed.schemaVersion === 'number' &&
        Number.isFinite(parsed.schemaVersion)
          ? Math.max(CURRENT_SETTINGS_SCHEMA_VERSION, parsed.schemaVersion)
          : CURRENT_SETTINGS_SCHEMA_VERSION,
      language: validLanguage,
      canvasLayout: validCanvasLayout,
      canvasBackgroundMode: validCanvasBackgroundMode,
      canvasControlsAutoHide:
        typeof parsed.canvasControlsAutoHide === 'boolean'
          ? parsed.canvasControlsAutoHide
          : DEFAULT_SETTINGS.canvasControlsAutoHide,
      visibilityMode,
      backgroundMode,
      layoutPreset: validPreset,
      activeCustomLayoutId,
      customLayouts,
      snapToGrid:
        typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : false,
      preventLayoutOverlap:
        typeof parsed.preventLayoutOverlap === 'boolean'
          ? parsed.preventLayoutOverlap
          : false,
      layoutsByPreset,
      mobileLayoutsByPreset,
      clockByPreset,
      playbackBarByPreset,
      visualizer: normalizedActiveVis,
      visualizerByPreset,
      lyricsHiddenInLyricsMode:
        typeof parsed.lyricsHiddenInLyricsMode === 'boolean'
          ? parsed.lyricsHiddenInLyricsMode
          : DEFAULT_SETTINGS.lyricsHiddenInLyricsMode,
      videoWindow: clampVideoWindow(parsed.videoWindow),
      activeMusicSource: validMusicSource,
      leftPanelMode: validLeftPanelMode,
      leftPanelCollapsed:
        typeof parsed.leftPanelCollapsed === 'boolean'
          ? parsed.leftPanelCollapsed
          : DEFAULT_SETTINGS.leftPanelCollapsed,
      orbitProgressRing:
        typeof parsed.orbitProgressRing === 'boolean'
          ? parsed.orbitProgressRing
          : DEFAULT_SETTINGS.orbitProgressRing,
      lyricsStyle: validLyricsStyle,
      lyricStyleConfigs: normalizedLyricStyleConfigs,
      lyricsFontSize: validFontSize,
      lyricsCustomScale: validCustomScale,
      lyricsAnimationIntensity: validAnimInt,
      lyricsBackdropContrast: validContrast,
      backgroundIntensity: normalizedActiveVis.intensity,
      carouselMode: validCarouselMode,
      carouselContentType: validCarouselContentType,
      carouselAutoRotate:
        typeof parsed.carouselAutoRotate === 'boolean'
          ? parsed.carouselAutoRotate
          : DEFAULT_SETTINGS.carouselAutoRotate,
      libraryPlaylistSort: validLibraryPlaylistSort,
      repeatQueue:
        typeof parsed.repeatQueue === 'boolean'
          ? parsed.repeatQueue
          : Boolean(DEFAULT_SETTINGS.repeatQueue),
      mobileLyricsOverlay:
        typeof parsed.mobileLyricsOverlay === 'boolean'
          ? parsed.mobileLyricsOverlay
          : true,
      mobileNowPlayingMode:
        parsed.mobileNowPlayingMode === 'lyrics-only' ? 'lyrics-only' : 'canvas',
      mobileCanvasLyrics: normalizeMobileCanvasLyricsConfig(
        parsed.mobileCanvasLyrics
      ),
      cinemaSubMode:
        parsed.cinemaSubMode === 'ambient' || parsed.cinemaSubMode === 'lyrics'
          ? parsed.cinemaSubMode
          : 'canvas',
      cinemaShowLyrics:
        typeof parsed.cinemaShowLyrics === 'boolean'
          ? parsed.cinemaShowLyrics
          : true,
      cinemaEffectIntensity:
        typeof parsed.cinemaEffectIntensity === 'number' &&
        Number.isFinite(parsed.cinemaEffectIntensity)
          ? Math.round(Math.max(0, Math.min(100, parsed.cinemaEffectIntensity)))
          : 78,
      cinemaBgDim:
        typeof parsed.cinemaBgDim === 'number' &&
        Number.isFinite(parsed.cinemaBgDim)
          ? Math.round(Math.max(0, Math.min(85, parsed.cinemaBgDim)))
          : 38,
      cinemaLyricsSize:
        parsed.cinemaLyricsSize === 'medium' || parsed.cinemaLyricsSize === 'xlarge'
          ? parsed.cinemaLyricsSize
          : 'large',
      cinemaLyricsPosition:
        parsed.cinemaLyricsPosition === 'upper' || parsed.cinemaLyricsPosition === 'lower'
          ? parsed.cinemaLyricsPosition
          : 'center',
      cinemaAutoHideDesktop:
        typeof parsed.cinemaAutoHideDesktop === 'boolean'
          ? parsed.cinemaAutoHideDesktop
          : true,
      vyboVoiceEnabled:
        typeof parsed.vyboVoiceEnabled === 'boolean'
          ? parsed.vyboVoiceEnabled
          : true,
      vyboVoiceAutoSpeak:
        typeof parsed.vyboVoiceAutoSpeak === 'boolean'
          ? parsed.vyboVoiceAutoSpeak
          : false,
      vyboVoiceLang:
        parsed.vyboVoiceLang === 'es' || parsed.vyboVoiceLang === 'en'
          ? parsed.vyboVoiceLang
          : 'auto',
      vyboVoiceName:
        typeof parsed.vyboVoiceName === 'string' && parsed.vyboVoiceName.trim()
          ? parsed.vyboVoiceName.trim().slice(0, 32)
          : 'Puck',
      vyboVoiceVolume:
        typeof parsed.vyboVoiceVolume === 'number' &&
        Number.isFinite(parsed.vyboVoiceVolume)
          ? Math.max(0.1, Math.min(1, Number(parsed.vyboVoiceVolume.toFixed(2))))
          : 0.9,
      vyboSfxEnabled:
        typeof parsed.vyboSfxEnabled === 'boolean'
          ? parsed.vyboSfxEnabled
          : true,
      vyboSfxVolume:
        typeof parsed.vyboSfxVolume === 'number' &&
        Number.isFinite(parsed.vyboSfxVolume)
          ? Math.max(0, Math.min(1, Number(parsed.vyboSfxVolume.toFixed(2))))
          : 0.45,
      vyboTutorialCompleted:
        typeof parsed.vyboTutorialCompleted === 'boolean'
          ? parsed.vyboTutorialCompleted
          : false,
      vyboMicDeviceId:
        typeof parsed.vyboMicDeviceId === 'string'
          ? parsed.vyboMicDeviceId.trim().slice(0, 256)
          : '',
      vyboHandsFreeEnabled:
        typeof parsed.vyboHandsFreeEnabled === 'boolean'
          ? parsed.vyboHandsFreeEnabled
          : false,
      vyboHandsFreeConsentGranted:
        typeof parsed.vyboHandsFreeConsentGranted === 'boolean'
          ? parsed.vyboHandsFreeConsentGranted
          : false,
      vyboMicMuted:
        typeof parsed.vyboMicMuted === 'boolean' ? parsed.vyboMicMuted : false,
      vyboSilenceTimeoutMs:
        typeof parsed.vyboSilenceTimeoutMs === 'number' &&
        Number.isFinite(parsed.vyboSilenceTimeoutMs)
          ? Math.round(Math.max(800, Math.min(3000, parsed.vyboSilenceTimeoutMs)))
          : 1500,
      podcastPlaybackSpeed:
        typeof parsed.podcastPlaybackSpeed === 'number' &&
        Number.isFinite(parsed.podcastPlaybackSpeed)
          ? Number(
              Math.max(0.75, Math.min(2, parsed.podcastPlaybackSpeed)).toFixed(2)
            )
          : 1,
      quickPreviewDurationSec: clampQuickPreviewDurationSec(
        parsed.quickPreviewDurationSec
      ),
      quickPreviewStartMode: normalizeQuickPreviewStartMode(
        parsed.quickPreviewStartMode
      ),
    };
  } catch {
    return { ...DEFAULT_SETTINGS, language: readPreferredLanguage() };
  }
}

function readUserScopedStorage<T>(
  userId: string,
  suffix: string,
  fallback: T
): T {
  return readStorage<T>(`vybe_u_${userId}_${suffix}`, fallback);
}

function writeUserScopedStorage(userId: string, suffix: string, value: unknown): void {
  try {
    localStorage.setItem(`vybe_u_${userId}_${suffix}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function readLegacyMigrationBundle(): {
  summary: LocalMigrationSummary;
  payload: UserAccountDataPayload;
} | null {
  try {
    const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
    const favs = readStorage<string[]>(STORAGE_KEYS.favorites, []).filter(
      (id) => !isLegacyDemoOrYouTubeId(id)
    );
    const savedAlbs = readStorage<string[]>(STORAGE_KEYS.savedAlbums, []).filter(
      (id) => !LEGACY_DEMO_ALBUM_IDS.has(id)
    );
    const playlists = readStorage<Playlist[]>(STORAGE_KEYS.playlists, []).filter(
      (pl) => pl && pl.id !== 'pl-late-night' && pl.id !== 'pl-daylight'
    );
    const lyricsOverrides = readStorage<Record<string, TrackLyricsOverride>>(
      STORAGE_KEYS.lyricsOverrides,
      {}
    );
    const metadataOverrides = readStorage<Record<string, TrackMetadataOverride>>(
      STORAGE_KEYS.metadataOverrides,
      {}
    );
    const trackCache = readStorage<Record<string, Track>>(
      STORAGE_KEYS.trackCache,
      {}
    );
    const parsedSettings = rawSettings
      ? (JSON.parse(rawSettings) as VybeSettings)
      : undefined;

    const hasCustomSettings = Boolean(rawSettings);
    if (
      playlists.length === 0 &&
      favs.length === 0 &&
      savedAlbs.length === 0 &&
      !hasCustomSettings
    ) {
      return null;
    }

    return {
      summary: {
        playlistsCount: playlists.length,
        favoritesCount: favs.length,
        savedAlbumsCount: savedAlbs.length,
        hasCustomSettings,
      },
      payload: {
        settings: parsedSettings,
        favorites: favs,
        savedAlbums: savedAlbs,
        playlists,
        lyricsOverrides,
        metadataOverrides,
        trackCache,
      },
    };
  } catch {
    return null;
  }
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isLegacyDemoOrYouTubeId(id: string): boolean {
  if (!id) return false;
  if (id.startsWith('yt-')) return true;
  return LEGACY_DEMO_TRACK_PREFIXES.some((p) => id.startsWith(p));
}

function runOneTimeSpotifyMigration() {
  try {
    if (localStorage.getItem(STORAGE_KEYS.spotifyOnlyMigration)) return;
    const rawTrackMap = readStorage<Record<string, Track & { sourceType?: string }>>(
      STORAGE_KEYS.trackCache,
      {}
    );
    const cleanedMap: Record<string, Track> = {};
    for (const [id, tr] of Object.entries(rawTrackMap)) {
      if (tr && tr.sourceType === 'spotify') {
        cleanedMap[id] = tr as Track;
      }
    }
    localStorage.setItem(STORAGE_KEYS.trackCache, JSON.stringify(cleanedMap));

    const favs = readStorage<string[]>(STORAGE_KEYS.favorites, []).filter(
      (id) => !isLegacyDemoOrYouTubeId(id)
    );
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favs));

    const savedAlbs = readStorage<string[]>(STORAGE_KEYS.savedAlbums, []).filter(
      (id) => !LEGACY_DEMO_ALBUM_IDS.has(id)
    );
    localStorage.setItem(STORAGE_KEYS.savedAlbums, JSON.stringify(savedAlbs));

    const rawPlaylists = readStorage<Playlist[]>(STORAGE_KEYS.playlists, []);
    const cleanedPlaylists = rawPlaylists
      .filter((pl) => pl.id !== 'pl-late-night' && pl.id !== 'pl-daylight')
      .map((pl) => ({
        ...pl,
        trackIds: (pl.trackIds || []).filter((id) => !isLegacyDemoOrYouTubeId(id)),
      }));
    localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(cleanedPlaylists));
    localStorage.setItem(STORAGE_KEYS.spotifyOnlyMigration, '1');
  } catch {
    // Ignore storage access errors
  }
}

export interface CarouselEntry {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  kind: 'spotify-album' | 'spotify-song' | 'track-fallback';
  spotifyAlbum?: SpotifyAlbumSummary;
  track?: Track;
  isCurrentRelease?: boolean;
  bucket?: CarouselSourceBucket;
}

interface HistoryEntry {
  view: AppView;
  albumId: string | null;
  artistId: string | null;
  artistName: string | null;
  playlistId: string | null;
  podcastId: string | null;
  podcastFeedUrl: string | null;
}

export interface PlaylistContextRef {
  kind: 'local' | 'spotify';
  id: string;
  title?: string;
}

function getOrCreateClientDeviceIdentity(): {
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackDevicePlatform;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceId: 'vybe-ssr',
      deviceLabel: 'Desktop browser',
      platform: 'desktop',
    };
  }
  const ua = navigator.userAgent || '';
  const platform: PlaybackDevicePlatform = /iPad|Tablet/i.test(ua)
    ? 'tablet'
    : /Mobi|Android|iPhone|iPod/i.test(ua) ||
        (window.innerWidth <= 820 && 'ontouchstart' in window)
      ? 'mobile'
      : 'desktop';

  let osLabel = 'Browser';
  if (/iPhone/i.test(ua)) osLabel = 'iPhone';
  else if (/iPad/i.test(ua)) osLabel = 'iPad';
  else if (/Android/i.test(ua)) osLabel = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) osLabel = 'Mac';
  else if (/Windows/i.test(ua)) osLabel = 'Windows';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';

  let browserLabel = 'Web';
  if (/Edg\//i.test(ua)) browserLabel = 'Edge';
  else if (/Chrome|CriOS/i.test(ua)) browserLabel = 'Chrome';
  else if (/Firefox|FxiOS/i.test(ua)) browserLabel = 'Firefox';
  else if (/Safari/i.test(ua)) browserLabel = 'Safari';

  const deviceLabel = `${osLabel} · ${browserLabel}`;
  let deviceId = '';
  try {
    deviceId = window.sessionStorage.getItem('vybe_playback_device_id') || '';
    if (!deviceId) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      deviceId = `${platform}-${rand}`;
      window.sessionStorage.setItem('vybe_playback_device_id', deviceId);
    }
  } catch {
    deviceId = `${platform}-${Math.random().toString(36).slice(2, 10)}`;
  }

  return { deviceId, deviceLabel, platform };
}

interface VybeContextValue {
  // Catalog & Spotify Discovery
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  localAudioTracks: Track[];
  carouselEntries: CarouselEntry[];
  carouselPoolLoading: boolean;
  carouselPoolError: string | null;
  refreshCarouselDiscovery: () => void;
  notifyCarouselInteraction: (hoveringOrTouching?: boolean) => void;
  artistReleasesLoading: boolean;
  homeFeed: SpotifyHomeFeed | null;
  homeFeedLoading: boolean;
  homeFeedError: string | null;
  refreshHomeFeed: (force?: boolean) => Promise<void>;
  discoverData: SpotifyDiscoverData | null;
  discoverLoading: boolean;
  discoverError: string | null;
  refreshDiscover: (force?: boolean) => Promise<void>;
  recentlyPlayedHistory: Track[];
  recentlyPlayedLoading: boolean;
  recentlyPlayedError: string | null;
  recentlyPlayedNeedsScope: boolean;
  recentlyPlayedLastSyncedAt: number | null;
  refreshRecentlyPlayed: (force?: boolean) => Promise<void>;
  homeSurfaceMode: HomeSurfaceMode;
  setHomeSurfaceMode: (mode: HomeSurfaceMode) => void;
  spotifyStatus: SpotifyStatusInfo | null;
  spotifyTier: SpotifySubscriptionTier;
  isSpotifyPremium: boolean;
  isSpotifyFree: boolean;
  adState: SpotifyAdPlaybackState;
  spotifySdkStatus: SpotifySdkStatus;
  spotifySdkReady: boolean;
  spotifyCompatibility: SpotifyPlaybackCompatibility;
  refreshSpotifyCompatibility: () => Promise<SpotifyPlaybackCompatibility>;
  spotifyDevices: SpotifyConnectDevice[];
  activeConnectDevice: SpotifyConnectDevice | null;
  spotifyDevicesLoading: boolean;
  selectedConnectDeviceId: string | null;
  setSelectedConnectDeviceId: (deviceId: string | null) => void;
  refreshSpotifyDevices: () => Promise<SpotifyConnectDevice[]>;
  transferToConnectDevice: (deviceId: string, play?: boolean) => Promise<boolean>;
  playOnConnectDevice: (track: Track, deviceId?: string | null) => Promise<boolean>;
  refreshSpotifyStatus: () => Promise<void>;
  switchSpotifyAccount: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    message: string;
  }>;
  registerTracks: (newTracks: Track[], overwrite?: boolean) => void;
  getTrackById: (id: string) => Track | undefined;

  // Playback state
  currentTrack: Track | null;
  currentAlbum: Album | null;
  manualQueue: ManualQueueItem[];
  activeManualUid: string | null;
  queue: string[];
  queueIndex: number;
  queueContextLabel: string | null;
  spotifyRemoteQueue: Track[];
  queueNotice: QueueNotice | null;
  dismissQueueNotice: () => void;
  showQueueNotice: (type: QueueNotice['type'], text: string) => void;
  refreshSpotifyRemoteQueue: () => Promise<void>;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  repeatQueue: boolean;
  isMuted: boolean;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;
  shouldOverlayQueuePanel: boolean;
  isCompactQueueOpen: boolean;
  setIsCompactQueueOpen: (open: boolean) => void;
  responsiveProfile: ResponsiveViewportProfile;
  playbackError: string | null;
  clearPlaybackError: () => void;
  awaitPlaybackOutcome: (
    expectedTrackId?: string,
    timeoutMs?: number
  ) => Promise<{ ok: boolean; error?: string | null }>;
  playbackOwnership: PlaybackOwnershipState;
  devicePlaybackState: DevicePlaybackState;
  takeOverPlaybackHere: () => Promise<boolean>;
  releasePlaybackOwnership: () => void;
  shareModalTrack: Track | null;
  shareModalCanvasUrl: string | null;
  openShareTrack: (track: Track, canvasVideoUrl?: string | null) => void;
  closeShareModal: () => void;

  // Playback actions
  togglePlay: () => void;
  playTrack: (
    trackId: string,
    newQueue?: string[],
    trackObj?: Track,
    explicitQueueIndex?: number,
    contextLabel?: string | null
  ) => void;
  playTrackList: (
    tracks: Track[],
    startIndex?: number,
    shuffleOrder?: boolean,
    contextLabel?: string | null
  ) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  playQueueIndex: (index: number) => void;
  playManualQueueItem: (uid: string) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleRepeatQueue: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  playNext: (trackId: string, trackObj?: Track) => Promise<QueueActionResult>;
  addToQueue: (trackId: string, trackObj?: Track) => Promise<QueueActionResult>;
  addTracksToQueue: (tracks: Track[]) => Promise<QueueActionResult>;
  removeManualQueueItem: (uid: string) => boolean;
  moveManualQueueItem: (fromIndex: number, toIndex: number) => void;
  clearManualQueue: () => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue: () => void;
  shuffleQueueTracks: () => void;
  enqueueOnSpotifyDevice: (track: Track) => Promise<boolean>;

  // Lyrics, Manual Selection, Offset & Metadata Overrides
  lyricsState: LyricsState;
  lyricsOffset: number;
  setLyricsOffset: (offsetSec: number) => void;
  adjustLyricsOffset: (deltaSec: number) => void;
  selectManualLyricsCandidate: (candidate: LyricsCandidate) => void;
  clearManualLyricsSelection: () => void;
  updateTrackMetadataOverride: (
    trackId: string,
    override: TrackMetadataOverride
  ) => void;

  // Real Web Audio Analyser reader, smooth playback timing snapshot & authorized local media loader
  readAudioBands: () => AudioBandLevels;
  getPlaybackTimingSnapshot: () => {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    trackSeed: string;
    lastUpdatedPerfMs: number;
    sourceType: 'spotify' | 'local' | 'podcast' | 'none';
  };
  subscribePlaybackTiming: (listener: () => void) => () => void;
  audioAnalyserAvailable: boolean;
  playLocalAudioFile: (file: File) => void;
  playLocalMediaFile: (file: File) => void;
  registerLocalVideoElement: (el: HTMLVideoElement | null) => void;
  localLibraryQuota: {
    usedBytes: number;
    quotaBytes: number;
    maxFileBytes: number;
    storage: LocalStorageDiagnostics | null;
  };
  localTracksLoading: boolean;
  refreshLocalTracks: () => Promise<Track[]>;
  uploadLocalAudioTrack: (
    file: File,
    onProgress?: (pct: number) => void,
    abortSignal?: AbortSignal,
    options?: { replaceTrackId?: string }
  ) => Promise<{
    ok: boolean;
    track?: Track;
    duplicate?: boolean;
    repaired?: boolean;
    errorCode?: string;
    missingEnvVars?: string[];
    error?: string;
  }>;
  updateLocalTrackMetadata: (
    trackId: string,
    patch: {
      title?: string;
      artistName?: string;
      albumTitle?: string;
      releaseYear?: number | null;
      trackNumber?: number | null;
      genre?: string;
      notes?: string;
      spotifyArtistId?: string | null;
      spotifyArtistName?: string | null;
      spotifyArtistImageUrl?: string | null;
    }
  ) => Promise<{ ok: boolean; track?: Track; error?: string }>;
  uploadLocalTrackArtwork: (
    trackId: string,
    blob: Blob
  ) => Promise<{ ok: boolean; track?: Track; error?: string }>;
  deleteLocalTrackArtwork: (
    trackId: string
  ) => Promise<{ ok: boolean; track?: Track; error?: string }>;
  deleteLocalTrack: (
    trackId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  editingLocalTrack: Track | null;
  openLocalTrackEditor: (track: Track | null) => void;

  // Carousel selection
  carouselIndex: number;
  setCarouselIndex: (index: number) => void;

  // Library & Playlists
  favorites: string[];
  savedAlbums: string[];
  playlists: Playlist[];
  playlistUsage: Record<string, PlaylistUsageRecord>;
  playlistSortPrefs: PlaylistSortPrefsMap;
  getPlaylistSortPreference: (playlistId?: string | null) => PlaylistSortPreference;
  setPlaylistSortPreference: (
    playlistId: string,
    pref: PlaylistSortPreference
  ) => void;
  recordPlaylistPlay: (playlistId: string, kind: 'local' | 'spotify') => void;
  lastPlaylistContext: PlaylistContextRef | null;
  setLastPlaylistContext: (ctx: PlaylistContextRef | null) => void;
  isFavoriteTrack: (trackId: string) => boolean;
  toggleFavoriteTrack: (trackId: string, trackObj?: Track) => void;
  isAlbumSaved: (albumId: string) => boolean;
  toggleSaveAlbum: (albumId: string) => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrack?: Track | string,
    customArtwork?: string | null
  ) => Playlist;
  updatePlaylistDetails: (
    playlistId: string,
    patch: {
      name?: string;
      description?: string;
      customArtwork?: string | null;
    }
  ) => void;
  renamePlaylist: (
    playlistId: string,
    name: string,
    description?: string
  ) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (
    playlistId: string,
    trackId: string,
    trackObj?: Track
  ) => void;
  addTracksToPlaylist: (
    playlistId: string,
    items: Array<Track | string>
  ) => number;
  removeTrackFromPlaylist: (playlistId: string, index: number) => void;
  movePlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  applyServerPlaylistSync: (sync: {
    playlists: Playlist[];
    trackCache?: Record<string, Track>;
    stateVersion?: number;
  }) => void;

  // Podcasts Library & Playback
  podcastLibrary: PodcastLibraryResponse;
  podcastLibraryLoading: boolean;
  refreshPodcastLibrary: (
    targetUserId?: string
  ) => Promise<PodcastLibraryResponse | null>;
  followPodcastShow: (podcast: PodcastShowSummary) => Promise<boolean>;
  unfollowPodcastShow: (podcastId: string) => Promise<boolean>;
  isPodcastFollowed: (podcastId: string) => boolean;
  savePodcastEpisodeAction: (
    episode: PodcastEpisode,
    podcast?: PodcastShowSummary | null
  ) => Promise<boolean>;
  unsavePodcastEpisodeAction: (episodeId: string) => Promise<boolean>;
  isEpisodeSaved: (episodeId: string) => boolean;
  getEpisodeProgress: (episodeId: string) => PodcastEpisodeProgress | null;
  playPodcastEpisode: (
    episode: PodcastEpisode,
    queueEpisodes?: PodcastEpisode[],
    resumeFromSaved?: boolean,
    options?: { startInVideo?: boolean }
  ) => Promise<void>;
  skipForwardSec: (sec?: number) => void;
  skipBackwardSec: (sec?: number) => void;
  podcastPlaybackSpeed: number;
  setPodcastPlaybackSpeed: (speed: number) => void;
  clearPodcastHistory: () => Promise<boolean>;
  podcastMediaMode: 'audio' | 'video';
  setPodcastMediaMode: (
    mode: 'audio' | 'video',
    options?: { autoPlay?: boolean }
  ) => void;
  podcastVideoCompact: boolean;
  setPodcastVideoCompact: (compact: boolean) => void;
  podcastVideoResolution: PodcastVideoResolutionResponse | null;
  podcastVideoCache: Record<string, PodcastVideoResolutionResponse>;
  podcastVideoResolving: boolean;
  podcastVideoError: string | null;
  availablePodcastVideoSources: PodcastVideoSource[];
  activePodcastVideoSource: PodcastVideoSource | null;
  selectedPodcastVideoSourceId: string | null;
  resolveVideoForCurrentPodcast: (
    trackOverride?: Track,
    options?: { forceRefresh?: boolean }
  ) => Promise<PodcastVideoResolutionResponse | null>;
  probePodcastEpisodeVideo: (
    episode: PodcastEpisode
  ) => Promise<PodcastVideoResolutionResponse | null>;
  selectPodcastVideoSource: (sourceId: string) => void;
  registerPodcastVideoElement: (el: HTMLVideoElement | null) => void;
  registerPodcastExternalController: (
    ctrl: PodcastExternalController | null
  ) => void;
  reportExternalPodcastPlaybackState: (update: {
    trackId: string;
    isPlaying?: boolean;
    currentTime?: number;
    duration?: number;
    ended?: boolean;
    errorMessage?: string | null;
  }) => void;

  // Personal Music Rankings
  songRatingsMap: Record<string, TrackRatingRecord>;
  songRatingsList: TrackRatingRecord[];
  rankingAlbumCatalogMap: Record<string, RankingAlbumCatalogEntry>;
  computedAlbums: {
    allAlbums: ComputedAlbumRanking[];
    eligibleAlbums: ComputedAlbumRanking[];
    byAlbumKey: Record<string, ComputedAlbumRanking>;
  };
  rankingPreferences: RankingsPreferencesState;
  rankingsLoading: boolean;
  rankingsHydrated: boolean;
  rankingsSaving: boolean;
  rankingsSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  rankingsError: string | null;
  ratingModalTarget: {
    track: Track;
    albumContext?: {
      albumId?: string;
      spotifyAlbumId?: string;
      title?: string;
      artistId?: string;
      artistName?: string;
      artwork?: string;
      releaseDate?: string;
      totalTracks?: number;
      trackKeys?: string[];
    };
    onAfterSave?: (savedRating: TrackRatingRecord) => void;
    onAfterDelete?: () => void;
  } | null;
  refreshRankings: (options?: {
    userId?: string;
    background?: boolean;
  }) => Promise<RankingsBundleResponse | null>;
  retryLastRankingsMutation: () => Promise<{ ok: boolean; error?: string }>;
  clearRankingsSaveFeedback: () => void;
  getTrackRating: (
    trackOrKey: Track | string | null | undefined
  ) => TrackRatingRecord | null;
  getAlbumRatingSummary: (
    albumIdOrKey: string | null | undefined
  ) => ComputedAlbumRanking | null;
  saveTrackRating: (
    track: Track,
    score: number,
    albumContext?: {
      albumId?: string;
      spotifyAlbumId?: string;
      title?: string;
      artistId?: string;
      artistName?: string;
      artwork?: string;
      releaseDate?: string;
      totalTracks?: number;
      trackKeys?: string[];
    }
  ) => Promise<{ ok: boolean; rating?: TrackRatingRecord; error?: string }>;
  deleteTrackRating: (
    trackOrKey: Track | string
  ) => Promise<{ ok: boolean; error?: string }>;
  registerRankingAlbumMetadata: (album: {
    albumId: string;
    spotifyAlbumId?: string | null;
    title: string;
    artistId?: string;
    artistName: string;
    artwork?: string;
    releaseDate?: string;
    totalTracks: number;
    trackKeys: string[];
  }) => Promise<void>;
  updateRankingPreferences: (
    patch: Partial<RankingsPreferencesState>
  ) => Promise<void>;
  openRatingModal: (
    track: Track,
    options?: {
      albumContext?: {
        albumId?: string;
        spotifyAlbumId?: string;
        title?: string;
        artistId?: string;
        artistName?: string;
        artwork?: string;
        releaseDate?: string;
        totalTracks?: number;
        trackKeys?: string[];
      };
      onAfterSave?: (savedRating: TrackRatingRecord) => void;
      onAfterDelete?: () => void;
    }
  ) => void;
  closeRatingModal: () => void;
  ratingHistory: TrackRatingHistoryEntry[];
  rankingReviewsMap: Record<string, RankingReviewRecord>;
  getRankingReview: (
    entityType: 'song' | 'album',
    canonicalEntityKey: string | null | undefined
  ) => RankingReviewRecord | null;
  saveRankingReview: (params: {
    entityType: 'song' | 'album';
    canonicalEntityKey: string;
    title: string;
    artistName: string;
    artwork?: string;
    shortReview: string;
    longNotes?: string;
    favoriteMoments?: string;
  }) => Promise<{ ok: boolean; review?: RankingReviewRecord; error?: string }>;
  deleteRankingReview: (
    entityType: 'song' | 'album',
    canonicalEntityKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  showcaseTarget: {
    album: ComputedAlbumRanking;
    fullTracks?: Track[];
    initialSpeed?: ShowcaseSpeed;
  } | null;
  openShowcase: (
    album: ComputedAlbumRanking,
    options?: { fullTracks?: Track[]; initialSpeed?: ShowcaseSpeed }
  ) => void;
  closeShowcase: () => void;
  rankingsSharePayload: RankingsSharePayload | null;
  openRankingsShare: (payload: RankingsSharePayload) => void;
  closeRankingsShare: () => void;
  quickPreviewBridge: {
    getMasterVolumeGain: () => number;
    setQuickPreviewActive: (active: boolean) => void;
    pauseMainForPreview: () => Promise<MainPlaybackSnapshot>;
    restoreMainFromPreview: (
      snapshot: MainPlaybackSnapshot | null
    ) => Promise<boolean>;
  };

  // Navigation
  activeView: AppView;
  selectedAlbumId: string | null;
  selectedArtistId: string | null;
  selectedArtistName: string | null;
  selectedPlaylistId: string | null;
  selectedPodcastId: string | null;
  selectedPodcastFeedUrl: string | null;
  libraryTab: LibraryTabId;
  setLibraryTab: (tab: LibraryTabId) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  podcastSearchQuery: string;
  setPodcastSearchQuery: (q: string) => void;
  requestedPodcastSection: 'following' | 'saved' | 'discover' | null;
  setRequestedPodcastSection: (
    sec: 'following' | 'saved' | 'discover' | null
  ) => void;
  canGoBack: boolean;
  goBack: () => void;
  navigateTo: (
    view: AppView,
    params?: {
      albumId?: string;
      artistId?: string;
      artistName?: string;
      playlistId?: string;
      podcastId?: string;
      podcastFeedUrl?: string;
      libraryTab?: LibraryTabId;
    }
  ) => void;

  // Settings & Theme
  settings: VybeSettings;
  committedSettings: VybeSettings;
  updateSettings: (patch: Partial<VybeSettings>) => void;
  setSettingsPreview: (preview: VybeSettings | null) => void;
  replaceSettings: (next: VybeSettings) => void;
  commitUserSettingsNow: (
    next: VybeSettings
  ) => Promise<{ ok: boolean; error?: string }>;
  resetAllSettings: () => void;
  setVisualMode: (mode: VisualMode, patch?: Partial<VybeSettings>) => void;
  getVisualStateSnapshot: () => VisualStateSnapshot;
  setCanvasBackgroundMode: (mode: CanvasBackgroundMode) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setVisibilityMode: (mode: VisibilityMode) => void;
  activePalette: ThemePalette;
  activeMoodAtmosphere: MoodAtmosphereOverride | null;
  setActiveMoodAtmosphere: (mood: MoodAtmosphereOverride | null) => void;
  openMoodInCinema: (
    mood: MoodAtmosphereOverride,
    tracks?: Track[],
    contextLabel?: string
  ) => void;
  activeRoomId: string | null;
  setActiveRoomId: (roomId: string | null) => void;
  pendingRoomInviteCode: string | null;
  clearPendingRoomInvite: () => void;
  requestedReplayRange: ReplayRange | null;
  setRequestedReplayRange: (range: ReplayRange | null) => void;
  requestedReplayCategory: 'music' | 'podcasts' | null;
  setRequestedReplayCategory: (cat: 'music' | 'podcasts' | null) => void;
  requestedRankingsTarget: VyboRankingsTarget | null;
  setRequestedRankingsTarget: (target: VyboRankingsTarget | null) => void;
  isMobileViewport: boolean;
  isMobileNowPlayingOpen: boolean;
  setIsMobileNowPlayingOpen: (open: boolean) => void;
  openMobileNowPlaying: () => void;
  closeMobileNowPlaying: () => void;
  isCanvasVideoCoveringStage: boolean;
  setIsCanvasVideoCoveringStage: (covering: boolean) => void;

  // Unsaved Settings Navigation Guard
  settingsDirty: boolean;
  setSettingsDirty: (dirty: boolean) => void;
  registerSettingsGuard: (
    guard: {
      isDirty: () => boolean;
      save: () => Promise<{ ok: boolean; error?: string }>;
      discard: () => void;
    } | null
  ) => void;
  requestSettingsExitGuard: (onProceed: () => void) => boolean;
  pendingUnsavedExit: boolean;
  unsavedSaveBusy: boolean;
  unsavedSaveError: string | null;
  resolveUnsavedSettings: (
    action: 'save' | 'discard' | 'cancel'
  ) => Promise<void>;

  // Modular Interface Presets, Live Previews, Drag-and-Drop Editor, Clock & Playback Bar Customization
  isEditingLayout: boolean;
  setIsEditingLayout: (editing: boolean) => void;
  selectedLayoutModule: LayoutModuleId | null;
  setSelectedLayoutModule: (mod: LayoutModuleId | null) => void;
  snapToGrid: boolean;
  setSnapToGrid: (snap: boolean) => void;
  preventLayoutOverlap: boolean;
  setPreventLayoutOverlap: (prevent: boolean) => void;
  setLayoutPreset: (preset: LayoutPresetId) => void;
  previewLayoutPreset: LayoutPresetId | null;
  effectiveLayoutPreset: LayoutPresetId;
  setPreviewLayoutPreset: (preset: LayoutPresetId | null) => void;
  applyPreviewLayoutPreset: () => void;
  cancelPreviewLayoutPreset: () => void;
  getModuleGeometry: (moduleId: LayoutModuleId) => PanelGeometry;
  updateModuleGeometry: (
    moduleId: LayoutModuleId,
    patch: Partial<PanelGeometry>
  ) => void;
  resetSelectedModule: () => void;
  resetCurrentLayout: () => void;
  resetAllLayouts: () => void;
  customLayouts: SavedCustomLayout[];
  activeCustomLayoutId: string | null;
  saveCustomLayout: (
    name: string,
    options?: { overwriteId?: string | null; sourceSettings?: VybeSettings }
  ) => Promise<{ ok: boolean; layout?: SavedCustomLayout; error?: string }>;
  applyCustomLayout: (
    layoutId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  renameCustomLayout: (
    layoutId: string,
    newName: string
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteCustomLayout: (
    layoutId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  activeClockConfig: ClockConfig;
  updateClockConfig: (patch: Partial<ClockConfig>) => void;
  resetClockForPreset: () => void;
  activePlaybackBarConfig: PlaybackBarConfig;
  updatePlaybackBarConfig: (patch: Partial<PlaybackBarConfig>) => void;
  resetPlaybackBarForPreset: () => void;
  activeVisualizerConfig: VisualizerConfig;
  updateVisualizerConfig: (patch: Partial<VisualizerConfig>) => void;
  resetVisualizerForPreset: () => void;

  // Floating Video Window
  updateVideoWindow: (patch: Partial<VideoWindowState>) => void;
  resetVideoWindow: () => void;
  toggleVideoWindowHidden: (hidden?: boolean) => void;
  toggleVideoWindowMinimized: (minimized?: boolean) => void;

  // Interface Visibility & VYBO TopBar Launcher Bridge
  isUiHidden: boolean;
  isImmersivePlayerView: boolean;
  isFullscreenActive: boolean;
  isNativeFullscreen: boolean;
  supportsImmersiveFullscreen: boolean;
  autoHideDelayMs: number;
  revealControls: () => void;
  hideControlsManually: () => void;
  toggleUiHidden: () => void;
  enterImmersiveFullscreen: () => Promise<boolean>;
  exitImmersiveFullscreen: () => Promise<void>;
  toggleImmersiveFullscreen: () => Promise<void>;
  setMenuInteracting: (interacting: boolean) => void;
  vyboOpen: boolean;
  setVyboOpenState: (open: boolean) => void;
  vyboOpenRequestSeq: number;
  requestOpenVybo: () => void;
  registerVyboLauncherNode: (
    slot: 'desktop' | 'mobile',
    el: HTMLButtonElement | null
  ) => void;
  getVyboLauncherRect: () => DOMRect | null;

  // Multi-User Account, Session & Migration
  user: VybeUserProfile | null;
  authLoading: boolean;
  startupPhase: StartupPhase;
  startupError: string | null;
  retryStartupBootstrap: () => void;
  dismissStartupErrorToGuest: () => void;
  accountHydrationStatus: AccountHydrationStatus;
  accountHydrationError: string | null;
  retryAccountHydration: () => Promise<void>;
  accountSaveStatus: AccountSaveStatus;
  accountSaveError: string | null;
  flushUserDataNow: () => Promise<{ ok: boolean; error?: string }>;
  authModalOpen: 'login' | 'signup' | 'forgot' | null;
  setAuthModalOpen: (mode: 'login' | 'signup' | 'forgot' | null) => void;
  accountModalOpen: boolean;
  setAccountModalOpen: (open: boolean) => void;
  pendingRecoveryKey: string | null;
  dismissPendingRecoveryKey: () => void;
  pendingGoogleLink: { email: string; claimCode: string } | null;
  dismissPendingGoogleLink: () => void;
  pendingLocalMigration: LocalMigrationSummary | null;
  importLocalDataToAccount: () => Promise<boolean>;
  dismissLocalMigration: () => void;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{
    ok: boolean;
    error?: string;
    needsPasswordLink?: boolean;
    linkEmail?: string;
    claimCode?: string;
  }>;
  completeGoogleAccountLink: (
    claimCode: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  register: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; recoveryKey?: string; error?: string }>;
  logout: () => Promise<void>;
  forgotPassword: (email: string) => Promise<{
    ok: boolean;
    emailConfigured?: boolean;
    canResetWithRecoveryKey?: boolean;
    message?: string;
    error?: string;
  }>;
  resetPassword: (params: {
    email?: string;
    recoveryKey?: string;
    resetToken?: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; recoveryKey?: string; error?: string }>;
  updateProfile: (patch: {
    displayName?: string;
    email?: string;
    avatarColor?: string;
    currentPassword?: string;
    newPassword?: string;
    regenerateRecoveryKey?: boolean;
  }) => Promise<{ ok: boolean; recoveryKey?: string; error?: string }>;
  uploadAvatar: (blob: Blob) => Promise<{ ok: boolean; error?: string }>;
  deleteAvatar: () => Promise<{ ok: boolean; error?: string }>;
  exportAccountData: () => Promise<boolean>;
  deleteAccount: (
    password: string,
    confirmEmail?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const VybeContext = createContext<VybeContextValue | null>(null);

export function VybeProvider({ children }: { children: React.ReactNode }) {
  useMemo(() => {
    runOneTimeSpotifyMigration();
    return true;
  }, []);

  const [user, setUser] = useState<VybeUserProfile | null>(null);
  const userRef = useRef<VybeUserProfile | null>(null);
  userRef.current = user;
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [startupPhase, setStartupPhase] = useState<StartupPhase>('initializing');
  const [startupError, setStartupError] = useState<string | null>(null);
  const startupCompletedRef = useRef<boolean>(false);
  const retryStartupRef = useRef<(() => void) | null>(null);
  const retryStartupBootstrap = useCallback(() => {
    retryStartupRef.current?.();
  }, []);
  const dismissStartupErrorToGuest = useCallback(() => {
    startupCompletedRef.current = true;
    setStartupError(null);
    setStartupPhase('ready');
    setAuthLoading(false);
  }, []);
  const [accountHydrationStatus, setAccountHydrationStatus] =
    useState<AccountHydrationStatus>('AUTHENTICATING');
  const accountHydrationStatusRef =
    useRef<AccountHydrationStatus>('AUTHENTICATING');
  accountHydrationStatusRef.current = accountHydrationStatus;
  const [accountHydrationError, setAccountHydrationError] = useState<string | null>(
    null
  );
  const [accountSaveStatus, setAccountSaveStatus] =
    useState<AccountSaveStatus>('idle');
  const [accountSaveError, setAccountSaveError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<
    'login' | 'signup' | 'forgot' | null
  >(null);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(null);
  const [pendingGoogleLink, setPendingGoogleLink] = useState<{
    email: string;
    claimCode: string;
  } | null>(null);
  const [pendingLocalMigration, setPendingLocalMigration] =
    useState<LocalMigrationSummary | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);

  const [vyboOpen, setVyboOpenState] = useState<boolean>(false);
  const [vyboOpenRequestSeq, setVyboOpenRequestSeq] = useState<number>(0);
  const vyboLauncherNodesRef = useRef<{
    desktop: HTMLButtonElement | null;
    mobile: HTMLButtonElement | null;
  }>({ desktop: null, mobile: null });

  const registerVyboLauncherNode = useCallback(
    (slot: 'desktop' | 'mobile', el: HTMLButtonElement | null) => {
      vyboLauncherNodesRef.current[slot] = el;
    },
    []
  );

  const getVyboLauncherRect = useCallback((): DOMRect | null => {
    const candidates = [
      vyboLauncherNodesRef.current.desktop,
      vyboLauncherNodesRef.current.mobile,
    ];
    for (const el of candidates) {
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return rect;
      }
    }
    return null;
  }, []);

  const requestOpenVybo = useCallback(() => {
    setVyboOpenRequestSeq((n) => n + 1);
  }, []);

  const [settings, setSettings] = useState<VybeSettings>(() => ({
    ...DEFAULT_SETTINGS,
    language: readPreferredLanguage(),
  }));
  const [previewSettings, setPreviewSettings] = useState<VybeSettings | null>(
    null
  );
  const effectiveSettings = previewSettings ?? settings;
  const [favorites, setFavorites] = useState<string[]>([]);
  const [savedAlbums, setSavedAlbums] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistUsage, setPlaylistUsage] = useState<
    Record<string, PlaylistUsageRecord>
  >({});
  const [playlistSortPrefs, setPlaylistSortPrefs] = useState<PlaylistSortPrefsMap>(
    () => loadAllPlaylistSortPreferences()
  );
  const [shareModalTrack, setShareModalTrack] = useState<Track | null>(null);
  const [shareModalCanvasUrl, setShareModalCanvasUrl] = useState<string | null>(
    null
  );
  const openShareTrack = useCallback(
    (track: Track, canvasVideoUrl?: string | null) => {
      setShareModalTrack(track);
      setShareModalCanvasUrl(canvasVideoUrl ?? null);
    },
    []
  );
  const closeShareModal = useCallback(() => {
    setShareModalTrack(null);
    setShareModalCanvasUrl(null);
  }, []);
  const [savedTrackMap, setSavedTrackMap] = useState<Record<string, Track>>({});
  const [lyricsOverrides, setLyricsOverrides] = useState<
    Record<string, TrackLyricsOverride>
  >({});
  const [metadataOverrides, setMetadataOverrides] = useState<
    Record<string, TrackMetadataOverride>
  >({});

  // Spotify status, subscription tier, live ad playback, SDK, DRM Compatibility, Connect devices
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatusInfo | null>(
    null
  );
  const EMPTY_AD_STATE: SpotifyAdPlaybackState = useMemo(
    () => ({
      active: false,
      source: 'none',
      label: '',
      isPlaying: false,
      progressSec: 0,
      durationSec: 0,
      canPause: false,
      canSeek: false,
      canSkip: false,
    }),
    []
  );
  const [adState, setAdState] = useState<SpotifyAdPlaybackState>(EMPTY_AD_STATE);
  const adStateRef = useRef<SpotifyAdPlaybackState>(EMPTY_AD_STATE);
  adStateRef.current = adState;
  const clearAdState = useCallback(() => {
    setAdState((prev) => {
      if (!prev.active) return prev;
      adStateRef.current = EMPTY_AD_STATE;
      return EMPTY_AD_STATE;
    });
  }, [EMPTY_AD_STATE]);

  const spotifyTier: SpotifySubscriptionTier = normalizeSpotifyTier(spotifyStatus);
  const isSpotifyPremium = Boolean(
    spotifyStatus?.authenticated && spotifyTier === 'premium'
  );
  const isSpotifyFree = Boolean(
    spotifyStatus?.authenticated && spotifyTier === 'free'
  );

  const [spotifySdkStatus, setSpotifySdkStatus] =
    useState<SpotifySdkStatus>('idle');
  const spotifySdkReady = spotifySdkStatus === 'ready';
  const [spotifyCompatibility, setSpotifyCompatibility] =
    useState<SpotifyPlaybackCompatibility>({
      checked: false,
      drmSupported: true,
      emeAvailable: true,
      widevineSupported: true,
      secureContext: true,
      browserName: 'Web Browser',
      isLikelyUnsupportedBrowser: false,
      reason: null,
      sdkFailureCode: null,
      sdkFailureMessage: null,
    });
  const [spotifyDevices, setSpotifyDevices] = useState<SpotifyConnectDevice[]>(
    []
  );
  const [activeConnectDevice, setActiveConnectDevice] =
    useState<SpotifyConnectDevice | null>(null);
  const [spotifyDevicesLoading, setSpotifyDevicesLoading] =
    useState<boolean>(false);
  const [selectedConnectDeviceId, setSelectedConnectDeviceId] = useState<
    string | null
  >(null);

  const [homeFeed, setHomeFeed] = useState<SpotifyHomeFeed | null>(null);
  const [homeFeedLoading, setHomeFeedLoading] = useState<boolean>(false);
  const [homeFeedError, setHomeFeedError] = useState<string | null>(null);
  const [discoverData, setDiscoverData] = useState<SpotifyDiscoverData | null>(
    null
  );
  const [discoverLoading, setDiscoverLoading] = useState<boolean>(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const discoverReqSeqRef = useRef<number>(0);
  const discoverAbortRef = useRef<AbortController | null>(null);
  const [carouselPool, setCarouselPool] = useState<SpotifyCarouselPool | null>(null);
  const [carouselPoolLoading, setCarouselPoolLoading] = useState<boolean>(false);
  const [carouselPoolError, setCarouselPoolError] = useState<string | null>(null);
  const carouselPoolReqSeqRef = useRef<number>(0);
  const carouselPoolAbortRef = useRef<AbortController | null>(null);
  const lastSpotifyAccountIdRef = useRef<string | null>(null);
  const wasSpotifyAuthRef = useRef<boolean>(false);
  const [carouselSessionSeed, setCarouselSessionSeed] = useState<number>(
    () => (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
  );
  const [recentlyPlayedHistory, setRecentlyPlayedHistory] = useState<Track[]>([]);
  const [recentlyPlayedLoading, setRecentlyPlayedLoading] =
    useState<boolean>(false);
  const [recentlyPlayedError, setRecentlyPlayedError] = useState<string | null>(
    null
  );
  const [recentlyPlayedNeedsScope, setRecentlyPlayedNeedsScope] =
    useState<boolean>(false);
  const [recentlyPlayedLastSyncedAt, setRecentlyPlayedLastSyncedAt] = useState<
    number | null
  >(null);
  const recentReqSeqRef = useRef<number>(0);
  const recentAbortRef = useRef<AbortController | null>(null);
  const [homeSurfaceMode, setHomeSurfaceMode] = useState<HomeSurfaceMode>('stage');

  const [artistReleases, setArtistReleases] = useState<SpotifyAlbumSummary[]>(
    []
  );
  const [artistReleasesLoading, setArtistReleasesLoading] =
    useState<boolean>(false);

  // Playback state (null initially — never auto-plays fake demo songs)
  const [manualQueue, setManualQueue] = useState<ManualQueueItem[]>([]);
  const manualQueueRef = useRef<ManualQueueItem[]>(manualQueue);
  manualQueueRef.current = manualQueue;
  const [activeManualUid, setActiveManualUid] = useState<string | null>(null);
  const activeManualUidRef = useRef<string | null>(activeManualUid);
  activeManualUidRef.current = activeManualUid;
  const activeManualIdxFallbackRef = useRef<number>(0);
  const [queue, setQueue] = useState<string[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [queueContextLabel, setQueueContextLabel] = useState<string | null>(null);
  const [spotifyRemoteQueue, setSpotifyRemoteQueue] = useState<Track[]>([]);
  const [queueNotice, setQueueNotice] = useState<QueueNotice | null>(null);
  const queueNoticeTimerRef = useRef<number | null>(null);
  const queueNoticeIdRef = useRef<number>(0);
  const manualQueueUidSeqRef = useRef<number>(0);
  const lastQueueGestureRef = useRef<{
    action: 'add' | 'next';
    trackId: string;
    atMs: number;
  } | null>(null);
  const inflightConnectQueueRef = useRef<boolean>(false);
  const playedHistoryRef = useRef<string[]>([]);
  const queueRef = useRef<string[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const currentTrackIdRef = useRef<string | null>(currentTrackId);
  currentTrackIdRef.current = currentTrackId;
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const playbackTimeRef = useRef<number>(0);
  const timingListenersRef = useRef<Set<() => void>>(new Set());
  const [duration, setDuration] = useState<number>(0);
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const [isCanvasVideoCoveringStage, setIsCanvasVideoCoveringStage] =
    useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const repeatQueue = Boolean(effectiveSettings.repeatQueue);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const responsiveProfile = useResponsiveViewport();
  const isMobileViewport = responsiveProfile.isMobileViewport;
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(
    () => !responsiveProfile.isMobileViewport
  );
  const [isCompactQueueOpen, setIsCompactQueueOpen] = useState<boolean>(false);
  const [isMobileNowPlayingOpen, setIsMobileNowPlayingOpen] =
    useState<boolean>(false);
  useEffect(() => {
    if (!isMobileViewport) {
      setIsMobileNowPlayingOpen(false);
    }
  }, [isMobileViewport]);
  const openMobileNowPlaying = useCallback(() => {
    if (!currentTrackId && queueRef.current.length === 0) return;
    setIsQueueOpen(false);
    setIsMobileNowPlayingOpen(true);
  }, [currentTrackId]);
  const closeMobileNowPlaying = useCallback(() => {
    setIsMobileNowPlayingOpen(false);
    setAutoHidden(false);
    setManualHidden(false);
    if (visualStateRef.current) {
      visualStateRef.current = {
        ...visualStateRef.current,
        isMobileNowPlayingOpen: false,
      };
    }
  }, []);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);
  const [playbackError, setPlaybackErrorState] = useState<string | null>(null);
  const playbackErrorRef = useRef<string | null>(null);
  const playbackOutcomeSeqRef = useRef<number>(0);
  const playbackOutcomeRef = useRef<{
    seq: number;
    trackId: string;
    status: 'idle' | 'pending' | 'started' | 'failed';
    errorMessage: string | null;
  }>({
    seq: 0,
    trackId: '',
    status: 'idle',
    errorMessage: null,
  });
  const setPlaybackError = useCallback((next: string | null) => {
    playbackErrorRef.current = next;
    setPlaybackErrorState(next);
    if (next) {
      playbackOutcomeRef.current = {
        ...playbackOutcomeRef.current,
        status: 'failed',
        errorMessage: next,
      };
    }
  }, []);
  const markPlaybackOutcomeStarted = useCallback((trackId?: string) => {
    const cur = playbackOutcomeRef.current;
    if (trackId && cur.trackId && cur.trackId !== trackId) return;
    playbackOutcomeRef.current = {
      ...cur,
      trackId: trackId || cur.trackId,
      status: 'started',
      errorMessage: null,
    };
  }, []);
  const awaitPlaybackOutcome = useCallback(
    async (
      expectedTrackId?: string,
      timeoutMs = 5500
    ): Promise<{ ok: boolean; error?: string | null }> => {
      const startMs = Date.now();
      while (Date.now() - startMs <= timeoutMs) {
        const cur = playbackOutcomeRef.current;
        const matchesTrack =
          !expectedTrackId || !cur.trackId || cur.trackId === expectedTrackId;
        if (matchesTrack && cur.status === 'failed') {
          return {
            ok: false,
            error: cur.errorMessage || playbackErrorRef.current || null,
          };
        }
        if (playbackErrorRef.current) {
          return {
            ok: false,
            error: playbackErrorRef.current,
          };
        }
        if (matchesTrack && cur.status === 'started') {
          return { ok: true };
        }
        await new Promise((r) => window.setTimeout(r, 45));
      }
      if (playbackErrorRef.current) {
        return { ok: false, error: playbackErrorRef.current };
      }
      if (isPlayingRef.current) {
        return { ok: true };
      }
      return {
        ok: false,
        error:
          playbackOutcomeRef.current.errorMessage ||
          playbackErrorRef.current ||
          null,
      };
    },
    []
  );
  const [lastPlaylistContext, setLastPlaylistContext] =
    useState<PlaylistContextRef | null>(null);

  // Multi-device playback ownership & synchronization state
  const deviceIdentity = useMemo(() => getOrCreateClientDeviceIdentity(), []);
  const wsPlaybackRef = useRef<WebSocket | null>(null);
  const wsSyncVersionRef = useRef<number>(0);
  const applyingRemoteSyncRef = useRef<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [wsPlaybackConnected, setWsPlaybackConnected] = useState<boolean>(false);
  const [connectedPlaybackDevices, setConnectedPlaybackDevices] = useState<
    ConnectedPlaybackDevice[]
  >([]);
  const [playbackOwnershipMeta, setPlaybackOwnershipMeta] = useState<{
    ownerDeviceId: string | null;
    ownerDeviceLabel: string | null;
    ownerPlatform: PlaybackDevicePlatform | null;
    remoteIsPlaying: boolean;
    syncVersion: number;
  }>({
    ownerDeviceId: null,
    ownerDeviceLabel: null,
    ownerPlatform: null,
    remoteIsPlaying: false,
    syncVersion: 0,
  });
  const playbackOwnershipMetaRef = useRef(playbackOwnershipMeta);
  playbackOwnershipMetaRef.current = playbackOwnershipMeta;
  const hasOtherActiveOwnerRef = useRef<boolean>(false);
  hasOtherActiveOwnerRef.current = Boolean(
    playbackOwnershipMeta.ownerDeviceId &&
      playbackOwnershipMeta.ownerDeviceId !== deviceIdentity.deviceId &&
      playbackOwnershipMeta.remoteIsPlaying
  );
  const takeOverPlaybackHereRef = useRef<() => Promise<boolean>>(async () => false);
  const pausePlaybackLocallyRef = useRef<() => void>(() => {});

  // Lyrics state
  const [lyricsState, setLyricsState] = useState<LyricsState>({
    status: 'idle',
    synced: false,
    instrumental: false,
    lines: null,
    plainLyrics: null,
  });

  // Navigation state
  const [activeView, setActiveView] = useState<AppView>('home');
  const visualStateRef = useRef<VisualStateSnapshot>({
    activeView: 'home',
    visualMode: 'normal',
    cinemaSubMode: 'canvas',
    cinemaShowLyrics: true,
    lyricsHiddenInLyricsMode: false,
    mobileNowPlayingMode: 'canvas',
    mobileLyricsOverlay: true,
    isMobileNowPlayingOpen: false,
    isMobileViewport: false,
  });
  visualStateRef.current = {
    activeView,
    visualMode: effectiveSettings.visualMode,
    cinemaSubMode: effectiveSettings.cinemaSubMode ?? 'canvas',
    cinemaShowLyrics: effectiveSettings.cinemaShowLyrics ?? true,
    lyricsHiddenInLyricsMode: Boolean(effectiveSettings.lyricsHiddenInLyricsMode),
    mobileNowPlayingMode: effectiveSettings.mobileNowPlayingMode ?? 'canvas',
    mobileLyricsOverlay: effectiveSettings.mobileLyricsOverlay ?? true,
    isMobileNowPlayingOpen,
    isMobileViewport,
  };
  const getVisualStateSnapshot = useCallback(
    (): VisualStateSnapshot => visualStateRef.current,
    []
  );
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(
    null
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [selectedPodcastId, setSelectedPodcastId] = useState<string | null>(
    null
  );
  const [selectedPodcastFeedUrl, setSelectedPodcastFeedUrl] = useState<
    string | null
  >(null);
  const [libraryTab, setLibraryTab] = useState<LibraryTabId>('playlists');
  const [podcastLibrary, setPodcastLibrary] = useState<PodcastLibraryResponse>({
    followed: [],
    savedEpisodes: [],
    continueListening: [],
    history: [],
  });
  const [podcastLibraryLoading, setPodcastLibraryLoading] = useState(false);
  const podcastLibraryRef = useRef(podcastLibrary);
  podcastLibraryRef.current = podcastLibrary;
  const podcastAudioRef = useRef<HTMLAudioElement | null>(null);
  const podcastAudioHlsRef = useRef<Hls | null>(null);
  const podcastVideoElRef = useRef<HTMLVideoElement | null>(null);
  const podcastExternalControllerRef = useRef<PodcastExternalController | null>(null);
  const podcastExternalPlayingRef = useRef<boolean>(false);
  const pendingStartInVideoTrackIdRef = useRef<string | null>(null);
  const [podcastVideoBindTick, setPodcastVideoBindTick] = useState(0);
  const [podcastMediaMode, setPodcastMediaModeState] = useState<'audio' | 'video'>(
    'audio'
  );
  const podcastMediaModeRef = useRef<'audio' | 'video'>('audio');
  podcastMediaModeRef.current = podcastMediaMode;
  const [podcastVideoCompact, setPodcastVideoCompact] = useState<boolean>(false);
  const [podcastVideoResolution, setPodcastVideoResolution] =
    useState<PodcastVideoResolutionResponse | null>(null);
  const podcastVideoResolutionRef = useRef<PodcastVideoResolutionResponse | null>(
    null
  );
  podcastVideoResolutionRef.current = podcastVideoResolution;
  const [podcastVideoCache, setPodcastVideoCache] = useState<
    Record<string, PodcastVideoResolutionResponse>
  >({});
  const podcastVideoCacheRef = useRef<
    Record<string, PodcastVideoResolutionResponse>
  >({});
  podcastVideoCacheRef.current = podcastVideoCache;
  const [podcastVideoResolving, setPodcastVideoResolving] = useState(false);
  const [podcastVideoError, setPodcastVideoError] = useState<string | null>(null);
  const [selectedPodcastVideoSourceId, setSelectedPodcastVideoSourceId] =
    useState<string | null>(null);
  const selectedPodcastVideoSourceIdRef = useRef<string | null>(null);
  selectedPodcastVideoSourceIdRef.current = selectedPodcastVideoSourceId;
  const podcastVideoResolveSeqRef = useRef<number>(0);
  const podcastVideoResolveInflightRef = useRef<
    Map<string, Promise<PodcastVideoResolutionResponse | null>>
  >(new Map());
  const podcastProbeActiveCountRef = useRef<number>(0);
  const podcastProbeWaitersRef = useRef<Array<() => void>>([]);
  const loadedPodcastTrackIdRef = useRef<string | null>(null);
  const shouldAutoPlayPodcastRef = useRef(false);
  const restoredEpisodeResumeSecRef = useRef<{
    trackId: string;
    positionSec: number;
  } | null>(null);
  const lastSavedPodcastProgressAtRef = useRef<number>(0);
  const refreshPodcastLibraryRef = useRef<
    ((targetUserId?: string) => Promise<PodcastLibraryResponse | null>) | null
  >(null);
  const [songRatingsMap, setSongRatingsMap] = useState<
    Record<string, TrackRatingRecord>
  >({});
  const songRatingsMapRef = useRef(songRatingsMap);
  songRatingsMapRef.current = songRatingsMap;
  const [rankingAlbumCatalogMap, setRankingAlbumCatalogMap] = useState<
    Record<string, RankingAlbumCatalogEntry>
  >({});
  const rankingAlbumCatalogMapRef = useRef(rankingAlbumCatalogMap);
  rankingAlbumCatalogMapRef.current = rankingAlbumCatalogMap;
  const [rankingPreferences, setRankingPreferences] =
    useState<RankingsPreferencesState>(() => createDefaultRankingsPreferences());
  const rankingPreferencesRef = useRef(rankingPreferences);
  rankingPreferencesRef.current = rankingPreferences;
  const [rankingsLoading, setRankingsLoading] = useState(false);
  const [rankingsHydrated, setRankingsHydrated] = useState(false);
  const rankingsHydratedRef = useRef(false);
  rankingsHydratedRef.current = rankingsHydrated;
  const [rankingsSaving, setRankingsSaving] = useState(false);
  const [rankingsSaveStatus, setRankingsSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [rankingsError, setRankingsError] = useState<string | null>(null);
  const [ratingModalTarget, setRatingModalTarget] = useState<{
    track: Track;
    albumContext?: {
      albumId?: string;
      spotifyAlbumId?: string;
      title?: string;
      artistId?: string;
      artistName?: string;
      artwork?: string;
      releaseDate?: string;
      totalTracks?: number;
      trackKeys?: string[];
    };
    onAfterSave?: (savedRating: TrackRatingRecord) => void;
    onAfterDelete?: () => void;
  } | null>(null);
  const refreshRankingsRef = useRef<
    ((options?: {
      userId?: string;
      background?: boolean;
    }) => Promise<RankingsBundleResponse | null>) | null
  >(null);
  const rankingPrefsSaveTimerRef = useRef<number | null>(null);
  const syncedAlbumMetaSigRef = useRef<Record<string, string>>({});
  const rankingsSaveStatusTimerRef = useRef<number | null>(null);
  const rankingsWsDebounceTimerRef = useRef<number | null>(null);
  const rankingsFetchSeqRef = useRef<number>(0);
  const rankingsMutationEpochRef = useRef<number>(0);
  const rankingsLastFetchedAtRef = useRef<number>(0);
  const rankingsLastServerEventAtRef = useRef<number>(0);
  const rankingsSaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastFailedRankingsMutationRef = useRef<
    (() => Promise<{ ok: boolean; error?: string }>) | null
  >(null);
  const [ratingHistory, setRatingHistory] = useState<TrackRatingHistoryEntry[]>([]);
  const [rankingReviewsMap, setRankingReviewsMap] = useState<
    Record<string, RankingReviewRecord>
  >({});
  const [showcaseTarget, setShowcaseTarget] = useState<{
    album: ComputedAlbumRanking;
    fullTracks?: Track[];
    initialSpeed?: ShowcaseSpeed;
  } | null>(null);
  const [rankingsSharePayload, setRankingsSharePayload] =
    useState<RankingsSharePayload | null>(null);
  const [podcastPlaybackSpeed, setPodcastPlaybackSpeedState] = useState<number>(
    () => {
      try {
        const stored = localStorage.getItem('vybe_podcast_speed');
        const parsed = stored ? Number(stored) : 1;
        return Number.isFinite(parsed) && parsed >= 0.75 && parsed <= 2
          ? parsed
          : 1;
      } catch {
        return 1;
      }
    }
  );
  const podcastPlaybackSpeedRef = useRef(podcastPlaybackSpeed);
  podcastPlaybackSpeedRef.current = podcastPlaybackSpeed;
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [podcastSearchQuery, setPodcastSearchQuery] = useState<string>('');
  const [requestedPodcastSection, setRequestedPodcastSection] = useState<
    'following' | 'saved' | 'discover' | null
  >(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [activeMoodAtmosphere, setActiveMoodAtmosphere] =
    useState<MoodAtmosphereOverride | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [requestedReplayRange, setRequestedReplayRange] =
    useState<ReplayRange | null>(null);
  const [requestedReplayCategory, setRequestedReplayCategory] = useState<
    'music' | 'podcasts' | null
  >(null);
  const [requestedRankingsTarget, setRequestedRankingsTarget] =
    useState<VyboRankingsTarget | null>(null);
  const [pendingRoomInviteCode, setPendingRoomInviteCode] = useState<string | null>(() => {
    try {
      if (typeof window === 'undefined') return null;
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('roomInvite');
      if (!raw) return null;
      const clean = raw.trim().toUpperCase();
      return clean || null;
    } catch {
      return null;
    }
  });
  const clearPendingRoomInvite = useCallback(() => {
    setPendingRoomInviteCode(null);
  }, []);

  // Unsaved Settings Protection Guard
  const settingsGuardRef = useRef<{
    isDirty: () => boolean;
    save: () => Promise<{ ok: boolean; error?: string }>;
    discard: () => void;
  } | null>(null);
  const [settingsDirty, setSettingsDirty] = useState<boolean>(false);
  const [pendingUnsavedAction, setPendingUnsavedAction] = useState<
    (() => void) | null
  >(null);
  const [unsavedSaveBusy, setUnsavedSaveBusy] = useState<boolean>(false);
  const [unsavedSaveError, setUnsavedSaveError] = useState<string | null>(null);

  // Visibility & Layout Editor state
  const [autoHidden, setAutoHidden] = useState<boolean>(false);
  const [manualHidden, setManualHidden] = useState<boolean>(false);
  const [menuInteracting, setMenuInteracting] = useState<boolean>(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? getFullscreenElement(document) !== null : false
  );
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState<boolean>(false);
  const [isEditingLayout, setIsEditingLayoutState] = useState<boolean>(false);
  const [selectedLayoutModule, setSelectedLayoutModule] =
    useState<LayoutModuleId | null>(null);
  const [previewLayoutPreset, setPreviewLayoutPreset] =
    useState<LayoutPresetId | null>(null);
  const [canvasLyricsQueueOverride, setCanvasLyricsQueueOverride] =
    useState<Partial<PanelGeometry> | null>(null);
  const snapToGrid = Boolean(effectiveSettings.snapToGrid);
  const preventLayoutOverlap = Boolean(effectiveSettings.preventLayoutOverlap);
  const setSnapToGrid = useCallback((snap: boolean) => {
    setSettings((prev) => ({ ...prev, snapToGrid: Boolean(snap) }));
  }, []);
  const setPreventLayoutOverlap = useCallback((prevent: boolean) => {
    setSettings((prev) => ({
      ...prev,
      preventLayoutOverlap: Boolean(prevent),
    }));
  }, []);

  // Palette state
  const [activePalette, setActivePalette] = useState<ThemePalette>(
    DEFAULT_OBSIDIAN_PALETTE
  );
  const currentPaletteRef = useRef<ThemePalette>(DEFAULT_OBSIDIAN_PALETTE);
  const paletteAnimRef = useRef<number | null>(null);
  const paletteRequestIdRef = useRef<number>(0);

  // Local media + Web Audio AnalyserNode refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoElRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedVideoAnalyserRef = useRef<AnalyserNode | null>(null);
  const connectedVideoElWeakRef = useRef<HTMLVideoElement | null>(null);
  const connectedMediaElementsRef = useRef<WeakSet<HTMLMediaElement>>(new WeakSet());
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const timeBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioTrackerRef = useRef(createAudioTrackerState());
  const [transientLocalTracks, setTransientLocalTracks] = useState<Track[]>([]);
  const [serverLocalTracks, setServerLocalTracks] = useState<Track[]>([]);
  const [localTracksLoading, setLocalTracksLoading] = useState<boolean>(false);
  const [localLibraryQuota, setLocalLibraryQuota] = useState<{
    usedBytes: number;
    quotaBytes: number;
    maxFileBytes: number;
    storage: LocalStorageDiagnostics | null;
  }>({
    usedBytes: 0,
    quotaBytes: 250 * 1024 * 1024,
    maxFileBytes: 30 * 1024 * 1024,
    storage: null,
  });
  const [editingLocalTrack, setEditingLocalTrack] = useState<Track | null>(null);
  const localAudioTracks = useMemo(
    () => [...transientLocalTracks, ...serverLocalTracks],
    [transientLocalTracks, serverLocalTracks]
  );
  const localAudioTracksRef = useRef<Track[]>([]);
  localAudioTracksRef.current = localAudioTracks;
  const playTrackRef = useRef<
    | ((
        trackId: string,
        newQueue?: string[],
        trackObj?: Track,
        explicitQueueIndex?: number,
        contextLabel?: string | null
      ) => void)
    | null
  >(null);
  const findMatchingAuthorizedLocalTrack = useCallback((target: Track): Track | null => {
    const normalizeMatch = (value?: string | null): string =>
      (value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const targetTitle = normalizeMatch(target.title);
    const targetArtist = normalizeMatch(target.artistName);
    if (!targetTitle || targetTitle.length < 2) return null;

    for (const candidate of localAudioTracksRef.current) {
      if (
        candidate.sourceType !== 'local' ||
        candidate.isPlayable === false ||
        candidate.mediaAvailable === false ||
        (!candidate.audioUrl && !candidate.videoUrl)
      ) {
        continue;
      }
      if (normalizeMatch(candidate.title) !== targetTitle) continue;
      if (!targetArtist || targetArtist.length < 2) {
        return candidate;
      }
      const candArtist = normalizeMatch(
        candidate.spotifyArtistName || candidate.artistName
      );
      if (
        candArtist &&
        (candArtist === targetArtist ||
          candArtist.includes(targetArtist) ||
          targetArtist.includes(candArtist))
      ) {
        return candidate;
      }
    }
    return null;
  }, []);
  const [audioAnalyserAvailable, setAudioAnalyserAvailable] =
    useState<boolean>(false);
  const loadedLocalTrackIdRef = useRef<string | null>(null);
  const shouldAutoPlayLocalRef = useRef<boolean>(false);
  const refreshLocalTracksRef = useRef<(() => Promise<Track[]>) | null>(null);

  // Spotify Web Playback + 30s Preview Audio refs
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const spotifySdkRef = useRef<SpotifyWebPlaybackController | null>(null);
  const spotifyActiveModeRef = useRef<'none' | 'sdk' | 'preview' | 'connect'>(
    'none'
  );
  const [spotifyActiveModeState, setSpotifyActiveModeState] = useState<
    'none' | 'sdk' | 'preview' | 'connect'
  >('none');
  const [spotifyDisallows, setSpotifyDisallows] =
    useState<MediaSessionDisallows | null>(null);
  const spotifyDisallowsRef = useRef<MediaSessionDisallows | null>(null);
  const [mediaSessionSyncTick, setMediaSessionSyncTick] = useState<number>(0);
  const [podcastExternalBackend, setPodcastExternalBackend] = useState<
    'none' | 'youtube'
  >('none');
  const quickPreviewActiveRef = useRef<boolean>(false);
  const mainPlaybackEpochRef = useRef<number>(0);
  const isPreviewControllingMainRef = useRef<boolean>(false);
  const lastPreviewPausedAtRef = useRef<number>(0);
  const bumpMainPlaybackEpoch = useCallback(() => {
    mainPlaybackEpochRef.current += 1;
  }, []);
  const notifyManualMainPlaybackStarted = useCallback(() => {
    mainPlaybackEpochRef.current += 1;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vybe:main-playback-started'));
    }
  }, []);
  const syncSpotifyDisallows = useCallback(
    (raw?: {
      pausing?: boolean;
      resuming?: boolean;
      seeking?: boolean;
      skippingNext?: boolean;
      skippingPrev?: boolean;
      skipping_next?: boolean;
      skipping_prev?: boolean;
    } | null) => {
      const next: MediaSessionDisallows | null = raw
        ? {
            pausing: Boolean(raw.pausing),
            resuming: Boolean(raw.resuming),
            seeking: Boolean(raw.seeking),
            skippingNext: Boolean(raw.skippingNext ?? raw.skipping_next),
            skippingPrev: Boolean(raw.skippingPrev ?? raw.skipping_prev),
          }
        : null;
      const prev = spotifyDisallowsRef.current;
      const same =
        (!prev && !next) ||
        Boolean(
          prev &&
            next &&
            Boolean(prev.pausing) === Boolean(next.pausing) &&
            Boolean(prev.resuming) === Boolean(next.resuming) &&
            Boolean(prev.seeking) === Boolean(next.seeking) &&
            Boolean(prev.skippingNext) === Boolean(next.skippingNext) &&
            Boolean(prev.skippingPrev) === Boolean(next.skippingPrev)
        );
      if (same) return;
      spotifyDisallowsRef.current = next;
      setSpotifyDisallows(next);
    },
    []
  );
  const setSpotifyModeSynced = useCallback(
    (mode: 'none' | 'sdk' | 'preview' | 'connect') => {
      spotifyActiveModeRef.current = mode;
      setSpotifyActiveModeState((prev) => (prev === mode ? prev : mode));
      if (mode === 'none' || mode === 'preview') {
        syncSpotifyDisallows(null);
      }
    },
    [syncSpotifyDisallows]
  );
  const bumpMediaSessionSync = useCallback(() => {
    setMediaSessionSyncTick((n) => (n + 1) % 100000);
  }, []);
  const shouldAutoPlaySpotifyRef = useRef<boolean>(false);
  const loadedSpotifyTrackIdRef = useRef<string | null>(null);
  const spLastStateRef = useRef<{
    trackId: string | null;
    pos: number;
    dur: number;
    wasPlaying: boolean;
    hasStartedPlayback: boolean;
    maxPos: number;
    lastPlayingWallMs: number;
    nearEndPausedAtMs: number | null;
    endedTrackId: string | null;
  }>({
    trackId: null,
    pos: 0,
    dur: 0,
    wasPlaying: false,
    hasStartedPlayback: false,
    maxPos: 0,
    lastPlayingWallMs: 0,
    nearEndPausedAtMs: null,
    endedTrackId: null,
  });
  const sdkNearEndTimerRef = useRef<number | null>(null);
  const userPausedRef = useRef<{ trackId: string; atMs: number } | null>(null);
  const issuingPlaySeqRef = useRef<number>(0);
  const autoSkipBurstRef = useRef<{ count: number; windowStartMs: number }>({
    count: 0,
    windowStartMs: 0,
  });
  const endedCycleKeyRef = useRef<string | null>(null);
  const pendingSpotifyTargetRef = useRef<{
    trackId: string;
    startedAt: number;
  } | null>(null);
  const playRequestSeqRef = useRef<number>(0);
  const languageRef = useRef<AppLanguage>(effectiveSettings.language);
  languageRef.current = effectiveSettings.language;
  const volumeRef = useRef<number>(effectiveSettings.volume);
  const isMutedRef = useRef<boolean>(isMuted);
  volumeRef.current = effectiveSettings.volume;
  isMutedRef.current = isMuted;
  const connectVolumeSyncTimerRef = useRef<number | null>(null);
  const lastSyncedConnectVolRef = useRef<{
    deviceId: string | null;
    percent: number;
  } | null>(null);
  const spotifyCompatibilityRef = useRef<SpotifyPlaybackCompatibility>(
    spotifyCompatibility
  );
  spotifyCompatibilityRef.current = spotifyCompatibility;
  const spotifyDevicesRef = useRef<SpotifyConnectDevice[]>(spotifyDevices);
  spotifyDevicesRef.current = spotifyDevices;
  const selectedConnectDeviceIdRef = useRef<string | null>(
    selectedConnectDeviceId
  );
  selectedConnectDeviceIdRef.current = selectedConnectDeviceId;

  const albums = useMemo<Album[]>(() => [], []);
  const artists = useMemo<Artist[]>(() => [], []);
  const liveRegisteredTracksRef = useRef<Map<string, Track>>(new Map());

  const allTracksMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const [id, tr] of liveRegisteredTracksRef.current.entries()) {
      map.set(id, tr);
    }
    for (const t of Object.values(savedTrackMap)) {
      map.set(t.id, t);
    }
    for (const t of localAudioTracks) map.set(t.id, t);

    for (const [id, ov] of Object.entries(metadataOverrides)) {
      const existing = map.get(id);
      if (existing) {
        map.set(id, {
          ...existing,
          title: ov.title || existing.title,
          artistName: ov.artistName || existing.artistName,
          featuredArtists: ov.featuredArtists ?? existing.featuredArtists,
          albumTitle: ov.albumTitle || existing.albumTitle,
          metadataStatus: 'manual',
        });
      }
    }

    return map;
  }, [localAudioTracks, savedTrackMap, metadataOverrides]);

  const tracks = useMemo(
    () => Array.from(allTracksMap.values()),
    [allTracksMap]
  );

  const allTracksMapRef = useRef(allTracksMap);
  allTracksMapRef.current = allTracksMap;

  const registerTracks = useCallback(
    (newTracks: Track[], overwrite = false) => {
      if (!newTracks || newTracks.length === 0) return;
      for (const t of newTracks) {
        if (t?.id && (overwrite || !liveRegisteredTracksRef.current.has(t.id))) {
          liveRegisteredTracksRef.current.set(t.id, t);
        }
      }
      setSavedTrackMap((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const t of newTracks) {
          if (t.sourceType !== 'spotify') continue;
          const existing = next[t.id];
          if (!existing || overwrite) {
            next[t.id] = existing && !overwrite ? existing : t;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    []
  );

  const getTrackById = useCallback(
    (id: string) =>
      allTracksMap.get(id) ?? liveRegisteredTracksRef.current.get(id),
    [allTracksMap]
  );

  const currentTrack = useMemo(
    () => (currentTrackId ? getTrackById(currentTrackId) ?? null : null),
    [currentTrackId, getTrackById]
  );

  const availablePodcastVideoSources = useMemo<PodcastVideoSource[]>(() => {
    if (!currentTrack || currentTrack.sourceType !== 'podcast') return [];
    const list: PodcastVideoSource[] = [];
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();
    const pushSource = (src: PodcastVideoSource) => {
      if (
        !src ||
        !src.url ||
        src.type === 'spotify-embed' ||
        seenIds.has(src.id) ||
        seenUrls.has(src.url)
      ) {
        return;
      }
      seenIds.add(src.id);
      seenUrls.add(src.url);
      list.push(src);
    };

    const resolvedForTrack =
      podcastVideoResolution?.episodeId === currentTrack.id
        ? podcastVideoResolution
        : podcastVideoCache[currentTrack.id] ?? null;

    if (resolvedForTrack) {
      for (const s of resolvedForTrack.sources || []) {
        pushSource(s);
      }
    }

    for (const s of currentTrack.videoSources || []) {
      pushSource(s);
    }

    if (currentTrack.videoUrl) {
      const lowerUrl = currentTrack.videoUrl.toLowerCase();
      const mime = (currentTrack.videoType || '').toLowerCase();
      const rssType: PodcastVideoSource['type'] =
        lowerUrl.includes('.m3u8') || mime.includes('mpegurl')
          ? 'rss-hls'
          : lowerUrl.endsWith('.mov') || mime === 'video/quicktime'
            ? 'rss-mov'
            : 'rss-mp4';
      pushSource({
        id: `rss-${currentTrack.id}`,
        type: rssType,
        url: currentTrack.videoUrl,
        mimeType: currentTrack.videoType || 'video/mp4',
        label:
          rssType === 'rss-hls'
            ? 'HLS Stream (RSS)'
            : rssType === 'rss-mov'
              ? 'Video MOV (RSS)'
              : 'Video RSS (MP4)',
        providerName: 'RSS Feed',
        verified: true,
        confidence: 1,
        embeddable: true,
        browserPlayableHint: rssType !== 'rss-mov',
      });
    }

    if (currentTrack.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(currentTrack.youtubeVideoId)) {
      const watchUrl = `https://www.youtube.com/watch?v=${currentTrack.youtubeVideoId}`;
      pushSource({
        id: `yt-${currentTrack.youtubeVideoId}`,
        type: 'youtube',
        url: watchUrl,
        videoId: currentTrack.youtubeVideoId,
        externalUrl: watchUrl,
        label: 'YouTube (RSS)',
        providerName: 'YouTube',
        verified: true,
        confidence: 0.98,
        embeddable: true,
      });
    }

    return list;
  }, [currentTrack, podcastVideoCache, podcastVideoResolution]);

  const activePodcastVideoSource = useMemo<PodcastVideoSource | null>(() => {
    if (!currentTrack || currentTrack.sourceType !== 'podcast') return null;
    if (selectedPodcastVideoSourceId) {
      const chosen = availablePodcastVideoSources.find(
        (s) => s.id === selectedPodcastVideoSourceId
      );
      if (chosen) return chosen;
    }

    const resolvedForTrack =
      podcastVideoResolution?.episodeId === currentTrack.id
        ? podcastVideoResolution
        : podcastVideoCache[currentTrack.id] ?? null;

    if (resolvedForTrack) {
      const hasDirectRss = availablePodcastVideoSources.some(
        (s) => s.type === 'rss-mp4' || s.type === 'rss-hls'
      );
      if (resolvedForTrack.selectionRequired && !hasDirectRss) {
        return null;
      }
      if (resolvedForTrack.recommendedSourceId) {
        const rec = availablePodcastVideoSources.find(
          (s) => s.id === resolvedForTrack.recommendedSourceId
        );
        if (rec) return rec;
      }
    }

    return (
      availablePodcastVideoSources.find(
        (s) => s.type === 'rss-mp4' || s.type === 'rss-hls'
      ) ||
      availablePodcastVideoSources[0] ||
      null
    );
  }, [
    availablePodcastVideoSources,
    currentTrack,
    podcastVideoCache,
    podcastVideoResolution,
    selectedPodcastVideoSourceId,
  ]);

  const currentAlbum: Album | null = useMemo(() => {
    if (!currentTrack) return null;
    return {
      id: currentTrack.albumId || currentTrack.id,
      title: currentTrack.albumTitle || currentTrack.title,
      artistId: currentTrack.artistId,
      artistName: currentTrack.artistName,
      year: currentTrack.releaseDate
        ? Number(currentTrack.releaseDate.slice(0, 4)) || new Date().getFullYear()
        : new Date().getFullYear(),
      genre: currentTrack.genre || 'Spotify',
      artwork: currentTrack.officialArtwork || currentTrack.artwork || '',
      description: '',
      fallbackPalette: activePalette,
      trackIds: [currentTrack.id],
    };
  }, [currentTrack, activePalette]);

  const activeLyricsVersionKey = useMemo(() => {
    if (!currentTrack) return 'auto';
    const ov = lyricsOverrides[currentTrack.id];
    if (ov?.selectedCandidateId) {
      return `cand-${ov.selectedCandidateId}`;
    }
    if (lyricsState.matchedTrack) {
      return `${(lyricsState.matchedArtist || '').toLowerCase()}::${lyricsState.matchedTrack.toLowerCase()}`;
    }
    return 'auto';
  }, [
    currentTrack,
    lyricsOverrides,
    lyricsState.matchedArtist,
    lyricsState.matchedTrack,
  ]);

  const lyricsOffset = useMemo(() => {
    if (!currentTrack) return 0;
    const ov = lyricsOverrides[currentTrack.id];
    if (!ov) return 0;
    const versionVal = ov.offsetsByVersion?.[activeLyricsVersionKey];
    if (typeof versionVal === 'number' && Number.isFinite(versionVal)) {
      return versionVal;
    }
    return typeof ov.offsetSec === 'number' && Number.isFinite(ov.offsetSec)
      ? ov.offsetSec
      : 0;
  }, [currentTrack, lyricsOverrides, activeLyricsVersionKey]);

  const refreshRecentlyPlayed = useCallback(
    async (force = false) => {
      if (recentAbortRef.current) {
        recentAbortRef.current.abort();
      }
      const controller = new AbortController();
      recentAbortRef.current = controller;
      const reqSeq = ++recentReqSeqRef.current;

      setRecentlyPlayedLoading(true);
      setRecentlyPlayedError(null);
      try {
        const res = await fetchSpotifyRecentlyPlayed(force, controller.signal);
        if (controller.signal.aborted || recentReqSeqRef.current !== reqSeq) {
          return;
        }
        setRecentlyPlayedHistory(res.tracks || []);
        setRecentlyPlayedNeedsScope(Boolean(res.needsScopeReconnect));
        setRecentlyPlayedLastSyncedAt(res.lastSyncedAt || Date.now());
        if (res.tracks && res.tracks.length > 0) {
          registerTracks(res.tracks);
        }
      } catch (err) {
        if (controller.signal.aborted || recentReqSeqRef.current !== reqSeq) {
          return;
        }
        if (err instanceof SpotifyServiceError && err.status === 401) {
          setRecentlyPlayedHistory([]);
          setRecentlyPlayedError(null);
          return;
        }
        setRecentlyPlayedError(
          err instanceof Error
            ? err.message
            : 'Unable to load Spotify listening history right now.'
        );
      } finally {
        if (!controller.signal.aborted && recentReqSeqRef.current === reqSeq) {
          setRecentlyPlayedLoading(false);
        }
      }
    },
    [registerTracks]
  );

  const refreshCarouselPool = useCallback(async (force = false) => {
    if (carouselPoolAbortRef.current) {
      carouselPoolAbortRef.current.abort();
    }
    const controller = new AbortController();
    carouselPoolAbortRef.current = controller;
    const reqSeq = ++carouselPoolReqSeqRef.current;

    setCarouselPoolLoading(true);
    setCarouselPoolError(null);
    try {
      const pool = await fetchSpotifyCarouselPool(force, controller.signal);
      if (controller.signal.aborted || carouselPoolReqSeqRef.current !== reqSeq) {
        return;
      }
      const poolTracks = [
        ...(pool.preferenceTracks || []),
        ...(pool.libraryTracks || []),
        ...(pool.discoveryTracks || []),
      ];
      if (poolTracks.length > 0) {
        registerTracks(poolTracks);
      }
      setCarouselPool(pool);
    } catch (err) {
      if (controller.signal.aborted || carouselPoolReqSeqRef.current !== reqSeq) {
        return;
      }
      if (err instanceof SpotifyServiceError && err.status === 401) {
        const refreshed = await refreshSpotifySession().catch(() => false);
        if (controller.signal.aborted || carouselPoolReqSeqRef.current !== reqSeq) {
          return;
        }
        if (refreshed) {
          try {
            const retriedPool = await fetchSpotifyCarouselPool(true, controller.signal);
            if (!controller.signal.aborted && carouselPoolReqSeqRef.current === reqSeq) {
              const retriedTracks = [
                ...(retriedPool.preferenceTracks || []),
                ...(retriedPool.libraryTracks || []),
                ...(retriedPool.discoveryTracks || []),
              ];
              if (retriedTracks.length > 0) {
                registerTracks(retriedTracks);
              }
              setCarouselPool(retriedPool);
              setCarouselPoolError(null);
            }
            return;
          } catch (retryErr) {
            if (controller.signal.aborted || carouselPoolReqSeqRef.current !== reqSeq) {
              return;
            }
            if (retryErr instanceof SpotifyServiceError && retryErr.status === 401) {
              setCarouselPool(null);
              setCarouselPoolError(null);
              return;
            }
            setCarouselPoolError(
              retryErr instanceof Error
                ? retryErr.message
                : 'Unable to load Spotify carousel.'
            );
            return;
          }
        }
        setCarouselPool(null);
        setCarouselPoolError(null);
        return;
      }
      setCarouselPoolError(
        err instanceof Error
          ? err.message
          : 'Unable to load Spotify carousel right now.'
      );
    } finally {
      if (!controller.signal.aborted && carouselPoolReqSeqRef.current === reqSeq) {
        setCarouselPoolLoading(false);
      }
    }
  }, [registerTracks]);

  const refreshHomeFeed = useCallback(
    async (force = false) => {
      setHomeFeedLoading(true);
      setHomeFeedError(null);
      if (force) {
        setCarouselSessionSeed(
          (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
        );
      }
      void refreshCarouselPool(force);
      try {
        const feed = await fetchSpotifyHome(force);
        setHomeFeed(feed);
        if (feed.recentlyPlayed.length > 0 || feed.topTracks.length > 0) {
          registerTracks([...feed.recentlyPlayed, ...feed.topTracks]);
        }
        // Sync saved album IDs from Spotify user library when available
        if (feed.savedAlbums.length > 0) {
          setSavedAlbums((prev) => {
            const merged = new Set(prev);
            for (const alb of feed.savedAlbums) {
              merged.add(alb.id);
            }
            return Array.from(merged);
          });
        }
      } catch (err) {
        if (err instanceof SpotifyServiceError && err.status === 401) {
          setHomeFeed(null);
          setHomeFeedError(null);
          return;
        }
        setHomeFeedError(
          err instanceof Error
            ? err.message
            : 'Unable to load Spotify home discovery right now.'
        );
      } finally {
        setHomeFeedLoading(false);
      }
    },
    [refreshCarouselPool, registerTracks]
  );

  const refreshDiscover = useCallback(
    async (force = false) => {
      if (discoverAbortRef.current) {
        discoverAbortRef.current.abort();
      }
      const controller = new AbortController();
      discoverAbortRef.current = controller;
      const reqSeq = ++discoverReqSeqRef.current;

      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const data = await fetchSpotifyDiscover(force, controller.signal);
        if (controller.signal.aborted || discoverReqSeqRef.current !== reqSeq) {
          return;
        }
        setDiscoverData(data);
        const tracksToRegister = [
          ...data.freshTracks,
          ...data.curatedShelves.flatMap((s) => s.tracks),
        ];
        if (tracksToRegister.length > 0) {
          registerTracks(tracksToRegister);
        }
      } catch (err) {
        if (controller.signal.aborted || discoverReqSeqRef.current !== reqSeq) {
          return;
        }
        if (err instanceof SpotifyServiceError && err.status === 401) {
          setDiscoverData(null);
          setDiscoverError(null);
          return;
        }
        setDiscoverError(
          err instanceof Error
            ? err.message
            : 'Unable to load Spotify Discover right now.'
        );
      } finally {
        if (!controller.signal.aborted && discoverReqSeqRef.current === reqSeq) {
          setDiscoverLoading(false);
        }
      }
    },
    [registerTracks]
  );

  const refreshCarouselDiscovery = useCallback(() => {
    setCarouselPoolError(null);
    setCarouselSessionSeed(
      (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
    );
    void refreshHomeFeed(true);
  }, [refreshHomeFeed]);

  const refreshSpotifyCompatibility = useCallback(async () => {
    const compat = await probeDrmPlaybackCapabilities();
    setSpotifyCompatibility((prev) => ({
      ...compat,
      sdkFailureCode: prev.sdkFailureCode ?? compat.sdkFailureCode,
      sdkFailureMessage: prev.sdkFailureMessage ?? compat.sdkFailureMessage,
    }));
    return compat;
  }, []);

  const refreshSpotifyDevices = useCallback(async (): Promise<
    SpotifyConnectDevice[]
  > => {
    const spAuth = spotifyStatusRef.current;
    if (!spAuth?.authenticated || normalizeSpotifyTier(spAuth) !== 'premium') {
      setSpotifyDevices([]);
      setActiveConnectDevice(null);
      setSpotifyDevicesLoading(false);
      return [];
    }
    setSpotifyDevicesLoading(true);
    try {
      const devices = await fetchSpotifyDevices();
      setSpotifyDevices(devices);
      const activeExternal = devices.find((d) => d.isActive && !d.isRestricted);
      setActiveConnectDevice(activeExternal ?? devices.find((d) => d.isActive) ?? null);
      if (activeExternal) {
        setSelectedConnectDeviceId((prev) => prev ?? activeExternal.id);
      } else if (devices.length > 0) {
        const firstPlayable = devices.find((d) => !d.isRestricted);
        if (firstPlayable) {
          setSelectedConnectDeviceId((prev) =>
            prev && devices.some((d) => d.id === prev) ? prev : firstPlayable.id
          );
        }
      }
      return devices;
    } catch {
      return [];
    } finally {
      setSpotifyDevicesLoading(false);
    }
  }, []);

  const transferToConnectDevice = useCallback(
    async (deviceId: string, play = true): Promise<boolean> => {
      const spAuth = spotifyStatusRef.current;
      if (!spAuth?.authenticated || normalizeSpotifyTier(spAuth) !== 'premium') {
        setPlaybackError(
          translate(languageRef.current, 'playback.errPremiumRequired')
        );
        return false;
      }
      try {
        await transferSpotifyPlayback(deviceId, play);
        setSelectedConnectDeviceId(deviceId);
        await refreshSpotifyDevices();
        return true;
      } catch (err) {
        setPlaybackError(
          err instanceof Error
            ? err.message
            : 'Unable to transfer playback to selected Spotify device.'
        );
        return false;
      }
    },
    [refreshSpotifyDevices]
  );

  const lastSpotifyStatusSyncAtRef = useRef<number>(0);

  const refreshSpotifyStatus = useCallback(async () => {
    const st = await fetchSpotifyStatusStrict();
    // Preserve current state on transient network / 5xx server hiccups so Spotify never falsely disconnects
    if (!st) return;
    lastSpotifyStatusSyncAtRef.current = Date.now();
    setSpotifyStatus(st);
    setSpotifyClientCacheScope(
      userRef.current?.id ?? null,
      st.authenticated ? st.userId ?? null : null
    );
    if (st.authenticated) {
      const nextSpUserId = st.userId || null;
      const accountSwitched = Boolean(
        lastSpotifyAccountIdRef.current &&
          nextSpUserId &&
          lastSpotifyAccountIdRef.current !== nextSpUserId
      );
      const justConnected = !wasSpotifyAuthRef.current;
      if (accountSwitched || justConnected) {
        if (accountSwitched) {
          await clearAllPersistentCache();
        }
        setCarouselPool(null);
        setCarouselPoolError(null);
        setCarouselSessionSeed(
          (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
        );
      }
      wasSpotifyAuthRef.current = true;
      lastSpotifyAccountIdRef.current = nextSpUserId;
      await Promise.all([
        refreshHomeFeed(accountSwitched || justConnected),
        refreshRecentlyPlayed(accountSwitched || justConnected),
      ]);
      void refreshDiscover(accountSwitched || justConnected);
      if (normalizeSpotifyTier(st) === 'premium') {
        void refreshSpotifyDevices();
      } else {
        setSpotifyDevices([]);
        setActiveConnectDevice(null);
      }
    } else {
      if (carouselPoolAbortRef.current) {
        carouselPoolAbortRef.current.abort();
      }
      if (discoverAbortRef.current) {
        discoverAbortRef.current.abort();
      }
      clearAdState();
      wasSpotifyAuthRef.current = false;
      lastSpotifyAccountIdRef.current = null;
      await clearAllPersistentCache();
      setCarouselPool(null);
      setCarouselPoolLoading(false);
      setCarouselPoolError(null);
      setHomeFeed(null);
      setHomeFeedError(null);
      setDiscoverData(null);
      setDiscoverLoading(false);
      setDiscoverError(null);
      setRecentlyPlayedHistory([]);
      setRecentlyPlayedError(null);
      setRecentlyPlayedNeedsScope(false);
      setRecentlyPlayedLastSyncedAt(null);
      setArtistReleases([]);
      setSpotifyDevices([]);
      setActiveConnectDevice(null);
    }
  }, [clearAdState, refreshDiscover, refreshHomeFeed, refreshRecentlyPlayed, refreshSpotifyDevices]);

  const sanitizeTrackForPersistence = useCallback((tr: Track): Track => {
    const cleanAudio =
      tr.audioUrl && !tr.audioUrl.startsWith('blob:') ? tr.audioUrl : undefined;
    const cleanVideo =
      tr.videoUrl && !tr.videoUrl.startsWith('blob:') ? tr.videoUrl : undefined;
    const cleanArtwork =
      tr.artwork && !tr.artwork.startsWith('blob:') ? tr.artwork : '';
    const cleanOfficialArtwork =
      tr.officialArtwork && !tr.officialArtwork.startsWith('blob:')
        ? tr.officialArtwork
        : null;
    return {
      ...tr,
      audioUrl: cleanAudio,
      videoUrl: cleanVideo,
      artwork: cleanArtwork,
      officialArtwork: cleanOfficialArtwork,
      lyrics: null,
    };
  }, []);

  const createUnavailableFallbackTrack = useCallback((trackId: string): Track => {
    const isSpotify = trackId.startsWith('sp-trk-');
    const spId = isSpotify ? trackId.replace(/^sp-trk-/, '') : undefined;
    return {
      id: trackId,
      sourceType: isSpotify ? 'spotify' : 'local',
      spotifyId: spId,
      spotifyUri: spId ? `spotify:track:${spId}` : undefined,
      isPlayable: false,
      title: isSpotify ? 'Spotify Track' : 'Local Track',
      artistId: '',
      artistName: 'Unavailable',
      albumId: '',
      albumTitle: '',
      trackNumber: 0,
      duration: 0,
      artwork: '',
      genre: '',
      sourceLabel: isSpotify ? 'Spotify' : 'Local',
      lyrics: null,
    };
  }, []);

  const pruneTrackMapForPersistence = useCallback(
    (
      trackMap: Record<string, Track>,
      favIds: string[],
      plList: Playlist[],
      queueIdsOverride?: {
        manualQueue?: ManualQueueItem[];
        queue?: string[];
        currentTrackId?: string | null;
      }
    ): Record<string, Track> => {
      const mQueue = queueIdsOverride?.manualQueue ?? manualQueueRef.current;
      const ctxQueue = queueIdsOverride?.queue ?? queueRef.current;
      const curId =
        queueIdsOverride?.currentTrackId !== undefined
          ? queueIdsOverride.currentTrackId
          : currentTrackIdRef.current;
      const keepIds = new Set<string>([
        ...mQueue.map((m) => m.trackId),
        ...ctxQueue,
        ...(curId ? [curId] : []),
        ...favIds,
        ...plList.flatMap((p) => p.trackIds),
      ]);
      const pruned: Record<string, Track> = {};
      for (const id of keepIds) {
        const tr =
          trackMap[id] ??
          liveRegisteredTracksRef.current.get(id) ??
          allTracksMapRef.current.get(id);
        if (tr) pruned[id] = sanitizeTrackForPersistence(tr);
      }
      return pruned;
    },
    [sanitizeTrackForPersistence]
  );

  const serverStateVersionRef = useRef<number>(0);
  const restoredResumeSeekRef = useRef<{
    trackId: string;
    positionSec: number;
  } | null>(null);
  const persistedPlaybackPosRef = useRef<number>(0);
  const setCurrentTimeRef = useRef<
    (nextOrUpdater: number | ((prev: number) => number)) => void
  >(() => {});
  const [queuePositionCommitTick, setQueuePositionCommitTick] = useState<number>(0);
  const saveMutexRef = useRef<Promise<void>>(Promise.resolve());
  const autoSaveRetryAttemptRef = useRef<number>(0);
  const autoSaveRetryTimerRef = useRef<number | null>(null);
  const hydrationSeqRef = useRef<number>(0);

  const syncUserPayloadRef = useRef<{
    userId: string;
    payload: UserAccountDataPayload;
    signature: string;
    settingsJson: string;
    restSig: string;
  } | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const lastSyncedSettingsJsonRef = useRef<string | null>(null);
  const lastSyncedRestSigRef = useRef<string | null>(null);
  const clientWriteSeqRef = useRef<number>(0);
  const bootAuthPendingRetryRef = useRef<boolean>(false);

  const resetClientSessionState = useCallback((preserveLanguage = true) => {
    mainPlaybackEpochRef.current += 1;
    quickPreviewActiveRef.current = false;
    hydrationSeqRef.current += 1;
    hydratedUserIdRef.current = null;
    accountHydrationStatusRef.current = 'UNAUTHENTICATED';
    setAccountHydrationStatus('UNAUTHENTICATED');
    setAccountHydrationError(null);
    setAccountSaveStatus('idle');
    setAccountSaveError(null);
    serverStateVersionRef.current = 0;
    restoredResumeSeekRef.current = null;
    persistedPlaybackPosRef.current = 0;
    autoSaveRetryAttemptRef.current = 0;
    if (autoSaveRetryTimerRef.current !== null) {
      window.clearTimeout(autoSaveRetryTimerRef.current);
      autoSaveRetryTimerRef.current = null;
    }
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    try {
      if (spotifySdkRef.current) {
        spotifySdkRef.current.destroy();
        spotifySdkRef.current = null;
      }
    } catch {
      // Ignore SDK disconnect error
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (podcastAudioRef.current) {
      podcastAudioRef.current.pause();
      podcastAudioRef.current.src = '';
    }
    setSpotifyModeSynced('none');
    loadedSpotifyTrackIdRef.current = null;
    loadedLocalTrackIdRef.current = null;
    loadedPodcastTrackIdRef.current = null;
    shouldAutoPlayPodcastRef.current = false;
    restoredEpisodeResumeSecRef.current = null;
    setSelectedPodcastId(null);
    setSelectedPodcastFeedUrl(null);
    setPodcastLibrary({
      followed: [],
      savedEpisodes: [],
      continueListening: [],
      history: [],
    });
    setSongRatingsMap({});
    setRankingAlbumCatalogMap({});
    setRankingPreferences(createDefaultRankingsPreferences());
    setRankingsLoading(false);
    setRankingsHydrated(false);
    rankingsHydratedRef.current = false;
    setRankingsSaving(false);
    setRankingsSaveStatus('idle');
    setRankingsError(null);
    setRatingModalTarget(null);
    setRatingHistory([]);
    setRankingReviewsMap({});
    setShowcaseTarget(null);
    setRankingsSharePayload(null);
    syncedAlbumMetaSigRef.current = {};
    rankingsFetchSeqRef.current += 1;
    rankingsMutationEpochRef.current += 1;
    rankingsLastFetchedAtRef.current = 0;
    rankingsLastServerEventAtRef.current = 0;
    lastFailedRankingsMutationRef.current = null;
    if (rankingsSaveStatusTimerRef.current !== null) {
      window.clearTimeout(rankingsSaveStatusTimerRef.current);
      rankingsSaveStatusTimerRef.current = null;
    }
    if (rankingsWsDebounceTimerRef.current !== null) {
      window.clearTimeout(rankingsWsDebounceTimerRef.current);
      rankingsWsDebounceTimerRef.current = null;
    }
    if (rankingPrefsSaveTimerRef.current !== null) {
      window.clearTimeout(rankingPrefsSaveTimerRef.current);
      rankingPrefsSaveTimerRef.current = null;
    }
    liveRegisteredTracksRef.current.clear();
    queueRef.current = [];
    queueIndexRef.current = -1;
    setQueue([]);
    setQueueIndex(-1);
    setQueueContextLabel(null);
    manualQueueRef.current = [];
    setManualQueue([]);
    activeManualUidRef.current = null;
    setActiveManualUid(null);
    activeManualIdxFallbackRef.current = 0;
    setShuffle(false);
    setRepeat('off');
    setLastPlaylistContext(null);
    setCurrentTrackId(null);
    setIsPlaying(false);
    setCurrentTimeRef.current(0);
    setDuration(0);
    setPlaybackError(null);
    setAutoplayBlocked(false);
    wsSyncVersionRef.current = 0;
    setWsPlaybackConnected(false);
    setConnectedPlaybackDevices([]);
    setPlaybackOwnershipMeta({
      ownerDeviceId: null,
      ownerDeviceLabel: null,
      ownerPlatform: null,
      remoteIsPlaying: false,
      syncVersion: 0,
    });
    if (wsPlaybackRef.current) {
      try {
        wsPlaybackRef.current.close();
      } catch {
        // Ignore WS close failure
      }
      wsPlaybackRef.current = null;
    }
    setSpotifyClientCacheScope(null, null);
    clearAdState();
    setSpotifyStatus(null);
    setSpotifyDevices([]);
    setSelectedConnectDeviceId(null);
    if (carouselPoolAbortRef.current) {
      carouselPoolAbortRef.current.abort();
    }
    if (discoverAbortRef.current) {
      discoverAbortRef.current.abort();
    }
    wasSpotifyAuthRef.current = false;
    lastSpotifyAccountIdRef.current = null;
    setCarouselPool(null);
    setCarouselPoolLoading(false);
    setCarouselPoolError(null);
    setCarouselSessionSeed(
      (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
    );
    setHomeFeed(null);
    setHomeFeedError(null);
    setDiscoverData(null);
    setDiscoverLoading(false);
    setDiscoverError(null);
    setActiveConnectDevice(null);
    setRecentlyPlayedHistory([]);
    setArtistReleases([]);
    setActiveView('home');
    setHomeSurfaceMode('stage');
    setHistory([]);
    setPreviewSettings(null);
    setFavorites([]);
    setSavedAlbums([]);
    setPlaylists([]);
    setPlaylistUsage({});
    setPlaylistSortPrefs(loadAllPlaylistSortPreferences());
    setShareModalTrack(null);
    setShareModalCanvasUrl(null);
    setSavedTrackMap({});
    setServerLocalTracks([]);
    setTransientLocalTracks([]);
    setLocalTracksLoading(false);
    setLocalLibraryQuota({
      usedBytes: 0,
      quotaBytes: 250 * 1024 * 1024,
      maxFileBytes: 30 * 1024 * 1024,
      storage: null,
    });
    setEditingLocalTrack(null);
    setLyricsOverrides({});
    setMetadataOverrides({});
    setPendingLocalMigration(null);
    setSettings((prev) => ({
      ...DEFAULT_SETTINGS,
      language: preserveLanguage ? prev.language : readPreferredLanguage(),
    }));
  }, []);

  // Single serialized account save queue: coordinates debounced edits, immediate explicit saves,
  // logout flushes, and deterministic 409 STALE_STATE_WRITE recovery without losing local changes.
  const runSerializedAccountSave = useCallback(
    (options?: {
      overrideSettings?: VybeSettings;
      includeLivePosition?: boolean;
      forceIfUnsynced?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      const execute = async (): Promise<{ ok: boolean; error?: string }> => {
        const activeUser = userRef.current;
        const normalizedOverride = options?.overrideSettings
          ? normalizeVybeSettings(options.overrideSettings)
          : undefined;
        const errLang: AppLanguage =
          normalizedOverride?.language === 'en' ||
          normalizedOverride?.language === 'es'
            ? normalizedOverride.language
            : languageRef.current;

        if (!activeUser) {
          return { ok: true };
        }

        // Strict safety invariant: NEVER persist defaults or state before server hydration succeeds
        if (
          hydratedUserIdRef.current !== activeUser.id ||
          accountHydrationStatusRef.current !== 'READY'
        ) {
          const msg = translate(errLang, 'persistence.hydrationNotReady');
          setAccountSaveStatus('error');
          setAccountSaveError(msg);
          return { ok: false, error: msg };
        }

        const pendingSnapshot = syncUserPayloadRef.current;
        const payloadToSend: UserAccountDataPayload =
          pendingSnapshot && pendingSnapshot.userId === activeUser.id
            ? {
                ...pendingSnapshot.payload,
                ...(normalizedOverride ? { settings: normalizedOverride } : {}),
              }
            : normalizedOverride
              ? { settings: normalizedOverride }
              : {};

        if (
          options?.includeLivePosition &&
          payloadToSend.playbackQueue &&
          currentTrackIdRef.current
        ) {
          const livePos = Number(
            Math.max(0, playbackTimeRef.current).toFixed(2)
          );
          persistedPlaybackPosRef.current = livePos;
          payloadToSend.playbackQueue = {
            ...payloadToSend.playbackQueue,
            playbackPositionSec: livePos,
            updatedAt: Date.now(),
          };
        }

        if (Object.keys(payloadToSend).length === 0) {
          return { ok: true };
        }

        const sentSettingsJson =
          payloadToSend.settings !== undefined
            ? JSON.stringify(payloadToSend.settings)
            : lastSyncedSettingsJsonRef.current;

        const sentRestSig =
          pendingSnapshot && pendingSnapshot.userId === activeUser.id
            ? options?.includeLivePosition && payloadToSend.playbackQueue
              ? JSON.stringify({
                  favorites: payloadToSend.favorites ?? [],
                  savedAlbums: payloadToSend.savedAlbums ?? [],
                  playlists: payloadToSend.playlists ?? [],
                  lyricsOverrides: payloadToSend.lyricsOverrides ?? {},
                  metadataOverrides: payloadToSend.metadataOverrides ?? {},
                  trackCache: payloadToSend.trackCache ?? {},
                  playlistSortPrefs: payloadToSend.playlistSortPrefs ?? {},
                  playbackQueue: payloadToSend.playbackQueue,
                })
              : pendingSnapshot.restSig
            : lastSyncedRestSigRef.current;

        if (
          !options?.forceIfUnsynced &&
          !normalizedOverride &&
          sentSettingsJson === lastSyncedSettingsJsonRef.current &&
          sentRestSig === lastSyncedRestSigRef.current
        ) {
          return { ok: true };
        }

        setAccountSaveStatus('saving');
        setAccountSaveError(null);

        const performPut = async (
          expectedVersion: number,
          overridePayload?: UserAccountDataPayload
        ) => {
          const seq = ++clientWriteSeqRef.current;
          return fetch('/api/user/data', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'include',
            body: JSON.stringify({
              ...(overridePayload ?? payloadToSend),
              expectedStateVersion: expectedVersion,
              clientWriteSeq: seq,
            }),
          });
        };

        try {
          let effectivePayload = payloadToSend;
          let res = await performPut(serverStateVersionRef.current, effectivePayload);
          let body = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            stateVersion?: number;
            currentStateVersion?: number;
            latestPlaybackQueue?: PersistedPlaybackQueueState | null;
            latestPlaylistSortPrefs?: PlaylistSortPrefsMap;
            error?: string;
            message?: string;
          };

          // Conflict-safe 409 STALE_STATE_WRITE recovery: never blindly overwrite another active
          // device's newer playback state! Adopt authoritative playback if another device owns playback.
          if (res.status === 409 || body.error === 'STALE_STATE_WRITE') {
            let refreshedVersion =
              typeof body.currentStateVersion === 'number' &&
              Number.isFinite(body.currentStateVersion)
                ? body.currentStateVersion
                : serverStateVersionRef.current;
            let serverLatestPlayback = body.latestPlaybackQueue;
            let serverLatestSortPrefs = body.latestPlaylistSortPrefs;

            if (serverLatestPlayback === undefined) {
              try {
                const latestRes = await fetch('/api/user/data', {
                  credentials: 'include',
                  cache: 'no-store',
                });
                if (latestRes.ok) {
                  const latestData = (await latestRes.json().catch(() => ({}))) as {
                    stateVersion?: number;
                    playbackQueue?: PersistedPlaybackQueueState | null;
                    playlistSortPrefs?: PlaylistSortPrefsMap;
                  };
                  if (
                    typeof latestData.stateVersion === 'number' &&
                    Number.isFinite(latestData.stateVersion)
                  ) {
                    refreshedVersion = latestData.stateVersion;
                  }
                  serverLatestPlayback = latestData.playbackQueue;
                  serverLatestSortPrefs = latestData.playlistSortPrefs;
                }
              } catch {
                // Fall back to currentStateVersion returned in 409 body
              }
            }

            serverStateVersionRef.current = Math.max(
              serverStateVersionRef.current,
              refreshedVersion
            );

            // Protect another active device's newer playback state from stale overwrites
            if (
              hasOtherActiveOwnerRef.current &&
              serverLatestPlayback &&
              !isPlayingRef.current
            ) {
              const { playbackQueue: _omitQueue, ...restWithoutPlayback } =
                effectivePayload;
              effectivePayload = restWithoutPlayback;
            }
            if (serverLatestSortPrefs && effectivePayload.playlistSortPrefs) {
              effectivePayload = {
                ...effectivePayload,
                playlistSortPrefs: {
                  ...serverLatestSortPrefs,
                  ...effectivePayload.playlistSortPrefs,
                },
              };
            }

            if (Object.keys(effectivePayload).length === 0) {
              setAccountSaveStatus('saved');
              setAccountSaveError(null);
              return { ok: true };
            }

            res = await performPut(serverStateVersionRef.current, effectivePayload);
            body = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              stateVersion?: number;
              currentStateVersion?: number;
              latestPlaybackQueue?: PersistedPlaybackQueueState | null;
              latestPlaylistSortPrefs?: PlaylistSortPrefsMap;
              error?: string;
              message?: string;
            };
          }

          if (!res.ok) {
            const code = body.error || '';
            let errMsg = translate(errLang, 'settings.unsavedSaveError');
            if (res.status === 401 || code === 'AUTH_REQUIRED') {
              errMsg = translate(errLang, 'settings.saveErrorAuth');
            } else if (res.status === 403 || code === 'FORBIDDEN_ORIGIN') {
              errMsg = translate(errLang, 'settings.saveErrorOrigin');
            } else if (res.status === 413 || code === 'PAYLOAD_TOO_LARGE') {
              errMsg = translate(errLang, 'settings.saveErrorPayload');
            } else if (
              res.status === 400 ||
              code === 'VALIDATION_ERROR' ||
              code === 'INVALID_JSON'
            ) {
              errMsg =
                body.message || translate(errLang, 'settings.saveErrorValidation');
            } else if (res.status >= 500 || code === 'DATABASE_ERROR') {
              errMsg = translate(errLang, 'settings.saveErrorDatabase');
            } else if (body.message) {
              errMsg = body.message;
            }
            setAccountSaveStatus('error');
            setAccountSaveError(errMsg);
            return { ok: false, error: errMsg };
          }

          if (typeof body.stateVersion === 'number') {
            serverStateVersionRef.current = Math.max(
              serverStateVersionRef.current,
              body.stateVersion
            );
          }
          if (effectivePayload.settings) {
            writeUserScopedStorage(activeUser.id, 'settings', effectivePayload.settings);
          }
          if (sentSettingsJson !== null) {
            lastSyncedSettingsJsonRef.current = sentSettingsJson;
          }
          if (sentRestSig !== null) {
            lastSyncedRestSigRef.current = sentRestSig;
          }
          autoSaveRetryAttemptRef.current = 0;
          if (autoSaveRetryTimerRef.current !== null) {
            window.clearTimeout(autoSaveRetryTimerRef.current);
            autoSaveRetryTimerRef.current = null;
          }
          setAccountSaveStatus('saved');
          setAccountSaveError(null);
          return { ok: true };
        } catch {
          const errMsg = translate(errLang, 'settings.saveErrorNetwork');
          setAccountSaveStatus('error');
          setAccountSaveError(errMsg);
          return { ok: false, error: errMsg };
        }
      };

      const queued = saveMutexRef.current.then(execute, execute);
      saveMutexRef.current = queued.then(
        () => undefined,
        () => undefined
      );
      return queued;
    },
    []
  );

  const flushUserDataNow = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    return runSerializedAccountSave({ includeLivePosition: true });
  }, [runSerializedAccountSave]);

  const hydrateUserAccount = useCallback(
    async (nextUser: VybeUserProfile) => {
      const seq = ++hydrationSeqRef.current;
      hydratedUserIdRef.current = null;
      accountHydrationStatusRef.current = 'LOADING_ACCOUNT_DATA';
      setAccountHydrationStatus('LOADING_ACCOUNT_DATA');
      setAccountHydrationError(null);
      if (!startupCompletedRef.current) {
        setStartupError(null);
        setStartupPhase('syncing_library');
      }
      setAccountSaveStatus('idle');
      setAccountSaveError(null);
      setRankingsHydrated(false);
      rankingsHydratedRef.current = false;
      setRankingsLoading(true);
      setRankingsError(null);
      setRankingsSaveStatus('idle');
      serverStateVersionRef.current = 0;
      restoredResumeSeekRef.current = null;
      persistedPlaybackPosRef.current = 0;
      await clearAllPersistentCache();

      if (seq !== hydrationSeqRef.current) return;

      const preferredLang = readPreferredLanguage();
      let loadedFromServer = false;
      let appliedServerState = false;
      let loadFailedError: string | null = null;
      let resolvedSettings = normalizeVybeSettings({
        ...DEFAULT_SETTINGS,
        language: preferredLang,
      });
      let resolvedFavorites: string[] = [];
      let resolvedSavedAlbums: string[] = [];
      let resolvedPlaylists: Playlist[] = [];
      let resolvedLyricsOverrides: Record<string, TrackLyricsOverride> = {};
      let resolvedMetadataOverrides: Record<string, TrackMetadataOverride> = {};
      let resolvedTrackCache: Record<string, Track> = {};
      let resolvedPlaylistUsage: Record<string, PlaylistUsageRecord> = {};
      let resolvedPlaylistSortPrefs: PlaylistSortPrefsMap = {};
      let resolvedPlaybackQueue: PersistedPlaybackQueueState | null = null;

      // Retry transient 502/503/504/network errors while Preview/DB restarts before giving up
      const retryDelays = [0, 600, 1400];
      for (let i = 0; i < retryDelays.length; i++) {
        if (retryDelays[i] > 0) {
          await new Promise((r) => window.setTimeout(r, retryDelays[i]));
        }
        if (seq !== hydrationSeqRef.current) return;
        try {
          const res = await fetch('/api/user/data', {
            credentials: 'include',
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json()) as UserAccountDataPayload & {
              hasSavedState?: boolean;
            };
            serverStateVersionRef.current =
              typeof data.stateVersion === 'number' &&
              Number.isFinite(data.stateVersion)
                ? data.stateVersion
                : 0;
            if (data.playlistUsage && typeof data.playlistUsage === 'object') {
              resolvedPlaylistUsage = data.playlistUsage;
            }
            loadedFromServer = true;
            loadFailedError = null;
            if (data.hasSavedState) {
              appliedServerState = true;
              resolvedSettings = normalizeVybeSettings(
                data.settings ?? { ...DEFAULT_SETTINGS, language: preferredLang }
              );
              resolvedFavorites = Array.isArray(data.favorites) ? data.favorites : [];
              resolvedSavedAlbums = Array.isArray(data.savedAlbums)
                ? data.savedAlbums
                : [];
              resolvedPlaylists = Array.isArray(data.playlists) ? data.playlists : [];
              resolvedLyricsOverrides =
                data.lyricsOverrides && typeof data.lyricsOverrides === 'object'
                  ? data.lyricsOverrides
                  : {};
              resolvedMetadataOverrides =
                data.metadataOverrides &&
                typeof data.metadataOverrides === 'object'
                  ? data.metadataOverrides
                  : {};
              resolvedTrackCache =
                data.trackCache && typeof data.trackCache === 'object'
                  ? data.trackCache
                  : {};
              if (
                data.playlistSortPrefs &&
                typeof data.playlistSortPrefs === 'object'
              ) {
                resolvedPlaylistSortPrefs = data.playlistSortPrefs;
              }
              if (data.playbackQueue && typeof data.playbackQueue === 'object') {
                resolvedPlaybackQueue = data.playbackQueue;
              }
            }
            break;
          }
          if (res.status === 401) {
            // Session expired/invalid — do not hydrate
            resetClientSessionState(true);
            setUser(null);
            return;
          }
          loadFailedError = translate(preferredLang, 'persistence.loadFailedRetry');
          if (res.status < 500 && res.status !== 429) {
            break;
          }
        } catch {
          loadFailedError = translate(preferredLang, 'persistence.loadFailedRetry');
        }
      }

      if (seq !== hydrationSeqRef.current) return;

      // CRITICAL PROTECTION: If server failed to answer HTTP 200, NEVER allow auto-save of defaults!
      // Optionally render cached read-only state if available locally while staying in ERROR state.
      if (!loadedFromServer) {
        const cachedSettings = readUserScopedStorage<VybeSettings | null>(
          nextUser.id,
          'settings',
          null
        );
        const cachedQueue = readUserScopedStorage<PersistedPlaybackQueueState | null>(
          nextUser.id,
          'playbackQueue',
          null
        );
        if (cachedSettings || cachedQueue) {
          resolvedSettings = normalizeVybeSettings(
            cachedSettings ?? { ...DEFAULT_SETTINGS, language: preferredLang }
          );
          resolvedFavorites = readUserScopedStorage<string[]>(
            nextUser.id,
            'favorites',
            []
          );
          resolvedSavedAlbums = readUserScopedStorage<string[]>(
            nextUser.id,
            'savedAlbums',
            []
          );
          resolvedPlaylists = readUserScopedStorage<Playlist[]>(
            nextUser.id,
            'playlists',
            []
          );
          resolvedLyricsOverrides = readUserScopedStorage<
            Record<string, TrackLyricsOverride>
          >(nextUser.id, 'lyricsOverrides', {});
          resolvedMetadataOverrides = readUserScopedStorage<
            Record<string, TrackMetadataOverride>
          >(nextUser.id, 'metadataOverrides', {});
          resolvedTrackCache = readUserScopedStorage<Record<string, Track>>(
            nextUser.id,
            'trackCache',
            {}
          );
          resolvedPlaylistUsage = readUserScopedStorage<
            Record<string, PlaylistUsageRecord>
          >(nextUser.id, 'playlistUsage', {});
          resolvedPlaylistSortPrefs = readUserScopedStorage<PlaylistSortPrefsMap>(
            nextUser.id,
            'playlistSortPrefs',
            {}
          );
          resolvedPlaybackQueue = cachedQueue;

          setSettings(resolvedSettings);
          setFavorites(resolvedFavorites);
          setSavedAlbums(resolvedSavedAlbums);
          setPlaylists(resolvedPlaylists);
          setLyricsOverrides(resolvedLyricsOverrides);
          setMetadataOverrides(resolvedMetadataOverrides);
          setSavedTrackMap(resolvedTrackCache);
          setPlaylistUsage(resolvedPlaylistUsage);
          setPlaylistSortPrefs(resolvedPlaylistSortPrefs);
          if (resolvedPlaybackQueue?.homeSurfaceMode === 'feed' || resolvedPlaybackQueue?.homeSurfaceMode === 'stage') {
            setHomeSurfaceMode(resolvedPlaybackQueue.homeSurfaceMode);
          }
          if (typeof resolvedPlaybackQueue?.isQueueOpen === 'boolean') {
            setIsQueueOpen(resolvedPlaybackQueue.isQueueOpen);
          }
          if (resolvedPlaybackQueue?.lastPlaylistContext) {
            setLastPlaylistContext(resolvedPlaybackQueue.lastPlaylistContext);
          }
        }
        hydratedUserIdRef.current = null;
        accountHydrationStatusRef.current = 'ERROR';
        setAccountHydrationStatus('ERROR');
        setAccountHydrationError(
          loadFailedError || translate(preferredLang, 'persistence.loadFailedRetry')
        );
        bootAuthPendingRetryRef.current = false;
        setUser(nextUser);
        return;
      }

      // Normalize playbackQueue state (never auto-play on restore; preserve unavailable tracks)
      const legacyManualFallback = !resolvedPlaybackQueue
        ? readUserScopedStorage<ManualQueueItem[]>(nextUser.id, 'manualQueue', [])
        : [];
      const rawManual = resolvedPlaybackQueue?.manualQueue ?? legacyManualFallback;
      const restoredManualQueue = Array.isArray(rawManual)
        ? rawManual
            .filter(
              (m) =>
                m &&
                typeof m.uid === 'string' &&
                typeof m.trackId === 'string' &&
                !m.syncedRemote
            )
            .map((m) => ({
              uid: m.uid,
              trackId: m.trackId,
              addedAt:
                typeof m.addedAt === 'number' && Number.isFinite(m.addedAt)
                  ? m.addedAt
                  : Date.now(),
            }))
        : [];

      const restoredQueue = Array.isArray(resolvedPlaybackQueue?.queue)
        ? resolvedPlaybackQueue.queue.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        : [];

      const rawRestoredIdx =
        typeof resolvedPlaybackQueue?.queueIndex === 'number' &&
        Number.isFinite(resolvedPlaybackQueue.queueIndex)
          ? Math.trunc(resolvedPlaybackQueue.queueIndex)
          : -1;
      const restoredQueueIndex =
        restoredQueue.length === 0
          ? -1
          : Math.max(-1, Math.min(rawRestoredIdx, restoredQueue.length - 1));

      const restoredActiveManualUid =
        typeof resolvedPlaybackQueue?.activeManualUid === 'string' &&
        restoredManualQueue.some(
          (m) => m.uid === resolvedPlaybackQueue.activeManualUid
        )
          ? resolvedPlaybackQueue.activeManualUid
          : null;

      const restoredActiveManualIdxFallback =
        typeof resolvedPlaybackQueue?.activeManualIdxFallback === 'number' &&
        Number.isFinite(resolvedPlaybackQueue.activeManualIdxFallback)
          ? Math.max(
              0,
              Math.min(
                Math.trunc(resolvedPlaybackQueue.activeManualIdxFallback),
                Math.max(0, restoredManualQueue.length - 1)
              )
            )
          : 0;

      const restoredCurrentTrackId =
        typeof resolvedPlaybackQueue?.currentTrackId === 'string' &&
        resolvedPlaybackQueue.currentTrackId.trim()
          ? resolvedPlaybackQueue.currentTrackId.trim()
          : null;

      const restoredQueueContextLabel =
        typeof resolvedPlaybackQueue?.queueContextLabel === 'string' &&
        resolvedPlaybackQueue.queueContextLabel.trim()
          ? resolvedPlaybackQueue.queueContextLabel.trim()
          : null;

      const restoredShuffle = resolvedPlaybackQueue?.shuffle === true;
      const restoredRepeat: RepeatMode =
        resolvedPlaybackQueue?.repeat === 'all' ||
        resolvedPlaybackQueue?.repeat === 'one'
          ? resolvedPlaybackQueue.repeat
          : 'off';

      const restoredPosSec =
        restoredCurrentTrackId &&
        typeof resolvedPlaybackQueue?.playbackPositionSec === 'number' &&
        Number.isFinite(resolvedPlaybackQueue.playbackPositionSec) &&
        resolvedPlaybackQueue.playbackPositionSec >= 0
          ? Number(resolvedPlaybackQueue.playbackPositionSec.toFixed(2))
          : 0;

      const restoredHomeSurfaceMode: HomeSurfaceMode =
        resolvedPlaybackQueue?.homeSurfaceMode === 'feed' ? 'feed' : 'stage';
      const restoredIsQueueOpen: boolean =
        typeof resolvedPlaybackQueue?.isQueueOpen === 'boolean'
          ? resolvedPlaybackQueue.isQueueOpen
          : !responsiveProfile.isMobileViewport;
      const restoredPlaylistCtx: PlaylistContextRef | null =
        resolvedPlaybackQueue?.lastPlaylistContext &&
        typeof resolvedPlaybackQueue.lastPlaylistContext === 'object' &&
        typeof resolvedPlaybackQueue.lastPlaylistContext.id === 'string' &&
        (resolvedPlaybackQueue.lastPlaylistContext.kind === 'local' ||
          resolvedPlaybackQueue.lastPlaylistContext.kind === 'spotify')
          ? {
              kind: resolvedPlaybackQueue.lastPlaylistContext.kind,
              id: resolvedPlaybackQueue.lastPlaylistContext.id,
              ...(typeof resolvedPlaybackQueue.lastPlaylistContext.title === 'string'
                ? { title: resolvedPlaybackQueue.lastPlaylistContext.title }
                : {}),
            }
          : null;

      const toPlayableServerLocal = (lt: Track): Track => ({
        ...lt,
        isPlayable: lt.isPlayable !== false && lt.mediaAvailable !== false,
      });

      let hydratedServerLocalTracks: Track[] = [];
      try {
        const localRes = await fetch('/api/local-tracks', {
          credentials: 'include',
          cache: 'no-store',
        });
        if (localRes.ok) {
          const localData = (await localRes.json()) as LocalTracksLibraryResponse;
          if (Array.isArray(localData.tracks)) {
            hydratedServerLocalTracks = localData.tracks.map(toPlayableServerLocal);
            for (const lt of hydratedServerLocalTracks) {
              liveRegisteredTracksRef.current.set(lt.id, lt);
            }
          }
          setLocalLibraryQuota({
            usedBytes: Number(localData.usedBytes || 0),
            quotaBytes: Number(localData.quotaBytes || 250 * 1024 * 1024),
            maxFileBytes: Number(localData.maxFileBytes || 30 * 1024 * 1024),
            storage: localData.storage || null,
          });
        }
      } catch {
        // Non-fatal: personal local tracks remain accessible on retry
      }

      if (seq !== hydrationSeqRef.current) return;
      setServerLocalTracks(hydratedServerLocalTracks);

      const serverLocalById = new Map(
        hydratedServerLocalTracks.map((lt) => [lt.id, lt])
      );

      // Mark restored local tracks that lost ephemeral blob URLs as unavailable (without deleting them!)
      // while upgrading persistent server local tracks to their fresh authenticated /api/local-tracks/:id/stream URLs.
      const hydratedTrackCache: Record<string, Track> = {};
      for (const [id, rawTr] of Object.entries(resolvedTrackCache)) {
        if (!rawTr || typeof rawTr !== 'object') continue;
        const freshServerLocal = serverLocalById.get(id);
        if (freshServerLocal) {
          hydratedTrackCache[id] = freshServerLocal;
          liveRegisteredTracksRef.current.set(id, freshServerLocal);
          continue;
        }
        const tr: Track = { ...rawTr };
        if (tr.audioUrl?.startsWith('blob:')) delete tr.audioUrl;
        if (tr.videoUrl?.startsWith('blob:')) delete tr.videoUrl;
        if (tr.artwork?.startsWith('blob:')) tr.artwork = '';
        if (tr.officialArtwork?.startsWith('blob:')) tr.officialArtwork = null;
        if (
          tr.sourceType === 'local' &&
          (tr.id.startsWith('local-trk-') || (!tr.audioUrl && !tr.videoUrl))
        ) {
          tr.isPlayable = false;
        }
        hydratedTrackCache[id] = tr;
        liveRegisteredTracksRef.current.set(id, tr);
      }
      for (const lt of hydratedServerLocalTracks) {
        if (!hydratedTrackCache[lt.id]) {
          hydratedTrackCache[lt.id] = lt;
        }
      }

      // Ensure every queued/active track ID always has a resolvable Track object so none are dropped silently
      const neededQueueTrackIds = new Set<string>([
        ...restoredManualQueue.map((m) => m.trackId),
        ...restoredQueue,
        ...(restoredCurrentTrackId ? [restoredCurrentTrackId] : []),
      ]);
      for (const qId of neededQueueTrackIds) {
        if (
          !hydratedTrackCache[qId] &&
          !liveRegisteredTracksRef.current.has(qId) &&
          !allTracksMapRef.current.has(qId)
        ) {
          const fallbackTr = createUnavailableFallbackTrack(qId);
          hydratedTrackCache[qId] = fallbackTr;
          liveRegisteredTracksRef.current.set(qId, fallbackTr);
        }
      }

      const normalizedPersistedQueueSnapshot: PersistedPlaybackQueueState = {
        manualQueue: restoredManualQueue,
        queue: restoredQueue,
        queueIndex: restoredQueueIndex,
        activeManualUid: restoredActiveManualUid,
        activeManualIdxFallback: restoredActiveManualIdxFallback,
        currentTrackId: restoredCurrentTrackId,
        queueContextLabel: restoredQueueContextLabel,
        playbackPositionSec: restoredPosSec,
        shuffle: restoredShuffle,
        repeat: restoredRepeat,
        lastPlaylistContext: restoredPlaylistCtx,
        isQueueOpen: restoredIsQueueOpen,
        homeSurfaceMode: restoredHomeSurfaceMode,
      };

      // Strictly block auto-play on restore
      shouldAutoPlaySpotifyRef.current = false;
      shouldAutoPlayLocalRef.current = false;
      loadedSpotifyTrackIdRef.current = null;
      loadedLocalTrackIdRef.current = null;
      persistedPlaybackPosRef.current = restoredPosSec;
      restoredResumeSeekRef.current =
        restoredCurrentTrackId && restoredPosSec > 0
          ? { trackId: restoredCurrentTrackId, positionSec: restoredPosSec }
          : null;

      manualQueueRef.current = restoredManualQueue;
      setManualQueue(restoredManualQueue);
      activeManualUidRef.current = restoredActiveManualUid;
      setActiveManualUid(restoredActiveManualUid);
      activeManualIdxFallbackRef.current = restoredActiveManualIdxFallback;
      queueRef.current = restoredQueue;
      setQueue(restoredQueue);
      queueIndexRef.current = restoredQueueIndex;
      setQueueIndex(restoredQueueIndex);
      setQueueContextLabel(restoredQueueContextLabel);
      setShuffle(restoredShuffle);
      setRepeat(restoredRepeat);
      setHomeSurfaceMode(restoredHomeSurfaceMode);
      setIsQueueOpen(restoredIsQueueOpen);
      setLastPlaylistContext(restoredPlaylistCtx);
      setIsPlaying(false);
      setCurrentTimeRef.current(restoredPosSec);
      const restoredTrackMeta = restoredCurrentTrackId
        ? hydratedTrackCache[restoredCurrentTrackId] ??
          liveRegisteredTracksRef.current.get(restoredCurrentTrackId) ??
          allTracksMapRef.current.get(restoredCurrentTrackId)
        : null;
      setDuration(restoredTrackMeta?.duration || 0);
      setCurrentTrackId(restoredCurrentTrackId);

      if (appliedServerState) {
        setSettings(resolvedSettings);
        if (
          typeof resolvedSettings.podcastPlaybackSpeed === 'number' &&
          Number.isFinite(resolvedSettings.podcastPlaybackSpeed)
        ) {
          const clampedSpd = Number(
            Math.max(0.75, Math.min(2, resolvedSettings.podcastPlaybackSpeed)).toFixed(2)
          );
          setPodcastPlaybackSpeedState(clampedSpd);
          if (podcastAudioRef.current) {
            podcastAudioRef.current.playbackRate = clampedSpd;
          }
        }
        setFavorites(resolvedFavorites);
        setSavedAlbums(resolvedSavedAlbums);
        setPlaylists(resolvedPlaylists);
        setLyricsOverrides(resolvedLyricsOverrides);
        setMetadataOverrides(resolvedMetadataOverrides);
        setSavedTrackMap(hydratedTrackCache);
        setPlaylistUsage(resolvedPlaylistUsage);
        setPlaylistSortPrefs(resolvedPlaylistSortPrefs);
        setPendingLocalMigration(null);

        // Seed synced refs from hydrated DB state so mount never triggers a redundant PUT
        lastSyncedSettingsJsonRef.current = JSON.stringify(resolvedSettings);
        const prunedInitTracks = pruneTrackMapForPersistence(
          hydratedTrackCache,
          resolvedFavorites,
          resolvedPlaylists,
          {
            manualQueue: restoredManualQueue,
            queue: restoredQueue,
            currentTrackId: restoredCurrentTrackId,
          }
        );
        lastSyncedRestSigRef.current = JSON.stringify({
          favorites: resolvedFavorites,
          savedAlbums: resolvedSavedAlbums,
          playlists: resolvedPlaylists,
          lyricsOverrides: resolvedLyricsOverrides,
          metadataOverrides: resolvedMetadataOverrides,
          trackCache: prunedInitTracks,
          playlistSortPrefs: resolvedPlaylistSortPrefs,
          playbackQueue: normalizedPersistedQueueSnapshot,
        });
      } else {
        setSettings(resolvedSettings);
        setFavorites([]);
        setSavedAlbums([]);
        setPlaylists([]);
        setLyricsOverrides({});
        setMetadataOverrides({});
        setSavedTrackMap(hydratedTrackCache);
        setPlaylistUsage(resolvedPlaylistUsage);
        setPlaylistSortPrefs({});
        lastSyncedSettingsJsonRef.current = null;
        lastSyncedRestSigRef.current = null;

        let dismissed = false;
        try {
          dismissed = Boolean(
            localStorage.getItem(`vybe_mig_done_${nextUser.id}`) ||
              localStorage.getItem('vybe_mig_imported_global')
          );
        } catch {
          dismissed = false;
        }
        if (!dismissed) {
          const legacy = readLegacyMigrationBundle();
          if (legacy) {
            setPendingLocalMigration(legacy.summary);
          }
        }
      }

      bootAuthPendingRetryRef.current = false;
      hydratedUserIdRef.current = nextUser.id;
      accountHydrationStatusRef.current = 'READY';
      setAccountHydrationStatus('READY');
      setAccountHydrationError(null);
      setAccountSaveStatus('saved');
      userRef.current = nextUser;
      setUser(nextUser);
      setSpotifyClientCacheScope(nextUser.id, null);
      if (!startupCompletedRef.current) {
        setStartupPhase('preparing_experience');
      }
      const withBoundedWait = <T,>(promise: Promise<T> | undefined, ms = 12000) => {
        if (!promise) return Promise.resolve(undefined);
        return Promise.race([
          promise.catch(() => undefined),
          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), ms)),
        ]);
      };
      const podcastPromise = refreshPodcastLibraryRef.current?.(nextUser.id);
      const rankingsPromise = refreshRankingsRef.current?.({
        userId: nextUser.id,
        background: false,
      });
      await Promise.all([
        withBoundedWait(refreshSpotifyStatus()),
        withBoundedWait(podcastPromise),
        withBoundedWait(rankingsPromise),
      ]);
    },
    [
      createUnavailableFallbackTrack,
      pruneTrackMapForPersistence,
      refreshSpotifyStatus,
      resetClientSessionState,
      responsiveProfile.isMobileViewport,
    ]
  );

  const retryAccountHydration = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser) return;
    await hydrateUserAccount(activeUser);
  }, [hydrateUserAccount]);

  const hydrateUserAccountRef = useRef(hydrateUserAccount);
  hydrateUserAccountRef.current = hydrateUserAccount;
  const refreshSpotifyCompatibilityRef = useRef(refreshSpotifyCompatibility);
  refreshSpotifyCompatibilityRef.current = refreshSpotifyCompatibility;
  const resetClientSessionStateRef = useRef(resetClientSessionState);
  resetClientSessionStateRef.current = resetClientSessionState;

  // Initial auth bootstrap, DRM capability probe & resilient session revalidation
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void refreshSpotifyCompatibilityRef.current();

    let retryTimer: number | null = null;
    const finishInitialBoot = () => {
      if (!active || startupCompletedRef.current) return;
      startupCompletedRef.current = true;
      setStartupError(null);
      setStartupPhase('ready');
      setAuthLoading(false);
    };

    const scheduleTransientRetry = (isInitialBoot: boolean, attempt: number) => {
      if (!active || hydratedUserIdRef.current) return;
      if (attempt >= 3) {
        if (isInitialBoot && !startupCompletedRef.current) {
          setStartupPhase('error');
          setStartupError(
            translate(readPreferredLanguage(), 'auth.startupErrorBody')
          );
        }
        return;
      }
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => {
        if (active && bootAuthPendingRetryRef.current && !hydratedUserIdRef.current) {
          void checkAuthSession(isInitialBoot, attempt + 1);
        }
      }, attempt === 1 ? 900 : 1800);
    };

    const checkAuthSession = async (isInitialBoot: boolean, attempt = 1) => {
      const attemptController = new AbortController();
      const timeoutId = window.setTimeout(() => attemptController.abort(), 12000);
      const onOuterAbort = () => attemptController.abort();
      controller.signal.addEventListener('abort', onOuterAbort);

      try {
        let oauthRedirectOutcome: string | null = null;
        if (isInitialBoot && attempt === 1 && typeof window !== 'undefined') {
          if (!startupCompletedRef.current) {
            setStartupError(null);
            setStartupPhase('initializing');
          }
          try {
            const url = new URL(window.location.href);
            oauthRedirectOutcome = url.searchParams.get('spotify_auth');
            const hadRedirectFlag =
              window.sessionStorage.getItem('vybe_spotify_oauth_redirect') === '1';
            if (hadRedirectFlag) {
              window.sessionStorage.removeItem('vybe_spotify_oauth_redirect');
            }
            if (oauthRedirectOutcome) {
              url.searchParams.delete('spotify_auth');
              const cleanSearch = url.searchParams.toString();
              window.history.replaceState(
                {},
                '',
                `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${url.hash}`
              );
            }
            if (oauthRedirectOutcome === 'success' || hadRedirectFlag) {
              await clearAllPersistentCache();
            }

            // Redeem one-time Google OAuth hash claim from full-page redirect fallback (e.g. iOS PWA)
            const rawHash = window.location.hash || '';
            if (rawHash.includes('google_claim=')) {
              const hashParams = new URLSearchParams(
                rawHash.startsWith('#') ? rawHash.slice(1) : rawHash
              );
              const googleClaim = hashParams.get('google_claim') || '';
              hashParams.delete('google_claim');
              hashParams.delete('state');
              const nextHash = hashParams.toString();
              const cleanUrl = `${url.pathname}${url.search}${nextHash ? `#${nextHash}` : ''}`;
              window.history.replaceState({}, '', cleanUrl);

              if (googleClaim) {
                const completeRes = await fetch('/api/auth/google/complete', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                  },
                  credentials: 'include',
                  body: JSON.stringify({ claimCode: googleClaim }),
                  signal: attemptController.signal,
                });
                const completeBody = (await completeRes.json().catch(() => ({}))) as {
                  authenticated?: boolean;
                  user?: VybeUserProfile | null;
                  needsPasswordLink?: boolean;
                  email?: string;
                  claimCode?: string;
                };
                if (completeRes.ok && completeBody.needsPasswordLink && completeBody.claimCode) {
                  setPendingGoogleLink({
                    email: completeBody.email || '',
                    claimCode: completeBody.claimCode,
                  });
                  setAuthModalOpen('login');
                }
              }
            }
          } catch {
            // Ignore URL/storage parsing issues
          }
        }

        if (isInitialBoot && !startupCompletedRef.current) {
          setStartupError(null);
          setStartupPhase('restoring_session');
        }

        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          cache: 'no-store',
          signal: attemptController.signal,
        });
        if (!active) return;

        const body = (
          res.ok
            ? await res.json().catch(() => ({}))
            : {}
        ) as {
          authenticated?: boolean;
          user?: VybeUserProfile | null;
        };

        const classification = classifyAuthSessionResponse({
          ok: res.ok,
          status: res.status,
          authenticated: body.authenticated,
          hasUser: Boolean(body.user),
        });

        // Only treat explicit unauthenticated responses as logged-out;
        // transient 5xx or gateway errors never log users out or flash LandingPage.
        if (classification === 'transient-error') {
          bootAuthPendingRetryRef.current = true;
          scheduleTransientRetry(isInitialBoot, attempt);
          return;
        }

        bootAuthPendingRetryRef.current = false;

        if (classification === 'authenticated' && body.user) {
          if (hydratedUserIdRef.current !== body.user.id) {
            await hydrateUserAccountRef.current(body.user);
          } else {
            setUser(body.user);
          }
          if (oauthRedirectOutcome === 'error') {
            setPlaybackError(
              translate(
                readPreferredLanguage(),
                'playback.errSpotifyAuthFailed'
              )
            );
          }
          if (isInitialBoot) finishInitialBoot();
        } else {
          if (hydratedUserIdRef.current !== null || userRef.current !== null) {
            resetClientSessionStateRef.current(true);
          } else {
            accountHydrationStatusRef.current = 'UNAUTHENTICATED';
            setAccountHydrationStatus('UNAUTHENTICATED');
          }
          setUser(null);
          if (isInitialBoot) finishInitialBoot();
        }
      } catch {
        if (!active || controller.signal.aborted) return;
        // Offline or timed out — preserve current session state and retry automatically / offer recovery
        bootAuthPendingRetryRef.current = true;
        scheduleTransientRetry(isInitialBoot, attempt);
      } finally {
        window.clearTimeout(timeoutId);
        controller.signal.removeEventListener('abort', onOuterAbort);
      }
    };

    retryStartupRef.current = () => {
      if (!active || startupCompletedRef.current) return;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      bootAuthPendingRetryRef.current = true;
      setStartupError(null);
      setStartupPhase('restoring_session');
      void checkAuthSession(true, 1);
    };

    void checkAuthSession(true, 1);

    const onReconnectCheck = () => {
      if (document.visibilityState === 'visible') {
        if (bootAuthPendingRetryRef.current) {
          void checkAuthSession(!startupCompletedRef.current, 1);
        } else if (
          userRef.current &&
          accountHydrationStatusRef.current === 'ERROR'
        ) {
          void hydrateUserAccountRef.current(userRef.current);
        }
      }
    };
    const onOnline = () => {
      if (bootAuthPendingRetryRef.current) {
        void checkAuthSession(!startupCompletedRef.current, 1);
      } else if (
        userRef.current &&
        accountHydrationStatusRef.current === 'ERROR'
      ) {
        void hydrateUserAccountRef.current(userRef.current);
      } else if (
        userRef.current &&
        hydratedUserIdRef.current === userRef.current.id &&
        accountHydrationStatusRef.current === 'READY'
      ) {
        void flushUserDataNow();
      }
    };
    // Gentle keep-alive sliding cookie check while app remains open
    const keepAliveTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && hydratedUserIdRef.current) {
        void checkAuthSession(false, 1);
      }
    }, 15 * 60 * 1000);

    document.addEventListener('visibilitychange', onReconnectCheck);
    window.addEventListener('online', onOnline);

    return () => {
      active = false;
      retryStartupRef.current = null;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
      window.clearInterval(keepAliveTimer);
      document.removeEventListener('visibilitychange', onReconnectCheck);
      window.removeEventListener('online', onOnline);
    };
  }, [flushUserDataNow]);

  // Keep <html lang="..."> synced with active language
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang =
        effectiveSettings.language === 'en' ? 'en' : 'es-ES';
    }
  }, [effectiveSettings.language]);

  // Periodically checkpoint playback position via lightweight /api/user/playback-state
  // (avoids rewriting settings/playlists/favorites and respects active device ownership).
  const prevIsPlayingForCheckpointRef = useRef<boolean>(false);
  const savePlaybackCheckpointOnly = useCallback(async () => {
    const activeUser = userRef.current;
    if (
      !activeUser ||
      hydratedUserIdRef.current !== activeUser.id ||
      accountHydrationStatusRef.current !== 'READY'
    ) {
      return;
    }
    if (hasOtherActiveOwnerRef.current && !isPlayingRef.current) {
      return;
    }
    const localManualQueue = manualQueueRef.current.filter((m) => !m.syncedRemote);
    const livePos = currentTrackIdRef.current
      ? Number(Math.max(0, playbackTimeRef.current).toFixed(2))
      : 0;
    persistedPlaybackPosRef.current = livePos;
    const playbackQueuePayload: PersistedPlaybackQueueState = {
      manualQueue: localManualQueue,
      queue: queueRef.current,
      queueIndex: queueIndexRef.current,
      activeManualUid: activeManualUidRef.current,
      activeManualIdxFallback: activeManualIdxFallbackRef.current,
      currentTrackId: currentTrackIdRef.current,
      queueContextLabel: null,
      playbackPositionSec: livePos,
      shuffle,
      repeat,
      lastPlaylistContext,
      isQueueOpen,
      homeSurfaceMode,
      updatedAt: Date.now(),
    };
    const pendingSnap = syncUserPayloadRef.current?.payload?.playbackQueue;
    if (pendingSnap) {
      playbackQueuePayload.queueContextLabel = pendingSnap.queueContextLabel;
    }
    writeUserScopedStorage(activeUser.id, 'playbackQueue', playbackQueuePayload);

    try {
      const res = await fetch('/api/user/playback-state', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          playbackQueue: playbackQueuePayload,
          expectedStateVersion: serverStateVersionRef.current,
          clientWriteSeq: ++clientWriteSeqRef.current,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        stateVersion?: number;
        currentStateVersion?: number;
      };
      if (res.ok && typeof body.stateVersion === 'number') {
        serverStateVersionRef.current = Math.max(
          serverStateVersionRef.current,
          body.stateVersion
        );
      } else if (
        res.status === 409 &&
        typeof body.currentStateVersion === 'number'
      ) {
        serverStateVersionRef.current = Math.max(
          serverStateVersionRef.current,
          body.currentStateVersion
        );
      }
    } catch {
      // Transient checkpoint network errors do not disrupt active playback
    }
  }, [shuffle, repeat, lastPlaylistContext, isQueueOpen, homeSurfaceMode]);

  useEffect(() => {
    if (
      !user ||
      hydratedUserIdRef.current !== user.id ||
      accountHydrationStatus !== 'READY'
    ) {
      prevIsPlayingForCheckpointRef.current = false;
      return;
    }
    const wasPlaying = prevIsPlayingForCheckpointRef.current;
    prevIsPlayingForCheckpointRef.current = isPlaying;

    if (wasPlaying && !isPlaying && currentTrackIdRef.current) {
      void savePlaybackCheckpointOnly();
    }

    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      if (currentTrackIdRef.current) {
        void savePlaybackCheckpointOnly();
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [user, accountHydrationStatus, isPlaying, savePlaybackCheckpointOnly]);

  // Persist user's manual queue locally per authenticated account for offline fallback
  useEffect(() => {
    if (
      !user ||
      hydratedUserIdRef.current !== user.id ||
      accountHydrationStatus !== 'READY'
    ) {
      return;
    }
    writeUserScopedStorage(
      user.id,
      'manualQueue',
      manualQueue.filter((item) => !item.syncedRemote)
    );
  }, [user, accountHydrationStatus, manualQueue]);

  // Auto-save authenticated user preferences, library & permanent playback queue to Neon PostgreSQL
  useEffect(() => {
    if (
      !user ||
      hydratedUserIdRef.current !== user.id ||
      accountHydrationStatus !== 'READY'
    ) {
      return;
    }
    if (applyingRemoteSyncRef.current) {
      return;
    }

    const localManualQueue = manualQueue.filter((m) => !m.syncedRemote);
    const playbackQueueSnapshot: PersistedPlaybackQueueState = {
      manualQueue: localManualQueue,
      queue,
      queueIndex,
      activeManualUid,
      activeManualIdxFallback: activeManualIdxFallbackRef.current,
      currentTrackId,
      queueContextLabel,
      playbackPositionSec: currentTrackId
        ? Number(Math.max(0, persistedPlaybackPosRef.current).toFixed(2))
        : 0,
      shuffle,
      repeat,
      lastPlaylistContext,
      isQueueOpen,
      homeSurfaceMode,
    };

    const prunedTracks = pruneTrackMapForPersistence(
      savedTrackMap,
      favorites,
      playlists
    );

    writeUserScopedStorage(user.id, 'settings', settings);
    writeUserScopedStorage(user.id, 'favorites', favorites);
    writeUserScopedStorage(user.id, 'savedAlbums', savedAlbums);
    writeUserScopedStorage(user.id, 'playlists', playlists);
    writeUserScopedStorage(user.id, 'lyricsOverrides', lyricsOverrides);
    writeUserScopedStorage(user.id, 'metadataOverrides', metadataOverrides);
    writeUserScopedStorage(user.id, 'trackCache', prunedTracks);
    writeUserScopedStorage(user.id, 'playlistSortPrefs', playlistSortPrefs);
    writeUserScopedStorage(user.id, 'playbackQueue', playbackQueueSnapshot);

    const payload: UserAccountDataPayload = {
      settings,
      favorites,
      savedAlbums,
      playlists,
      lyricsOverrides,
      metadataOverrides,
      trackCache: prunedTracks,
      playlistSortPrefs,
      // Only write playbackQueue when another device is NOT actively owning playback
      ...(!hasOtherActiveOwnerRef.current || isPlayingRef.current
        ? { playbackQueue: playbackQueueSnapshot }
        : {}),
    };

    const settingsJson = JSON.stringify(settings);
    const restSig = JSON.stringify({
      favorites,
      savedAlbums,
      playlists,
      lyricsOverrides,
      metadataOverrides,
      trackCache: prunedTracks,
      playlistSortPrefs,
      playbackQueue: playbackQueueSnapshot,
    });
    const fullSig = `${settingsJson}::${restSig}`;

    syncUserPayloadRef.current = {
      userId: user.id,
      payload,
      signature: fullSig,
      settingsJson,
      restSig,
    };

    if (
      settingsJson === lastSyncedSettingsJsonRef.current &&
      restSig === lastSyncedRestSigRef.current
    ) {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      return;
    }

    const triggerSave = async () => {
      autoSaveTimerRef.current = null;
      const result = await runSerializedAccountSave();
      if (!result.ok) {
        // Schedule bounded backoff retry so unsaved edits survive transient restarts/network blips
        const attempt = autoSaveRetryAttemptRef.current;
        if (attempt < 5 && hydratedUserIdRef.current === user.id) {
          autoSaveRetryAttemptRef.current = attempt + 1;
          const delayMs = Math.min(20000, 1800 * Math.pow(2, attempt));
          if (autoSaveRetryTimerRef.current !== null) {
            window.clearTimeout(autoSaveRetryTimerRef.current);
          }
          autoSaveRetryTimerRef.current = window.setTimeout(() => {
            autoSaveRetryTimerRef.current = null;
            void triggerSave();
          }, delayMs);
        }
      }
    };

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      void triggerSave();
    }, 350);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    user,
    accountHydrationStatus,
    settings,
    favorites,
    savedAlbums,
    playlists,
    playlistSortPrefs,
    lyricsOverrides,
    metadataOverrides,
    savedTrackMap,
    manualQueue,
    queue,
    queueIndex,
    activeManualUid,
    currentTrackId,
    queueContextLabel,
    shuffle,
    repeat,
    lastPlaylistContext,
    isQueueOpen,
    homeSurfaceMode,
    queuePositionCommitTick,
    pruneTrackMapForPersistence,
    runSerializedAccountSave,
  ]);

  // Flush pending preferences & playback queue reliably when page hides/closes
  useEffect(() => {
    const flushNow = () => {
      const pending = syncUserPayloadRef.current;
      if (
        !pending ||
        hydratedUserIdRef.current !== pending.userId ||
        accountHydrationStatusRef.current !== 'READY'
      ) {
        return;
      }
      const livePosSec = currentTrackIdRef.current
        ? Number(Math.max(0, playbackTimeRef.current).toFixed(2))
        : 0;
      const livePayload: UserAccountDataPayload & { clientWriteSeq?: number } = {
        ...pending.payload,
        playbackQueue: pending.payload.playbackQueue
          ? {
              ...pending.payload.playbackQueue,
              playbackPositionSec: livePosSec,
              updatedAt: Date.now(),
            }
          : pending.payload.playbackQueue,
        expectedStateVersion: serverStateVersionRef.current,
        clientWriteSeq: ++clientWriteSeqRef.current,
      };
      const currentSyncedSig =
        lastSyncedSettingsJsonRef.current !== null &&
        lastSyncedRestSigRef.current !== null
          ? `${lastSyncedSettingsJsonRef.current}::${lastSyncedRestSigRef.current}`
          : null;
      const posChanged =
        Boolean(currentTrackIdRef.current) &&
        Math.abs(livePosSec - (pending.payload.playbackQueue?.playbackPositionSec ?? 0)) >=
          1;
      if (pending.signature === currentSyncedSig && !posChanged) return;

      let serialized = JSON.stringify(livePayload);
      // Respect browser ~64KB keepalive limit without ever dropping settings/layouts
      if (serialized.length > 56 * 1024 && livePayload.playbackQueue) {
        const pq = livePayload.playbackQueue;
        const qIds = new Set<string>([
          ...pq.manualQueue.map((m) => m.trackId),
          ...pq.queue,
          ...(pq.currentTrackId ? [pq.currentTrackId] : []),
        ]);
        const compactTrackCache: Record<string, Track> = {};
        for (const id of qIds) {
          const tr = livePayload.trackCache?.[id];
          if (tr) compactTrackCache[id] = tr;
        }
        serialized = JSON.stringify({
          settings: livePayload.settings,
          playbackQueue: pq,
          trackCache: compactTrackCache,
          expectedStateVersion: serverStateVersionRef.current,
          clientWriteSeq: livePayload.clientWriteSeq,
        });
      }

      void fetch('/api/user/data', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        keepalive: serialized.length <= 60 * 1024,
        body: serialized,
      }).catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flushNow);
    };
  }, []);

  // Load Spotify artist discography for the Carousel & Orbit Player with race-condition protection
  const artistReleasesReqSeqRef = useRef<number>(0);
  const lastArtistReleasesKeyRef = useRef<string>('');
  const lastSyncedCarouselTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      !currentTrack ||
      currentTrack.sourceType !== 'spotify' ||
      !spotifyStatus?.authenticated
    ) {
      lastArtistReleasesKeyRef.current = '';
      setArtistReleases([]);
      setArtistReleasesLoading(false);
      return;
    }

    const artistId = currentTrack.artistId;
    const artistName = currentTrack.artistName;
    if (!artistId && !artistName) {
      lastArtistReleasesKeyRef.current = '';
      setArtistReleases([]);
      setArtistReleasesLoading(false);
      return;
    }

    const nextArtistKey = `${artistId || ''}::${(artistName || '').toLowerCase()}`;
    if (lastArtistReleasesKeyRef.current !== nextArtistKey) {
      lastArtistReleasesKeyRef.current = nextArtistKey;
      // Clear stale releases immediately when switching artists so Orbit/Carousel never display old artist artwork
      setArtistReleases([]);
      setCarouselIndex(0);
    }

    const reqSeq = ++artistReleasesReqSeqRef.current;
    const controller = new AbortController();
    setArtistReleasesLoading(true);

    fetchSpotifyArtistProfile(
      { id: artistId || undefined, name: artistName || undefined },
      controller.signal
    )
      .then((profile) => {
        if (
          controller.signal.aborted ||
          artistReleasesReqSeqRef.current !== reqSeq
        ) {
          return;
        }
        const combined = [...profile.albums, ...profile.singlesAndEps];
        setArtistReleases(combined);

        if (combined.length > 0) {
          const normAlbum = (currentTrack.albumTitle || '').toLowerCase();
          const matchIdx = combined.findIndex(
            (r) =>
              (currentTrack.albumId && r.id === currentTrack.albumId) ||
              (normAlbum && r.title.toLowerCase() === normAlbum)
          );
          setCarouselIndex(matchIdx !== -1 ? matchIdx : 0);
        } else {
          setCarouselIndex(0);
        }
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
          artistReleasesReqSeqRef.current !== reqSeq
        ) {
          return;
        }
        setArtistReleases([]);
      })
      .finally(() => {
        if (
          !controller.signal.aborted &&
          artistReleasesReqSeqRef.current === reqSeq
        ) {
          setArtistReleasesLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    currentTrack?.id,
    currentTrack?.sourceType,
    currentTrack?.artistId,
    currentTrack?.artistName,
    currentTrack?.albumId,
    currentTrack?.albumTitle,
    spotifyStatus?.authenticated,
  ]);

  // Read recently displayed carousel album IDs once per user/Spotify account/session seed
  const sessionRecentCarouselIds = useMemo(
    () => readRecentCarouselAlbumIds(user?.id ?? null, spotifyStatus?.userId ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, spotifyStatus?.userId, carouselSessionSeed]
  );

  const baseCarouselSelection = useMemo(() => {
    return buildUnifiedCarouselSelection({
      mode: effectiveSettings.carouselMode,
      carouselPool,
      homeFeed,
      currentTrack,
      artistReleases,
      savedTrackMap,
      favorites,
      recentlyShownIds: sessionRecentCarouselIds,
      sessionSeed: carouselSessionSeed,
      spotifyAuthenticated: Boolean(spotifyStatus?.authenticated),
      targetCount: 16,
    });
  }, [
    effectiveSettings.carouselMode,
    carouselPool,
    homeFeed,
    currentTrack,
    artistReleases,
    savedTrackMap,
    favorites,
    sessionRecentCarouselIds,
    carouselSessionSeed,
    spotifyStatus?.authenticated,
  ]);

  const [carouselEntries, setCarouselEntries] = useState<CarouselEntry[]>(
    () => baseCarouselSelection.entries
  );
  const carouselReservePoolRef = useRef<DiscoveryAlbumCandidate[]>(
    baseCarouselSelection.reservePool
  );
  const lastRecordedCarouselSigRef = useRef<string>('');
  const carouselHoveringRef = useRef<boolean>(false);
  const lastCarouselInteractMsRef = useRef<number>(0);

  const notifyCarouselInteraction = useCallback((hoveringOrTouching?: boolean) => {
    if (typeof hoveringOrTouching === 'boolean') {
      carouselHoveringRef.current = hoveringOrTouching;
    }
    lastCarouselInteractMsRef.current = Date.now();
  }, []);

  useEffect(() => {
    setCarouselEntries(baseCarouselSelection.entries);
    carouselReservePoolRef.current = baseCarouselSelection.reservePool;

    const shownRealIds = baseCarouselSelection.entries
      .filter((e) => e.id.startsWith('sp-alb-') || e.id.startsWith('sp-trk-'))
      .map((e) => e.id);
    if (shownRealIds.length > 0 && spotifyStatus?.authenticated) {
      const sig = `${user?.id || 'anon'}::${spotifyStatus?.userId || 'no-sp'}::unified::${carouselSessionSeed}::${shownRealIds.join(',')}`;
      if (lastRecordedCarouselSigRef.current !== sig) {
        lastRecordedCarouselSigRef.current = sig;
        recordShownCarouselAlbumIds(
          user?.id ?? null,
          spotifyStatus?.userId ?? null,
          shownRealIds
        );
      }
    }
  }, [
    baseCarouselSelection,
    user?.id,
    spotifyStatus?.authenticated,
    spotifyStatus?.userId,
    carouselSessionSeed,
  ]);

  // Smooth non-disruptive automatic variation every ~12 minutes (pauses during interaction or active playback)
  useEffect(() => {
    if (
      !effectiveSettings.carouselAutoRotate ||
      !spotifyStatus?.authenticated ||
      activeView !== 'home' ||
      homeSurfaceMode !== 'stage' ||
      isEditingLayout ||
      carouselEntries.length <= 1
    ) {
      return;
    }

    const CAROUSEL_AUTO_VARIATION_MS = 12 * 60 * 1000;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (carouselHoveringRef.current) return;
      if (Date.now() - lastCarouselInteractMsRef.current < 30_000) return;

      const total = carouselEntries.length;
      if (carouselReservePoolRef.current.length > 0 && total >= 6) {
        const recent = readRecentCarouselAlbumIds(
          user?.id ?? null,
          spotifyStatus?.userId ?? null
        );
        const replacement = pickNextCarouselReserveCandidate(
          carouselEntries,
          carouselReservePoolRef.current,
          recent
        );
        if (replacement) {
          let replaceSlot = -1;
          for (let i = 0; i < total; i++) {
            const entry = carouselEntries[i];
            if (!entry || entry.isCurrentRelease) continue;
            let diff = Math.abs(i - carouselIndex);
            if (diff > total / 2) diff = total - diff;
            if (diff >= 3) {
              replaceSlot = i;
              break;
            }
          }
          if (replaceSlot !== -1) {
            setCarouselEntries((prev) => {
              if (replaceSlot < 0 || replaceSlot >= prev.length) return prev;
              if (prev[replaceSlot]?.isCurrentRelease) return prev;
              const next = [...prev];
              next[replaceSlot] = replacement;
              return next;
            });
            carouselReservePoolRef.current = carouselReservePoolRef.current.filter(
              (c) => c.id !== replacement.id
            );
            recordShownCarouselAlbumIds(
              user?.id ?? null,
              spotifyStatus?.userId ?? null,
              [replacement.id]
            );
          }
        }
      }

      if (!currentTrack) {
        setCarouselIndex((prevIdx) => (prevIdx + 1) % total);
      }
    }, CAROUSEL_AUTO_VARIATION_MS);

    return () => window.clearInterval(timer);
  }, [
    effectiveSettings.carouselAutoRotate,
    spotifyStatus?.authenticated,
    activeView,
    homeSurfaceMode,
    isEditingLayout,
    carouselEntries,
    carouselIndex,
    currentTrack,
    user?.id,
    spotifyStatus?.userId,
  ]);

  // Keep carouselIndex anchored on the active track's release whenever the active track changes
  useEffect(() => {
    if (!currentTrack) {
      lastSyncedCarouselTrackIdRef.current = null;
      if (carouselEntries.length > 0 && carouselIndex >= carouselEntries.length) {
        setCarouselIndex(0);
      }
      return;
    }

    let activeIdx = carouselEntries.findIndex((e) => e.isCurrentRelease);
    if (activeIdx === -1) {
      activeIdx = carouselEntries.findIndex(
        (e) =>
          (e.track && e.track.id === currentTrack.id) ||
          (currentTrack.albumId && e.spotifyAlbum?.id === currentTrack.albumId)
      );
    }
    const syncKey = currentTrack.id;
    if (lastSyncedCarouselTrackIdRef.current !== syncKey) {
      lastSyncedCarouselTrackIdRef.current = syncKey;
      setCarouselIndex(activeIdx !== -1 ? activeIdx : 0);
      return;
    }

    if (carouselIndex >= carouselEntries.length) {
      setCarouselIndex(activeIdx !== -1 ? activeIdx : 0);
    }
  }, [
    currentTrack?.id,
    currentTrack?.albumId,
    carouselEntries,
    carouselIndex,
  ]);

  // Smooth ~2000ms palette transition derived from the active song's artwork (or calm obsidian when idle)
  useEffect(() => {
    let cancelled = false;
    const requestId = ++paletteRequestIdRef.current;

    const applyTargetPalette = (targetPalette: ThemePalette) => {
      if (cancelled || paletteRequestIdRef.current !== requestId) return;
      setActivePalette(targetPalette);

      if (paletteAnimRef.current !== null) {
        cancelAnimationFrame(paletteAnimRef.current);
        paletteAnimRef.current = null;
      }

      const startPalette = currentPaletteRef.current;
      const startDeep: RGBTuple = startPalette.deep ?? [10, 12, 18];
      const targetDeep: RGBTuple = targetPalette.deep ?? [10, 12, 18];

      if (effectiveSettings.reducedMotion) {
        currentPaletteRef.current = targetPalette;
        applyPaletteToCssVars(targetPalette);
        return;
      }

      const durationMs = 1800;
      const startTime = performance.now();

      const step = (now: number) => {
        if (cancelled || paletteRequestIdRef.current !== requestId) return;
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const t =
          rawT < 0.5
            ? 4 * rawT * rawT * rawT
            : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

        const interpolated: ThemePalette = {
          primary: lerpRgb(startPalette.primary, targetPalette.primary, t),
          secondary: lerpRgb(
            startPalette.secondary,
            targetPalette.secondary,
            t
          ),
          accent: lerpRgb(startPalette.accent, targetPalette.accent, t),
          glow: lerpRgb(startPalette.glow, targetPalette.glow, t),
          deep: lerpRgb(startDeep, targetDeep, t),
        };

        currentPaletteRef.current = interpolated;
        applyPaletteToCssVars(interpolated);

        if (rawT < 1) {
          paletteAnimRef.current = requestAnimationFrame(step);
        } else {
          paletteAnimRef.current = null;
        }
      };

      paletteAnimRef.current = requestAnimationFrame(step);
    };

    const activePresetForVis =
      previewLayoutPreset ?? effectiveSettings.layoutPreset;
    const visAdaptiveColors =
      (
        effectiveSettings.visualizerByPreset?.[activePresetForVis]
          ?.artworkColorAdaptation ??
        effectiveSettings.visualizer?.artworkColorAdaptation
      ) !== false;

    if (!currentTrack || !visAdaptiveColors) {
      applyTargetPalette(DEFAULT_OBSIDIAN_PALETTE);
      return () => {
        cancelled = true;
        if (paletteAnimRef.current !== null) {
          cancelAnimationFrame(paletteAnimRef.current);
          paletteAnimRef.current = null;
        }
      };
    }

    const isPodcastTrack =
      currentTrack.sourceType === 'podcast' || currentTrack.mediaKind === 'podcast';
    const podcastShowId = currentTrack.podcastId || currentTrack.albumId || '';
    const podcastLibraryArtworks = isPodcastTrack
      ? [
          podcastLibrary.followed.find((f) => f.podcastId === podcastShowId)
            ?.artwork || '',
          podcastLibrary.continueListening.find(
            (p) => p.episodeId === currentTrack.id || p.podcastId === podcastShowId
          )?.artwork || '',
          podcastLibrary.savedEpisodes.find(
            (e) => e.episodeId === currentTrack.id || e.podcastId === podcastShowId
          )?.artwork || '',
          podcastLibrary.history.find(
            (h) => h.episodeId === currentTrack.id || h.podcastId === podcastShowId
          )?.artwork || '',
          podcastVideoCache[currentTrack.id]?.sources?.find((s) => Boolean(s.thumbnail))
            ?.thumbnail || '',
          podcastVideoCache[currentTrack.id]?.youtubeCandidates?.find((s) =>
            Boolean(s.thumbnail)
          )?.thumbnail || '',
        ]
      : [];

    const artworkCandidates = Array.from(
      new Set(
        [
          currentTrack.officialArtwork || '',
          currentTrack.artwork || '',
          ...podcastLibraryArtworks,
        ].filter(Boolean)
      )
    );

    // Podcasts share albumId === podcastId across every episode; cache per episode/artwork so each episode's art drives its own theme.
    const paletteCacheKey = isPodcastTrack
      ? `pod:${currentTrack.id}:${artworkCandidates[0] || 'none'}`
      : currentTrack.albumId || currentTrack.id;

    extractPaletteFromArtwork(
      artworkCandidates,
      DEFAULT_OBSIDIAN_PALETTE,
      paletteCacheKey
    ).then(applyTargetPalette);

    return () => {
      cancelled = true;
      if (paletteAnimRef.current !== null) {
        cancelAnimationFrame(paletteAnimRef.current);
        paletteAnimRef.current = null;
      }
    };
  }, [
    currentTrack?.id,
    currentTrack?.albumId,
    currentTrack?.podcastId,
    currentTrack?.sourceType,
    currentTrack?.mediaKind,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
    podcastLibrary.followed,
    podcastLibrary.continueListening,
    podcastLibrary.savedEpisodes,
    podcastLibrary.history,
    podcastVideoCache,
    effectiveSettings.reducedMotion,
    effectiveSettings.layoutPreset,
    previewLayoutPreset,
    effectiveSettings.visualizer?.artworkColorAdaptation,
    effectiveSettings.visualizerByPreset,
  ]);

  useEffect(() => {
    applyPaletteToCssVars(currentPaletteRef.current);
  }, []);

  // Lyrics automatic fetch + manual override lookup
  const verifiedSyncedTrackRef = useRef<string | null>(null);

  useEffect(() => {
    if (!currentTrack || currentTrack.sourceType === 'podcast' || currentTrack.mediaKind === 'podcast') {
      setLyricsState({
        status: 'idle',
        synced: false,
        instrumental: false,
        lines: null,
        plainLyrics: null,
      });
      return;
    }

    const manualOv = lyricsOverrides[currentTrack.id];
    if (
      manualOv &&
      (manualOv.selectedCandidateId ||
        manualOv.lines ||
        manualOv.plainLyrics !== undefined)
    ) {
      setLyricsState({
        status: 'loaded',
        synced: Boolean(manualOv.synced && manualOv.lines?.length),
        instrumental: false,
        lines: manualOv.lines ?? null,
        plainLyrics: manualOv.plainLyrics ?? null,
        matchedTrack: manualOv.matchedTrack || currentTrack.title,
        matchedArtist: manualOv.matchedArtist || currentTrack.artistName,
        source: 'LRCLIB (Selected)',
        isManualSelection: true,
      });
      return;
    }

    if (
      verifiedSyncedTrackRef.current === currentTrack.id &&
      lyricsState.status === 'loaded' &&
      lyricsState.synced &&
      !metadataOverrides[currentTrack.id]
    ) {
      return;
    }

    const controller = new AbortController();
    setLyricsState((prev) =>
      prev.status === 'loaded' &&
      verifiedSyncedTrackRef.current === currentTrack.id
        ? prev
        : {
            status: 'loading',
            synced: false,
            instrumental: false,
            lines: null,
            plainLyrics: null,
          }
    );

    fetchLyricsForTrack(
      currentTrack,
      controller.signal,
      Boolean(metadataOverrides[currentTrack.id])
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 'loaded' && res.synced) {
          verifiedSyncedTrackRef.current = currentTrack.id;
        }
        setLyricsState(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLyricsState({
          status: 'error',
          synced: false,
          instrumental: false,
          lines: null,
          plainLyrics: null,
          errorMessage:
            err instanceof Error ? err.message : 'Unable to retrieve lyrics.',
        });
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.albumTitle,
    lyricsOverrides,
    metadataOverrides,
  ]);

  // Persistent HTML5 audio for local files + separate preview element for 30s Spotify previews
  useEffect(() => {
    const initialGain = toPerceptualGain(
      isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
    );
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.volume = initialGain;
    audio.muted = isMutedRef.current;
    audioRef.current = audio;

    const previewAudio = new Audio();
    previewAudio.preload = 'auto';
    previewAudio.volume = initialGain;
    previewAudio.muted = isMutedRef.current;
    previewAudioRef.current = previewAudio;

    // Separate podcast HTML5 audio element WITHOUT crossOrigin="anonymous" or Web Audio createMediaElementSource
    // so third-party RSS enclosures without CORS headers play cleanly across all browsers.
    const podcastAudio = new Audio();
    podcastAudio.preload = 'metadata';
    podcastAudio.volume = initialGain;
    podcastAudio.muted = isMutedRef.current;
    podcastAudio.playbackRate = podcastPlaybackSpeedRef.current;
    podcastAudioRef.current = podcastAudio;

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      previewAudio.pause();
      previewAudio.src = '';
      previewAudioRef.current = null;
      podcastAudio.pause();
      podcastAudio.src = '';
      podcastAudioRef.current = null;
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (spotifySdkRef.current) {
        spotifySdkRef.current.destroy();
        spotifySdkRef.current = null;
      }
    };
  }, []);

  const ensureAudioAnalyser = useCallback(() => {
    const isLocalVideo = Boolean(currentTrack?.videoUrl);
    const audio = audioRef.current;
    const videoEl = localVideoElRef.current;
    if (!audio && !videoEl) return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      if (
        audio &&
        !analyserRef.current &&
        !connectedMediaElementsRef.current.has(audio)
      ) {
        connectedMediaElementsRef.current.add(audio);
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.62;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
      }

      if (
        isLocalVideo &&
        videoEl &&
        connectedVideoElWeakRef.current !== videoEl &&
        !connectedMediaElementsRef.current.has(videoEl)
      ) {
        connectedMediaElementsRef.current.add(videoEl);
        const vSource = ctx.createMediaElementSource(videoEl);
        const vAnalyser = ctx.createAnalyser();
        vAnalyser.fftSize = 1024;
        vAnalyser.smoothingTimeConstant = 0.62;
        vSource.connect(vAnalyser);
        vAnalyser.connect(ctx.destination);
        connectedVideoElWeakRef.current = videoEl;
        connectedVideoAnalyserRef.current = vAnalyser;
      }

      const activeAnalyser = isLocalVideo
        ? connectedVideoAnalyserRef.current || analyserRef.current
        : analyserRef.current;
      if (activeAnalyser) {
        if (
          !freqBufferRef.current ||
          freqBufferRef.current.length !== activeAnalyser.frequencyBinCount
        ) {
          freqBufferRef.current = new Uint8Array(
            new ArrayBuffer(activeAnalyser.frequencyBinCount)
          );
        }
        if (
          !timeBufferRef.current ||
          timeBufferRef.current.length !== activeAnalyser.fftSize
        ) {
          timeBufferRef.current = new Uint8Array(
            new ArrayBuffer(activeAnalyser.fftSize)
          );
        }
        setAudioAnalyserAvailable(true);
      }
    } catch {
      setAudioAnalyserAvailable(false);
    }
  }, [currentTrack?.videoUrl]);

  const registerLocalVideoElement = useCallback(
    (el: HTMLVideoElement | null) => {
      localVideoElRef.current = el;
      if (el) {
        el.volume = toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        );
        el.muted = isMutedRef.current;
      }
    },
    []
  );

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  // Read live Bass, Midrange, Treble, RMS & Transient onset energy strictly from authorized local audio/video
  const readAudioBands = useCallback((): AudioBandLevels => {
    const tr = audioTrackerRef.current;
    const emptyBands: AudioBandLevels = {
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      transient: 0,
      spectrum: tr.spectrum,
      live: false,
    };

    const activeTrack = currentTrackRef.current;
    if (!activeTrack || activeTrack.sourceType !== 'local') {
      if (tr.lastTrackId !== '') {
        resetAudioTrackerState(tr, '');
      } else {
        tr.lastReadPerfMs = 0;
        tr.transient = 0;
      }
      return emptyBands;
    }

    const isLocalVideo = Boolean(activeTrack.videoUrl);
    const analyser = isLocalVideo
      ? connectedVideoAnalyserRef.current
      : analyserRef.current;
    const freqBuffer = freqBufferRef.current;
    const timeBuffer = timeBufferRef.current;
    const mediaEl: HTMLMediaElement | null = isLocalVideo
      ? localVideoElRef.current
      : audioRef.current;
    const ctx = audioCtxRef.current;

    if (
      !analyser ||
      !freqBuffer ||
      !timeBuffer ||
      !mediaEl ||
      mediaEl.paused ||
      ctx?.state !== 'running'
    ) {
      tr.lastReadPerfMs = 0;
      tr.transient = 0;
      return emptyBands;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt =
      tr.lastReadPerfMs > 0
        ? Math.min(0.1, Math.max(0.001, (nowMs - tr.lastReadPerfMs) / 1000))
        : 1 / 60;
    tr.lastReadPerfMs = nowMs;

    if (tr.lastTrackId !== activeTrack.id) {
      resetAudioTrackerState(tr, activeTrack.id);
      tr.lastReadPerfMs = nowMs;
    }

    analyser.getByteFrequencyData(freqBuffer);
    analyser.getByteTimeDomainData(timeBuffer);

    const len = freqBuffer.length;
    if (len === 0) return emptyBands;

    const sampleRate = ctx.sampleRate || 44100;
    const binHz = sampleRate / 2 / len;

    // Precompute logarithmic 24-band bin ranges only when sampleRate / FFT size changes
    if (
      tr.cachedSampleRate !== sampleRate ||
      tr.cachedBinCount !== len ||
      tr.spectrumBinRanges.length !== 24
    ) {
      const minHz = 30;
      const maxHz = Math.min(8500, sampleRate * 0.45);
      const ratio = maxHz / minHz;
      const ranges: Array<[number, number]> = [];
      for (let b = 0; b < 24; b++) {
        const fLo = minHz * Math.pow(ratio, b / 24);
        const fHi = minHz * Math.pow(ratio, (b + 1) / 24);
        const iLo = Math.max(1, Math.floor(fLo / binHz));
        const iHi = Math.min(len - 1, Math.max(iLo, Math.ceil(fHi / binHz)));
        ranges.push([iLo, iHi]);
      }
      tr.spectrumBinRanges = ranges;
      tr.cachedSampleRate = sampleRate;
      tr.cachedBinCount = len;
    }

    // Sub-bass & kick fundamentals (25-160 Hz), vocal/melodic mids (160-2200 Hz), airy highs (2200-10000 Hz)
    const bassStart = Math.max(1, Math.floor(25 / binHz));
    const bassEnd = Math.max(bassStart + 1, Math.ceil(160 / binHz));
    const midEnd = Math.max(bassEnd + 1, Math.ceil(2200 / binHz));
    const trebleEnd = Math.min(len, Math.ceil(10000 / binHz));

    let bassSum = 0;
    let bassPeak = 0;
    for (let i = bassStart; i < bassEnd; i++) {
      const v = freqBuffer[i] / 255;
      bassSum += v;
      if (v > bassPeak) bassPeak = v;
    }
    const bassMean = bassSum / Math.max(1, bassEnd - bassStart);

    let midSum = 0;
    let midPeak = 0;
    for (let i = bassEnd; i < midEnd; i++) {
      const v = freqBuffer[i] / 255;
      midSum += v;
      if (v > midPeak) midPeak = v;
    }
    const midMean = midSum / Math.max(1, midEnd - bassEnd);

    let trebleSum = 0;
    let treblePeak = 0;
    for (let i = midEnd; i < trebleEnd; i++) {
      const v = freqBuffer[i] / 255;
      trebleSum += v;
      if (v > treblePeak) treblePeak = v;
    }
    const trebleMean = trebleSum / Math.max(1, trebleEnd - midEnd);

    let sqSum = 0;
    for (let i = 0; i < timeBuffer.length; i++) {
      const centered = (timeBuffer[i] - 128) / 128;
      sqSum += centered * centered;
    }
    const rawRmsUnscaled = Math.min(1, Math.sqrt(sqSum / timeBuffer.length) * 2.4);

    // MediaElementAudioSourceNode receives pre-attenuated HTMLMediaElement.volume audio;
    // normalize gently against audible gain so reactivity remains consistent across listening volumes
    const isAudible = !mediaEl.muted && mediaEl.volume >= 0.02;
    const gainComp = isAudible ? 1 / Math.max(0.08, mediaEl.volume) : 0;

    const bassRaw = Math.min(1.4, (bassMean * 0.5 + bassPeak * 0.5) * gainComp);
    const midRaw = Math.min(1.4, (midMean * 0.68 + midPeak * 0.32) * gainComp);
    const trebleRaw = Math.min(1.4, (trebleMean * 0.65 + treblePeak * 0.35) * gainComp);
    const rmsRaw = Math.min(1.4, rawRmsUnscaled * gainComp);

    // FPS-independent running peak decay (~3s time constant)
    const peakDecay = Math.exp(-dt * 0.32);
    tr.peakBass = Math.max(bassRaw, tr.peakBass * peakDecay, 0.14);
    tr.peakMid = Math.max(midRaw, tr.peakMid * peakDecay, 0.11);
    tr.peakTreble = Math.max(trebleRaw, tr.peakTreble * peakDecay, 0.09);
    tr.peakRms = Math.max(rmsRaw, tr.peakRms * peakDecay, 0.12);

    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const silenceGate = rmsRaw < 0.008 ? 0 : 1;

    const bass = silenceGate * clamp01((bassRaw / tr.peakBass) * 0.9);
    const mid = silenceGate * clamp01((midRaw / tr.peakMid) * 0.88);
    const treble = silenceGate * clamp01((trebleRaw / tr.peakTreble) * 0.88);
    const overall = silenceGate * clamp01((rmsRaw / tr.peakRms) * 0.88);

    const instantEnergy = bassRaw * 0.52 + rmsRaw * 0.32 + trebleRaw * 0.16;
    const energyDelta = instantEnergy - tr.movingEnergy;
    const movingAlpha = 1 - Math.exp(-dt * 8.5);
    tr.movingEnergy = tr.movingEnergy + (instantEnergy - tr.movingEnergy) * movingAlpha;

    if (
      silenceGate > 0 &&
      energyDelta > 0.022 &&
      instantEnergy > tr.movingEnergy * 1.12
    ) {
      const spike = clamp01(energyDelta * 5.8);
      tr.transient = Math.max(tr.transient * 0.68, spike);
    } else {
      tr.transient *= Math.exp(-dt * 9.5);
    }

    const specAtk = 1 - Math.exp(-dt * 24);
    const specRel = 1 - Math.exp(-dt * 10);
    for (let b = 0; b < 24; b++) {
      const [iLo, iHi] = tr.spectrumBinRanges[b];
      let peak = 0;
      for (let k = iLo; k <= iHi; k++) {
        const val = freqBuffer[k] / 255;
        if (val > peak) peak = val;
      }
      const norm = silenceGate * clamp01(peak * gainComp * 0.92);
      const alpha = norm > tr.spectrum[b] ? specAtk : specRel;
      tr.spectrum[b] = tr.spectrum[b] + (norm - tr.spectrum[b]) * alpha;
    }

    return {
      bass,
      mid,
      treble,
      overall,
      transient: tr.transient,
      spectrum: tr.spectrum,
      live: true,
    };
  }, []);

  const lastTimeAnchorPerfMsRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0
  );
  const playbackTimingRef = useRef<{
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    trackSeed: string;
    lastUpdatedPerfMs: number;
    sourceType: 'spotify' | 'local' | 'podcast' | 'none';
  }>({
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    trackSeed: 'idle',
    lastUpdatedPerfMs: 0,
    sourceType: 'none',
  });
  playbackTimingRef.current = {
    isPlaying,
    currentTime: playbackTimeRef.current,
    duration,
    trackSeed: currentTrack?.id || 'idle',
    lastUpdatedPerfMs: lastTimeAnchorPerfMsRef.current,
    sourceType: currentTrack?.sourceType ?? 'none',
  };

  const notifyTimingListeners = useCallback(() => {
    timingListenersRef.current.forEach((listener) => {
      try {
        listener();
      } catch {
        // Ignore subscriber listener errors
      }
    });
  }, []);

  const subscribePlaybackTiming = useCallback((listener: () => void) => {
    timingListenersRef.current.add(listener);
    return () => {
      timingListenersRef.current.delete(listener);
    };
  }, []);

  const setCurrentTime = useCallback(
    (nextOrUpdater: number | ((prev: number) => number)) => {
      const nextRaw =
        typeof nextOrUpdater === 'function'
          ? nextOrUpdater(playbackTimeRef.current)
          : nextOrUpdater;
      const next = Number.isFinite(nextRaw) ? Math.max(0, nextRaw) : 0;
      const changed =
        Math.abs(next - playbackTimeRef.current) >= 0.01 ||
        (next === 0 && playbackTimeRef.current !== 0);
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;
      playbackTimeRef.current = next;
      lastTimeAnchorPerfMsRef.current = nowPerf;
      playbackTimingRef.current.currentTime = next;
      playbackTimingRef.current.lastUpdatedPerfMs = nowPerf;
      if (changed) {
        notifyTimingListeners();
      }
    },
    [notifyTimingListeners]
  );
  setCurrentTimeRef.current = setCurrentTime;

  useEffect(() => {
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;
    lastTimeAnchorPerfMsRef.current = nowPerf;
    playbackTimingRef.current.lastUpdatedPerfMs = nowPerf;
    notifyTimingListeners();
  }, [isPlaying, duration, currentTrack?.id, notifyTimingListeners]);

  const getPlaybackTimingSnapshot = useCallback(
    () => playbackTimingRef.current,
    []
  );

  // Honest VYBE Replay active-listening tracker (excludes pauses, seeks, and tab-sleep jumps)
  const replayTrackerRef = useRef<{
    trackId: string;
    track: Track | null;
    accumulatedMs: number;
    lastTickMs: number;
    startedAt: number;
    isNewPlay: boolean;
    lastFlushAt: number;
    spotifyUserId: string;
    roomId: string | null;
  }>({
    trackId: '',
    track: null,
    accumulatedMs: 0,
    lastTickMs: 0,
    startedAt: 0,
    isNewPlay: true,
    lastFlushAt: 0,
    spotifyUserId: '',
    roomId: null,
  });

  const enqueuePendingReplayHeartbeat = useCallback(
    (uid: string, payloadObj: Record<string, unknown>) => {
      try {
        const storageKey = `vybe_u_${uid}_replay_pending`;
        const raw = localStorage.getItem(storageKey);
        const list = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
        const safe = Array.isArray(list) ? list : [];
        const nonce = String(payloadObj.sessionNonce || '');
        if (nonce && !safe.some((item) => item?.sessionNonce === nonce)) {
          safe.push(payloadObj);
        }
        localStorage.setItem(storageKey, JSON.stringify(safe.slice(-50)));
      } catch {
        // Ignore storage quota errors
      }
    },
    []
  );

  const drainPendingReplayHeartbeats = useCallback(
    async (uid: string) => {
      const storageKey = `vybe_u_${uid}_replay_pending`;
      let queue: Array<Record<string, unknown>> = [];
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
        if (Array.isArray(parsed)) queue = parsed;
      } catch {
        queue = [];
      }
      if (queue.length === 0) return;

      const remaining: Array<Record<string, unknown>> = [];
      let sentAny = false;
      for (const item of queue) {
        try {
          const res = await fetch('/api/replay/heartbeat', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify(item),
          });
          if (res.ok) {
            sentAny = true;
          } else if (res.status >= 500 || res.status === 429) {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
      }

      try {
        if (remaining.length > 0) {
          localStorage.setItem(storageKey, JSON.stringify(remaining.slice(-50)));
        } else {
          localStorage.removeItem(storageKey);
        }
      } catch {
        // Ignore
      }

      if (sentAny) {
        window.dispatchEvent(new CustomEvent('vybe:replay-updated'));
      }
    },
    []
  );

  useEffect(() => {
    if (!user?.id) return;
    void drainPendingReplayHeartbeats(user.id);
    const onOnline = () => {
      void drainPendingReplayHeartbeats(user.id);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [user?.id, drainPendingReplayHeartbeats]);

  const flushReplayHeartbeat = useCallback(
    (forceKeepalive = false) => {
      const tr = replayTrackerRef.current;
      const acc = Math.round(tr.accumulatedMs);
      if (!user || !tr.track || acc < 1500) {
        tr.accumulatedMs = 0;
        return;
      }
      const track = tr.track;
      const now = Date.now();
      const listenedMs = Math.min(60_000, acc);
      const startedAt = tr.startedAt || now - listenedMs;
      const isNewPlay = tr.isNewPlay;
      tr.accumulatedMs = 0;
      tr.isNewPlay = false;
      tr.lastFlushAt = now;
      tr.startedAt = now;

      const dt = new Date(now);
      const dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(dt.getDate()).padStart(2, '0')}`;
      const nonce = `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

      if (track.sourceType === 'podcast' || track.mediaKind === 'podcast') {
        void postPodcastHeartbeatApi({
          sessionNonce: nonce,
          podcastId: track.podcastId || track.albumId || '',
          podcastTitle: track.podcastTitle || track.albumTitle || track.artistName,
          publisher: track.artistName,
          episodeId: track.id,
          episodeTitle: track.title,
          artwork: track.artwork || '',
          listenedMs,
          episodeDurationMs: Math.max(0, Math.round((track.duration || 0) * 1000)),
          startedAt,
          endedAt: now,
          dayKey,
          hourOfDay: dt.getHours(),
          isNewPlay,
        })
          .then(() => {
            window.dispatchEvent(
              new CustomEvent('vybe:replay-updated', {
                detail: { trackId: track.id, listenedMs, endedAt: now, mediaKind: 'podcast' },
              })
            );
          })
          .catch(() => {});
        return;
      }

      const rawGenre = (track.genre || '').trim().toLowerCase();
      const cleanGenres =
        rawGenre && !['spotify', 'local', 'vybe', 'unknown', 'other'].includes(rawGenre)
          ? [rawGenre]
          : [];

      const payloadObj: Record<string, unknown> = {
        sessionNonce: nonce,
        spotifyUserId:
          track.sourceType === 'local'
            ? 'local'
            : tr.spotifyUserId || spotifyStatusRef.current?.userId || '',
        trackId: track.id,
        trackTitle: track.title,
        artistId: track.artistId || '',
        artistName: track.artistName,
        albumId: track.albumId || '',
        albumTitle: track.albumTitle || '',
        artwork: track.artwork || '',
        genres: cleanGenres,
        sourceType: track.sourceType,
        listenedMs,
        trackDurationMs: Math.max(0, Math.round((track.duration || 0) * 1000)),
        startedAt,
        endedAt: now,
        dayKey,
        hourOfDay: dt.getHours(),
        roomId: tr.roomId || null,
        isNewPlay,
      };

      const uid = user.id;
      void fetch('/api/replay/heartbeat', {
        method: 'POST',
        credentials: 'include',
        keepalive: forceKeepalive,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payloadObj),
      })
        .then((res) => {
          if (res.ok) {
            window.dispatchEvent(
              new CustomEvent('vybe:replay-updated', {
                detail: { trackId: track.id, listenedMs, endedAt: now },
              })
            );
            if (!forceKeepalive) {
              void drainPendingReplayHeartbeats(uid);
            }
          } else if (res.status >= 500 || res.status === 429) {
            enqueuePendingReplayHeartbeat(uid, payloadObj);
          }
        })
        .catch(() => {
          enqueuePendingReplayHeartbeat(uid, payloadObj);
        });
    },
    [user, drainPendingReplayHeartbeats, enqueuePendingReplayHeartbeat]
  );

  useEffect(() => {
    const tr = replayTrackerRef.current;
    const nextTrackId = currentTrack?.id || '';
    if (tr.trackId && tr.trackId !== nextTrackId) {
      flushReplayHeartbeat(false);
    }
    if (!currentTrack) {
      tr.trackId = '';
      tr.track = null;
      tr.accumulatedMs = 0;
      tr.lastTickMs = 0;
      return;
    }
    if (tr.trackId !== nextTrackId) {
      const now = Date.now();
      tr.trackId = nextTrackId;
      tr.track = currentTrack;
      tr.accumulatedMs = 0;
      tr.lastTickMs = isPlaying ? now : 0;
      tr.startedAt = now;
      tr.isNewPlay = true;
      tr.lastFlushAt = now;
      tr.spotifyUserId = spotifyStatus?.userId || '';
      tr.roomId = activeRoomId;
    } else {
      tr.track = currentTrack;
      tr.spotifyUserId = spotifyStatus?.userId || tr.spotifyUserId;
      tr.roomId = activeRoomId;
    }
  }, [currentTrack, isPlaying, spotifyStatus?.userId, activeRoomId, flushReplayHeartbeat]);

  useEffect(() => {
    const tr = replayTrackerRef.current;
    if (!isPlaying || adState.active) {
      if (tr.lastTickMs > 0) {
        const delta = Math.min(3000, Math.max(0, Date.now() - tr.lastTickMs));
        tr.accumulatedMs += delta;
        tr.lastTickMs = 0;
      }
      flushReplayHeartbeat(false);
      return;
    }
    if (!user || !currentTrack) return;
    tr.lastTickMs = Date.now();
    if (!tr.startedAt) tr.startedAt = tr.lastTickMs;

    const timer = window.setInterval(() => {
      const cur = replayTrackerRef.current;
      if (!isPlayingRef.current || !cur.track || adStateRef.current.active) return;
      const now = Date.now();
      // Clamp per-tick delta <= 3000ms so laptop sleep / tab freeze never inflates time
      const delta =
        cur.lastTickMs > 0 ? Math.min(3000, Math.max(0, now - cur.lastTickMs)) : 1000;
      cur.lastTickMs = now;
      cur.accumulatedMs += delta;
      if (cur.accumulatedMs >= 15_000) {
        flushReplayHeartbeat(false);
      }
    }, 1000);

    const onPageHide = () => flushReplayHeartbeat(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [isPlaying, adState.active, user, currentTrack?.id, flushReplayHeartbeat]);

  useEffect(() => {
    if (!user || !pendingRoomInviteCode) return;
    performNavigateToRef.current?.('rooms');
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('roomInvite')) {
        url.searchParams.delete('roomInvite');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore URL cleanup errors
    }
  }, [user, pendingRoomInviteCode]);

  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const spotifyStatusRef = useRef(spotifyStatus);
  spotifyStatusRef.current = spotifyStatus;
  const nextTrackFnRef = useRef<() => void>(() => {});
  const isIssuingSpotifyPlayRef = useRef<boolean>(false);

  const clearSdkNearEndTimer = useCallback(() => {
    if (sdkNearEndTimerRef.current !== null) {
      window.clearTimeout(sdkNearEndTimerRef.current);
      sdkNearEndTimerRef.current = null;
    }
  }, []);

  const dismissQueueNotice = useCallback(() => {
    if (queueNoticeTimerRef.current !== null) {
      window.clearTimeout(queueNoticeTimerRef.current);
      queueNoticeTimerRef.current = null;
    }
    setQueueNotice(null);
  }, []);

  const showQueueNotice = useCallback(
    (type: QueueNotice['type'], text: string) => {
      if (queueNoticeTimerRef.current !== null) {
        window.clearTimeout(queueNoticeTimerRef.current);
      }
      const id = ++queueNoticeIdRef.current;
      setQueueNotice({ id, type, text });
      queueNoticeTimerRef.current = window.setTimeout(
        () => {
          queueNoticeTimerRef.current = null;
          setQueueNotice((prev) => (prev && prev.id === id ? null : prev));
        },
        type === 'error' ? 4600 : 3000
      );
    },
    []
  );

  const refreshSpotifyRemoteQueue = useCallback(async () => {
    if (!spotifyStatusRef.current?.authenticated) {
      setSpotifyRemoteQueue([]);
      return;
    }
    const remote = await fetchSpotifyRemoteQueue();
    if (!remote) return;
    if (remote.queue.length > 0) {
      registerTracks(remote.queue);
    }
    setSpotifyRemoteQueue(remote.queue);
  }, [registerTracks]);

  const adoptExternalSpotifyTrack = useCallback(
    (incoming: Track, nextPlaying: boolean, nextPosSec: number) => {
      if (!incoming || !incoming.id) return;
      const pending = pendingSpotifyTargetRef.current;
      if (pending && Date.now() - pending.startedAt < 3500) {
        if (incoming.id !== pending.trackId) {
          return;
        }
        pendingSpotifyTargetRef.current = null;
      }

      mainPlaybackEpochRef.current += 1;
      clearSdkNearEndTimer();
      registerTracks([incoming], true);
      loadedSpotifyTrackIdRef.current = incoming.id;
      shouldAutoPlaySpotifyRef.current = false;
      verifiedSyncedTrackRef.current = null;
      endedCycleKeyRef.current = null;

      spLastStateRef.current = {
        trackId: incoming.id,
        pos: nextPosSec,
        dur: incoming.duration || 180,
        wasPlaying: nextPlaying,
        hasStartedPlayback: nextPlaying && nextPosSec > 0.25,
        maxPos: nextPosSec,
        lastPlayingWallMs: nextPlaying ? Date.now() : 0,
        nearEndPausedAtMs: null,
        endedTrackId: null,
      };

      // If this matches a synced remote Spotify Connect queued track at the head of manualQueue, consume it cleanly.
      // Never pollute manualQueue with unrequested context tracks!
      if (
        manualQueueRef.current.length > 0 &&
        manualQueueRef.current[0].syncedRemote &&
        manualQueueRef.current[0].trackId === incoming.id
      ) {
        const nextManual = manualQueueRef.current.slice(1);
        manualQueueRef.current = nextManual;
        setManualQueue(nextManual);
      }

      const existingQ = queueRef.current;
      const existingIdx = resolveCurrentQueueIndex(
        existingQ,
        queueIndexRef.current,
        incoming.id
      );
      if (existingIdx !== -1) {
        queueIndexRef.current = existingIdx;
        setQueueIndex(existingIdx);
      } else if (existingQ.length === 0) {
        queueRef.current = [incoming.id];
        queueIndexRef.current = 0;
        setQueue([incoming.id]);
        setQueueIndex(0);
      } else {
        // Keep context queue aligned without altering manualQueue
        const curCursor = queueIndexRef.current;
        const insertAt =
          curCursor >= 0 && curCursor < existingQ.length ? curCursor + 1 : 0;
        const nextQ = [...existingQ];
        nextQ.splice(insertAt, 0, incoming.id);
        queueRef.current = nextQ;
        queueIndexRef.current = insertAt;
        setQueue(nextQ);
        setQueueIndex(insertAt);
      }

      setCurrentTrackId(incoming.id);
      setIsPlaying(nextPlaying);
      setCurrentTime(Math.max(0, nextPosSec));
      if (incoming.duration > 0) {
        setDuration(incoming.duration);
      }
      if (spotifyActiveModeRef.current === 'connect') {
        void refreshSpotifyRemoteQueue();
      }
    },
    [clearSdkNearEndTimer, refreshSpotifyRemoteQueue, registerTracks]
  );

  const ensureSpotifySdkController = useCallback(() => {
    if (spotifySdkRef.current) return spotifySdkRef.current;
    const ctrl = new SpotifyWebPlaybackController({
      onStatus: (
        st: SpotifySdkStatus,
        msg: string | null,
        failureCode: SpotifySdkFailureCode
      ) => {
        setSpotifySdkStatus(st);
        if (st === 'ready') {
          bumpMediaSessionSync();
        }
        if (failureCode || st === 'unsupported') {
          setSpotifyCompatibility((prev) => ({
            ...prev,
            drmSupported:
              failureCode === 'EME_UNSUPPORTED' ? false : prev.drmSupported,
            widevineSupported:
              failureCode === 'EME_UNSUPPORTED'
                ? false
                : prev.widevineSupported,
            sdkFailureCode: failureCode ?? prev.sdkFailureCode,
            sdkFailureMessage: msg ?? prev.sdkFailureMessage,
            reason: msg || prev.reason,
          }));
        }
      },
      onState: (st) => {
        if (st.isAdPlaying || st.currentlyPlayingType === 'ad') {
          clearSdkNearEndTimer();
          const nextAd: SpotifyAdPlaybackState = {
            active: true,
            source: 'spotify-sdk',
            label: translate(languageRef.current, 'player.adPlaying'),
            isPlaying: st.isPlaying,
            progressSec: Math.max(0, st.positionSec || 0),
            durationSec: st.durationSec > 0 ? st.durationSec : 30,
            canPause: !st.disallows?.pausing,
            canSeek: false,
            canSkip: false,
          };
          adStateRef.current = nextAd;
          setAdState(nextAd);
          setSpotifyModeSynced('sdk');
          setIsPlaying(st.isPlaying);
          setCurrentTime(Math.max(0, st.positionSec || 0));
          setDuration(nextAd.durationSec);
          bumpMediaSessionSync();
          return;
        }
        if (adStateRef.current.active && adStateRef.current.source === 'spotify-sdk') {
          clearAdState();
        }

        const active = currentTrackRef.current;
        const activeUri =
          active?.spotifyUri ||
          (active?.spotifyId ? `spotify:track:${active.spotifyId}` : '');

        // Ignore stale SDK events pointing to a previous track while a requested track switch is in flight
        const pending = pendingSpotifyTargetRef.current;
        if (pending && Date.now() - pending.startedAt < 3500) {
          const incomingSdkId = st.track?.id ? `sp-trk-${st.track.id}` : null;
          if (incomingSdkId && incomingSdkId !== pending.trackId) {
            return;
          }
          if (incomingSdkId === pending.trackId && st.isPlaying) {
            pendingSpotifyTargetRef.current = null;
          }
        }

        const isSdkNaturalFinishShift = Boolean(
          active &&
            active.sourceType === 'spotify' &&
            spotifyActiveModeRef.current === 'sdk' &&
            !st.isPlaying &&
            st.positionSec < 1.5 &&
            activeUri &&
            st.previousTrackUris?.includes(activeUri)
        );

        // Detect external Spotify SDK track transitions (e.g. Spotify Connect / phone)
        // without stealing natural track completion back into external adoption
        if (
          st.track &&
          !isIssuingSpotifyPlayRef.current &&
          spotifyActiveModeRef.current !== 'preview' &&
          !isSdkNaturalFinishShift
        ) {
          const incomingId = `sp-trk-${st.track.id}`;
          if ((!active || active.id !== incomingId) && (st.isPlaying || !active)) {
            const cached =
              allTracksMapRef.current.get(incomingId) ??
              liveRegisteredTracksRef.current.get(incomingId);
            const resolvedTrack: Track = cached
              ? {
                  ...cached,
                  artwork: cached.artwork || st.track.artwork,
                  officialArtwork:
                    cached.officialArtwork || st.track.artwork || null,
                  albumId: cached.albumId || st.track.albumId,
                  albumTitle: cached.albumTitle || st.track.albumTitle,
                  duration: cached.duration || st.track.durationSec || 180,
                }
              : {
                  id: incomingId,
                  sourceType: 'spotify',
                  spotifyId: st.track.id,
                  spotifyUri: st.track.uri,
                  isPlayable: true,
                  title: st.track.name,
                  artistId: st.track.artistId,
                  artistName: st.track.artistName,
                  artists: st.track.artists,
                  albumId: st.track.albumId,
                  albumTitle: st.track.albumTitle,
                  trackNumber: 1,
                  duration:
                    st.track.durationSec || Math.round(st.durationSec) || 180,
                  artwork: st.track.artwork,
                  officialArtwork: st.track.artwork || null,
                  genre: 'Spotify',
                  sourceLabel: 'Spotify',
                  isOfficialHint: true,
                  resolutionStatus: 'resolved',
                  metadataStatus: 'verified',
                  lyrics: null,
                };
            setSpotifyModeSynced('sdk');
            adoptExternalSpotifyTrack(
              resolvedTrack,
              st.isPlaying,
              st.positionSec
            );
            bumpMediaSessionSync();
            return;
          }
        }

        if (!active || active.sourceType !== 'spotify') return;
        if (spotifyActiveModeRef.current !== 'sdk') return;

        syncSpotifyDisallows(st.disallows);
        if (st.track && `sp-trk-${st.track.id}` === active.id) {
          const needsMetaEnrich =
            (!active.artwork && Boolean(st.track.artwork)) ||
            (!active.officialArtwork && Boolean(st.track.artwork)) ||
            (!active.albumTitle && Boolean(st.track.albumTitle)) ||
            (!active.albumId && Boolean(st.track.albumId)) ||
            (active.duration <= 0 && st.track.durationSec > 0);
          if (needsMetaEnrich) {
            registerTracks(
              [
                {
                  ...active,
                  artwork: active.artwork || st.track.artwork,
                  officialArtwork: active.officialArtwork || st.track.artwork || null,
                  albumId: active.albumId || st.track.albumId,
                  albumTitle: active.albumTitle || st.track.albumTitle,
                  duration: active.duration > 0 ? active.duration : st.track.durationSec || 180,
                },
              ],
              true
            );
            bumpMediaSessionSync();
          }
        }

        const prevRaw = spLastStateRef.current;
        const prev =
          prevRaw.trackId === active.id
            ? prevRaw
            : {
                trackId: active.id,
                pos: 0,
                dur: active.duration || 180,
                wasPlaying: false,
                hasStartedPlayback: false,
                maxPos: 0,
                lastPlayingWallMs: 0,
                nearEndPausedAtMs: null,
                endedTrackId: null,
              };

        const now = Date.now();
        const effectiveDur = st.durationSec || prev.dur || active.duration || 180;
        const maxElapsedCapMs = Math.max(300_000, (effectiveDur + 30) * 1000);
        const elapsedSincePlayMs =
          prev.wasPlaying && prev.lastPlayingWallMs > 0
            ? Math.max(0, Math.min(maxElapsedCapMs, now - prev.lastPlayingWallMs))
            : 0;
        const projectedPos = prev.wasPlaying
          ? prev.pos + elapsedSincePlayMs / 1000
          : prev.pos;
        const nearEndLatchActive =
          prev.nearEndPausedAtMs !== null &&
          now - prev.nearEndPausedAtMs < 6000;
        const userPausedRecently = Boolean(
          userPausedRef.current &&
            userPausedRef.current.trackId === active.id &&
            now - userPausedRef.current.atMs < 6000
        );
        const hasStartedPlayback =
          prev.hasStartedPlayback ||
          prev.maxPos > 0.25 ||
          (st.isPlaying &&
            (st.positionSec > 0.2 ||
              (prev.wasPlaying && elapsedSincePlayMs > 450))) ||
          (prev.wasPlaying &&
            !st.isPlaying &&
            projectedPos >= Math.max(1.5, effectiveDur - 5.5));

        const sdkCycleKey = `${active.id}::sdk-end`;
        const shouldAdvance = shouldTriggerSdkTrackEnd({
          activeTrackId: active.id,
          activeTrackUri: activeUri,
          endedCycleKey: endedCycleKeyRef.current,
          cycleKey: sdkCycleKey,
          prevPosSec: prev.pos,
          projectedPosSec: projectedPos,
          maxObservedPosSec: prev.maxPos,
          prevDurSec: prev.dur,
          prevWasPlaying: prev.wasPlaying,
          hasStartedPlayback,
          nearEndLatchActive,
          userPausedRecently,
          currPosSec: st.positionSec,
          currDurSec: effectiveDur,
          currIsPlaying: st.isPlaying,
          currUri: st.track?.uri,
          previousTrackUris: st.previousTrackUris,
          nextTrackUris: st.nextTrackUris,
        });

        if (shouldAdvance) {
          clearSdkNearEndTimer();
          endedCycleKeyRef.current = sdkCycleKey;
          autoSkipBurstRef.current = { count: 0, windowStartMs: 0 };
          spLastStateRef.current = {
            ...prev,
            wasPlaying: false,
            nearEndPausedAtMs: null,
            endedTrackId: active.id,
          };
          if (repeatRef.current === 'one') {
            endedCycleKeyRef.current = null;
            spLastStateRef.current = {
              trackId: active.id,
              pos: 0,
              dur: effectiveDur,
              wasPlaying: true,
              hasStartedPlayback: false,
              maxPos: 0,
              lastPlayingWallMs: now,
              nearEndPausedAtMs: null,
              endedTrackId: null,
            };
            void spotifySdkRef.current
              ?.seek(0)
              .then(() => spotifySdkRef.current?.resume());
          } else {
            nextTrackFnRef.current();
          }
          return;
        }

        // Two-step SDK pause near end (e.g. paused at dur - 1.5s right before pos=0 reset):
        // keep nearEndPausedAtMs latched so the pos=0 transition isn't dropped, and start a
        // short confirmation timer in case Spotify never emits a separate pos=0 event.
        if (
          isNearEndPauseCandidate({
            posSec: st.positionSec,
            projectedPosSec: projectedPos,
            durSec: effectiveDur,
            hasStartedPlayback,
            isPlaying: st.isPlaying,
            userPausedRecently,
          })
        ) {
          const latchedAt = prev.nearEndPausedAtMs ?? now;
          spLastStateRef.current = {
            ...prev,
            trackId: active.id,
            pos: Math.max(st.positionSec, prev.pos),
            dur: effectiveDur,
            wasPlaying: true,
            hasStartedPlayback,
            maxPos: Math.max(prev.maxPos, st.positionSec),
            nearEndPausedAtMs: latchedAt,
          };
          if (sdkNearEndTimerRef.current === null) {
            const latchedTrackId = active.id;
            sdkNearEndTimerRef.current = window.setTimeout(() => {
              sdkNearEndTimerRef.current = null;
              const cur = currentTrackRef.current;
              const cycle = `${latchedTrackId}::sdk-end`;
              const uPaused = Boolean(
                userPausedRef.current &&
                  userPausedRef.current.trackId === latchedTrackId &&
                  Date.now() - userPausedRef.current.atMs < 6000
              );
              if (
                !cur ||
                cur.id !== latchedTrackId ||
                spotifyActiveModeRef.current !== 'sdk' ||
                endedCycleKeyRef.current === cycle ||
                uPaused ||
                spLastStateRef.current.nearEndPausedAtMs === null
              ) {
                return;
              }
              endedCycleKeyRef.current = cycle;
              autoSkipBurstRef.current = { count: 0, windowStartMs: 0 };
              spLastStateRef.current.wasPlaying = false;
              spLastStateRef.current.nearEndPausedAtMs = null;
              spLastStateRef.current.endedTrackId = latchedTrackId;
              if (repeatRef.current === 'one') {
                endedCycleKeyRef.current = null;
                spLastStateRef.current.pos = 0;
                spLastStateRef.current.maxPos = 0;
                spLastStateRef.current.hasStartedPlayback = false;
                spLastStateRef.current.lastPlayingWallMs = Date.now();
                void spotifySdkRef.current
                  ?.seek(0)
                  .then(() => spotifySdkRef.current?.resume());
              } else {
                nextTrackFnRef.current();
              }
            }, 680);
          }
          setCurrentTime(st.positionSec);
          if (st.durationSec > 0) setDuration(st.durationSec);
          return;
        }

        if (st.isPlaying) {
          clearSdkNearEndTimer();
          if (userPausedRef.current?.trackId === active.id) {
            userPausedRef.current = null;
          }
          if (effectiveDur > 4 && st.positionSec < effectiveDur - 3) {
            endedCycleKeyRef.current = null;
          }
          if (st.positionSec > 0.35) {
            autoSkipBurstRef.current = { count: 0, windowStartMs: 0 };
          }
        }

        spLastStateRef.current = {
          trackId: active.id,
          pos: st.positionSec,
          dur: effectiveDur,
          wasPlaying: st.isPlaying,
          hasStartedPlayback,
          maxPos:
            st.positionSec > 0.1
              ? Math.max(prev.maxPos, st.positionSec)
              : prev.maxPos,
          lastPlayingWallMs: st.isPlaying ? now : prev.lastPlayingWallMs,
          nearEndPausedAtMs: st.isPlaying ? null : prev.nearEndPausedAtMs,
          endedTrackId: st.isPlaying ? null : prev.endedTrackId,
        };

        if (
          prev.wasPlaying !== st.isPlaying ||
          (!prev.hasStartedPlayback && hasStartedPlayback)
        ) {
          bumpMediaSessionSync();
        }
        setSpotifyModeSynced('sdk');
        setIsPlaying(st.isPlaying);
        setCurrentTime(st.positionSec);
        if (st.durationSec > 0) {
          setDuration(st.durationSec);
        }
      },
    });
    spotifySdkRef.current = ctrl;
    return ctrl;
  }, [
    adoptExternalSpotifyTrack,
    bumpMediaSessionSync,
    clearAdState,
    clearSdkNearEndTimer,
    registerTracks,
    setSpotifyModeSynced,
    syncSpotifyDisallows,
  ]);

  useEffect(() => {
    if (spotifyStatus && !spotifyStatus.authenticated) {
      clearSdkNearEndTimer();
      if (spotifySdkRef.current) {
        spotifySdkRef.current.destroy();
        spotifySdkRef.current = null;
      }
      setSpotifyModeSynced('none');
      pendingSpotifyTargetRef.current = null;
      endedCycleKeyRef.current = null;
      setSpotifySdkStatus('idle');
    }
  }, [spotifyStatus, clearSdkNearEndTimer]);

  // Spotify SDK smooth boundary watcher: keeps progress bar moving smoothly and triggers immediate
  // SDK state poll right as a track reaches its duration (even if browser timers throttled).
  useEffect(() => {
    if (!spotifyStatus?.authenticated) return;
    if (!currentTrack || currentTrack.sourceType !== 'spotify') return;
    if (!isPlaying) return;

    const timer = window.setInterval(() => {
      if (
        spotifyActiveModeRef.current !== 'sdk' ||
        isIssuingSpotifyPlayRef.current
      ) {
        return;
      }
      const st = spLastStateRef.current;
      if (!st.wasPlaying || st.trackId !== currentTrack.id) return;
      const now = Date.now();
      const cap =
        st.dur > 0 ? st.dur : duration > 0 ? duration : currentTrack.duration || 180;
      const maxElapsedCapSec = Math.max(300, cap + 30);
      const elapsedSec =
        st.lastPlayingWallMs > 0
          ? Math.max(0, Math.min(maxElapsedCapSec, (now - st.lastPlayingWallMs) / 1000))
          : 0;
      const projected = Math.min(cap, st.pos + elapsedSec);
      if (elapsedSec > 0.25) {
        setCurrentTime(projected);
      }
      if (cap > 2 && st.pos + elapsedSec >= cap - 0.1) {
        void spotifySdkRef.current?.pollNow();
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [
    spotifyStatus?.authenticated,
    currentTrack?.id,
    currentTrack?.sourceType,
    currentTrack?.duration,
    isPlaying,
    duration,
  ]);

  // Spotify Connect active playback timer & state polling (keeps progress bar, lyrics, and auto-next accurate in Connect mode)
  useEffect(() => {
    if (!spotifyStatus?.authenticated) return;
    if (!currentTrack || currentTrack.sourceType !== 'spotify') return;

    let cancelled = false;
    let pollInFlight = false;
    let lastTickMs = performance.now();

    const tickTimer = window.setInterval(() => {
      if (cancelled || spotifyActiveModeRef.current !== 'connect') {
        lastTickMs = performance.now();
        return;
      }
      const now = performance.now();
      const dt = Math.max(0, (now - lastTickMs) / 1000);
      lastTickMs = now;
      if (dt > 0 && dt < 5 && isPlaying) {
        setCurrentTime((prev) => {
          const cap = adStateRef.current.active
            ? adStateRef.current.durationSec || 30
            : duration > 0
              ? duration
              : currentTrack.duration || 180;
          return Math.min(cap, prev + dt);
        });
      }
    }, 500);

    const pollConnectState = async () => {
      if (
        cancelled ||
        pollInFlight ||
        spotifyActiveModeRef.current !== 'connect' ||
        isIssuingSpotifyPlayRef.current
      ) {
        return;
      }
      pollInFlight = true;
      try {
        const st = await fetchSpotifyPlayerState();
        if (cancelled || !st || spotifyActiveModeRef.current !== 'connect') {
          return;
        }
        if (st.device) {
          setActiveConnectDevice(st.device);
        }
        if (st.isAdPlaying || st.currentlyPlayingType === 'ad') {
          const nextAd: SpotifyAdPlaybackState = {
            active: true,
            source: 'spotify-connect',
            label: translate(languageRef.current, 'player.adPlaying'),
            isPlaying: st.isPlaying,
            progressSec: Math.max(0, st.progressSec || 0),
            durationSec: st.durationSec && st.durationSec > 0 ? st.durationSec : 30,
            canPause: !st.disallows?.pausing,
            canSeek: false,
            canSkip: false,
          };
          adStateRef.current = nextAd;
          setAdState(nextAd);
          setIsPlaying(st.isPlaying);
          setCurrentTime(Math.max(0, st.progressSec || 0));
          setDuration(nextAd.durationSec);
          bumpMediaSessionSync();
          return;
        }
        if (
          adStateRef.current.active &&
          adStateRef.current.source === 'spotify-connect'
        ) {
          clearAdState();
        }
        const active = currentTrackRef.current;
        if (!active || active.sourceType !== 'spotify') return;

        const now = Date.now();
        const prev =
          spLastStateRef.current.trackId === active.id
            ? spLastStateRef.current
            : {
                trackId: active.id,
                pos: 0,
                dur: active.duration || duration || 180,
                wasPlaying: false,
                hasStartedPlayback: false,
                maxPos: 0,
                lastPlayingWallMs: 0,
                nearEndPausedAtMs: null,
                endedTrackId: null,
              };
        const trackDur = st.track?.duration || prev.dur || duration || 180;
        const maxElapsedCapSec = Math.max(300, trackDur + 30);
        const projectedPos =
          prev.wasPlaying && prev.lastPlayingWallMs > 0
            ? prev.pos +
              Math.max(0, Math.min(maxElapsedCapSec, (now - prev.lastPlayingWallMs) / 1000))
            : prev.pos;
        const userPausedRecently = Boolean(
          userPausedRef.current &&
            userPausedRef.current.trackId === active.id &&
            now - userPausedRef.current.atMs < 6000
        );
        const connectCycleKey = `${active.id}::connect-end`;

        // If Connect returned no active item after playing up to track end, treat as completed
        if (!st.track) {
          if (
            prev.hasStartedPlayback &&
            prev.wasPlaying &&
            Math.max(prev.pos, prev.maxPos, projectedPos) >=
              Math.max(0.5, trackDur - 5) &&
            endedCycleKeyRef.current !== connectCycleKey
          ) {
            endedCycleKeyRef.current = connectCycleKey;
            spLastStateRef.current.wasPlaying = false;
            if (repeatRef.current === 'one') {
              endedCycleKeyRef.current = null;
              const uri =
                active.spotifyUri ||
                (active.spotifyId ? `spotify:track:${active.spotifyId}` : '');
              if (uri) {
                void playSpotifyOnDevice(
                  uri,
                  selectedConnectDeviceIdRef.current,
                  0
                );
              }
            } else {
              nextTrackFnRef.current();
            }
          }
          return;
        }

        if (st.device) {
          setActiveConnectDevice(st.device);
        }

        if (st.track.id === active.id) {
          const hasStarted =
            prev.hasStartedPlayback ||
            prev.maxPos > 0.25 ||
            (st.isPlaying && st.progressSec > 0.25);
          const nearEndLatch =
            prev.nearEndPausedAtMs !== null &&
            now - prev.nearEndPausedAtMs < 8000;

          const finishedOnConnect = shouldTriggerSdkTrackEnd({
            activeTrackId: active.id,
            activeTrackUri: active.spotifyUri,
            endedCycleKey: endedCycleKeyRef.current,
            cycleKey: connectCycleKey,
            prevPosSec: prev.pos,
            projectedPosSec: projectedPos,
            maxObservedPosSec: prev.maxPos,
            prevDurSec: prev.dur,
            prevWasPlaying: prev.wasPlaying,
            hasStartedPlayback: hasStarted,
            nearEndLatchActive: nearEndLatch,
            userPausedRecently,
            currPosSec: st.progressSec,
            currDurSec: trackDur,
            currIsPlaying: st.isPlaying,
            currUri: st.track.spotifyUri,
          });

          if (finishedOnConnect) {
            endedCycleKeyRef.current = connectCycleKey;
            spLastStateRef.current.wasPlaying = false;
            spLastStateRef.current.nearEndPausedAtMs = null;
            if (repeatRef.current === 'one') {
              endedCycleKeyRef.current = null;
              const uri =
                active.spotifyUri ||
                (active.spotifyId ? `spotify:track:${active.spotifyId}` : '');
              if (uri) {
                spLastStateRef.current.pos = 0;
                spLastStateRef.current.maxPos = 0;
                spLastStateRef.current.hasStartedPlayback = false;
                spLastStateRef.current.lastPlayingWallMs = now;
                void playSpotifyOnDevice(
                  uri,
                  selectedConnectDeviceIdRef.current,
                  0
                );
              }
            } else {
              nextTrackFnRef.current();
            }
            return;
          }

          const nearEndPause = isNearEndPauseCandidate({
            posSec: st.progressSec,
            projectedPosSec: projectedPos,
            durSec: trackDur,
            hasStartedPlayback: hasStarted,
            isPlaying: st.isPlaying,
            userPausedRecently,
          });

          if (st.isPlaying && st.progressSec < trackDur - 4) {
            endedCycleKeyRef.current = null;
          }

          syncSpotifyDisallows(st.disallows);
          const needsConnectEnrich =
            (!active.artwork && Boolean(st.track.artwork)) ||
            (!active.officialArtwork && Boolean(st.track.artwork)) ||
            (!active.albumTitle && Boolean(st.track.albumTitle)) ||
            (!active.albumId && Boolean(st.track.albumId)) ||
            (active.duration <= 0 && st.track.duration > 0);
          if (needsConnectEnrich) {
            registerTracks(
              [
                {
                  ...active,
                  artwork: active.artwork || st.track.artwork,
                  officialArtwork: active.officialArtwork || st.track.officialArtwork || st.track.artwork || null,
                  albumId: active.albumId || st.track.albumId,
                  albumTitle: active.albumTitle || st.track.albumTitle,
                  duration: active.duration > 0 ? active.duration : st.track.duration || 180,
                },
              ],
              true
            );
          }

          spLastStateRef.current = {
            trackId: active.id,
            pos: nearEndPause ? Math.max(st.progressSec, prev.pos) : st.progressSec,
            dur: trackDur,
            wasPlaying: st.isPlaying || nearEndPause,
            hasStartedPlayback: hasStarted,
            maxPos:
              st.progressSec > 0.1
                ? Math.max(prev.maxPos, st.progressSec)
                : prev.maxPos,
            lastPlayingWallMs: st.isPlaying ? now : prev.lastPlayingWallMs,
            nearEndPausedAtMs: nearEndPause
              ? prev.nearEndPausedAtMs ?? now
              : st.isPlaying
                ? null
                : prev.nearEndPausedAtMs,
            endedTrackId: st.isPlaying ? null : prev.endedTrackId,
          };
          if (prev.wasPlaying !== st.isPlaying || needsConnectEnrich) {
            bumpMediaSessionSync();
          }
          const suppressStaleResume =
            st.isPlaying &&
            !isPlayingRef.current &&
            (quickPreviewActiveRef.current ||
              userPausedRecently ||
              Date.now() - lastPreviewPausedAtRef.current < 3500);
          if (!suppressStaleResume) {
            setIsPlaying(st.isPlaying);
            setCurrentTime(st.progressSec);
          }
          if (st.track.duration > 0) setDuration(st.track.duration);
        } else if (st.isPlaying) {
          syncSpotifyDisallows(st.disallows);
          adoptExternalSpotifyTrack(st.track, st.isPlaying, st.progressSec);
          bumpMediaSessionSync();
        }
      } finally {
        pollInFlight = false;
      }
    };

    const pollInterval = window.setInterval(() => {
      void pollConnectState();
    }, 2200);

    return () => {
      cancelled = true;
      window.clearInterval(tickTimer);
      window.clearInterval(pollInterval);
    };
  }, [
    spotifyStatus?.authenticated,
    currentTrack?.id,
    currentTrack?.sourceType,
    currentTrack?.duration,
    isPlaying,
    duration,
    adoptExternalSpotifyTrack,
    bumpMediaSessionSync,
    clearAdState,
    registerTracks,
    syncSpotifyDisallows,
  ]);

  // Cross-device Spotify Connect synchronization (syncs external playback across desktop/mobile without auto-starting duplicate SDK audio)
  useEffect(() => {
    if (!spotifyStatus?.authenticated) return;

    let cancelled = false;
    const syncExternalPlayback = async () => {
      if (
        cancelled ||
        isIssuingSpotifyPlayRef.current ||
        spotifyActiveModeRef.current === 'preview' ||
        spotifyActiveModeRef.current === 'connect'
      ) {
        return;
      }
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      const st = await fetchSpotifyPlayerState();
      if (cancelled || !st) return;

      if (st.device) {
        setActiveConnectDevice(st.device);
        const isOurBrowserSdk = Boolean(
          spotifySdkRef.current?.getDeviceId() &&
            st.device.id === spotifySdkRef.current.getDeviceId()
        );
        if (!isOurBrowserSdk && st.device.id) {
          setSelectedConnectDeviceId((prev) => prev ?? st.device!.id);
        }
      }

      const active = currentTrackRef.current;
      // Never override an active local audio/video file
      if (active && active.sourceType === 'local') return;

      const isOurBrowserSdkDevice = Boolean(
        st.device?.id &&
          spotifySdkRef.current?.getDeviceId() &&
          st.device.id === spotifySdkRef.current.getDeviceId()
      );

      if (st.isAdPlaying || st.currentlyPlayingType === 'ad') {
        if (!isOurBrowserSdkDevice && st.isPlaying) {
          setSpotifyModeSynced('connect');
        }
        const nextAd: SpotifyAdPlaybackState = {
          active: true,
          source: isOurBrowserSdkDevice ? 'spotify-sdk' : 'spotify-connect',
          label: translate(languageRef.current, 'player.adPlaying'),
          isPlaying: st.isPlaying,
          progressSec: Math.max(0, st.progressSec || 0),
          durationSec: st.durationSec && st.durationSec > 0 ? st.durationSec : 30,
          canPause: !st.disallows?.pausing,
          canSeek: false,
          canSkip: false,
        };
        adStateRef.current = nextAd;
        setAdState(nextAd);
        setIsPlaying(st.isPlaying);
        setCurrentTime(Math.max(0, st.progressSec || 0));
        setDuration(nextAd.durationSec);
        bumpMediaSessionSync();
        return;
      }

      if (adStateRef.current.active && adStateRef.current.source === 'spotify-connect') {
        clearAdState();
      }

      if (!st.track) return;

      // If another device (phone/desktop) is actively playing, adopt it in Connect sync mode
      // WITHOUT transferring playback or starting duplicate SDK audio on this device.
      if (!active) {
        if (st.isPlaying) {
          if (!isOurBrowserSdkDevice) {
            setSpotifyModeSynced('connect');
          }
          adoptExternalSpotifyTrack(st.track, st.isPlaying, st.progressSec);
        }
        return;
      }

      if (active.id !== st.track.id) {
        if (st.isPlaying && spotifyActiveModeRef.current !== 'sdk') {
          if (!isOurBrowserSdkDevice) {
            setSpotifyModeSynced('connect');
          }
          adoptExternalSpotifyTrack(st.track, st.isPlaying, st.progressSec);
        }
        return;
      }

      // Same track playing or paused externally while SDK is not running locally
      if (spotifyActiveModeRef.current === 'none') {
        const recentPreviewPause =
          quickPreviewActiveRef.current ||
          Date.now() - lastPreviewPausedAtRef.current < 3500;
        if (!isOurBrowserSdkDevice && st.isPlaying && !recentPreviewPause) {
          setSpotifyModeSynced('connect');
        }
        syncSpotifyDisallows(st.disallows);
        if (!(st.isPlaying && !isPlayingRef.current && recentPreviewPause)) {
          setIsPlaying(st.isPlaying);
          if (Math.abs(playbackTimeRef.current - st.progressSec) > 2.2) {
            setCurrentTime(st.progressSec);
          }
        }
        bumpMediaSessionSync();
      }
    };

    const initialTimer = window.setTimeout(() => {
      void syncExternalPlayback();
    }, 900);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncExternalPlayback();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const pollId = window.setInterval(() => {
      void syncExternalPlayback();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(pollId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [spotifyStatus?.authenticated, adoptExternalSpotifyTrack, bumpMediaSessionSync, clearAdState, setCurrentTime]);

  const playOnConnectDevice = useCallback(
    async (track: Track, explicitDeviceId?: string | null): Promise<boolean> => {
      const spAuth = spotifyStatusRef.current;
      if (!spAuth?.authenticated || normalizeSpotifyTier(spAuth) !== 'premium') {
        setPlaybackError(
          translate(languageRef.current, 'playback.errPremiumRequired')
        );
        return false;
      }
      const uri =
        track.spotifyUri ||
        (track.spotifyId ? `spotify:track:${track.spotifyId}` : '');
      if (!uri) return false;
      const targetDevice =
        explicitDeviceId ??
        selectedConnectDeviceIdRef.current ??
        spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)?.id ??
        spotifyDevicesRef.current.find((d) => !d.isRestricted)?.id ??
        null;
      notifyManualMainPlaybackStarted();
      clearSdkNearEndTimer();
      userPausedRef.current = null;
      pendingSpotifyTargetRef.current = {
        trackId: track.id,
        startedAt: Date.now(),
      };
      endedCycleKeyRef.current = null;
      try {
        await playSpotifyOnDevice(uri, targetDevice);
        const pendingResume =
          restoredResumeSeekRef.current?.trackId === track.id &&
          restoredResumeSeekRef.current.positionSec > 0.5
            ? Math.min(
                restoredResumeSeekRef.current.positionSec,
                Math.max(0, (track.duration || 180) - 1)
              )
            : 0;
        if (restoredResumeSeekRef.current?.trackId === track.id) {
          restoredResumeSeekRef.current = null;
        }
        setSpotifyModeSynced('connect');
        loadedSpotifyTrackIdRef.current = track.id;
        spLastStateRef.current = {
          trackId: track.id,
          pos: pendingResume,
          dur: track.duration || 180,
          wasPlaying: true,
          hasStartedPlayback: false,
          maxPos: pendingResume,
          lastPlayingWallMs: Date.now(),
          nearEndPausedAtMs: null,
          endedTrackId: null,
        };
        persistedPlaybackPosRef.current = pendingResume;
        setCurrentTrackId(track.id);
        setDuration(track.duration || 180);
        setCurrentTime(pendingResume);
        setIsPlaying(true);
        bumpMediaSessionSync();
        setPlaybackError(null);
        markPlaybackOutcomeStarted(track.id);
        if (pendingResume > 0.5) {
          void seekSpotifyRemote(
            Math.round(pendingResume * 1000),
            targetDevice
          ).catch(() => {});
        }
        const deviceMeta = spotifyDevicesRef.current.find(
          (d) => (targetDevice ? d.id === targetDevice : d.isActive)
        );
        if (!deviceMeta || deviceMeta.supportsVolume !== false) {
          const connectPct = toSpotifyConnectVolumePercent(
            isMutedRef.current ? 0 : volumeRef.current
          );
          lastSyncedConnectVolRef.current = {
            deviceId: targetDevice,
            percent: connectPct,
          };
          void setSpotifyConnectVolume(connectPct, targetDevice).catch(() => {});
        }
        void refreshSpotifyRemoteQueue();
        return true;
      } catch (err) {
        pendingSpotifyTargetRef.current = null;
        setPlaybackError(
          err instanceof Error
            ? err.message
            : translate(languageRef.current, 'playback.errConnectDevices')
        );
        return false;
      }
    },
    [clearSdkNearEndTimer, refreshSpotifyRemoteQueue]
  );

  const startSpotifyPlayback = useCallback(
    async (target: Track) => {
      const reqSeq = ++playRequestSeqRef.current;
      issuingPlaySeqRef.current = reqSeq;
      const spAuth = spotifyStatusRef.current;
      const pAudio = previewAudioRef.current;
      clearSdkNearEndTimer();
      userPausedRef.current = null;
      setSpotifyModeSynced('none');
      endedCycleKeyRef.current = null;
      pendingSpotifyTargetRef.current = {
        trackId: target.id,
        startedAt: Date.now(),
      };
      spLastStateRef.current = {
        trackId: target.id,
        pos: 0,
        dur: target.duration || 180,
        wasPlaying: false,
        hasStartedPlayback: false,
        maxPos: 0,
        lastPlayingWallMs: 0,
        nearEndPausedAtMs: null,
        endedTrackId: null,
      };

      if (target.isPlayable === false) {
        pendingSpotifyTargetRef.current = null;
        if (queueRef.current.length > 1 && autoSkipBurstRef.current.count < 5) {
          const now = Date.now();
          if (now - autoSkipBurstRef.current.windowStartMs > 8000) {
            autoSkipBurstRef.current = { count: 1, windowStartMs: now };
          } else {
            autoSkipBurstRef.current.count += 1;
          }
          nextTrackFnRef.current();
          return;
        }
        setIsPlaying(false);
        setPlaybackError(
          translate(languageRef.current, 'playback.errTrackUnplayable', {
            title: target.title,
          })
        );
        return;
      }

      const compat = await refreshSpotifyCompatibility();
      if (playRequestSeqRef.current !== reqSeq) return;

      const sdkAlreadyUnsupported =
        spotifySdkRef.current?.getStatus() === 'unsupported';
      const drmBlocked =
        !compat.drmSupported ||
        compat.sdkFailureCode === 'EME_UNSUPPORTED' ||
        sdkAlreadyUnsupported;

      let sdkPlayStatus: number | null = null;

      const spTier = normalizeSpotifyTier(spAuth);
      const isSpPremium = Boolean(spAuth?.authenticated && spTier === 'premium');

      // 1. Direct Spotify Web Playback SDK ONLY when browser DRM (EME/Widevine) is supported AND account is Premium
      if (
        !drmBlocked &&
        isSpPremium &&
        target.spotifyUri
      ) {
        isIssuingSpotifyPlayRef.current = true;
        try {
          const sdk = ensureSpotifySdkController();
          const initialGain = toPerceptualGain(
            isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
          );
          const ready = await sdk.init(initialGain);
          if (
            playRequestSeqRef.current !== reqSeq ||
            currentTrackRef.current?.id !== target.id
          ) {
            return;
          }
          if (ready) {
            const latestGain = toPerceptualGain(
              isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
            );
            void sdk.setVolume(latestGain);
            const played = await sdk.playUri(target.spotifyUri);
            sdkPlayStatus = sdk.getLastPlayHttpStatus();
            if (
              playRequestSeqRef.current !== reqSeq ||
              currentTrackRef.current?.id !== target.id
            ) {
              return;
            }
            if (played) {
              const pendingResume =
                restoredResumeSeekRef.current?.trackId === target.id &&
                restoredResumeSeekRef.current.positionSec > 0.5
                  ? Math.min(
                      restoredResumeSeekRef.current.positionSec,
                      Math.max(0, (target.duration || 180) - 1)
                    )
                  : 0;
              if (restoredResumeSeekRef.current?.trackId === target.id) {
                restoredResumeSeekRef.current = null;
              }
              setSpotifyModeSynced('sdk');
              setSpotifyRemoteQueue([]);
              void sdk.setVolume(
                toPerceptualGain(
                  isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
                )
              );
              persistedPlaybackPosRef.current = pendingResume;
              spLastStateRef.current = {
                trackId: target.id,
                pos: pendingResume,
                dur: target.duration || 180,
                wasPlaying: true,
                hasStartedPlayback: false,
                maxPos: pendingResume,
                lastPlayingWallMs: Date.now(),
                nearEndPausedAtMs: null,
                endedTrackId: null,
              };
              if (pendingResume > 0.5) {
                setCurrentTime(pendingResume);
                void sdk.seek(pendingResume);
              }
              setIsPlaying(true);
              bumpMediaSessionSync();
              setPlaybackError(null);
              markPlaybackOutcomeStarted(target.id);
              return;
            }
          }
        } finally {
          window.setTimeout(() => {
            if (issuingPlaySeqRef.current === reqSeq) {
              isIssuingSpotifyPlayRef.current = false;
            }
          }, 900);
        }
      }

      // 2. If browser lacks DRM but user has an active/selected Spotify Connect device & Premium, route to Connect
      if (
        drmBlocked &&
        isSpPremium &&
        target.spotifyUri
      ) {
        const availableDevice =
          selectedConnectDeviceIdRef.current ??
          spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)?.id;
        if (availableDevice) {
          try {
            await playSpotifyOnDevice(target.spotifyUri, availableDevice);
            if (
              playRequestSeqRef.current !== reqSeq ||
              currentTrackRef.current?.id !== target.id
            ) {
              return;
            }
            const pendingResume =
              restoredResumeSeekRef.current?.trackId === target.id &&
              restoredResumeSeekRef.current.positionSec > 0.5
                ? Math.min(
                    restoredResumeSeekRef.current.positionSec,
                    Math.max(0, (target.duration || 180) - 1)
                  )
                : 0;
            if (restoredResumeSeekRef.current?.trackId === target.id) {
              restoredResumeSeekRef.current = null;
            }
            setSpotifyModeSynced('connect');
            persistedPlaybackPosRef.current = pendingResume;
            spLastStateRef.current = {
              trackId: target.id,
              pos: pendingResume,
              dur: target.duration || 180,
              wasPlaying: true,
              hasStartedPlayback: false,
              maxPos: pendingResume,
              lastPlayingWallMs: Date.now(),
              nearEndPausedAtMs: null,
              endedTrackId: null,
            };
            if (pendingResume > 0.5) {
              setCurrentTime(pendingResume);
              void seekSpotifyRemote(
                Math.round(pendingResume * 1000),
                availableDevice
              ).catch(() => {});
            }
            setIsPlaying(true);
            bumpMediaSessionSync();
            setPlaybackError(null);
            markPlaybackOutcomeStarted(target.id);
            const deviceMeta = spotifyDevicesRef.current.find(
              (d) => d.id === availableDevice
            );
            if (!deviceMeta || deviceMeta.supportsVolume !== false) {
              const connectPct = toSpotifyConnectVolumePercent(
                isMutedRef.current ? 0 : volumeRef.current
              );
              lastSyncedConnectVolRef.current = {
                deviceId: availableDevice,
                percent: connectPct,
              };
              void setSpotifyConnectVolume(connectPct, availableDevice).catch(() => {});
            }
            return;
          } catch {
            // Fall back cleanly to 30s preview or compatibility message
          }
        }
      }

      // 3. 30-second MP3 preview playback if provided by Spotify catalog (works in DRM-free browsers)
      if (target.previewUrl && pAudio) {
        setSpotifyModeSynced('preview');
        setDuration(
          Number.isFinite(pAudio.duration) && pAudio.duration > 0 && pAudio.duration <= 35
            ? pAudio.duration
            : 0
        );
        pAudio.src = target.previewUrl;
        pAudio.volume = toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        );
        pAudio.muted = isMutedRef.current;
        pAudio.load();
        try {
          await pAudio.play();
          if (
            playRequestSeqRef.current !== reqSeq ||
            currentTrackRef.current?.id !== target.id
          ) {
            pAudio.pause();
            return;
          }
          if (
            Number.isFinite(pAudio.duration) &&
            pAudio.duration > 0
          ) {
            setDuration(pAudio.duration);
          }
          if (
            restoredResumeSeekRef.current?.trackId === target.id &&
            restoredResumeSeekRef.current.positionSec > 0.25 &&
            pAudio.readyState >= 1
          ) {
            const previewDur =
              Number.isFinite(pAudio.duration) && pAudio.duration > 0
                ? pAudio.duration
                : 30;
            const clampedPreviewPos = Math.min(
              restoredResumeSeekRef.current.positionSec,
              Math.max(0, previewDur - 0.25)
            );
            restoredResumeSeekRef.current = null;
            pAudio.currentTime = clampedPreviewPos;
            persistedPlaybackPosRef.current = clampedPreviewPos;
            setCurrentTime(clampedPreviewPos);
          }
          pendingSpotifyTargetRef.current = null;
          setIsPlaying(true);
          bumpMediaSessionSync();
          setPlaybackError(null);
          markPlaybackOutcomeStarted(target.id);
          return;
        } catch (err) {
          setSpotifyModeSynced('none');
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
            setPlaybackError(
              translate(languageRef.current, 'sync.autoplayBlocked')
            );
            return;
          }
        }
      }

      if (playRequestSeqRef.current !== reqSeq) return;
      pendingSpotifyTargetRef.current = null;

      // If Spotify reported track restriction (403) during queue progression, skip cleanly up to burst limit
      if (
        sdkPlayStatus === 403 &&
        (manualQueueRef.current.length > 0 || queueRef.current.length > 1) &&
        autoSkipBurstRef.current.count < 3
      ) {
        const now = Date.now();
        if (now - autoSkipBurstRef.current.windowStartMs > 8000) {
          autoSkipBurstRef.current = { count: 1, windowStartMs: now };
        } else {
          autoSkipBurstRef.current.count += 1;
        }
        window.setTimeout(() => {
          if (playRequestSeqRef.current === reqSeq) {
            nextTrackFnRef.current();
          }
        }, 200);
        return;
      }

      // If Free tier or missing preview, offer cleanly labeled playback of an authorized matching uploaded local file if available
      if (!isSpPremium) {
        const localMatch = findMatchingAuthorizedLocalTrack(target);
        if (localMatch) {
          clearAdState();
          showQueueNotice(
            'info',
            translate(languageRef.current, 'playback.freeLocalFallbackNotice', {
              title: localMatch.title,
            })
          );
          playTrackRef.current?.(localMatch.id, undefined, localMatch);
          return;
        }
      }

      setIsPlaying(false);
      if (!spAuth?.authenticated) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errConnectRequired')
        );
      } else if (!isSpPremium) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errPremiumRequired')
        );
      } else if (drmBlocked) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errDrmUnsupported', {
            browser: compat.browserName,
          })
        );
      } else {
        setPlaybackError(
          spotifySdkRef.current?.getLastMessage() ||
            translate(languageRef.current, 'playback.errSdkUnavailable')
        );
      }
    },
    [
      clearAdState,
      clearSdkNearEndTimer,
      ensureSpotifySdkController,
      findMatchingAuthorizedLocalTrack,
      refreshSpotifyCompatibility,
      showQueueNotice,
    ]
  );

  // Switch cleanly between Spotify SDK / preview, explicit local files, and podcast episodes
  const prevSourceSwitchIdRef = useRef<string | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    const previewAudio = previewAudioRef.current;
    const podcastAudio = podcastAudioRef.current;
    const videoEl = localVideoElRef.current;
    if (!audio) return;

    if (!currentTrack) {
      clearAdState();
      if (!audio.paused) audio.pause();
      if (previewAudio && !previewAudio.paused) previewAudio.pause();
      if (podcastAudio && !podcastAudio.paused) podcastAudio.pause();
      if (videoEl && !videoEl.paused) videoEl.pause();
      if (spotifyActiveModeRef.current === 'sdk') {
        void spotifySdkRef.current?.pause();
      }
      setSpotifyModeSynced('none');
      loadedSpotifyTrackIdRef.current = null;
      loadedLocalTrackIdRef.current = null;
      loadedPodcastTrackIdRef.current = null;
      prevSourceSwitchIdRef.current = null;
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const isSameTrack = prevSourceSwitchIdRef.current === currentTrack.id;
    prevSourceSwitchIdRef.current = currentTrack.id;

    if (currentTrack.sourceType !== 'spotify') {
      clearAdState();
      loadedSpotifyTrackIdRef.current = null;
      if (spotifyActiveModeRef.current === 'sdk') {
        void spotifySdkRef.current?.pause();
      }
      if (previewAudio && !previewAudio.paused) {
        previewAudio.pause();
      }
      setSpotifyModeSynced('none');
      setSpotifyRemoteQueue([]);
    }

    if (!isSameTrack) {
      setPodcastVideoError(null);
      setSelectedPodcastVideoSourceId(null);
      podcastExternalControllerRef.current = null;
      podcastExternalPlayingRef.current = false;
    }

    if (currentTrack.sourceType !== 'podcast') {
      loadedPodcastTrackIdRef.current = null;
      if (podcastAudioHlsRef.current) {
        podcastAudioHlsRef.current.destroy();
        podcastAudioHlsRef.current = null;
      }
      if (podcastAudio && !podcastAudio.paused) {
        podcastAudio.pause();
      }
      if (podcastVideoElRef.current && !podcastVideoElRef.current.paused) {
        podcastVideoElRef.current.pause();
      }
      setPodcastVideoResolution(null);
      if (podcastMediaModeRef.current !== 'audio') {
        podcastMediaModeRef.current = 'audio';
        setPodcastMediaModeState('audio');
      }
    }

    const pendingResumeSec =
      restoredResumeSeekRef.current?.trackId === currentTrack.id
        ? restoredResumeSeekRef.current.positionSec
        : 0;

    if (currentTrack.sourceType === 'podcast') {
      if (!audio.paused) audio.pause();
      if (videoEl && !videoEl.paused) videoEl.pause();
      loadedLocalTrackIdRef.current = null;

      if (podcastAudio && loadedPodcastTrackIdRef.current !== currentTrack.id) {
        const url = currentTrack.audioUrl || null;
        const epResume =
          restoredEpisodeResumeSecRef.current?.trackId === currentTrack.id
            ? restoredEpisodeResumeSecRef.current.positionSec
            : pendingResumeSec;
        setCurrentTime(epResume);
        setDuration(currentTrack.duration || 0);

        if (podcastAudioHlsRef.current) {
          podcastAudioHlsRef.current.destroy();
          podcastAudioHlsRef.current = null;
        }

        if (url && currentTrack.isPlayable !== false) {
          loadedPodcastTrackIdRef.current = currentTrack.id;
          const isHlsUrl = /\.m3u8(\?|$)/i.test(url);
          if (
            isHlsUrl &&
            !podcastAudio.canPlayType('application/vnd.apple.mpegurl') &&
            Hls.isSupported()
          ) {
            const hls = new Hls({ enableWorker: true });
            podcastAudioHlsRef.current = hls;
            hls.loadSource(url);
            hls.attachMedia(podcastAudio);
          } else {
            podcastAudio.src = url;
            podcastAudio.load();
          }
          podcastAudio.playbackRate = podcastPlaybackSpeedRef.current;
          const usingExternalVideo = podcastMediaModeRef.current === 'video';
          if (shouldAutoPlayPodcastRef.current && !usingExternalVideo) {
            podcastAudio
              .play()
              .then(() => {
                setIsPlaying(true);
                markPlaybackOutcomeStarted(currentTrack.id);
              })
              .catch((err) => {
                setIsPlaying(false);
                if (err instanceof DOMException && err.name === 'NotAllowedError') {
                  setAutoplayBlocked(true);
                  setPlaybackError(
                    translate(languageRef.current, 'sync.autoplayBlocked')
                  );
                } else {
                  setPlaybackError(
                    translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
                      title: currentTrack.title,
                    })
                  );
                }
              });
          } else if (usingExternalVideo && !podcastAudio.paused) {
            podcastAudio.pause();
          }
        } else {
          loadedPodcastTrackIdRef.current = null;
          setIsPlaying(false);
          setPlaybackError(
            translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
              title: currentTrack.title,
            })
          );
        }
      }
      return;
    }

    if (currentTrack.sourceType === 'spotify') {
      if (!audio.paused) audio.pause();
      if (videoEl && !videoEl.paused) videoEl.pause();
      if (!isSameTrack) {
        setCurrentTime(pendingResumeSec);
        setDuration(currentTrack.duration || 180);
      }
      if (
        shouldAutoPlaySpotifyRef.current &&
        loadedSpotifyTrackIdRef.current !== currentTrack.id
      ) {
        loadedSpotifyTrackIdRef.current = currentTrack.id;
        shouldAutoPlaySpotifyRef.current = false;
        void startSpotifyPlayback(currentTrack);
      }
      return;
    }

    if (currentTrack.videoUrl) {
      if (!audio.paused) audio.pause();
      if (loadedLocalTrackIdRef.current !== currentTrack.id) {
        setCurrentTime(pendingResumeSec);
        setDuration(currentTrack.duration || 0);
        if (videoEl) {
          loadedLocalTrackIdRef.current = currentTrack.id;
          videoEl.src = currentTrack.videoUrl;
          videoEl.load();
          if (shouldAutoPlayLocalRef.current) {
            ensureAudioAnalyser();
            videoEl
              .play()
              .then(() => {
                setIsPlaying(true);
                markPlaybackOutcomeStarted(currentTrack.id);
              })
              .catch((err) => {
                setIsPlaying(false);
                if (err instanceof DOMException && err.name === 'NotAllowedError') {
                  setAutoplayBlocked(true);
                  setPlaybackError(
                    translate(languageRef.current, 'sync.autoplayBlocked')
                  );
                } else {
                  setPlaybackError(
                    translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                      title: currentTrack.title,
                    })
                  );
                }
              });
          }
        } else {
          loadedLocalTrackIdRef.current = null;
        }
      }
      return;
    }

    if (videoEl && !videoEl.paused) {
      videoEl.pause();
    }

    if (loadedLocalTrackIdRef.current !== currentTrack.id) {
      const url = currentTrack.audioUrl || null;
      setCurrentTime(pendingResumeSec);
      setDuration(currentTrack.duration || 0);

      if (url && currentTrack.isPlayable !== false && currentTrack.mediaAvailable !== false) {
        loadedLocalTrackIdRef.current = currentTrack.id;
        audio.src = url;
        audio.load();
        if (shouldAutoPlayLocalRef.current) {
          ensureAudioAnalyser();
          audio
            .play()
            .then(() => {
              setIsPlaying(true);
              markPlaybackOutcomeStarted(currentTrack.id);
            })
            .catch((err) => {
              setIsPlaying(false);
              if (err instanceof DOMException && err.name === 'NotAllowedError') {
                setAutoplayBlocked(true);
                setPlaybackError(
                  translate(languageRef.current, 'sync.autoplayBlocked')
                );
              } else {
                setPlaybackError(
                  translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                    title: currentTrack.title,
                  })
                );
              }
            });
        }
      } else {
        loadedLocalTrackIdRef.current = null;
      }
    }
  }, [currentTrack, ensureAudioAnalyser, markPlaybackOutcomeStarted, startSpotifyPlayback]);

  const prevEffectiveSettingsVolRef = useRef<number>(effectiveSettings.volume);

  // Sync perceptual volume & mute to audio, Spotify preview/SDK, Spotify Connect, local HTML5 video, and podcast audio
  useEffect(() => {
    const safeLinearVol = clampVolume01(effectiveSettings.volume);
    const prevLinearVol = clampVolume01(prevEffectiveSettingsVolRef.current);
    prevEffectiveSettingsVolRef.current = safeLinearVol;
    if (prevLinearVol <= 0 && safeLinearVol > 0 && isMuted) {
      setIsMuted(false);
    }
    const effectiveLinearVol = isMuted ? 0 : safeLinearVol;
    const perceptualGain = toPerceptualGain(effectiveLinearVol);

    const audio = audioRef.current;
    if (audio) {
      audio.volume = perceptualGain;
      audio.muted = isMuted || effectiveLinearVol === 0;
    }
    const previewAudio = previewAudioRef.current;
    if (previewAudio) {
      previewAudio.volume = perceptualGain;
      previewAudio.muted = isMuted || effectiveLinearVol === 0;
    }
    const podcastAudio = podcastAudioRef.current;
    if (podcastAudio) {
      podcastAudio.volume = perceptualGain;
      podcastAudio.muted = isMuted || effectiveLinearVol === 0;
    }
    const podVideoEl = podcastVideoElRef.current;
    if (podVideoEl) {
      podVideoEl.volume = perceptualGain;
      podVideoEl.muted = isMuted || effectiveLinearVol === 0;
    }
    if (podcastExternalControllerRef.current) {
      podcastExternalControllerRef.current.setVolume?.(effectiveLinearVol);
      podcastExternalControllerRef.current.setMuted?.(
        isMuted || effectiveLinearVol === 0
      );
    }
    const videoEl = localVideoElRef.current;
    if (videoEl) {
      videoEl.volume = perceptualGain;
      videoEl.muted = isMuted || effectiveLinearVol === 0;
    }
    if (spotifySdkRef.current) {
      void spotifySdkRef.current.setVolume(perceptualGain);
    }

    // Debounced sync to external Spotify Connect device only when Connect playback is active
    if (connectVolumeSyncTimerRef.current !== null) {
      window.clearTimeout(connectVolumeSyncTimerRef.current);
      connectVolumeSyncTimerRef.current = null;
    }
    const spAuth = spotifyStatusRef.current;
    if (
      spotifyActiveModeRef.current === 'connect' &&
      spAuth?.authenticated &&
      spAuth.product === 'premium'
    ) {
      const targetDevice =
        selectedConnectDeviceIdRef.current ??
        spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)?.id ??
        null;
      const deviceMeta = spotifyDevicesRef.current.find((d) =>
        targetDevice ? d.id === targetDevice : d.isActive
      );
      if (!deviceMeta || deviceMeta.supportsVolume !== false) {
        const connectPct = toSpotifyConnectVolumePercent(effectiveLinearVol);
        const last = lastSyncedConnectVolRef.current;
        if (
          !last ||
          last.deviceId !== targetDevice ||
          last.percent !== connectPct
        ) {
          connectVolumeSyncTimerRef.current = window.setTimeout(() => {
            connectVolumeSyncTimerRef.current = null;
            if (spotifyActiveModeRef.current !== 'connect') return;
            lastSyncedConnectVolRef.current = {
              deviceId: targetDevice,
              percent: connectPct,
            };
            void setSpotifyConnectVolume(connectPct, targetDevice).catch(
              () => {}
            );
          }, 180);
        }
      }
    }

    return () => {
      if (connectVolumeSyncTimerRef.current !== null) {
        window.clearTimeout(connectVolumeSyncTimerRef.current);
        connectVolumeSyncTimerRef.current = null;
      }
    };
  }, [effectiveSettings.volume, isMuted, spotifySdkStatus, selectedConnectDeviceId]);

  const persistCurrentPodcastProgressRef = useRef<
    (
      forceCompleted?: boolean,
      opts?: { keepalive?: boolean; forceRestart?: boolean; overridePosSec?: number }
    ) => void
  >(() => {});

  const startResolvedTrack = useCallback(
    (target: Track) => {
      notifyManualMainPlaybackStarted();
      const active = currentTrackRef.current;
      if (active && active.id !== target.id) {
        if (active.sourceType === 'podcast') {
          persistCurrentPodcastProgressRef.current(false);
        }
        playedHistoryRef.current = [
          ...playedHistoryRef.current.slice(-29),
          active.id,
        ];
      }
      if (target.sourceType === 'podcast') {
        const keepVideo = pendingStartInVideoTrackIdRef.current === target.id;
        pendingStartInVideoTrackIdRef.current = null;
        if (keepVideo) {
          podcastMediaModeRef.current = 'video';
          setPodcastMediaModeState('video');
        } else if (podcastMediaModeRef.current !== 'audio') {
          podcastVideoElRef.current?.pause();
          podcastExternalControllerRef.current?.pause();
          podcastExternalPlayingRef.current = false;
          podcastMediaModeRef.current = 'audio';
          setPodcastMediaModeState('audio');
        }
      } else if (podcastMediaModeRef.current !== 'audio') {
        podcastVideoElRef.current?.pause();
        podcastExternalControllerRef.current?.pause();
        podcastExternalPlayingRef.current = false;
        podcastMediaModeRef.current = 'audio';
        setPodcastMediaModeState('audio');
      }
      restoredResumeSeekRef.current = null;
      persistedPlaybackPosRef.current = 0;
      verifiedSyncedTrackRef.current = null;
      endedCycleKeyRef.current = null;
      userPausedRef.current = null;
      setPlaybackError(null);

      if (target.sourceType === 'local' && !target.videoUrl && !target.audioUrl) {
        setCurrentTrackId(target.id);
        setIsPlaying(false);
        setPlaybackError(
          translate(languageRef.current, 'playback.errLocalFileUnavailable', {
            title: target.title,
          })
        );
        return;
      }

      if (
        spotifyActiveModeRef.current === 'connect' &&
        target.sourceType === 'spotify'
      ) {
        void playOnConnectDevice(target, selectedConnectDeviceIdRef.current);
        return;
      }

      if (target.sourceType === 'spotify') {
        loadedSpotifyTrackIdRef.current = null;
        shouldAutoPlaySpotifyRef.current = true;
        if (target.id === active?.id) {
          loadedSpotifyTrackIdRef.current = target.id;
          shouldAutoPlaySpotifyRef.current = false;
          void startSpotifyPlayback(target);
          return;
        }
        setCurrentTrackId(target.id);
        return;
      }

      if (target.sourceType === 'podcast') {
        loadedPodcastTrackIdRef.current = null;
        shouldAutoPlayPodcastRef.current = true;
        if (target.id === active?.id) {
          if (podcastMediaModeRef.current === 'video') {
            if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
              podcastAudioRef.current.pause();
            }
            if (podcastVideoElRef.current) {
              podcastVideoElRef.current.currentTime = 0;
              podcastVideoElRef.current.playbackRate = podcastPlaybackSpeedRef.current;
              podcastVideoElRef.current
                .play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
            } else if (podcastExternalControllerRef.current) {
              podcastExternalControllerRef.current.seekTo(0);
              podcastExternalControllerRef.current.play();
            }
            return;
          }
          if (podcastAudioRef.current) {
            podcastAudioRef.current.currentTime = 0;
            podcastAudioRef.current.playbackRate = podcastPlaybackSpeedRef.current;
            podcastAudioRef.current
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
            return;
          }
        }
        setCurrentTrackId(target.id);
        return;
      }

      loadedLocalTrackIdRef.current = null;
      shouldAutoPlayLocalRef.current = true;
      if (target.id === active?.id) {
        const mediaEl: HTMLMediaElement | null = target.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) {
          mediaEl.currentTime = 0;
          mediaEl
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
        return;
      }
      setCurrentTrackId(target.id);
    },
    [playOnConnectDevice, startSpotifyPlayback]
  );

  const nextTrack = useCallback(() => {
    if (adStateRef.current.active && !adStateRef.current.canSkip) {
      return;
    }
    const activeQueue = queueRef.current;
    const activeManualQueue = manualQueueRef.current;
    const active = currentTrackRef.current;
    if (!active && activeManualQueue.length === 0 && activeQueue.length === 0) {
      return;
    }

    bumpMainPlaybackEpoch();
    clearSdkNearEndTimer();
    const isTrackPlayable = (trackId: string) => {
      const tr =
        allTracksMapRef.current.get(trackId) ??
        liveRegisteredTracksRef.current.get(trackId);
      return Boolean(
        tr &&
          tr.isPlayable !== false &&
          (tr.sourceType !== 'local' || Boolean(tr.audioUrl || tr.videoUrl))
      );
    };

    const step = computeDualQueueNextStep({
      manualQueue: activeManualQueue,
      contextQueue: activeQueue,
      contextIndex: queueIndexRef.current,
      currentTrackId: active?.id ?? null,
      shuffle,
      repeat,
      repeatQueue: Boolean(effectiveSettings.repeatQueue),
      activeManualUid: activeManualUidRef.current,
      fallbackManualIndex: activeManualIdxFallbackRef.current,
      isTrackPlayable,
    });

    if (step.action === 'stop' || !step.nextTrackId) {
      restoredResumeSeekRef.current = null;
      persistedPlaybackPosRef.current = 0;
      activeManualUidRef.current = null;
      setActiveManualUid(null);
      activeManualIdxFallbackRef.current = 0;
      if (activeManualQueue.length > 0 && step.nextManualQueue.length !== activeManualQueue.length) {
        manualQueueRef.current = step.nextManualQueue;
        setManualQueue(step.nextManualQueue);
      }
      setIsPlaying(false);
      if (active?.sourceType === 'local') {
        const mediaEl = active.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) {
          mediaEl.pause();
          mediaEl.currentTime = 0;
        }
      } else if (active?.sourceType === 'podcast') {
        podcastVideoElRef.current?.pause();
        podcastExternalControllerRef.current?.pause();
        podcastExternalPlayingRef.current = false;
        if (podcastAudioRef.current) {
          podcastAudioRef.current.pause();
          podcastAudioRef.current.currentTime = 0;
        }
      } else if (active?.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.pause();
        } else if (previewAudioRef.current) {
          previewAudioRef.current.pause();
          previewAudioRef.current.currentTime = 0;
        }
      }
      setCurrentTime(0);
      return;
    }

    const nextTarget =
      allTracksMapRef.current.get(step.nextTrackId) ??
      liveRegisteredTracksRef.current.get(step.nextTrackId) ??
      getTrackById(step.nextTrackId);
    if (!nextTarget) return;

    if (step.action === 'play-manual') {
      manualQueueRef.current = step.nextManualQueue;
      setManualQueue(step.nextManualQueue);
      const nextUid = step.nextActiveManualUid ?? null;
      activeManualUidRef.current = nextUid;
      setActiveManualUid(nextUid);
      if (typeof step.nextManualIndex === 'number') {
        activeManualIdxFallbackRef.current = step.nextManualIndex;
      }
    } else {
      manualQueueRef.current = step.nextManualQueue;
      if (step.nextManualQueue.length !== activeManualQueue.length) {
        setManualQueue(step.nextManualQueue);
      }
      activeManualUidRef.current = null;
      setActiveManualUid(null);
      activeManualIdxFallbackRef.current = 0;
      queueIndexRef.current = step.nextContextIndex;
      setQueueIndex(step.nextContextIndex);
    }

    startResolvedTrack(nextTarget);
  }, [
    clearSdkNearEndTimer,
    shuffle,
    repeat,
    effectiveSettings.repeatQueue,
    getTrackById,
    startResolvedTrack,
  ]);
  nextTrackFnRef.current = nextTrack;

  // Bind HTML5 audio & local HTML5 video events (stable deps using refs so ended events are never dropped mid-track)
  useEffect(() => {
    const isLocalVideo = Boolean(currentTrack?.videoUrl);
    const mediaEl: HTMLMediaElement | null = isLocalVideo
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return;

    const handleTimeUpdate = () => {
      if (currentTrackRef.current?.sourceType === 'local') {
        setCurrentTime(mediaEl.currentTime);
      }
    };
    const handleLoadedMetadata = () => {
      const active = currentTrackRef.current;
      if (
        active?.sourceType === 'local' &&
        Number.isFinite(mediaEl.duration) &&
        mediaEl.duration > 0
      ) {
        setDuration(mediaEl.duration);
        bumpMediaSessionSync();
        if (
          restoredResumeSeekRef.current?.trackId === active.id &&
          restoredResumeSeekRef.current.positionSec > 0.25
        ) {
          const clampedPos = Math.min(
            restoredResumeSeekRef.current.positionSec,
            Math.max(0, mediaEl.duration - 0.25)
          );
          restoredResumeSeekRef.current = null;
          mediaEl.currentTime = clampedPos;
          persistedPlaybackPosRef.current = clampedPos;
          setCurrentTime(clampedPos);
        }
      }
    };
    const handleEnded = () => {
      if (currentTrackRef.current?.sourceType !== 'local') return;
      if (repeatRef.current === 'one') {
        mediaEl.currentTime = 0;
        mediaEl
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrackFnRef.current();
      }
    };
    const handlePlay = () => {
      if (currentTrackRef.current?.sourceType === 'local') {
        ensureAudioAnalyser();
        setIsPlaying(true);
        bumpMediaSessionSync();
      }
    };
    const handlePause = () => {
      if (currentTrackRef.current?.sourceType === 'local') setIsPlaying(false);
    };
    const handleError = () => {
      const active = currentTrackRef.current;
      if (!active || active.sourceType !== 'local') return;
      loadedLocalTrackIdRef.current = null;
      shouldAutoPlayLocalRef.current = false;
      setIsPlaying(false);

      if (active.id.startsWith('local-trk-') && active.audioUrl) {
        void fetch(active.audioUrl, {
          method: 'HEAD',
          credentials: 'include',
          cache: 'no-store',
        })
          .then((probeRes) => {
            if (probeRes.status === 503) {
              setPlaybackError(
                translate(languageRef.current, 'playback.errCloudStorageRequired')
              );
            } else if (probeRes.status === 404) {
              setServerLocalTracks((prev) =>
                prev.map((t) =>
                  t.id === active.id
                    ? { ...t, isPlayable: false, mediaAvailable: false }
                    : t
                )
              );
              setPlaybackError(
                translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                  title: active.title,
                })
              );
            } else if (probeRes.status === 401 || probeRes.status === 403) {
              void refreshLocalTracksRef.current?.();
              setPlaybackError(
                translate(languageRef.current, 'playback.errLocalSessionExpired')
              );
            } else {
              setPlaybackError(
                translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                  title: active.title,
                })
              );
            }
          })
          .catch(() => {
            setPlaybackError(
              translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                title: active.title,
              })
            );
          });
      } else {
        setPlaybackError(
          translate(languageRef.current, 'playback.errLocalFileUnavailable', {
            title: active.title,
          })
        );
      }
    };

    mediaEl.addEventListener('timeupdate', handleTimeUpdate);
    mediaEl.addEventListener('loadedmetadata', handleLoadedMetadata);
    mediaEl.addEventListener('ended', handleEnded);
    mediaEl.addEventListener('play', handlePlay);
    mediaEl.addEventListener('pause', handlePause);
    mediaEl.addEventListener('error', handleError);

    return () => {
      mediaEl.removeEventListener('timeupdate', handleTimeUpdate);
      mediaEl.removeEventListener('loadedmetadata', handleLoadedMetadata);
      mediaEl.removeEventListener('ended', handleEnded);
      mediaEl.removeEventListener('play', handlePlay);
      mediaEl.removeEventListener('pause', handlePause);
      mediaEl.removeEventListener('error', handleError);
    };
  }, [currentTrack?.sourceType, currentTrack?.videoUrl, ensureAudioAnalyser]);

  // Bind HTML5 Spotify preview audio events separately
  useEffect(() => {
    const pAudio = previewAudioRef.current;
    if (!pAudio) return;

    const onTimeUpdate = () => {
      if (
        currentTrackRef.current?.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview'
      ) {
        setCurrentTime(pAudio.currentTime);
      }
    };
    const onLoadedMetadata = () => {
      const active = currentTrackRef.current;
      if (
        active?.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview' &&
        Number.isFinite(pAudio.duration) &&
        pAudio.duration > 0
      ) {
        setDuration(pAudio.duration);
        bumpMediaSessionSync();
        if (
          restoredResumeSeekRef.current?.trackId === active.id &&
          restoredResumeSeekRef.current.positionSec > 0.25
        ) {
          const clampedPos = Math.min(
            restoredResumeSeekRef.current.positionSec,
            Math.max(0, pAudio.duration - 0.25)
          );
          restoredResumeSeekRef.current = null;
          pAudio.currentTime = clampedPos;
          persistedPlaybackPosRef.current = clampedPos;
          setCurrentTime(clampedPos);
        }
      }
    };
    const onEnded = () => {
      if (
        currentTrackRef.current?.sourceType !== 'spotify' ||
        spotifyActiveModeRef.current !== 'preview'
      ) {
        return;
      }
      if (repeatRef.current === 'one') {
        pAudio.currentTime = 0;
        pAudio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrackFnRef.current();
      }
    };
    const onPlay = () => {
      if (
        currentTrackRef.current?.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview'
      ) {
        setIsPlaying(true);
        bumpMediaSessionSync();
      }
    };
    const onPause = () => {
      if (
        currentTrackRef.current?.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview'
      ) {
        setIsPlaying(false);
      }
    };

    pAudio.addEventListener('timeupdate', onTimeUpdate);
    pAudio.addEventListener('loadedmetadata', onLoadedMetadata);
    pAudio.addEventListener('ended', onEnded);
    pAudio.addEventListener('play', onPlay);
    pAudio.addEventListener('pause', onPause);

    return () => {
      pAudio.removeEventListener('timeupdate', onTimeUpdate);
      pAudio.removeEventListener('loadedmetadata', onLoadedMetadata);
      pAudio.removeEventListener('ended', onEnded);
      pAudio.removeEventListener('play', onPlay);
      pAudio.removeEventListener('pause', onPause);
    };
  }, [currentTrack?.sourceType]);

  // Podcast Library & Episode Progress Persistence Helpers
  const refreshPodcastLibrary = useCallback(
    async (targetUserId?: string): Promise<PodcastLibraryResponse | null> => {
      const uid = targetUserId || userRef.current?.id;
      if (!uid) return null;
      setPodcastLibraryLoading(true);
      try {
        const data = await fetchPodcastLibraryApi();
        if (userRef.current?.id === uid) {
          setPodcastLibrary(data);
        }
        return data;
      } catch {
        return null;
      } finally {
        setPodcastLibraryLoading(false);
      }
    },
    []
  );
  refreshPodcastLibraryRef.current = refreshPodcastLibrary;

  // Personal Music Rankings Persistence & Computation
  const songRatingsList = useMemo(
    () => Object.values(songRatingsMap),
    [songRatingsMap]
  );

  const computedAlbums = useMemo(
    () => computeAlbumRankings(songRatingsMap, rankingAlbumCatalogMap),
    [songRatingsMap, rankingAlbumCatalogMap]
  );

  const scheduleRankingsSavedClear = useCallback(() => {
    if (rankingsSaveStatusTimerRef.current !== null) {
      window.clearTimeout(rankingsSaveStatusTimerRef.current);
    }
    rankingsSaveStatusTimerRef.current = window.setTimeout(() => {
      rankingsSaveStatusTimerRef.current = null;
      setRankingsSaveStatus((prev) => (prev === 'saved' ? 'idle' : prev));
    }, 2600);
  }, []);

  const clearRankingsSaveFeedback = useCallback(() => {
    if (rankingsSaveStatusTimerRef.current !== null) {
      window.clearTimeout(rankingsSaveStatusTimerRef.current);
      rankingsSaveStatusTimerRef.current = null;
    }
    lastFailedRankingsMutationRef.current = null;
    setRankingsSaveStatus('idle');
    setRankingsError(null);
  }, []);

  const refreshRankings = useCallback(
    async (options?: {
      userId?: string;
      background?: boolean;
    }): Promise<RankingsBundleResponse | null> => {
      const reqUserId = options?.userId || userRef.current?.id;
      if (!reqUserId) return null;

      const isBackground = Boolean(
        options?.background && rankingsHydratedRef.current
      );
      const fetchSeq = ++rankingsFetchSeqRef.current;
      const startMutationEpoch = rankingsMutationEpochRef.current;

      if (!isBackground) {
        setRankingsLoading(true);
      }
      setRankingsError(null);

      try {
        const bundle = await fetchRankingsBundle();
        if (userRef.current?.id !== reqUserId) {
          return null;
        }
        if (fetchSeq !== rankingsFetchSeqRef.current) {
          return null;
        }
        // If a local mutation started/finished while this GET was in flight,
        // avoid clobbering newer optimistic/committed local state and re-sync cleanly.
        if (startMutationEpoch !== rankingsMutationEpochRef.current) {
          window.setTimeout(() => {
            if (userRef.current?.id === reqUserId) {
              void refreshRankingsRef.current?.({
                userId: reqUserId,
                background: true,
              });
            }
          }, 180);
          return bundle;
        }

        const nextRatings: Record<string, TrackRatingRecord> = {};
        for (const r of bundle.songRatings) {
          if (!r?.canonicalTrackKey) continue;
          nextRatings[r.canonicalTrackKey] = r;
          if (r.trackSnapshot && typeof r.trackSnapshot === 'object') {
            const snap = r.trackSnapshot as unknown as Track;
            if (snap.id) {
              liveRegisteredTracksRef.current.set(snap.id, snap);
            }
          }
        }
        const nextCatalog: Record<string, RankingAlbumCatalogEntry> = {};
        for (const entry of bundle.albumCatalog) {
          if (!entry?.canonicalAlbumKey) continue;
          nextCatalog[entry.canonicalAlbumKey] = entry;
        }
        const nextReviews: Record<string, RankingReviewRecord> = {};
        for (const rev of bundle.reviews || []) {
          if (!rev?.entityType || !rev?.canonicalEntityKey) continue;
          nextReviews[`${rev.entityType}:${rev.canonicalEntityKey}`] = rev;
        }

        setSongRatingsMap(nextRatings);
        setRankingAlbumCatalogMap(nextCatalog);
        setRankingPreferences(sanitizeRankingsPreferences(bundle.preferences));
        setRatingHistory(
          Array.isArray(bundle.ratingHistory) ? bundle.ratingHistory : []
        );
        setRankingReviewsMap(nextReviews);
        rankingsLastFetchedAtRef.current = Date.now();
        if (typeof bundle.serverSyncedAt === 'number') {
          rankingsLastServerEventAtRef.current = Math.max(
            rankingsLastServerEventAtRef.current,
            bundle.serverSyncedAt
          );
        }
        rankingsHydratedRef.current = true;
        setRankingsHydrated(true);
        setRankingsError(null);
        return bundle;
      } catch (err) {
        if (
          userRef.current?.id === reqUserId &&
          fetchSeq === rankingsFetchSeqRef.current
        ) {
          setRankingsError(
            err instanceof Error ? err.message : 'Unable to load rankings.'
          );
        }
        return null;
      } finally {
        if (
          userRef.current?.id === reqUserId &&
          fetchSeq === rankingsFetchSeqRef.current &&
          !isBackground
        ) {
          setRankingsLoading(false);
        }
      }
    },
    []
  );
  refreshRankingsRef.current = refreshRankings;

  const getTrackRating = useCallback(
    (trackOrKey: Track | string | null | undefined): TrackRatingRecord | null => {
      if (!trackOrKey) return null;
      if (typeof trackOrKey === 'string') {
        const direct = songRatingsMap[trackOrKey];
        if (direct) return direct;
        return findTrackRatingInMap(songRatingsMap, { id: trackOrKey });
      }
      return findTrackRatingInMap(songRatingsMap, trackOrKey);
    },
    [songRatingsMap]
  );

  const getAlbumRatingSummary = useCallback(
    (albumIdOrKey: string | null | undefined): ComputedAlbumRanking | null => {
      if (!albumIdOrKey) return null;
      if (computedAlbums.byAlbumKey[albumIdOrKey]) {
        return computedAlbums.byAlbumKey[albumIdOrKey];
      }
      const resolved = resolveCanonicalAlbumKey({ albumId: albumIdOrKey });
      if (
        resolved.canonicalAlbumKey &&
        computedAlbums.byAlbumKey[resolved.canonicalAlbumKey]
      ) {
        return computedAlbums.byAlbumKey[resolved.canonicalAlbumKey];
      }
      return null;
    },
    [computedAlbums]
  );

  const saveTrackRatingInternal = useCallback(
    async (
      track: Track,
      score: number,
      albumContext?: {
        albumId?: string;
        spotifyAlbumId?: string;
        title?: string;
        artistId?: string;
        artistName?: string;
        artwork?: string;
        releaseDate?: string;
        totalTracks?: number;
        trackKeys?: string[];
      },
      options?: { forceOverwrite?: boolean }
    ): Promise<{ ok: boolean; rating?: TrackRatingRecord; error?: string }> => {
      const activeUser = userRef.current;
      if (!activeUser) {
        setAuthModalOpen('login');
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errAuthRequired'),
        };
      }
      if (track.sourceType === 'podcast') {
        return {
          ok: false,
          error: translate(languageRef.current, 'rankings.podcastNotRateable'),
        };
      }

      const execute = async (): Promise<{
        ok: boolean;
        rating?: TrackRatingRecord;
        error?: string;
      }> => {
        const reqUserId = activeUser.id;
        if (userRef.current?.id !== reqUserId) {
          return { ok: false, error: 'Session changed.' };
        }
        const existingRecord = findTrackRatingInMap(
          songRatingsMapRef.current,
          track
        );
        rankingsMutationEpochRef.current += 1;
        setRankingsSaving(true);
        setRankingsSaveStatus('saving');
        setRankingsError(null);

        try {
          const res = await saveSongRatingApi({
            track,
            score,
            expectedUpdatedAt: existingRecord?.updatedAt ?? null,
            forceOverwrite: options?.forceOverwrite,
            albumMetadata: albumContext,
          });
          if (userRef.current?.id !== reqUserId) {
            return { ok: false, error: 'Session changed.' };
          }
          setSongRatingsMap((prev) => ({
            ...prev,
            [res.rating.canonicalTrackKey]: res.rating,
          }));
          if (res.albumCatalogEntry) {
            const catEntry = res.albumCatalogEntry;
            setRankingAlbumCatalogMap((prev) => ({
              ...prev,
              [catEntry.canonicalAlbumKey]: catEntry,
            }));
          }
          if (res.historyEntry) {
            const hist = res.historyEntry;
            setRatingHistory((prev) => [hist, ...prev].slice(0, 500));
          }
          liveRegisteredTracksRef.current.set(track.id, track);
          rankingsLastFetchedAtRef.current = Date.now();
          rankingsLastServerEventAtRef.current = Math.max(
            rankingsLastServerEventAtRef.current,
            res.rating.updatedAt
          );
          rankingsHydratedRef.current = true;
          setRankingsHydrated(true);
          lastFailedRankingsMutationRef.current = null;
          setRankingsSaveStatus('saved');
          scheduleRankingsSavedClear();
          return { ok: true, rating: res.rating };
        } catch (err) {
          if (userRef.current?.id === reqUserId) {
            if (err instanceof RankingsApiError && err.code === 'RANKING_CONFLICT') {
              if (err.latestRating) {
                const latest = err.latestRating;
                setSongRatingsMap((prev) => ({
                  ...prev,
                  [latest.canonicalTrackKey]: latest,
                }));
              }
              void refreshRankingsRef.current?.({
                userId: reqUserId,
                background: true,
              });
              lastFailedRankingsMutationRef.current = () =>
                saveTrackRatingInternal(track, score, albumContext, {
                  forceOverwrite: true,
                });
              const conflictMsg = translate(
                languageRef.current,
                'rankings.conflictNotice'
              );
              setRankingsSaveStatus('error');
              setRankingsError(conflictMsg);
              return { ok: false, error: conflictMsg };
            }

            const message =
              err instanceof Error
                ? err.message
                : translate(languageRef.current, 'rankings.saveError');
            lastFailedRankingsMutationRef.current = () =>
              saveTrackRatingInternal(track, score, albumContext, options);
            setRankingsSaveStatus('error');
            setRankingsError(message);
            return { ok: false, error: message };
          }
          return { ok: false, error: 'Session changed.' };
        } finally {
          setRankingsSaving(false);
        }
      };

      const queued = rankingsSaveQueueRef.current.then(execute, execute);
      rankingsSaveQueueRef.current = queued.then(
        () => undefined,
        () => undefined
      );
      return queued;
    },
    [scheduleRankingsSavedClear]
  );

  const saveTrackRating = useCallback(
    (
      track: Track,
      score: number,
      albumContext?: {
        albumId?: string;
        spotifyAlbumId?: string;
        title?: string;
        artistId?: string;
        artistName?: string;
        artwork?: string;
        releaseDate?: string;
        totalTracks?: number;
        trackKeys?: string[];
      }
    ) => saveTrackRatingInternal(track, score, albumContext),
    [saveTrackRatingInternal]
  );

  const deleteTrackRatingInternal = useCallback(
    async (
      trackOrKey: Track | string,
      options?: { forceOverwrite?: boolean }
    ): Promise<{ ok: boolean; error?: string }> => {
      const activeUser = userRef.current;
      if (!activeUser) {
        setAuthModalOpen('login');
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errAuthRequired'),
        };
      }

      const execute = async (): Promise<{ ok: boolean; error?: string }> => {
        const reqUserId = activeUser.id;
        if (userRef.current?.id !== reqUserId) {
          return { ok: false, error: 'Session changed.' };
        }
        const existing =
          typeof trackOrKey === 'string'
            ? songRatingsMapRef.current[trackOrKey] ??
              findTrackRatingInMap(songRatingsMapRef.current, { id: trackOrKey })
            : findTrackRatingInMap(songRatingsMapRef.current, trackOrKey);
        const key =
          existing?.canonicalTrackKey ||
          (typeof trackOrKey === 'string'
            ? trackOrKey
            : resolveCanonicalTrackIdentity(trackOrKey).canonicalTrackKey);

        rankingsMutationEpochRef.current += 1;
        setRankingsSaving(true);
        setRankingsSaveStatus('saving');
        setRankingsError(null);
        try {
          const res = await deleteSongRatingApi(key, {
            expectedUpdatedAt: existing?.updatedAt ?? null,
            forceOverwrite: options?.forceOverwrite,
          });
          if (userRef.current?.id !== reqUserId) {
            return { ok: false, error: 'Session changed.' };
          }
          setSongRatingsMap((prev) => {
            if (!(key in prev)) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
          if (res.historyEntry) {
            const hist = res.historyEntry;
            setRatingHistory((prev) => [hist, ...prev].slice(0, 500));
            rankingsLastServerEventAtRef.current = Math.max(
              rankingsLastServerEventAtRef.current,
              hist.changedAt
            );
          }
          rankingsLastFetchedAtRef.current = Date.now();
          lastFailedRankingsMutationRef.current = null;
          setRankingsSaveStatus('saved');
          scheduleRankingsSavedClear();
          return { ok: true };
        } catch (err) {
          if (userRef.current?.id === reqUserId) {
            if (err instanceof RankingsApiError && err.code === 'RANKING_CONFLICT') {
              if (err.latestRating) {
                const latest = err.latestRating;
                setSongRatingsMap((prev) => ({
                  ...prev,
                  [latest.canonicalTrackKey]: latest,
                }));
              }
              void refreshRankingsRef.current?.({
                userId: reqUserId,
                background: true,
              });
              lastFailedRankingsMutationRef.current = () =>
                deleteTrackRatingInternal(trackOrKey, { forceOverwrite: true });
              const conflictMsg = translate(
                languageRef.current,
                'rankings.conflictNotice'
              );
              setRankingsSaveStatus('error');
              setRankingsError(conflictMsg);
              return { ok: false, error: conflictMsg };
            }

            const message =
              err instanceof Error
                ? err.message
                : translate(languageRef.current, 'rankings.deleteError');
            lastFailedRankingsMutationRef.current = () =>
              deleteTrackRatingInternal(trackOrKey, options);
            setRankingsSaveStatus('error');
            setRankingsError(message);
            return { ok: false, error: message };
          }
          return { ok: false, error: 'Session changed.' };
        } finally {
          setRankingsSaving(false);
        }
      };

      const queued = rankingsSaveQueueRef.current.then(execute, execute);
      rankingsSaveQueueRef.current = queued.then(
        () => undefined,
        () => undefined
      );
      return queued;
    },
    [scheduleRankingsSavedClear]
  );

  const deleteTrackRating = useCallback(
    (trackOrKey: Track | string) => deleteTrackRatingInternal(trackOrKey),
    [deleteTrackRatingInternal]
  );

  const retryLastRankingsMutation = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const fn = lastFailedRankingsMutationRef.current;
    if (!fn) {
      const refreshed = await refreshRankingsRef.current?.({
        background: false,
      });
      return { ok: Boolean(refreshed) };
    }
    return fn();
  }, []);

  const registerRankingAlbumMetadata = useCallback(
    async (album: {
      albumId: string;
      spotifyAlbumId?: string | null;
      title: string;
      artistId?: string;
      artistName: string;
      artwork?: string;
      releaseDate?: string;
      totalTracks: number;
      trackKeys: string[];
    }) => {
      const activeUser = userRef.current;
      if (!activeUser || !album.title || album.totalTracks <= 0) return;
      const resolved = resolveCanonicalAlbumKey({
        albumId: album.albumId,
        spotifyAlbumId: album.spotifyAlbumId,
        albumTitle: album.title,
        artistName: album.artistName,
      });
      if (!resolved.canonicalAlbumKey) return;

      const dedupedKeys = deduplicateTrackKeys(album.trackKeys);
      const sig = `${activeUser.id}|${resolved.canonicalAlbumKey}|${album.totalTracks}|${dedupedKeys.length}|${album.title}|${album.releaseDate || ''}`;
      if (syncedAlbumMetaSigRef.current[resolved.canonicalAlbumKey] === sig) {
        return;
      }
      syncedAlbumMetaSigRef.current[resolved.canonicalAlbumKey] = sig;

      const reqUserId = activeUser.id;
      try {
        rankingsMutationEpochRef.current += 1;
        const entry = await saveRankingAlbumMetadataApi({
          ...album,
          trackKeys: dedupedKeys,
        });
        if (userRef.current?.id !== reqUserId) return;
        setRankingAlbumCatalogMap((prev) => ({
          ...prev,
          [entry.canonicalAlbumKey]: entry,
        }));
        rankingsLastServerEventAtRef.current = Math.max(
          rankingsLastServerEventAtRef.current,
          entry.updatedAt
        );
      } catch {
        // Non-blocking catalog metadata cache sync
        delete syncedAlbumMetaSigRef.current[resolved.canonicalAlbumKey];
      }
    },
    []
  );

  const updateRankingPreferences = useCallback(
    async (patch: Partial<RankingsPreferencesState>) => {
      rankingsMutationEpochRef.current += 1;
      const next = sanitizeRankingsPreferences({
        ...rankingPreferencesRef.current,
        ...patch,
        albums: patch.albums
          ? { ...rankingPreferencesRef.current.albums, ...patch.albums }
          : rankingPreferencesRef.current.albums,
        songs: patch.songs
          ? { ...rankingPreferencesRef.current.songs, ...patch.songs }
          : rankingPreferencesRef.current.songs,
        extended: patch.extended
          ? {
              ...rankingPreferencesRef.current.extended,
              ...patch.extended,
              tierThresholds: patch.extended.tierThresholds
                ? {
                    ...rankingPreferencesRef.current.extended.tierThresholds,
                    ...patch.extended.tierThresholds,
                  }
                : rankingPreferencesRef.current.extended.tierThresholds,
            }
          : rankingPreferencesRef.current.extended,
        updatedAt: Date.now(),
      });
      rankingPreferencesRef.current = next;
      setRankingPreferences(next);

      const activeUser = userRef.current;
      if (!activeUser) return;

      if (rankingPrefsSaveTimerRef.current !== null) {
        window.clearTimeout(rankingPrefsSaveTimerRef.current);
      }
      const reqUserId = activeUser.id;
      rankingPrefsSaveTimerRef.current = window.setTimeout(async () => {
        rankingPrefsSaveTimerRef.current = null;
        if (userRef.current?.id !== reqUserId) return;
        try {
          const saved = await saveRankingPreferencesApi(rankingPreferencesRef.current);
          if (userRef.current?.id === reqUserId) {
            setRankingPreferences(saved);
            rankingsLastServerEventAtRef.current = Math.max(
              rankingsLastServerEventAtRef.current,
              saved.updatedAt
            );
          }
        } catch {
          // Keep optimistic local preferences if transient save fails
        }
      }, 220);
    },
    []
  );

  const openRatingModal = useCallback(
    (
      track: Track,
      options?: {
        albumContext?: {
          albumId?: string;
          spotifyAlbumId?: string;
          title?: string;
          artistId?: string;
          artistName?: string;
          artwork?: string;
          releaseDate?: string;
          totalTracks?: number;
          trackKeys?: string[];
        };
        onAfterSave?: (savedRating: TrackRatingRecord) => void;
        onAfterDelete?: () => void;
      }
    ) => {
      if (track.sourceType === 'podcast') {
        showQueueNotice(
          'info',
          translate(languageRef.current, 'rankings.podcastNotRateable')
        );
        return;
      }
      if (!userRef.current) {
        setAuthModalOpen('login');
        return;
      }
      setRatingModalTarget({
        track,
        albumContext: options?.albumContext,
        onAfterSave: options?.onAfterSave,
        onAfterDelete: options?.onAfterDelete,
      });
    },
    [showQueueNotice]
  );

  const closeRatingModal = useCallback(() => {
    setRatingModalTarget(null);
  }, []);

  const getRankingReview = useCallback(
    (
      entityType: 'song' | 'album',
      canonicalEntityKey: string | null | undefined
    ): RankingReviewRecord | null => {
      if (!canonicalEntityKey) return null;
      return rankingReviewsMap[`${entityType}:${canonicalEntityKey}`] ?? null;
    },
    [rankingReviewsMap]
  );

  const saveRankingReview = useCallback(
    async (params: {
      entityType: 'song' | 'album';
      canonicalEntityKey: string;
      title: string;
      artistName: string;
      artwork?: string;
      shortReview: string;
      longNotes?: string;
      favoriteMoments?: string;
    }): Promise<{ ok: boolean; review?: RankingReviewRecord; error?: string }> => {
      const activeUser = userRef.current;
      if (!activeUser) {
        setAuthModalOpen('login');
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errAuthRequired'),
        };
      }
      rankingsMutationEpochRef.current += 1;
      setRankingsSaving(true);
      setRankingsSaveStatus('saving');
      setRankingsError(null);
      const reqUserId = activeUser.id;
      try {
        const review = await saveRankingReviewApi(params);
        if (userRef.current?.id !== reqUserId) {
          return { ok: false, error: 'Session changed.' };
        }
        setRankingReviewsMap((prev) => ({
          ...prev,
          [`${review.entityType}:${review.canonicalEntityKey}`]: review,
        }));
        rankingsLastServerEventAtRef.current = Math.max(
          rankingsLastServerEventAtRef.current,
          review.updatedAt
        );
        rankingsLastFetchedAtRef.current = Date.now();
        lastFailedRankingsMutationRef.current = null;
        setRankingsSaveStatus('saved');
        scheduleRankingsSavedClear();
        return { ok: true, review };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : translate(languageRef.current, 'rankings.saveError');
        lastFailedRankingsMutationRef.current = () => saveRankingReview(params);
        setRankingsSaveStatus('error');
        setRankingsError(message);
        return { ok: false, error: message };
      } finally {
        setRankingsSaving(false);
      }
    },
    [scheduleRankingsSavedClear]
  );

  const deleteRankingReview = useCallback(
    async (
      entityType: 'song' | 'album',
      canonicalEntityKey: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const activeUser = userRef.current;
      if (!activeUser) {
        setAuthModalOpen('login');
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errAuthRequired'),
        };
      }
      rankingsMutationEpochRef.current += 1;
      setRankingsSaving(true);
      setRankingsSaveStatus('saving');
      setRankingsError(null);
      const reqUserId = activeUser.id;
      try {
        await deleteRankingReviewApi(entityType, canonicalEntityKey);
        if (userRef.current?.id !== reqUserId) {
          return { ok: false, error: 'Session changed.' };
        }
        const composite = `${entityType}:${canonicalEntityKey}`;
        setRankingReviewsMap((prev) => {
          if (!(composite in prev)) return prev;
          const next = { ...prev };
          delete next[composite];
          return next;
        });
        rankingsLastFetchedAtRef.current = Date.now();
        lastFailedRankingsMutationRef.current = null;
        setRankingsSaveStatus('saved');
        scheduleRankingsSavedClear();
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : translate(languageRef.current, 'rankings.deleteError');
        lastFailedRankingsMutationRef.current = () =>
          deleteRankingReview(entityType, canonicalEntityKey);
        setRankingsSaveStatus('error');
        setRankingsError(message);
        return { ok: false, error: message };
      } finally {
        setRankingsSaving(false);
      }
    },
    [scheduleRankingsSavedClear]
  );

  const openShowcase = useCallback(
    (
      album: ComputedAlbumRanking,
      options?: { fullTracks?: Track[]; initialSpeed?: ShowcaseSpeed }
    ) => {
      if (!album.isEligibleForRankings || album.averageScore === null) {
        return;
      }
      setShowcaseTarget({
        album,
        fullTracks: options?.fullTracks,
        initialSpeed: options?.initialSpeed,
      });
    },
    []
  );

  const closeShowcase = useCallback(() => {
    setShowcaseTarget(null);
  }, []);

  const openRankingsShare = useCallback((payload: RankingsSharePayload) => {
    setRankingsSharePayload(payload);
  }, []);

  const closeRankingsShare = useCallback(() => {
    setRankingsSharePayload(null);
  }, []);

  // Refresh Rankings whenever user opens Rankings view (if not recently synced)
  useEffect(() => {
    if (
      activeView !== 'rankings' ||
      !user?.id ||
      accountHydrationStatus !== 'READY'
    ) {
      return;
    }
    const elapsed = Date.now() - rankingsLastFetchedAtRef.current;
    if (!rankingsHydratedRef.current || elapsed > 2500) {
      void refreshRankings({
        userId: user.id,
        background: rankingsHydratedRef.current,
      });
    }
  }, [activeView, user?.id, accountHydrationStatus, refreshRankings]);

  // Cross-device / tab-switch sync: throttled refresh on focus, visibilitychange, and reconnect
  useEffect(() => {
    if (!user?.id || accountHydrationStatus !== 'READY') return;
    const targetUid = user.id;

    const triggerSync = (minIntervalMs = 5000) => {
      if (
        userRef.current?.id !== targetUid ||
        accountHydrationStatusRef.current !== 'READY'
      ) {
        return;
      }
      if (Date.now() - rankingsLastFetchedAtRef.current < minIntervalMs) {
        return;
      }
      void refreshRankingsRef.current?.({
        userId: targetUid,
        background: true,
      });
    };

    const onFocus = () => triggerSync(5000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync(5000);
      }
    };
    const onOnline = () => triggerSync(1500);

    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user?.id, accountHydrationStatus]);

  const persistCurrentPodcastProgress = useCallback(
    (
      forceCompleted = false,
      opts?: {
        keepalive?: boolean;
        forceRestart?: boolean;
        overridePosSec?: number;
      }
    ) => {
      const active = currentTrackRef.current;
      const podVideo =
        podcastMediaModeRef.current === 'video' && podcastVideoElRef.current
          ? podcastVideoElRef.current
          : null;
      const usingExternalVideo =
        podcastMediaModeRef.current === 'video' &&
        !podVideo &&
        Boolean(podcastExternalControllerRef.current);
      const podMedia: HTMLMediaElement | null =
        podVideo || (!usingExternalVideo ? podcastAudioRef.current : null);
      if (!active || active.sourceType !== 'podcast' || !userRef.current) return;
      const episodeId = active.id;
      const rawPos =
        typeof opts?.overridePosSec === 'number'
          ? opts.overridePosSec
          : podMedia && podMedia.currentTime > 0
            ? podMedia.currentTime
            : playbackTimeRef.current;

      // Guard against overwriting an unapplied resume position with 0 during initial metadata load
      if (
        !opts?.forceRestart &&
        !forceCompleted &&
        restoredEpisodeResumeSecRef.current?.trackId === episodeId &&
        restoredEpisodeResumeSecRef.current.positionSec > 5 &&
        rawPos < 2
      ) {
        return;
      }

      const dur =
        podMedia && Number.isFinite(podMedia.duration) && podMedia.duration > 0
          ? podMedia.duration
          : durationRef.current > 0
            ? durationRef.current
            : active.duration || 0;
      const isFinished = forceCompleted || (dur > 15 && rawPos >= dur - 8);
      const posSec = opts?.forceRestart
        ? 0
        : Math.max(0, Math.round(isFinished && dur > 0 ? dur : rawPos));
      const durSec = Math.max(0, Math.round(dur));
      const completionPct =
        durSec > 0 ? Math.min(100, Math.round((posSec / durSec) * 100)) : 0;
      const now = Date.now();
      lastSavedPodcastProgressAtRef.current = now;

      const updatedProgress: PodcastEpisodeProgress = {
        episodeId,
        podcastId: active.podcastId || active.albumId || '',
        podcastTitle:
          active.podcastTitle || active.albumTitle || active.artistName,
        episodeTitle: active.title,
        artwork: active.artwork || '',
        enclosureUrl: active.audioUrl || '',
        feedUrl: active.feedUrl || '',
        positionSec: posSec,
        durationSec: durSec,
        completionPct,
        completed: isFinished,
        lastPlayedAt: now,
        updatedAt: now,
      };

      setPodcastLibrary((prev) => {
        const nextHistory = [
          updatedProgress,
          ...prev.history.filter((p) => p.episodeId !== episodeId),
        ].slice(0, 60);
        const nextContinue =
          !isFinished && posSec >= 5
            ? [
                updatedProgress,
                ...prev.continueListening.filter((p) => p.episodeId !== episodeId),
              ]
            : prev.continueListening.filter((p) => p.episodeId !== episodeId);
        return {
          ...prev,
          continueListening: nextContinue,
          history: nextHistory,
        };
      });

      void saveEpisodeProgressApi(
        {
          episodeId,
          podcastId: updatedProgress.podcastId,
          podcastTitle: updatedProgress.podcastTitle,
          episodeTitle: updatedProgress.episodeTitle,
          artwork: updatedProgress.artwork,
          enclosureUrl: updatedProgress.enclosureUrl,
          feedUrl: updatedProgress.feedUrl,
          positionSec: posSec,
          durationSec: durSec,
          completed: isFinished,
          clientUpdatedAt: now,
          forceRestart: Boolean(opts?.forceRestart),
        },
        { keepalive: Boolean(opts?.keepalive) }
      )
        .then(() => {
          if (forceCompleted) {
            void refreshPodcastLibraryRef.current?.();
          }
        })
        .catch(() => {});
    },
    []
  );
  persistCurrentPodcastProgressRef.current = persistCurrentPodcastProgress;

  // Sync playbackRate onto podcastAudio and active podcastVideo element
  useEffect(() => {
    if (podcastAudioRef.current) {
      podcastAudioRef.current.playbackRate = podcastPlaybackSpeed;
    }
    if (podcastVideoElRef.current) {
      podcastVideoElRef.current.playbackRate = podcastPlaybackSpeed;
    }
  }, [podcastPlaybackSpeed, podcastVideoBindTick]);

  // Bind HTML5 podcast audio events & lifecycle persistence (8s throttle + pause/hidden/pagehide/beforeunload)
  useEffect(() => {
    const podAudio = podcastAudioRef.current;
    if (!podAudio) return;

    const onTimeUpdate = () => {
      if (currentTrackRef.current?.sourceType !== 'podcast') return;
      if (podcastMediaModeRef.current === 'video') {
        return;
      }
      setCurrentTime(podAudio.currentTime);
      const now = Date.now();
      if (now - lastSavedPodcastProgressAtRef.current >= 8_000) {
        persistCurrentPodcastProgress(false);
      }
    };
    const onLoadedMetadata = () => {
      const active = currentTrackRef.current;
      if (active?.sourceType !== 'podcast') return;
      podAudio.playbackRate = podcastPlaybackSpeedRef.current;
      if (Number.isFinite(podAudio.duration) && podAudio.duration > 0) {
        setDuration(podAudio.duration);
        bumpMediaSessionSync();
      }
      const pendingEpSeek =
        restoredEpisodeResumeSecRef.current?.trackId === active.id
          ? restoredEpisodeResumeSecRef.current.positionSec
          : restoredResumeSeekRef.current?.trackId === active.id
            ? restoredResumeSeekRef.current.positionSec
            : 0;
      if (pendingEpSeek > 1) {
        const dur =
          Number.isFinite(podAudio.duration) && podAudio.duration > 0
            ? podAudio.duration
            : active.duration || 0;
        const clampedPos =
          dur > 5 ? Math.min(pendingEpSeek, Math.max(0, dur - 2)) : pendingEpSeek;
        restoredEpisodeResumeSecRef.current = null;
        restoredResumeSeekRef.current = null;
        podAudio.currentTime = clampedPos;
        persistedPlaybackPosRef.current = clampedPos;
        setCurrentTime(clampedPos);
      }
    };
    const onEnded = () => {
      if (currentTrackRef.current?.sourceType !== 'podcast') return;
      if (podcastMediaModeRef.current === 'video') return;
      persistCurrentPodcastProgress(true);
      if (repeatRef.current === 'one') {
        podAudio.currentTime = 0;
        podAudio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrackFnRef.current();
      }
    };
    const onPlay = () => {
      if (
        currentTrackRef.current?.sourceType === 'podcast' &&
        podcastMediaModeRef.current !== 'video'
      ) {
        podAudio.playbackRate = podcastPlaybackSpeedRef.current;
        setIsPlaying(true);
        bumpMediaSessionSync();
      }
    };
    const onPause = () => {
      if (
        currentTrackRef.current?.sourceType === 'podcast' &&
        podcastMediaModeRef.current !== 'video'
      ) {
        setIsPlaying(false);
        persistCurrentPodcastProgress(false);
      }
    };
    const onError = () => {
      const active = currentTrackRef.current;
      if (!active || active.sourceType !== 'podcast') return;
      loadedPodcastTrackIdRef.current = null;
      shouldAutoPlayPodcastRef.current = false;
      setIsPlaying(false);
      setPlaybackError(
        translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
          title: active.title,
        })
      );
    };
    const onFlushKeepalive = () => {
      if (currentTrackRef.current?.sourceType === 'podcast') {
        persistCurrentPodcastProgress(false, { keepalive: true });
      }
    };
    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        currentTrackRef.current?.sourceType === 'podcast'
      ) {
        persistCurrentPodcastProgress(false, { keepalive: true });
      }
    };

    podAudio.addEventListener('timeupdate', onTimeUpdate);
    podAudio.addEventListener('loadedmetadata', onLoadedMetadata);
    podAudio.addEventListener('ended', onEnded);
    podAudio.addEventListener('play', onPlay);
    podAudio.addEventListener('pause', onPause);
    podAudio.addEventListener('error', onError);
    window.addEventListener('pagehide', onFlushKeepalive);
    window.addEventListener('beforeunload', onFlushKeepalive);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      podAudio.removeEventListener('timeupdate', onTimeUpdate);
      podAudio.removeEventListener('loadedmetadata', onLoadedMetadata);
      podAudio.removeEventListener('ended', onEnded);
      podAudio.removeEventListener('play', onPlay);
      podAudio.removeEventListener('pause', onPause);
      podAudio.removeEventListener('error', onError);
      window.removeEventListener('pagehide', onFlushKeepalive);
      window.removeEventListener('beforeunload', onFlushKeepalive);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [bumpMediaSessionSync, persistCurrentPodcastProgress]);

  // Bind HTML5 podcast <video> events when Video mode is active on an RSS video episode
  useEffect(() => {
    const podVideo = podcastVideoElRef.current;
    if (!podVideo) return;

    const onTimeUpdate = () => {
      if (
        currentTrackRef.current?.sourceType !== 'podcast' ||
        podcastMediaModeRef.current !== 'video'
      ) {
        return;
      }
      setCurrentTime(podVideo.currentTime);
      const now = Date.now();
      if (now - lastSavedPodcastProgressAtRef.current >= 8_000) {
        persistCurrentPodcastProgress(false);
      }
    };
    const onLoadedMetadata = () => {
      const active = currentTrackRef.current;
      if (active?.sourceType !== 'podcast') return;
      podVideo.playbackRate = podcastPlaybackSpeedRef.current;
      podVideo.volume = toPerceptualGain(
        isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
      );
      podVideo.muted = isMutedRef.current;
      if (Number.isFinite(podVideo.duration) && podVideo.duration > 0) {
        setDuration(podVideo.duration);
        bumpMediaSessionSync();
      }
      const targetPos = playbackTimeRef.current;
      if (targetPos > 0.5 && Math.abs(podVideo.currentTime - targetPos) > 1) {
        const dur =
          Number.isFinite(podVideo.duration) && podVideo.duration > 0
            ? podVideo.duration
            : active.duration || 0;
        podVideo.currentTime =
          dur > 3 ? Math.min(targetPos, Math.max(0, dur - 1)) : targetPos;
      }
    };
    const onPlay = () => {
      if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
        podcastAudioRef.current.pause();
      }
      podcastExternalControllerRef.current?.pause();
      podcastExternalPlayingRef.current = false;
      podVideo.playbackRate = podcastPlaybackSpeedRef.current;
      setIsPlaying(true);
      markPlaybackOutcomeStarted(currentTrackRef.current?.id);
      bumpMediaSessionSync();
    };
    const onPause = () => {
      if (
        currentTrackRef.current?.sourceType === 'podcast' &&
        podcastMediaModeRef.current === 'video'
      ) {
        setIsPlaying(false);
        persistCurrentPodcastProgress(false);
      }
    };
    const onEnded = () => {
      if (currentTrackRef.current?.sourceType !== 'podcast') return;
      persistCurrentPodcastProgress(true);
      nextTrackFnRef.current();
    };

    podVideo.addEventListener('timeupdate', onTimeUpdate);
    podVideo.addEventListener('loadedmetadata', onLoadedMetadata);
    podVideo.addEventListener('play', onPlay);
    podVideo.addEventListener('pause', onPause);
    podVideo.addEventListener('ended', onEnded);

    return () => {
      podVideo.removeEventListener('timeupdate', onTimeUpdate);
      podVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
      podVideo.removeEventListener('play', onPlay);
      podVideo.removeEventListener('pause', onPause);
      podVideo.removeEventListener('ended', onEnded);
    };
  }, [bumpMediaSessionSync, persistCurrentPodcastProgress, podcastVideoBindTick]);

  const followPodcastShow = useCallback(
    async (podcast: PodcastShowSummary): Promise<boolean> => {
      if (!userRef.current) return false;
      try {
        await followPodcastApi(podcast);
        await refreshPodcastLibrary();
        return true;
      } catch {
        return false;
      }
    },
    [refreshPodcastLibrary]
  );

  const unfollowPodcastShow = useCallback(
    async (podcastId: string): Promise<boolean> => {
      if (!userRef.current) return false;
      try {
        await unfollowPodcastApi(podcastId);
        await refreshPodcastLibrary();
        return true;
      } catch {
        return false;
      }
    },
    [refreshPodcastLibrary]
  );

  const isPodcastFollowed = useCallback(
    (podcastId: string): boolean => {
      if (!podcastId) return false;
      return podcastLibrary.followed.some((s) => s.podcastId === podcastId);
    },
    [podcastLibrary.followed]
  );

  const savePodcastEpisodeAction = useCallback(
    async (
      episode: PodcastEpisode,
      _podcast?: PodcastShowSummary | null
    ): Promise<boolean> => {
      if (!userRef.current) return false;
      try {
        await savePodcastEpisodeApi(episode);
        await refreshPodcastLibrary();
        return true;
      } catch {
        return false;
      }
    },
    [refreshPodcastLibrary]
  );

  const unsavePodcastEpisodeAction = useCallback(
    async (episodeId: string): Promise<boolean> => {
      if (!userRef.current) return false;
      try {
        await unsavePodcastEpisodeApi(episodeId);
        await refreshPodcastLibrary();
        return true;
      } catch {
        return false;
      }
    },
    [refreshPodcastLibrary]
  );

  const isEpisodeSaved = useCallback(
    (episodeId: string): boolean => {
      if (!episodeId) return false;
      return podcastLibrary.savedEpisodes.some((s) => s.episodeId === episodeId);
    },
    [podcastLibrary.savedEpisodes]
  );

  const getEpisodeProgress = useCallback(
    (episodeId: string): PodcastEpisodeProgress | null => {
      if (!episodeId) return null;
      return (
        podcastLibrary.history.find((p) => p.episodeId === episodeId) ??
        podcastLibrary.continueListening.find((p) => p.episodeId === episodeId) ??
        null
      );
    },
    [podcastLibrary.continueListening, podcastLibrary.history]
  );

  const setPodcastPlaybackSpeed = useCallback((speed: number) => {
    const clamped = Number(Math.max(0.75, Math.min(2, speed)).toFixed(2));
    setPodcastPlaybackSpeedState(clamped);
    try {
      localStorage.setItem('vybe_podcast_speed', String(clamped));
    } catch {
      // Ignore storage access errors
    }
    if (podcastAudioRef.current) {
      podcastAudioRef.current.playbackRate = clamped;
    }
    if (podcastVideoElRef.current) {
      podcastVideoElRef.current.playbackRate = clamped;
    }
    podcastExternalControllerRef.current?.setPlaybackRate?.(clamped);
    setSettings((prev) => ({ ...prev, podcastPlaybackSpeed: clamped }));
    bumpMediaSessionSync();
  }, [bumpMediaSessionSync]);

  const clearPodcastHistory = useCallback(async (): Promise<boolean> => {
    if (!userRef.current) return false;
    try {
      await clearPodcastHistoryApi();
      setPodcastLibrary((prev) => ({
        ...prev,
        continueListening: [],
        history: [],
      }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const registerPodcastVideoElement = useCallback(
    (el: HTMLVideoElement | null) => {
      if (podcastVideoElRef.current === el) return;
      podcastVideoElRef.current = el;
      if (el) {
        el.playbackRate = podcastPlaybackSpeedRef.current;
        el.volume = toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        );
        el.muted = isMutedRef.current;
      }
      setPodcastVideoBindTick((t) => t + 1);
    },
    []
  );

  const registerPodcastExternalController = useCallback(
    (ctrl: PodcastExternalController | null) => {
      podcastExternalControllerRef.current = ctrl;
      setPodcastExternalBackend(ctrl?.type === 'youtube' ? 'youtube' : 'none');
      if (ctrl) {
        ctrl.setPlaybackRate?.(podcastPlaybackSpeedRef.current);
        ctrl.setVolume?.(clampVolume01(volumeRef.current));
        ctrl.setMuted?.(isMutedRef.current || clampVolume01(volumeRef.current) === 0);
      } else {
        podcastExternalPlayingRef.current = false;
      }
      bumpMediaSessionSync();
    },
    [bumpMediaSessionSync]
  );

  const reportExternalPodcastPlaybackState = useCallback(
    (update: {
      trackId: string;
      isPlaying?: boolean;
      currentTime?: number;
      duration?: number;
      ended?: boolean;
      errorMessage?: string | null;
    }) => {
      const active = currentTrackRef.current;
      if (
        !active ||
        active.sourceType !== 'podcast' ||
        active.id !== update.trackId ||
        podcastMediaModeRef.current !== 'video'
      ) {
        return;
      }
      if (update.errorMessage) {
        setPodcastVideoError(update.errorMessage);
        podcastExternalPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }
      if (typeof update.duration === 'number' && Number.isFinite(update.duration) && update.duration > 0) {
        setDuration(update.duration);
        bumpMediaSessionSync();
      }
      if (typeof update.currentTime === 'number' && Number.isFinite(update.currentTime) && update.currentTime >= 0) {
        setCurrentTime(update.currentTime);
        const now = Date.now();
        if (now - lastSavedPodcastProgressAtRef.current >= 8_000) {
          persistCurrentPodcastProgress(false, { overridePosSec: update.currentTime });
        }
      }
      if (typeof update.isPlaying === 'boolean') {
        podcastExternalPlayingRef.current = update.isPlaying;
        if (update.isPlaying) {
          if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
            podcastAudioRef.current.pause();
          }
          if (podcastVideoElRef.current && !podcastVideoElRef.current.paused) {
            podcastVideoElRef.current.pause();
          }
          podcastExternalControllerRef.current?.setPlaybackRate?.(
            podcastPlaybackSpeedRef.current
          );
          setPodcastVideoError(null);
          setIsPlaying(true);
          markPlaybackOutcomeStarted(update.trackId);
          bumpMediaSessionSync();
        } else {
          setIsPlaying(false);
          bumpMediaSessionSync();
          persistCurrentPodcastProgress(false);
        }
      }
      if (update.ended) {
        podcastExternalPlayingRef.current = false;
        persistCurrentPodcastProgress(true);
        nextTrackFnRef.current();
      }
    },
    [bumpMediaSessionSync, markPlaybackOutcomeStarted, persistCurrentPodcastProgress]
  );

  const resolveVideoForCurrentPodcast = useCallback(
    async (
      trackOverride?: Track,
      options?: { forceRefresh?: boolean }
    ): Promise<PodcastVideoResolutionResponse | null> => {
      const target = trackOverride ?? currentTrackRef.current;
      if (!target || target.sourceType !== 'podcast') return null;
      const forceRefresh = Boolean(options?.forceRefresh);

      const applyResolutionToCurrent = (res: PodcastVideoResolutionResponse) => {
        if (currentTrackRef.current?.id !== target.id) return;
        podcastVideoResolutionRef.current = res;
        setPodcastVideoResolution(res);
        if (!res.selectionRequired && res.recommendedSourceId) {
          setSelectedPodcastVideoSourceId((prev) => prev || res.recommendedSourceId);
        }
        if (!res.hasPlayableVideo && res.notice) {
          setPodcastVideoError(res.notice);
        } else {
          setPodcastVideoError(null);
        }
      };

      const cached =
        podcastVideoResolutionRef.current?.episodeId === target.id
          ? podcastVideoResolutionRef.current
          : podcastVideoCacheRef.current[target.id] ?? null;
      if (cached && !forceRefresh) {
        applyResolutionToCurrent(cached);
        return cached;
      }

      const existingInflight = podcastVideoResolveInflightRef.current.get(target.id);
      if (existingInflight && !forceRefresh) {
        return existingInflight;
      }

      const isForCurrent = target.id === currentTrackRef.current?.id;
      const seq = isForCurrent
        ? ++podcastVideoResolveSeqRef.current
        : podcastVideoResolveSeqRef.current;
      if (isForCurrent) {
        setPodcastVideoResolving(true);
        setPodcastVideoError(null);
      }

      const promise = resolvePodcastEpisodeVideoApi({
        episodeId: target.id,
        podcastId: target.podcastId || target.albumId,
        podcastTitle: target.podcastTitle || target.albumTitle || target.artistName,
        episodeTitle: target.title,
        publisher: target.sourceLabel,
        feedUrl: target.feedUrl,
        durationSec: target.duration,
        publishedAt: target.publishedAt ?? null,
        episodeNumber: target.trackNumber > 0 ? target.trackNumber : null,
        videoUrl: target.videoUrl,
        videoType: target.videoType,
        youtubeVideoId: target.youtubeVideoId,
        spotifyEpisodeUri: target.spotifyEpisodeUri,
        videoSources: target.videoSources,
        forceRefresh,
      })
        .then((res) => {
          const filteredSources = (res.sources || []).filter(
            (s) => s.type !== 'spotify-embed'
          );
          const sanitizedRes: PodcastVideoResolutionResponse = {
            ...res,
            sources: filteredSources,
            hasPlayableVideo: filteredSources.length > 0,
            recommendedSourceId:
              filteredSources.find((s) => s.id === res.recommendedSourceId)?.id ??
              filteredSources[0]?.id ??
              null,
          };

          podcastVideoCacheRef.current = {
            ...podcastVideoCacheRef.current,
            [target.id]: sanitizedRes,
          };
          setPodcastVideoCache((prev) => ({
            ...prev,
            [target.id]: sanitizedRes,
          }));

          const existingReg = liveRegisteredTracksRef.current.get(target.id) ?? target;
          liveRegisteredTracksRef.current.set(target.id, {
            ...existingReg,
            hasVideo: sanitizedRes.hasPlayableVideo,
            videoSources:
              sanitizedRes.sources.length > 0
                ? sanitizedRes.sources
                : existingReg.videoSources?.filter((s) => s.type !== 'spotify-embed'),
          });

          if (currentTrackRef.current?.id === target.id) {
            applyResolutionToCurrent(sanitizedRes);
          }
          return sanitizedRes;
        })
        .catch(() => {
          if (currentTrackRef.current?.id === target.id) {
            setPodcastVideoError(
              translate(languageRef.current, 'podcast.videoResolveFailed')
            );
          }
          return null;
        })
        .finally(() => {
          podcastVideoResolveInflightRef.current.delete(target.id);
          if (isForCurrent && seq === podcastVideoResolveSeqRef.current) {
            setPodcastVideoResolving(false);
          }
        });

      podcastVideoResolveInflightRef.current.set(target.id, promise);
      return promise;
    },
    []
  );

  const probePodcastEpisodeVideo = useCallback(
    async (
      episode: PodcastEpisode
    ): Promise<PodcastVideoResolutionResponse | null> => {
      if (!episode || !episode.id) return null;
      const cached = podcastVideoCacheRef.current[episode.id];
      if (cached) return cached;

      if (podcastProbeActiveCountRef.current >= 2) {
        await new Promise<void>((resolve) => {
          podcastProbeWaitersRef.current.push(resolve);
        });
        const afterWait = podcastVideoCacheRef.current[episode.id];
        if (afterWait) return afterWait;
      }

      podcastProbeActiveCountRef.current += 1;
      try {
        return await resolveVideoForCurrentPodcast(episodeToPlayableTrack(episode));
      } finally {
        podcastProbeActiveCountRef.current = Math.max(
          0,
          podcastProbeActiveCountRef.current - 1
        );
        const nextWaiter = podcastProbeWaitersRef.current.shift();
        if (nextWaiter) nextWaiter();
      }
    },
    [resolveVideoForCurrentPodcast]
  );

  const selectPodcastVideoSource = useCallback(
    (sourceId: string) => {
      const active = currentTrackRef.current;
      if (!active || active.sourceType !== 'podcast') return;
      const extTime = podcastExternalControllerRef.current?.getCurrentTime?.();
      const snapPos =
        podcastVideoElRef.current && podcastVideoElRef.current.currentTime > 0
          ? podcastVideoElRef.current.currentTime
          : typeof extTime === 'number' && Number.isFinite(extTime) && extTime >= 0
            ? extTime
            : playbackTimeRef.current;
      playbackTimeRef.current = snapPos;
      setCurrentTime(snapPos);
      podcastVideoElRef.current?.pause();
      podcastExternalControllerRef.current?.pause();
      podcastExternalPlayingRef.current = false;
      setPodcastVideoError(null);
      setSelectedPodcastVideoSourceId(sourceId);
      bumpMediaSessionSync();
    },
    [bumpMediaSessionSync]
  );

  const setPodcastMediaMode = useCallback(
    (mode: 'audio' | 'video', options?: { autoPlay?: boolean }) => {
      const active = currentTrackRef.current;
      const podAudio = podcastAudioRef.current;
      const podVideo = podcastVideoElRef.current;
      if (mode === podcastMediaModeRef.current) {
        if (
          mode === 'video' &&
          active?.sourceType === 'podcast' &&
          podcastVideoResolutionRef.current?.episodeId !== active.id
        ) {
          void resolveVideoForCurrentPodcast(active);
        }
        return;
      }

      if (mode === 'video') {
        if (!active || active.sourceType !== 'podcast') {
          return;
        }
        const pos =
          podAudio && podAudio.currentTime > 0
            ? podAudio.currentTime
            : playbackTimeRef.current;
        if (podAudio && !podAudio.paused) {
          podAudio.pause();
        }
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        if (previewAudioRef.current && !previewAudioRef.current.paused) {
          previewAudioRef.current.pause();
        }
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.pause();
        }
        shouldAutoPlayPodcastRef.current = true;
        playbackTimeRef.current = pos;
        setCurrentTime(pos);
        setPodcastVideoError(null);
        podcastMediaModeRef.current = 'video';
        setPodcastMediaModeState('video');
        bumpMediaSessionSync();
        if (podcastVideoResolutionRef.current?.episodeId !== active.id) {
          void resolveVideoForCurrentPodcast(active);
        }
        return;
      }

      // Switching back to audio cleanly while keeping timestamp
      const extCur = podcastExternalControllerRef.current?.getCurrentTime?.();
      let pos =
        typeof extCur === 'number' && Number.isFinite(extCur) && extCur > 0
          ? extCur
          : playbackTimeRef.current;
      if (podVideo) {
        if (Number.isFinite(podVideo.currentTime) && podVideo.currentTime > 0) {
          pos = podVideo.currentTime;
        }
        if (!podVideo.paused) {
          podVideo.pause();
        }
      }
      podcastExternalControllerRef.current?.pause();
      podcastExternalPlayingRef.current = false;
      podcastMediaModeRef.current = 'audio';
      setPodcastMediaModeState('audio');
      setPodcastExternalBackend('none');
      setPodcastVideoError(null);
      playbackTimeRef.current = pos;
      setCurrentTime(pos);
      bumpMediaSessionSync();
      if (podAudio && active?.sourceType === 'podcast' && active.audioUrl) {
        if (pos > 0.5) {
          restoredEpisodeResumeSecRef.current = {
            trackId: active.id,
            positionSec: pos,
          };
        }
        if (
          podAudio.readyState >= 1 &&
          Math.abs(podAudio.currentTime - pos) > 0.75
        ) {
          podAudio.currentTime = pos;
          restoredEpisodeResumeSecRef.current = null;
        }
        podAudio.playbackRate = podcastPlaybackSpeedRef.current;
        if (
          options?.autoPlay ||
          shouldAutoPlayPodcastRef.current ||
          isPlayingRef.current
        ) {
          shouldAutoPlayPodcastRef.current = true;
          podAudio
            .play()
            .then(() => {
              setIsPlaying(true);
              markPlaybackOutcomeStarted(active.id);
              bumpMediaSessionSync();
            })
            .catch(() => setIsPlaying(false));
        }
      }
    },
    [bumpMediaSessionSync, markPlaybackOutcomeStarted, resolveVideoForCurrentPodcast]
  );

  // Auto-resolve video availability whenever the active podcast episode changes so Video controls never advertise dead links
  useEffect(() => {
    if (!currentTrack || currentTrack.sourceType !== 'podcast') return;
    void resolveVideoForCurrentPodcast(currentTrack);
  }, [currentTrack?.id, resolveVideoForCurrentPodcast]);

  const togglePlay = useCallback(() => {
    if (adStateRef.current.active) {
      if (isPlayingRef.current && !adStateRef.current.canPause) {
        setPlaybackError(
          translate(languageRef.current, 'player.adControlsDisabled')
        );
        return;
      }
      setPlaybackError(null);
      if (spotifyActiveModeRef.current === 'sdk') {
        if (isPlayingRef.current) {
          void spotifySdkRef.current?.pause();
          setIsPlaying(false);
        } else {
          void spotifySdkRef.current?.resume();
          setIsPlaying(true);
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        if (isPlayingRef.current) {
          setIsPlaying(false);
          void pauseSpotifyRemote(targetDeviceId).catch(() => {});
        } else {
          setIsPlaying(true);
          void resumeSpotifyRemote(targetDeviceId).catch(() => {});
        }
        return;
      }
      return;
    }
    if (!currentTrack) return;
    if (!isPlaying) {
      notifyManualMainPlaybackStarted();
    } else {
      bumpMainPlaybackEpoch();
    }
    setPlaybackError(null);

    if (currentTrack.sourceType === 'spotify') {
      if (spotifyActiveModeRef.current === 'sdk') {
        if (isPlaying) {
          userPausedRef.current = {
            trackId: currentTrack.id,
            atMs: Date.now(),
          };
          clearSdkNearEndTimer();
          void spotifySdkRef.current?.pause();
          setIsPlaying(false);
        } else {
          userPausedRef.current = null;
          playbackOutcomeRef.current = {
            seq: ++playbackOutcomeSeqRef.current,
            trackId: currentTrack.id,
            status: 'pending',
            errorMessage: null,
          };
          void spotifySdkRef.current?.resume().then(() => {
            markPlaybackOutcomeStarted(currentTrack.id);
          });
          setIsPlaying(true);
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        if (isPlaying) {
          userPausedRef.current = {
            trackId: currentTrack.id,
            atMs: Date.now(),
          };
          spLastStateRef.current.wasPlaying = false;
          setIsPlaying(false);
          void pauseSpotifyRemote(targetDeviceId).catch(() => {});
        } else {
          userPausedRef.current = null;
          playbackOutcomeRef.current = {
            seq: ++playbackOutcomeSeqRef.current,
            trackId: currentTrack.id,
            status: 'pending',
            errorMessage: null,
          };
          spLastStateRef.current.wasPlaying = true;
          spLastStateRef.current.lastPlayingWallMs = Date.now();
          setIsPlaying(true);
          void resumeSpotifyRemote(targetDeviceId)
            .then(() => {
              markPlaybackOutcomeStarted(currentTrack.id);
            })
            .catch(() => {
              void startSpotifyPlayback(currentTrack);
            });
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'preview' && previewAudioRef.current) {
        const pAudio = previewAudioRef.current;
        if (pAudio.paused) {
          userPausedRef.current = null;
          playbackOutcomeRef.current = {
            seq: ++playbackOutcomeSeqRef.current,
            trackId: currentTrack.id,
            status: 'pending',
            errorMessage: null,
          };
          pAudio
            .play()
            .then(() => {
              setIsPlaying(true);
              markPlaybackOutcomeStarted(currentTrack.id);
            })
            .catch((err) => {
              setIsPlaying(false);
              if (err instanceof DOMException && err.name === 'NotAllowedError') {
                setAutoplayBlocked(true);
                setPlaybackError(
                  translate(languageRef.current, 'sync.autoplayBlocked')
                );
              } else {
                setPlaybackError(
                  translate(languageRef.current, 'playback.errSdkUnavailable')
                );
              }
            });
        } else {
          userPausedRef.current = {
            trackId: currentTrack.id,
            atMs: Date.now(),
          };
          pAudio.pause();
          setIsPlaying(false);
        }
        return;
      }
      playbackOutcomeRef.current = {
        seq: ++playbackOutcomeSeqRef.current,
        trackId: currentTrack.id,
        status: 'pending',
        errorMessage: null,
      };
      loadedSpotifyTrackIdRef.current = currentTrack.id;
      void startSpotifyPlayback(currentTrack);
      return;
    }

    if (currentTrack.sourceType === 'podcast') {
      const podVideo =
        podcastMediaModeRef.current === 'video' ? podcastVideoElRef.current : null;
      const extCtrl =
        podcastMediaModeRef.current === 'video' && !podVideo
          ? podcastExternalControllerRef.current
          : null;

      if (extCtrl) {
        if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
          podcastAudioRef.current.pause();
        }
        if (isPlayingRef.current || podcastExternalPlayingRef.current) {
          shouldAutoPlayPodcastRef.current = false;
          extCtrl.pause();
          podcastExternalPlayingRef.current = false;
          setIsPlaying(false);
        } else {
          shouldAutoPlayPodcastRef.current = true;
          playbackOutcomeRef.current = {
            seq: ++playbackOutcomeSeqRef.current,
            trackId: currentTrack.id,
            status: 'pending',
            errorMessage: null,
          };
          extCtrl.play();
        }
        return;
      }

      const podMedia: HTMLMediaElement | null =
        podVideo || podcastAudioRef.current;
      if (!podMedia) return;
      if (podMedia.paused) {
        if (!currentTrack.audioUrl && !currentTrack.videoUrl && !podVideo) {
          setIsPlaying(false);
          setPlaybackError(
            translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
              title: currentTrack.title,
            })
          );
          return;
        }
        if (podVideo && podcastAudioRef.current && !podcastAudioRef.current.paused) {
          podcastAudioRef.current.pause();
        }
        playbackOutcomeRef.current = {
          seq: ++playbackOutcomeSeqRef.current,
          trackId: currentTrack.id,
          status: 'pending',
          errorMessage: null,
        };
        shouldAutoPlayPodcastRef.current = true;
        podMedia.playbackRate = podcastPlaybackSpeedRef.current;
        podMedia
          .play()
          .then(() => {
            setIsPlaying(true);
            markPlaybackOutcomeStarted(currentTrack.id);
          })
          .catch((err) => {
            setIsPlaying(false);
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              setAutoplayBlocked(true);
              setPlaybackError(
                translate(languageRef.current, 'sync.autoplayBlocked')
              );
            } else {
              setPlaybackError(
                translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
                  title: currentTrack.title,
                })
              );
            }
          });
      } else {
        shouldAutoPlayPodcastRef.current = false;
        podMedia.pause();
        setIsPlaying(false);
      }
      return;
    }

    if (!currentTrack.videoUrl && !currentTrack.audioUrl) {
      setIsPlaying(false);
      setPlaybackError(
        translate(languageRef.current, 'playback.errLocalFileUnavailable', {
          title: currentTrack.title,
        })
      );
      return;
    }

    const mediaEl: HTMLMediaElement | null = currentTrack.videoUrl
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return;
    if (mediaEl.paused) {
      ensureAudioAnalyser();
      if (
        restoredResumeSeekRef.current?.trackId === currentTrack.id &&
        restoredResumeSeekRef.current.positionSec > 0.25 &&
        mediaEl.readyState >= 1
      ) {
        const dur =
          Number.isFinite(mediaEl.duration) && mediaEl.duration > 0
            ? mediaEl.duration
            : currentTrack.duration || 0;
        const clampedPos =
          dur > 0
            ? Math.min(restoredResumeSeekRef.current.positionSec, Math.max(0, dur - 0.25))
            : restoredResumeSeekRef.current.positionSec;
        restoredResumeSeekRef.current = null;
        mediaEl.currentTime = clampedPos;
        persistedPlaybackPosRef.current = clampedPos;
        setCurrentTime(clampedPos);
      }
      playbackOutcomeRef.current = {
        seq: ++playbackOutcomeSeqRef.current,
        trackId: currentTrack.id,
        status: 'pending',
        errorMessage: null,
      };
      shouldAutoPlayLocalRef.current = true;
      mediaEl
        .play()
        .then(() => {
          setIsPlaying(true);
          markPlaybackOutcomeStarted(currentTrack.id);
        })
        .catch((err) => {
          setIsPlaying(false);
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
            setPlaybackError(
              translate(languageRef.current, 'sync.autoplayBlocked')
            );
          } else {
            setPlaybackError(
              translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                title: currentTrack.title,
              })
            );
          }
        });
    } else {
      shouldAutoPlayLocalRef.current = false;
      mediaEl.pause();
      setIsPlaying(false);
    }
  }, [
    currentTrack,
    isPlaying,
    clearSdkNearEndTimer,
    ensureAudioAnalyser,
    markPlaybackOutcomeStarted,
    startSpotifyPlayback,
  ]);

  const resumePlayback = useCallback(() => {
    if (!isPreviewControllingMainRef.current) {
      notifyManualMainPlaybackStarted();
    }
    if (adStateRef.current.active) {
      setPlaybackError(null);
      if (spotifyActiveModeRef.current === 'sdk') {
        void spotifySdkRef.current?.resume();
        setIsPlaying(true);
      } else if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        setIsPlaying(true);
        void resumeSpotifyRemote(targetDeviceId).catch(() => {});
      }
      return;
    }
    const active = currentTrackRef.current;
    if (!active) return;
    setPlaybackError(null);
    playbackOutcomeRef.current = {
      seq: ++playbackOutcomeSeqRef.current,
      trackId: active.id,
      status: 'pending',
      errorMessage: null,
    };

    if (active.sourceType === 'spotify') {
      if (spotifyActiveModeRef.current === 'sdk') {
        userPausedRef.current = null;
        if (!isPlayingRef.current) {
          void spotifySdkRef.current?.resume().then(() => {
            markPlaybackOutcomeStarted(active.id);
          });
          setIsPlaying(true);
        } else {
          markPlaybackOutcomeStarted(active.id);
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        userPausedRef.current = null;
        if (!isPlayingRef.current) {
          spLastStateRef.current.wasPlaying = true;
          spLastStateRef.current.lastPlayingWallMs = Date.now();
          setIsPlaying(true);
          void resumeSpotifyRemote(targetDeviceId)
            .then(() => markPlaybackOutcomeStarted(active.id))
            .catch(() => {
              void startSpotifyPlayback(active);
            });
        } else {
          markPlaybackOutcomeStarted(active.id);
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'preview' && previewAudioRef.current) {
        const pAudio = previewAudioRef.current;
        userPausedRef.current = null;
        if (pAudio.paused) {
          pAudio
            .play()
            .then(() => {
              setIsPlaying(true);
              markPlaybackOutcomeStarted(active.id);
            })
            .catch((err) => {
              setIsPlaying(false);
              if (err instanceof DOMException && err.name === 'NotAllowedError') {
                setAutoplayBlocked(true);
                setPlaybackError(
                  translate(languageRef.current, 'sync.autoplayBlocked')
                );
              }
            });
        } else {
          setIsPlaying(true);
          markPlaybackOutcomeStarted(active.id);
        }
        return;
      }
      loadedSpotifyTrackIdRef.current = active.id;
      void startSpotifyPlayback(active);
      return;
    }

    if (active.sourceType === 'podcast') {
      const podVideo =
        podcastMediaModeRef.current === 'video' ? podcastVideoElRef.current : null;
      const extCtrl =
        podcastMediaModeRef.current === 'video' && !podVideo
          ? podcastExternalControllerRef.current
          : null;
      if (extCtrl) {
        if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
          podcastAudioRef.current.pause();
        }
        shouldAutoPlayPodcastRef.current = true;
        extCtrl.play();
        return;
      }
      const podMedia: HTMLMediaElement | null =
        podVideo || podcastAudioRef.current;
      if (!podMedia) return;
      shouldAutoPlayPodcastRef.current = true;
      podMedia.playbackRate = podcastPlaybackSpeedRef.current;
      if (podMedia.paused) {
        podMedia
          .play()
          .then(() => {
            setIsPlaying(true);
            markPlaybackOutcomeStarted(active.id);
          })
          .catch((err) => {
            setIsPlaying(false);
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              setAutoplayBlocked(true);
              setPlaybackError(
                translate(languageRef.current, 'sync.autoplayBlocked')
              );
            } else {
              setPlaybackError(
                translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
                  title: active.title,
                })
              );
            }
          });
      } else {
        setIsPlaying(true);
        markPlaybackOutcomeStarted(active.id);
      }
      return;
    }

    if (!active.videoUrl && !active.audioUrl) {
      setIsPlaying(false);
      setPlaybackError(
        translate(languageRef.current, 'playback.errLocalFileUnavailable', {
          title: active.title,
        })
      );
      return;
    }

    const mediaEl: HTMLMediaElement | null = active.videoUrl
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return;
    ensureAudioAnalyser();
    if (
      restoredResumeSeekRef.current?.trackId === active.id &&
      restoredResumeSeekRef.current.positionSec > 0.25 &&
      mediaEl.readyState >= 1
    ) {
      const dur =
        Number.isFinite(mediaEl.duration) && mediaEl.duration > 0
          ? mediaEl.duration
          : active.duration || 0;
      const clampedPos =
        dur > 0
          ? Math.min(restoredResumeSeekRef.current.positionSec, Math.max(0, dur - 0.25))
          : restoredResumeSeekRef.current.positionSec;
      restoredResumeSeekRef.current = null;
      mediaEl.currentTime = clampedPos;
      persistedPlaybackPosRef.current = clampedPos;
      setCurrentTime(clampedPos);
    }
    shouldAutoPlayLocalRef.current = true;
    if (mediaEl.paused) {
      mediaEl
        .play()
        .then(() => {
          setIsPlaying(true);
          markPlaybackOutcomeStarted(active.id);
        })
        .catch((err) => {
          setIsPlaying(false);
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
            setPlaybackError(
              translate(languageRef.current, 'sync.autoplayBlocked')
            );
          } else {
            setPlaybackError(
              translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                title: active.title,
              })
            );
          }
        });
    } else {
      setIsPlaying(true);
      markPlaybackOutcomeStarted(active.id);
    }
  }, [ensureAudioAnalyser, markPlaybackOutcomeStarted, startSpotifyPlayback]);

  const pausePlayback = useCallback(() => {
    if (!isPreviewControllingMainRef.current) {
      bumpMainPlaybackEpoch();
    }
    if (adStateRef.current.active) {
      if (!adStateRef.current.canPause) {
        return;
      }
      if (spotifyActiveModeRef.current === 'sdk') {
        void spotifySdkRef.current?.pause();
        setIsPlaying(false);
      } else if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        setIsPlaying(false);
        void pauseSpotifyRemote(targetDeviceId).catch(() => {});
      }
      return;
    }
    const active = currentTrackRef.current;
    if (!active) return;

    if (active.sourceType === 'spotify') {
      if (spotifyActiveModeRef.current === 'sdk') {
        userPausedRef.current = { trackId: active.id, atMs: Date.now() };
        clearSdkNearEndTimer();
        void spotifySdkRef.current?.pause();
        setIsPlaying(false);
        return;
      }
      if (spotifyActiveModeRef.current === 'connect') {
        const targetDeviceId = selectedConnectDeviceIdRef.current;
        userPausedRef.current = { trackId: active.id, atMs: Date.now() };
        spLastStateRef.current.wasPlaying = false;
        setIsPlaying(false);
        void pauseSpotifyRemote(targetDeviceId).catch(() => {});
        return;
      }
      if (spotifyActiveModeRef.current === 'preview' && previewAudioRef.current) {
        userPausedRef.current = { trackId: active.id, atMs: Date.now() };
        previewAudioRef.current.pause();
        setIsPlaying(false);
        return;
      }
      setIsPlaying(false);
      return;
    }

    if (active.sourceType === 'podcast') {
      shouldAutoPlayPodcastRef.current = false;
      if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
        podcastAudioRef.current.pause();
      }
      if (podcastVideoElRef.current && !podcastVideoElRef.current.paused) {
        podcastVideoElRef.current.pause();
      }
      podcastExternalControllerRef.current?.pause();
      podcastExternalPlayingRef.current = false;
      setIsPlaying(false);
      return;
    }

    const mediaEl: HTMLMediaElement | null = active.videoUrl
      ? localVideoElRef.current
      : audioRef.current;
    shouldAutoPlayLocalRef.current = false;
    if (mediaEl && !mediaEl.paused) {
      mediaEl.pause();
    }
    setIsPlaying(false);
  }, [clearSdkNearEndTimer]);

  // Pause only this device's local audio engine when playback ownership transfers elsewhere
  const pausePlaybackLocally = useCallback(() => {
    const active = currentTrackRef.current;
    shouldAutoPlaySpotifyRef.current = false;
    shouldAutoPlayLocalRef.current = false;
    shouldAutoPlayPodcastRef.current = false;
    clearSdkNearEndTimer();
    if (spotifyActiveModeRef.current === 'sdk') {
      void spotifySdkRef.current?.pause();
    }
    if (previewAudioRef.current && !previewAudioRef.current.paused) {
      previewAudioRef.current.pause();
    }
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
      podcastAudioRef.current.pause();
    }
    if (podcastVideoElRef.current && !podcastVideoElRef.current.paused) {
      podcastVideoElRef.current.pause();
    }
    podcastExternalControllerRef.current?.pause();
    podcastExternalPlayingRef.current = false;
    if (localVideoElRef.current && !localVideoElRef.current.paused) {
      localVideoElRef.current.pause();
    }
    if (active?.sourceType === 'spotify' && spotifyActiveModeRef.current !== 'connect') {
      setSpotifyModeSynced('none');
    }
    setIsPlaying(false);
  }, [clearSdkNearEndTimer, setSpotifyModeSynced]);
  pausePlaybackLocallyRef.current = pausePlaybackLocally;

  const buildAccountPlaybackSnapshot = useCallback(
    () => ({
      currentTrackId: currentTrackIdRef.current,
      queue: queueRef.current,
      queueIndex: queueIndexRef.current,
      manualQueue: manualQueueRef.current.filter((m) => !m.syncedRemote),
      activeManualUid: activeManualUidRef.current,
      activeManualIdxFallback: activeManualIdxFallbackRef.current,
      queueContextLabel:
        syncUserPayloadRef.current?.payload?.playbackQueue?.queueContextLabel ??
        null,
      shuffle,
      repeat,
      playbackPositionSec: currentTrackIdRef.current
        ? Number(Math.max(0, playbackTimeRef.current).toFixed(2))
        : 0,
      lastPlaylistContext,
      updatedAt: Date.now(),
    }),
    [shuffle, repeat, lastPlaylistContext]
  );

  const emitWsPlaybackUpdate = useCallback(
    (reason = 'update', explicitIsPlaying?: boolean) => {
      const ws = wsPlaybackRef.current;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        applyingRemoteSyncRef.current
      ) {
        return;
      }
      try {
        ws.send(
          JSON.stringify({
            type: 'playback:update',
            deviceId: deviceIdentity.deviceId,
            deviceLabel: deviceIdentity.deviceLabel,
            platform: deviceIdentity.platform,
            baseSyncVersion: wsSyncVersionRef.current,
            isPlayingHere: explicitIsPlaying ?? isPlayingRef.current,
            accountState: buildAccountPlaybackSnapshot(),
            reason,
          })
        );
      } catch {
        // Ignore transient socket write error
      }
    },
    [buildAccountPlaybackSnapshot, deviceIdentity]
  );

  const applyRemotePlaybackSnapshot = useCallback(
    (
      remoteState: Partial<PersistedPlaybackQueueState> | null | undefined,
      options?: { ownershipTakenAway?: boolean; ownerLabel?: string | null }
    ) => {
      if (!remoteState || typeof remoteState !== 'object') return;
      applyingRemoteSyncRef.current = true;
      try {
        if (options?.ownershipTakenAway && isPlayingRef.current) {
          pausePlaybackLocallyRef.current();
          if (options.ownerLabel) {
            showQueueNotice(
              'info',
              translate(languageRef.current, 'sync.releasedToOther', {
                device: options.ownerLabel,
              })
            );
          }
        }

        const nextManual = Array.isArray(remoteState.manualQueue)
          ? remoteState.manualQueue
              .filter(
                (m) =>
                  m &&
                  typeof m.uid === 'string' &&
                  typeof m.trackId === 'string' &&
                  !m.syncedRemote
              )
              .map((m) => ({
                uid: m.uid,
                trackId: m.trackId,
                addedAt:
                  typeof m.addedAt === 'number' && Number.isFinite(m.addedAt)
                    ? m.addedAt
                    : Date.now(),
              }))
          : manualQueueRef.current;

        const nextQueue = Array.isArray(remoteState.queue)
          ? remoteState.queue.filter(
              (id): id is string => typeof id === 'string' && id.trim().length > 0
            )
          : queueRef.current;

        const rawIdx =
          typeof remoteState.queueIndex === 'number' &&
          Number.isFinite(remoteState.queueIndex)
            ? Math.trunc(remoteState.queueIndex)
            : queueIndexRef.current;
        const nextIdx =
          nextQueue.length === 0
            ? -1
            : Math.max(-1, Math.min(rawIdx, nextQueue.length - 1));

        const nextTrackId =
          remoteState.currentTrackId === null
            ? null
            : typeof remoteState.currentTrackId === 'string' &&
                remoteState.currentTrackId.trim()
              ? remoteState.currentTrackId.trim()
              : currentTrackIdRef.current;

        const nextPos =
          typeof remoteState.playbackPositionSec === 'number' &&
          Number.isFinite(remoteState.playbackPositionSec) &&
          remoteState.playbackPositionSec >= 0
            ? Number(remoteState.playbackPositionSec.toFixed(2))
            : 0;

        // Ensure referenced track IDs resolve safely; trigger on-demand hydration for any
        // server-persisted local-trk-* entries uploaded on another device.
        const neededIds = new Set<string>([
          ...nextManual.map((m) => m.trackId),
          ...nextQueue,
          ...(nextTrackId ? [nextTrackId] : []),
        ]);
        const missingRemoteLocalIds: string[] = [];
        for (const id of neededIds) {
          const existing =
            allTracksMapRef.current.get(id) ??
            liveRegisteredTracksRef.current.get(id);
          if (!existing) {
            liveRegisteredTracksRef.current.set(
              id,
              createUnavailableFallbackTrack(id)
            );
            if (id.startsWith('local-trk-')) {
              missingRemoteLocalIds.push(id);
            }
          } else if (
            id.startsWith('local-trk-') &&
            !existing.audioUrl &&
            existing.mediaAvailable !== false
          ) {
            missingRemoteLocalIds.push(id);
          }
        }
        if (missingRemoteLocalIds.length > 0 && refreshLocalTracksRef.current) {
          void refreshLocalTracksRef.current();
        }

        // Never auto-start audio when syncing from another active device
        shouldAutoPlaySpotifyRef.current = false;
        shouldAutoPlayLocalRef.current = false;

        manualQueueRef.current = nextManual;
        setManualQueue(nextManual);
        const nextActiveManual =
          typeof remoteState.activeManualUid === 'string' &&
          nextManual.some((m) => m.uid === remoteState.activeManualUid)
            ? remoteState.activeManualUid
            : null;
        activeManualUidRef.current = nextActiveManual;
        setActiveManualUid(nextActiveManual);
        if (typeof remoteState.activeManualIdxFallback === 'number') {
          activeManualIdxFallbackRef.current = Math.max(
            0,
            Math.trunc(remoteState.activeManualIdxFallback)
          );
        }

        queueRef.current = nextQueue;
        setQueue(nextQueue);
        queueIndexRef.current = nextIdx;
        setQueueIndex(nextIdx);
        if (remoteState.queueContextLabel !== undefined) {
          setQueueContextLabel(remoteState.queueContextLabel);
        }
        if (typeof remoteState.shuffle === 'boolean') {
          setShuffle(remoteState.shuffle);
        }
        if (
          remoteState.repeat === 'off' ||
          remoteState.repeat === 'all' ||
          remoteState.repeat === 'one'
        ) {
          setRepeat(remoteState.repeat);
        }
        if (remoteState.lastPlaylistContext !== undefined) {
          setLastPlaylistContext(remoteState.lastPlaylistContext);
        }

        if (nextTrackId !== currentTrackIdRef.current || !isPlayingRef.current) {
          persistedPlaybackPosRef.current = nextPos;
          restoredResumeSeekRef.current =
            nextTrackId && nextPos > 0.25
              ? { trackId: nextTrackId, positionSec: nextPos }
              : null;
          setCurrentTimeRef.current(nextPos);
          setCurrentTrackId(nextTrackId);
          if (!isPlayingRef.current) {
            setIsPlaying(false);
          }
        }
      } finally {
        window.setTimeout(() => {
          applyingRemoteSyncRef.current = false;
        }, 120);
      }
    },
    [createUnavailableFallbackTrack, showQueueNotice]
  );

  // Real-time /ws/playback socket for cross-device account/device sync
  useEffect(() => {
    if (
      !user ||
      hydratedUserIdRef.current !== user.id ||
      accountHydrationStatus !== 'READY' ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/playback?deviceId=${encodeURIComponent(
        deviceIdentity.deviceId
      )}&deviceLabel=${encodeURIComponent(
        deviceIdentity.deviceLabel
      )}&platform=${encodeURIComponent(deviceIdentity.platform)}`;

      const ws = new WebSocket(url);
      wsPlaybackRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsPlaybackConnected(true);
        try {
          ws.send(
            JSON.stringify({
              type: 'playback:hello',
              deviceId: deviceIdentity.deviceId,
              deviceLabel: deviceIdentity.deviceLabel,
              platform: deviceIdentity.platform,
              isPlayingHere: isPlayingRef.current,
              accountState: buildAccountPlaybackSnapshot(),
            })
          );
        } catch {
          // Ignore send failure
        }
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // Ignore ping error
            }
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as {
            type?: string;
            updatedAt?: number;
            ownerDeviceId?: string | null;
            ownerDeviceLabel?: string | null;
            ownerPlatform?: PlaybackDevicePlatform | null;
            remoteIsPlaying?: boolean;
            syncVersion?: number;
            accountState?: Partial<PersistedPlaybackQueueState> | null;
            devices?: ConnectedPlaybackDevice[];
            previousOwnerDeviceId?: string | null;
            fromDeviceId?: string | null;
          };

          if (msg.type === 'pong') return;

          if (msg.type === 'rankings:updated') {
            const evTs = typeof msg.updatedAt === 'number' ? msg.updatedAt : 0;
            if (evTs > 0 && evTs <= rankingsLastServerEventAtRef.current) {
              return;
            }
            if (evTs > rankingsLastServerEventAtRef.current) {
              rankingsLastServerEventAtRef.current = evTs;
            }
            if (rankingsWsDebounceTimerRef.current !== null) {
              window.clearTimeout(rankingsWsDebounceTimerRef.current);
            }
            rankingsWsDebounceTimerRef.current = window.setTimeout(() => {
              rankingsWsDebounceTimerRef.current = null;
              void refreshRankingsRef.current?.({ background: true });
            }, 180);
            return;
          }

          if (typeof msg.syncVersion === 'number') {
            wsSyncVersionRef.current = Math.max(
              wsSyncVersionRef.current,
              msg.syncVersion
            );
          }

          if (Array.isArray(msg.devices)) {
            setConnectedPlaybackDevices(msg.devices);
          }

          if (
            msg.type === 'playback:snapshot' ||
            msg.type === 'playback:remote_state' ||
            msg.type === 'playback:ownership_changed' ||
            msg.type === 'playback:conflict' ||
            msg.type === 'playback:ack'
          ) {
            const nextOwnerId =
              msg.ownerDeviceId !== undefined
                ? msg.ownerDeviceId
                : playbackOwnershipMetaRef.current.ownerDeviceId;
            const nextOwnerLabel =
              msg.ownerDeviceLabel !== undefined
                ? msg.ownerDeviceLabel
                : playbackOwnershipMetaRef.current.ownerDeviceLabel;
            const nextOwnerPlat =
              msg.ownerPlatform !== undefined
                ? msg.ownerPlatform
                : playbackOwnershipMetaRef.current.ownerPlatform;
            const nextRemotePlaying =
              typeof msg.remoteIsPlaying === 'boolean'
                ? msg.remoteIsPlaying
                : playbackOwnershipMetaRef.current.remoteIsPlaying;

            setPlaybackOwnershipMeta({
              ownerDeviceId: nextOwnerId ?? null,
              ownerDeviceLabel: nextOwnerLabel ?? null,
              ownerPlatform: nextOwnerPlat ?? null,
              remoteIsPlaying: nextRemotePlaying,
              syncVersion: wsSyncVersionRef.current,
            });

            if (msg.type === 'playback:ack') {
              return;
            }

            const ownedElsewhere = Boolean(
              nextOwnerId && nextOwnerId !== deviceIdentity.deviceId
            );
            const takenAwayFromHere = Boolean(
              msg.type === 'playback:ownership_changed' &&
                ownedElsewhere &&
                msg.previousOwnerDeviceId === deviceIdentity.deviceId
            );

            // Apply remote account state if another device owns playback or pushed an authoritative conflict/update
            if (
              msg.accountState &&
              (ownedElsewhere ||
                msg.type === 'playback:conflict' ||
                (msg.fromDeviceId && msg.fromDeviceId !== deviceIdentity.deviceId)) &&
              !isPlayingRef.current
            ) {
              applyRemotePlaybackSnapshot(msg.accountState, {
                ownershipTakenAway: takenAwayFromHere,
                ownerLabel: nextOwnerLabel,
              });
            } else if (takenAwayFromHere) {
              pausePlaybackLocallyRef.current();
              if (nextOwnerLabel) {
                showQueueNotice(
                  'info',
                  translate(languageRef.current, 'sync.releasedToOther', {
                    device: nextOwnerLabel,
                  })
                );
              }
            }
          } else if (msg.type === 'playback:devices' && Array.isArray(msg.devices)) {
            setConnectedPlaybackDevices(msg.devices);
          }
        } catch {
          // Ignore malformed server WS message
        }
      };

      ws.onclose = () => {
        if (wsPlaybackRef.current === ws) {
          wsPlaybackRef.current = null;
        }
        setWsPlaybackConnected(false);
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!cancelled) {
          const delay = Math.min(12000, 1000 * Math.pow(1.7, attempt++));
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        // Error handler delegates cleanup to onclose
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (wsPlaybackRef.current) {
        try {
          wsPlaybackRef.current.close();
        } catch {
          // Ignore close error
        }
        wsPlaybackRef.current = null;
      }
      setWsPlaybackConnected(false);
    };
  }, [
    user,
    accountHydrationStatus,
    deviceIdentity,
    applyRemotePlaybackSnapshot,
    showQueueNotice,
  ]);

  // Emit real-time WebSocket updates when playback queue/track/mode/playing state changes locally
  useEffect(() => {
    if (
      !user ||
      hydratedUserIdRef.current !== user.id ||
      accountHydrationStatus !== 'READY' ||
      applyingRemoteSyncRef.current
    ) {
      return;
    }
    if (hasOtherActiveOwnerRef.current && !isPlaying) {
      return;
    }
    emitWsPlaybackUpdate('state_change', isPlaying);
  }, [
    user,
    accountHydrationStatus,
    currentTrackId,
    queue,
    queueIndex,
    manualQueue,
    shuffle,
    repeat,
    isPlaying,
    emitWsPlaybackUpdate,
  ]);

  const releasePlaybackOwnership = useCallback(() => {
    pausePlaybackLocally();
    const ws = wsPlaybackRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({
            type: 'playback:release',
            deviceId: deviceIdentity.deviceId,
          })
        );
      } catch {
        // Ignore WS error
      }
    }
  }, [deviceIdentity.deviceId, pausePlaybackLocally]);

  const takeOverPlaybackHere = useCallback(async (): Promise<boolean> => {
    const active = currentTrackRef.current;
    if (!active) return false;
    setPlaybackError(null);
    setAutoplayBlocked(false);

    const approxPosSec = Number(Math.max(0, playbackTimeRef.current).toFixed(2));
    restoredResumeSeekRef.current =
      approxPosSec > 0.25 ? { trackId: active.id, positionSec: approxPosSec } : null;

    const sendTakeoverSignal = () => {
      const ws = wsPlaybackRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'playback:takeover',
              deviceId: deviceIdentity.deviceId,
              deviceLabel: deviceIdentity.deviceLabel,
              platform: deviceIdentity.platform,
              isPlayingHere: true,
              accountState: buildAccountPlaybackSnapshot(),
            })
          );
        } catch {
          // Ignore transient WS failure
        }
      }
    };

    if (active.sourceType === 'spotify') {
      const spAuth = spotifyStatusRef.current;
      if (!spAuth?.authenticated) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errConnectRequired')
        );
        return false;
      }

      const compat = await refreshSpotifyCompatibility();
      const drmBlocked = !compat.drmSupported || compat.sdkFailureCode === 'EME_UNSUPPORTED';
      const isSpPremium = normalizeSpotifyTier(spAuth) === 'premium';

      if (!drmBlocked && isSpPremium && active.spotifyUri) {
        const sdk = ensureSpotifySdkController();
        const ready = await sdk.init(
          toPerceptualGain(isMutedRef.current ? 0 : clampVolume01(volumeRef.current))
        );
        const sdkDevId = sdk.getDeviceId();
        if (ready && sdkDevId) {
          const played = await sdk.playUri(active.spotifyUri);
          if (played) {
            if (approxPosSec > 0.5) {
              void sdk.seek(approxPosSec);
            }
            setSpotifyModeSynced('sdk');
            loadedSpotifyTrackIdRef.current = active.id;
            setIsPlaying(true);
            sendTakeoverSignal();
            showQueueNotice(
              'success',
              translate(languageRef.current, 'sync.playbackTransferred')
            );
            return true;
          }
        }
      }

      // Fallback when browser lacks DRM or SDK failed: check explicit Spotify Connect target or 30s preview
      if (isSpPremium && selectedConnectDeviceIdRef.current) {
        const ok = await transferToConnectDevice(
          selectedConnectDeviceIdRef.current,
          true
        );
        if (ok) {
          setSpotifyModeSynced('connect');
          setIsPlaying(true);
          sendTakeoverSignal();
          showQueueNotice(
            'success',
            translate(languageRef.current, 'sync.playbackTransferred')
          );
          return true;
        }
        return false;
      }

      if (active.previewUrl && previewAudioRef.current) {
        try {
          const pAudio = previewAudioRef.current;
          if (!pAudio.src || pAudio.src !== active.previewUrl) {
            pAudio.src = active.previewUrl;
            pAudio.load();
          }
          await pAudio.play();
          setSpotifyModeSynced('preview');
          setIsPlaying(true);
          sendTakeoverSignal();
          showQueueNotice(
            'success',
            translate(languageRef.current, 'sync.playbackTransferred')
          );
          return true;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
            setPlaybackError(
              translate(languageRef.current, 'sync.autoplayBlocked')
            );
          } else {
            setPlaybackError(
              translate(languageRef.current, 'sync.playbackTransferFailed')
            );
          }
          return false;
        }
      }

      if (!isSpPremium) {
        const localMatch = findMatchingAuthorizedLocalTrack(active);
        if (localMatch) {
          clearAdState();
          showQueueNotice(
            'info',
            translate(languageRef.current, 'playback.freeLocalFallbackNotice', {
              title: localMatch.title,
            })
          );
          playTrackRef.current?.(localMatch.id, undefined, localMatch);
          return true;
        }
      }

      setPlaybackError(
        drmBlocked
          ? translate(languageRef.current, 'playback.errDrmUnsupported', {
              browser: compat.browserName,
            })
          : !isSpPremium
            ? translate(languageRef.current, 'playback.errPremiumRequired')
            : translate(languageRef.current, 'sync.playbackTransferFailed')
      );
      return false;
    }

    if (!active.videoUrl && !active.audioUrl) {
      setPlaybackError(
        translate(languageRef.current, 'playback.errLocalFileUnavailable', {
          title: active.title,
        })
      );
      return false;
    }

    const mediaEl: HTMLMediaElement | null = active.videoUrl
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return false;
    try {
      ensureAudioAnalyser();
      if (approxPosSec > 0.25 && mediaEl.readyState >= 1) {
        mediaEl.currentTime = approxPosSec;
      }
      shouldAutoPlayLocalRef.current = true;
      await mediaEl.play();
      setIsPlaying(true);
      sendTakeoverSignal();
      showQueueNotice(
        'success',
        translate(languageRef.current, 'sync.playbackTransferred')
      );
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setAutoplayBlocked(true);
        setPlaybackError(
          translate(languageRef.current, 'sync.autoplayBlocked')
        );
      } else {
        setPlaybackError(
          translate(languageRef.current, 'sync.playbackTransferFailed')
        );
      }
      return false;
    }
  }, [
    buildAccountPlaybackSnapshot,
    clearAdState,
    deviceIdentity,
    ensureAudioAnalyser,
    findMatchingAuthorizedLocalTrack,
    refreshSpotifyCompatibility,
    ensureSpotifySdkController,
    setSpotifyModeSynced,
    showQueueNotice,
    transferToConnectDevice,
  ]);
  takeOverPlaybackHereRef.current = takeOverPlaybackHere;

  const playTrack = useCallback(
    (
      trackId: string,
      newQueue?: string[],
      trackObj?: Track,
      explicitQueueIndex?: number,
      contextLabel?: string | null
    ) => {
      if (trackObj) {
        registerTracks([trackObj]);
      }
      const target = trackObj ?? getTrackById(trackId);
      if (!target) return;
      notifyManualMainPlaybackStarted();
      if (adStateRef.current.active && target.sourceType !== 'spotify') {
        clearAdState();
      }

      if (
        currentTrackRef.current?.sourceType === 'podcast' &&
        currentTrackRef.current.id !== target.id
      ) {
        persistCurrentPodcastProgressRef.current(false);
      }
      if (target.sourceType === 'podcast') {
        const keepVideo = pendingStartInVideoTrackIdRef.current === target.id;
        pendingStartInVideoTrackIdRef.current = null;
        if (keepVideo) {
          podcastMediaModeRef.current = 'video';
          setPodcastMediaModeState('video');
        } else if (
          currentTrackRef.current?.id !== target.id &&
          podcastMediaModeRef.current !== 'audio'
        ) {
          podcastVideoElRef.current?.pause();
          podcastExternalControllerRef.current?.pause();
          podcastExternalPlayingRef.current = false;
          podcastMediaModeRef.current = 'audio';
          setPodcastMediaModeState('audio');
        }
      } else if (podcastMediaModeRef.current !== 'audio') {
        podcastVideoElRef.current?.pause();
        podcastExternalControllerRef.current?.pause();
        podcastExternalPlayingRef.current = false;
        podcastMediaModeRef.current = 'audio';
        setPodcastMediaModeState('audio');
      }

      restoredResumeSeekRef.current = null;
      persistedPlaybackPosRef.current = 0;
      clearSdkNearEndTimer();
      activeManualUidRef.current = null;
      setActiveManualUid(null);
      activeManualIdxFallbackRef.current = 0;
      userPausedRef.current = null;
      autoSkipBurstRef.current = { count: 0, windowStartMs: 0 };
      setPlaybackError(null);
      playbackOutcomeRef.current = {
        seq: ++playbackOutcomeSeqRef.current,
        trackId: target.id,
        status: 'pending',
        errorMessage: null,
      };
      endedCycleKeyRef.current = null;
      if (trackId !== currentTrack?.id) {
        verifiedSyncedTrackRef.current = null;
        if (currentTrack?.id) {
          playedHistoryRef.current = [
            ...playedHistoryRef.current.slice(-29),
            currentTrack.id,
          ];
        }
      }

      if (newQueue && newQueue.length > 0) {
        queueRef.current = newQueue;
        setQueue(newQueue);
        setQueueContextLabel(
          contextLabel !== undefined ? contextLabel : target.albumTitle || null
        );
        const resolvedIdx =
          typeof explicitQueueIndex === 'number' &&
          explicitQueueIndex >= 0 &&
          explicitQueueIndex < newQueue.length &&
          newQueue[explicitQueueIndex] === trackId
            ? explicitQueueIndex
            : newQueue.indexOf(trackId);
        const safeIdx = resolvedIdx >= 0 ? resolvedIdx : 0;
        queueIndexRef.current = safeIdx;
        setQueueIndex(safeIdx);
      } else {
        const currentQueue = queueRef.current;
        const existingIdx = currentQueue.indexOf(trackId);
        if (existingIdx === -1) {
          const nextQ = [trackId, ...currentQueue];
          queueRef.current = nextQ;
          queueIndexRef.current = 0;
          setQueue(nextQ);
          setQueueIndex(0);
          if (currentQueue.length === 0) {
            setQueueContextLabel(
              contextLabel !== undefined ? contextLabel : target.albumTitle || null
            );
          }
        } else {
          queueIndexRef.current = existingIdx;
          setQueueIndex(existingIdx);
        }
      }

      if (target.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'connect') {
          void playOnConnectDevice(target, selectedConnectDeviceIdRef.current);
          return;
        }
        shouldAutoPlaySpotifyRef.current = true;
        loadedSpotifyTrackIdRef.current = null;
        if (trackId === currentTrack?.id) {
          loadedSpotifyTrackIdRef.current = target.id;
          shouldAutoPlaySpotifyRef.current = false;
          void startSpotifyPlayback(target);
          return;
        }
        setCurrentTrackId(trackId);
        return;
      }

      if (target.sourceType === 'podcast') {
        if (!target.audioUrl || target.isPlayable === false) {
          setCurrentTrackId(trackId);
          setIsPlaying(false);
          setPlaybackError(
            translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
              title: target.title,
            })
          );
          return;
        }
        const podAudio = podcastAudioRef.current;
        if (trackId === currentTrack?.id) {
          const epResume =
            restoredEpisodeResumeSecRef.current?.trackId === target.id
              ? restoredEpisodeResumeSecRef.current.positionSec
              : 0;
          restoredEpisodeResumeSecRef.current = null;
          shouldAutoPlayPodcastRef.current = true;

          if (podcastMediaModeRef.current === 'video') {
            if (podAudio && !podAudio.paused) podAudio.pause();
            if (podcastVideoElRef.current) {
              podcastVideoElRef.current.currentTime = epResume;
              podcastVideoElRef.current.playbackRate = podcastPlaybackSpeedRef.current;
              podcastVideoElRef.current
                .play()
                .then(() => {
                  setIsPlaying(true);
                  markPlaybackOutcomeStarted(target.id);
                })
                .catch(() => setIsPlaying(false));
            } else if (podcastExternalControllerRef.current) {
              if (epResume > 0) {
                podcastExternalControllerRef.current.seekTo(epResume);
              }
              podcastExternalControllerRef.current.play();
            }
            return;
          }

          if (podAudio) {
            podAudio.currentTime = epResume;
            podAudio.playbackRate = podcastPlaybackSpeedRef.current;
            podAudio
              .play()
              .then(() => {
                setIsPlaying(true);
                markPlaybackOutcomeStarted(target.id);
              })
              .catch((err) => {
                setIsPlaying(false);
                if (err instanceof DOMException && err.name === 'NotAllowedError') {
                  setAutoplayBlocked(true);
                  setPlaybackError(
                    translate(languageRef.current, 'sync.autoplayBlocked')
                  );
                } else {
                  setPlaybackError(
                    translate(languageRef.current, 'podcast.errEpisodeUnavailable', {
                      title: target.title,
                    })
                  );
                }
              });
            return;
          }
        }
        loadedPodcastTrackIdRef.current = null;
        shouldAutoPlayPodcastRef.current = true;
        setCurrentTrackId(trackId);
        return;
      }

      if (
        target.sourceType === 'local' &&
        (target.isPlayable === false ||
          target.mediaAvailable === false ||
          (!target.videoUrl && !target.audioUrl))
      ) {
        setCurrentTrackId(trackId);
        setIsPlaying(false);
        setPlaybackError(
          translate(languageRef.current, 'playback.errLocalFileUnavailable', {
            title: target.title,
          })
        );
        return;
      }

      ensureAudioAnalyser();
      const mediaEl: HTMLMediaElement | null = target.videoUrl
        ? localVideoElRef.current
        : audioRef.current;
      if (trackId === currentTrack?.id && mediaEl) {
        mediaEl.currentTime = 0;
        shouldAutoPlayLocalRef.current = true;
        mediaEl
          .play()
          .then(() => {
            setIsPlaying(true);
            markPlaybackOutcomeStarted(target.id);
          })
          .catch((err) => {
            setIsPlaying(false);
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              setAutoplayBlocked(true);
              setPlaybackError(
                translate(languageRef.current, 'sync.autoplayBlocked')
              );
            } else {
              setPlaybackError(
                translate(languageRef.current, 'playback.errLocalFileUnavailable', {
                  title: target.title,
                })
              );
            }
          });
        return;
      }
      loadedLocalTrackIdRef.current = null;
      shouldAutoPlayLocalRef.current = true;
      setCurrentTrackId(trackId);
    },
    [
      clearSdkNearEndTimer,
      registerTracks,
      getTrackById,
      ensureAudioAnalyser,
      currentTrack?.id,
      clearAdState,
      markPlaybackOutcomeStarted,
      startSpotifyPlayback,
      playOnConnectDevice,
    ]
  );
  playTrackRef.current = playTrack;

  const playQueueIndex = useCallback(
    (index: number) => {
      const currentQueue = queueRef.current;
      if (index < 0 || index >= currentQueue.length) return;
      const trackId = currentQueue[index];
      const target = getTrackById(trackId);
      if (!target) return;
      if (target.isPlayable === false) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errTrackUnplayable', {
            title: target.title,
          })
        );
        return;
      }
      if (target.sourceType === 'local' && !target.audioUrl && !target.videoUrl) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errLocalFileUnavailable', {
            title: target.title,
          })
        );
        return;
      }
      queueIndexRef.current = index;
      setQueueIndex(index);
      playTrack(trackId, currentQueue, target, index);
    },
    [getTrackById, playTrack]
  );

  const playManualQueueItem = useCallback(
    (uid: string) => {
      const list = manualQueueRef.current;
      const idx = list.findIndex((item) => item.uid === uid);
      if (idx === -1) return;
      const clicked = list[idx];
      const target = getTrackById(clicked.trackId);
      if (!target) return;
      if (target.isPlayable === false) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errTrackUnplayable', {
            title: target.title,
          })
        );
        return;
      }
      if (target.sourceType === 'local' && !target.audioUrl && !target.videoUrl) {
        setPlaybackError(
          translate(languageRef.current, 'playback.errLocalFileUnavailable', {
            title: target.title,
          })
        );
        return;
      }
      if (effectiveSettings.repeatQueue) {
        activeManualUidRef.current = uid;
        setActiveManualUid(uid);
        activeManualIdxFallbackRef.current = idx;
      } else {
        const nextManual = list.filter((item) => item.uid !== uid);
        manualQueueRef.current = nextManual;
        setManualQueue(nextManual);
        activeManualUidRef.current = null;
        setActiveManualUid(null);
        activeManualIdxFallbackRef.current = 0;
      }
      clearSdkNearEndTimer();
      startResolvedTrack(target);
    },
    [
      clearSdkNearEndTimer,
      effectiveSettings.repeatQueue,
      getTrackById,
      startResolvedTrack,
    ]
  );

  const playTrackList = useCallback(
    (
      trackList: Track[],
      startIndex = 0,
      shuffleOrder = false,
      contextLabel?: string | null
    ) => {
      const resolution = resolvePlayTrackListSelection(trackList, startIndex);
      if (!resolution) return;

      const { playableTracks, orderedIds: baseOrderedIds, targetTrack, resolvedIndex } =
        resolution;

      registerTracks(playableTracks);
      let orderedIds = baseOrderedIds;
      if (shuffleOrder) {
        setShuffle(true);
        const copy = [...baseOrderedIds];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        orderedIds = copy;
        const firstTrack =
          playableTracks.find((t) => t.id === orderedIds[0]) || playableTracks[0];
        playTrack(firstTrack.id, orderedIds, firstTrack, 0, contextLabel);
        return;
      }

      playTrack(
        targetTrack.id,
        orderedIds,
        targetTrack,
        resolvedIndex,
        contextLabel
      );
    },
    [registerTracks, playTrack]
  );

  const recordPlaylistPlay = useCallback(
    (playlistId: string, kind: 'local' | 'spotify') => {
      if (!playlistId) return;
      const now = Date.now();
      setPlaylistUsage((prev) => {
        const existing = prev[playlistId];
        const nextMap: Record<string, PlaylistUsageRecord> = {
          ...prev,
          [playlistId]: {
            playlistId,
            kind,
            playCount: (existing?.playCount ?? 0) + 1,
            lastPlayedAt: now,
          },
        };
        if (user) {
          writeUserScopedStorage(user.id, 'playlistUsage', nextMap);
        }
        return nextMap;
      });
      if (user) {
        void fetch('/api/user/playlist-usage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({ playlistId, kind, playedAt: now }),
        }).catch(() => {});
      }
    },
    [user]
  );

  const playPlaylist = useCallback(
    (playlistId: string, startIndex = 0) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl || pl.trackIds.length === 0) return;
      setLastPlaylistContext({ kind: 'local', id: pl.id, title: pl.name });
      recordPlaylistPlay(pl.id, 'local');
      const safeIdx = Math.max(
        0,
        Math.min(startIndex, pl.trackIds.length - 1)
      );
      playTrack(
        pl.trackIds[safeIdx],
        [...pl.trackIds],
        undefined,
        safeIdx,
        pl.name
      );
    },
    [playlists, playTrack, recordPlaylistPlay]
  );

  const prevTrack = useCallback(() => {
    if (adStateRef.current.active && !adStateRef.current.canSkip) {
      return;
    }
    const active = currentTrackRef.current;
    if (!active) return;
    notifyManualMainPlaybackStarted();
    clearSdkNearEndTimer();
    if (playbackTimeRef.current > 3) {
      restoredResumeSeekRef.current = null;
      persistedPlaybackPosRef.current = 0;
      if (active.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.seek(0);
        } else if (spotifyActiveModeRef.current === 'connect') {
          void seekSpotifyRemote(0, selectedConnectDeviceIdRef.current).catch(
            () => {}
          );
        } else if (previewAudioRef.current) {
          previewAudioRef.current.currentTime = 0;
        }
      } else if (active.sourceType === 'podcast') {
        if (podcastAudioRef.current) podcastAudioRef.current.currentTime = 0;
        if (podcastVideoElRef.current) podcastVideoElRef.current.currentTime = 0;
        if (podcastMediaModeRef.current === 'video') {
          podcastExternalControllerRef.current?.seekTo(0);
        }
        persistCurrentPodcastProgressRef.current(false, {
          forceRestart: true,
          overridePosSec: 0,
        });
      } else {
        const mediaEl: HTMLMediaElement | null = active.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) mediaEl.currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }

    if (active.sourceType === 'podcast') {
      persistCurrentPodcastProgressRef.current(false);
    }

    if (
      effectiveSettings.repeatQueue &&
      activeManualUidRef.current &&
      manualQueueRef.current.length > 0
    ) {
      const isTrackPlayable = (trackId: string) => {
        const tr =
          allTracksMapRef.current.get(trackId) ??
          liveRegisteredTracksRef.current.get(trackId);
        return Boolean(
          tr &&
            tr.isPlayable !== false &&
            (tr.sourceType !== 'local' || Boolean(tr.audioUrl || tr.videoUrl))
        );
      };
      const prevManual = computeDualQueuePrevManualStep({
        manualQueue: manualQueueRef.current,
        activeManualUid: activeManualUidRef.current,
        fallbackManualIndex: activeManualIdxFallbackRef.current,
        isTrackPlayable,
      });
      if (prevManual) {
        const prevTarget =
          allTracksMapRef.current.get(prevManual.trackId) ??
          liveRegisteredTracksRef.current.get(prevManual.trackId) ??
          getTrackById(prevManual.trackId);
        if (prevTarget) {
          activeManualUidRef.current = prevManual.uid;
          setActiveManualUid(prevManual.uid);
          activeManualIdxFallbackRef.current = prevManual.index;
          startResolvedTrack(prevTarget);
          return;
        }
      }
    }

    // If the user interrupted playback with a manually queued song, return cleanly to the previous song
    if (playedHistoryRef.current.length > 0) {
      const prevId = playedHistoryRef.current[playedHistoryRef.current.length - 1];
      const prevHistTarget = getTrackById(prevId);
      if (
        prevHistTarget &&
        prevHistTarget.isPlayable !== false &&
        (prevHistTarget.sourceType !== 'local' ||
          Boolean(prevHistTarget.audioUrl || prevHistTarget.videoUrl))
      ) {
        restoredResumeSeekRef.current = null;
        persistedPlaybackPosRef.current = 0;
        activeManualUidRef.current = null;
        setActiveManualUid(null);
        playedHistoryRef.current = playedHistoryRef.current.slice(0, -1);
        const ctxIdx = queueRef.current.indexOf(prevId);
        if (ctxIdx !== -1) {
          queueIndexRef.current = ctxIdx;
          setQueueIndex(ctxIdx);
        }
        verifiedSyncedTrackRef.current = null;
        endedCycleKeyRef.current = null;
        userPausedRef.current = null;
        setPlaybackError(null);
        if (
          spotifyActiveModeRef.current === 'connect' &&
          prevHistTarget.sourceType === 'spotify'
        ) {
          void playOnConnectDevice(
            prevHistTarget,
            selectedConnectDeviceIdRef.current
          );
          return;
        }
        if (prevHistTarget.sourceType === 'spotify') {
          loadedSpotifyTrackIdRef.current = null;
          shouldAutoPlaySpotifyRef.current = true;
          if (prevId === active.id) {
            loadedSpotifyTrackIdRef.current = prevHistTarget.id;
            shouldAutoPlaySpotifyRef.current = false;
            void startSpotifyPlayback(prevHistTarget);
            return;
          }
          setCurrentTrackId(prevId);
          return;
        }
        if (prevHistTarget.sourceType === 'podcast') {
          loadedPodcastTrackIdRef.current = null;
          shouldAutoPlayPodcastRef.current = true;
          setCurrentTrackId(prevId);
          return;
        }
        loadedLocalTrackIdRef.current = null;
        shouldAutoPlayLocalRef.current = true;
        setCurrentTrackId(prevId);
        return;
      }
    }

    const activeQueue = queueRef.current;
    if (activeQueue.length === 0) return;
    const isTrackPlayable = (trackId: string) => {
      const tr =
        allTracksMapRef.current.get(trackId) ??
        liveRegisteredTracksRef.current.get(trackId);
      return Boolean(
        tr &&
          tr.isPlayable !== false &&
          (tr.sourceType !== 'local' || Boolean(tr.audioUrl || tr.videoUrl))
      );
    };
    const prevIdx = computePrevPlayableQueueIndex({
      queue: activeQueue,
      queueIndex: queueIndexRef.current,
      currentTrackId: active.id,
      isTrackPlayable,
    });
    if (prevIdx < 0) return;
    const prevId = activeQueue[prevIdx];
    const prevTarget = getTrackById(prevId);
    if (!prevTarget) return;

    restoredResumeSeekRef.current = null;
    persistedPlaybackPosRef.current = 0;
    verifiedSyncedTrackRef.current = null;
    endedCycleKeyRef.current = null;
    userPausedRef.current = null;
    setPlaybackError(null);
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);

    if (
      spotifyActiveModeRef.current === 'connect' &&
      prevTarget.sourceType === 'spotify'
    ) {
      void playOnConnectDevice(prevTarget, selectedConnectDeviceIdRef.current);
      return;
    }

    if (prevTarget.sourceType === 'spotify') {
      loadedSpotifyTrackIdRef.current = null;
      shouldAutoPlaySpotifyRef.current = true;
      if (prevId === active.id) {
        loadedSpotifyTrackIdRef.current = prevTarget.id;
        shouldAutoPlaySpotifyRef.current = false;
        void startSpotifyPlayback(prevTarget);
        return;
      }
      setCurrentTrackId(prevId);
      return;
    }

    if (prevTarget.sourceType === 'podcast') {
      loadedPodcastTrackIdRef.current = null;
      shouldAutoPlayPodcastRef.current = true;
      if (prevId === active.id && podcastAudioRef.current) {
        podcastAudioRef.current.currentTime = 0;
        podcastAudioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
        return;
      }
      setCurrentTrackId(prevId);
      return;
    }

    loadedLocalTrackIdRef.current = null;
    shouldAutoPlayLocalRef.current = true;
    if (prevId === active.id) {
      const mediaEl: HTMLMediaElement | null = prevTarget.videoUrl
        ? localVideoElRef.current
        : audioRef.current;
      if (mediaEl) {
        mediaEl.currentTime = 0;
        mediaEl
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
      return;
    }
    setCurrentTrackId(prevId);
  }, [
    clearSdkNearEndTimer,
    effectiveSettings.repeatQueue,
    setCurrentTime,
    getTrackById,
    playOnConnectDevice,
    startResolvedTrack,
    startSpotifyPlayback,
  ]);

  const seek = useCallback(
    (seconds: number) => {
      if (adStateRef.current.active && !adStateRef.current.canSeek) return;
      if (!currentTrack) return;
      bumpMainPlaybackEpoch();
      const maxSeekDur = duration > 0 ? duration : currentTrack.duration || 1;
      const clamped = Math.max(0, Math.min(seconds, maxSeekDur));
      const rounded = Number(clamped.toFixed(2));
      clearSdkNearEndTimer();
      persistedPlaybackPosRef.current = rounded;
      setCurrentTime(clamped);
      if (currentTrack.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'none') {
          restoredResumeSeekRef.current =
            rounded > 0.25
              ? { trackId: currentTrack.id, positionSec: rounded }
              : null;
        } else {
          restoredResumeSeekRef.current = null;
        }
        if (spLastStateRef.current.trackId === currentTrack.id) {
          spLastStateRef.current.pos = clamped;
          spLastStateRef.current.maxPos = clamped;
          spLastStateRef.current.nearEndPausedAtMs = null;
          spLastStateRef.current.lastPlayingWallMs = Date.now();
          endedCycleKeyRef.current = null;
        }
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.seek(clamped);
        } else if (spotifyActiveModeRef.current === 'connect') {
          void seekSpotifyRemote(
            Math.round(clamped * 1000),
            selectedConnectDeviceIdRef.current
          ).catch(() => {});
        } else if (previewAudioRef.current) {
          previewAudioRef.current.currentTime = clamped;
        }
      } else if (currentTrack.sourceType === 'podcast') {
        restoredResumeSeekRef.current = null;
        if (podcastAudioRef.current) {
          podcastAudioRef.current.currentTime = clamped;
        }
        if (podcastVideoElRef.current) {
          podcastVideoElRef.current.currentTime = clamped;
        }
        if (podcastMediaModeRef.current === 'video') {
          podcastExternalControllerRef.current?.seekTo(clamped);
        }
        persistCurrentPodcastProgress(false, { overridePosSec: clamped });
      } else {
        restoredResumeSeekRef.current = null;
        const mediaEl: HTMLMediaElement | null = currentTrack.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) mediaEl.currentTime = clamped;
      }
      setQueuePositionCommitTick((t) => t + 1);
      bumpMediaSessionSync();
      emitWsPlaybackUpdate('seek', isPlayingRef.current);
    },
    [
      bumpMediaSessionSync,
      clearSdkNearEndTimer,
      currentTrack,
      duration,
      emitWsPlaybackUpdate,
      persistCurrentPodcastProgress,
    ]
  );

  const playPodcastEpisode = useCallback(
    async (
      episode: PodcastEpisode,
      queueEpisodes?: PodcastEpisode[],
      resumeFromSaved = true,
      options?: { startInVideo?: boolean }
    ) => {
      const targetTrack = episodeToPlayableTrack(episode);
      const list =
        queueEpisodes && queueEpisodes.length > 0
          ? queueEpisodes.map(episodeToPlayableTrack)
          : [targetTrack];
      registerTracks(list, true);

      if (!resumeFromSaved) {
        restoredEpisodeResumeSecRef.current = null;
        if (userRef.current) {
          const now = Date.now();
          setPodcastLibrary((prev) => ({
            ...prev,
            continueListening: prev.continueListening.filter(
              (p) => p.episodeId !== episode.id
            ),
            history: prev.history.map((p) =>
              p.episodeId === episode.id
                ? {
                    ...p,
                    positionSec: 0,
                    completionPct: 0,
                    completed: false,
                    lastPlayedAt: now,
                    updatedAt: now,
                  }
                : p
            ),
          }));
          void saveEpisodeProgressApi({
            episodeId: episode.id,
            podcastId: episode.podcastId,
            podcastTitle: episode.podcastTitle,
            episodeTitle: episode.title,
            artwork: episode.artwork,
            enclosureUrl: episode.enclosureUrl || episode.videoUrl || '',
            feedUrl: episode.feedUrl,
            positionSec: 0,
            durationSec: episode.durationSec || 0,
            completed: false,
            clientUpdatedAt: now,
            forceRestart: true,
          }).catch(() => {});
        }
      } else {
        const savedProg =
          podcastLibraryRef.current.continueListening.find(
            (p) => p.episodeId === episode.id
          ) ??
          podcastLibraryRef.current.history.find(
            (p) => p.episodeId === episode.id
          ) ??
          null;
        const resumeSec =
          savedProg && !savedProg.completed && savedProg.positionSec > 5
            ? savedProg.positionSec
            : 0;
        restoredEpisodeResumeSecRef.current =
          resumeSec > 0
            ? { trackId: targetTrack.id, positionSec: resumeSec }
            : null;
      }

      if (options?.startInVideo) {
        pendingStartInVideoTrackIdRef.current = targetTrack.id;
        podcastMediaModeRef.current = 'video';
        setPodcastMediaModeState('video');
        setPodcastVideoError(null);
        if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
          podcastAudioRef.current.pause();
        }
        void resolveVideoForCurrentPodcast(targetTrack);
      } else if (pendingStartInVideoTrackIdRef.current === targetTrack.id) {
        pendingStartInVideoTrackIdRef.current = null;
      }

      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === targetTrack.id)
      );
      playTrack(
        targetTrack.id,
        list.map((t) => t.id),
        targetTrack,
        idx,
        episode.podcastTitle || episode.publisher || 'Podcast'
      );

      if (options?.startInVideo && currentTrackRef.current?.id === targetTrack.id) {
        setPodcastMediaMode('video');
      }
    },
    [playTrack, registerTracks, resolveVideoForCurrentPodcast, setPodcastMediaMode]
  );

  const skipForwardSec = useCallback(
    (sec = 30) => {
      const cur = playbackTimeRef.current;
      seek(cur + sec);
    },
    [seek]
  );

  const skipBackwardSec = useCallback(
    (sec = 15) => {
      const cur = playbackTimeRef.current;
      seek(Math.max(0, cur - sec));
    },
    [seek]
  );

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'));
  }, []);
  const toggleRepeatQueue = useCallback(() => {
    const nextEnabled = !repeatQueue;
    setSettings((prev) => ({ ...prev, repeatQueue: nextEnabled }));
    if (!nextEnabled && activeManualUidRef.current) {
      const currentList = manualQueueRef.current;
      const activeIdx = currentList.findIndex(
        (item) => item.uid === activeManualUidRef.current
      );
      if (activeIdx >= 0) {
        const remaining = currentList.slice(activeIdx + 1);
        manualQueueRef.current = remaining;
        setManualQueue(remaining);
      }
      activeManualUidRef.current = null;
      setActiveManualUid(null);
      activeManualIdxFallbackRef.current = 0;
    }
    showQueueNotice(
      'info',
      translate(
        languageRef.current,
        nextEnabled ? 'queue.repeatQueueOn' : 'queue.repeatQueueOff'
      )
    );
  }, [repeatQueue, showQueueNotice]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setIsMuted(clamped === 0);
    setSettings((prev) => ({ ...prev, volume: clamped }));
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prevMuted) => {
      const nextMuted = !prevMuted;
      if (!nextMuted && volumeRef.current <= 0.01) {
        setSettings((prev) => ({ ...prev, volume: 0.5 }));
      }
      return nextMuted;
    });
  }, []);

  const playNext = useCallback(
    async (trackId: string, trackObj?: Track): Promise<QueueActionResult> => {
      const lang = languageRef.current;
      if (trackObj) registerTracks([trackObj]);
      const target = trackObj ?? getTrackById(trackId);
      const title = target?.title || 'Track';

      if (target && target.isPlayable === false) {
        const msg = translate(lang, 'queue.addFailedUnavailable', { title });
        showQueueNotice('error', msg);
        return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
      }

      const now = Date.now();
      const last = lastQueueGestureRef.current;
      if (
        last &&
        last.action === 'next' &&
        last.trackId === trackId &&
        now - last.atMs < 350
      ) {
        return { ok: true, addedCount: 0, syncedRemote: false, message: '' };
      }
      lastQueueGestureRef.current = { action: 'next', trackId, atMs: now };

      const entry: ManualQueueItem = {
        uid: `mq-${now}-${++manualQueueUidSeqRef.current}`,
        trackId,
        addedAt: now,
      };
      const nextManual = insertManualPlayNextAfter(
        manualQueueRef.current,
        entry,
        effectiveSettings.repeatQueue ? activeManualUidRef.current : null
      );
      manualQueueRef.current = nextManual;
      setManualQueue(nextManual);

      const msg = translate(lang, 'queue.addedPlayNext', { title });
      showQueueNotice('success', msg);
      return { ok: true, addedCount: 1, syncedRemote: false, message: msg };
    },
    [effectiveSettings.repeatQueue, getTrackById, registerTracks, showQueueNotice]
  );

  const addToQueue = useCallback(
    async (trackId: string, trackObj?: Track): Promise<QueueActionResult> => {
      const lang = languageRef.current;
      if (trackObj) registerTracks([trackObj]);
      const target =
        trackObj ??
        allTracksMapRef.current.get(trackId) ??
        liveRegisteredTracksRef.current.get(trackId) ??
        getTrackById(trackId);
      const title = target?.title || 'Track';

      if (!target) {
        const msg = translate(lang, 'queue.addFailed', { title });
        showQueueNotice('error', msg);
        return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
      }

      if (target.isPlayable === false) {
        const msg = translate(lang, 'queue.addFailedUnavailable', { title });
        showQueueNotice('error', msg);
        return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
      }

      const now = Date.now();
      const last = lastQueueGestureRef.current;
      if (
        last &&
        last.action === 'add' &&
        last.trackId === trackId &&
        now - last.atMs < 350
      ) {
        return { ok: true, addedCount: 0, syncedRemote: false, message: '' };
      }
      lastQueueGestureRef.current = { action: 'add', trackId, atMs: now };

      // When actively playing via Spotify Connect on an external device, sync through Spotify's Queue API first
      if (
        spotifyActiveModeRef.current === 'connect' &&
        target?.sourceType === 'spotify'
      ) {
        if (inflightConnectQueueRef.current) {
          return { ok: false, addedCount: 0, syncedRemote: false, message: '' };
        }
        const uri =
          target.spotifyUri ||
          (target.spotifyId ? `spotify:track:${target.spotifyId}` : '');
        const targetDevice =
          selectedConnectDeviceIdRef.current ??
          spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)
            ?.id ??
          null;
        if (!uri) {
          const msg = translate(lang, 'queue.addFailed', { title });
          showQueueNotice('error', msg);
          return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
        }
        inflightConnectQueueRef.current = true;
        try {
          await enqueueSpotifyPlaybackQueue(uri, targetDevice);
          const entry: ManualQueueItem = {
            uid: `mq-${Date.now()}-${++manualQueueUidSeqRef.current}`,
            trackId,
            addedAt: Date.now(),
            syncedRemote: true,
            remoteDeviceId: targetDevice,
          };
          const nextManual = appendManualQueue(manualQueueRef.current, [entry]);
          manualQueueRef.current = nextManual;
          setManualQueue(nextManual);
          void refreshSpotifyRemoteQueue();
          const msg = translate(lang, 'queue.addedRemoteQueue', { title });
          showQueueNotice('success', msg);
          return { ok: true, addedCount: 1, syncedRemote: true, message: msg };
        } catch (err) {
          const isNoDevice =
            err instanceof SpotifyServiceError && err.status === 404;
          const msg = isNoDevice
            ? translate(lang, 'queue.addFailedNoDevice')
            : err instanceof Error && err.message
              ? err.message
              : translate(lang, 'queue.addFailed', { title });
          showQueueNotice('error', msg);
          return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
        } finally {
          inflightConnectQueueRef.current = false;
        }
      }

      const entry: ManualQueueItem = {
        uid: `mq-${now}-${++manualQueueUidSeqRef.current}`,
        trackId,
        addedAt: now,
      };
      const nextManual = appendManualQueue(manualQueueRef.current, [entry]);
      manualQueueRef.current = nextManual;
      setManualQueue(nextManual);

      const msg = translate(lang, 'queue.addedToQueue', { title });
      showQueueNotice('success', msg);
      return { ok: true, addedCount: 1, syncedRemote: false, message: msg };
    },
    [getTrackById, refreshSpotifyRemoteQueue, registerTracks, showQueueNotice]
  );

  const addTracksToQueue = useCallback(
    async (trackList: Track[]): Promise<QueueActionResult> => {
      const lang = languageRef.current;
      const playable = trackList.filter((t) => t && t.isPlayable !== false);
      if (playable.length === 0) {
        return { ok: false, addedCount: 0, syncedRemote: false, message: '' };
      }
      registerTracks(playable);

      if (spotifyActiveModeRef.current === 'connect') {
        if (inflightConnectQueueRef.current) {
          return { ok: false, addedCount: 0, syncedRemote: false, message: '' };
        }
        const targetDevice =
          selectedConnectDeviceIdRef.current ??
          spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)
            ?.id ??
          null;
        inflightConnectQueueRef.current = true;
        const confirmedEntries: ManualQueueItem[] = [];
        try {
          for (const tr of playable) {
            const uri =
              tr.spotifyUri ||
              (tr.spotifyId ? `spotify:track:${tr.spotifyId}` : '');
            if (!uri) continue;
            await enqueueSpotifyPlaybackQueue(uri, targetDevice);
            confirmedEntries.push({
              uid: `mq-${Date.now()}-${++manualQueueUidSeqRef.current}`,
              trackId: tr.id,
              addedAt: Date.now(),
              syncedRemote: true,
              remoteDeviceId: targetDevice,
            });
          }
          if (confirmedEntries.length > 0) {
            const nextManual = appendManualQueue(
              manualQueueRef.current,
              confirmedEntries
            );
            manualQueueRef.current = nextManual;
            setManualQueue(nextManual);
            void refreshSpotifyRemoteQueue();
            const msg = translate(lang, 'queue.addedBatchToQueue', {
              count: confirmedEntries.length,
            });
            showQueueNotice('success', msg);
            return {
              ok: true,
              addedCount: confirmedEntries.length,
              syncedRemote: true,
              message: msg,
            };
          }
          const msg = translate(lang, 'queue.addFailedNoDevice');
          showQueueNotice('error', msg);
          return { ok: false, addedCount: 0, syncedRemote: false, message: msg };
        } catch (err) {
          if (confirmedEntries.length > 0) {
            const nextManual = appendManualQueue(
              manualQueueRef.current,
              confirmedEntries
            );
            manualQueueRef.current = nextManual;
            setManualQueue(nextManual);
            void refreshSpotifyRemoteQueue();
          }
          const msg =
            err instanceof SpotifyServiceError && err.status === 404
              ? translate(lang, 'queue.addFailedNoDevice')
              : err instanceof Error && err.message
                ? err.message
                : translate(lang, 'queue.addFailed', {
                    title: playable[0].title,
                  });
          showQueueNotice('error', msg);
          return {
            ok: false,
            addedCount: confirmedEntries.length,
            syncedRemote: confirmedEntries.length > 0,
            message: msg,
          };
        } finally {
          inflightConnectQueueRef.current = false;
        }
      }

      const now = Date.now();
      const entries: ManualQueueItem[] = playable.map((tr) => ({
        uid: `mq-${now}-${++manualQueueUidSeqRef.current}`,
        trackId: tr.id,
        addedAt: now,
      }));
      const nextManual = appendManualQueue(manualQueueRef.current, entries);
      manualQueueRef.current = nextManual;
      setManualQueue(nextManual);
      const msg = translate(lang, 'queue.addedBatchToQueue', {
        count: entries.length,
      });
      showQueueNotice('success', msg);
      return {
        ok: true,
        addedCount: entries.length,
        syncedRemote: false,
        message: msg,
      };
    },
    [refreshSpotifyRemoteQueue, registerTracks, showQueueNotice]
  );

  const removeManualQueueItem = useCallback(
    (uid: string): boolean => {
      const removedIdx = manualQueueRef.current.findIndex(
        (item) => item.uid === uid
      );
      const target =
        removedIdx >= 0 ? manualQueueRef.current[removedIdx] : undefined;
      if (!target) return false;
      if (target.syncedRemote) {
        showQueueNotice(
          'info',
          translate(languageRef.current, 'queue.spotifyRemoteCannotRemove')
        );
        return false;
      }
      const nextManual = removeManualQueueByUid(manualQueueRef.current, uid);
      manualQueueRef.current = nextManual;
      setManualQueue(nextManual);
      if (activeManualUidRef.current === uid) {
        activeManualUidRef.current = null;
        setActiveManualUid(null);
        activeManualIdxFallbackRef.current = Math.max(0, removedIdx);
      }
      return true;
    },
    [showQueueNotice]
  );

  const moveManualQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      const current = manualQueueRef.current;
      const moving = current[fromIndex];
      const dest = current[toIndex];
      if (!moving || !dest) return;
      if (moving.syncedRemote || dest.syncedRemote) {
        showQueueNotice(
          'info',
          translate(languageRef.current, 'queue.spotifyRemoteCannotRemove')
        );
        return;
      }
      const nextManual = moveManualQueueEntry(current, fromIndex, toIndex);
      manualQueueRef.current = nextManual;
      setManualQueue(nextManual);
      if (activeManualUidRef.current) {
        const updatedActiveIdx = nextManual.findIndex(
          (item) => item.uid === activeManualUidRef.current
        );
        if (updatedActiveIdx >= 0) {
          activeManualIdxFallbackRef.current = updatedActiveIdx;
        }
      }
    },
    [showQueueNotice]
  );

  const clearManualQueue = useCallback(() => {
    const current = manualQueueRef.current;
    if (current.length === 0) return;
    const remoteKept = current.filter((item) => item.syncedRemote);
    manualQueueRef.current = remoteKept;
    setManualQueue(remoteKept);
    activeManualUidRef.current = null;
    setActiveManualUid(null);
    activeManualIdxFallbackRef.current = 0;
    if (remoteKept.length > 0) {
      showQueueNotice(
        'info',
        translate(languageRef.current, 'queue.spotifyRemoteCannotRemove')
      );
    } else {
      showQueueNotice(
        'info',
        translate(languageRef.current, 'queue.clearedManual')
      );
    }
  }, [showQueueNotice]);

  const removeFromQueue = useCallback(
    (index: number) => {
      const nextState = removeTrackFromQueueAt(
        {
          queue: queueRef.current,
          queueIndex: queueIndexRef.current,
          manualUpNextCount: 0,
        },
        index,
        currentTrackId
      );
      queueRef.current = nextState.queue;
      queueIndexRef.current = nextState.queueIndex;
      setQueue(nextState.queue);
      setQueueIndex(nextState.queueIndex);
    },
    [currentTrackId]
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      const nextState = moveQueueTrack(
        {
          queue: queueRef.current,
          queueIndex: queueIndexRef.current,
          manualUpNextCount: 0,
        },
        fromIndex,
        toIndex,
        currentTrackId
      );
      queueRef.current = nextState.queue;
      queueIndexRef.current = nextState.queueIndex;
      setQueue(nextState.queue);
      setQueueIndex(nextState.queueIndex);
    },
    [currentTrackId]
  );

  const clearUpcomingQueue = useCallback(() => {
    const prev = queueRef.current;
    if (prev.length === 0) return;
    const activeIdx = resolveCurrentQueueIndex(
      prev,
      queueIndexRef.current,
      currentTrackId
    );
    if (activeIdx < 0) {
      queueRef.current = [];
      queueIndexRef.current = -1;
      setQueue([]);
      setQueueIndex(-1);
      return;
    }
    const trimmed = prev.slice(0, activeIdx + 1);
    queueRef.current = trimmed;
    queueIndexRef.current = activeIdx;
    setQueue(trimmed);
    setQueueIndex(activeIdx);
  }, [currentTrackId]);

  const shuffleQueueTracks = useCallback(() => {
    const shuffleSlice = <T,>(items: T[]): T[] => {
      const arr = [...items];
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    };

    const currentManual = manualQueueRef.current;
    if (currentManual.length > 1) {
      const remoteItems = currentManual.filter((m) => m.syncedRemote);
      const localItems = currentManual.filter((m) => !m.syncedRemote);
      if (localItems.length > 1) {
        const nextManual = [...remoteItems, ...shuffleSlice(localItems)];
        manualQueueRef.current = nextManual;
        setManualQueue(nextManual);
      }
    }

    const prevQ = queueRef.current;
    if (prevQ.length > 1) {
      const activeIdx = resolveCurrentQueueIndex(
        prevQ,
        queueIndexRef.current,
        currentTrackId
      );
      if (activeIdx < 0) {
        const shuffledAll = shuffleSlice(prevQ);
        queueRef.current = shuffledAll;
        queueIndexRef.current = -1;
        setQueue(shuffledAll);
        setQueueIndex(-1);
      } else if (activeIdx + 1 < prevQ.length - 1) {
        const head = prevQ.slice(0, activeIdx + 1);
        const upcoming = shuffleSlice(prevQ.slice(activeIdx + 1));
        const nextQ = [...head, ...upcoming];
        queueRef.current = nextQ;
        queueIndexRef.current = activeIdx;
        setQueue(nextQ);
        setQueueIndex(activeIdx);
      }
    }
  }, [currentTrackId]);

  const enqueueOnSpotifyDevice = useCallback(
    async (track: Track) => {
      const spAuth = spotifyStatusRef.current;
      if (!spAuth?.authenticated || normalizeSpotifyTier(spAuth) !== 'premium') {
        return false;
      }
      const uri =
        track.spotifyUri ||
        (track.spotifyId ? `spotify:track:${track.spotifyId}` : '');
      if (!uri) return false;
      const targetDevice =
        selectedConnectDeviceIdRef.current ??
        spotifyDevicesRef.current.find((d) => d.isActive && !d.isRestricted)
          ?.id ??
        spotifySdkRef.current?.getDeviceId() ??
        null;
      try {
        await enqueueSpotifyPlaybackQueue(uri, targetDevice);
        void refreshSpotifyRemoteQueue();
        return true;
      } catch {
        return false;
      }
    },
    [refreshSpotifyRemoteQueue]
  );

  // Lyrics Offset & Manual Overrides
  const setLyricsOffset = useCallback(
    (offsetSec: number) => {
      if (!currentTrack) return;
      const clamped = Math.max(-120, Math.min(180, Number(offsetSec.toFixed(2))));
      setLyricsOverrides((prev) => {
        const existing = prev[currentTrack.id];
        return {
          ...prev,
          [currentTrack.id]: {
            ...existing,
            offsetSec: clamped,
            offsetsByVersion: {
              ...(existing?.offsetsByVersion || {}),
              [activeLyricsVersionKey]: clamped,
            },
          },
        };
      });
    },
    [currentTrack, activeLyricsVersionKey]
  );

  const adjustLyricsOffset = useCallback(
    (deltaSec: number) => {
      if (!currentTrack) return;
      const next = Math.max(
        -120,
        Math.min(180, Number((lyricsOffset + deltaSec).toFixed(2)))
      );
      setLyricsOverrides((prev) => {
        const existing = prev[currentTrack.id];
        return {
          ...prev,
          [currentTrack.id]: {
            ...existing,
            offsetSec: next,
            offsetsByVersion: {
              ...(existing?.offsetsByVersion || {}),
              [activeLyricsVersionKey]: next,
            },
          },
        };
      });
    },
    [currentTrack, lyricsOffset, activeLyricsVersionKey]
  );

  const selectManualLyricsCandidate = useCallback(
    (candidate: LyricsCandidate) => {
      if (!currentTrack) return;
      const verKey = `cand-${candidate.id}`;
      setLyricsOverrides((prev) => {
        const existing = prev[currentTrack.id];
        const savedForVersion = existing?.offsetsByVersion?.[verKey] ?? 0;
        return {
          ...prev,
          [currentTrack.id]: {
            offsetSec: savedForVersion,
            offsetsByVersion: existing?.offsetsByVersion,
            selectedCandidateId: candidate.id,
            synced: candidate.synced,
            lines: candidate.lines,
            plainLyrics: candidate.plainLyrics,
            matchedTrack: candidate.trackName,
            matchedArtist: candidate.artistName,
          },
        };
      });
    },
    [currentTrack]
  );

  const clearManualLyricsSelection = useCallback(() => {
    if (!currentTrack) return;
    verifiedSyncedTrackRef.current = null;
    setLyricsOverrides((prev) => {
      const existing = prev[currentTrack.id];
      if (!existing) return prev;
      return {
        ...prev,
        [currentTrack.id]: {
          offsetSec: existing.offsetSec ?? 0,
        },
      };
    });
  }, [currentTrack]);

  const updateTrackMetadataOverride = useCallback(
    (trackId: string, override: TrackMetadataOverride) => {
      verifiedSyncedTrackRef.current = null;
      setMetadataOverrides((prev) => ({
        ...prev,
        [trackId]: override,
      }));
      setLyricsOverrides((prev) => {
        const existing = prev[trackId];
        if (!existing) return prev;
        return {
          ...prev,
          [trackId]: { offsetSec: existing.offsetSec ?? 0 },
        };
      });
    },
    []
  );

  // Favorites & Library
  const isFavoriteTrack = useCallback(
    (trackId: string) => favorites.includes(trackId),
    [favorites]
  );

  const toggleFavoriteTrack = useCallback(
    (trackId: string, trackObj?: Track) => {
      if (trackObj) registerTracks([trackObj]);
      setFavorites((prev) =>
        prev.includes(trackId)
          ? prev.filter((id) => id !== trackId)
          : [trackId, ...prev]
      );
    },
    [registerTracks]
  );

  const isAlbumSaved = useCallback(
    (albumId: string) => savedAlbums.includes(albumId),
    [savedAlbums]
  );

  const toggleSaveAlbum = useCallback((albumId: string) => {
    setSavedAlbums((prev) =>
      prev.includes(albumId)
        ? prev.filter((id) => id !== albumId)
        : [albumId, ...prev]
    );
  }, []);

  // Playlists CRUD
  const createPlaylist = useCallback(
    (
      name: string,
      description = '',
      initialTrack?: Track | string,
      customArtwork?: string | null
    ): Playlist => {
      let initialTrackId: string | undefined;
      if (typeof initialTrack === 'string') {
        initialTrackId = initialTrack;
      } else if (initialTrack) {
        registerTracks([initialTrack]);
        initialTrackId = initialTrack.id;
      }

      const trimmed = name.trim() || 'Untitled Playlist';
      const now = Date.now();
      const created: Playlist = {
        id: `pl-${now}`,
        name: trimmed,
        description: description.trim(),
        trackIds: initialTrackId ? [initialTrackId] : [],
        createdAt: now,
        updatedAt: now,
        customArtwork: customArtwork || null,
      };
      setPlaylists((prev) => [created, ...prev]);
      setLastPlaylistContext({ kind: 'local', id: created.id, title: created.name });
      return created;
    },
    [registerTracks]
  );

  const updatePlaylistDetails = useCallback(
    (
      playlistId: string,
      patch: {
        name?: string;
        description?: string;
        customArtwork?: string | null;
      }
    ) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name:
                  patch.name !== undefined
                    ? patch.name.trim() || pl.name
                    : pl.name,
                description:
                  patch.description !== undefined
                    ? patch.description.trim()
                    : pl.description,
                customArtwork:
                  patch.customArtwork !== undefined
                    ? patch.customArtwork
                    : pl.customArtwork,
                updatedAt: Date.now(),
              }
            : pl
        )
      );
    },
    []
  );

  const renamePlaylist = useCallback(
    (playlistId: string, name: string, description?: string) => {
      updatePlaylistDetails(playlistId, { name, description });
    },
    [updatePlaylistDetails]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      setLastPlaylistContext((prev) =>
        prev?.kind === 'local' && prev.id === playlistId ? null : prev
      );
      if (selectedPlaylistId === playlistId) {
        setActiveView('library');
        setSelectedPlaylistId(null);
      }
    },
    [selectedPlaylistId]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string, trackObj?: Track) => {
      if (trackObj) registerTracks([trackObj]);
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: [...pl.trackIds, trackId],
                updatedAt: Date.now(),
              }
            : pl
        )
      );
    },
    [registerTracks]
  );

  const addTracksToPlaylist = useCallback(
    (playlistId: string, items: Array<Track | string>): number => {
      const tracksToReg: Track[] = [];
      const ids: string[] = [];
      for (const item of items) {
        if (typeof item === 'string') {
          if (item) ids.push(item);
        } else if (item?.id) {
          tracksToReg.push(item);
          ids.push(item.id);
        }
      }
      if (tracksToReg.length > 0) registerTracks(tracksToReg);
      if (ids.length === 0) return 0;

      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: [...pl.trackIds, ...ids],
                updatedAt: Date.now(),
              }
            : pl
        )
      );
      return ids.length;
    },
    [registerTracks]
  );

  const applyServerPlaylistSync = useCallback(
    (sync: {
      playlists: Playlist[];
      trackCache?: Record<string, Track>;
      stateVersion?: number;
    }) => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (autoSaveRetryTimerRef.current !== null) {
        window.clearTimeout(autoSaveRetryTimerRef.current);
        autoSaveRetryTimerRef.current = null;
      }
      autoSaveRetryAttemptRef.current = 0;

      if (typeof sync.stateVersion === 'number' && Number.isFinite(sync.stateVersion)) {
        serverStateVersionRef.current = Math.max(
          serverStateVersionRef.current,
          sync.stateVersion
        );
      }

      const incomingTrackMap =
        sync.trackCache && typeof sync.trackCache === 'object' ? sync.trackCache : {};
      const incomingTracks = Object.values(incomingTrackMap).filter(
        (tr): tr is Track => Boolean(tr && tr.id)
      );
      if (incomingTracks.length > 0) {
        registerTracks(incomingTracks);
      }
      const mergedTrackMap =
        incomingTracks.length > 0
          ? { ...savedTrackMap, ...incomingTrackMap }
          : savedTrackMap;
      if (incomingTracks.length > 0) {
        setSavedTrackMap(mergedTrackMap);
      }

      const localManualQueue = manualQueue.filter((m) => !m.syncedRemote);
      const playbackQueueSnapshot: PersistedPlaybackQueueState = {
        manualQueue: localManualQueue,
        queue,
        queueIndex,
        activeManualUid,
        activeManualIdxFallback: activeManualIdxFallbackRef.current,
        currentTrackId,
        queueContextLabel,
        playbackPositionSec: currentTrackId
          ? Number(Math.max(0, persistedPlaybackPosRef.current).toFixed(2))
          : 0,
        shuffle,
        repeat,
        lastPlaylistContext,
        isQueueOpen,
        homeSurfaceMode,
      };
      const prunedTracks = pruneTrackMapForPersistence(
        mergedTrackMap,
        favorites,
        sync.playlists
      );
      lastSyncedRestSigRef.current = JSON.stringify({
        favorites,
        savedAlbums,
        playlists: sync.playlists,
        lyricsOverrides,
        metadataOverrides,
        trackCache: prunedTracks,
        playlistSortPrefs,
        playbackQueue: playbackQueueSnapshot,
      });

      setPlaylists(sync.playlists);
    },
    [
      activeManualUid,
      currentTrackId,
      favorites,
      homeSurfaceMode,
      isQueueOpen,
      lastPlaylistContext,
      lyricsOverrides,
      manualQueue,
      metadataOverrides,
      playlistSortPrefs,
      pruneTrackMapForPersistence,
      queue,
      queueContextLabel,
      queueIndex,
      registerTracks,
      repeat,
      savedAlbums,
      savedTrackMap,
      shuffle,
    ]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, index: number) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((_, idx) => idx !== index),
                updatedAt: Date.now(),
              }
            : pl
        )
      );
    },
    []
  );

  const movePlaylistTrack = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= pl.trackIds.length ||
            toIndex >= pl.trackIds.length
          ) {
            return pl;
          }
          const next = [...pl.trackIds];
          const [moved] = next.splice(fromIndex, 1);
          next.splice(toIndex, 0, moved);
          return { ...pl, trackIds: next, updatedAt: Date.now() };
        })
      );
    },
    []
  );

  const registerSettingsGuard = useCallback(
    (
      guard: {
        isDirty: () => boolean;
        save: () => Promise<{ ok: boolean; error?: string }>;
        discard: () => void;
      } | null
    ) => {
      settingsGuardRef.current = guard;
    },
    []
  );

  const requestSettingsExitGuard = useCallback(
    (onProceed: () => void): boolean => {
      if (
        activeView === 'settings' &&
        settingsGuardRef.current?.isDirty()
      ) {
        setUnsavedSaveError(null);
        setPendingUnsavedAction(() => onProceed);
        return true;
      }
      onProceed();
      return false;
    },
    [activeView]
  );

  const resolveUnsavedSettings = useCallback(
    async (action: 'save' | 'discard' | 'cancel') => {
      if (action === 'cancel') {
        setPendingUnsavedAction(null);
        setUnsavedSaveError(null);
        return;
      }
      if (action === 'discard') {
        settingsGuardRef.current?.discard();
        setSettingsDirty(false);
        const proceed = pendingUnsavedAction;
        setPendingUnsavedAction(null);
        setUnsavedSaveError(null);
        proceed?.();
        return;
      }
      // action === 'save'
      setUnsavedSaveBusy(true);
      setUnsavedSaveError(null);
      try {
        const res = settingsGuardRef.current
          ? await settingsGuardRef.current.save()
          : { ok: true };
        if (!res.ok) {
          setUnsavedSaveError(res.error || 'SAVE_FAILED');
          return;
        }
        setSettingsDirty(false);
        const proceed = pendingUnsavedAction;
        setPendingUnsavedAction(null);
        setUnsavedSaveError(null);
        proceed?.();
      } finally {
        setUnsavedSaveBusy(false);
      }
    },
    [pendingUnsavedAction]
  );

  // Navigation
  const performNavigateTo = useCallback(
    (
      view: AppView,
      params?: {
        albumId?: string;
        artistId?: string;
        artistName?: string;
        playlistId?: string;
        podcastId?: string;
        podcastFeedUrl?: string;
        libraryTab?: LibraryTabId;
      }
    ) => {
      if (currentTrackRef.current?.sourceType === 'podcast') {
        persistCurrentPodcastProgressRef.current(false);
      }
      setHistory((prev) => [
        ...prev.slice(-15),
        {
          view: activeView,
          albumId: selectedAlbumId,
          artistId: selectedArtistId,
          artistName: selectedArtistName,
          playlistId: selectedPlaylistId,
          podcastId: selectedPodcastId,
          podcastFeedUrl: selectedPodcastFeedUrl,
        },
      ]);
      setActiveView(view);
      setSelectedAlbumId(params?.albumId ?? null);
      setSelectedArtistId(params?.artistId ?? null);
      setSelectedArtistName(params?.artistName ?? null);
      setSelectedPlaylistId(params?.playlistId ?? null);
      setSelectedPodcastId(params?.podcastId ?? null);
      setSelectedPodcastFeedUrl(params?.podcastFeedUrl ?? null);
      if (view === 'library') {
        if (params?.libraryTab) {
          try {
            window.sessionStorage.removeItem('vybe_library_initial_tab');
          } catch {
            // Ignore
          }
          setLibraryTab(params.libraryTab);
        } else {
          let pendingSessionTab: LibraryTabId | null = null;
          try {
            const rawInitial = window.sessionStorage.getItem('vybe_library_initial_tab');
            if (
              rawInitial === 'playlists' ||
              rawInitial === 'favorites' ||
              rawInitial === 'albums' ||
              rawInitial === 'history' ||
              rawInitial === 'local' ||
              rawInitial === 'podcasts'
            ) {
              pendingSessionTab = rawInitial;
              window.sessionStorage.removeItem('vybe_library_initial_tab');
            }
          } catch {
            // Ignore
          }
          if (pendingSessionTab) {
            setLibraryTab(pendingSessionTab);
          } else if (activeView !== 'library') {
            setLibraryTab('playlists');
          }
        }
      }

      if (view === 'playlist' && params?.playlistId) {
        const isSp = params.playlistId.startsWith('sp-pl-');
        setLastPlaylistContext({
          kind: isSp ? 'spotify' : 'local',
          id: params.playlistId,
        });
      }

      if (view !== 'home' && settings.visualMode !== 'normal') {
        setSettings((prev) => ({ ...prev, visualMode: 'normal' }));
      }
      visualStateRef.current = {
        ...visualStateRef.current,
        activeView: view,
        visualMode: view !== 'home' ? 'normal' : visualStateRef.current.visualMode,
      };
      setAutoHidden(false);
      setManualHidden(false);
    },
    [
      activeView,
      selectedAlbumId,
      selectedArtistId,
      selectedArtistName,
      selectedPlaylistId,
      selectedPodcastId,
      selectedPodcastFeedUrl,
      settings.visualMode,
    ]
  );

  const performNavigateToRef = useRef(performNavigateTo);
  performNavigateToRef.current = performNavigateTo;

  const navigateTo = useCallback(
    (
      view: AppView,
      params?: {
        albumId?: string;
        artistId?: string;
        artistName?: string;
        playlistId?: string;
        podcastId?: string;
        podcastFeedUrl?: string;
        libraryTab?: LibraryTabId;
      }
    ) => {
      if (
        activeView === 'settings' &&
        view !== 'settings' &&
        settingsGuardRef.current?.isDirty()
      ) {
        setUnsavedSaveError(null);
        setPendingUnsavedAction(() => () => performNavigateTo(view, params));
        return;
      }
      performNavigateTo(view, params);
    },
    [activeView, performNavigateTo]
  );

  const performGoBack = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) {
        setActiveView('home');
        setSelectedAlbumId(null);
        setSelectedArtistId(null);
        setSelectedArtistName(null);
        setSelectedPlaylistId(null);
        setSelectedPodcastId(null);
        setSelectedPodcastFeedUrl(null);
        return prev;
      }
      const last = prev[prev.length - 1];
      setActiveView(last.view);
      setSelectedAlbumId(last.albumId);
      setSelectedArtistId(last.artistId);
      setSelectedArtistName(last.artistName);
      setSelectedPlaylistId(last.playlistId);
      setSelectedPodcastId(last.podcastId ?? null);
      setSelectedPodcastFeedUrl(last.podcastFeedUrl ?? null);
      return prev.slice(0, -1);
    });
    setAutoHidden(false);
    setManualHidden(false);
  }, []);

  const goBack = useCallback(() => {
    if (activeView === 'settings' && settingsGuardRef.current?.isDirty()) {
      setUnsavedSaveError(null);
      setPendingUnsavedAction(() => () => performGoBack());
      return;
    }
    performGoBack();
  }, [activeView, performGoBack]);

  // Settings
  const updateSettings = useCallback((patch: Partial<VybeSettings>) => {
    if (patch.language === 'es' || patch.language === 'en') {
      savePreferredLanguage(patch.language);
    }
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      const preset = next.layoutPreset;
      if (
        patch.showClock !== undefined ||
        patch.clockFormat !== undefined ||
        patch.clockOpacity !== undefined
      ) {
        const baseClock =
          next.clockByPreset[preset] ?? createDefaultClockConfig(preset);
        next.clockByPreset = {
          ...next.clockByPreset,
          [preset]: {
            ...baseClock,
            visible: patch.showClock ?? baseClock.visible,
            format: patch.clockFormat ?? baseClock.format,
            opacity: patch.clockOpacity ?? baseClock.opacity,
          },
        };
      }
      if (patch.backgroundIntensity !== undefined) {
        const baseVis = normalizeVisualizerConfig(
          preset,
          next.visualizerByPreset[preset] ?? next.visualizer
        );
        const syncedVis: VisualizerConfig = {
          ...baseVis,
          intensity: patch.backgroundIntensity,
        };
        next.visualizer = syncedVis;
        next.visualizerByPreset = {
          ...next.visualizerByPreset,
          [preset]: syncedVis,
        };
      }
      visualStateRef.current = {
        ...visualStateRef.current,
        visualMode: next.visualMode,
        cinemaSubMode: next.cinemaSubMode ?? 'canvas',
        cinemaShowLyrics: next.cinemaShowLyrics ?? true,
        lyricsHiddenInLyricsMode: Boolean(next.lyricsHiddenInLyricsMode),
        mobileNowPlayingMode: next.mobileNowPlayingMode ?? 'canvas',
        mobileLyricsOverlay: next.mobileLyricsOverlay ?? true,
      };
      return next;
    });
  }, []);

  const setSettingsPreview = useCallback((preview: VybeSettings | null) => {
    setPreviewSettings(preview);
  }, []);

  const replaceSettings = useCallback((next: VybeSettings) => {
    if (next.language === 'es' || next.language === 'en') {
      savePreferredLanguage(next.language);
    }
    setSettings(next);
    setPreviewSettings(null);
  }, []);

  const commitUserSettingsNow = useCallback(
    async (next: VybeSettings): Promise<{ ok: boolean; error?: string }> => {
      const normalizedNext = normalizeVybeSettings(next);

      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      if (userRef.current) {
        const res = await runSerializedAccountSave({
          overrideSettings: normalizedNext,
          forceIfUnsynced: true,
        });
        if (!res.ok) {
          return res;
        }
      }

      replaceSettings(normalizedNext);
      return { ok: true };
    },
    [replaceSettings, runSerializedAccountSave]
  );

  const resetAllSettings = useCallback(() => {
    setPreviewLayoutPreset(null);
    setPreviewSettings(null);
    setSettings((prev) => ({
      ...DEFAULT_SETTINGS,
      language: prev.language,
      reducedMotion: prefersReducedMotionOS(),
      customLayouts: prev.customLayouts,
      activeCustomLayoutId: null,
      vyboTutorialCompleted: prev.vyboTutorialCompleted,
    }));
  }, []);

  const setVisualMode = useCallback(
    (visualMode: VisualMode, patch?: Partial<VybeSettings>) => {
      const applyChange = () => {
        if (visualMode !== 'normal') {
          setActiveView('home');
        }
        setSettings((prev) => {
          const next = {
            ...prev,
            ...(patch ?? {}),
            visualMode,
          };
          visualStateRef.current = {
            ...visualStateRef.current,
            activeView:
              visualMode !== 'normal' ? 'home' : visualStateRef.current.activeView,
            visualMode: next.visualMode,
            cinemaSubMode: next.cinemaSubMode ?? 'canvas',
            cinemaShowLyrics: next.cinemaShowLyrics ?? true,
            lyricsHiddenInLyricsMode: Boolean(next.lyricsHiddenInLyricsMode),
            mobileNowPlayingMode: next.mobileNowPlayingMode ?? 'canvas',
            mobileLyricsOverlay: next.mobileLyricsOverlay ?? true,
          };
          return next;
        });
      };

      if (
        activeView === 'settings' &&
        visualMode !== 'normal' &&
        settingsGuardRef.current?.isDirty()
      ) {
        setUnsavedSaveError(null);
        setPendingUnsavedAction(() => applyChange);
        return;
      }
      applyChange();
    },
    [activeView]
  );

  const openMoodInCinema = useCallback(
    (
      mood: MoodAtmosphereOverride,
      tracksToPlay?: Track[],
      contextLabel?: string
    ) => {
      setActiveMoodAtmosphere(mood);
      if (tracksToPlay && tracksToPlay.length > 0) {
        registerTracks(tracksToPlay, false);
        const ids = tracksToPlay.map((t) => t.id);
        playTrack(
          tracksToPlay[0].id,
          ids,
          tracksToPlay[0],
          0,
          contextLabel || `Mood · ${mood.moodId}`
        );
      }
      setActiveView('home');
      setSettings((prev) => ({ ...prev, visualMode: 'cinema' }));
    },
    [registerTracks, playTrack]
  );

  const setCanvasBackgroundMode = useCallback(
    (canvasBackgroundMode: CanvasBackgroundMode) => {
      setSettings((prev) => ({ ...prev, canvasBackgroundMode }));
    },
    []
  );

  const setBackgroundMode = useCallback((backgroundMode: BackgroundMode) => {
    setSettings((prev) => ({ ...prev, backgroundMode }));
  }, []);

  const setVisibilityMode = useCallback((visibilityMode: VisibilityMode) => {
    setSettings((prev) => ({ ...prev, visibilityMode }));
    setAutoHidden(false);
    setManualHidden(visibilityMode === 'manual-immersive');
  }, []);

  // Modular Layout Presets, Editor & Per-Preset Clock Configuration
  const setIsEditingLayout = useCallback((editing: boolean) => {
    setIsEditingLayoutState(editing);
    if (!editing) {
      setSelectedLayoutModule(null);
    } else {
      setAutoHidden(false);
      setManualHidden(false);
    }
  }, []);

  const effectiveLayoutPreset: LayoutPresetId =
    previewLayoutPreset ?? effectiveSettings.layoutPreset;

  const shouldOverlayQueuePanel = useMemo(
    () => shouldOverlayQueue(effectiveLayoutPreset, responsiveProfile),
    [effectiveLayoutPreset, responsiveProfile]
  );

  useEffect(() => {
    if (!shouldOverlayQueuePanel) {
      setIsCompactQueueOpen(false);
    }
  }, [shouldOverlayQueuePanel]);

  const setLayoutPreset = useCallback((preset: LayoutPresetId) => {
    setSelectedLayoutModule(null);
    setPreviewLayoutPreset(null);
    setCanvasLyricsQueueOverride(null);
    if (preset === 'ultra-minimal') {
      setIsQueueOpen(false);
    }
    setSettings((prev) => {
      const presetClock =
        prev.clockByPreset[preset] ?? createDefaultClockConfig(preset);
      const presetVis = normalizeVisualizerConfig(
        preset,
        prev.visualizerByPreset[preset]
      );
      return {
        ...prev,
        layoutPreset: preset,
        activeCustomLayoutId: null,
        showClock: presetClock.visible,
        clockFormat: presetClock.format,
        clockOpacity: presetClock.opacity,
        visualizer: presetVis,
        backgroundIntensity: presetVis.intensity,
      };
    });
  }, []);

  const applyPreviewLayoutPreset = useCallback(() => {
    if (!previewLayoutPreset) return;
    setLayoutPreset(previewLayoutPreset);
  }, [previewLayoutPreset, setLayoutPreset]);

  const cancelPreviewLayoutPreset = useCallback(() => {
    setPreviewLayoutPreset(null);
  }, []);

  const getModuleGeometry = useCallback(
    (moduleId: LayoutModuleId): PanelGeometry => {
      const preset = effectiveLayoutPreset;
      if (isMobileViewport) {
        const mobileCustom =
          effectiveSettings.mobileLayoutsByPreset?.[preset]?.[moduleId];
        const base =
          mobileCustom ?? getModuleDefaultGeometry(preset, moduleId, true);
        return clampGeometry(moduleId, base, true);
      }
      const custom = effectiveSettings.layoutsByPreset?.[preset]?.[moduleId];
      const base = custom ?? getModuleDefaultGeometry(preset, moduleId, false);
      const clamped = clampGeometry(moduleId, base, false);
      if (effectiveSettings.visualMode === 'canvas-lyrics' && moduleId === 'queue') {
        return computeCanvasLyricsQueueGeometry(clamped, canvasLyricsQueueOverride);
      }
      return clamped;
    },
    [
      effectiveLayoutPreset,
      effectiveSettings.layoutsByPreset,
      effectiveSettings.mobileLayoutsByPreset,
      effectiveSettings.visualMode,
      canvasLyricsQueueOverride,
      isMobileViewport,
    ]
  );

  const updateModuleGeometry = useCallback(
    (moduleId: LayoutModuleId, patch: Partial<PanelGeometry>) => {
      if (
        !isMobileViewport &&
        effectiveSettings.visualMode === 'canvas-lyrics' &&
        moduleId === 'queue'
      ) {
        setCanvasLyricsQueueOverride((prevOverride) => {
          const preset = effectiveLayoutPreset;
          const base =
            effectiveSettings.layoutsByPreset?.[preset]?.queue ??
            getModuleDefaultGeometry(preset, 'queue', false);
          const clampedBase = clampGeometry('queue', base, false);
          return computeCanvasLyricsQueueGeometry(clampedBase, {
            ...(prevOverride ?? {}),
            ...patch,
          });
        });
        return;
      }
      setSettings((prev) => {
        const preset = prev.layoutPreset;
        if (isMobileViewport) {
          const current =
            prev.mobileLayoutsByPreset?.[preset]?.[moduleId] ??
            getModuleDefaultGeometry(preset, moduleId, true);
          const merged = clampGeometry(
            moduleId,
            { ...current, ...patch },
            true
          );
          return {
            ...prev,
            mobileLayoutsByPreset: {
              ...(prev.mobileLayoutsByPreset ?? {}),
              [preset]: {
                ...(prev.mobileLayoutsByPreset?.[preset] ?? {}),
                [moduleId]: merged,
              },
            },
          };
        }
        const current =
          prev.layoutsByPreset?.[preset]?.[moduleId] ??
          getModuleDefaultGeometry(preset, moduleId, false);
        const merged = clampGeometry(moduleId, { ...current, ...patch }, false);
        return {
          ...prev,
          layoutsByPreset: {
            ...prev.layoutsByPreset,
            [preset]: {
              ...(prev.layoutsByPreset?.[preset] ?? {}),
              [moduleId]: merged,
            },
          },
        };
      });
    },
    [
      isMobileViewport,
      effectiveSettings.visualMode,
      effectiveSettings.layoutsByPreset,
      effectiveLayoutPreset,
    ]
  );

  const resetSelectedModule = useCallback(() => {
    if (!selectedLayoutModule) return;
    if (
      !isMobileViewport &&
      effectiveSettings.visualMode === 'canvas-lyrics' &&
      selectedLayoutModule === 'queue'
    ) {
      setCanvasLyricsQueueOverride(null);
      return;
    }
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      if (isMobileViewport) {
        const existingMap = {
          ...(prev.mobileLayoutsByPreset?.[preset] ?? {}),
        };
        delete existingMap[selectedLayoutModule];
        return {
          ...prev,
          mobileLayoutsByPreset: {
            ...(prev.mobileLayoutsByPreset ?? {}),
            [preset]: existingMap,
          },
        };
      }
      const existingMap = { ...(prev.layoutsByPreset?.[preset] ?? {}) };
      delete existingMap[selectedLayoutModule];
      return {
        ...prev,
        layoutsByPreset: {
          ...prev.layoutsByPreset,
          [preset]: existingMap,
        },
      };
    });
  }, [selectedLayoutModule, isMobileViewport, effectiveSettings.visualMode]);

  const resetCurrentLayout = useCallback(() => {
    setSelectedLayoutModule(null);
    setCanvasLyricsQueueOverride(null);
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      if (isMobileViewport) {
        const nextMobileLayouts = { ...(prev.mobileLayoutsByPreset ?? {}) };
        delete nextMobileLayouts[preset];
        return {
          ...prev,
          mobileLayoutsByPreset: nextMobileLayouts,
        };
      }
      const nextLayouts = { ...prev.layoutsByPreset };
      delete nextLayouts[preset];
      return {
        ...prev,
        layoutsByPreset: nextLayouts,
      };
    });
  }, [isMobileViewport]);

  const resetAllLayouts = useCallback(() => {
    setSelectedLayoutModule(null);
    setCanvasLyricsQueueOverride(null);
    setSettings((prev) =>
      isMobileViewport
        ? { ...prev, mobileLayoutsByPreset: {} }
        : { ...prev, layoutsByPreset: {} }
    );
  }, [isMobileViewport]);

  const customLayouts = useMemo(
    () => effectiveSettings.customLayouts ?? [],
    [effectiveSettings.customLayouts]
  );

  const activeCustomLayoutId = effectiveSettings.activeCustomLayoutId ?? null;

  const saveCustomLayout = useCallback(
    async (
      name: string,
      options?: { overwriteId?: string | null; sourceSettings?: VybeSettings }
    ): Promise<{ ok: boolean; layout?: SavedCustomLayout; error?: string }> => {
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) {
        return {
          ok: false,
          error: translate(languageRef.current, 'layout.customNameRequired'),
        };
      }

      const base = normalizeVybeSettings(options?.sourceSettings ?? settings);
      const preset = base.layoutPreset;
      const now = Date.now();
      const existingList = Array.isArray(base.customLayouts)
        ? base.customLayouts
        : [];
      const existingTarget = options?.overwriteId
        ? existingList.find((item) => item.id === options.overwriteId)
        : undefined;

      const layoutEntry: SavedCustomLayout = {
        id:
          existingTarget?.id ??
          `custom-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed,
        basePreset: preset,
        layouts: normalizeModuleGeometryMap(
          base.layoutsByPreset?.[preset] ?? {},
          false
        ),
        mobileLayouts: normalizeModuleGeometryMap(
          base.mobileLayoutsByPreset?.[preset] ?? {},
          true
        ),
        clockConfig: base.clockByPreset?.[preset] ?? {
          ...createDefaultClockConfig(preset),
          visible: base.showClock,
          format: base.clockFormat,
          opacity: base.clockOpacity,
        },
        playbackBarConfig: normalizePlaybackBarConfig(
          preset,
          base.playbackBarByPreset?.[preset]
        ),
        visualizerConfig: normalizeVisualizerConfig(
          preset,
          base.visualizerByPreset?.[preset] ?? base.visualizer
        ),
        snapToGrid: Boolean(base.snapToGrid),
        preventLayoutOverlap: Boolean(base.preventLayoutOverlap),
        createdAt: existingTarget?.createdAt ?? now,
        updatedAt: now,
      };

      const nextCustomLayouts = existingTarget
        ? existingList.map((item) =>
            item.id === existingTarget.id ? layoutEntry : item
          )
        : [layoutEntry, ...existingList].slice(0, 50);

      const nextSettings = normalizeVybeSettings({
        ...base,
        customLayouts: nextCustomLayouts,
        activeCustomLayoutId: layoutEntry.id,
      });

      const res = await commitUserSettingsNow(nextSettings);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      return { ok: true, layout: layoutEntry };
    },
    [settings, commitUserSettingsNow]
  );

  const applyCustomLayout = useCallback(
    async (layoutId: string): Promise<{ ok: boolean; error?: string }> => {
      const target = (settings.customLayouts ?? []).find(
        (item) => item.id === layoutId
      );
      if (!target) {
        return {
          ok: false,
          error: translate(languageRef.current, 'layout.customNotFound'),
        };
      }

      const preset = target.basePreset;
      setSelectedLayoutModule(null);
      setPreviewLayoutPreset(null);
      if (preset === 'ultra-minimal') {
        setIsQueueOpen(false);
      }

      const nextLayoutsByPreset = {
        ...settings.layoutsByPreset,
        [preset]: normalizeModuleGeometryMap(target.layouts, false),
      };
      const nextMobileLayoutsByPreset = target.mobileLayouts
        ? {
            ...(settings.mobileLayoutsByPreset ?? {}),
            [preset]: normalizeModuleGeometryMap(target.mobileLayouts, true),
          }
        : settings.mobileLayoutsByPreset;

      const nextClockByPreset = target.clockConfig
        ? {
            ...settings.clockByPreset,
            [preset]: {
              ...createDefaultClockConfig(preset),
              ...target.clockConfig,
            },
          }
        : settings.clockByPreset;
      const appliedClock =
        nextClockByPreset[preset] ?? createDefaultClockConfig(preset);

      const nextBarByPreset = target.playbackBarConfig
        ? {
            ...settings.playbackBarByPreset,
            [preset]: normalizePlaybackBarConfig(preset, target.playbackBarConfig),
          }
        : settings.playbackBarByPreset;

      const nextVisByPreset = target.visualizerConfig
        ? {
            ...settings.visualizerByPreset,
            [preset]: normalizeVisualizerConfig(preset, target.visualizerConfig),
          }
        : settings.visualizerByPreset;
      const appliedVis = normalizeVisualizerConfig(
        preset,
        nextVisByPreset[preset] ?? settings.visualizer
      );

      const nextSettings = normalizeVybeSettings({
        ...settings,
        layoutPreset: preset,
        activeCustomLayoutId: target.id,
        layoutsByPreset: nextLayoutsByPreset,
        mobileLayoutsByPreset: nextMobileLayoutsByPreset,
        clockByPreset: nextClockByPreset,
        showClock: appliedClock.visible,
        clockFormat: appliedClock.format,
        clockOpacity: appliedClock.opacity,
        playbackBarByPreset: nextBarByPreset,
        visualizerByPreset: nextVisByPreset,
        visualizer: appliedVis,
        backgroundIntensity: appliedVis.intensity,
        snapToGrid:
          typeof target.snapToGrid === 'boolean'
            ? target.snapToGrid
            : settings.snapToGrid,
        preventLayoutOverlap:
          typeof target.preventLayoutOverlap === 'boolean'
            ? target.preventLayoutOverlap
            : settings.preventLayoutOverlap,
      });

      return commitUserSettingsNow(nextSettings);
    },
    [settings, commitUserSettingsNow]
  );

  const renameCustomLayout = useCallback(
    async (
      layoutId: string,
      newName: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = newName.trim().slice(0, 80);
      if (!trimmed) {
        return {
          ok: false,
          error: translate(languageRef.current, 'layout.customNameRequired'),
        };
      }
      const existing = settings.customLayouts ?? [];
      if (!existing.some((item) => item.id === layoutId)) {
        return {
          ok: false,
          error: translate(languageRef.current, 'layout.customNotFound'),
        };
      }
      const nextCustomLayouts = existing.map((item) =>
        item.id === layoutId
          ? { ...item, name: trimmed, updatedAt: Date.now() }
          : item
      );
      const nextSettings = normalizeVybeSettings({
        ...settings,
        customLayouts: nextCustomLayouts,
      });
      return commitUserSettingsNow(nextSettings);
    },
    [settings, commitUserSettingsNow]
  );

  const deleteCustomLayout = useCallback(
    async (layoutId: string): Promise<{ ok: boolean; error?: string }> => {
      const existing = settings.customLayouts ?? [];
      const nextCustomLayouts = existing.filter((item) => item.id !== layoutId);
      const nextSettings = normalizeVybeSettings({
        ...settings,
        customLayouts: nextCustomLayouts,
        activeCustomLayoutId:
          settings.activeCustomLayoutId === layoutId
            ? null
            : settings.activeCustomLayoutId,
      });
      return commitUserSettingsNow(nextSettings);
    },
    [settings, commitUserSettingsNow]
  );

  const activeClockConfig: ClockConfig = useMemo(() => {
    const preset = effectiveLayoutPreset;
    const stored = effectiveSettings.clockByPreset?.[preset];
    if (stored) {
      return stored;
    }
    if (previewLayoutPreset) {
      return createDefaultClockConfig(preset);
    }
    return {
      ...createDefaultClockConfig(preset),
      visible: effectiveSettings.showClock,
      format: effectiveSettings.clockFormat,
      opacity: effectiveSettings.clockOpacity,
    };
  }, [
    effectiveLayoutPreset,
    previewLayoutPreset,
    effectiveSettings.clockByPreset,
    effectiveSettings.showClock,
    effectiveSettings.clockFormat,
    effectiveSettings.clockOpacity,
  ]);

  const updateClockConfig = useCallback((patch: Partial<ClockConfig>) => {
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      const current =
        prev.clockByPreset?.[preset] ??
        ({
          ...createDefaultClockConfig(preset),
          visible: prev.showClock,
          format: prev.clockFormat,
          opacity: prev.clockOpacity,
        } satisfies ClockConfig);
      const nextClock: ClockConfig = {
        ...current,
        ...patch,
      };
      return {
        ...prev,
        showClock: nextClock.visible,
        clockFormat: nextClock.format,
        clockOpacity: nextClock.opacity,
        clockByPreset: {
          ...prev.clockByPreset,
          [preset]: nextClock,
        },
      };
    });
  }, []);

  const resetClockForPreset = useCallback(() => {
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      const nextClocks = { ...prev.clockByPreset };
      delete nextClocks[preset];
      const nextLayouts = { ...prev.layoutsByPreset };
      if (nextLayouts[preset]) {
        const modMap = { ...nextLayouts[preset] };
        delete modMap.clock;
        nextLayouts[preset] = modMap;
      }
      const freshClock = createDefaultClockConfig(preset);
      return {
        ...prev,
        showClock: freshClock.visible,
        clockFormat: freshClock.format,
        clockOpacity: freshClock.opacity,
        clockByPreset: nextClocks,
        layoutsByPreset: nextLayouts,
      };
    });
  }, []);

  const activePlaybackBarConfig: PlaybackBarConfig = useMemo(() => {
    const preset = effectiveLayoutPreset;
    const stored = effectiveSettings.playbackBarByPreset?.[preset];
    if (stored) {
      return normalizePlaybackBarConfig(preset, stored);
    }
    return createDefaultPlaybackBarConfig(preset);
  }, [effectiveLayoutPreset, effectiveSettings.playbackBarByPreset]);

  const updatePlaybackBarConfig = useCallback(
    (patch: Partial<PlaybackBarConfig>) => {
      setSettings((prev) => {
        const preset = prev.layoutPreset;
        const current = normalizePlaybackBarConfig(
          preset,
          prev.playbackBarByPreset?.[preset]
        );
        const nextBar = normalizePlaybackBarConfig(preset, {
          ...current,
          ...patch,
        });

        // Keep controls panel width/height in sync with customized bar size
        const nextLayouts = { ...prev.layoutsByPreset };
        if (patch.widthPct !== undefined || patch.heightPx !== undefined) {
          const curControls =
            nextLayouts[preset]?.controls ??
            getModuleDefaultGeometry(preset, 'controls');
          const nextControls = clampGeometry('controls', {
            ...curControls,
            wPct:
              patch.widthPct !== undefined ? nextBar.widthPct : curControls.wPct,
            hPct:
              patch.heightPx !== undefined
                ? Math.max(6.8, Math.min(13.5, (nextBar.heightPx + 14) / 8))
                : curControls.hPct,
          });
          nextLayouts[preset] = {
            ...(nextLayouts[preset] ?? {}),
            controls: nextControls,
          };
        }

        return {
          ...prev,
          playbackBarByPreset: {
            ...prev.playbackBarByPreset,
            [preset]: nextBar,
          },
          layoutsByPreset: nextLayouts,
        };
      });
    },
    []
  );

  const resetPlaybackBarForPreset = useCallback(() => {
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      const nextBars = { ...prev.playbackBarByPreset };
      delete nextBars[preset];
      const nextLayouts = { ...prev.layoutsByPreset };
      if (nextLayouts[preset]) {
        const modMap = { ...nextLayouts[preset] };
        delete modMap.controls;
        nextLayouts[preset] = modMap;
      }
      return {
        ...prev,
        playbackBarByPreset: nextBars,
        layoutsByPreset: nextLayouts,
      };
    });
  }, []);

  const activeVisualizerConfig: VisualizerConfig = useMemo(() => {
    const preset = effectiveLayoutPreset;
    const stored = effectiveSettings.visualizerByPreset?.[preset];
    if (stored) {
      return normalizeVisualizerConfig(preset, stored);
    }
    if (previewLayoutPreset) {
      return createDefaultVisualizerConfig(preset);
    }
    return normalizeVisualizerConfig(preset, effectiveSettings.visualizer);
  }, [
    effectiveLayoutPreset,
    previewLayoutPreset,
    effectiveSettings.visualizerByPreset,
    effectiveSettings.visualizer,
  ]);

  const updateVisualizerConfig = useCallback(
    (patch: Partial<VisualizerConfig>) => {
      setSettings((prev) => {
        const preset = prev.layoutPreset;
        const current = normalizeVisualizerConfig(
          preset,
          prev.visualizerByPreset?.[preset] ?? prev.visualizer
        );
        const nextVis = normalizeVisualizerConfig(preset, {
          ...current,
          ...patch,
        });
        return {
          ...prev,
          visualizer: nextVis,
          visualizerByPreset: {
            ...prev.visualizerByPreset,
            [preset]: nextVis,
          },
          backgroundIntensity: nextVis.intensity,
        };
      });
    },
    []
  );

  const resetVisualizerForPreset = useCallback(() => {
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      const nextMap = { ...prev.visualizerByPreset };
      delete nextMap[preset];
      const freshVis = createDefaultVisualizerConfig(preset);
      return {
        ...prev,
        visualizer: freshVis,
        visualizerByPreset: nextMap,
        backgroundIntensity: freshVis.intensity,
      };
    });
  }, []);

  const updateVideoWindow = useCallback((patch: Partial<VideoWindowState>) => {
    setSettings((prev) => ({
      ...prev,
      videoWindow: clampVideoWindow({
        ...prev.videoWindow,
        ...patch,
      }),
    }));
  }, []);

  const resetVideoWindow = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      videoWindow: clampVideoWindow({
        ...DEFAULT_VIDEO_WINDOW,
        hidden: false,
      }),
    }));
  }, []);

  const toggleVideoWindowHidden = useCallback((explicitHidden?: boolean) => {
    setSettings((prev) => {
      const nextHidden =
        explicitHidden !== undefined
          ? explicitHidden
          : !prev.videoWindow.hidden;
      return {
        ...prev,
        videoWindow: {
          ...prev.videoWindow,
          hidden: nextHidden,
          minimized: nextHidden ? prev.videoWindow.minimized : false,
        },
      };
    });
  }, []);

  const toggleVideoWindowMinimized = useCallback((explicitMin?: boolean) => {
    setSettings((prev) => ({
      ...prev,
      videoWindow: clampVideoWindow({
        ...prev.videoWindow,
        minimized:
          explicitMin !== undefined ? explicitMin : !prev.videoWindow.minimized,
      }),
    }));
  }, []);

  const autoHideDelayMs =
    effectiveSettings.visibilityMode === 'auto-3s'
      ? 3000
      : effectiveSettings.visibilityMode === 'auto-5s'
        ? 5000
        : effectiveSettings.visibilityMode === 'auto-10s'
          ? 10000
          : effectiveSettings.visibilityMode === 'auto-15s'
            ? 15000
            : effectiveSettings.visualMode === 'cinema' &&
                !isMobileViewport &&
                (effectiveSettings.cinemaAutoHideDesktop ?? true)
              ? 4500
              : 0;

  const hasBlockingOverlay = Boolean(
    authModalOpen ||
      accountModalOpen ||
      pendingUnsavedAction ||
      pendingLocalMigration
  );

  const manualHideTimestampRef = useRef<number>(0);
  const lastAutoWakeTimestampRef = useRef<number>(0);
  const autoHiddenRef = useRef<boolean>(false);
  autoHiddenRef.current = autoHidden;

  // Immersive auto-hide and manual UI hiding only operate inside supported immersive player views
  // (home stage/visual modes or mobile fullscreen Now Playing). Never hide while browsing
  // Library, Playlists, Search, Artist profiles, Album details, Favorites, Discover, Feed, or Settings.
  const isImmersivePlayerView = Boolean(
    (activeView === 'home' &&
      (effectiveSettings.visualMode !== 'normal' ||
        homeSurfaceMode === 'stage')) ||
      (isMobileViewport && isMobileNowPlayingOpen)
  );

  // Immediately exit any hidden state whenever navigating away from an immersive player view,
  // switching modes, opening a playlist, or opening/closing overlays.
  useEffect(() => {
    if (!isImmersivePlayerView || isEditingLayout || hasBlockingOverlay) {
      setAutoHidden(false);
      setManualHidden(false);
    }
  }, [isImmersivePlayerView, isEditingLayout, hasBlockingOverlay]);

  useEffect(() => {
    setAutoHidden(false);
    setManualHidden(false);
  }, [
    activeView,
    homeSurfaceMode,
    selectedPlaylistId,
    isMobileNowPlayingOpen,
    effectiveSettings.visualMode,
    effectiveSettings.mobileNowPlayingMode,
  ]);

  useEffect(() => {
    if (
      autoHideDelayMs === 0 ||
      !isImmersivePlayerView ||
      isEditingLayout ||
      hasBlockingOverlay
    ) {
      setAutoHidden(false);
      return;
    }

    let timeoutId: number | null = null;
    let draggingSlider = false;

    const isInputFocused = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (el as HTMLElement).isContentEditable
      );
    };

    const isSuspended = () => {
      if (menuInteracting || draggingSlider || isInputFocused()) {
        return true;
      }
      if (typeof document !== 'undefined') {
        const blockingEl = document.querySelector(
          '[role="dialog"]:not([data-allow-immersive="true"]), [aria-modal="true"]:not([data-allow-immersive="true"]), [data-portal-menu="true"], [data-immersive-suspend="true"], [data-queue-interacting="true"]'
        );
        if (blockingEl) return true;
      }
      return false;
    };

    const scheduleHide = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (isSuspended()) {
        setAutoHidden(false);
        return;
      }
      timeoutId = window.setTimeout(() => {
        if (!isSuspended()) {
          setAutoHidden(true);
        } else {
          scheduleHide();
        }
      }, autoHideDelayMs);
    };

    const handlePointerMove = () => {
      if (performance.now() - manualHideTimestampRef.current < 450) {
        return;
      }
      if (autoHiddenRef.current) {
        lastAutoWakeTimestampRef.current = performance.now();
      }
      setAutoHidden(false);
      scheduleHide();
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input[type="range"], [role="slider"], [data-seek-bar="true"]'
        )
      ) {
        draggingSlider = true;
      }
      if (autoHiddenRef.current) {
        lastAutoWakeTimestampRef.current = performance.now();
      }
      setAutoHidden(false);
      scheduleHide();
    };

    const handlePointerUp = () => {
      if (draggingSlider) {
        draggingSlider = false;
      }
      scheduleHide();
    };

    const handleActivity = () => {
      if (autoHiddenRef.current) {
        lastAutoWakeTimestampRef.current = performance.now();
      }
      setAutoHidden(false);
      scheduleHide();
    };

    const handleFocusChange = () => {
      scheduleHide();
    };

    scheduleHide();

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('wheel', handleActivity, { passive: true });
    window.addEventListener('focusin', handleFocusChange);
    window.addEventListener('focusout', handleFocusChange);

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('wheel', handleActivity);
      window.removeEventListener('focusin', handleFocusChange);
      window.removeEventListener('focusout', handleFocusChange);
    };
  }, [
    autoHideDelayMs,
    isImmersivePlayerView,
    menuInteracting,
    isEditingLayout,
    hasBlockingOverlay,
  ]);

  const revealControls = useCallback(() => {
    lastAutoWakeTimestampRef.current = performance.now();
    setAutoHidden(false);
    setManualHidden(false);
  }, []);

  const hideControlsManually = useCallback(() => {
    if (!isImmersivePlayerView || isEditingLayout || hasBlockingOverlay) return;
    // Prevent a tap that just woke the auto-hidden UI on pointerdown from immediately re-hiding on click.
    if (performance.now() - lastAutoWakeTimestampRef.current < 450) return;
    manualHideTimestampRef.current = performance.now();
    if (autoHideDelayMs > 0) {
      setAutoHidden(true);
    } else {
      setManualHidden(true);
    }
  }, [autoHideDelayMs, isImmersivePlayerView, isEditingLayout, hasBlockingOverlay]);

  const isUiHidden =
    !isImmersivePlayerView || isEditingLayout || hasBlockingOverlay
      ? false
      : autoHideDelayMs > 0
        ? autoHidden
        : manualHidden;

  const toggleUiHidden = useCallback(() => {
    if (!isImmersivePlayerView || isEditingLayout || hasBlockingOverlay) {
      revealControls();
      return;
    }
    if (isUiHidden) {
      revealControls();
    } else {
      hideControlsManually();
    }
  }, [
    isImmersivePlayerView,
    isEditingLayout,
    hasBlockingOverlay,
    isUiHidden,
    revealControls,
    hideControlsManually,
  ]);

  const scheduleViewportResizeDispatch = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncFullscreen = () => {
      const nativeActive = getFullscreenElement(document) !== null;
      setIsNativeFullscreen(nativeActive);
      if (!nativeActive) {
        setIsTheaterFullscreen(false);
      }
      scheduleViewportResizeDispatch();
    };

    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, [scheduleViewportResizeDispatch]);

  const isFullscreenActive = isNativeFullscreen || isTheaterFullscreen;
  const supportsImmersiveFullscreen = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return supportsNativeFullscreen(document, document.documentElement);
  }, []);

  const enterImmersiveFullscreen = useCallback(async (): Promise<boolean> => {
    if (!isImmersivePlayerView || isEditingLayout) return false;
    revealControls();
    if (typeof document !== 'undefined') {
      const enteredNative = await requestImmersiveNativeFullscreen(
        document.documentElement,
        document
      );
      if (enteredNative) {
        setIsNativeFullscreen(getFullscreenElement(document) !== null);
        setIsTheaterFullscreen(false);
        scheduleViewportResizeDispatch();
        return true;
      }
    }
    setIsTheaterFullscreen(true);
    scheduleViewportResizeDispatch();
    return true;
  }, [
    isImmersivePlayerView,
    isEditingLayout,
    revealControls,
    scheduleViewportResizeDispatch,
  ]);

  const exitImmersiveFullscreen = useCallback(async (): Promise<void> => {
    setIsTheaterFullscreen(false);
    if (typeof document !== 'undefined' && getFullscreenElement(document)) {
      await exitNativeFullscreen(document);
      setIsNativeFullscreen(getFullscreenElement(document) !== null);
    }
    revealControls();
    scheduleViewportResizeDispatch();
  }, [revealControls, scheduleViewportResizeDispatch]);

  const toggleImmersiveFullscreen = useCallback(async (): Promise<void> => {
    if (isFullscreenActive) {
      await exitImmersiveFullscreen();
    } else {
      await enterImmersiveFullscreen();
    }
  }, [isFullscreenActive, exitImmersiveFullscreen, enterImmersiveFullscreen]);

  useEffect(() => {
    if (
      shouldAutoExitFullscreen({
        isFullscreenActive,
        isImmersivePlayerView,
        isEditingLayout,
      })
    ) {
      void exitImmersiveFullscreen();
    }
  }, [
    isFullscreenActive,
    isImmersivePlayerView,
    isEditingLayout,
    exitImmersiveFullscreen,
  ]);

  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);

  const openLocalTrackEditor = useCallback((track: Track | null) => {
    setEditingLocalTrack(track);
  }, []);

  const syncUpdatedServerLocalTrack = useCallback((nextTrack: Track) => {
    const normalized: Track = {
      ...nextTrack,
      isPlayable: nextTrack.isPlayable !== false && nextTrack.mediaAvailable !== false,
    };
    liveRegisteredTracksRef.current.set(normalized.id, normalized);
    setServerLocalTracks((prev) => {
      const idx = prev.findIndex((t) => t.id === normalized.id);
      if (idx === -1) return [normalized, ...prev];
      const next = [...prev];
      next[idx] = normalized;
      return next;
    });
    setSavedTrackMap((prev) => {
      if (!prev[normalized.id]) return prev;
      return { ...prev, [normalized.id]: normalized };
    });
    setEditingLocalTrack((prev) =>
      prev?.id === normalized.id ? normalized : prev
    );
  }, []);

  const refreshLocalTracks = useCallback(async (): Promise<Track[]> => {
    setLocalTracksLoading(true);
    try {
      const res = await fetch('/api/local-tracks', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = (await res.json()) as LocalTracksLibraryResponse;
      const list: Track[] = Array.isArray(data.tracks)
        ? data.tracks.map((tr) => ({
            ...tr,
            isPlayable: tr.isPlayable !== false && tr.mediaAvailable !== false,
          }))
        : [];
      for (const tr of list) {
        liveRegisteredTracksRef.current.set(tr.id, tr);
      }
      setServerLocalTracks(list);
      setLocalLibraryQuota({
        usedBytes: Number(data.usedBytes || 0),
        quotaBytes: Number(data.quotaBytes || 250 * 1024 * 1024),
        maxFileBytes: Number(data.maxFileBytes || 30 * 1024 * 1024),
        storage: data.storage || null,
      });
      return list;
    } catch {
      return [];
    } finally {
      setLocalTracksLoading(false);
    }
  }, []);
  refreshLocalTracksRef.current = refreshLocalTracks;

  const uploadLocalAudioTrack = useCallback(
    (
      file: File,
      onProgress?: (pct: number) => void,
      abortSignal?: AbortSignal,
      options?: { replaceTrackId?: string }
    ): Promise<{
      ok: boolean;
      track?: Track;
      duplicate?: boolean;
      repaired?: boolean;
      errorCode?: string;
      missingEnvVars?: string[];
      error?: string;
    }> => {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        let settled = false;
        const finish = (res: {
          ok: boolean;
          track?: Track;
          duplicate?: boolean;
          repaired?: boolean;
          errorCode?: string;
          missingEnvVars?: string[];
          error?: string;
        }) => {
          if (settled) return;
          settled = true;
          abortSignal?.removeEventListener('abort', onAbort);
          resolve(res);
        };
        const onAbort = () => {
          try {
            xhr.abort();
          } catch {
            // Ignore abort failure
          }
          finish({ ok: false, errorCode: 'ABORTED', error: 'Upload cancelled.' });
        };

        if (abortSignal?.aborted) {
          finish({ ok: false, errorCode: 'ABORTED', error: 'Upload cancelled.' });
          return;
        }
        abortSignal?.addEventListener('abort', onAbort);

        xhr.open('POST', '/api/local-tracks');
        xhr.withCredentials = true;
        xhr.setRequestHeader('Content-Type', file.type || 'audio/mpeg');
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
        if (file.type) {
          xhr.setRequestHeader('X-File-Mime', file.type);
        }
        if (options?.replaceTrackId) {
          xhr.setRequestHeader('X-Replace-Track-Id', options.replaceTrackId);
        }

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress?.(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };

        xhr.onload = () => {
          onProgress?.(100);
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              track?: Track;
              duplicate?: boolean;
              repaired?: boolean;
              error?: string;
              missingEnvVars?: string[];
              usedBytes?: number;
              quotaBytes?: number;
              maxFileBytes?: number;
              storage?: LocalStorageDiagnostics;
              message?: string;
            };
            if (parsed.storage) {
              setLocalLibraryQuota((prev) => ({
                usedBytes:
                  typeof parsed.usedBytes === 'number' ? parsed.usedBytes : prev.usedBytes,
                quotaBytes: parsed.quotaBytes ?? prev.quotaBytes,
                maxFileBytes: parsed.maxFileBytes ?? prev.maxFileBytes,
                storage: parsed.storage ?? prev.storage,
              }));
            }
            if (xhr.status >= 200 && xhr.status < 300 && parsed.track) {
              const normalized: Track = {
                ...parsed.track,
                isPlayable:
                  parsed.track.isPlayable !== false &&
                  parsed.track.mediaAvailable !== false,
              };
              syncUpdatedServerLocalTrack(normalized);
              setLocalLibraryQuota((prev) => ({
                usedBytes:
                  typeof parsed.usedBytes === 'number'
                    ? parsed.usedBytes
                    : prev.usedBytes + Number(normalized.fileSizeBytes || 0),
                quotaBytes: parsed.quotaBytes ?? prev.quotaBytes,
                maxFileBytes: parsed.maxFileBytes ?? prev.maxFileBytes,
                storage: parsed.storage ?? prev.storage,
              }));
              finish({
                ok: true,
                track: normalized,
                duplicate: Boolean(parsed.duplicate),
                repaired: Boolean(parsed.repaired),
              });
              return;
            }
            const missingList = Array.isArray(parsed.missingEnvVars)
              ? parsed.missingEnvVars
              : undefined;
            const errMsg =
              parsed.error === 'CLOUD_STORAGE_NOT_CONFIGURED'
                ? translate(
                    languageRef.current,
                    'localLib.errCloudStorageNotConfigured',
                    {
                      vars:
                        missingList && missingList.length > 0
                          ? missingList.join(', ')
                          : 'S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, S3_ENDPOINT, S3_REGION',
                    }
                  )
                : parsed.message || `Upload failed (${xhr.status})`;
            finish({
              ok: false,
              errorCode: parsed.error,
              missingEnvVars: missingList,
              error: errMsg,
            });
          } catch {
            finish({
              ok: false,
              error: `Upload failed (${xhr.status})`,
            });
          }
        };

        xhr.onerror = () => {
          finish({ ok: false, error: 'Network error while uploading audio file.' });
        };
        xhr.onabort = () => {
          finish({ ok: false, errorCode: 'ABORTED', error: 'Upload cancelled.' });
        };

        xhr.send(file);
      });
    },
    [syncUpdatedServerLocalTrack]
  );

  const loadLocalMediaFile = useCallback(
    (file: File) => {
      const isVideoFile =
        file.type.startsWith('video/') ||
        /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name);

      if (!isVideoFile) {
        if (!userRef.current) {
          showQueueNotice(
            'info',
            translate(languageRef.current, 'localLib.signInToUploadNotice')
          );
          setAuthModalOpen('login');
          return;
        }
        setPlaybackError(null);
        showQueueNotice(
          'info',
          translate(languageRef.current, 'localLib.uploadingTrackNotice', {
            name: file.name,
          })
        );
        void uploadLocalAudioTrack(file).then((res) => {
          if (res.ok && res.track) {
            if (res.repaired) {
              showQueueNotice(
                'success',
                translate(languageRef.current, 'localLib.repairedNotice', {
                  title: res.track.title,
                })
              );
            } else if (res.duplicate) {
              showQueueNotice(
                'info',
                translate(languageRef.current, 'localLib.duplicateNotice', {
                  title: res.track.title,
                })
              );
            } else {
              showQueueNotice(
                'success',
                translate(languageRef.current, 'localLib.uploadedPlayNotice', {
                  title: res.track.title,
                })
              );
            }
            playTrack(res.track.id, undefined, res.track, undefined, 'Local Library');
          } else {
            const msg =
              res.error || translate(languageRef.current, 'localLib.uploadFailed');
            setPlaybackError(msg);
            showQueueNotice('error', msg);
          }
        });
        return;
      }

      const url = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const parts = cleanName.split(/\s+[-–—]\s+/);
      const artistName = parts.length >= 2 ? parts[0].trim() : 'Local Video';
      const title =
        parts.length >= 2 ? parts.slice(1).join(' - ').trim() : cleanName;
      const trackId = `local-${Date.now()}`;
      const localTrack: Track = {
        id: trackId,
        sourceType: 'local',
        mediaKind: 'video',
        videoUrl: url,
        title: title || 'Local Video',
        artistId: 'art-local',
        artistName: artistName || 'Local File',
        albumId: 'local-session',
        albumTitle: 'Authorized HTML5 Video',
        trackNumber: 1,
        duration: 180,
        artwork: '',
        genre: 'HTML5 Video',
        sourceLabel: 'Local HTML5 Video',
        lyrics: null,
      };
      setTransientLocalTracks((prev) => [localTrack, ...prev]);
      ensureAudioAnalyser();
      shouldAutoPlayLocalRef.current = true;
      setPlaybackError(null);
      setSettings((prev) => ({ ...prev, backgroundMode: 'video' }));
      const nextLocalQ = [trackId, ...queueRef.current];
      queueRef.current = nextLocalQ;
      queueIndexRef.current = 0;
      setQueue(nextLocalQ);
      setQueueIndex(0);
      setCurrentTrackId(trackId);
    },
    [ensureAudioAnalyser, playTrack, showQueueNotice, uploadLocalAudioTrack]
  );

  const updateLocalTrackMetadata = useCallback(
    async (
      trackId: string,
      patch: {
        title?: string;
        artistName?: string;
        albumTitle?: string;
        releaseYear?: number | null;
        trackNumber?: number | null;
        genre?: string;
        notes?: string;
        spotifyArtistId?: string | null;
        spotifyArtistName?: string | null;
        spotifyArtistImageUrl?: string | null;
      }
    ): Promise<{ ok: boolean; track?: Track; error?: string }> => {
      try {
        const res = await fetch(
          `/api/local-tracks/${encodeURIComponent(trackId)}`,
          {
            method: 'PATCH',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify(patch),
          }
        );
        const data = (await res.json()) as {
          track?: Track;
          message?: string;
        };
        if (!res.ok || !data.track) {
          return {
            ok: false,
            error: data.message || `Failed to save metadata (${res.status})`,
          };
        }
        setMetadataOverrides((prev) => {
          if (!prev[trackId]) return prev;
          const next = { ...prev };
          delete next[trackId];
          return next;
        });
        syncUpdatedServerLocalTrack(data.track);
        return { ok: true, track: data.track };
      } catch {
        return { ok: false, error: 'Network error while saving track metadata.' };
      }
    },
    [syncUpdatedServerLocalTrack]
  );

  const uploadLocalTrackArtwork = useCallback(
    async (
      trackId: string,
      blob: Blob
    ): Promise<{ ok: boolean; track?: Track; error?: string }> => {
      try {
        const res = await fetch(
          `/api/local-tracks/${encodeURIComponent(trackId)}/artwork`,
          {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': blob.type || 'image/webp',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: blob,
          }
        );
        const data = (await res.json()) as {
          track?: Track;
          error?: string;
          missingEnvVars?: string[];
          message?: string;
        };
        if (!res.ok || !data.track) {
          const msg =
            data.error === 'CLOUD_STORAGE_NOT_CONFIGURED'
              ? translate(languageRef.current, 'localLib.errCloudStorageNotConfigured', {
                  vars:
                    Array.isArray(data.missingEnvVars) && data.missingEnvVars.length > 0
                      ? data.missingEnvVars.join(', ')
                      : 'S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, S3_ENDPOINT, S3_REGION',
                })
              : data.message || `Artwork upload failed (${res.status})`;
          return {
            ok: false,
            error: msg,
          };
        }
        syncUpdatedServerLocalTrack(data.track);
        return { ok: true, track: data.track };
      } catch {
        return { ok: false, error: 'Network error while uploading cover artwork.' };
      }
    },
    [syncUpdatedServerLocalTrack]
  );

  const deleteLocalTrackArtwork = useCallback(
    async (
      trackId: string
    ): Promise<{ ok: boolean; track?: Track; error?: string }> => {
      try {
        const res = await fetch(
          `/api/local-tracks/${encodeURIComponent(trackId)}/artwork`,
          {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          }
        );
        const data = (await res.json()) as {
          track?: Track;
          message?: string;
        };
        if (!res.ok || !data.track) {
          return {
            ok: false,
            error: data.message || `Failed to remove artwork (${res.status})`,
          };
        }
        syncUpdatedServerLocalTrack(data.track);
        return { ok: true, track: data.track };
      } catch {
        return { ok: false, error: 'Network error while removing artwork.' };
      }
    },
    [syncUpdatedServerLocalTrack]
  );

  const deleteLocalTrack = useCallback(
    async (trackId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(
          `/api/local-tracks/${encodeURIComponent(trackId)}`,
          {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          usedBytes?: number;
          quotaBytes?: number;
          storage?: LocalStorageDiagnostics;
          message?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: data.message || `Delete failed (${res.status})`,
          };
        }
        setServerLocalTracks((prev) => prev.filter((t) => t.id !== trackId));
        setTransientLocalTracks((prev) => prev.filter((t) => t.id !== trackId));
        liveRegisteredTracksRef.current.delete(trackId);
        setSavedTrackMap((prev) => {
          if (!prev[trackId]) return prev;
          const next = { ...prev };
          delete next[trackId];
          return next;
        });
        setFavorites((prev) => prev.filter((id) => id !== trackId));
        setPlaylists((prev) =>
          prev.map((pl) =>
            pl.trackIds.includes(trackId)
              ? {
                  ...pl,
                  trackIds: pl.trackIds.filter((id) => id !== trackId),
                  updatedAt: Date.now(),
                }
              : pl
          )
        );
        setEditingLocalTrack((prev) => (prev?.id === trackId ? null : prev));
        setLocalLibraryQuota((prev) => ({
          ...prev,
          usedBytes:
            typeof data.usedBytes === 'number' ? data.usedBytes : prev.usedBytes,
          quotaBytes: data.quotaBytes ?? prev.quotaBytes,
          storage: data.storage ?? prev.storage,
        }));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while deleting local track.' };
      }
    },
    []
  );

  void DEFAULT_LAYOUT_GEOMETRIES;

  const dismissPendingRecoveryKey = useCallback(() => {
    setPendingRecoveryKey(null);
  }, []);

  const mapAuthServerError = (
    code: string | undefined,
    fallbackMsg: string | undefined,
    defaultKey: Parameters<typeof translate>[1]
  ) => {
    const lang = languageRef.current;
    switch (code) {
      case 'RATE_LIMITED':
        return translate(lang, 'auth.errRateLimited');
      case 'INVALID_EMAIL':
        return translate(lang, 'auth.errInvalidEmail');
      case 'INVALID_PASSWORD':
        return translate(lang, 'auth.errInvalidPassword');
      case 'EMAIL_EXISTS':
        return translate(lang, 'auth.errEmailExists');
      case 'INVALID_CREDENTIALS':
        return translate(lang, 'auth.errInvalidCredentials');
      case 'INVALID_RESET_TOKEN':
        return translate(lang, 'auth.errInvalidResetToken');
      case 'INVALID_RECOVERY_KEY':
        return translate(lang, 'auth.errInvalidRecoveryKey');
      case 'MISSING_RECOVERY_PROOF':
        return translate(lang, 'auth.errMissingRecoveryProof');
      case 'USER_NOT_FOUND':
        return translate(lang, 'auth.errUserNotFound');
      case 'AUTH_REQUIRED':
        return translate(lang, 'auth.errAuthRequired');
      case 'FORBIDDEN_ORIGIN':
        return translate(lang, 'auth.errForbiddenOrigin');
      default:
        return fallbackMsg || translate(lang, defaultKey);
    }
  };

  const login = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: VybeUserProfile;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(data.error, data.message, 'auth.errLoginGeneric'),
          };
        }
        resetClientSessionState(true);
        await hydrateUserAccount(data.user);
        setAuthModalOpen(null);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errLoginNetwork'),
        };
      }
    },
    [hydrateUserAccount, resetClientSessionState]
  );

  const dismissPendingGoogleLink = useCallback(() => {
    setPendingGoogleLink(null);
  }, []);

  const redeemGoogleClaimCode = useCallback(
    async (
      claimCode: string,
      linkPassword?: string
    ): Promise<{
      ok: boolean;
      error?: string;
      needsPasswordLink?: boolean;
      linkEmail?: string;
      claimCode?: string;
    }> => {
      try {
        const res = await fetch('/api/auth/google/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({
            claimCode,
            ...(linkPassword ? { linkPassword } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: VybeUserProfile;
          needsPasswordLink?: boolean;
          email?: string;
          claimCode?: string;
          error?: string;
          message?: string;
        };

        if (res.ok && data.needsPasswordLink && data.claimCode) {
          setPendingGoogleLink({
            email: data.email || '',
            claimCode: data.claimCode,
          });
          return {
            ok: false,
            needsPasswordLink: true,
            linkEmail: data.email || '',
            claimCode: data.claimCode,
          };
        }

        if (!res.ok || !data.authenticated || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errGoogleGeneric'
            ),
          };
        }

        setPendingGoogleLink(null);
        resetClientSessionState(true);
        await hydrateUserAccount(data.user);
        setAuthModalOpen(null);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errGoogleGeneric'),
        };
      }
    },
    [hydrateUserAccount, resetClientSessionState]
  );

  const completeGoogleAccountLink = useCallback(
    async (
      claimCode: string,
      password: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await redeemGoogleClaimCode(claimCode, password);
      return { ok: res.ok, error: res.error };
    },
    [redeemGoogleClaimCode]
  );

  const loginWithGoogle = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    needsPasswordLink?: boolean;
    linkEmail?: string;
    claimCode?: string;
  }> => {
    try {
      const openerOrigin = window.location.origin;
      const startRes = await fetch(
        `/api/auth/google/start?openerOrigin=${encodeURIComponent(openerOrigin)}`,
        {
          credentials: 'include',
          cache: 'no-store',
        }
      );
      const startData = (await startRes.json().catch(() => ({}))) as {
        url?: string;
        state?: string;
        pollSecret?: string;
        callbackOrigin?: string | null;
        openerOrigin?: string;
        error?: string;
        message?: string;
      };

      if (!startRes.ok || !startData.url || !startData.state || !startData.pollSecret) {
        if (startData.error === 'GOOGLE_OAUTH_NOT_CONFIGURED') {
          return {
            ok: false,
            error: translate(languageRef.current, 'auth.errGoogleNotConfigured'),
          };
        }
        return {
          ok: false,
          error: mapAuthServerError(
            startData.error,
            startData.message,
            'auth.errGoogleGeneric'
          ),
        };
      }

      const uaLower = window.navigator.userAgent.toLowerCase();
      const isIosDevice =
        /iphone|ipad|ipod/.test(uaLower) ||
        (window.navigator.platform === 'MacIntel' &&
          window.navigator.maxTouchPoints > 1);
      const isStandalonePwa =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        (window.navigator as { standalone?: boolean }).standalone === true;

      if (isStandalonePwa && isIosDevice) {
        window.location.assign(startData.url);
        return { ok: true };
      }

      const width = 500;
      const height = 660;
      const left = Math.max(
        0,
        Math.round((window.screenX || 0) + (window.outerWidth - width) / 2)
      );
      const top = Math.max(
        0,
        Math.round((window.screenY || 0) + (window.outerHeight - height) / 2)
      );
      const popup = window.open(
        startData.url,
        'vybe_google_oauth',
        `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no`
      );

      if (!popup) {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errGooglePopupBlocked'),
        };
      }

      const allowedOrigins = new Set<string>([
        window.location.origin,
        'https://vybe-music-player.ai.studio',
      ]);
      if (startData.callbackOrigin) {
        allowedOrigins.add(startData.callbackOrigin);
      }
      if (startData.openerOrigin) {
        allowedOrigins.add(startData.openerOrigin);
      }

      const authOutcome = await new Promise<
        | { kind: 'claim'; claimCode: string }
        | { kind: 'error'; message: string }
        | { kind: 'cancelled' }
      >((resolve) => {
        let settled = false;
        let pollInFlight = false;

        const finish = (
          result:
            | { kind: 'claim'; claimCode: string }
            | { kind: 'error'; message: string }
            | { kind: 'cancelled' }
        ) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          window.clearInterval(closedPoll);
          window.removeEventListener('message', onMsg);
          document.removeEventListener('visibilitychange', onVisible);
          resolve(result);
        };

        const checkPoll = async (isPostClose: boolean): Promise<void> => {
          if (settled || pollInFlight) return;
          pollInFlight = true;
          try {
            const pollRes = await fetch('/api/auth/google/poll', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
              },
              credentials: 'include',
              body: JSON.stringify({
                state: startData.state,
                pollSecret: startData.pollSecret,
              }),
            });
            if (!pollRes.ok) {
              if (isPostClose) finish({ kind: 'cancelled' });
              return;
            }
            const pollBody = (await pollRes.json().catch(() => ({}))) as {
              status?: string;
              claimCode?: string;
              message?: string;
            };
            if (
              (pollBody.status === 'ready' ||
                pollBody.status === 'link_required') &&
              pollBody.claimCode
            ) {
              finish({ kind: 'claim', claimCode: pollBody.claimCode });
              return;
            }
            if (pollBody.status === 'error') {
              finish({
                kind: 'error',
                message:
                  pollBody.message ||
                  translate(languageRef.current, 'auth.errGoogleGeneric'),
              });
              return;
            }
            if (isPostClose) {
              finish({ kind: 'cancelled' });
            }
          } catch {
            if (isPostClose) {
              finish({ kind: 'cancelled' });
            }
          } finally {
            pollInFlight = false;
          }
        };

        const onMsg = (event: MessageEvent) => {
          if (settled) return;
          if (!allowedOrigins.has(event.origin)) return;
          const msg = event.data as
            | {
                type?: string;
                state?: string;
                claimCode?: string;
                message?: string;
              }
            | undefined;
          if (!msg || typeof msg !== 'object') return;
          if (msg.state && msg.state !== startData.state) return;

          if (msg.type === 'VYBE_GOOGLE_AUTH_SUCCESS' && msg.claimCode) {
            finish({ kind: 'claim', claimCode: msg.claimCode });
          } else if (msg.type === 'VYBE_GOOGLE_AUTH_ERROR') {
            finish({
              kind: 'error',
              message:
                msg.message ||
                translate(languageRef.current, 'auth.errGoogleGeneric'),
            });
          }
        };

        const onVisible = () => {
          if (document.visibilityState === 'visible' && !settled) {
            void checkPoll(false);
          }
        };

        window.addEventListener('message', onMsg);
        document.addEventListener('visibilitychange', onVisible);

        const timeout = window.setTimeout(() => {
          finish({
            kind: 'error',
            message: translate(languageRef.current, 'auth.errGoogleGeneric'),
          });
        }, 180_000);

        const closedPoll = window.setInterval(() => {
          if (settled) return;
          try {
            if (popup.closed) {
              window.clearInterval(closedPoll);
              window.setTimeout(() => {
                if (!settled) {
                  void checkPoll(true);
                }
              }, 350);
            }
          } catch {
            // Ignore cross-origin COOP closed check failures
          }
        }, 450);
      });

      if (authOutcome.kind === 'cancelled') {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errGoogleCancelled'),
        };
      }
      if (authOutcome.kind === 'error') {
        return {
          ok: false,
          error: authOutcome.message,
        };
      }

      return await redeemGoogleClaimCode(authOutcome.claimCode);
    } catch {
      return {
        ok: false,
        error: translate(languageRef.current, 'auth.errGoogleGeneric'),
      };
    }
  }, [redeemGoogleClaimCode]);

  const register = useCallback(
    async (
      displayName: string,
      email: string,
      password: string
    ): Promise<{ ok: boolean; recoveryKey?: string; error?: string }> => {
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ displayName, email, password }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: VybeUserProfile;
          recoveryKey?: string;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errRegisterGeneric'
            ),
          };
        }
        resetClientSessionState(true);
        await hydrateUserAccount(data.user);
        if (data.recoveryKey) {
          setPendingRecoveryKey(data.recoveryKey);
        } else {
          setAuthModalOpen(null);
        }
        return { ok: true, recoveryKey: data.recoveryKey };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errRegisterNetwork'),
        };
      }
    },
    [hydrateUserAccount, resetClientSessionState]
  );

  const logout = useCallback(async () => {
    try {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (autoSaveRetryTimerRef.current !== null) {
        window.clearTimeout(autoSaveRetryTimerRef.current);
        autoSaveRetryTimerRef.current = null;
      }
      if (
        userRef.current &&
        hydratedUserIdRef.current === userRef.current.id &&
        accountHydrationStatusRef.current === 'READY'
      ) {
        await flushUserDataNow();
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore network errors during logout cleanup
    }
    hydratedUserIdRef.current = null;
    accountHydrationStatusRef.current = 'UNAUTHENTICATED';
    setAccountHydrationStatus('UNAUTHENTICATED');
    setAccountHydrationError(null);
    setAccountSaveStatus('idle');
    setAccountSaveError(null);
    syncUserPayloadRef.current = null;
    lastSyncedSettingsJsonRef.current = null;
    lastSyncedRestSigRef.current = null;
    serverStateVersionRef.current = 0;
    restoredResumeSeekRef.current = null;
    persistedPlaybackPosRef.current = 0;
    setSpotifyClientCacheScope(null, null);
    await clearAllPersistentCache();
    resetClientSessionState(true);
    setAccountModalOpen(false);
    setPendingRecoveryKey(null);
    setPendingGoogleLink(null);
    setUser(null);
  }, [flushUserDataNow, resetClientSessionState]);

  const forgotPassword = useCallback(async (email: string) => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        emailConfigured?: boolean;
        canResetWithRecoveryKey?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          error: mapAuthServerError(data.error, data.message, 'auth.errForgotGeneric'),
        };
      }
      return {
        ok: true,
        emailConfigured: Boolean(data.emailConfigured),
        canResetWithRecoveryKey: Boolean(data.canResetWithRecoveryKey),
        message: data.message,
      };
    } catch {
      return {
        ok: false,
        error: translate(languageRef.current, 'auth.errForgotNetwork'),
      };
    }
  }, []);

  const resetPassword = useCallback(
    async (params: {
      email?: string;
      recoveryKey?: string;
      resetToken?: string;
      newPassword: string;
    }) => {
      try {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(params),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          user?: VybeUserProfile;
          recoveryKey?: string;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errResetGeneric'
            ),
          };
        }
        resetClientSessionState(true);
        await hydrateUserAccount(data.user);
        if (data.recoveryKey) {
          setPendingRecoveryKey(data.recoveryKey);
        } else {
          setAuthModalOpen(null);
        }
        return { ok: true, recoveryKey: data.recoveryKey };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errResetNetwork'),
        };
      }
    },
    [hydrateUserAccount, resetClientSessionState]
  );

  const updateProfile = useCallback(
    async (patch: {
      displayName?: string;
      email?: string;
      avatarColor?: string;
      currentPassword?: string;
      newPassword?: string;
      regenerateRecoveryKey?: boolean;
    }) => {
      try {
        const res = await fetch('/api/account/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(patch),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: VybeUserProfile;
          recoveryKey?: string;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errProfileGeneric'
            ),
          };
        }
        setUser(data.user);
        return { ok: true, recoveryKey: data.recoveryKey };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errProfileNetwork'),
        };
      }
    },
    []
  );

  const uploadAvatar = useCallback(
    async (blob: Blob): Promise<{ ok: boolean; error?: string }> => {
      try {
        const mime =
          blob.type === 'image/png' || blob.type === 'image/webp'
            ? blob.type
            : 'image/jpeg';
        const res = await fetch('/api/account/avatar', {
          method: 'PUT',
          headers: { 'Content-Type': mime },
          credentials: 'include',
          body: blob,
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: VybeUserProfile;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errProfileGeneric'
            ),
          };
        }
        setUser(data.user);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errProfileNetwork'),
        };
      }
    },
    []
  );

  const deleteAvatar = useCallback(
    async (): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/account/avatar', {
          method: 'DELETE',
          credentials: 'include',
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: VybeUserProfile;
          error?: string;
          message?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errProfileGeneric'
            ),
          };
        }
        setUser(data.user);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errProfileNetwork'),
        };
      }
    },
    []
  );

  const switchSpotifyAccount = useCallback(async (): Promise<{
    ok: boolean;
    cancelled?: boolean;
    message: string;
  }> => {
    const res = await startSpotifyAuthPopup({ switchAccount: true });
    if (!res.ok) {
      return res;
    }

    // Reset active Spotify SDK player & Spotify-sourced playback cleanly before loading new account
    clearSdkNearEndTimer();
    try {
      if (spotifySdkRef.current) {
        spotifySdkRef.current.destroy();
        spotifySdkRef.current = null;
      }
    } catch {
      // Ignore cleanup error
    }
    setSpotifySdkStatus('idle');

    if (
      currentTrackRef.current?.sourceType === 'spotify' &&
      previewAudioRef.current
    ) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
    }
    if (currentTrackRef.current?.sourceType === 'spotify') {
      setIsPlaying(false);
    }

    setSpotifyModeSynced('none');
    loadedSpotifyTrackIdRef.current = null;
    pendingSpotifyTargetRef.current = null;
    endedCycleKeyRef.current = null;
    autoSkipBurstRef.current = { count: 0, windowStartMs: 0 };
    setSelectedConnectDeviceId(null);
    setSpotifyDevices([]);
    setSpotifyRemoteQueue([]);
    setArtistReleases([]);

    await refreshSpotifyStatus();

    const latestStatus = await fetchSpotifyStatusStrict();
    if (
      latestStatus?.authenticated &&
      normalizeSpotifyTier(latestStatus) === 'premium'
    ) {
      const compat = await refreshSpotifyCompatibility();
      if (compat.drmSupported) {
        const sdk = ensureSpotifySdkController();
        const gain = toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        );
        void sdk.init(gain).catch(() => {});
      }
    }

    return res;
  }, [
    clearSdkNearEndTimer,
    ensureSpotifySdkController,
    refreshSpotifyCompatibility,
    refreshSpotifyStatus,
  ]);

  // Proactive background token keep-alive & inactivity/sleep wake recovery for Spotify
  useEffect(() => {
    if (!user || !spotifyStatus?.authenticated) return;

    let cancelled = false;
    const recoverSpotifyAfterWake = async () => {
      if (cancelled) return;
      const elapsed = Date.now() - lastSpotifyStatusSyncAtRef.current;
      const sdkErr = spotifySdkRef.current?.getStatus() === 'error';
      if (elapsed < 90_000 && !sdkErr) return;

      await refreshSpotifyStatus();
      if (cancelled) return;

      const latest = await fetchSpotifyStatusStrict();
      if (
        latest?.authenticated &&
        normalizeSpotifyTier(latest) === 'premium' &&
        spotifySdkRef.current?.getStatus() === 'error'
      ) {
        try {
          spotifySdkRef.current.destroy();
        } catch {
          // Ignore
        }
        spotifySdkRef.current = null;
        const sdk = ensureSpotifySdkController();
        const gain = toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        );
        void sdk.init(gain).catch(() => {});
      }
    };

    const expiresAt = spotifyStatus.expiresAt || Date.now() + 3600_000;
    const delayMs = Math.max(
      60_000,
      Math.min(25 * 60_000, expiresAt - Date.now() - 120_000)
    );

    const proactiveTimer = window.setTimeout(() => {
      if (!cancelled) {
        void refreshSpotifyStatus();
      }
    }, delayMs);

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void recoverSpotifyAfterWake();
      }
    };
    const onOnline = () => {
      void recoverSpotifyAfterWake();
    };

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.clearTimeout(proactiveTimer);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('online', onOnline);
    };
  }, [
    user,
    spotifyStatus?.authenticated,
    spotifyStatus?.expiresAt,
    ensureSpotifySdkController,
    refreshSpotifyStatus,
  ]);

  const exportAccountData = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/account/export', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const jsonText = await res.text();
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vybe-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  }, []);

  const deleteAccount = useCallback(
    async (
      password: string,
      confirmEmail?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const deletingUserId = user?.id;
      try {
        const res = await fetch('/api/account', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            password,
            ...(confirmEmail ? { confirmEmail } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: mapAuthServerError(
              data.error,
              data.message,
              'auth.errDeleteGeneric'
            ),
          };
        }
        syncUserPayloadRef.current = null;
        if (deletingUserId) {
          try {
            const prefix = `vybe_u_${deletingUserId}_`;
            for (const key of Object.keys(localStorage)) {
              if (key.startsWith(prefix)) localStorage.removeItem(key);
            }
            localStorage.removeItem(`vybe_mig_done_${deletingUserId}`);
          } catch {
            // Ignore
          }
        }
        await clearAllPersistentCache();
        resetClientSessionState(true);
        setAccountModalOpen(false);
        setUser(null);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: translate(languageRef.current, 'auth.errDeleteNetwork'),
        };
      }
    },
    [resetClientSessionState, user?.id]
  );

  const importLocalDataToAccount = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    const bundle = readLegacyMigrationBundle();
    if (!bundle) {
      setPendingLocalMigration(null);
      return false;
    }
    try {
      const res = await fetch('/api/user/data/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...bundle.payload,
          includeSettings: bundle.summary.hasCustomSettings,
        }),
      });
      if (!res.ok) return false;
      const merged = (await res.json()) as UserAccountDataPayload;
      if (typeof merged.stateVersion === 'number') {
        serverStateVersionRef.current = Math.max(
          serverStateVersionRef.current,
          merged.stateVersion
        );
      }
      if (merged.settings) {
        setSettings(normalizeVybeSettings(merged.settings));
      }
      if (Array.isArray(merged.favorites)) setFavorites(merged.favorites);
      if (Array.isArray(merged.savedAlbums)) setSavedAlbums(merged.savedAlbums);
      if (Array.isArray(merged.playlists)) setPlaylists(merged.playlists);
      if (merged.lyricsOverrides) setLyricsOverrides(merged.lyricsOverrides);
      if (merged.metadataOverrides) setMetadataOverrides(merged.metadataOverrides);
      if (merged.trackCache) setSavedTrackMap(merged.trackCache);
      try {
        localStorage.setItem('vybe_mig_imported_global', '1');
        localStorage.setItem(`vybe_mig_done_${user.id}`, '1');
      } catch {
        // Ignore
      }
      setPendingLocalMigration(null);
      showQueueNotice(
        'success',
        translate(languageRef.current, 'migration.done')
      );
      return true;
    } catch {
      return false;
    }
  }, [showQueueNotice, user]);

  const dismissLocalMigration = useCallback(() => {
    if (user) {
      try {
        localStorage.setItem(`vybe_mig_done_${user.id}`, '1');
      } catch {
        // Ignore
      }
    }
    setPendingLocalMigration(null);
  }, [user]);

  const getCurrentPlaybackTimeForMedia = useCallback(
    () => playbackTimeRef.current,
    []
  );

  const mediaPlaybackMode: PlaybackSourceMode = !currentTrack
    ? 'none'
    : currentTrack.sourceType === 'local'
      ? 'local'
      : currentTrack.sourceType === 'podcast'
        ? podcastMediaMode === 'video'
          ? podcastExternalBackend === 'youtube'
            ? 'podcast-youtube'
            : 'podcast-video'
          : 'podcast-audio'
        : spotifyActiveModeState;

  useMobileMediaSession({
    enabled: Boolean(user),
    isMobileViewport,
    currentTrack,
    fallbackArtwork: currentAlbum?.artwork || null,
    spotifyDisallows:
      currentTrack?.sourceType === 'spotify' ? spotifyDisallows : null,
    adState,
    isPlaying,
    duration,
    playbackRate: currentTrack?.sourceType === 'podcast' ? podcastPlaybackSpeed : 1,
    playbackMode: mediaPlaybackMode,
    mediaSyncTick: mediaSessionSyncTick,
    getCurrentTime: getCurrentPlaybackTimeForMedia,
    subscribePlaybackTiming,
    onPlay: resumePlayback,
    onPause: pausePlayback,
    onNextTrack: nextTrack,
    onPrevTrack: prevTrack,
    onSeek: seek,
  });

  // Dynamically match Android / mobile status-bar theme-color to the active screen & artwork palette
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (!meta) return;

    if (!isMobileDeviceContext(isMobileViewport)) {
      if (meta.content !== '#040509') {
        meta.content = '#040509';
      }
      return;
    }

    const nextThemeColor = computeMobileStatusBarThemeColor({
      isAuthenticated: Boolean(user),
      hasTrack: Boolean(currentTrack),
      activePalette,
      isCanvasVideoActive: isCanvasVideoCoveringStage,
    });
    if (meta.content !== nextThemeColor) {
      meta.content = nextThemeColor;
    }
  }, [
    isMobileViewport,
    user,
    currentTrack,
    activePalette,
    isCanvasVideoCoveringStage,
  ]);

  const getPlaylistSortPreference = useCallback(
    (playlistId?: string | null): PlaylistSortPreference => {
      if (!playlistId) return DEFAULT_PLAYLIST_SORT;
      const saved = playlistSortPrefs[playlistId];
      if (saved) {
        return {
          field: saved.field,
          direction: saved.direction,
        };
      }
      return DEFAULT_PLAYLIST_SORT;
    },
    [playlistSortPrefs]
  );

  const setPlaylistSortPreference = useCallback(
    (playlistId: string, pref: PlaylistSortPreference) => {
      if (!playlistId) return;
      savePlaylistSortPreference(playlistId, pref);
      setPlaylistSortPrefs((prev) => {
        const next: PlaylistSortPrefsMap = {
          ...prev,
          [playlistId]: { field: pref.field, direction: pref.direction },
        };
        if (userRef.current) {
          writeUserScopedStorage(userRef.current.id, 'playlistSortPrefs', next);
        }
        return next;
      });
    },
    []
  );

  const playbackOwnership: PlaybackOwnershipState = useMemo(
    () => ({
      deviceId: deviceIdentity.deviceId,
      deviceLabel: deviceIdentity.deviceLabel,
      platform: deviceIdentity.platform,
      ownerDeviceId: playbackOwnershipMeta.ownerDeviceId,
      ownerDeviceLabel: playbackOwnershipMeta.ownerDeviceLabel,
      ownerPlatform: playbackOwnershipMeta.ownerPlatform,
      isOwnerHere:
        !playbackOwnershipMeta.ownerDeviceId ||
        playbackOwnershipMeta.ownerDeviceId === deviceIdentity.deviceId,
      hasOtherActiveOwner: Boolean(
        playbackOwnershipMeta.ownerDeviceId &&
          playbackOwnershipMeta.ownerDeviceId !== deviceIdentity.deviceId
      ),
      remoteIsPlaying: playbackOwnershipMeta.remoteIsPlaying,
      canTransferPlayback: Boolean(
        currentTrack &&
          (currentTrack.sourceType === 'local'
            ? currentTrack.audioUrl || currentTrack.videoUrl
            : spotifyStatus?.authenticated)
      ),
      connectedDevices: connectedPlaybackDevices,
      wsConnected: wsPlaybackConnected,
      syncVersion: playbackOwnershipMeta.syncVersion,
    }),
    [
      connectedPlaybackDevices,
      currentTrack,
      deviceIdentity,
      playbackOwnershipMeta,
      spotifyStatus?.authenticated,
      wsPlaybackConnected,
    ]
  );

  const devicePlaybackState: DevicePlaybackState = useMemo(
    () => ({
      deviceId: deviceIdentity.deviceId,
      deviceLabel: deviceIdentity.deviceLabel,
      platform: deviceIdentity.platform,
      isPlayingLocally: isPlaying,
      audioOutputMode:
        spotifyActiveModeState === 'sdk'
          ? 'spotify-sdk'
          : spotifyActiveModeState === 'connect'
            ? 'spotify-connect'
            : spotifyActiveModeState === 'preview'
              ? 'spotify-preview'
              : currentTrack?.sourceType === 'local'
                ? 'local'
                : 'none',
      autoplayBlocked,
      deviceError: playbackError,
    }),
    [
      autoplayBlocked,
      currentTrack?.sourceType,
      deviceIdentity,
      isPlaying,
      playbackError,
      spotifyActiveModeState,
    ]
  );

  const getMainPlaybackCurrentState =
    useCallback((): MainPlaybackCurrentState => {
      const active = currentTrackRef.current;
      const spMode = spotifyActiveModeRef.current;
      let providerKind: MainPlaybackProviderKind = 'none';
      let sessionIdentity = 'none';
      let supportsResume = false;

      if (active) {
        if (active.sourceType === 'spotify') {
          if (spMode === 'sdk') {
            providerKind = 'spotify-sdk';
            sessionIdentity = `sdk:${spotifySdkRef.current?.getDeviceId() || 'pending'}`;
            supportsResume = Boolean(
              spotifySdkRef.current && !spotifyDisallowsRef.current?.resuming
            );
          } else if (spMode === 'connect') {
            providerKind = 'spotify-connect';
            const devId =
              selectedConnectDeviceIdRef.current ||
              spotifyDevicesRef.current.find((d) => d.isActive)?.id ||
              '';
            sessionIdentity = `connect:${devId}`;
            supportsResume = Boolean(
              devId && !spotifyDisallowsRef.current?.resuming
            );
          } else if (spMode === 'preview') {
            providerKind = 'spotify-preview';
            sessionIdentity = `sp-preview:${active.id}`;
            supportsResume = Boolean(previewAudioRef.current);
          } else {
            providerKind = 'none';
            sessionIdentity = `spotify-idle:${active.id}`;
            supportsResume = true;
          }
        } else if (active.sourceType === 'podcast') {
          if (podcastMediaModeRef.current === 'video') {
            if (podcastVideoElRef.current) {
              providerKind = 'podcast-video';
              sessionIdentity = `pod-video:${active.id}`;
              supportsResume = true;
            } else if (podcastExternalControllerRef.current) {
              providerKind = 'podcast-external';
              sessionIdentity = `pod-ext:${active.id}`;
              supportsResume = true;
            }
          }
          if (providerKind === 'none') {
            providerKind = 'podcast-audio';
            sessionIdentity = `pod-audio:${active.id}`;
            supportsResume = Boolean(podcastAudioRef.current);
          }
        } else {
          providerKind = 'local';
          sessionIdentity = `local:${active.id}`;
          supportsResume = Boolean(
            active.videoUrl ? localVideoElRef.current : audioRef.current
          );
        }
      }

      if (adStateRef.current.active && !adStateRef.current.canPause) {
        supportsResume = false;
      }

      return {
        trackId: active?.id ?? null,
        isPlaying: Boolean(isPlayingRef.current),
        providerKind,
        sessionIdentity,
        epoch: mainPlaybackEpochRef.current,
        supportsResume,
      };
    }, []);

  const quickPreviewBridge = useMemo(
    () => ({
      getMasterVolumeGain: () =>
        toPerceptualGain(
          isMutedRef.current ? 0 : clampVolume01(volumeRef.current)
        ),
      setQuickPreviewActive: (active: boolean) => {
        quickPreviewActiveRef.current = active;
      },
      pauseMainForPreview: async (): Promise<MainPlaybackSnapshot> => {
        const current = getMainPlaybackCurrentState();
        const active = currentTrackRef.current;
        const capturedPos = Math.max(0, playbackTimeRef.current || 0);

        if (!current.isPlaying || !current.trackId || !active) {
          return {
            trackId: current.trackId,
            wasPlaying: false,
            pausedForPreview: false,
            pauseConfirmed: false,
            positionSec: capturedPos,
            providerKind: current.providerKind,
            sessionIdentity: current.sessionIdentity,
            capturedEpoch: current.epoch,
            supportsResume: current.supportsResume,
          };
        }

        if (adStateRef.current.active && !adStateRef.current.canPause) {
          return {
            trackId: current.trackId,
            wasPlaying: true,
            pausedForPreview: false,
            pauseConfirmed: false,
            positionSec: capturedPos,
            providerKind: current.providerKind,
            sessionIdentity: current.sessionIdentity,
            capturedEpoch: current.epoch,
            supportsResume: false,
          };
        }

        quickPreviewActiveRef.current = true;
        lastPreviewPausedAtRef.current = Date.now();
        isPreviewControllingMainRef.current = true;
        let pauseConfirmed = false;

        try {
          if (current.providerKind === 'local') {
            const mediaEl = active.videoUrl
              ? localVideoElRef.current
              : audioRef.current;
            shouldAutoPlayLocalRef.current = false;
            if (mediaEl && !mediaEl.paused) {
              mediaEl.pause();
            }
            setIsPlaying(false);
            pauseConfirmed = Boolean(mediaEl ? mediaEl.paused : true);
          } else if (
            current.providerKind === 'podcast-audio' ||
            current.providerKind === 'podcast-video' ||
            current.providerKind === 'podcast-external'
          ) {
            shouldAutoPlayPodcastRef.current = false;
            if (podcastAudioRef.current && !podcastAudioRef.current.paused) {
              podcastAudioRef.current.pause();
            }
            if (podcastVideoElRef.current && !podcastVideoElRef.current.paused) {
              podcastVideoElRef.current.pause();
            }
            podcastExternalControllerRef.current?.pause();
            podcastExternalPlayingRef.current = false;
            setIsPlaying(false);
            pauseConfirmed = true;
          } else if (current.providerKind === 'spotify-preview') {
            userPausedRef.current = { trackId: active.id, atMs: Date.now() };
            if (previewAudioRef.current && !previewAudioRef.current.paused) {
              previewAudioRef.current.pause();
            }
            setIsPlaying(false);
            pauseConfirmed = Boolean(
              previewAudioRef.current ? previewAudioRef.current.paused : true
            );
          } else if (current.providerKind === 'spotify-sdk') {
            userPausedRef.current = { trackId: active.id, atMs: Date.now() };
            clearSdkNearEndTimer();
            setIsPlaying(false);
            await spotifySdkRef.current?.pause();
            pauseConfirmed = true;
          } else if (current.providerKind === 'spotify-connect') {
            const targetDeviceId =
              selectedConnectDeviceIdRef.current ||
              spotifyDevicesRef.current.find((d) => d.isActive)?.id ||
              null;
            userPausedRef.current = { trackId: active.id, atMs: Date.now() };
            spLastStateRef.current.wasPlaying = false;
            setIsPlaying(false);
            try {
              await pauseSpotifyRemote(targetDeviceId);
              pauseConfirmed = true;
            } catch {
              pauseConfirmed = false;
            }
          }
        } finally {
          isPreviewControllingMainRef.current = false;
        }

        return {
          trackId: current.trackId,
          wasPlaying: true,
          pausedForPreview: true,
          pauseConfirmed,
          positionSec: capturedPos,
          providerKind: current.providerKind,
          sessionIdentity: current.sessionIdentity,
          capturedEpoch: current.epoch,
          supportsResume: current.supportsResume,
        };
      },
      restoreMainFromPreview: async (
        snapshot: MainPlaybackSnapshot | null
      ): Promise<boolean> => {
        quickPreviewActiveRef.current = false;
        const current = getMainPlaybackCurrentState();
        const decision = evaluateMainPlaybackAutoRestore(snapshot, current);
        if (!decision.shouldResume || !snapshot) {
          return false;
        }

        const active = currentTrackRef.current;
        if (!active || active.id !== snapshot.trackId) {
          return false;
        }

        isPreviewControllingMainRef.current = true;
        try {
          if (current.providerKind === 'local') {
            const mediaEl = active.videoUrl
              ? localVideoElRef.current
              : audioRef.current;
            if (!mediaEl) return false;
            if (
              decision.targetPositionSec > 0.25 &&
              Math.abs((mediaEl.currentTime || 0) - decision.targetPositionSec) > 1.5
            ) {
              try {
                mediaEl.currentTime = decision.targetPositionSec;
              } catch {
                // Ignore if metadata not ready
              }
            }
            shouldAutoPlayLocalRef.current = true;
            await mediaEl.play().catch(() => {});
            setIsPlaying(!mediaEl.paused);
            return !mediaEl.paused;
          }

          if (current.providerKind === 'podcast-external') {
            if (!podcastExternalControllerRef.current) return false;
            shouldAutoPlayPodcastRef.current = true;
            podcastExternalControllerRef.current.play();
            setIsPlaying(true);
            return true;
          }

          if (
            current.providerKind === 'podcast-video' ||
            current.providerKind === 'podcast-audio'
          ) {
            const podMedia =
              current.providerKind === 'podcast-video'
                ? podcastVideoElRef.current
                : podcastAudioRef.current;
            if (!podMedia) return false;
            if (
              decision.targetPositionSec > 0.25 &&
              Math.abs((podMedia.currentTime || 0) - decision.targetPositionSec) > 1.5
            ) {
              try {
                podMedia.currentTime = decision.targetPositionSec;
              } catch {
                // Ignore
              }
            }
            shouldAutoPlayPodcastRef.current = true;
            podMedia.playbackRate = podcastPlaybackSpeedRef.current;
            await podMedia.play().catch(() => {});
            setIsPlaying(!podMedia.paused);
            return !podMedia.paused;
          }

          if (current.providerKind === 'spotify-preview') {
            const pAudio = previewAudioRef.current;
            if (!pAudio) return false;
            userPausedRef.current = null;
            if (
              decision.targetPositionSec > 0.25 &&
              Math.abs((pAudio.currentTime || 0) - decision.targetPositionSec) > 1.5
            ) {
              try {
                pAudio.currentTime = decision.targetPositionSec;
              } catch {
                // Ignore
              }
            }
            await pAudio.play().catch(() => {});
            setIsPlaying(!pAudio.paused);
            return !pAudio.paused;
          }

          if (current.providerKind === 'spotify-sdk') {
            userPausedRef.current = null;
            await spotifySdkRef.current?.resume();
            setIsPlaying(true);
            return true;
          }

          if (current.providerKind === 'spotify-connect') {
            const targetDeviceId =
              selectedConnectDeviceIdRef.current ||
              spotifyDevicesRef.current.find((d) => d.isActive)?.id ||
              null;
            userPausedRef.current = null;
            spLastStateRef.current.wasPlaying = true;
            spLastStateRef.current.lastPlayingWallMs = Date.now();
            try {
              await resumeSpotifyRemote(targetDeviceId);
              setIsPlaying(true);
              return true;
            } catch {
              return false;
            }
          }

          return false;
        } finally {
          isPreviewControllingMainRef.current = false;
        }
      },
    }),
    [clearSdkNearEndTimer, getMainPlaybackCurrentState]
  );

  const value: VybeContextValue = {
    tracks,
    albums,
    artists,
    localAudioTracks,
    carouselEntries,
    carouselPoolLoading,
    carouselPoolError,
    refreshCarouselDiscovery,
    notifyCarouselInteraction,
    artistReleasesLoading,
    homeFeed,
    homeFeedLoading,
    homeFeedError,
    refreshHomeFeed,
    discoverData,
    discoverLoading,
    discoverError,
    refreshDiscover,
    recentlyPlayedHistory,
    recentlyPlayedLoading,
    recentlyPlayedError,
    recentlyPlayedNeedsScope,
    recentlyPlayedLastSyncedAt,
    refreshRecentlyPlayed,
    homeSurfaceMode,
    setHomeSurfaceMode,
    spotifyStatus,
    spotifyTier,
    isSpotifyPremium,
    isSpotifyFree,
    adState,
    spotifySdkStatus,
    spotifySdkReady,
    spotifyCompatibility,
    refreshSpotifyCompatibility,
    spotifyDevices,
    activeConnectDevice,
    spotifyDevicesLoading,
    selectedConnectDeviceId,
    setSelectedConnectDeviceId,
    refreshSpotifyDevices,
    transferToConnectDevice,
    playOnConnectDevice,
    refreshSpotifyStatus,
    switchSpotifyAccount,
    registerTracks,
    getTrackById,
    currentTrack,
    currentAlbum,
    manualQueue,
    activeManualUid,
    queue,
    queueIndex,
    queueContextLabel,
    spotifyRemoteQueue,
    queueNotice,
    dismissQueueNotice,
    showQueueNotice,
    refreshSpotifyRemoteQueue,
    isPlaying,
    currentTime: playbackTimeRef.current,
    duration,
    shuffle,
    repeat,
    repeatQueue,
    isMuted,
    isQueueOpen,
    setIsQueueOpen,
    shouldOverlayQueuePanel,
    isCompactQueueOpen,
    setIsCompactQueueOpen,
    responsiveProfile,
    playbackError,
    clearPlaybackError,
    awaitPlaybackOutcome,
    playbackOwnership,
    devicePlaybackState,
    takeOverPlaybackHere,
    releasePlaybackOwnership,
    shareModalTrack,
    shareModalCanvasUrl,
    openShareTrack,
    closeShareModal,
    togglePlay,
    playTrack,
    playTrackList,
    playPlaylist,
    playQueueIndex,
    playManualQueueItem,
    nextTrack,
    prevTrack,
    seek,
    toggleShuffle,
    cycleRepeat,
    toggleRepeatQueue,
    setVolume,
    toggleMute,
    playNext,
    addToQueue,
    addTracksToQueue,
    removeManualQueueItem,
    moveManualQueueItem,
    clearManualQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    shuffleQueueTracks,
    enqueueOnSpotifyDevice,
    lyricsState,
    lyricsOffset,
    setLyricsOffset,
    adjustLyricsOffset,
    selectManualLyricsCandidate,
    clearManualLyricsSelection,
    updateTrackMetadataOverride,
    readAudioBands,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    audioAnalyserAvailable,
    playLocalMediaFile: loadLocalMediaFile,
    playLocalAudioFile: loadLocalMediaFile,
    registerLocalVideoElement,
    localLibraryQuota,
    localTracksLoading,
    refreshLocalTracks,
    uploadLocalAudioTrack,
    updateLocalTrackMetadata,
    uploadLocalTrackArtwork,
    deleteLocalTrackArtwork,
    deleteLocalTrack,
    editingLocalTrack,
    openLocalTrackEditor,
    carouselIndex,
    setCarouselIndex,
    favorites,
    savedAlbums,
    playlists,
    playlistUsage,
    playlistSortPrefs,
    getPlaylistSortPreference,
    setPlaylistSortPreference,
    recordPlaylistPlay,
    lastPlaylistContext,
    setLastPlaylistContext,
    isFavoriteTrack,
    toggleFavoriteTrack,
    isAlbumSaved,
    toggleSaveAlbum,
    createPlaylist,
    updatePlaylistDetails,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    applyServerPlaylistSync,
    podcastLibrary,
    podcastLibraryLoading,
    refreshPodcastLibrary,
    followPodcastShow,
    unfollowPodcastShow,
    isPodcastFollowed,
    savePodcastEpisodeAction,
    unsavePodcastEpisodeAction,
    isEpisodeSaved,
    getEpisodeProgress,
    playPodcastEpisode,
    skipForwardSec,
    skipBackwardSec,
    podcastPlaybackSpeed,
    setPodcastPlaybackSpeed,
    clearPodcastHistory,
    podcastMediaMode,
    setPodcastMediaMode,
    podcastVideoCompact,
    setPodcastVideoCompact,
    podcastVideoResolution,
    podcastVideoCache,
    podcastVideoResolving,
    podcastVideoError,
    availablePodcastVideoSources,
    activePodcastVideoSource,
    selectedPodcastVideoSourceId,
    resolveVideoForCurrentPodcast,
    probePodcastEpisodeVideo,
    selectPodcastVideoSource,
    registerPodcastVideoElement,
    registerPodcastExternalController,
    reportExternalPodcastPlaybackState,
    songRatingsMap,
    songRatingsList,
    rankingAlbumCatalogMap,
    computedAlbums,
    rankingPreferences,
    rankingsLoading,
    rankingsHydrated,
    rankingsSaving,
    rankingsSaveStatus,
    rankingsError,
    ratingModalTarget,
    refreshRankings,
    retryLastRankingsMutation,
    clearRankingsSaveFeedback,
    getTrackRating,
    getAlbumRatingSummary,
    saveTrackRating,
    deleteTrackRating,
    registerRankingAlbumMetadata,
    updateRankingPreferences,
    openRatingModal,
    closeRatingModal,
    ratingHistory,
    rankingReviewsMap,
    getRankingReview,
    saveRankingReview,
    deleteRankingReview,
    showcaseTarget,
    openShowcase,
    closeShowcase,
    rankingsSharePayload,
    openRankingsShare,
    closeRankingsShare,
    quickPreviewBridge,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedArtistName,
    selectedPlaylistId,
    selectedPodcastId,
    selectedPodcastFeedUrl,
    libraryTab,
    setLibraryTab,
    searchQuery,
    setSearchQuery,
    podcastSearchQuery,
    setPodcastSearchQuery,
    requestedPodcastSection,
    setRequestedPodcastSection,
    canGoBack: history.length > 0 || activeView !== 'home',
    goBack,
    navigateTo,
    settings: effectiveSettings,
    committedSettings: settings,
    updateSettings,
    setSettingsPreview,
    replaceSettings,
    commitUserSettingsNow,
    resetAllSettings,
    setVisualMode,
    getVisualStateSnapshot,
    setCanvasBackgroundMode,
    setBackgroundMode,
    setVisibilityMode,
    activePalette,
    activeMoodAtmosphere,
    setActiveMoodAtmosphere,
    openMoodInCinema,
    activeRoomId,
    setActiveRoomId,
    pendingRoomInviteCode,
    clearPendingRoomInvite,
    requestedReplayRange,
    setRequestedReplayRange,
    requestedReplayCategory,
    setRequestedReplayCategory,
    requestedRankingsTarget,
    setRequestedRankingsTarget,
    isMobileViewport,
    isMobileNowPlayingOpen,
    setIsMobileNowPlayingOpen,
    openMobileNowPlaying,
    closeMobileNowPlaying,
    isCanvasVideoCoveringStage,
    setIsCanvasVideoCoveringStage,
    settingsDirty,
    setSettingsDirty,
    registerSettingsGuard,
    requestSettingsExitGuard,
    pendingUnsavedExit: Boolean(pendingUnsavedAction),
    unsavedSaveBusy,
    unsavedSaveError,
    resolveUnsavedSettings,
    isEditingLayout,
    setIsEditingLayout,
    selectedLayoutModule,
    setSelectedLayoutModule,
    snapToGrid,
    setSnapToGrid,
    preventLayoutOverlap,
    setPreventLayoutOverlap,
    setLayoutPreset,
    previewLayoutPreset,
    effectiveLayoutPreset,
    setPreviewLayoutPreset,
    applyPreviewLayoutPreset,
    cancelPreviewLayoutPreset,
    getModuleGeometry,
    updateModuleGeometry,
    resetSelectedModule,
    resetCurrentLayout,
    resetAllLayouts,
    customLayouts,
    activeCustomLayoutId,
    saveCustomLayout,
    applyCustomLayout,
    renameCustomLayout,
    deleteCustomLayout,
    activeClockConfig,
    updateClockConfig,
    resetClockForPreset,
    activePlaybackBarConfig,
    updatePlaybackBarConfig,
    resetPlaybackBarForPreset,
    activeVisualizerConfig,
    updateVisualizerConfig,
    resetVisualizerForPreset,
    updateVideoWindow,
    resetVideoWindow,
    toggleVideoWindowHidden,
    toggleVideoWindowMinimized,
    isUiHidden,
    isImmersivePlayerView,
    isFullscreenActive,
    isNativeFullscreen,
    supportsImmersiveFullscreen,
    autoHideDelayMs,
    revealControls,
    hideControlsManually,
    toggleUiHidden,
    enterImmersiveFullscreen,
    exitImmersiveFullscreen,
    toggleImmersiveFullscreen,
    setMenuInteracting,
    vyboOpen,
    setVyboOpenState,
    vyboOpenRequestSeq,
    requestOpenVybo,
    registerVyboLauncherNode,
    getVyboLauncherRect,
    user,
    authLoading,
    startupPhase,
    startupError,
    retryStartupBootstrap,
    dismissStartupErrorToGuest,
    accountHydrationStatus,
    accountHydrationError,
    retryAccountHydration,
    accountSaveStatus,
    accountSaveError,
    flushUserDataNow,
    authModalOpen,
    setAuthModalOpen,
    accountModalOpen,
    setAccountModalOpen,
    pendingRecoveryKey,
    dismissPendingRecoveryKey,
    pendingGoogleLink,
    dismissPendingGoogleLink,
    pendingLocalMigration,
    importLocalDataToAccount,
    dismissLocalMigration,
    login,
    loginWithGoogle,
    completeGoogleAccountLink,
    register,
    logout,
    forgotPassword,
    resetPassword,
    updateProfile,
    uploadAvatar,
    deleteAvatar,
    exportAccountData,
    deleteAccount,
  };

  return <VybeContext.Provider value={value}>{children}</VybeContext.Provider>;
}

export function useVybe(): VybeContextValue {
  const ctx = useContext(VybeContext);
  if (!ctx) {
    throw new Error('useVybe must be used within a VybeProvider');
  }
  return ctx;
}

export function usePlaybackTime(active = true, throttleMs = 150): number {
  const { getPlaybackTimingSnapshot, subscribePlaybackTiming } = useVybe();
  const [timeSec, setTimeSec] = useState<number>(
    () => getPlaybackTimingSnapshot().currentTime
  );
  const lastEmitMsRef = useRef<number>(0);
  const shownTimeRef = useRef<number>(timeSec);
  const pendingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;

    const flush = () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      const next = getPlaybackTimingSnapshot().currentTime;
      lastEmitMsRef.current = performance.now();
      shownTimeRef.current = next;
      setTimeSec((prev) => (Math.abs(prev - next) < 0.01 ? prev : next));
    };

    flush();

    const unsub = subscribePlaybackTiming(() => {
      const latest = getPlaybackTimingSnapshot().currentTime;
      const now = performance.now();
      const jumpDetected =
        latest === 0 || Math.abs(latest - shownTimeRef.current) > 0.85;
      const elapsed = now - lastEmitMsRef.current;

      if (jumpDetected || elapsed >= throttleMs) {
        flush();
      } else if (pendingTimerRef.current === null) {
        pendingTimerRef.current = window.setTimeout(
          flush,
          Math.max(16, throttleMs - elapsed)
        );
      }
    });

    return () => {
      unsub();
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, [active, throttleMs, getPlaybackTimingSnapshot, subscribePlaybackTiming]);

  return timeSec;
}
