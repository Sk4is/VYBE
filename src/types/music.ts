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

export interface AudioBandLevels {
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  overall: number; // 0..1
  live: boolean; // true only when real AnalyserNode is reading active accessible audio
}

export interface LyricLine {
  time: number;
  text: string;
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
  popularityBasis: 'youtube-views' | 'discovery-order';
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

export type TrackSourceType = 'youtube' | 'demo';

export interface Track {
  id: string;
  sourceType: TrackSourceType;
  youtubeVideoId?: string;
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
  metadataStatus?: 'pending' | 'verified' | 'unmatched' | 'manual';
  genre: string;
  sourceLabel: string;
  youtubeViewCount?: number | null;
  lyrics: LyricLine[] | null;
  synth?: SynthProfile;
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

export interface VybeSettings {
  visualMode: VisualMode;
  backgroundMode: BackgroundMode;
  visibilityMode: VisibilityMode;
  showClock: boolean;
  clockFormat: ClockFormat;
  clockOpacity: number; // 20-100
  borderEnabled: boolean;
  borderIntensity: number; // 0-100
  borderAudioReactive: boolean;
  backgroundIntensity: number; // 0-100
  reducedMotion: boolean;
  volume: number; // 0-1
}

export type ProviderId = 'youtube' | 'local-demo' | 'spotify';

export interface MusicProviderInfo {
  id: ProviderId;
  name: string;
  status: 'connected' | 'not-configured';
  description: string;
}
