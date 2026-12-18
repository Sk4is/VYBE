/**
 * VYBE Desktop experimental adapter contract.
 * No imports from the production app. No Spotify API, OAuth or backend dependencies.
 * All capabilities must reflect verified native functionality, not assumptions.
 */
export type DesktopPlaybackState = 'playing' | 'paused' | 'stopped' | 'unknown';

export interface DesktopMediaSnapshot {
  sourceAppId: string;
  title: string;
  artist: string;
  album: string;
  artworkDataUrl: string | null;
  playback: DesktopPlaybackState;
  positionMs: number | null;
  durationMs: number | null;
  observedAt: number;
}

export interface DesktopMediaCapabilities {
  observeCurrentTrack: boolean;
  playPause: boolean;
  skipNext: boolean;
  skipPrevious: boolean;
  seek: boolean;
  searchSpotifyCatalog: false;
  playArbitrarySpotifyTrack: false;
  readSpotifyLibrary: false;
  editSpotifyPlaylists: false;
}

export interface DesktopMediaBridge {
  readonly kind: 'windows-gsmtc';
  getSnapshot(): Promise<DesktopMediaSnapshot | null>;
  getCapabilities(): Promise<DesktopMediaCapabilities>;
  play(): Promise<boolean>;
  pause(): Promise<boolean>;
  next(): Promise<boolean>;
  previous(): Promise<boolean>;
}

export function isSpotifySession(sourceAppId: string): boolean {
  // A positive source ID is required: do not treat Chrome/Edge tabs as Spotify Desktop.
  return /(^|[.\\/ _-])spotify(?:music|ab)?([.\\/ _-]|$)/i.test(sourceAppId.trim());
}

export function normalizeMediaSnapshot(
  raw: Partial<DesktopMediaSnapshot> & Pick<DesktopMediaSnapshot, 'sourceAppId'>,
  now = Date.now(),
): DesktopMediaSnapshot | null {
  if (!isSpotifySession(raw.sourceAppId)) return null;
  const validMs = (value: number | null | undefined): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? Math.round(value) : null;
  const durationMs = validMs(raw.durationMs);
  const positionMs = validMs(raw.positionMs);
  return {
    sourceAppId: raw.sourceAppId,
    title: raw.title?.trim() || '',
    artist: raw.artist?.trim() || '',
    album: raw.album?.trim() || '',
    artworkDataUrl: raw.artworkDataUrl || null,
    playback: raw.playback === 'playing' || raw.playback === 'paused' ||
      raw.playback === 'stopped' ? raw.playback : 'unknown',
    positionMs: positionMs === null ? null : durationMs === null
      ? positionMs : Math.min(positionMs, durationMs),
    durationMs,
    observedAt: Number.isFinite(raw.observedAt) ? raw.observedAt! : now,
  };
}
