import { SpotifyPlaybackCompatibility } from '../types/music';

export type SpotifySdkStatus =
  | 'idle'
  | 'initializing'
  | 'ready'
  | 'unsupported'
  | 'error';

export type SpotifySdkFailureCode =
  | 'EME_UNSUPPORTED'
  | 'ACCOUNT_NOT_PREMIUM'
  | 'TIMEOUT'
  | 'AUTH_ERROR'
  | null;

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

export interface SpotifySdkDisallows {
  pausing?: boolean;
  resuming?: boolean;
  seeking?: boolean;
  skippingNext?: boolean;
  skippingPrev?: boolean;
}

export interface SpotifyWebPlayerState {
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  uri?: string;
  currentlyPlayingType?: 'track' | 'episode' | 'ad' | 'unknown';
  isAdPlaying?: boolean;
  disallows?: SpotifySdkDisallows;
  track?: SpotifySdkTrackSnapshot;
  previousTrackUris?: string[];
  nextTrackUris?: string[];
}

interface SpotifySdkRawTrack {
  id?: string;
  uri?: string;
  type?: string;
  media_type?: string;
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
    disallows?: {
      pausing?: boolean;
      resuming?: boolean;
      seeking?: boolean;
      skipping_next?: boolean;
      skipping_prev?: boolean;
    };
    track_window?: {
      current_track?: SpotifySdkRawTrack;
      previous_tracks?: SpotifySdkRawTrack[];
      next_tracks?: SpotifySdkRawTrack[];
    };
  } | null>;
}

function detectBrowserName(): {
  browserName: string;
  isLikelyUnsupportedBrowser: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { browserName: 'Browser', isLikelyUnsupportedBrowser: false };
  }
  const ua = navigator.userAgent || '';
  if (/Helium/i.test(ua)) {
    return { browserName: 'Helium Browser', isLikelyUnsupportedBrowser: true };
  }
  if (/Edg\//i.test(ua)) {
    return { browserName: 'Microsoft Edge', isLikelyUnsupportedBrowser: false };
  }
  if (/Firefox\//i.test(ua)) {
    return { browserName: 'Mozilla Firefox', isLikelyUnsupportedBrowser: false };
  }
  if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua) && !/OPR\//i.test(ua)) {
    return { browserName: 'Google Chrome', isLikelyUnsupportedBrowser: false };
  }
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    return { browserName: 'Safari', isLikelyUnsupportedBrowser: false };
  }
  if (/Chromium/i.test(ua)) {
    return { browserName: 'Chromium Browser', isLikelyUnsupportedBrowser: true };
  }
  return { browserName: 'Web Browser', isLikelyUnsupportedBrowser: false };
}

function isEmeFailureMessage(msg?: string | null): boolean {
  if (!msg) return false;
  return /key\s*system|emeerror|widevine|encrypted\s*media|drm/i.test(msg);
}

let cachedDrmProbePromise: Promise<SpotifyPlaybackCompatibility> | null = null;

/**
 * Probes genuine browser EME / Widevine DRM support using standard MediaKeySystemAccess APIs.
 * Never attempts to bypass DRM; identifies unsupported environments cleanly so VYBE can
 * disable repeated SDK init loops and offer Spotify Connect / Open in Spotify / 30s previews.
 */
export function probeDrmPlaybackCapabilities(): Promise<SpotifyPlaybackCompatibility> {
  if (cachedDrmProbePromise) return cachedDrmProbePromise;

  cachedDrmProbePromise = (async (): Promise<SpotifyPlaybackCompatibility> => {
    const { browserName, isLikelyUnsupportedBrowser } = detectBrowserName();
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return {
        checked: true,
        drmSupported: false,
        emeAvailable: false,
        widevineSupported: false,
        secureContext: false,
        browserName,
        isLikelyUnsupportedBrowser,
        reason: 'Browser playback environment unavailable.',
        sdkFailureCode: null,
        sdkFailureMessage: null,
      };
    }

    const secureContext = Boolean(window.isSecureContext);
    const emeAvailable = typeof navigator.requestMediaKeySystemAccess === 'function';

    if (!secureContext || !emeAvailable) {
      return {
        checked: true,
        drmSupported: false,
        emeAvailable,
        widevineSupported: false,
        secureContext,
        browserName,
        isLikelyUnsupportedBrowser: true,
        reason: !secureContext
          ? 'Embedded Spotify Web Playback requires a secure HTTPS context.'
          : `${browserName} does not expose Encrypted Media Extensions (EME) required by Spotify Web Playback.`,
        sdkFailureCode: 'EME_UNSUPPORTED',
        sdkFailureMessage: null,
      };
    }

    let widevineSupported = false;
    try {
      const probe = navigator.requestMediaKeySystemAccess('com.widevine.alpha', [
        {
          initDataTypes: ['cenc'],
          audioCapabilities: [
            {
              contentType: 'audio/mp4; codecs="mp4a.40.2"',
              robustness: 'SW_SECURE_CRYPTO',
            },
            {
              contentType: 'audio/webm; codecs="opus"',
              robustness: 'SW_SECURE_CRYPTO',
            },
            {
              contentType: 'audio/mp4; codecs="mp4a.40.2"',
            },
          ],
        },
      ]);

      const timeout = new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), 2200)
      );
      const access = await Promise.race([probe, timeout]);
      widevineSupported = Boolean(access);
    } catch {
      widevineSupported = false;
    }

    const reason = widevineSupported
      ? null
      : `${browserName} does not include a supported Widevine DRM key system required for embedded Spotify Web Playback. You can browse catalog metadata, play available 30s previews, control another device via Spotify Connect, or open tracks in the Spotify app.`;

    return {
      checked: true,
      drmSupported: widevineSupported,
      emeAvailable,
      widevineSupported,
      secureContext,
      browserName,
      isLikelyUnsupportedBrowser: isLikelyUnsupportedBrowser || !widevineSupported,
      reason,
      sdkFailureCode: widevineSupported ? null : 'EME_UNSUPPORTED',
      sdkFailureMessage: null,
    };
  })();

  return cachedDrmProbePromise;
}

function extractSpotifyIdFromUri(uri?: string): string {
  if (!uri) return '';
  const parts = uri.split(':');
  return parts.length >= 3 ? parts[parts.length - 1] || '' : '';
}

function isSdkAdTrack(raw?: SpotifySdkRawTrack): boolean {
  if (!raw) return false;
  const typeVal = (raw.type || raw.media_type || '').toLowerCase();
  const uriVal = (raw.uri || '').toLowerCase();
  return typeVal === 'ad' || uriVal.startsWith('spotify:ad:');
}

function mapSdkTrackSnapshot(
  raw?: SpotifySdkRawTrack,
  fallbackDurationMs?: number
): SpotifySdkTrackSnapshot | undefined {
  if (!raw?.uri || isSdkAdTrack(raw)) return undefined;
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
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('/api/spotify/token', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { accessToken?: string };
        return data.accessToken || null;
      }
      if ((res.status === 503 || res.status >= 500) && attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 550));
        continue;
      }
      return null;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 550));
        continue;
      }
      return null;
    }
  }
  return null;
}

export class SpotifyWebPlaybackController {
  private player: SpotifySdkPlayerInstance | null = null;
  private deviceId: string | null = null;
  private status: SpotifySdkStatus = 'idle';
  private statusMessage: string | null = null;
  private failureCode: SpotifySdkFailureCode = null;
  private pollTimer: number | null = null;
  private destroyed = false;
  private lastPollWasPlaying = false;
  private lastEmittedPaused = true;
  private lastEmittedPosSec = -1;
  private lastEmittedUri: string | undefined = undefined;
  private lastPlayHttpStatus: number | null = null;
  private desiredVolume = 0.53;
  private onState: (state: SpotifyWebPlayerState) => void;
  private onStatus: (
    status: SpotifySdkStatus,
    message: string | null,
    failureCode: SpotifySdkFailureCode
  ) => void;

  constructor(callbacks: {
    onState: (state: SpotifyWebPlayerState) => void;
    onStatus: (
      status: SpotifySdkStatus,
      message: string | null,
      failureCode: SpotifySdkFailureCode
    ) => void;
  }) {
    this.onState = callbacks.onState;
    this.onStatus = callbacks.onStatus;
  }

  getStatus(): SpotifySdkStatus {
    return this.status;
  }

  getFailureCode(): SpotifySdkFailureCode {
    return this.failureCode;
  }

  getDeviceId(): string | null {
    return this.deviceId;
  }

  private setStatus(
    status: SpotifySdkStatus,
    message: string | null,
    failureCode: SpotifySdkFailureCode = null
  ) {
    if (this.destroyed && status !== 'idle') return;
    this.status = status;
    this.statusMessage = message;
    this.failureCode = failureCode;
    this.onStatus(status, message, failureCode);
  }

  private stopPolling() {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async init(initialVolume = 0.53): Promise<boolean> {
    this.destroyed = false;
    this.desiredVolume = Math.max(
      0,
      Math.min(1, Number.isFinite(initialVolume) ? initialVolume : 0.53)
    );
    if (this.status === 'ready' && this.deviceId) {
      void this.player?.setVolume(this.desiredVolume).catch(() => {});
      return true;
    }
    // Prevent repeated initialization loops once browser DRM/account incompatibility is confirmed
    if (this.status === 'initializing' || this.status === 'unsupported') {
      return false;
    }

    const compat = await probeDrmPlaybackCapabilities();
    if (this.destroyed) return false;
    if (!compat.drmSupported) {
      this.setStatus('unsupported', compat.reason, 'EME_UNSUPPORTED');
      return false;
    }

    this.setStatus('initializing', null, null);
    const loaded = await loadSpotifySdkScript();
    if (!loaded || !window.Spotify?.Player) {
      this.setStatus(
        'unsupported',
        'Spotify Web Playback SDK unavailable in this browser context.',
        'EME_UNSUPPORTED'
      );
      return false;
    }

    try {
      const player = new window.Spotify.Player({
        name: 'VYBE Music Player',
        volume: this.desiredVolume,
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
              'Spotify Web Playback device timed out in this browser.',
              'TIMEOUT'
            );
            resolve(false);
          }
        }, 12_000);

        player.addListener('ready', (payload) => {
          const data = payload as { device_id?: string };
          this.deviceId = data?.device_id || null;
          window.clearTimeout(timer);
          if (this.deviceId) {
            this.setStatus('ready', null, null);
            void player.setVolume(this.desiredVolume).catch(() => {});
            this.startPolling();
            if (!settled) {
              settled = true;
              resolve(true);
            }
          }
        });

        player.addListener('not_ready', () => {
          this.deviceId = null;
          this.stopPolling();
          if (this.status !== 'unsupported') {
            this.setStatus('error', 'Spotify playback device went offline.', null);
          }
        });

        player.addListener('initialization_error', (payload) => {
          const msg = (payload as { message?: string })?.message;
          window.clearTimeout(timer);
          this.stopPolling();
          try {
            player.disconnect();
          } catch {
            // Ignore cleanup failure
          }
          this.player = null;
          this.deviceId = null;
          const isEme = isEmeFailureMessage(msg);
          this.setStatus(
            'unsupported',
            isEme
              ? `${compat.browserName} lacks Widevine DRM support for Spotify Web Playback (${msg}).`
              : msg || 'Browser DRM (EME) prevented Spotify Web Playback.',
            'EME_UNSUPPORTED'
          );
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        player.addListener('playback_error', (payload) => {
          const msg = (payload as { message?: string })?.message || '';
          if (isEmeFailureMessage(msg)) {
            window.clearTimeout(timer);
            this.stopPolling();
            try {
              player.disconnect();
            } catch {
              // Ignore
            }
            this.player = null;
            this.deviceId = null;
            this.setStatus(
              'unsupported',
              `${compat.browserName} cannot play DRM-protected Spotify audio (${msg}).`,
              'EME_UNSUPPORTED'
            );
            if (!settled) {
              settled = true;
              resolve(false);
            }
          }
        });

        player.addListener('account_error', (payload) => {
          const msg = (payload as { message?: string })?.message;
          window.clearTimeout(timer);
          this.stopPolling();
          this.setStatus(
            'unsupported',
            msg || 'Spotify Premium is required for direct Web Playback.',
            'ACCOUNT_NOT_PREMIUM'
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
            msg || 'Spotify playback authentication failed.',
            'AUTH_ERROR'
          );
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        player.addListener('player_state_changed', (payload) => {
          if (this.destroyed) return;
          const st = payload as {
            paused?: boolean;
            position?: number;
            duration?: number;
            disallows?: {
              pausing?: boolean;
              resuming?: boolean;
              seeking?: boolean;
              skipping_next?: boolean;
              skipping_prev?: boolean;
            };
            track_window?: {
              current_track?: SpotifySdkRawTrack;
              previous_tracks?: SpotifySdkRawTrack[];
              next_tracks?: SpotifySdkRawTrack[];
            };
          } | null;
          if (!st) return;
          const isPlaying = !st.paused;
          const positionSec = (st.position || 0) / 1000;
          const durationSec = (st.duration || 0) / 1000;
          const currentRaw = st.track_window?.current_track;
          const uri = currentRaw?.uri;
          const isAdPlaying = isSdkAdTrack(currentRaw);
          const rawType = (currentRaw?.type || currentRaw?.media_type || '').toLowerCase();
          const currentlyPlayingType = isAdPlaying
            ? 'ad'
            : rawType === 'episode'
              ? 'episode'
              : currentRaw
                ? 'track'
                : 'unknown';
          this.lastPollWasPlaying = isPlaying;
          this.lastEmittedPaused = Boolean(st.paused);
          this.lastEmittedPosSec = positionSec;
          this.lastEmittedUri = uri;
          const track = mapSdkTrackSnapshot(currentRaw, st.duration);
          const previousTrackUris = (st.track_window?.previous_tracks || [])
            .map((t) => t?.uri)
            .filter((u): u is string => Boolean(u));
          const nextTrackUris = (st.track_window?.next_tracks || [])
            .map((t) => t?.uri)
            .filter((u): u is string => Boolean(u));
          this.onState({
            isPlaying,
            positionSec,
            durationSec,
            uri,
            currentlyPlayingType,
            isAdPlaying,
            disallows: st.disallows
              ? {
                  pausing: Boolean(st.disallows.pausing),
                  resuming: Boolean(st.disallows.resuming),
                  seeking: Boolean(st.disallows.seeking),
                  skippingNext: Boolean(st.disallows.skipping_next),
                  skippingPrev: Boolean(st.disallows.skipping_prev),
                }
              : undefined,
            track,
            previousTrackUris,
            nextTrackUris,
          });
        });

        player.connect().then((ok) => {
          if (!ok && !settled) {
            settled = true;
            window.clearTimeout(timer);
            this.setStatus(
              'error',
              'Could not connect Spotify Web Playback SDK.',
              null
            );
            resolve(false);
          }
        });
      });
    } catch {
      this.setStatus('error', 'Failed to initialize Spotify Web Playback SDK.', null);
      return false;
    }
  }

  async pollNow(): Promise<void> {
    if (this.destroyed || !this.player || this.status !== 'ready') return;
    try {
      const st = await this.player.getCurrentState();
      if (this.destroyed) return;
      if (!st) {
        // If playback was active and SDK cleared player state cleanly, emit paused-empty once
        if (this.lastPollWasPlaying) {
          this.lastPollWasPlaying = false;
          this.lastEmittedPaused = true;
          this.lastEmittedPosSec = 0;
          this.lastEmittedUri = undefined;
          this.onState({
            isPlaying: false,
            positionSec: 0,
            durationSec: 0,
            uri: undefined,
            track: undefined,
            previousTrackUris: [],
            nextTrackUris: [],
          });
        }
        return;
      }

      const isPlaying = !st.paused;
      const positionSec = (st.position || 0) / 1000;
      const durationSec = (st.duration || 0) / 1000;
      const uri = st.track_window?.current_track?.uri;
      const pausedTransition = st.paused && this.lastPollWasPlaying;
      const changedWhilePaused =
        st.paused &&
        (!this.lastEmittedPaused ||
          uri !== this.lastEmittedUri ||
          Math.abs(positionSec - this.lastEmittedPosSec) > 0.25);

      if (st.paused && !pausedTransition && !changedWhilePaused) {
        return;
      }

      this.lastPollWasPlaying = isPlaying;
      this.lastEmittedPaused = Boolean(st.paused);
      this.lastEmittedPosSec = positionSec;
      this.lastEmittedUri = uri;

      const currentRaw = st.track_window?.current_track;
      const track = mapSdkTrackSnapshot(currentRaw, st.duration);
      const isAdPlaying = isSdkAdTrack(currentRaw);
      const rawType = (currentRaw?.type || currentRaw?.media_type || '').toLowerCase();
      const currentlyPlayingType = isAdPlaying
        ? 'ad'
        : rawType === 'episode'
          ? 'episode'
          : currentRaw
            ? 'track'
            : 'unknown';
      const previousTrackUris = (st.track_window?.previous_tracks || [])
        .map((t) => t?.uri)
        .filter((u): u is string => Boolean(u));
      const nextTrackUris = (st.track_window?.next_tracks || [])
        .map((t) => t?.uri)
        .filter((u): u is string => Boolean(u));

      this.onState({
        isPlaying,
        positionSec,
        durationSec,
        uri,
        currentlyPlayingType,
        isAdPlaying,
        disallows: st.disallows
          ? {
              pausing: Boolean(st.disallows.pausing),
              resuming: Boolean(st.disallows.resuming),
              seeking: Boolean(st.disallows.seeking),
              skippingNext: Boolean(st.disallows.skipping_next),
              skippingPrev: Boolean(st.disallows.skipping_prev),
            }
          : undefined,
        track,
        previousTrackUris,
        nextTrackUris,
      });
    } catch {
      // Ignore transient SDK state read errors
    }
  }

  private startPolling() {
    if (this.pollTimer !== null) return;
    this.pollTimer = window.setInterval(() => {
      void this.pollNow();
    }, 500);
  }

  getLastPlayHttpStatus(): number | null {
    return this.lastPlayHttpStatus;
  }

  async playUri(spotifyUri: string, positionMs?: number): Promise<boolean> {
    if (!this.deviceId || this.status !== 'ready') return false;
    this.lastPlayHttpStatus = null;
    const safePosMs =
      typeof positionMs === 'number' && Number.isFinite(positionMs) && positionMs > 0
        ? Math.round(positionMs)
        : 0;
    for (let attempt = 0; attempt < 2; attempt++) {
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
            body: JSON.stringify({
              uris: [spotifyUri],
              ...(safePosMs > 0 ? { position_ms: safePosMs } : {}),
            }),
          }
        );
        this.lastPlayHttpStatus = res.status;
        if (res.ok || res.status === 204) {
          void this.player?.setVolume(this.desiredVolume).catch(() => {});
          window.setTimeout(() => {
            if (!this.destroyed && this.status === 'ready') {
              void this.player?.setVolume(this.desiredVolume).catch(() => {});
            }
          }, 180);
          return true;
        }
        // Retry once on transient token expiry (401), dormant-device (404), or Spotify 5xx
        if ((res.status === 401 || res.status === 404 || res.status >= 500) && attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 320));
          continue;
        }
        return false;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 320));
          continue;
        }
        return false;
      }
    }
    return false;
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

  getDesiredVolume(): number {
    return this.desiredVolume;
  }

  async setVolume(volume0to1: number): Promise<void> {
    const safe = Math.max(
      0,
      Math.min(1, Number.isFinite(volume0to1) ? volume0to1 : 0)
    );
    this.desiredVolume = safe;
    if (!this.player || this.status !== 'ready') return;
    try {
      await this.player.setVolume(safe);
    } catch {
      // Ignore
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.lastPollWasPlaying = false;
    this.stopPolling();
    try {
      this.player?.disconnect();
    } catch {
      // Ignore
    }
    this.player = null;
    this.deviceId = null;
    this.setStatus('idle', null, null);
  }

  getLastMessage(): string | null {
    return this.statusMessage;
  }
}
