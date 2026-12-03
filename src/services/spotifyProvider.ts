import { SpotifyStatusInfo } from '../types/music';

const DEFAULT_SPOTIFY_STATUS: SpotifyStatusInfo = {
  configured: false,
  hasClientId: false,
  hasRedirectUri: false,
  authenticated: false,
  displayName: null,
  product: null,
  expiresAt: null,
  callbackPath: '/api/spotify/callback',
  reason:
    'Pending configuration: set SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI once a permanent deployment URL is finalized.',
  requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
};

export async function fetchSpotifyStatus(
  signal?: AbortSignal
): Promise<SpotifyStatusInfo> {
  try {
    const res = await fetch('/api/spotify/status', { signal });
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
    const res = await fetch('/api/spotify/auth/url');
    const data = (await res.json()) as {
      url?: string;
      error?: string;
      message?: string;
    };
    if (!res.ok || !data.url) {
      return {
        ok: false,
        message:
          data.message ||
          'Spotify OAuth is not configured yet. Set SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI first.',
      };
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
      const timeout = window.setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve({
          ok: false,
          message: 'Spotify authorization timed out or window was closed.',
        });
      }, 180_000);

      const onMsg = (ev: MessageEvent) => {
        const d = ev.data as { type?: string; message?: string } | null;
        if (!d || typeof d.type !== 'string') return;
        if (d.type === 'SPOTIFY_AUTH_SUCCESS') {
          window.clearTimeout(timeout);
          window.removeEventListener('message', onMsg);
          resolve({
            ok: true,
            message: d.message || 'Spotify account connected.',
          });
        } else if (d.type === 'SPOTIFY_AUTH_ERROR') {
          window.clearTimeout(timeout);
          window.removeEventListener('message', onMsg);
          resolve({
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
    const res = await fetch('/api/spotify/disconnect', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function refreshSpotifySession(): Promise<boolean> {
  try {
    const res = await fetch('/api/spotify/refresh', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function searchSpotifyCatalog(query: string, signal?: AbortSignal) {
  const res = await fetch(
    `/api/spotify/search?q=${encodeURIComponent(query)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error('Spotify catalog search unavailable.');
  }
  return await res.json();
}
