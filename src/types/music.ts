export type VisualMode = 'normal' | 'canvas-lyrics' | 'lyrics-only';

export type BackgroundMode = 'visualizer' | 'video';

export type VisibilityMode =
  | 'always'
  | 'auto-3s'
  | 'auto-5s'
  | 'manual-immersive';

export type ClockFormat = '12h' | '24h';

export type RepeatMode = 'off' | 'all' | 'one';

export type AppView =
  | 'home'
  | 'search'
  | 'library'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'yt-playlist'
  | 'yt-channel'
  | 'mb-album'
  | 'settings';

export type RGBTuple = [number, number, number];

export interface ThemePalette {
  primary: RGBTuple;
  secondary: RGBTuple;
  accent: RGBTuple;
  glow: RGBTuple;
  deep?: RGBTuple;
}

export type LyricStylePreset =
  | 'curved-carousel'
  | 'cinematic-3d'
  | 'floating-depth'
  | 'cinematic-reveal'
  | 'smooth-flow'
  | 'karaoke-glow'
  | 'minimal';

export type LyricSizeLevel = 'small' | 'medium' | 'large';
export type LyricIntensityLevel = 'low' | 'medium' | 'high';

export interface AudioBandLevels {
  bass: number; // 0..1 normalized low-frequency energy
  mid: number; // 0..1 normalized mid-frequency energy
  treble: number; // 0..1 normalized high-frequency energy
  overall: number; // 0..1 RMS loudness
  transient: number; // 0..1 onset/transient intensity
  spectrum: number[]; // normalized multi-band spectrum slices (0..1)
  live: boolean; // true only when real AnalyserNode is reading active accessible audio
}

export interface LyricWordTiming {
  time: number;
  endTime?: number;
  text: string;
}

export interface LyricLine {
  time: number;
  text: string;
  words?: LyricWordTiming[];
}

export interface LyricsCandidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration: number;
  synced: boolean;
  instrumental: boolean;
  lines: LyricLine[] | null;
  plainLyrics: string | null;
  score?: number;
}

export interface LyricsState {
  status: 'idle' | 'loading' | 'loaded' | 'missing' | 'error';
  synced: boolean;
  instrumental: boolean;
  lines: LyricLine[] | null;
  plainLyrics: string | null;
  source?: string;
  matchedTrack?: string;
  matchedArtist?: string;
  matchedAlbum?: string;
  candidates?: LyricsCandidate[];
  isManualSelection?: boolean;
  errorMessage?: string;
}

export interface TrackLyricsOverride {
  selectedCandidateId?: number;
  customTitle?: string;
  customArtist?: string;
  synced?: boolean;
  lines?: LyricLine[] | null;
  plainLyrics?: string | null;
  matchedTrack?: string;
  matchedArtist?: string;
  offsetSec: number;
  offsetsByVersion?: Record<string, number>;
}

export interface TrackMetadataOverride {
  title: string;
  artistName: string;
  featuredArtists?: string[];
  albumTitle?: string;
}

export interface MusicBrainzInfo {
  recordingId?: string;
  artistId?: string;
  releaseGroupId?: string;
  releaseId?: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface MusicBrainzReleaseGroup {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  primaryType: 'Album' | 'Single' | 'EP' | string;
  releaseDate: string;
  artwork: string | null;
}

export interface MusicBrainzReleaseTrack {
  id: string;
  recordingId: string;
  trackNumber: number;
  title: string;
  artistName: string;
  duration: number;
}

export interface ArtistCollaboration {
  id: string;
  recordingId: string;
  title: string;
  artistCredit: string;
  partnerArtists: string[];
  duration: number;
  releaseDate: string;
}

export interface ArtistProfileData {
  artistId: string | null;
  name: string;
  origin: string;
  activeYears: string;
  disambiguation: string;
  genres: string[];
  bio: string | null;
  bioSource: string | null;
  image: string | null;
  imageSource: string | null;
  popularityBasis: 'youtube-views' | 'discovery-order' | 'musicbrainz-recordings';
  popularTracks: Track[];
  musicVideos: Track[];
  albums: MusicBrainzReleaseGroup[];
  eps: MusicBrainzReleaseGroup[];
  singles: MusicBrainzReleaseGroup[];
  singlesAndEps: MusicBrainzReleaseGroup[];
  collaborations: ArtistCollaboration[];
}

export interface SynthProfile {
  rootHz: number;
  progression: number[][];
  tempoBpm: number;
  warmth: number;
}

export type TrackSourceType = 'youtube' | 'demo' | 'spotify';

export interface Track {
  id: string;
  sourceType: TrackSourceType;
  youtubeVideoId?: string;
  spotifyId?: string;
  spotifyUri?: string;
  previewUrl?: string | null;
  externalUrl?: string | null;
  embeddable?: boolean;
  isOfficialHint?: boolean;
  title: string;
  originalTitle?: string;
  originalChannel?: string;
  featuredArtists?: string[];
  artistId: string;
  artistName: string;
  channelId?: string;
  albumId: string;
  albumTitle: string;
  releaseType?: string;
  releaseDate?: string;
  trackNumber: number;
  duration: number;
  artwork: string;
  officialArtwork?: string | null;
  youtubeArtwork?: string;
  musicBrainz?: MusicBrainzInfo;
  recordingId?: string;
  resolutionStatus?: 'resolved' | 'unresolved' | 'resolving';
  metadataStatus?: 'pending' | 'verified' | 'unmatched' | 'manual';
  genre: string;
  sourceLabel: string;
  youtubeViewCount?: number | null;
  lyrics: LyricLine[] | null;
  synth?: SynthProfile;
  audioUrl?: string;
  videoUrl?: string;
  mediaKind?: 'audio' | 'video';
}

export interface Album {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  year: number;
  genre: string;
  artwork: string;
  description: string;
  fallbackPalette: ThemePalette;
  trackIds: string[];
}

export interface Artist {
  id: string;
  name: string;
  origin: string;
  activeYears: string;
  genres: string[];
  bio: string;
  artwork: string;
  accentColor: string;
  albumIds: string[];
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: number;
}

export interface YouTubePlaylistSummary {
  id: string;
  title: string;
  channelTitle: string;
  description: string;
  artwork: string;
}

export interface YouTubeChannelSummary {
  id: string;
  name: string;
  description: string;
  artwork: string;
}

export interface YouTubeSearchResponse {
  videos: Track[];
  playlists: YouTubePlaylistSummary[];
  channels: YouTubeChannelSummary[];
  nextPageToken: string | null;
}

export type LayoutPresetId =
  | 'cinematic-minimal'
  | 'orbit-player'
  | 'floating-studio'
  | 'music-hub'
  | 'artist-studio'
  | 'legacy';

export type LayoutModuleId =
  | 'clock'
  | 'queue'
  | 'carousel'
  | 'orbit'
  | 'controls'
  | 'progress'
  | 'lyrics'
  | 'nowPlaying'
  | 'sourceSelector'
  | 'searchPanel'
  | 'artistInfo'
  | 'artistTracks'
  | 'artistReleases';

export interface PanelGeometry {
  xPct: number; // 0..100 center or top-left anchor depending on module, normalized to viewport width
  yPct: number; // 0..100 normalized to viewport height
  wPct?: number; // optional width in % of viewport
  hPct?: number; // optional height in % of viewport
  visible?: boolean;
}

export type ClockFontStyle =
  | 'cinematic-thin'
  | 'crystal-glass'
  | 'neon-glow'
  | 'digital-minimal'
  | 'bold-modern'
  | 'classic-elegant';

export type ClockSizePreset = 'small' | 'medium' | 'large' | 'xlarge';

export type ClockColorSource = 'song' | 'artwork' | 'custom';

export interface ClockConfig {
  visible: boolean;
  format: ClockFormat;
  showSeconds: boolean;
  showDate: boolean;
  dateSize: number; // 10..20 px
  fontStyle: ClockFontStyle;
  sizePreset: ClockSizePreset;
  fontSizePx: number; // 44..168 px
  letterSpacingEm: number; // -0.04..0.24
  scaleX: number; // 0.75..1.35 (readable proportions)
  scaleY: number; // 0.75..1.35
  lineHeight: number; // 0.78..1.25
  colorSource: ClockColorSource;
  customColor: string; // hex
  gradientText: boolean;
  opacity: number; // 20..100
  glassPanel: boolean;
  glassTransparency: number; // 0..80
  glowIntensity: number; // 0..100
  shadowDepth: number; // 0..100
  extrusion: number; // 0..100
  reflectionIntensity: number; // 0..100
  backdropContrast: number; // 0..100
}

export type MusicSourceFilter = 'all' | 'youtube' | 'spotify' | 'local-demo';

export type VideoSizePreset = 'small' | 'medium' | 'large' | 'custom';

export type VideoDockCorner =
  | 'free'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface VideoWindowState {
  xPct: number; // left edge % of viewport (0..100)
  yPct: number; // top edge % of viewport (0..100)
  widthPx: number;
  heightPx: number;
  sizePreset: VideoSizePreset;
  dockCorner: VideoDockCorner;
  minimized: boolean;
  hidden: boolean;
  hasCustomPosition: boolean;
  showSongInfo: boolean;
}

export interface VybeSettings {
  visualMode: VisualMode;
  backgroundMode: BackgroundMode;
  visibilityMode: VisibilityMode;
  layoutPreset: LayoutPresetId;
  layoutsByPreset: Partial<
    Record<LayoutPresetId, Partial<Record<LayoutModuleId, PanelGeometry>>>
  >;
  clockByPreset: Partial<Record<LayoutPresetId, ClockConfig>>;
  videoWindow: VideoWindowState;
  activeMusicSource: MusicSourceFilter;
  orbitProgressRing: boolean;
  showClock: boolean;
  clockFormat: ClockFormat;
  clockOpacity: number; // 20-100
  borderEnabled: boolean;
  borderIntensity: number; // 0-100
  borderAudioReactive: boolean;
  borderSensitivity: number; // 0-100
  borderGlowIntensity: number; // 0-100
  borderWaveAmplitude: number; // 0-100
  showAudioDiagnostic: boolean;
  backgroundIntensity: number; // 0-100
  lyricsStyle: LyricStylePreset;
  lyricsFontSize: LyricSizeLevel;
  lyricsAnimationIntensity: LyricIntensityLevel;
  lyricsBackdropContrast: LyricIntensityLevel;
  lyricsInactiveOpacity: number; // 15-75
  reducedMotion: boolean;
  volume: number; // 0-1
}

export type ProviderId =
  | 'youtube'
  | 'local-demo'
  | 'spotify'
  | 'apple-music'
  | 'soundcloud';

export interface MusicProviderCapabilityDetails {
  search: boolean;
  metadata: boolean;
  artwork: boolean;
  artistProfiles: boolean;
  albumDiscovery: boolean;
  playback: boolean;
}

export interface MusicProviderInfo {
  id: ProviderId;
  name: string;
  status: 'connected' | 'not-configured' | 'pending-configuration';
  description: string;
  authRequirement: string;
  requiresSubscription?: boolean;
  configReason?: string | null;
  capabilities: ('search' | 'playback' | 'metadata')[];
  capabilityDetails: MusicProviderCapabilityDetails;
}

export interface SpotifyStatusInfo {
  configured: boolean;
  hasClientId: boolean;
  hasRedirectUri: boolean;
  authenticated: boolean;
  displayName: string | null;
  product: string | null;
  expiresAt: number | null;
  callbackPath: string;
  redirectOrigin?: string | null;
  missingEnvVars?: string[];
  reason: string | null;
  requiredEnvVars: string[];
}

export interface VybeDiagnosticsSnapshot {
  youtube: {
    configured: boolean;
    quotaExhausted: boolean;
    quotaExhaustedUntil: number | null;
    cooldownActive: boolean;
    cooldownUntil: number | null;
    quotaResetHint: string | null;
    dateKeyPT: string;
    requestsMade: number;
    estimatedUnitsUsed: number;
    dailyLimitReference: number;
    requestsByEndpoint: Record<string, number>;
    cacheHits: number;
    cacheMisses: number;
    staleHits: number;
    negativeHits: number;
    duplicatesPrevented: number;
    retriesPerformed: number;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    lastErrorAt: number | null;
    cacheEntries: number;
    staleEntries: number;
    timestamp: number;
  };
  spotify: SpotifyStatusInfo;
  cache: {
    memoryEntries: number;
    persistentEntries: number;
    inflightRequests: number;
  };
  client: {
    cacheHits: number;
    cacheMisses: number;
    negativeHits: number;
    duplicatesPrevented: number;
    totalRequests: number;
    quotaBlockedSkips: number;
    lastError: string | null;
    indexedDbEntries: number;
    activeProvider: string;
  };
  timestamp: number;
}
