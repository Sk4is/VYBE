import { SpotifyStatusInfo, Track } from '../types/music';

const DEFAULT_SPOTIFY_STATUS: SpotifyStatusInfo = {
  configured: false,
  hasClientId: false,
  hasRedirectUri: false,
  authenticated: false,
  displayName: null,
  product: null,
  expiresAt: null,
  callbackPath: '/auth/spotify/callback',
  redirectOrigin: null,
  missingEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
  reason:
    'Missing SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI environment variables on the server.',
  requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
};

export interface SpotifyArtistHit {
  id: string;
  name: string;
  artwork: string;
  genres: string[];
  followers: number | null;
  externalUrl: string | null;
}

export interface SpotifyAlbumHit {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  primaryType: string;
  releaseDate: string;
  artwork: string;
  totalTracks: number;
  externalUrl: string | null;
}

export interface SpotifyPlaylistHit {
  id: string;
  title: string;
  ownerName: string;
  description: string;
  artwork: string;
  trackCount: number;
  externalUrl: string | null;
}

export interface SpotifyCatalogSearchResponse {
  tracks: Track[];
  artists: SpotifyArtistHit[];
  albums: SpotifyAlbumHit[];
  playlists: SpotifyPlaylistHit[];
  hasMore: boolean;
}

export async function fetchSpotifyStatus(
  signal?: AbortSignal
): Promise<SpotifyStatusInfo> {
  try {
    const res = await fetch('/api/spotify/status', {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return DEFAULT_SPOTIFY_STATUS;
    return (await res.json()) as SpotifyStatusInfo;
  } catch {
    return DEFAULT_SPOTIFY_STATUS;
  }
}

export async function startSpotifyAuthPopup(): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const openerOrigin = window.location.origin;
    const res = await fetch(
      `/api/spotify/auth/url?openerOrigin=${encodeURIComponent(openerOrigin)}`,
      { credentials: 'include', cache: 'no-store' }
    );
    const data = (await res.json()) as {
      url?: string;
      callbackOrigin?: string | null;
      openerOrigin?: string;
      error?: string;
      message?: string;
    };
    if (!res.ok || !data.url) {
      return {
        ok: false,
        message:
          data.message ||
          'Spotify OAuth requires SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI on the server.',
      };
    }

    const allowedOrigins = new Set<string>([window.location.origin]);
    if (data.callbackOrigin) allowedOrigins.add(data.callbackOrigin);
    try {
      allowedOrigins.add(new URL(data.url).origin);
    } catch {
      // Ignore
    }

    const popup = window.open(
      data.url,
      'vybe_spotify_oauth',
      'width=520,height=680,menubar=no,toolbar=no'
    );
    if (!popup) {
      return {
        ok: false,
        message:
          'Popup window was blocked by the browser. Allow popups to sign in with Spotify.',
      };
    }

    return await new Promise<{ ok: boolean; message: string }>((resolve) => {
      let settled = false;

      const cleanup = () => {
        window.clearTimeout(timeout);
        window.clearInterval(closedPoll);
        window.removeEventListener('message', onMsg);
      };

      const finish = (result: { ok: boolean; message: string }) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };

      const timeout = window.setTimeout(() => {
        finish({
          ok: false,
          message: 'Spotify authorization timed out.',
        });
      }, 180_000);

      // If user closes popup manually or popup completes without message, re-check server session
      const closedPoll = window.setInterval(async () => {
        if (settled) return;
        try {
          if (popup.closed) {
            window.clearInterval(closedPoll);
            window.setTimeout(async () => {
              if (settled) return;
              const status = await fetchSpotifyStatus();
              if (status.authenticated) {
                finish({
                  ok: true,
                  message: status.displayName
                    ? `Connected to Spotify as ${status.displayName}.`
                    : 'Spotify account connected.',
                });
              } else {
                finish({
                  ok: false,
                  message: 'Spotify authorization window was closed before completing.',
                });
              }
            }, 350);
          }
        } catch {
          // Cross-origin popup window check can transiently throw; ignore
        }
      }, 500);

      const onMsg = async (ev: MessageEvent) => {
        if (!allowedOrigins.has(ev.origin)) {
          return;
        }
        const d = ev.data as {
          type?: string;
          message?: string;
          claimCode?: string;
        } | null;
        if (!d || typeof d.type !== 'string') return;

        if (d.type === 'SPOTIFY_AUTH_SUCCESS') {
          if (d.claimCode) {
            try {
              await fetch('/api/spotify/claim', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ claimCode: d.claimCode }),
              });
            } catch {
              // Fallback relies on direct cookie if claim request fails transiently
            }
          }
          finish({
            ok: true,
            message: d.message || 'Spotify account connected.',
          });
        } else if (d.type === 'SPOTIFY_AUTH_ERROR') {
          finish({
            ok: false,
            message: d.message || 'Spotify authorization failed.',
          });
        }
      };

      window.addEventListener('message', onMsg);
    });
  } catch {
    return {
      ok: false,
      message: 'Failed to initiate Spotify OAuth connection.',
    };
  }
}

export async function disconnectSpotify(): Promise<boolean> {
  try {
    const res = await fetch('/api/spotify/disconnect', {
      method: 'POST',
      credentials: 'include',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function refreshSpotifySession(): Promise<boolean> {
  try {
    const res = await fetch('/api/spotify/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export class SpotifyServiceError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function searchSpotifyCatalog(
  query: string,
  filter: 'all' | 'songs' | 'playlists' | 'channels' = 'all',
  signal?: AbortSignal
): Promise<SpotifyCatalogSearchResponse> {
  const params = new URLSearchParams({ q: query, filter });
  const res = await fetch(`/api/spotify/search?${params.toString()}`, {
    signal,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    throw new SpotifyServiceError(
      errBody?.message || 'Spotify catalog search unavailable.',
      errBody?.error || 'SPOTIFY_ERROR',
      res.status
    );
  }
  return (await res.json()) as SpotifyCatalogSearchResponse;
}

export async function fetchSpotifyAlbum(
  albumId: string,
  signal?: AbortSignal
): Promise<{
  id: string;
  title: string;
  artistName: string;
  releaseDate: string;
  artwork: string;
  tracks: Track[];
}> {
  const res = await fetch(
    `/api/spotify/album?id=${encodeURIComponent(albumId)}`,
    { signal, credentials: 'include' }
  );
  if (!res.ok) {
    throw new Error('Unable to load Spotify album.');
  }
  return await res.json();
}

export async function fetchSpotifyPlaylist(
  playlistId: string,
  signal?: AbortSignal
): Promise<{
  id: string;
  title: string;
  ownerName: string;
  description: string;
  artwork: string;
  tracks: Track[];
}> {
  const res = await fetch(
    `/api/spotify/playlist?id=${encodeURIComponent(playlistId)}`,
    { signal, credentials: 'include' }
  );
  if (!res.ok) {
    throw new Error('Unable to load Spotify playlist.');
  }
  return await res.json();
}
