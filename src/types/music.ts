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
  live: boolean; // true only when real AnalyserNode is reading active audio
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface SynthProfile {
  rootHz: number;
  progression: number[][];
  tempoBpm: number;
  warmth: number;
}

export interface Track {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  trackNumber: number;
  duration: number;
  artwork: string;
  genre: string;
  sourceLabel: string;
  lyrics: LyricLine[] | null;
  synth: SynthProfile;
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

export type ProviderId = 'local-demo' | 'spotify' | 'youtube';

export interface MusicProviderInfo {
  id: ProviderId;
  name: string;
  status: 'connected' | 'not-configured';
  description: string;
}
