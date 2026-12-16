export type VisualMode = 'normal' | 'canvas-lyrics' | 'lyrics-only' | 'cinema';

export type CinemaSubMode = 'canvas' | 'ambient' | 'lyrics';

export type CinemaLyricsPosition = 'upper' | 'center' | 'lower';

export type CanvasLayout = 'original' | 'lateral' | 'diffuse' | 'stage' | 'fullscreen';

export type CanvasBackgroundMode = 'spotify-canvas' | 'reactive';

export type BackgroundMode = 'visualizer' | 'static-artwork' | 'video';

export type LibraryTabId =
  | 'favorites'
  | 'playlists'
  | 'albums'
  | 'history'
  | 'local'
  | 'podcasts';

export type VisibilityMode =
  | 'always'
  | 'auto-3s'
  | 'auto-5s'
  | 'auto-10s'
  | 'auto-15s'
  | 'manual-immersive';

export type ClockFormat = '12h' | '24h';

export type RepeatMode = 'off' | 'all' | 'one';

export type AppView =
  | 'home'
  | 'discover'
  | 'search'
  | 'library'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'podcasts'
  | 'podcast'
  | 'replay'
  | 'rankings'
  | 'rooms'
  | 'settings';

export type HomeSurfaceMode = 'stage' | 'feed';

export type RGBTuple = [number, number, number];

export interface ThemePalette {
  primary: RGBTuple;
  secondary: RGBTuple;
  accent: RGBTuple;
  glow: RGBTuple;
  deep?: RGBTuple;
}

export type ClassicLyricStylePreset =
  | 'curved-carousel'
  | 'cinematic-3d'
  | 'floating-depth'
  | 'cinematic-reveal'
  | 'smooth-flow'
  | 'karaoke-glow'
  | 'minimal';

export type KineticLyricStylePreset =
  | 'cinematic-kinetic'
  | 'spatial-typography'
  | 'cinematic-impact'
  | 'dimension-echo'
  | 'editorial-motion'
  | 'holographic-3d'
  | 'brutalist-type'
  | 'kinetic-split'
  | 'retro-vhs'
  | 'typewriter-cinema'
  | 'word-explosion'
  | 'vertical-flow';

export type LyricStylePreset =
  | ClassicLyricStylePreset
  | KineticLyricStylePreset;

export type LyricFontFamilyId =
  | 'default'
  | 'outfit'
  | 'anton'
  | 'antonio'
  | 'barlow-condensed'
  | 'syne'
  | 'playfair-display'
  | 'cormorant-garamond'
  | 'caveat'
  | 'chakra-petch'
  | 'unbounded'
  | 'jetbrains-mono'
  | 'plus-jakarta';

export type LyricTextAlign = 'left' | 'center' | 'right' | 'asymmetric';
export type LyricTextPosition = 'upper' | 'center' | 'lower';
export type LyricColorMode = 'adaptive' | 'white' | 'custom';
export type LyricContrastTreatment = 'none' | 'shadow' | 'scrim';

export interface LyricStyleCustomization {
  fontFamily: LyricFontFamilyId;
  fontWeight: 300 | 400 | 500 | 600 | 700 | 800;
  fontSizeScale: number; // 70..170 (%)
  animationSpeed: number; // 0.5..1.8 (multiplier)
  animationIntensity: LyricIntensityLevel;
  textAlign: LyricTextAlign;
  textPosition: LyricTextPosition;
  perspectiveDepth: number; // 0..100
  glowIntensity: number; // 0..100
  blurIntensity: number; // 0..100
  letterSpacing: number; // -0.06..0.2 (em)
  lineSpacing: number; // 0.95..1.75
  colorMode: LyricColorMode;
  customColor: string; // #RRGGBB
  contrastTreatment: LyricContrastTreatment;
  typewriterJitter?: boolean;
  chromaticSplit?: number; // 0..100
}

export type LyricStyleConfigMap = Partial<
  Record<LyricStylePreset, Partial<LyricStyleCustomization>>
>;

export type LyricSizeLevel =
  | 'small'
  | 'medium'
  | 'large'
  | 'xlarge'
  | 'custom';
export type LyricIntensityLevel = 'low' | 'medium' | 'high';

export type MobileLyricsAnimationStyle =
  | 'smooth-flow'
  | 'soft-fade'
  | 'floating'
  | 'focus'
  | 'minimal';

export type MobileLyricsSpacing = 'compact' | 'normal' | 'spacious';

export type MobileLyricsSpeed = 'slow' | 'normal' | 'fast';

export type MobileLyricsEmphasis = 'subtle' | 'balanced' | 'strong';

export type MobileLyricsPosition = 'above-center' | 'center' | 'below-center';

export interface MobileCanvasLyricsConfig {
  fontSizeScale: number; // 85..150 (%)
  lineSpacing: MobileLyricsSpacing;
  animationStyle: MobileLyricsAnimationStyle;
  animationSpeed: MobileLyricsSpeed;
  emphasis: MobileLyricsEmphasis;
  position: MobileLyricsPosition;
}

export type CarouselContentType = 'albums' | 'songs';

export type LibraryPlaylistSortMode =
  | 'recently-played'
  | 'most-played'
  | 'alphabetical'
  | 'recently-added';

export interface PlaylistUsageRecord {
  playlistId: string;
  kind: 'local' | 'spotify';
  playCount: number;
  lastPlayedAt: number;
}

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

export interface SynthProfile {
  rootHz: number;
  progression: number[][];
  tempoBpm: number;
  warmth: number;
}

export type TrackSourceType = 'spotify' | 'local' | 'podcast';

export interface SpotifyArtistRef {
  id: string;
  spotifyId: string;
  name: string;
}

export interface Track {
  id: string;
  sourceType: TrackSourceType;
  spotifyId?: string;
  spotifyUri?: string;
  isrc?: string;
  isPlayable?: boolean;
  explicit?: boolean;
  previewUrl?: string | null;
  highlightStartSec?: number | null;
  externalUrl?: string | null;
  isOfficialHint?: boolean;
  title: string;
  originalTitle?: string;
  featuredArtists?: string[];
  artistId: string;
  artistName: string;
  artists?: SpotifyArtistRef[];
  albumId: string;
  albumTitle: string;
  albumTotalTracks?: number;
  releaseType?: string;
  releaseDate?: string;
  discNumber?: number;
  trackNumber: number;
  duration: number;
  artwork: string;
  officialArtwork?: string | null;
  resolutionStatus?: 'resolved' | 'unresolved' | 'resolving';
  metadataStatus?: 'pending' | 'verified' | 'unmatched' | 'manual';
  genre: string;
  sourceLabel: string;
  addedAt?: string;
  playedAt?: string;
  popularity?: number;
  streamCount?: number | null;
  lyrics: LyricLine[] | null;
  audioUrl?: string;
  videoUrl?: string;
  videoType?: string;
  youtubeVideoId?: string;
  spotifyEpisodeUri?: string;
  videoSources?: PodcastVideoSource[];
  hasVideo?: boolean;
  mediaKind?: 'audio' | 'video' | 'podcast';
  podcastId?: string;
  podcastTitle?: string;
  episodeGuid?: string;
  feedUrl?: string;
  publishedAt?: number | null;
  episodeDescription?: string;
  releaseYear?: number | null;
  notes?: string;
  localTrackId?: string;
  sha256?: string;
  hasCustomArtwork?: boolean;
  artworkUpdatedAt?: number;
  fileSizeBytes?: number;
  originalFilename?: string;
  mediaAvailable?: boolean;
  storageProvider?: 's3' | 'local-fs' | string;
  spotifyArtistId?: string | null;
  spotifyArtistName?: string | null;
  spotifyArtistImageUrl?: string | null;
  createdAt?: number;
  updatedAt?: number;
}

export interface LocalStorageDiagnostics {
  provider: 's3' | 'local-fs';
  providerLabel?: string;
  configuredS3?: boolean;
  persistentAcrossRedeploys?: boolean;
  persistent: boolean;
  uploadReady?: boolean;
  ephemeralFallbackBlocked?: boolean;
  missingS3EnvVars?: string[];
  optionalS3EnvVars?: string[];
  rootDir?: string | null;
  bucketName?: string | null;
  bucket?: string | null;
  region?: string | null;
  endpointHost?: string | null;
  bucketUsedBytes?: number;
  bucketQuotaBytes?: number;
  retainedVersionBytes?: number;
  bucketVersionAndDeletedBytes?: number;
  usageVerified?: boolean;
}

export interface LocalTracksLibraryResponse {
  tracks: Track[];
  usedBytes: number;
  quotaBytes: number;
  maxFileBytes: number;
  bucketUsedBytes?: number;
  bucketQuotaBytes?: number;
  retainedVersionBytes?: number;
  usageVerified?: boolean;
  storage: LocalStorageDiagnostics;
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
  updatedAt?: number;
  customArtwork?: string | null;
}

export interface ManualQueueItem {
  uid: string;
  trackId: string;
  addedAt: number;
  syncedRemote?: boolean;
  remoteDeviceId?: string | null;
}

export interface QueueActionResult {
  ok: boolean;
  addedCount: number;
  syncedRemote: boolean;
  message: string;
}

export interface QueueNotice {
  id: number;
  type: 'success' | 'info' | 'error';
  text: string;
}

export interface SpotifyArtistSummary {
  id: string;
  spotifyId: string;
  name: string;
  artwork: string;
  genres: string[];
  followers: number | null;
  externalUrl: string | null;
}

export interface SpotifyAlbumSummary {
  id: string;
  spotifyId: string;
  title: string;
  artistId: string;
  artistName: string;
  artists: SpotifyArtistRef[];
  primaryType: 'Album' | 'Single' | 'EP' | 'Compilation';
  albumGroup?: string;
  releaseDate: string;
  artwork: string;
  totalTracks: number;
  externalUrl: string | null;
}

export interface SpotifyPlaylistSummary {
  id: string;
  spotifyId: string;
  title: string;
  ownerName: string;
  ownerId?: string;
  collaborative?: boolean;
  public?: boolean | null;
  canEdit?: boolean;
  snapshotId?: string;
  description: string;
  artwork: string;
  trackCount: number;
  externalUrl: string | null;
}

export type SpotifySearchFilter =
  | 'all'
  | 'songs'
  | 'artists'
  | 'albums'
  | 'playlists';

export interface PodcastShowSummary {
  id: string;
  appleId?: string | null;
  feedUrl: string;
  title: string;
  publisher: string;
  description: string;
  artwork: string;
  categories: string[];
  language?: string | null;
  episodeCount: number | null;
  explicit?: boolean;
  externalUrl?: string | null;
  youtubeChannelId?: string | null;
  youtubeChannelUrl?: string | null;
}

export type PodcastVideoSourceType =
  | 'rss-mp4'
  | 'rss-hls'
  | 'rss-mov'
  | 'spotify-embed'
  | 'youtube';

export interface PodcastVideoSource {
  id: string;
  type: PodcastVideoSourceType;
  url: string;
  embedUrl?: string;
  mimeType?: string;
  label: string;
  title?: string;
  thumbnail?: string;
  providerName: string;
  videoId?: string;
  channelId?: string;
  publishedAt?: number | null;
  spotifyEpisodeUri?: string;
  spotifyUri?: string;
  externalUrl?: string;
  channelTitle?: string;
  verified: boolean;
  confidence: number;
  durationSec?: number;
  embeddable?: boolean;
  browserPlayableHint?: boolean;
}

export interface PodcastVideoResolutionResponse {
  episodeId: string;
  hasPlayableVideo: boolean;
  recommendedSourceId: string | null;
  selectionRequired: boolean;
  sources: PodcastVideoSource[];
  youtubeCandidates: PodcastVideoSource[];
  spotifyStatus:
    | 'matched'
    | 'audio-only'
    | 'unauthenticated'
    | 'unconfigured'
    | 'no-match'
    | 'error';
  youtubeStatus:
    | 'matched'
    | 'candidates'
    | 'api_key_missing'
    | 'no-match'
    | 'embed_restricted'
    | 'error';
  notice?: string | null;
}

export interface PodcastExternalController {
  type: 'youtube' | 'spotify-embed';
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  getCurrentTime?: () => number | undefined;
  setPlaybackRate?: (rate: number) => void;
  setVolume?: (volume01: number) => void;
  setMuted?: (muted: boolean) => void;
}

export interface VisualStateSnapshot {
  activeView: AppView;
  visualMode: VisualMode;
  cinemaSubMode: CinemaSubMode;
  cinemaShowLyrics: boolean;
  lyricsHiddenInLyricsMode: boolean;
  mobileNowPlayingMode: 'canvas' | 'lyrics-only';
  mobileLyricsOverlay: boolean;
  isMobileNowPlayingOpen: boolean;
  isMobileViewport: boolean;
}

export interface PodcastEpisode {
  id: string;
  podcastId: string;
  podcastTitle: string;
  publisher: string;
  feedUrl: string;
  guid: string;
  title: string;
  description: string;
  artwork: string;
  enclosureUrl: string;
  enclosureType?: string;
  durationSec: number;
  publishedAt: number | null;
  releaseDateIso?: string | null;
  categories?: string[];
  language?: string | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  explicit?: boolean;
  playable: boolean;
  videoUrl?: string;
  videoType?: string;
  youtubeVideoId?: string;
  spotifyEpisodeUri?: string;
  videoSources?: PodcastVideoSource[];
  hasVideo?: boolean;
}

export interface PodcastEpisodeProgress {
  episodeId: string;
  podcastId: string;
  podcastTitle: string;
  episodeTitle: string;
  artwork: string;
  enclosureUrl: string;
  feedUrl: string;
  positionSec: number;
  durationSec: number;
  completionPct: number;
  completed: boolean;
  lastPlayedAt: number;
  updatedAt?: number;
}

export interface FollowedPodcast {
  podcastId: string;
  feedUrl: string;
  title: string;
  publisher: string;
  artwork: string;
  description: string;
  categories: string[];
  language?: string | null;
  episodeCount: number | null;
  followedAt: number;
}

export interface SavedPodcastEpisode {
  episodeId: string;
  podcastId: string;
  podcastTitle: string;
  publisher: string;
  feedUrl: string;
  title: string;
  description: string;
  artwork: string;
  enclosureUrl: string;
  durationSec: number;
  publishedAt: number | null;
  savedAt: number;
}

export interface PodcastDetailData {
  show: PodcastShowSummary;
  episodes: PodcastEpisode[];
  isFollowing: boolean;
  savedEpisodeIds: string[];
  progressByEpisodeId: Record<string, PodcastEpisodeProgress>;
  feedUnavailableReason?: string | null;
}

export interface PodcastLibraryResponse {
  followed: FollowedPodcast[];
  savedEpisodes: SavedPodcastEpisode[];
  continueListening: PodcastEpisodeProgress[];
  history: PodcastEpisodeProgress[];
}

export interface PodcastSearchResponse {
  query: string;
  shows: PodcastShowSummary[];
  episodes: PodcastEpisode[];
  hasMoreShows?: boolean;
  hasMoreEpisodes?: boolean;
  nextOffset?: number | null;
  source: string;
}

export interface PodcastDiscoverResponse {
  category: string;
  shows: PodcastShowSummary[];
  source: string;
}

export type SpotifyTopResult =
  | { type: 'artist'; item: SpotifyArtistSummary }
  | { type: 'track'; item: Track }
  | { type: 'album'; item: SpotifyAlbumSummary }
  | { type: 'playlist'; item: SpotifyPlaylistSummary };

export interface SpotifySearchResponse {
  query: string;
  filter: SpotifySearchFilter;
  topResult: SpotifyTopResult | null;
  tracks: Track[];
  artists: SpotifyArtistSummary[];
  albums: SpotifyAlbumSummary[];
  playlists: SpotifyPlaylistSummary[];
  hasMore: boolean;
  nextOffset: number | null;
}

export type CarouselDiscoveryMode =
  | 'personalized'
  | 'library'
  | 'discover'
  | 'random';

export interface SpotifyCarouselPool {
  preferenceAlbums: SpotifyAlbumSummary[];
  libraryAlbums: SpotifyAlbumSummary[];
  discoveryAlbums: SpotifyAlbumSummary[];
  preferenceTracks?: Track[];
  libraryTracks?: Track[];
  discoveryTracks?: Track[];
  spotifyUserId: string | null;
  fetchedAt: number;
}

export interface SpotifyDiscoverShelf {
  id: string;
  title: string;
  subtitle: string;
  artist: SpotifyArtistSummary | null;
  albums: SpotifyAlbumSummary[];
  tracks: Track[];
}

export interface SpotifyDiscoverData {
  relatedArtistAlbums: SpotifyAlbumSummary[];
  freshTracks: Track[];
  newReleases: SpotifyAlbumSummary[];
  curatedShelves: SpotifyDiscoverShelf[];
  topArtists: SpotifyArtistSummary[];
  fetchedAt: number;
}

export interface SpotifyHomeFeed {
  recentlyPlayed: Track[];
  playlists: SpotifyPlaylistSummary[];
  topArtists: SpotifyArtistSummary[];
  topTracks: Track[];
  savedAlbums: SpotifyAlbumSummary[];
  newReleases: SpotifyAlbumSummary[];
  needsScopeReconnect: boolean;
  grantedScopes: string[];
}

export interface SpotifyRecentlyPlayedResponse {
  tracks: Track[];
  needsScopeReconnect: boolean;
  lastSyncedAt: number;
}

export type SpotifyArtistAlbumGroup =
  | 'album'
  | 'single'
  | 'compilation'
  | 'appears_on';

export interface SpotifyArtistProfileData extends SpotifyArtistSummary {
  bannerUrl?: string | null;
  popularTracks: Track[];
  albums: SpotifyAlbumSummary[];
  singlesAndEps: SpotifyAlbumSummary[];
  compilations: SpotifyAlbumSummary[];
  appearsOn: SpotifyAlbumSummary[];
  hasMorePrimary: boolean;
  hasMoreSecondary: boolean;
  isFollowing: boolean | null;
  followSupported: boolean;
}

export interface SpotifyArtistTrackSearchResponse {
  artistId: string;
  query: string;
  tracks: Track[];
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
  indexedReleaseCount: number;
}

export interface SpotifyAlbumDetailData extends SpotifyAlbumSummary {
  albumType: 'Album' | 'Single' | 'EP' | 'Compilation';
  totalDurationSec: number;
  label: string;
  copyrights: string[];
  tracks: Track[];
  isSaved: boolean | null;
  saveSupported: boolean;
}

export interface SpotifyPlaylistDetailData {
  id: string;
  spotifyId: string;
  title: string;
  ownerName: string;
  ownerId?: string;
  collaborative?: boolean;
  public?: boolean | null;
  canEdit?: boolean;
  snapshotId?: string;
  description: string;
  artwork: string;
  totalTracks: number;
  totalDurationSec: number;
  externalUrl: string | null;
  tracks: Track[];
  hasMore: boolean;
}

export type LayoutPresetId =
  | 'cinematic-minimal'
  | 'ultra-minimal'
  | 'aether'
  | 'nocturne'
  | 'orbit-player'
  | 'floating-studio'
  | 'music-hub';

export type LayoutModuleId =
  | 'clock'
  | 'queue'
  | 'carousel'
  | 'aetherStage'
  | 'nocturneStage'
  | 'orbit'
  | 'controls'
  | 'progress'
  | 'lyrics'
  | 'nowPlaying'
  | 'sourceSelector'
  | 'searchPanel';

export type PlaybackBarPresetId =
  | 'floating-pill'
  | 'minimal-line'
  | 'transparent-float'
  | 'cinematic-dock'
  | 'glass-console';

export type PlaybackBarProgressStyle =
  | 'line'
  | 'glow'
  | 'segmented'
  | 'integrated';

export type PlaybackBarButtonStyle = 'soft' | 'outlined' | 'solid';

export type PlaybackBarSpacing = 'compact' | 'balanced' | 'spacious';

export type PlaybackBarArtworkSize = 'sm' | 'md' | 'lg';

export type PlaybackBarInfoAlign = 'left' | 'center';

export type PlaybackBarTypography = 'modern' | 'editorial' | 'mono';

export type PlaybackBarDensity = 'compact' | 'expanded';

export type PlaybackBarAccentSource = 'song' | 'artwork' | 'custom';

export interface PlaybackBarConfig {
  preset: PlaybackBarPresetId;
  transparency: number; // 0..100 (higher = more transparent)
  glassIntensity: number; // 0..100 (blur + glass sheen)
  cornerRadius: number; // 0..40 or 999 for full pill
  widthPct: number; // 48..94
  heightPx: number; // 44..78
  spacing: PlaybackBarSpacing;
  artworkSize: PlaybackBarArtworkSize;
  infoAlign: PlaybackBarInfoAlign;
  typography: PlaybackBarTypography;
  accentSource: PlaybackBarAccentSource;
  customAccentColor: string;
  progressStyle: PlaybackBarProgressStyle;
  buttonStyle: PlaybackBarButtonStyle;
  shadowIntensity: number; // 0..100
  glowIntensity: number; // 0..100
  density: PlaybackBarDensity;
}

export interface PanelGeometry {
  xPct: number;
  yPct: number;
  wPct?: number;
  hPct?: number;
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
  dateSize: number;
  fontStyle: ClockFontStyle;
  sizePreset: ClockSizePreset;
  fontSizePx: number;
  letterSpacingEm: number;
  scaleX: number;
  scaleY: number;
  lineHeight: number;
  colorSource: ClockColorSource;
  customColor: string;
  gradientText: boolean;
  opacity: number;
  glassPanel: boolean;
  glassTransparency: number;
  glowIntensity: number;
  shadowDepth: number;
  extrusion: number;
  reflectionIntensity: number;
  backdropContrast: number;
}

export type MusicSourceFilter = 'all' | 'spotify' | 'local';

export type VideoSizePreset = 'small' | 'medium' | 'large' | 'custom';

export type VideoDockCorner =
  | 'free'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface VideoWindowState {
  xPct: number;
  yPct: number;
  widthPx: number;
  heightPx: number;
  sizePreset: VideoSizePreset;
  dockCorner: VideoDockCorner;
  minimized: boolean;
  hidden: boolean;
  hasCustomPosition: boolean;
  showSongInfo: boolean;
}

export type LeftPanelMode = 'album' | 'artist' | 'playlist' | 'queue';

export type VisualizerPresentation = 'fullscreen' | 'centered';

export type VisualizerPerformanceProfile =
  | 'performance'
  | 'balanced'
  | 'quality';

export type VisualizerReducedMotionMode = 'system' | 'always' | 'off';

export type VisualizerAudioMode = 'real-audio' | 'playback-sync' | 'ambient';

export interface VisualizerConfig {
  enabled: boolean;
  presentation: VisualizerPresentation;
  centeredSizePx: number;
  centeredRadiusPx: number;
  centeredGlassFrame: boolean;
  performanceProfile: VisualizerPerformanceProfile;
  intensity: number; // 0..100
  speed: number; // 15..160 (%)
  particleDensity: number; // 0..100
  waveSmoothness: number; // 0..100
  glowIntensity: number; // 0..100
  blurPx: number; // 0..24
  artworkColorAdaptation: boolean;
  reducedMotionMode: VisualizerReducedMotionMode;
}

export interface SpotifyConnectDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  isPrivateSession: boolean;
  isRestricted: boolean;
  volumePercent: number | null;
  supportsVolume: boolean;
}

export interface SpotifyPlaybackCompatibility {
  checked: boolean;
  drmSupported: boolean;
  emeAvailable: boolean;
  widevineSupported: boolean;
  secureContext: boolean;
  browserName: string;
  isLikelyUnsupportedBrowser: boolean;
  reason: string | null;
  sdkFailureCode:
    | 'EME_UNSUPPORTED'
    | 'ACCOUNT_NOT_PREMIUM'
    | 'TIMEOUT'
    | 'AUTH_ERROR'
    | null;
  sdkFailureMessage: string | null;
}

export type AppLanguage = 'en' | 'es';

export type AccountHydrationStatus =
  | 'UNAUTHENTICATED'
  | 'AUTHENTICATING'
  | 'LOADING_ACCOUNT_DATA'
  | 'READY'
  | 'ERROR';

export type AccountSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SavedCustomLayout {
  id: string;
  name: string;
  basePreset: LayoutPresetId;
  layouts: Partial<Record<LayoutModuleId, PanelGeometry>>;
  mobileLayouts?: Partial<Record<LayoutModuleId, PanelGeometry>>;
  clockConfig?: ClockConfig;
  playbackBarConfig?: PlaybackBarConfig;
  visualizerConfig?: VisualizerConfig;
  snapToGrid?: boolean;
  preventLayoutOverlap?: boolean;
  createdAt: number;
  updatedAt: number;
  [key: string]: unknown;
}

export interface VybeSettings {
  schemaVersion?: number;
  language: AppLanguage;
  visualMode: VisualMode;
  canvasLayout?: CanvasLayout;
  canvasBackgroundMode?: CanvasBackgroundMode;
  canvasControlsAutoHide?: boolean;
  backgroundMode: BackgroundMode;
  visibilityMode: VisibilityMode;
  layoutPreset: LayoutPresetId;
  activeCustomLayoutId?: string | null;
  customLayouts?: SavedCustomLayout[];
  snapToGrid?: boolean;
  preventLayoutOverlap?: boolean;
  layoutsByPreset: Partial<
    Record<LayoutPresetId, Partial<Record<LayoutModuleId, PanelGeometry>>>
  >;
  mobileLayoutsByPreset?: Partial<
    Record<LayoutPresetId, Partial<Record<LayoutModuleId, PanelGeometry>>>
  >;
  clockByPreset: Partial<Record<LayoutPresetId, ClockConfig>>;
  playbackBarByPreset: Partial<Record<LayoutPresetId, PlaybackBarConfig>>;
  visualizer: VisualizerConfig;
  visualizerByPreset: Partial<Record<LayoutPresetId, VisualizerConfig>>;
  lyricsHiddenInLyricsMode: boolean;
  videoWindow: VideoWindowState;
  activeMusicSource: MusicSourceFilter;
  leftPanelMode: LeftPanelMode;
  leftPanelCollapsed: boolean;
  orbitProgressRing: boolean;
  showClock: boolean;
  clockFormat: ClockFormat;
  clockOpacity: number;
  backgroundIntensity: number;
  lyricsStyle: LyricStylePreset;
  lyricStyleConfigs?: LyricStyleConfigMap;
  lyricsFontSize: LyricSizeLevel;
  lyricsCustomScale?: number;
  lyricsAnimationIntensity: LyricIntensityLevel;
  lyricsBackdropContrast: LyricIntensityLevel;
  lyricsInactiveOpacity: number;
  reducedMotion: boolean;
  volume: number;
  carouselMode: CarouselDiscoveryMode;
  carouselContentType?: CarouselContentType;
  carouselAutoRotate: boolean;
  libraryPlaylistSort?: LibraryPlaylistSortMode;
  repeatQueue?: boolean;
  mobileLyricsOverlay?: boolean;
  mobileNowPlayingMode?: 'canvas' | 'lyrics-only';
  mobileCanvasLyrics?: MobileCanvasLyricsConfig;
  cinemaSubMode?: CinemaSubMode;
  cinemaShowLyrics?: boolean;
  cinemaEffectIntensity?: number;
  cinemaBgDim?: number;
  cinemaLyricsSize?: 'medium' | 'large' | 'xlarge';
  cinemaLyricsPosition?: CinemaLyricsPosition;
  cinemaAutoHideDesktop?: boolean;
  vyboVoiceEnabled?: boolean;
  vyboVoiceAutoSpeak?: boolean;
  vyboVoiceLang?: 'auto' | AppLanguage;
  vyboVoiceName?: string;
  vyboVoiceVolume?: number;
  vyboSfxEnabled?: boolean;
  vyboSfxVolume?: number;
  vyboTutorialCompleted?: boolean;
  vyboMicDeviceId?: string;
  vyboHandsFreeEnabled?: boolean;
  vyboHandsFreeConsentGranted?: boolean;
  vyboMicMuted?: boolean;
  vyboSilenceTimeoutMs?: number;
  podcastPlaybackSpeed?: number;
  quickPreviewDurationSec?: number;
  quickPreviewStartMode?: 'highlight_or_midpoint' | 'start';
  [key: string]: unknown;
}

export type ProviderId = 'spotify' | 'local';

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

export type SpotifySubscriptionTier = 'premium' | 'free' | 'unknown';

export interface SpotifyCapabilitiesInfo {
  canSearchCatalog: boolean;
  canBrowseLibrary: boolean;
  canStreamFullTracks: boolean;
  canUseWebPlaybackSdk: boolean;
  canUseConnectPlayback: boolean;
  canPlayTrackPreviews: boolean;
}

export interface SpotifyApiAccessError {
  code: string;
  message: string;
  updatedAt: number;
}

export interface SpotifyAdPlaybackState {
  active: boolean;
  source: 'spotify-sdk' | 'spotify-connect' | 'none';
  label: string;
  isPlaying: boolean;
  progressSec: number;
  durationSec: number;
  canPause: boolean;
  canSeek: boolean;
  canSkip: boolean;
}

export interface SpotifyStatusInfo {
  configured: boolean;
  hasClientId: boolean;
  hasRedirectUri: boolean;
  authenticated: boolean;
  userId?: string | null;
  displayName: string | null;
  product: string | null;
  subscriptionTier?: SpotifySubscriptionTier;
  capabilities?: SpotifyCapabilitiesInfo;
  apiAccessError?: SpotifyApiAccessError | null;
  developerModeLimited?: boolean;
  avatarUrl?: string | null;
  expiresAt: number | null;
  grantedScopes: string[];
  canPersonalize: boolean;
  canModifyLibrary: boolean;
  canFollow: boolean;
  canModifyPlaylists: boolean;
  canUploadPlaylistImage: boolean;
  needsScopeReconnect: boolean;
  callbackPath: string;
  redirectOrigin?: string | null;
  missingEnvVars?: string[];
  reason: string | null;
  requiredEnvVars: string[];
}

export interface VybeDiagnosticsSnapshot {
  spotify: SpotifyStatusInfo;
  cache: {
    memoryEntries: number;
    inflightRequests: number;
  };
  client: {
    cacheHits: number;
    cacheMisses: number;
    duplicatesPrevented: number;
    totalRequests: number;
    lastError: string | null;
    indexedDbEntries: number;
    activeProvider: string;
  };
  timestamp: number;
}

export interface VybeUserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  hasCustomAvatar?: boolean;
  avatarUpdatedAt?: number;
  createdAt: number;
  updatedAt: number;
  hasRecoveryKey: boolean;
  authProvider?: string;
  hasPassword?: boolean;
}

export interface PersistedPlaybackQueueState {
  manualQueue: ManualQueueItem[];
  queue: string[];
  queueIndex: number;
  activeManualUid: string | null;
  activeManualIdxFallback?: number;
  currentTrackId: string | null;
  queueContextLabel: string | null;
  playbackPositionSec?: number;
  shuffle?: boolean;
  repeat?: RepeatMode;
  lastPlaylistContext?: {
    kind: 'local' | 'spotify';
    id: string;
    title?: string;
  } | null;
  isQueueOpen?: boolean;
  homeSurfaceMode?: HomeSurfaceMode;
  updatedAt?: number;
  [key: string]: unknown;
}

export interface PlaylistSortPreferenceRecord {
  field:
    | 'custom'
    | 'title'
    | 'artist'
    | 'album'
    | 'addedAt'
    | 'duration'
    | 'releaseDate';
  direction: 'asc' | 'desc';
}

export type PlaylistSortPrefsMap = Record<string, PlaylistSortPreferenceRecord>;

export type PlaybackDevicePlatform = 'desktop' | 'mobile' | 'tablet';

export interface ConnectedPlaybackDevice {
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackDevicePlatform;
  isPlayingHere: boolean;
  lastSeenAt: number;
}

export interface PlaybackOwnershipState {
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackDevicePlatform;
  ownerDeviceId: string | null;
  ownerDeviceLabel: string | null;
  ownerPlatform: PlaybackDevicePlatform | null;
  isOwnerHere: boolean;
  hasOtherActiveOwner: boolean;
  remoteIsPlaying: boolean;
  canTransferPlayback: boolean;
  connectedDevices: ConnectedPlaybackDevice[];
  wsConnected: boolean;
  syncVersion: number;
}

export interface DevicePlaybackState {
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackDevicePlatform;
  isPlayingLocally: boolean;
  audioOutputMode: 'local' | 'spotify-sdk' | 'spotify-connect' | 'spotify-preview' | 'none';
  autoplayBlocked: boolean;
  deviceError: string | null;
}

export interface UserAccountDataPayload {
  settings?: VybeSettings;
  favorites?: string[];
  savedAlbums?: string[];
  playlists?: Playlist[];
  lyricsOverrides?: Record<string, TrackLyricsOverride>;
  metadataOverrides?: Record<string, TrackMetadataOverride>;
  trackCache?: Record<string, Track>;
  playlistUsage?: Record<string, PlaylistUsageRecord>;
  playlistSortPrefs?: PlaylistSortPrefsMap;
  playbackQueue?: PersistedPlaybackQueueState | null;
  stateVersion?: number;
  expectedStateVersion?: number;
  updatedAt?: number;
}

export interface LocalMigrationSummary {
  playlistsCount: number;
  favoritesCount: number;
  savedAlbumsCount: number;
  hasCustomSettings: boolean;
}

export type MoodId =
  | 'chill'
  | 'hype'
  | 'sad'
  | 'night-drive'
  | 'focus'
  | 'dreamy'
  | 'energetic'
  | 'nostalgic'
  | 'romantic';

export interface MoodAtmosphereOverride {
  moodId: MoodId;
  accentHex: string;
  secondaryHex: string;
  motionSpeed: number;
  glowBoost: number;
}

export interface MoodTrackCandidate {
  id: string;
  spotifyId?: string;
  spotifyUri?: string;
  title: string;
  artistId?: string;
  artistName: string;
  albumId?: string;
  albumTitle?: string;
  duration: number;
  artwork: string;
  externalUrl?: string;
  genres?: string[];
  sourceLabel?: string;
  sourceType: 'spotify' | 'local';
  isPlayable?: boolean;
  playlistContextName?: string;
  fromSaved?: boolean;
  fromRecent?: boolean;
  fromTop?: boolean;
  fromFavorite?: boolean;
}

export interface RankedMoodTrack {
  track: MoodTrackCandidate;
  score: number;
  reasons: string[];
  userVote: number;
  userTagged: boolean;
}

export interface MoodGenerateResponse {
  moodId: MoodId;
  accentHex: string;
  secondaryHex: string;
  spotifyConnected: boolean;
  items: RankedMoodTrack[];
  generatedAt: number;
}

export interface MoodPreferencesState {
  favoriteMoods: MoodId[];
  recentMoods: MoodId[];
  selectedMood: MoodId | null;
  feedback: Array<{
    trackId: string;
    moodId: string;
    vote: number;
    tagExplicit: boolean;
  }>;
}

export type ReplayRange = 'today' | '7d' | '30d' | 'year' | 'all';

export type ReplayMusicArchetype =
  | 'night_explorer'
  | 'morning_ritual'
  | 'deep_loyalist'
  | 'marathon_listener'
  | 'genre_nomad'
  | 'steady_curator';

export interface ReplaySummaryResponse {
  range: ReplayRange;
  activeScope: string;
  trackingStartedAt: number | null;
  availableScopes: Array<{
    scopeId: string;
    eventsCount: number;
    totalMs: number;
    isCurrentSpotify: boolean;
  }>;
  totals: {
    listenedMs: number;
    plays: number;
    uniqueTracks: number;
    uniqueArtists: number;
    uniqueAlbums: number;
    discoveredArtists: number;
    activeDays: number;
    streakDays: number;
  };
  sourceBreakdown?: {
    spotifyMs: number;
    spotifyPlays: number;
    localMs: number;
    localPlays: number;
  };
  previousTotals: {
    listenedMs: number;
    plays: number;
    deltaListenedPct: number | null;
    deltaPlaysPct: number | null;
    hasPreviousData: boolean;
  } | null;
  identity: {
    archetype: ReplayMusicArchetype;
    topArtistName: string | null;
    topArtistSharePct: number;
    dominantGenre: string | null;
    peakPeriod: 'morning' | 'afternoon' | 'evening' | 'night' | null;
    avgDailyMinutes: number;
    repeatRatio: number;
    criteriaKey?:
      | 'night_share'
      | 'morning_share'
      | 'artist_loyalty'
      | 'streak_or_daily'
      | 'artist_variety'
      | 'balanced';
    metrics?: {
      nightSharePct: number;
      morningSharePct: number;
      afternoonSharePct: number;
      eveningSharePct: number;
      weekendSharePct: number;
      uniqueArtists: number;
      uniqueTracks: number;
      streakDays: number;
    };
  } | null;
  patterns: {
    peakPeriod: 'morning' | 'afternoon' | 'evening' | 'night' | null;
    peakHour: number | null;
    hourlyMs: number[];
    weekdayMs: number[];
    periodTotals: {
      morning: number;
      afternoon: number;
      evening: number;
      night: number;
    };
    dailySeries: Array<{
      dayKey: string;
      listenedMs: number;
      plays: number;
    }>;
    monthlySeries: Array<{
      monthKey: string;
      listenedMs: number;
      plays: number;
    }>;
    heatmapDays: Array<{
      dayKey: string;
      listenedMs: number;
      plays: number;
    }>;
  };
  topTracks: Array<{
    trackId: string;
    title: string;
    artistId: string;
    artistName: string;
    albumId: string;
    albumTitle: string;
    artwork: string;
    sourceType: string;
    listenedMs: number;
    plays: number;
    lastPlayedAt: number;
    sharePct?: number;
  }>;
  topArtists: Array<{
    artistId: string;
    artistName: string;
    artwork: string;
    listenedMs: number;
    plays: number;
    uniqueTracks: number;
    genres: string[];
    sharePct: number;
  }>;
  topAlbums: Array<{
    albumId: string;
    albumTitle: string;
    artistName: string;
    artwork: string;
    listenedMs: number;
    plays: number;
    uniqueTracks: number;
  }>;
  topGenres: Array<{
    genre: string;
    listenedMs: number;
  }>;
  recentEvents: Array<{
    id: string;
    trackId: string;
    title: string;
    artistName: string;
    albumTitle: string;
    artwork: string;
    listenedMs: number;
    endedAt: number;
    sourceType: string;
    roomId: string | null;
  }>;
  rankings?: {
    hasPreviousWeekData: boolean;
    artistsAllTime: Array<{
      artistId: string;
      artistName: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      uniqueTracks: number;
      genres: string[];
      sharePct: number;
    }>;
    artistsThisWeek: Array<{
      artistId: string;
      artistName: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      uniqueTracks: number;
      genres: string[];
      sharePct: number;
      previousWeekMs: number;
      deltaPct: number | null;
    }>;
    tracksAllTime: Array<{
      trackId: string;
      title: string;
      artistId: string;
      artistName: string;
      albumId: string;
      albumTitle: string;
      artwork: string;
      sourceType: string;
      listenedMs: number;
      plays: number;
      lastPlayedAt: number;
      sharePct: number;
    }>;
    tracksThisWeek: Array<{
      trackId: string;
      title: string;
      artistId: string;
      artistName: string;
      albumId: string;
      albumTitle: string;
      artwork: string;
      sourceType: string;
      listenedMs: number;
      plays: number;
      lastPlayedAt: number;
      sharePct: number;
      previousWeekMs: number;
      deltaPct: number | null;
    }>;
  };
  artistTopTracks?: Record<
    string,
    Array<{
      trackId: string;
      title: string;
      artistId: string;
      artistName: string;
      albumId: string;
      albumTitle: string;
      artwork: string;
      sourceType: string;
      listenedMs: number;
      plays: number;
    }>
  >;
  podcastStats?: {
    totalListenedMs: number;
    weeklyListenedMs: number;
    monthlyListenedMs?: number;
    totalPlays: number;
    completedEpisodes: number;
    uniquePodcasts: number;
    dailySeries?: Array<{
      dayKey: string;
      listenedMs: number;
      plays: number;
    }>;
    topPodcasts: Array<{
      podcastId: string;
      podcastTitle: string;
      publisher: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      uniqueEpisodes: number;
    }>;
    topEpisodes: Array<{
      episodeId: string;
      podcastId: string;
      podcastTitle: string;
      title: string;
      artwork: string;
      listenedMs: number;
      plays: number;
      completed: boolean;
      lastPlayedAt: number;
      feedUrl?: string;
      enclosureUrl?: string;
      durationSec?: number;
      positionSec?: number;
      playable?: boolean;
    }>;
  };
}

export type RoomPresenceStatus =
  | 'connected'
  | 'waiting_playback'
  | 'playback_unavailable'
  | 'disconnected';

export type RoomReactionKind = 'heart' | 'fire' | 'star' | 'music' | 'glow';

export interface PublicRoomParticipant {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUpdatedAt: number;
  isHost: boolean;
  status: RoomPresenceStatus;
  lastSeenAt: number;
}

export interface RoomQueueItemPayload {
  id: string;
  trackId: string;
  track: Track;
  addedByUserId: string;
  addedByName: string;
  moodId: string | null;
  status?: 'queued' | 'suggested' | 'played' | 'removed';
  position: number;
  votes: number;
  upvotes?: number;
  downvotes?: number;
  myVote?: 1 | -1 | 0;
  votedByMe: boolean;
  approvedByUserId?: string | null;
  createdAt: number;
  updatedAt?: number;
}

export interface RoomReactionEvent {
  id: string;
  kind: RoomReactionKind;
  userId: string;
  displayName: string;
  createdAt: number;
}

export interface RoomActivityItem {
  id: string;
  roomId?: string;
  actionType: string;
  actorUserId: string;
  actorName: string;
  summary: string;
  targetTrackTitle: string | null;
  revision: number;
  createdAt: number;
}

export interface VybeRoomState {
  id: string;
  inviteCode: string;
  title: string;
  hostUserId: string;
  isHost: boolean;
  endedAt: number | null;
  createdAt: number;
  revision?: number;
  permissions: {
    hostControlsPlayback: boolean;
    allowEveryoneSuggest: boolean;
    allowEveryoneReorder: boolean;
    votingEnabled: boolean;
    fullyCollaborative?: boolean;
    queueLocked?: boolean;
    allowParticipantRemoveOwn?: boolean;
  };
  playback: {
    currentTrack: Track | null;
    positionMs: number;
    isPlaying: boolean;
    updatedAtServerMs: number;
    sequence: number;
  };
  participants: PublicRoomParticipant[];
  queue: RoomQueueItemPayload[];
  suggestions?: RoomQueueItemPayload[];
  history?: RoomQueueItemPayload[];
  activity?: RoomActivityItem[];
}

export type VyboExpression =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'worried'
  | 'confused'
  | 'success';

export type VyboIntentAction =
  | 'play_music'
  | 'queue_track'
  | 'playback_control'
  | 'set_volume'
  | 'toggle_shuffle'
  | 'set_repeat'
  | 'toggle_favorite'
  | 'playlist_action'
  | 'podcast_action'
  | 'navigate'
  | 'set_visual_mode'
  | 'room_action'
  | 'replay_query'
  | 'answer_now_playing'
  | 'dismiss_vybo'
  | 'clarify'
  | 'not_understood'
  | 'unsupported';

export interface VyboRankingsTarget {
  tab?: 'albums' | 'songs';
  submode?: 'rankings' | 'tierlist' | 'compare' | 'stats' | 'pending' | 'history';
  canonicalAlbumKey?: string;
  artistId?: string;
  artistName?: string;
}

export interface VyboConversationContext {
  lastIntent?: VyboIntentAction;
  lastQuery?: string;
  lastArtist?: string;
  lastTrackId?: string;
  lastTrackTitle?: string;
  lastAlbum?: string;
  lastPlaylistId?: string;
  lastPlaylistName?: string;
  activePlaylistId?: string;
  activePlaylistName?: string;
  lastCriteria?: Record<string, unknown>;
  lastPodcastId?: string;
  lastPodcastTitle?: string;
  lastEpisodeId?: string;
  lastEpisodeTitle?: string;
  lastRoomId?: string;
  lastRoomTitle?: string;
  lastSearchTrackIds?: string[];
  awaitingField?:
    | 'artist'
    | 'track'
    | 'playlist'
    | 'podcast'
    | 'episode'
    | 'room'
    | 'candidate'
    | 'confirm_track'
    | 'confirm_repeat';
}

export interface VyboStructuredIntent {
  action: VyboIntentAction;
  language: AppLanguage;
  confidence: number;
  replyText?: string;
  query?: string;
  artistQuery?: string;
  trackQuery?: string;
  itemType?: 'track' | 'artist' | 'album' | 'playlist' | 'podcast' | 'episode' | 'any';
  source?: 'any' | 'spotify' | 'local';
  shuffle?: boolean;
  excludeCurrentTrack?: boolean;
  referenceLastArtist?: boolean;
  selectionStrategy?: 'exact' | 'another' | 'artist_other';
  needsConfirmation?: boolean;
  queueMode?: 'next' | 'end';
  queueTarget?: 'personal' | 'room';
  playbackCommand?:
    | 'pause'
    | 'resume'
    | 'toggle'
    | 'next'
    | 'previous'
    | 'restart'
    | 'seek_relative'
    | 'seek_to';
  seekSeconds?: number;
  volumeMode?: 'set' | 'up' | 'down' | 'mute' | 'unmute';
  volumeValue?: number;
  shuffleEnabled?: boolean;
  repeatMode?: 'off' | 'all' | 'one' | 'cycle';
  favoriteAction?: 'like' | 'unlike' | 'toggle';
  playlistAction?:
    | 'create'
    | 'add_current'
    | 'add_query'
    | 'open'
    | 'play'
    | 'play_favorites'
    | 'search_in_playlists';
  playlistName?: string;
  podcastAction?:
    | 'search'
    | 'play_latest'
    | 'play_another'
    | 'continue_listening'
    | 'open_library'
    | 'open_following'
    | 'open_saved'
    | 'open_detail'
    | 'follow'
    | 'unfollow'
    | 'save_episode'
    | 'unsave_episode'
    | 'set_speed'
    | 'remaining_time'
    | 'current_position'
    | 'play_video'
    | 'play_latest_video'
    | 'find_video'
    | 'resume_video'
    | 'minimize_video'
    | 'expand_video'
    | 'check_video'
    | 'open_replay';
  podcastQuery?: string;
  playbackSpeed?: number;
  view?:
    | 'home'
    | 'discover'
    | 'search'
    | 'library'
    | 'rankings'
    | 'podcasts'
    | 'podcast'
    | 'replay'
    | 'rooms'
    | 'settings';
  homeSurface?: 'stage' | 'feed';
  libraryTab?: LibraryTabId;
  replayRange?: ReplayRange;
  visualMode?: VisualMode;
  cinemaSubMode?: CinemaSubMode;
  layoutPreset?: LayoutPresetId;
  toggleQueue?: boolean;
  showLyrics?: boolean;
  roomAction?:
    | 'open_lobby'
    | 'open_mine'
    | 'create'
    | 'join'
    | 'leave'
    | 'add_current_track'
    | 'show_queue'
    | 'list_participants'
    | 'vote_current';
  roomTitle?: string;
  inviteCode?: string;
  voteValue?: 'up' | 'down';
  replayFocus?:
    | 'summary'
    | 'top_artist'
    | 'top_track'
    | 'top_tracks'
    | 'top_artists'
    | 'top_favorites'
    | 'streak';
  clarificationChoiceIndex?: number;
  clarificationRejection?: 'none_retry' | 'cancel';
  clarificationMatchedValue?: string;
}

export interface VyboClarificationOption {
  id: string;
  label: string;
  subtitle?: string;
  albumTitle?: string;
  artwork?: string;
  sourceLabel?: string;
  playCount?: number;
  listenedMinutes?: number;
  itemType?:
    | 'track'
    | 'artist'
    | 'album'
    | 'playlist'
    | 'podcast'
    | 'episode'
    | 'video_source'
    | 'room'
    | 'action';
  payload?: {
    track?: Track;
    trackId?: string;
    artistId?: string;
    artistName?: string;
    albumId?: string;
    playlistId?: string;
    playlistName?: string;
    isSpotifyPlaylist?: boolean;
    podcast?: PodcastShowSummary;
    episode?: PodcastEpisode;
    videoSource?: PodcastVideoSource;
    repeatMode?: 'off' | 'all' | 'one';
    roomId?: string;
    roomTitle?: string;
    inviteCode?: string;
    rejectRetry?: boolean;
    confirmUtterance?: string;
  };
}

export interface VyboPendingClarification {
  kind:
    | 'play_candidate'
    | 'confirm_track'
    | 'artist_followup'
    | 'playlist_choice'
    | 'podcast_choice'
    | 'room_choice'
    | 'confirm_repeat'
    | 'confirm_action'
    | 'generic';
  prompt: string;
  originalQuery?: string;
  options: VyboClarificationOption[];
}

export interface VyboResultCard {
  kind:
    | 'track'
    | 'artist'
    | 'album'
    | 'playlist'
    | 'ranking'
    | 'podcast'
    | 'episode'
    | 'video_source'
    | 'room'
    | 'stat';
  id: string;
  title: string;
  subtitle: string;
  albumTitle?: string;
  artwork?: string;
  sourceLabel?: string;
  playCount?: number;
  listenedMinutes?: number;
  track?: Track;
  tracks?: Track[];
  trackId?: string;
  artistId?: string;
  artistName?: string;
  albumId?: string;
  canonicalAlbumKey?: string;
  playlistId?: string;
  isSpotifyPlaylist?: boolean;
  podcast?: PodcastShowSummary;
  episode?: PodcastEpisode;
  videoSource?: PodcastVideoSource;
  roomId?: string;
  averageScore?: number | null;
  ratingScore?: number | null;
  rankPosition?: number | null;
  year?: string;
  rankingsTarget?: VyboRankingsTarget;
}

export type VyboClientAction =
  | {
      type: 'play_tracks';
      tracks: Track[];
      startIndex?: number;
      shuffle?: boolean;
      contextLabel?: string | null;
    }
  | {
      type: 'queue_manage';
      mode: 'add' | 'play_next' | 'remove' | 'reorder' | 'clear' | 'shuffle' | 'replace';
      tracks?: Track[];
      targetIds?: string[];
      indices?: number[];
      fromIndex?: number;
      toIndex?: number;
      shuffle?: boolean;
      openQueue?: boolean;
    }
  | {
      type: 'apply_playlist_sync';
      playlists: Playlist[];
      trackCache: Record<string, Track>;
      stateVersion: number;
    }
  | {
      type: 'navigate_view';
      view: AppView;
      params?: {
        albumId?: string;
        artistId?: string;
        artistName?: string;
        playlistId?: string;
        podcastId?: string;
        podcastFeedUrl?: string;
        libraryTab?: LibraryTabId;
      };
      rankingsTarget?: VyboRankingsTarget | null;
    }
  | {
      type: 'playback_control';
      intent: VyboStructuredIntent;
    };

export interface VyboAssistantResponsePayload {
  replyText: string;
  expression: VyboExpression;
  language: AppLanguage;
  clientActions: VyboClientAction[];
  resultCards?: VyboResultCard[];
  pendingClarification?: VyboPendingClarification | null;
  contextPatch?: Partial<VyboConversationContext>;
}

export interface VyboExecutionResult {
  ok: boolean;
  expression: VyboExpression;
  message: string;
  autoClose: boolean;
  dismiss?: boolean;
  pendingClarification?: VyboPendingClarification | null;
  resultCards?: VyboResultCard[];
  resultCardsTitle?: string;
  contextPatch?: Partial<VyboConversationContext>;
}

export interface VyboServerCapabilities {
  geminiConfigured: boolean;
  features: {
    aiNlu: boolean;
    serverTranscription: boolean;
    geminiTts: boolean;
  };
}

export interface VyboAudioInputDevice {
  deviceId: string;
  label: string;
  groupId: string;
  isDefault: boolean;
}

export type {
  RatingCategoryId,
  RatingCategoryMeta,
  AlbumRankingStatus,
  RankingsTabId,
  RankingsLayoutMode,
  ShowcaseSpeed,
  TierListId,
  TierListThresholds,
  RankingsExtendedPreferences,
  TrackRatingHistoryEntry,
  RankingReviewRecord,
  AlbumSortField,
  SongSortField,
  SortDirection,
  AlbumCompletionFilter,
  AlbumsRankingPreferences,
  SongsRankingPreferences,
  RankingsPreferencesState,
  TrackRatingArtistRef,
  TrackRatingRecord,
  RankingAlbumCatalogEntry,
  ComputedAlbumRanking,
} from '../utils/rankingsLogic';


