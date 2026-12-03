import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_PLAYLISTS,
  DEMO_ALBUMS,
  DEMO_ARTISTS,
  DEMO_TRACKS,
} from '../data/catalog';
import {
  applyPaletteToCssVars,
  buildDeterministicFallbackPalette,
  extractPaletteFromArtwork,
  lerpRgb,
} from '../services/colorEngine';
import { fetchLyricsForTrack } from '../services/lyricsService';
import {
  fetchArtistReleases,
  resolveTrackMetadata,
} from '../services/metadataService';
import { localDemoProvider } from '../services/musicProvider';
import { resolvePlayableTrack } from '../services/musicSearchService';
import { fetchSpotifyStatus } from '../services/spotifyProvider';
import {
  SpotifySdkStatus,
  SpotifyWebPlaybackController,
} from '../services/spotifyWebPlayback';
import {
  discoverYouTubeMusic,
  getYouTubeStatus,
} from '../services/youtubeService';
import {
  createDefaultClockConfig,
  DEFAULT_LAYOUT_GEOMETRIES,
  getModuleDefaultGeometry,
  LAYOUT_PRESETS,
  MODULE_CONSTRAINTS,
} from '../data/layoutPresets';
import {
  Album,
  AppView,
  Artist,
  AudioBandLevels,
  BackgroundMode,
  ClockConfig,
  LayoutModuleId,
  LayoutPresetId,
  LyricsCandidate,
  LyricsState,
  MusicBrainzReleaseGroup,
  MusicSourceFilter,
  PanelGeometry,
  Playlist,
  RepeatMode,
  RGBTuple,
  SpotifyStatusInfo,
  ThemePalette,
  Track,
  TrackLyricsOverride,
  TrackMetadataOverride,
  VideoDockCorner,
  VideoSizePreset,
  VideoWindowState,
  VisibilityMode,
  VisualMode,
  VybeSettings,
} from '../types/music';

const STORAGE_KEYS = {
  settings: 'vybe_settings_v1',
  favorites: 'vybe_favorites_v1',
  savedAlbums: 'vybe_saved_albums_v1',
  playlists: 'vybe_playlists_v1',
  trackCache: 'vybe_saved_tracks_v1',
  lyricsOverrides: 'vybe_lyrics_overrides_v1',
  metadataOverrides: 'vybe_metadata_overrides_v1',
  ambientDefaultMigration: 'vybe_ambient_default_v3',
} as const;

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

const DEFAULT_SETTINGS: VybeSettings = {
  visualMode: 'normal',
  backgroundMode: 'visualizer',
  visibilityMode: 'always',
  layoutPreset: 'cinematic-minimal',
  layoutsByPreset: {},
  clockByPreset: {},
  videoWindow: DEFAULT_VIDEO_WINDOW,
  activeMusicSource: 'all',
  orbitProgressRing: true,
  showClock: true,
  clockFormat: '12h',
  clockOpacity: 78,
  borderEnabled: true,
  borderIntensity: 72,
  borderAudioReactive: true,
  borderSensitivity: 75,
  borderGlowIntensity: 68,
  borderWaveAmplitude: 68,
  showAudioDiagnostic: false,
  backgroundIntensity: 85,
  lyricsStyle: 'cinematic-3d',
  lyricsFontSize: 'medium',
  lyricsAnimationIntensity: 'medium',
  lyricsBackdropContrast: 'medium',
  lyricsInactiveOpacity: 42,
  reducedMotion: prefersReducedMotionOS(),
  volume: 0.75,
};

const VALID_LAYOUT_PRESETS = new Set<LayoutPresetId>(
  LAYOUT_PRESETS.map((p) => p.id)
);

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

  // Respect TopBar (~62px) and bottom PlaybackBar (~118px + footer)
  const totalHeightPx = merged.minimized ? 44 : heightPx + (merged.showSongInfo ? 72 : 36);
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
  };
}

function clampGeometry(
  moduleId: LayoutModuleId,
  geom: PanelGeometry
): PanelGeometry {
  const c = MODULE_CONSTRAINTS[moduleId];
  const rawW = Number.isFinite(geom.wPct) ? (geom.wPct as number) : 26;
  const rawH = Number.isFinite(geom.hPct) ? (geom.hPct as number) : 24;
  const wPct = Math.max(c.minW, Math.min(c.maxW, rawW));
  const hPct = Math.max(c.minH, Math.min(c.maxH, rawH));
  const halfW = wPct / 2;
  const halfH = hPct / 2;
  const rawX = Number.isFinite(geom.xPct) ? geom.xPct : 50;
  const rawY = Number.isFinite(geom.yPct) ? geom.yPct : 50;
  const xPct = Math.max(halfW + 0.5, Math.min(99.5 - halfW, rawX));
  const yPct = Math.max(halfH + 6.5, Math.min(99.2 - halfH, rawY));
  return {
    xPct: Number(xPct.toFixed(2)),
    yPct: Number(yPct.toFixed(2)),
    wPct: Number(wPct.toFixed(2)),
    hPct: Number(hPct.toFixed(2)),
    visible: geom.visible !== false,
  };
}

function readNormalizedSettings(): VybeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VybeSettings> & {
      visibilityMode?: string;
    };
    let visibilityMode: VisibilityMode = DEFAULT_SETTINGS.visibilityMode;
    if (
      parsed.visibilityMode === 'always' ||
      parsed.visibilityMode === 'auto-3s' ||
      parsed.visibilityMode === 'auto-5s' ||
      parsed.visibilityMode === 'manual-immersive'
    ) {
      visibilityMode = parsed.visibilityMode;
    } else if (parsed.visibilityMode === 'auto-hide') {
      visibilityMode = 'auto-3s';
    }

    // Preserve Ambient Canvas as default; migrate away from forced v2 video override once
    let backgroundMode: BackgroundMode =
      parsed.backgroundMode === 'video' ? 'video' : 'visualizer';
    try {
      const hadForcedVideo = localStorage.getItem('vybe_video_stage_default_v2');
      const didAmbientRestore = localStorage.getItem(
        STORAGE_KEYS.ambientDefaultMigration
      );
      if (hadForcedVideo && !didAmbientRestore) {
        backgroundMode = 'visualizer';
        localStorage.setItem(STORAGE_KEYS.ambientDefaultMigration, '1');
      } else if (!didAmbientRestore) {
        localStorage.setItem(STORAGE_KEYS.ambientDefaultMigration, '1');
      }
    } catch {
      // Ignore storage access errors
    }

    const validLyricsStyle =
      parsed.lyricsStyle === 'cinematic-3d' ||
      parsed.lyricsStyle === 'curved-carousel' ||
      parsed.lyricsStyle === 'cinematic-reveal' ||
      parsed.lyricsStyle === 'smooth-flow' ||
      parsed.lyricsStyle === 'karaoke-glow' ||
      parsed.lyricsStyle === 'floating-depth' ||
      parsed.lyricsStyle === 'minimal'
        ? parsed.lyricsStyle
        : DEFAULT_SETTINGS.lyricsStyle;

    const validFontSize =
      parsed.lyricsFontSize === 'small' ||
      parsed.lyricsFontSize === 'medium' ||
      parsed.lyricsFontSize === 'large'
        ? parsed.lyricsFontSize
        : DEFAULT_SETTINGS.lyricsFontSize;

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

    const validPreset: LayoutPresetId =
      parsed.layoutPreset && VALID_LAYOUT_PRESETS.has(parsed.layoutPreset)
        ? parsed.layoutPreset
        : DEFAULT_SETTINGS.layoutPreset;

    const validMusicSource: MusicSourceFilter =
      parsed.activeMusicSource === 'youtube' ||
      parsed.activeMusicSource === 'spotify' ||
      parsed.activeMusicSource === 'local-demo'
        ? parsed.activeMusicSource
        : 'all';

    const layoutsByPreset: VybeSettings['layoutsByPreset'] = {};
    if (parsed.layoutsByPreset && typeof parsed.layoutsByPreset === 'object') {
      for (const [presetKey, modMap] of Object.entries(parsed.layoutsByPreset)) {
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId) || !modMap) {
          continue;
        }
        const safeModMap: Partial<Record<LayoutModuleId, PanelGeometry>> = {};
        for (const [modKey, geom] of Object.entries(modMap)) {
          if (
            geom &&
            typeof geom === 'object' &&
            typeof geom.xPct === 'number' &&
            typeof geom.yPct === 'number' &&
            modKey in MODULE_CONSTRAINTS
          ) {
            safeModMap[modKey as LayoutModuleId] = clampGeometry(
              modKey as LayoutModuleId,
              geom
            );
          }
        }
        layoutsByPreset[presetKey as LayoutPresetId] = safeModMap;
      }
    }

    const clockByPreset: VybeSettings['clockByPreset'] = {};
    if (parsed.clockByPreset && typeof parsed.clockByPreset === 'object') {
      for (const [presetKey, cfg] of Object.entries(parsed.clockByPreset)) {
        if (!VALID_LAYOUT_PRESETS.has(presetKey as LayoutPresetId) || !cfg) {
          continue;
        }
        const base = createDefaultClockConfig(presetKey as LayoutPresetId);
        clockByPreset[presetKey as LayoutPresetId] = {
          ...base,
          ...cfg,
        };
      }
    }

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      visibilityMode,
      backgroundMode,
      layoutPreset: validPreset,
      layoutsByPreset,
      clockByPreset,
      videoWindow: clampVideoWindow(parsed.videoWindow),
      activeMusicSource: validMusicSource,
      orbitProgressRing:
        typeof parsed.orbitProgressRing === 'boolean'
          ? parsed.orbitProgressRing
          : DEFAULT_SETTINGS.orbitProgressRing,
      lyricsStyle: validLyricsStyle,
      lyricsFontSize: validFontSize,
      lyricsAnimationIntensity: validAnimInt,
      lyricsBackdropContrast: validContrast,
    };
  } catch {
    return DEFAULT_SETTINGS;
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

export interface YouTubePlayerBridge {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol0to100: number) => void;
  setMuted: (muted: boolean) => void;
}

export interface CarouselEntry {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  kind: 'album' | 'mb-release' | 'track-fallback';
  albumId?: string;
  mbRelease?: MusicBrainzReleaseGroup;
  track?: Track;
  isCurrentRelease?: boolean;
}

interface HistoryEntry {
  view: AppView;
  albumId: string | null;
  artistId: string | null;
  artistName: string | null;
  playlistId: string | null;
  youtubePlaylistId: string | null;
  youtubeChannelId: string | null;
  mbReleaseId: string | null;
}

interface VybeContextValue {
  // Catalog & Discovery
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  localAudioTracks: Track[];
  carouselEntries: CarouselEntry[];
  artistReleasesLoading: boolean;
  youtubeConfigured: boolean;
  youtubeNotice: string | null;
  discoveredYouTubeTracks: Track[];
  spotifyStatus: SpotifyStatusInfo | null;
  spotifySdkStatus: SpotifySdkStatus;
  spotifySdkReady: boolean;
  refreshSpotifyStatus: () => Promise<void>;
  resolvingTrackId: string | null;
  registerTracks: (newTracks: Track[], overwrite?: boolean) => void;
  getTrackById: (id: string) => Track | undefined;
  getAlbumById: (id: string) => Album | undefined;
  getArtistById: (id: string) => Artist | undefined;

  // Playback state
  currentTrack: Track;
  currentAlbum: Album | null;
  queue: string[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isMuted: boolean;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;
  playbackError: string | null;
  clearPlaybackError: () => void;

  // YouTube bridge hooks
  registerYouTubeBridge: (bridge: YouTubePlayerBridge | null) => void;
  syncYouTubePlaybackState: (patch: {
    isPlaying?: boolean;
    currentTime?: number;
    duration?: number;
    ended?: boolean;
    error?: string | null;
  }) => void;

  // Playback actions
  togglePlay: () => void;
  playTrack: (trackId: string, newQueue?: string[], trackObj?: Track) => void;
  playAlbum: (albumId: string, startIndex?: number) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  addToQueue: (trackId: string, trackObj?: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  resetQueueToAlbum: (albumId: string) => void;
  replaceCurrentTrackMedia: (replacement: Track) => void;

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

  // Real Web Audio Analyser reader & authorized local audio/video loader
  readAudioBands: () => AudioBandLevels;
  audioAnalyserAvailable: boolean;
  playLocalAudioFile: (file: File) => void;
  playLocalMediaFile: (file: File) => void;
  registerLocalVideoElement: (el: HTMLVideoElement | null) => void;

  // Carousel selection
  carouselIndex: number;
  setCarouselIndex: (index: number) => void;

  // Library & Playlists
  favorites: string[];
  savedAlbums: string[];
  playlists: Playlist[];
  isFavoriteTrack: (trackId: string) => boolean;
  toggleFavoriteTrack: (trackId: string, trackObj?: Track) => void;
  isAlbumSaved: (albumId: string) => boolean;
  toggleSaveAlbum: (albumId: string) => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrack?: Track | string
  ) => Playlist;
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
  removeTrackFromPlaylist: (playlistId: string, index: number) => void;
  movePlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;

  // Navigation
  activeView: AppView;
  selectedAlbumId: string | null;
  selectedArtistId: string | null;
  selectedArtistName: string | null;
  selectedPlaylistId: string | null;
  selectedYouTubePlaylistId: string | null;
  selectedYouTubeChannelId: string | null;
  selectedMbReleaseId: string | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  canGoBack: boolean;
  goBack: () => void;
  navigateTo: (
    view: AppView,
    params?: {
      albumId?: string;
      artistId?: string;
      artistName?: string;
      playlistId?: string;
      youtubePlaylistId?: string;
      youtubeChannelId?: string;
      mbReleaseId?: string;
    }
  ) => void;

  // Settings & Theme
  settings: VybeSettings;
  updateSettings: (patch: Partial<VybeSettings>) => void;
  setVisualMode: (mode: VisualMode) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setVisibilityMode: (mode: VisibilityMode) => void;
  activePalette: ThemePalette;

  // Modular Interface Presets, Drag-and-Drop Editor & Clock Customization
  isEditingLayout: boolean;
  setIsEditingLayout: (editing: boolean) => void;
  selectedLayoutModule: LayoutModuleId | null;
  setSelectedLayoutModule: (mod: LayoutModuleId | null) => void;
  snapToGrid: boolean;
  setSnapToGrid: (snap: boolean) => void;
  preventLayoutOverlap: boolean;
  setPreventLayoutOverlap: (prevent: boolean) => void;
  setLayoutPreset: (preset: LayoutPresetId) => void;
  getModuleGeometry: (moduleId: LayoutModuleId) => PanelGeometry;
  updateModuleGeometry: (
    moduleId: LayoutModuleId,
    patch: Partial<PanelGeometry>
  ) => void;
  resetSelectedModule: () => void;
  resetCurrentLayout: () => void;
  resetAllLayouts: () => void;
  activeClockConfig: ClockConfig;
  updateClockConfig: (patch: Partial<ClockConfig>) => void;
  resetClockForPreset: () => void;

  // Floating Video Window
  updateVideoWindow: (patch: Partial<VideoWindowState>) => void;
  resetVideoWindow: () => void;
  toggleVideoWindowHidden: (hidden?: boolean) => void;
  toggleVideoWindowMinimized: (minimized?: boolean) => void;

  // Interface Visibility
  isUiHidden: boolean;
  revealControls: () => void;
  hideControlsManually: () => void;
  setMenuInteracting: (interacting: boolean) => void;
}

const VybeContext = createContext<VybeContextValue | null>(null);

export function VybeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<VybeSettings>(() =>
    readNormalizedSettings()
  );
  const [favorites, setFavorites] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favorites, ['trk-sol-1', 'trk-tid-1'])
  );
  const [savedAlbums, setSavedAlbums] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.savedAlbums, [
      'album-solstice',
      'album-tidal',
    ])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>(STORAGE_KEYS.playlists, DEFAULT_PLAYLISTS)
  );
  const [savedTrackMap, setSavedTrackMap] = useState<Record<string, Track>>(
    () => readStorage<Record<string, Track>>(STORAGE_KEYS.trackCache, {})
  );
  const [lyricsOverrides, setLyricsOverrides] = useState<
    Record<string, TrackLyricsOverride>
  >(() =>
    readStorage<Record<string, TrackLyricsOverride>>(
      STORAGE_KEYS.lyricsOverrides,
      {}
    )
  );
  const [metadataOverrides, setMetadataOverrides] = useState<
    Record<string, TrackMetadataOverride>
  >(() =>
    readStorage<Record<string, TrackMetadataOverride>>(
      STORAGE_KEYS.metadataOverrides,
      {}
    )
  );

  // YouTube Discovery, Spotify Readiness & Artist Releases state
  const [youtubeConfigured, setYoutubeConfigured] = useState<boolean>(false);
  const [youtubeNotice, setYoutubeNotice] = useState<string | null>(null);
  const [discoveredYouTubeTracks, setDiscoveredYouTubeTracks] = useState<
    Track[]
  >([]);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatusInfo | null>(
    null
  );
  const [spotifySdkStatus, setSpotifySdkStatus] =
    useState<SpotifySdkStatus>('idle');
  const spotifySdkReady = spotifySdkStatus === 'ready';
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
  const [artistReleases, setArtistReleases] = useState<
    MusicBrainzReleaseGroup[]
  >([]);
  const [artistReleasesLoading, setArtistReleasesLoading] =
    useState<boolean>(false);

  // Playback state
  const [queue, setQueue] = useState<string[]>(() => [
    ...DEMO_ALBUMS[0].trackIds,
    ...DEMO_ALBUMS[1].trackIds.slice(0, 2),
  ]);
  const [currentTrackId, setCurrentTrackId] = useState<string>(
    DEMO_TRACKS[0].id
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(DEMO_TRACKS[0].duration);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(true);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Lyrics state
  const [lyricsState, setLyricsState] = useState<LyricsState>({
    status: 'idle',
    synced: false,
    instrumental: false,
    lines: DEMO_TRACKS[0].lyrics,
    plainLyrics: null,
  });

  // Navigation state
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(
    null
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [selectedYouTubePlaylistId, setSelectedYouTubePlaylistId] = useState<
    string | null
  >(null);
  const [selectedYouTubeChannelId, setSelectedYouTubeChannelId] = useState<
    string | null
  >(null);
  const [selectedMbReleaseId, setSelectedMbReleaseId] = useState<string | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Visibility & Layout Editor state
  const [autoHidden, setAutoHidden] = useState<boolean>(false);
  const [manualHidden, setManualHidden] = useState<boolean>(false);
  const [menuInteracting, setMenuInteracting] = useState<boolean>(false);
  const [isEditingLayout, setIsEditingLayoutState] = useState<boolean>(false);
  const [selectedLayoutModule, setSelectedLayoutModule] =
    useState<LayoutModuleId | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(false);
  const [preventLayoutOverlap, setPreventLayoutOverlap] =
    useState<boolean>(false);

  // Palette state
  const [activePalette, setActivePalette] = useState<ThemePalette>(
    DEMO_ALBUMS[0].fallbackPalette
  );
  const currentPaletteRef = useRef<ThemePalette>(DEMO_ALBUMS[0].fallbackPalette);
  const paletteAnimRef = useRef<number | null>(null);
  const paletteRequestIdRef = useRef<number>(0);

  // Persistent Audio + Optional Authorized Video + Web Audio AnalyserNode refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoElRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedVideoAnalyserRef = useRef<AnalyserNode | null>(null);
  const connectedVideoElWeakRef = useRef<HTMLVideoElement | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const timeBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioTrackerRef = useRef({
    peakBass: 0.25,
    peakMid: 0.2,
    peakTreble: 0.16,
    peakRms: 0.18,
    movingEnergy: 0.1,
    transient: 0,
    spectrum: new Array(24).fill(0) as number[],
  });
  const [localAudioTracks, setLocalAudioTracks] = useState<Track[]>([]);
  const [audioAnalyserAvailable, setAudioAnalyserAvailable] =
    useState<boolean>(false);
  const loadedDemoTrackIdRef = useRef<string | null>(null);
  const shouldAutoPlayDemoRef = useRef<boolean>(false);

  // YouTube Player Bridge + Spotify Web Playback + Preview Audio refs
  const ytBridgeRef = useRef<YouTubePlayerBridge | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const spotifySdkRef = useRef<SpotifyWebPlaybackController | null>(null);
  const spotifyActiveModeRef = useRef<'none' | 'sdk' | 'preview'>('none');
  const shouldAutoPlaySpotifyRef = useRef<boolean>(false);
  const loadedSpotifyTrackIdRef = useRef<string | null>(null);
  const spLastStateRef = useRef<{
    pos: number;
    dur: number;
    wasPlaying: boolean;
    endedTrackId: string | null;
  }>({
    pos: 0,
    dur: 0,
    wasPlaying: false,
    endedTrackId: null,
  });
  const volumeRef = useRef<number>(settings.volume);
  const isMutedRef = useRef<boolean>(isMuted);
  volumeRef.current = settings.volume;
  isMutedRef.current = isMuted;

  const demoTracks = useMemo(() => localDemoProvider.getTracks(), []);
  const albums = useMemo(() => localDemoProvider.getAlbums(), []);
  const artists = useMemo(() => localDemoProvider.getArtists(), []);

  // Combined normalized track lookup (Demo + local audio + discovered/cached YouTube + user overrides)
  const allTracksMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of demoTracks) map.set(t.id, t);
    for (const t of localAudioTracks) map.set(t.id, t);
    for (const t of discoveredYouTubeTracks) map.set(t.id, t);
    for (const t of Object.values(savedTrackMap)) {
      map.set(t.id, t);
    }

    // Apply user metadata overrides consistently across Queue, PlaybackBar, Search & Lyrics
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
  }, [
    demoTracks,
    localAudioTracks,
    savedTrackMap,
    discoveredYouTubeTracks,
    metadataOverrides,
  ]);

  const tracks = useMemo(
    () => Array.from(allTracksMap.values()),
    [allTracksMap]
  );

  const registerTracks = useCallback(
    (newTracks: Track[], overwrite = false) => {
      if (!newTracks || newTracks.length === 0) return;
      setSavedTrackMap((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const t of newTracks) {
          if (t.sourceType !== 'youtube' && t.sourceType !== 'spotify') continue;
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
    (id: string) => allTracksMap.get(id),
    [allTracksMap]
  );
  const getAlbumById = useCallback(
    (id: string) => albums.find((a) => a.id === id),
    [albums]
  );
  const getArtistById = useCallback(
    (id: string) => artists.find((a) => a.id === id),
    [artists]
  );

  const currentTrack = useMemo(
    () => getTrackById(currentTrackId) ?? demoTracks[0],
    [currentTrackId, getTrackById, demoTracks]
  );

  const currentAlbum = useMemo(
    () =>
      currentTrack.sourceType === 'demo'
        ? getAlbumById(currentTrack.albumId) ?? albums[0]
        : null,
    [currentTrack, getAlbumById, albums]
  );

  const activeLyricsVersionKey = useMemo(() => {
    const ov = lyricsOverrides[currentTrack.id];
    if (ov?.selectedCandidateId) {
      return `cand-${ov.selectedCandidateId}`;
    }
    if (lyricsState.matchedTrack) {
      return `${(lyricsState.matchedArtist || '').toLowerCase()}::${lyricsState.matchedTrack.toLowerCase()}`;
    }
    return 'auto';
  }, [
    currentTrack.id,
    lyricsOverrides,
    lyricsState.matchedArtist,
    lyricsState.matchedTrack,
  ]);

  const lyricsOffset = useMemo(() => {
    const ov = lyricsOverrides[currentTrack.id];
    if (!ov) return 0;
    const versionVal = ov.offsetsByVersion?.[activeLyricsVersionKey];
    if (typeof versionVal === 'number' && Number.isFinite(versionVal)) {
      return versionVal;
    }
    return typeof ov.offsetSec === 'number' && Number.isFinite(ov.offsetSec)
      ? ov.offsetSec
      : 0;
  }, [currentTrack.id, lyricsOverrides, activeLyricsVersionKey]);

  const refreshSpotifyStatus = useCallback(async () => {
    const st = await fetchSpotifyStatus();
    setSpotifyStatus(st);
  }, []);

  // Check YouTube & Spotify server status & load initial music discovery once
  useEffect(() => {
    const controller = new AbortController();
    fetchSpotifyStatus(controller.signal).then((st) => {
      if (!controller.signal.aborted) setSpotifyStatus(st);
    });

    getYouTubeStatus(controller.signal).then(async ({ configured }) => {
      if (controller.signal.aborted) return;
      setYoutubeConfigured(configured);
      if (!configured) {
        setYoutubeNotice(
          'YouTube API key not detected on server. Local demo playback is active; configure YOUTUBE_API_KEY in AI Studio Secrets for YouTube search & playback.'
        );
        return;
      }

      try {
        const ytTracks = await discoverYouTubeMusic(controller.signal);
        if (controller.signal.aborted) return;
        if (ytTracks.length > 0) {
          setDiscoveredYouTubeTracks(ytTracks);
          registerTracks(ytTracks);
          setYoutubeNotice(null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load YouTube music discovery.';
        setYoutubeNotice(msg);
      }
    });

    return () => controller.abort();
  }, [registerTracks]);

  // Persist localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    } catch {
      // Ignore
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.savedAlbums,
        JSON.stringify(savedAlbums)
      );
    } catch {
      // Ignore
    }
  }, [savedAlbums]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(playlists));
    } catch {
      // Ignore
    }
  }, [playlists]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.lyricsOverrides,
        JSON.stringify(lyricsOverrides)
      );
    } catch {
      // Ignore
    }
  }, [lyricsOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.metadataOverrides,
        JSON.stringify(metadataOverrides)
      );
    } catch {
      // Ignore
    }
  }, [metadataOverrides]);

  useEffect(() => {
    try {
      const keepIds = new Set<string>([
        ...favorites,
        ...queue,
        currentTrackId,
        ...playlists.flatMap((p) => p.trackIds),
      ]);
      const pruned: Record<string, Track> = {};
      for (const id of keepIds) {
        const tr = savedTrackMap[id];
        if (tr) pruned[id] = tr;
      }
      localStorage.setItem(STORAGE_KEYS.trackCache, JSON.stringify(pruned));
    } catch {
      // Ignore
    }
  }, [savedTrackMap, favorites, queue, currentTrackId, playlists]);

  // Enrich YouTube track via MusicBrainz & Cover Art Archive on selection
  useEffect(() => {
    if (currentTrack.sourceType !== 'youtube') return;
    if (
      currentTrack.metadataStatus === 'verified' ||
      currentTrack.metadataStatus === 'unmatched'
    ) {
      return;
    }

    const controller = new AbortController();
    resolveTrackMetadata(currentTrack, controller.signal)
      .then((resolved) => {
        if (controller.signal.aborted) return;
        const hasManualOverride = Boolean(metadataOverrides[currentTrack.id]);

        const finalTitle = hasManualOverride
          ? currentTrack.title
          : resolved.normalizedTitle || currentTrack.title;
        const finalArtist = hasManualOverride
          ? currentTrack.artistName
          : resolved.resolvedArtist || currentTrack.artistName;
        const finalAlbum = hasManualOverride
          ? currentTrack.albumTitle
          : resolved.albumTitle || currentTrack.albumTitle;
        const finalArtwork =
          resolved.officialArtwork ||
          currentTrack.youtubeArtwork ||
          currentTrack.artwork;

        const updated: Track = {
          ...currentTrack,
          title: finalTitle,
          artistName: finalArtist,
          featuredArtists:
            resolved.featuredArtists.length > 0
              ? resolved.featuredArtists
              : currentTrack.featuredArtists,
          albumTitle: finalAlbum,
          releaseType: resolved.releaseType || currentTrack.releaseType,
          releaseDate: resolved.releaseDate || currentTrack.releaseDate,
          musicBrainz: resolved.musicBrainz,
          officialArtwork: resolved.officialArtwork,
          artwork: finalArtwork,
          metadataStatus: hasManualOverride
            ? 'manual'
            : resolved.musicBrainz.confidence === 'low'
              ? 'unmatched'
              : 'verified',
        };

        registerTracks([updated], true);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        registerTracks(
          [{ ...currentTrack, metadataStatus: 'unmatched' }],
          true
        );
      });

    return () => controller.abort();
  }, [currentTrack, metadataOverrides, registerTracks]);

  // Artist-Based Discography Retrieval for the 3D Carousel
  useEffect(() => {
    if (currentTrack.sourceType === 'demo') {
      setArtistReleases([]);
      setArtistReleasesLoading(false);
      const cIdx = albums.findIndex((a) => a.id === currentTrack.albumId);
      if (cIdx !== -1) setCarouselIndex(cIdx);
      return;
    }

    // Wait briefly until MusicBrainz metadata resolution finishes if pending
    if (currentTrack.metadataStatus === 'pending') {
      setArtistReleasesLoading(true);
      return;
    }

    const artistName = currentTrack.artistName;
    const mbArtistId = currentTrack.musicBrainz?.artistId;
    if (!artistName) {
      setArtistReleases([]);
      setArtistReleasesLoading(false);
      return;
    }

    const controller = new AbortController();
    setArtistReleasesLoading(true);

    fetchArtistReleases(artistName, mbArtistId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const releases = res.releases || [];
        setArtistReleases(releases);

        if (releases.length > 0) {
          const rgId = currentTrack.musicBrainz?.releaseGroupId;
          const normAlbum = currentTrack.albumTitle.toLowerCase();
          const matchIdx = releases.findIndex(
            (r) =>
              (rgId && r.id === rgId) ||
              (normAlbum && r.title.toLowerCase() === normAlbum)
          );
          setCarouselIndex(matchIdx !== -1 ? matchIdx : 0);
        } else {
          setCarouselIndex(0);
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setArtistReleases([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setArtistReleasesLoading(false);
      });

    return () => controller.abort();
  }, [
    currentTrack.id,
    currentTrack.sourceType,
    currentTrack.metadataStatus,
    currentTrack.artistName,
    currentTrack.musicBrainz?.artistId,
    currentTrack.musicBrainz?.releaseGroupId,
    currentTrack.albumTitle,
    currentTrack.albumId,
    albums,
  ]);

  // Build Carousel Entries: strictly artist releases for current track (no unrelated artists)
  const carouselEntries: CarouselEntry[] = useMemo(() => {
    if (currentTrack.sourceType === 'demo') {
      return albums.map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: a.artistName,
        artwork: a.artwork,
        kind: 'album',
        albumId: a.id,
        isCurrentRelease: a.id === currentTrack.albumId,
      }));
    }

    if (artistReleases.length > 0) {
      const rgId = currentTrack.musicBrainz?.releaseGroupId;
      const normAlbum = currentTrack.albumTitle.toLowerCase();

      return artistReleases.map((rel) => {
        const isCurrent = Boolean(
          (rgId && rel.id === rgId) ||
            (normAlbum && rel.title.toLowerCase() === normAlbum)
        );
        return {
          id: rel.id,
          title: rel.title,
          subtitle: `${rel.artistName} · ${rel.primaryType}`,
          artwork:
            rel.artwork ||
            (isCurrent
              ? currentTrack.officialArtwork || currentTrack.artwork
              : ''),
          kind: 'mb-release',
          mbRelease: rel,
          isCurrentRelease: isCurrent,
        };
      });
    }

    // Verified fallback for current track only (never random unrelated artists)
    return [
      {
        id: currentTrack.id,
        title: currentTrack.albumTitle || currentTrack.title,
        subtitle: currentTrack.artistName,
        artwork: currentTrack.artwork,
        kind: 'track-fallback',
        track: currentTrack,
        isCurrentRelease: true,
      },
    ];
  }, [currentTrack, albums, artistReleases]);

  // Smooth ~2200ms palette transition derived from the active song's resolved artwork
  useEffect(() => {
    let cancelled = false;
    const requestId = ++paletteRequestIdRef.current;

    const artworkCandidates = [
      currentTrack.officialArtwork || '',
      currentTrack.artwork || '',
      currentAlbum?.artwork || '',
      currentTrack.youtubeArtwork || '',
    ].filter(Boolean);

    const fallback =
      currentAlbum?.fallbackPalette ??
      buildDeterministicFallbackPalette(
        `${currentTrack.id}:${currentTrack.title}:${currentTrack.artistName}`
      );

    extractPaletteFromArtwork(artworkCandidates, fallback).then(
      (targetPalette) => {
        if (cancelled || paletteRequestIdRef.current !== requestId) return;
        setActivePalette(targetPalette);

        if (paletteAnimRef.current !== null) {
          cancelAnimationFrame(paletteAnimRef.current);
          paletteAnimRef.current = null;
        }

        const startPalette = currentPaletteRef.current;
        const startDeep: RGBTuple = startPalette.deep ?? [16, 20, 28];
        const targetDeep: RGBTuple = targetPalette.deep ?? [16, 20, 28];

        if (settings.reducedMotion) {
          currentPaletteRef.current = targetPalette;
          applyPaletteToCssVars(targetPalette);
          return;
        }

        const durationMs = 2000;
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
      }
    );

    return () => {
      cancelled = true;
      if (paletteAnimRef.current !== null) {
        cancelAnimationFrame(paletteAnimRef.current);
        paletteAnimRef.current = null;
      }
    };
  }, [
    currentTrack.id,
    currentTrack.title,
    currentTrack.artistName,
    currentTrack.artwork,
    currentTrack.officialArtwork,
    currentTrack.youtubeArtwork,
    currentAlbum,
    settings.reducedMotion,
  ]);

  useEffect(() => {
    applyPaletteToCssVars(currentPaletteRef.current);
  }, []);

  // Track last verified lyrics match per track ID so enrichment NEVER downgrades working synced lyrics
  const verifiedSyncedTrackRef = useRef<string | null>(null);

  useEffect(() => {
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

    // Do NOT overwrite already-working synchronized lyrics when metadata finishes enriching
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
      prev.status === 'loaded' && verifiedSyncedTrackRef.current === currentTrack.id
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
    currentTrack.id,
    currentTrack.title,
    currentTrack.artistName,
    currentTrack.albumTitle,
    lyricsOverrides,
    metadataOverrides,
  ]);

  // Create persistent HTML5 audio element for local demo audio & separate CORS-free audio element for 30s Spotify previews
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;

    const previewAudio = new Audio();
    previewAudio.preload = 'auto';
    previewAudioRef.current = previewAudio;

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      previewAudio.pause();
      previewAudio.src = '';
      previewAudioRef.current = null;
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
    const isLocalVideo = Boolean(currentTrack.videoUrl);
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

      if (audio && !analyserRef.current) {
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
        connectedVideoElWeakRef.current !== videoEl
      ) {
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
  }, [currentTrack.videoUrl]);

  const registerLocalVideoElement = useCallback(
    (el: HTMLVideoElement | null) => {
      localVideoElRef.current = el;
      if (el) {
        el.volume = isMutedRef.current
          ? 0
          : Math.max(0, Math.min(1, volumeRef.current));
        el.muted = isMutedRef.current;
      }
    },
    []
  );

  // Read live Bass, Midrange, Treble, RMS & Transient onset energy strictly from accessible audio/video
  const readAudioBands = useCallback((): AudioBandLevels => {
    const emptyBands: AudioBandLevels = {
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      transient: 0,
      spectrum: audioTrackerRef.current.spectrum,
      live: false,
    };

    if (currentTrack.sourceType !== 'demo') {
      return emptyBands;
    }

    const isLocalVideo = Boolean(currentTrack.videoUrl);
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
      !settings.borderAudioReactive ||
      ctx?.state !== 'running'
    ) {
      return emptyBands;
    }

    analyser.getByteFrequencyData(freqBuffer);
    analyser.getByteTimeDomainData(timeBuffer);

    const len = freqBuffer.length;
    if (len === 0) return emptyBands;

    const sampleRate = ctx.sampleRate || 44100;
    const binHz = sampleRate / 2 / len;

    const bassStart = Math.max(1, Math.floor(25 / binHz));
    const bassEnd = Math.max(bassStart + 1, Math.ceil(180 / binHz));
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
    const bassRaw = bassMean * 0.55 + bassPeak * 0.45;

    let midSum = 0;
    for (let i = bassEnd; i < midEnd; i++) {
      midSum += freqBuffer[i] / 255;
    }
    const midRaw = midSum / Math.max(1, midEnd - bassEnd);

    let trebleSum = 0;
    let treblePeak = 0;
    for (let i = midEnd; i < trebleEnd; i++) {
      const v = freqBuffer[i] / 255;
      trebleSum += v;
      if (v > treblePeak) treblePeak = v;
    }
    const trebleMean = trebleSum / Math.max(1, trebleEnd - midEnd);
    const trebleRaw = trebleMean * 0.6 + treblePeak * 0.4;

    // True time-domain RMS loudness
    let sqSum = 0;
    for (let i = 0; i < timeBuffer.length; i++) {
      const centered = (timeBuffer[i] - 128) / 128;
      sqSum += centered * centered;
    }
    const rmsRaw = Math.min(1, Math.sqrt(sqSum / timeBuffer.length) * 2.4);

    // Adaptive normalization & transient onset detection
    const tr = audioTrackerRef.current;
    tr.peakBass = Math.max(bassRaw, tr.peakBass * 0.995, 0.16);
    tr.peakMid = Math.max(midRaw, tr.peakMid * 0.995, 0.12);
    tr.peakTreble = Math.max(trebleRaw, tr.peakTreble * 0.995, 0.1);
    tr.peakRms = Math.max(rmsRaw, tr.peakRms * 0.995, 0.14);

    const sens = 0.45 + (settings.borderSensitivity / 100) * 1.15;
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

    const bass = clamp01((bassRaw / tr.peakBass) * sens * 0.86);
    const mid = clamp01((midRaw / tr.peakMid) * sens * 0.84);
    const treble = clamp01((trebleRaw / tr.peakTreble) * sens * 0.84);
    const overall = clamp01((rmsRaw / tr.peakRms) * sens * 0.85);

    const instantEnergy = bassRaw * 0.55 + rmsRaw * 0.3 + trebleRaw * 0.15;
    const energyDelta = instantEnergy - tr.movingEnergy;
    tr.movingEnergy = tr.movingEnergy * 0.86 + instantEnergy * 0.14;

    if (energyDelta > 0.024 && instantEnergy > tr.movingEnergy * 1.12) {
      const spike = clamp01(energyDelta * 6.2 * sens);
      tr.transient = Math.max(tr.transient * 0.65, spike);
    } else {
      tr.transient *= 0.85;
    }

    // 24 log-spaced normalized spectrum bins (30 Hz .. 8500 Hz)
    const minHz = 30;
    const maxHz = Math.min(8500, sampleRate * 0.45);
    const ratio = maxHz / minHz;
    for (let b = 0; b < 24; b++) {
      const fLo = minHz * Math.pow(ratio, b / 24);
      const fHi = minHz * Math.pow(ratio, (b + 1) / 24);
      const iLo = Math.max(1, Math.floor(fLo / binHz));
      const iHi = Math.min(len - 1, Math.max(iLo, Math.ceil(fHi / binHz)));
      let peak = 0;
      for (let k = iLo; k <= iHi; k++) {
        const val = freqBuffer[k] / 255;
        if (val > peak) peak = val;
      }
      const norm = clamp01(peak * sens * 0.92);
      const atk = norm > tr.spectrum[b] ? 0.48 : 0.18;
      tr.spectrum[b] = tr.spectrum[b] + (norm - tr.spectrum[b]) * atk;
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
  }, [
    currentTrack.sourceType,
    currentTrack.videoUrl,
    settings.borderAudioReactive,
    settings.borderSensitivity,
  ]);

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const spotifyStatusRef = useRef(spotifyStatus);
  spotifyStatusRef.current = spotifyStatus;
  const youtubeConfiguredRef = useRef(youtubeConfigured);
  youtubeConfiguredRef.current = youtubeConfigured;
  const nextTrackFnRef = useRef<() => void>(() => {});

  const ensureSpotifySdkController = useCallback(() => {
    if (spotifySdkRef.current) return spotifySdkRef.current;
    const ctrl = new SpotifyWebPlaybackController({
      onStatus: (st) => {
        setSpotifySdkStatus(st);
      },
      onState: (st) => {
        const active = currentTrackRef.current;
        if (active.sourceType !== 'spotify') return;
        if (spotifyActiveModeRef.current !== 'sdk') return;

        const prev = spLastStateRef.current;
        const nearEndEnded =
          prev.wasPlaying &&
          prev.dur > 2 &&
          prev.pos > prev.dur - 2.5 &&
          !st.isPlaying &&
          st.positionSec < 1 &&
          prev.endedTrackId !== active.id;

        if (nearEndEnded) {
          spLastStateRef.current.endedTrackId = active.id;
          spLastStateRef.current.wasPlaying = false;
          if (repeatRef.current === 'one') {
            void spotifySdkRef.current
              ?.seek(0)
              .then(() => spotifySdkRef.current?.resume());
          } else {
            nextTrackFnRef.current();
          }
          return;
        }

        spLastStateRef.current = {
          pos: st.positionSec,
          dur: st.durationSec || prev.dur,
          wasPlaying: st.isPlaying,
          endedTrackId: st.isPlaying ? null : prev.endedTrackId,
        };

        setIsPlaying(st.isPlaying);
        setCurrentTime(st.positionSec);
        if (st.durationSec > 0) {
          setDuration(st.durationSec);
        }
      },
    });
    spotifySdkRef.current = ctrl;
    return ctrl;
  }, []);

  // Tear down Spotify Web Playback device cleanly when disconnected
  useEffect(() => {
    if (spotifyStatus && !spotifyStatus.authenticated) {
      if (spotifySdkRef.current) {
        spotifySdkRef.current.destroy();
        spotifySdkRef.current = null;
      }
      spotifyActiveModeRef.current = 'none';
      setSpotifySdkStatus('idle');
    }
  }, [spotifyStatus]);

  const startSpotifyPlayback = useCallback(
    async (target: Track) => {
      const spAuth = spotifyStatusRef.current;
      const pAudio = previewAudioRef.current;
      spotifyActiveModeRef.current = 'none';
      spLastStateRef.current = {
        pos: 0,
        dur: target.duration || 180,
        wasPlaying: false,
        endedTrackId: null,
      };

      // 1. Direct Spotify Web Playback SDK (authenticated Premium + browser DRM support)
      if (
        spAuth?.authenticated &&
        spAuth.product === 'premium' &&
        target.spotifyUri
      ) {
        const sdk = ensureSpotifySdkController();
        const ready = await sdk.init(
          isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current))
        );
        if (currentTrackRef.current.id !== target.id) return;
        if (ready) {
          const played = await sdk.playUri(target.spotifyUri);
          if (currentTrackRef.current.id !== target.id) return;
          if (played) {
            spotifyActiveModeRef.current = 'sdk';
            setIsPlaying(true);
            setPlaybackError(null);
            return;
          }
        }
      }

      // 2. 30-second MP3 preview playback if provided by Spotify catalog
      if (target.previewUrl && pAudio) {
        spotifyActiveModeRef.current = 'preview';
        pAudio.src = target.previewUrl;
        pAudio.volume = isMutedRef.current
          ? 0
          : Math.max(0, Math.min(1, volumeRef.current));
        pAudio.muted = isMutedRef.current;
        pAudio.load();
        try {
          await pAudio.play();
          if (currentTrackRef.current.id !== target.id) {
            pAudio.pause();
            return;
          }
          setIsPlaying(true);
          setPlaybackError(null);
          return;
        } catch {
          spotifyActiveModeRef.current = 'none';
        }
      }

      // 3. Lazy YouTube playback fallback preserving Spotify metadata & official artwork
      if (youtubeConfiguredRef.current) {
        setResolvingTrackId(target.id);
        try {
          const res = await resolvePlayableTrack({
            title: target.title,
            artistName: target.artistName,
            albumTitle: target.albumTitle,
            duration: target.duration,
            artwork: target.officialArtwork || target.artwork,
            recordingId: target.recordingId || target.musicBrainz?.recordingId,
            releaseGroupId: target.musicBrainz?.releaseGroupId,
            releaseType: target.releaseType,
            releaseDate: target.releaseDate,
            featuredArtists: target.featuredArtists,
          });
          if (currentTrackRef.current.id !== target.id) return;
          if (res.ok && res.track) {
            const merged: Track = {
              ...res.track,
              title: target.title || res.track.title,
              artistName: target.artistName || res.track.artistName,
              albumTitle: target.albumTitle || res.track.albumTitle,
              officialArtwork:
                target.officialArtwork || target.artwork || res.track.officialArtwork,
              artwork: target.officialArtwork || target.artwork || res.track.artwork,
              spotifyId: target.spotifyId,
              spotifyUri: target.spotifyUri,
              externalUrl: target.externalUrl,
              metadataStatus: 'verified',
              sourceLabel: 'Spotify (via YouTube)',
            };
            registerTracks([merged], true);
            setQueue((prev) =>
              prev.map((id) => (id === target.id ? merged.id : id))
            );
            verifiedSyncedTrackRef.current = null;
            setPlaybackError(null);
            setCurrentTrackId(merged.id);
            return;
          }
        } finally {
          setResolvingTrackId((cur) => (cur === target.id ? null : cur));
        }
      }

      setIsPlaying(false);
      if (!spAuth?.authenticated) {
        setPlaybackError(
          'Connect your Spotify account in Settings to play Spotify tracks.'
        );
      } else if (spAuth.product !== 'premium') {
        setPlaybackError(
          'Full Spotify Web Playback requires Spotify Premium, and no 30s preview or YouTube fallback was available for this track.'
        );
      } else {
        setPlaybackError(
          spotifySdkRef.current?.getLastMessage() ||
            'Spotify Web Playback could not start in this browser context.'
        );
      }
    },
    [ensureSpotifySdkController, registerTracks]
  );

  // Switch between Demo Audio, Authorized Local Video, YouTube IFrame, and Spotify cleanly
  const prevSourceSwitchIdRef = useRef<string | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    const previewAudio = previewAudioRef.current;
    const videoEl = localVideoElRef.current;
    if (!audio) return;

    const isSameTrack = prevSourceSwitchIdRef.current === currentTrack.id;
    prevSourceSwitchIdRef.current = currentTrack.id;

    if (currentTrack.sourceType !== 'spotify') {
      loadedSpotifyTrackIdRef.current = null;
      if (spotifyActiveModeRef.current === 'sdk') {
        void spotifySdkRef.current?.pause();
      }
      if (previewAudio && !previewAudio.paused) {
        previewAudio.pause();
      }
      spotifyActiveModeRef.current = 'none';
    }

    if (currentTrack.sourceType === 'youtube') {
      if (!audio.paused) audio.pause();
      if (videoEl && !videoEl.paused) videoEl.pause();
      if (!isSameTrack) {
        setCurrentTime(0);
        setDuration(currentTrack.duration || 180);
      }
      return;
    }

    if (currentTrack.sourceType === 'spotify') {
      if (!audio.paused) audio.pause();
      if (videoEl && !videoEl.paused) videoEl.pause();
      ytBridgeRef.current?.pause();
      if (!isSameTrack) {
        setCurrentTime(0);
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

    ytBridgeRef.current?.pause();

    if (currentTrack.videoUrl) {
      if (!audio.paused) audio.pause();
      if (loadedDemoTrackIdRef.current !== currentTrack.id) {
        loadedDemoTrackIdRef.current = currentTrack.id;
        setCurrentTime(0);
        setDuration(currentTrack.duration);
        if (videoEl) {
          videoEl.src = currentTrack.videoUrl;
          videoEl.load();
          if (shouldAutoPlayDemoRef.current) {
            ensureAudioAnalyser();
            videoEl
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          }
        }
      }
      return;
    }

    if (videoEl && !videoEl.paused) {
      videoEl.pause();
    }

    if (loadedDemoTrackIdRef.current !== currentTrack.id) {
      loadedDemoTrackIdRef.current = currentTrack.id;
      const url = localDemoProvider.resolveAudioUrl(currentTrack);
      setCurrentTime(0);
      setDuration(currentTrack.duration);

      if (url) {
        audio.src = url;
        audio.load();
        if (shouldAutoPlayDemoRef.current) {
          ensureAudioAnalyser();
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
      }
    }
  }, [currentTrack, ensureAudioAnalyser, startSpotifyPlayback]);

  // Sync volume & mute to audio, Spotify preview/SDK, authorized HTML5 video, and persistent YouTube IFrame
  useEffect(() => {
    const safeVol = Math.max(0, Math.min(1, settings.volume));
    const effectiveVol = isMuted ? 0 : safeVol;
    const audio = audioRef.current;
    if (audio) {
      audio.volume = effectiveVol;
    }
    const previewAudio = previewAudioRef.current;
    if (previewAudio) {
      previewAudio.volume = effectiveVol;
      previewAudio.muted = isMuted;
    }
    const videoEl = localVideoElRef.current;
    if (videoEl) {
      videoEl.volume = effectiveVol;
      videoEl.muted = isMuted;
    }
    if (spotifySdkRef.current && spotifySdkStatus === 'ready') {
      void spotifySdkRef.current.setVolume(effectiveVol);
    }
    if (ytBridgeRef.current) {
      try {
        ytBridgeRef.current.setVolume(Math.round(safeVol * 100));
        ytBridgeRef.current.setMuted(isMuted);
      } catch {
        // Ignore transient YouTube bridge state during initial buffering
      }
    }
  }, [settings.volume, isMuted, spotifySdkStatus]);

  const resolveAndActivateYouTubeTrack = useCallback(
    async (
      target: Track,
      options?: {
        queueSnapshot?: string[];
        direction?: 1 | -1;
        visitedIds?: Set<string>;
      }
    ) => {
      setResolvingTrackId(target.id);
      try {
        const res = await resolvePlayableTrack({
          title: target.title,
          artistName: target.artistName,
          albumTitle: target.albumTitle,
          duration: target.duration,
          artwork: target.officialArtwork || target.artwork,
          recordingId: target.recordingId || target.musicBrainz?.recordingId,
          releaseGroupId: target.musicBrainz?.releaseGroupId,
          releaseType: target.releaseType,
          releaseDate: target.releaseDate,
          featuredArtists: target.featuredArtists,
        });

        if (res.ok && res.track) {
          const resolved = res.track;
          registerTracks([resolved], true);
          setQueue((prev) =>
            prev.map((id) => (id === target.id ? resolved.id : id))
          );
          verifiedSyncedTrackRef.current = null;
          setPlaybackError(null);
          setCurrentTrackId(resolved.id);
          return;
        }

        // If advancing queue automatically and this single track wasn't found (non-quota), try next playable item
        if (
          res.status === 'not_found' &&
          options?.direction &&
          options.queueSnapshot &&
          options.queueSnapshot.length > 1
        ) {
          const visited = options.visitedIds ?? new Set<string>([target.id]);
          visited.add(target.id);
          const idx = options.queueSnapshot.indexOf(target.id);
          if (idx !== -1 && visited.size < options.queueSnapshot.length) {
            const len = options.queueSnapshot.length;
            const nextCandidateId =
              options.queueSnapshot[(idx + options.direction + len) % len];
            if (nextCandidateId && !visited.has(nextCandidateId)) {
              const candidateTrack = getTrackById(nextCandidateId);
              if (
                candidateTrack &&
                candidateTrack.sourceType === 'youtube' &&
                !candidateTrack.youtubeVideoId
              ) {
                await resolveAndActivateYouTubeTrack(candidateTrack, {
                  queueSnapshot: options.queueSnapshot,
                  direction: options.direction,
                  visitedIds: visited,
                });
                return;
              }
              if (candidateTrack) {
                verifiedSyncedTrackRef.current = null;
                setPlaybackError(null);
                shouldAutoPlayDemoRef.current = true;
                setCurrentTrackId(nextCandidateId);
                return;
              }
            }
          }
        }

        setIsPlaying(false);
        setPlaybackError(
          res.message ||
            `No embeddable YouTube playback found for "${target.title}".`
        );
      } finally {
        setResolvingTrackId((cur) => (cur === target.id ? null : cur));
      }
    },
    [registerTracks, getTrackById]
  );

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    const currentIdx = queue.indexOf(currentTrack.id);

    let nextId: string;
    if (shuffle && queue.length > 1) {
      const candidates = queue.filter((id) => id !== currentTrack.id);
      nextId = candidates[Math.floor(Math.random() * candidates.length)];
    } else if (currentIdx === -1 || currentIdx === queue.length - 1) {
      if (repeat === 'off' && currentIdx === queue.length - 1) {
        setIsPlaying(false);
        if (currentTrack.sourceType === 'demo') {
          const mediaEl = currentTrack.videoUrl
            ? localVideoElRef.current
            : audioRef.current;
          if (mediaEl) {
            mediaEl.pause();
            mediaEl.currentTime = 0;
          }
        } else if (currentTrack.sourceType === 'spotify') {
          if (spotifyActiveModeRef.current === 'sdk') {
            void spotifySdkRef.current?.pause();
          } else if (previewAudioRef.current) {
            previewAudioRef.current.pause();
            previewAudioRef.current.currentTime = 0;
          }
        } else {
          ytBridgeRef.current?.pause();
        }
        setCurrentTime(0);
        return;
      }
      nextId = queue[0];
    } else {
      nextId = queue[currentIdx + 1];
    }

    const nextTarget = getTrackById(nextId);
    if (
      nextTarget &&
      nextTarget.sourceType === 'youtube' &&
      !nextTarget.youtubeVideoId
    ) {
      void resolveAndActivateYouTubeTrack(nextTarget, {
        queueSnapshot: queue,
        direction: 1,
      });
      return;
    }

    verifiedSyncedTrackRef.current = null;
    setPlaybackError(null);
    shouldAutoPlayDemoRef.current = true;
    shouldAutoPlaySpotifyRef.current = nextTarget?.sourceType === 'spotify';
    setCurrentTrackId(nextId);
  }, [
    queue,
    currentTrack.id,
    currentTrack.sourceType,
    currentTrack.videoUrl,
    shuffle,
    repeat,
    getTrackById,
    resolveAndActivateYouTubeTrack,
  ]);
  nextTrackFnRef.current = nextTrack;

  // Bind HTML5 audio & authorized HTML5 video events
  useEffect(() => {
    const isLocalVideo = Boolean(currentTrack.videoUrl);
    const mediaEl: HTMLMediaElement | null = isLocalVideo
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return;

    const handleTimeUpdate = () => {
      if (currentTrack.sourceType === 'demo') {
        setCurrentTime(mediaEl.currentTime);
      }
    };
    const handleLoadedMetadata = () => {
      if (
        currentTrack.sourceType === 'demo' &&
        Number.isFinite(mediaEl.duration) &&
        mediaEl.duration > 0
      ) {
        setDuration(mediaEl.duration);
      }
    };
    const handleEnded = () => {
      if (currentTrack.sourceType !== 'demo') return;
      if (repeat === 'one') {
        mediaEl.currentTime = 0;
        mediaEl
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrack();
      }
    };
    const handlePlay = () => {
      if (currentTrack.sourceType === 'demo') setIsPlaying(true);
    };
    const handlePause = () => {
      if (currentTrack.sourceType === 'demo') setIsPlaying(false);
    };

    mediaEl.addEventListener('timeupdate', handleTimeUpdate);
    mediaEl.addEventListener('loadedmetadata', handleLoadedMetadata);
    mediaEl.addEventListener('ended', handleEnded);
    mediaEl.addEventListener('play', handlePlay);
    mediaEl.addEventListener('pause', handlePause);

    return () => {
      mediaEl.removeEventListener('timeupdate', handleTimeUpdate);
      mediaEl.removeEventListener('loadedmetadata', handleLoadedMetadata);
      mediaEl.removeEventListener('ended', handleEnded);
      mediaEl.removeEventListener('play', handlePlay);
      mediaEl.removeEventListener('pause', handlePause);
    };
  }, [currentTrack.sourceType, currentTrack.videoUrl, repeat, nextTrack]);

  // Bind HTML5 Spotify preview audio events separately (CORS-safe, independent of Web Audio node)
  useEffect(() => {
    const pAudio = previewAudioRef.current;
    if (!pAudio) return;

    const onTimeUpdate = () => {
      if (
        currentTrack.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview'
      ) {
        setCurrentTime(pAudio.currentTime);
      }
    };
    const onLoadedMetadata = () => {
      if (
        currentTrack.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview' &&
        Number.isFinite(pAudio.duration) &&
        pAudio.duration > 0
      ) {
        setDuration(pAudio.duration);
      }
    };
    const onEnded = () => {
      if (
        currentTrack.sourceType !== 'spotify' ||
        spotifyActiveModeRef.current !== 'preview'
      ) {
        return;
      }
      if (repeat === 'one') {
        pAudio.currentTime = 0;
        pAudio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrack();
      }
    };
    const onPlay = () => {
      if (
        currentTrack.sourceType === 'spotify' &&
        spotifyActiveModeRef.current === 'preview'
      ) {
        setIsPlaying(true);
      }
    };
    const onPause = () => {
      if (
        currentTrack.sourceType === 'spotify' &&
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
  }, [currentTrack.sourceType, repeat, nextTrack]);

  // Stable YouTube bridge registration (never recreated on volume/mute changes)
  const registerYouTubeBridge = useCallback(
    (bridge: YouTubePlayerBridge | null) => {
      ytBridgeRef.current = bridge;
      if (bridge) {
        try {
          bridge.setVolume(Math.round(volumeRef.current * 100));
          bridge.setMuted(isMutedRef.current);
        } catch {
          // Ignore transient initial setup errors
        }
      }
    },
    []
  );

  const syncYouTubePlaybackState = useCallback(
    (patch: {
      isPlaying?: boolean;
      currentTime?: number;
      duration?: number;
      ended?: boolean;
      error?: string | null;
    }) => {
      if (currentTrack.sourceType !== 'youtube') return;
      if (patch.isPlaying !== undefined) setIsPlaying(patch.isPlaying);
      if (patch.currentTime !== undefined) setCurrentTime(patch.currentTime);
      if (patch.duration !== undefined && patch.duration > 0) {
        setDuration(patch.duration);
      }
      if (patch.error !== undefined) setPlaybackError(patch.error);
      if (patch.ended) {
        if (repeat === 'one') {
          ytBridgeRef.current?.seekTo(0);
          ytBridgeRef.current?.play();
        } else {
          nextTrack();
        }
      }
    },
    [currentTrack.sourceType, repeat, nextTrack]
  );

  const togglePlay = useCallback(() => {
    setPlaybackError(null);
    if (currentTrack.sourceType === 'youtube') {
      if (isPlaying) {
        ytBridgeRef.current?.pause();
      } else {
        ytBridgeRef.current?.play();
      }
      return;
    }

    if (currentTrack.sourceType === 'spotify') {
      if (spotifyActiveModeRef.current === 'sdk') {
        if (isPlaying) {
          void spotifySdkRef.current?.pause();
          setIsPlaying(false);
        } else {
          void spotifySdkRef.current?.resume();
          setIsPlaying(true);
        }
        return;
      }
      if (spotifyActiveModeRef.current === 'preview' && previewAudioRef.current) {
        const pAudio = previewAudioRef.current;
        if (pAudio.paused) {
          pAudio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        } else {
          pAudio.pause();
          setIsPlaying(false);
        }
        return;
      }
      loadedSpotifyTrackIdRef.current = currentTrack.id;
      void startSpotifyPlayback(currentTrack);
      return;
    }

    const mediaEl: HTMLMediaElement | null = currentTrack.videoUrl
      ? localVideoElRef.current
      : audioRef.current;
    if (!mediaEl) return;
    if (mediaEl.paused) {
      ensureAudioAnalyser();
      shouldAutoPlayDemoRef.current = true;
      mediaEl
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      shouldAutoPlayDemoRef.current = false;
      mediaEl.pause();
      setIsPlaying(false);
    }
  }, [
    currentTrack,
    isPlaying,
    ensureAudioAnalyser,
    startSpotifyPlayback,
  ]);

  const playTrack = useCallback(
    (trackId: string, newQueue?: string[], trackObj?: Track) => {
      if (trackObj) {
        registerTracks([trackObj]);
      }
      const target = trackObj ?? getTrackById(trackId);
      if (!target) return;

      setPlaybackError(null);
      if (trackId !== currentTrack.id) {
        verifiedSyncedTrackRef.current = null;
      }

      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
      } else if (!queue.includes(trackId)) {
        setQueue((prev) => [trackId, ...prev]);
      }

      if (target.sourceType === 'youtube' && !target.youtubeVideoId) {
        void resolveAndActivateYouTubeTrack(target);
        return;
      }

      if (target.sourceType === 'spotify') {
        shouldAutoPlaySpotifyRef.current = true;
        loadedSpotifyTrackIdRef.current = null;
        if (trackId === currentTrack.id) {
          loadedSpotifyTrackIdRef.current = target.id;
          void startSpotifyPlayback(target);
          return;
        }
        setCurrentTrackId(trackId);
        return;
      }

      if (target.sourceType === 'demo') {
        ensureAudioAnalyser();
        const mediaEl: HTMLMediaElement | null = target.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (trackId === currentTrack.id && mediaEl) {
          mediaEl.currentTime = 0;
          shouldAutoPlayDemoRef.current = true;
          mediaEl
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
          return;
        }
        shouldAutoPlayDemoRef.current = true;
      } else if (trackId === currentTrack.id) {
        ytBridgeRef.current?.seekTo(0);
        ytBridgeRef.current?.play();
        return;
      }

      setCurrentTrackId(trackId);
    },
    [
      registerTracks,
      getTrackById,
      queue,
      ensureAudioAnalyser,
      currentTrack.id,
      resolveAndActivateYouTubeTrack,
      startSpotifyPlayback,
    ]
  );

  const playAlbum = useCallback(
    (albumId: string, startIndex = 0) => {
      const album = getAlbumById(albumId);
      if (!album || album.trackIds.length === 0) return;
      const safeIdx = Math.max(
        0,
        Math.min(startIndex, album.trackIds.length - 1)
      );
      playTrack(album.trackIds[safeIdx], [...album.trackIds]);
    },
    [getAlbumById, playTrack]
  );

  const playPlaylist = useCallback(
    (playlistId: string, startIndex = 0) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl || pl.trackIds.length === 0) return;
      const safeIdx = Math.max(
        0,
        Math.min(startIndex, pl.trackIds.length - 1)
      );
      playTrack(pl.trackIds[safeIdx], [...pl.trackIds]);
    },
    [playlists, playTrack]
  );

  const prevTrack = useCallback(() => {
    if (currentTime > 3) {
      if (currentTrack.sourceType === 'youtube') {
        ytBridgeRef.current?.seekTo(0);
      } else if (currentTrack.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.seek(0);
        } else if (previewAudioRef.current) {
          previewAudioRef.current.currentTime = 0;
        }
      } else {
        const mediaEl: HTMLMediaElement | null = currentTrack.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) mediaEl.currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }

    if (queue.length === 0) return;
    const currentIdx = queue.indexOf(currentTrack.id);
    const prevIdx = currentIdx <= 0 ? queue.length - 1 : currentIdx - 1;
    const prevId = queue[prevIdx];
    const prevTarget = getTrackById(prevId);
    if (
      prevTarget &&
      prevTarget.sourceType === 'youtube' &&
      !prevTarget.youtubeVideoId
    ) {
      void resolveAndActivateYouTubeTrack(prevTarget, {
        queueSnapshot: queue,
        direction: -1,
      });
      return;
    }

    verifiedSyncedTrackRef.current = null;
    setPlaybackError(null);
    shouldAutoPlayDemoRef.current = true;
    shouldAutoPlaySpotifyRef.current = prevTarget?.sourceType === 'spotify';
    setCurrentTrackId(prevId);
  }, [
    currentTime,
    currentTrack.sourceType,
    currentTrack.videoUrl,
    currentTrack.id,
    queue,
    getTrackById,
    resolveAndActivateYouTubeTrack,
  ]);

  const seek = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(seconds, duration || 1));
      setCurrentTime(clamped);
      if (currentTrack.sourceType === 'youtube') {
        ytBridgeRef.current?.seekTo(clamped);
      } else if (currentTrack.sourceType === 'spotify') {
        if (spotifyActiveModeRef.current === 'sdk') {
          void spotifySdkRef.current?.seek(clamped);
        } else if (previewAudioRef.current) {
          previewAudioRef.current.currentTime = clamped;
        }
      } else {
        const mediaEl: HTMLMediaElement | null = currentTrack.videoUrl
          ? localVideoElRef.current
          : audioRef.current;
        if (mediaEl) mediaEl.currentTime = clamped;
      }
    },
    [currentTrack.sourceType, currentTrack.videoUrl, duration]
  );

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(
    () =>
      setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    []
  );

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

  const addToQueue = useCallback(
    (trackId: string, trackObj?: Track) => {
      if (trackObj) registerTracks([trackObj]);
      setQueue((prev) => [...prev, trackId]);
    },
    [registerTracks]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const resetQueueToAlbum = useCallback(
    (albumId: string) => {
      const album = getAlbumById(albumId);
      if (!album) return;
      setQueue([...album.trackIds]);
    },
    [getAlbumById]
  );

  const replaceCurrentTrackMedia = useCallback(
    (replacement: Track) => {
      const merged: Track = {
        ...replacement,
        title: currentTrack.title || replacement.title,
        artistName: currentTrack.artistName || replacement.artistName,
        albumTitle: currentTrack.albumTitle || replacement.albumTitle,
        officialArtwork:
          currentTrack.officialArtwork ?? replacement.officialArtwork,
        artwork:
          currentTrack.officialArtwork ||
          replacement.artwork ||
          currentTrack.artwork,
        musicBrainz: currentTrack.musicBrainz ?? replacement.musicBrainz,
        metadataStatus:
          currentTrack.metadataStatus === 'verified' ||
          currentTrack.metadataStatus === 'manual'
            ? currentTrack.metadataStatus
            : replacement.metadataStatus,
      };
      registerTracks([merged], true);
      setPlaybackError(null);
      setQueue((prev) =>
        prev.map((id) => (id === currentTrack.id ? merged.id : id))
      );
      setCurrentTrackId(merged.id);
    },
    [currentTrack, registerTracks]
  );

  // Lyrics Offset & Manual Overrides (persisted per YouTube video ID and lyrics version)
  const setLyricsOffset = useCallback(
    (offsetSec: number) => {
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
    [currentTrack.id, activeLyricsVersionKey]
  );

  const adjustLyricsOffset = useCallback(
    (deltaSec: number) => {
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
    [currentTrack.id, lyricsOffset, activeLyricsVersionKey]
  );

  const selectManualLyricsCandidate = useCallback(
    (candidate: LyricsCandidate) => {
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
    [currentTrack.id]
  );

  const clearManualLyricsSelection = useCallback(() => {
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
  }, [currentTrack.id]);

  const updateTrackMetadataOverride = useCallback(
    (trackId: string, override: TrackMetadataOverride) => {
      verifiedSyncedTrackRef.current = null;
      setMetadataOverrides((prev) => ({
        ...prev,
        [trackId]: override,
      }));
      // Reset manual lyrics selection so automatic lookup re-runs with corrected metadata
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
      initialTrack?: Track | string
    ): Playlist => {
      let initialTrackId: string | undefined;
      if (typeof initialTrack === 'string') {
        initialTrackId = initialTrack;
      } else if (initialTrack) {
        registerTracks([initialTrack]);
        initialTrackId = initialTrack.id;
      }

      const trimmed = name.trim() || 'Untitled Playlist';
      const created: Playlist = {
        id: `pl-${Date.now()}`,
        name: trimmed,
        description: description.trim(),
        trackIds: initialTrackId ? [initialTrackId] : [],
        createdAt: Date.now(),
      };
      setPlaylists((prev) => [created, ...prev]);
      return created;
    },
    [registerTracks]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, name: string, description?: string) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name: name.trim() || pl.name,
                description:
                  description !== undefined
                    ? description.trim()
                    : pl.description,
              }
            : pl
        )
      );
    },
    []
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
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
            ? { ...pl, trackIds: [...pl.trackIds, trackId] }
            : pl
        )
      );
    },
    [registerTracks]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, index: number) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((_, idx) => idx !== index),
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
          return { ...pl, trackIds: next };
        })
      );
    },
    []
  );

  // Navigation
  const navigateTo = useCallback(
    (
      view: AppView,
      params?: {
        albumId?: string;
        artistId?: string;
        artistName?: string;
        playlistId?: string;
        youtubePlaylistId?: string;
        youtubeChannelId?: string;
        mbReleaseId?: string;
      }
    ) => {
      setHistory((prev) => [
        ...prev.slice(-15),
        {
          view: activeView,
          albumId: selectedAlbumId,
          artistId: selectedArtistId,
          artistName: selectedArtistName,
          playlistId: selectedPlaylistId,
          youtubePlaylistId: selectedYouTubePlaylistId,
          youtubeChannelId: selectedYouTubeChannelId,
          mbReleaseId: selectedMbReleaseId,
        },
      ]);
      setActiveView(view);
      setSelectedAlbumId(params?.albumId ?? null);
      setSelectedArtistId(params?.artistId ?? null);
      setSelectedArtistName(params?.artistName ?? null);
      setSelectedPlaylistId(params?.playlistId ?? null);
      setSelectedYouTubePlaylistId(params?.youtubePlaylistId ?? null);
      setSelectedYouTubeChannelId(params?.youtubeChannelId ?? null);
      setSelectedMbReleaseId(params?.mbReleaseId ?? null);

      if (view !== 'home' && settings.visualMode !== 'normal') {
        setSettings((prev) => ({ ...prev, visualMode: 'normal' }));
      }
    },
    [
      activeView,
      selectedAlbumId,
      selectedArtistId,
      selectedArtistName,
      selectedPlaylistId,
      selectedYouTubePlaylistId,
      selectedYouTubeChannelId,
      selectedMbReleaseId,
      settings.visualMode,
    ]
  );

  const goBack = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) {
        setActiveView('home');
        setSelectedAlbumId(null);
        setSelectedArtistId(null);
        setSelectedArtistName(null);
        setSelectedPlaylistId(null);
        setSelectedYouTubePlaylistId(null);
        setSelectedYouTubeChannelId(null);
        setSelectedMbReleaseId(null);
        return prev;
      }
      const last = prev[prev.length - 1];
      setActiveView(last.view);
      setSelectedAlbumId(last.albumId);
      setSelectedArtistId(last.artistId);
      setSelectedArtistName(last.artistName);
      setSelectedPlaylistId(last.playlistId);
      setSelectedYouTubePlaylistId(last.youtubePlaylistId);
      setSelectedYouTubeChannelId(last.youtubeChannelId);
      setSelectedMbReleaseId(last.mbReleaseId);
      return prev.slice(0, -1);
    });
  }, []);

  // Settings
  const updateSettings = useCallback((patch: Partial<VybeSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      // Keep per-preset clockConfig synchronized when legacy top-level clock fields change
      if (
        patch.showClock !== undefined ||
        patch.clockFormat !== undefined ||
        patch.clockOpacity !== undefined
      ) {
        const preset = next.layoutPreset;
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
      return next;
    });
  }, []);

  const setVisualMode = useCallback((visualMode: VisualMode) => {
    setSettings((prev) => ({ ...prev, visualMode }));
  }, []);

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

  const setLayoutPreset = useCallback((preset: LayoutPresetId) => {
    // Switching presets must NEVER interrupt playback, reload tracks, or clear queue/lyrics
    setSelectedLayoutModule(null);
    setSettings((prev) => {
      const presetClock =
        prev.clockByPreset[preset] ?? createDefaultClockConfig(preset);
      return {
        ...prev,
        layoutPreset: preset,
        showClock: presetClock.visible,
        clockFormat: presetClock.format,
        clockOpacity: presetClock.opacity,
      };
    });
  }, []);

  const getModuleGeometry = useCallback(
    (moduleId: LayoutModuleId): PanelGeometry => {
      const preset = settings.layoutPreset;
      const custom = settings.layoutsByPreset?.[preset]?.[moduleId];
      const base = custom ?? getModuleDefaultGeometry(preset, moduleId);
      return clampGeometry(moduleId, base);
    },
    [settings.layoutPreset, settings.layoutsByPreset]
  );

  const updateModuleGeometry = useCallback(
    (moduleId: LayoutModuleId, patch: Partial<PanelGeometry>) => {
      setSettings((prev) => {
        const preset = prev.layoutPreset;
        const current =
          prev.layoutsByPreset?.[preset]?.[moduleId] ??
          getModuleDefaultGeometry(preset, moduleId);
        const merged = clampGeometry(moduleId, { ...current, ...patch });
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
    []
  );

  const resetSelectedModule = useCallback(() => {
    if (!selectedLayoutModule) return;
    setSettings((prev) => {
      const preset = prev.layoutPreset;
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
  }, [selectedLayoutModule]);

  const resetCurrentLayout = useCallback(() => {
    setSelectedLayoutModule(null);
    setSettings((prev) => {
      const preset = prev.layoutPreset;
      const nextLayouts = { ...prev.layoutsByPreset };
      delete nextLayouts[preset];
      return {
        ...prev,
        layoutsByPreset: nextLayouts,
      };
    });
  }, []);

  const resetAllLayouts = useCallback(() => {
    setSelectedLayoutModule(null);
    setSettings((prev) => ({
      ...prev,
      layoutsByPreset: {},
    }));
  }, []);

  const activeClockConfig: ClockConfig = useMemo(() => {
    const preset = settings.layoutPreset;
    const stored = settings.clockByPreset?.[preset];
    if (stored) {
      return stored;
    }
    return {
      ...createDefaultClockConfig(preset),
      visible: settings.showClock,
      format: settings.clockFormat,
      opacity: settings.clockOpacity,
    };
  }, [
    settings.layoutPreset,
    settings.clockByPreset,
    settings.showClock,
    settings.clockFormat,
    settings.clockOpacity,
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

  // Floating Video Window customization & safe hide/restore (pauses YouTube when hidden)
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

  const toggleVideoWindowHidden = useCallback(
    (explicitHidden?: boolean) => {
      setSettings((prev) => {
        const nextHidden =
          explicitHidden !== undefined
            ? explicitHidden
            : !prev.videoWindow.hidden;
        if (nextHidden && currentTrack.sourceType === 'youtube') {
          ytBridgeRef.current?.pause();
        }
        return {
          ...prev,
          videoWindow: {
            ...prev.videoWindow,
            hidden: nextHidden,
            minimized: nextHidden ? prev.videoWindow.minimized : false,
          },
        };
      });
    },
    [currentTrack.sourceType]
  );

  const toggleVideoWindowMinimized = useCallback(
    (explicitMin?: boolean) => {
      setSettings((prev) => ({
        ...prev,
        videoWindow: clampVideoWindow({
          ...prev.videoWindow,
          minimized:
            explicitMin !== undefined
              ? explicitMin
              : !prev.videoWindow.minimized,
        }),
      }));
    },
    []
  );

  // Configurable 3s / 5s Auto-hide timer (always paused while Edit Layout or menus are active)
  const autoHideDelayMs =
    settings.visibilityMode === 'auto-3s'
      ? 3000
      : settings.visibilityMode === 'auto-5s'
        ? 5000
        : 0;

  useEffect(() => {
    if (autoHideDelayMs === 0 || isEditingLayout) {
      setAutoHidden(false);
      return;
    }

    let timeoutId: number | null = null;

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

    const scheduleHide = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (
        menuInteracting ||
        isEditingLayout ||
        activeView === 'settings' ||
        isInputFocused()
      ) {
        setAutoHidden(false);
        return;
      }
      timeoutId = window.setTimeout(() => {
        if (!isInputFocused() && !isEditingLayout) {
          setAutoHidden(true);
        }
      }, autoHideDelayMs);
    };

    const handleActivity = () => {
      setAutoHidden(false);
      scheduleHide();
    };

    scheduleHide();

    window.addEventListener('pointermove', handleActivity, { passive: true });
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('wheel', handleActivity, { passive: true });

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('pointermove', handleActivity);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('wheel', handleActivity);
    };
  }, [autoHideDelayMs, menuInteracting, isEditingLayout, activeView]);

  const revealControls = useCallback(() => {
    setAutoHidden(false);
    setManualHidden(false);
  }, []);

  const hideControlsManually = useCallback(() => {
    if (settings.visibilityMode === 'manual-immersive' && !isEditingLayout) {
      setManualHidden(true);
    }
  }, [settings.visibilityMode, isEditingLayout]);

  const isUiHidden = isEditingLayout
    ? false
    : settings.visibilityMode === 'auto-3s' ||
        settings.visibilityMode === 'auto-5s'
      ? autoHidden
      : settings.visibilityMode === 'manual-immersive'
        ? manualHidden
        : false;

  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);

  // Keep DEFAULT_LAYOUT_GEOMETRIES referenced so module defaults always stay aligned
  void DEFAULT_LAYOUT_GEOMETRIES;

  const value: VybeContextValue = {
    tracks,
    albums,
    artists,
    localAudioTracks,
    carouselEntries,
    artistReleasesLoading,
    youtubeConfigured,
    youtubeNotice,
    discoveredYouTubeTracks,
    spotifyStatus,
    spotifySdkStatus,
    spotifySdkReady,
    refreshSpotifyStatus,
    resolvingTrackId,
    registerTracks,
    getTrackById,
    getAlbumById,
    getArtistById,
    currentTrack,
    currentAlbum,
    queue,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    isMuted,
    isQueueOpen,
    setIsQueueOpen,
    playbackError,
    clearPlaybackError,
    registerYouTubeBridge,
    syncYouTubePlaybackState,
    togglePlay,
    playTrack,
    playAlbum,
    playPlaylist,
    nextTrack,
    prevTrack,
    seek,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    resetQueueToAlbum,
    replaceCurrentTrackMedia,
    lyricsState,
    lyricsOffset,
    setLyricsOffset,
    adjustLyricsOffset,
    selectManualLyricsCandidate,
    clearManualLyricsSelection,
    updateTrackMetadataOverride,
    readAudioBands,
    audioAnalyserAvailable,
    playLocalMediaFile: (file: File) => {
      const url = URL.createObjectURL(file);
      const isVideoFile =
        file.type.startsWith('video/') ||
        /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const parts = cleanName.split(/\s+[-–—]\s+/);
      const artistName =
        parts.length >= 2
          ? parts[0].trim()
          : isVideoFile
            ? 'Local Video'
            : 'Local Audio';
      const title =
        parts.length >= 2 ? parts.slice(1).join(' - ').trim() : cleanName;
      const trackId = `local-${Date.now()}`;
      const localTrack: Track = {
        id: trackId,
        sourceType: 'demo',
        mediaKind: isVideoFile ? 'video' : 'audio',
        audioUrl: isVideoFile ? undefined : url,
        videoUrl: isVideoFile ? url : undefined,
        title: title || (isVideoFile ? 'Local Video' : 'Local Audio Track'),
        artistId: 'art-local',
        artistName: artistName || 'Local File',
        albumId: DEMO_ALBUMS[0].id,
        albumTitle: isVideoFile ? 'Authorized HTML5 Video' : 'Local Audio Session',
        trackNumber: 1,
        duration: 180,
        artwork: DEMO_ALBUMS[0].artwork,
        genre: isVideoFile ? 'HTML5 Video' : 'Local File',
        sourceLabel: isVideoFile
          ? 'Authorized HTML5 Video (Fullscreen + Web Audio Analyser)'
          : 'Authorized Local File (Web Audio Analyser)',
        lyrics: null,
      };
      setLocalAudioTracks((prev) => [localTrack, ...prev]);
      ensureAudioAnalyser();
      shouldAutoPlayDemoRef.current = true;
      setPlaybackError(null);
      if (isVideoFile) {
        setSettings((prev) => ({ ...prev, backgroundMode: 'video' }));
      }
      setQueue((prev) => [trackId, ...prev]);
      setCurrentTrackId(trackId);
    },
    playLocalAudioFile: (file: File) => {
      const url = URL.createObjectURL(file);
      const isVideoFile =
        file.type.startsWith('video/') ||
        /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const parts = cleanName.split(/\s+[-–—]\s+/);
      const artistName =
        parts.length >= 2
          ? parts[0].trim()
          : isVideoFile
            ? 'Local Video'
            : 'Local Audio';
      const title =
        parts.length >= 2 ? parts.slice(1).join(' - ').trim() : cleanName;
      const trackId = `local-${Date.now()}`;
      const localTrack: Track = {
        id: trackId,
        sourceType: 'demo',
        mediaKind: isVideoFile ? 'video' : 'audio',
        audioUrl: isVideoFile ? undefined : url,
        videoUrl: isVideoFile ? url : undefined,
        title: title || (isVideoFile ? 'Local Video' : 'Local Audio Track'),
        artistId: 'art-local',
        artistName: artistName || 'Local File',
        albumId: DEMO_ALBUMS[0].id,
        albumTitle: isVideoFile ? 'Authorized HTML5 Video' : 'Local Audio Session',
        trackNumber: 1,
        duration: 180,
        artwork: DEMO_ALBUMS[0].artwork,
        genre: isVideoFile ? 'HTML5 Video' : 'Local File',
        sourceLabel: isVideoFile
          ? 'Authorized HTML5 Video (Fullscreen + Web Audio Analyser)'
          : 'Authorized Local File (Web Audio Analyser)',
        lyrics: null,
      };
      setLocalAudioTracks((prev) => [localTrack, ...prev]);
      ensureAudioAnalyser();
      shouldAutoPlayDemoRef.current = true;
      setPlaybackError(null);
      if (isVideoFile) {
        setSettings((prev) => ({ ...prev, backgroundMode: 'video' }));
      }
      setQueue((prev) => [trackId, ...prev]);
      setCurrentTrackId(trackId);
    },
    registerLocalVideoElement,
    carouselIndex,
    setCarouselIndex,
    favorites,
    savedAlbums,
    playlists,
    isFavoriteTrack,
    toggleFavoriteTrack,
    isAlbumSaved,
    toggleSaveAlbum,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedArtistName,
    selectedPlaylistId,
    selectedYouTubePlaylistId,
    selectedYouTubeChannelId,
    selectedMbReleaseId,
    searchQuery,
    setSearchQuery,
    canGoBack: history.length > 0 || activeView !== 'home',
    goBack,
    navigateTo,
    settings,
    updateSettings,
    setVisualMode,
    setBackgroundMode,
    setVisibilityMode,
    activePalette,
    isEditingLayout,
    setIsEditingLayout,
    selectedLayoutModule,
    setSelectedLayoutModule,
    snapToGrid,
    setSnapToGrid,
    preventLayoutOverlap,
    setPreventLayoutOverlap,
    setLayoutPreset,
    getModuleGeometry,
    updateModuleGeometry,
    resetSelectedModule,
    resetCurrentLayout,
    resetAllLayouts,
    activeClockConfig,
    updateClockConfig,
    resetClockForPreset,
    updateVideoWindow,
    resetVideoWindow,
    toggleVideoWindowHidden,
    toggleVideoWindowMinimized,
    isUiHidden,
    revealControls,
    hideControlsManually,
    setMenuInteracting,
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
