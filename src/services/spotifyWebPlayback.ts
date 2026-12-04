export type SpotifySdkStatus =
  | 'idle'
  | 'initializing'
  | 'ready'
  | 'unsupported'
  | 'error';

export interface SpotifySdkTrackSnapshot {
  id: string;
  uri: string;
  name: string;
  artistId: string;
  artistName: string;
  artists: Array<{ id: string; spotifyId: string; name: string }>;
  albumId: string;
  albumTitle: string;
  artwork: string;
  durationSec: number;
}

export interface SpotifyWebPlayerState {
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  uri?: string;
  track?: SpotifySdkTrackSnapshot;
}

interface SpotifySdkRawTrack {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  artists?: Array<{ uri?: string; name?: string }>;
  album?: {
    uri?: string;
    name?: string;
    images?: Array<{ url?: string; width?: number; height?: number }>;
  };
}

interface SpotifySdkPlayerInstance {
  addListener: (event: string, cb: (payload: unknown) => void) => boolean;
  connect: () => Promise<boolean>;
  disconnect: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  getCurrentState: () => Promise<{
    paused: boolean;
    position: number;
    duration: number;
    track_window?: {
      current_track?: SpotifySdkRawTrack;
    };
  } | null>;
}

function extractSpotifyIdFromUri(uri?: string): string {
  if (!uri) return '';
  const parts = uri.split(':');
  return parts.length >= 3 ? parts[parts.length - 1] || '' : '';
}

function mapSdkTrackSnapshot(
  raw?: SpotifySdkRawTrack,
  fallbackDurationMs?: number
): SpotifySdkTrackSnapshot | undefined {
  if (!raw?.uri) return undefined;
  const spotifyTrackId = raw.id || extractSpotifyIdFromUri(raw.uri);
  if (!spotifyTrackId) return undefined;

  const artists = (raw.artists || [])
    .filter((a) => Boolean(a?.name))
    .map((a) => {
      const spArtistId = extractSpotifyIdFromUri(a.uri);
      return {
        id: spArtistId ? `sp-art-${spArtistId}` : '',
        spotifyId: spArtistId,
        name: a.name || 'Artist',
      };
    });

  const rawAlbumId = extractSpotifyIdFromUri(raw.album?.uri);
  const images = raw.album?.images || [];
  const sortedImages = [...images].sort(
    (a, b) => (b.width || 0) - (a.width || 0)
  );
  const artwork = sortedImages[0]?.url || images[0]?.url || '';
  const durationMs = raw.duration_ms || fallbackDurationMs || 0;

  return {
    id: spotifyTrackId,
    uri: raw.uri,
    name: raw.name || 'Spotify Track',
    artistId: artists[0]?.id || '',
    artistName: artists[0]?.name || 'Artist',
    artists,
    albumId: rawAlbumId ? `sp-alb-${rawAlbumId}` : '',
    albumTitle: raw.album?.name || 'Spotify Release',
    artwork,
    durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : 0,
  };
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifySdkPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let sdkLoadPromise: Promise<boolean> | null = null;

function loadSpotifySdkScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Spotify?.Player) return Promise.resolve(true);
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<boolean>((resolve) => {
    const timeout = window.setTimeout(() => resolve(false), 10_000);
    const prevReady = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => {
      window.clearTimeout(timeout);
      prevReady?.();
      resolve(Boolean(window.Spotify?.Player));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.scdn.co/spotify-player.js"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://sdk.scdn.co/spotify-player.js';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        resolve(false);
      };
      document.head.appendChild(script);
    }
  });

  return sdkLoadPromise;
}

async function fetchShortLivedToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/spotify/token', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { accessToken?: string };
    return data.accessToken || null;
  } catch {
    return null;
  }
}

export class SpotifyWebPlaybackController {
  private player: SpotifySdkPlayerInstance | null = null;
  private deviceId: string | null = null;
  private status: SpotifySdkStatus = 'idle';
  private statusMessage: string | null = null;
  private pollTimer: number | null = null;
  private onState: (state: SpotifyWebPlayerState) => void;
  private onStatus: (status: SpotifySdkStatus, message: string | null) => void;

  constructor(callbacks: {
    onState: (state: SpotifyWebPlayerState) => void;
    onStatus: (status: SpotifySdkStatus, message: string | null) => void;
  }) {
    this.onState = callbacks.onState;
    this.onStatus = callbacks.onStatus;
  }

  getStatus(): SpotifySdkStatus {
    return this.status;
  }

  getDeviceId(): string | null {
    return this.deviceId;
  }

  private setStatus(status: SpotifySdkStatus, message: string | null) {
    this.status = status;
    this.statusMessage = message;
    this.onStatus(status, message);
  }

  async init(initialVolume = 0.75): Promise<boolean> {
    if (this.status === 'ready' && this.deviceId) return true;
    if (this.status === 'initializing') return false;

    this.setStatus('initializing', null);
    const loaded = await loadSpotifySdkScript();
    if (!loaded || !window.Spotify?.Player) {
      this.setStatus(
        'unsupported',
        'Spotify Web Playback SDK unavailable in this browser context.'
      );
      return false;
    }

    try {
      const player = new window.Spotify.Player({
        name: 'VYBE Music Player',
        volume: Math.max(0, Math.min(1, initialVolume)),
        getOAuthToken: async (cb) => {
          const token = await fetchShortLivedToken();
          if (token) cb(token);
        },
      });

      this.player = player;

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            this.setStatus(
              'unsupported',
              'Spotify Web Playback device timed out.'
            );
            resolve(false);
          }
        }, 12_000);

        player.addListener('ready', (payload) => {
          const data = payload as { device_id?: string };
          this.deviceId = data?.device_id || null;
          window.clearTimeout(timer);
          if (this.deviceId) {
            this.setStatus('ready', null);
            this.startPolling();
            if (!settled) {
              settled = true;
              resolve(true);
            }
          }
        });

        player.addListener('not_ready', () => {
          this.deviceId = null;
          this.setStatus('error', 'Spotify playback device went offline.');
        });

        player.addListener('initialization_error', (payload) => {
          const msg = (payload as { message?: string })?.message;
          window.clearTimeout(timer);
          this.setStatus(
            'unsupported',
            msg || 'Browser DRM (EME) prevented Spotify Web Playback.'
          );
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        player.addListener('account_error', (payload) => {
          const msg = (payload as { message?: string })?.message;
          window.clearTimeout(timer);
          this.setStatus(
            'unsupported',
            msg || 'Spotify Premium is required for direct Web Playback.'
          );
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        player.addListener('authentication_error', (payload) => {
          const msg = (payload as { message?: string })?.message;
          window.clearTimeout(timer);
          this.setStatus(
            'error',
            msg || 'Spotify playback authentication failed.'
          );
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        player.addListener('player_state_changed', (payload) => {
          const st = payload as {
            paused?: boolean;
            position?: number;
            duration?: number;
            track_window?: { current_track?: SpotifySdkRawTrack };
          } | null;
          if (!st) return;
          const track = mapSdkTrackSnapshot(
            st.track_window?.current_track,
            st.duration
          );
          this.onState({
            isPlaying: !st.paused,
            positionSec: (st.position || 0) / 1000,
            durationSec: (st.duration || 0) / 1000,
            uri: st.track_window?.current_track?.uri,
            track,
          });
        });

        player.connect().then((ok) => {
          if (!ok && !settled) {
            settled = true;
            window.clearTimeout(timer);
            this.setStatus('error', 'Could not connect Spotify Web Playback SDK.');
            resolve(false);
          }
        });
      });
    } catch {
      this.setStatus('error', 'Failed to initialize Spotify Web Playback SDK.');
      return false;
    }
  }

  private startPolling() {
    if (this.pollTimer !== null) return;
    this.pollTimer = window.setInterval(async () => {
      if (!this.player) return;
      try {
        const st = await this.player.getCurrentState();
        if (!st || st.paused) return;
        const track = mapSdkTrackSnapshot(
          st.track_window?.current_track,
          st.duration
        );
        this.onState({
          isPlaying: true,
          positionSec: (st.position || 0) / 1000,
          durationSec: (st.duration || 0) / 1000,
          uri: st.track_window?.current_track?.uri,
          track,
        });
      } catch {
        // Ignore transient SDK state read errors
      }
    }, 500);
  }

  async playUri(spotifyUri: string): Promise<boolean> {
    if (!this.deviceId) return false;
    const token = await fetchShortLivedToken();
    if (!token) return false;
    try {
      const res = await fetch(
        `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(this.deviceId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: [spotifyUri] }),
        }
      );
      return res.ok || res.status === 204;
    } catch {
      return false;
    }
  }

  async pause(): Promise<void> {
    try {
      await this.player?.pause();
    } catch {
      // Ignore
    }
  }

  async resume(): Promise<void> {
    try {
      await this.player?.resume();
    } catch {
      // Ignore
    }
  }

  async seek(seconds: number): Promise<void> {
    try {
      await this.player?.seek(Math.max(0, Math.round(seconds * 1000)));
    } catch {
      // Ignore
    }
  }

  async setVolume(volume0to1: number): Promise<void> {
    try {
      await this.player?.setVolume(Math.max(0, Math.min(1, volume0to1)));
    } catch {
      // Ignore
    }
  }

  destroy(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    try {
      this.player?.disconnect();
    } catch {
      // Ignore
    }
    this.player = null;
    this.deviceId = null;
    this.setStatus('idle', null);
  }

  getLastMessage(): string | null {
    return this.statusMessage;
  }
}
