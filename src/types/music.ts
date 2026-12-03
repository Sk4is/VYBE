export type VisualMode = 'normal' | 'canvas-lyrics' | 'lyrics-only';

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

export interface LyricsState {
  status: 'idle' | 'loading' | 'loaded' | 'missing' | 'error';
  synced: boolean;
  instrumental: boolean;
  lines: LyricLine[] | null;
  plainLyrics: string | null;
  source?: string;
  errorMessage?: string;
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
  artistId: string;
  artistName: string;
  channelId?: string;
  albumId: string;
  albumTitle: string;
  trackNumber: number;
  duration: number;
  artwork: string;
  genre: string;
  sourceLabel: string;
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
