import { translate } from '../i18n/translations';
import {
  AppLanguage,
  SpotifyAlbumDetailData,
  SpotifyAlbumSummary,
  SpotifyArtistAlbumGroup,
  SpotifyArtistProfileData,
  SpotifyArtistTrackSearchResponse,
  SpotifyCarouselPool,
  SpotifyConnectDevice,
  SpotifyDiscoverData,
  SpotifyHomeFeed,
  SpotifyPlaylistDetailData,
  SpotifyRecentlyPlayedResponse,
  SpotifySearchFilter,
  SpotifySearchResponse,
  SpotifyStatusInfo,
  SpotifySubscriptionTier,
  Track,
} from '../types/music';
import {
  clearAllPersistentCache,
  deletePersistentCacheByPrefix,
  getPersistentCache,
  recordClientDuplicatePrevented,
  recordClientError,
  recordClientRequest,
  setPersistentCache,
} from './persistentCache';

function getActiveLang(): AppLanguage {
  if (
    typeof document !== 'undefined' &&
    document.documentElement.lang?.toLowerCase().startsWith('en')
  ) {
    return 'en';
  }
  return 'es';
}

const DEFAULT_SPOTIFY_STATUS: SpotifyStatusInfo = {
  configured: false,
  hasClientId: false,
  hasRedirectUri: false,
  authenticated: false,
  userId: null,
  displayName: null,
  product: null,
  subscriptionTier: 'unknown',
  capabilities: {
    canSearchCatalog: false,
    canBrowseLibrary: false,
    canStreamFullTracks: false,
    canUseWebPlaybackSdk: false,
    canUseConnectPlayback: false,
    canPlayTrackPreviews: false,
  },
  apiAccessError: null,
  developerModeLimited: false,
  avatarUrl: null,
  expiresAt: null,
  grantedScopes: [],
  canPersonalize: false,
  canModifyLibrary: false,
  canFollow: false,
  canModifyPlaylists: false,
  canUploadPlaylistImage: false,
  needsScopeReconnect: false,
  callbackPath: '/auth/spotify/callback',
  redirectOrigin: null,
  missingEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
  reason:
    'Missing SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI environment variables on the server.',
  requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
};

let activeClientCacheScope = 'u:anon:none';

export function setSpotifyClientCacheScope(
  vybeUserId?: string | null,
  spotifyUserId?: string | null
): void {
  const nextScope = `u:${vybeUserId || 'anon'}:${spotifyUserId || 'none'}`;
  if (nextScope !== activeClientCacheScope) {
    inflightRequests.clear();
  }
  activeClientCacheScope = nextScope;
}

function getScopedCacheKey(suffix: string): string {
  return `sp:${activeClientCacheScope}:${suffix}`;
}

export function normalizeSpotifyTier(
  status?: Partial<SpotifyStatusInfo> | null
): SpotifySubscriptionTier {
  if (!status?.authenticated) return 'unknown';
  if (
    status.subscriptionTier === 'premium' ||
    status.subscriptionTier === 'free' ||
    status.subscriptionTier === 'unknown'
  ) {
    return status.subscriptionTier;
  }
  const prod = String(status.product || '').trim().toLowerCase();
  if (prod === 'premium') return 'premium';
  if (prod === 'free' || prod === 'open') return 'free';
  return 'unknown';
}

export class SpotifyServiceError extends Error {
  code: string;
  status: number;
  retryAfterSec?: number;
  needsScopeReconnect: boolean;

  constructor(
    message: string,
    code: string,
    status: number,
    retryAfterSec?: number
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
    this.needsScopeReconnect = code === 'SPOTIFY_INSUFFICIENT_SCOPE';
  }
}

const inflightRequests = new Map<string, Promise<unknown>>();

function dedupeInflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key);
  if (existing) {
    recordClientDuplicatePrevented();
    return existing as Promise<T>;
  }
  recordClientRequest();
  const promise = fn().finally(() => {
    inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
}

async function parseSpotifyErrorResponse(res: Response): Promise<SpotifyServiceError> {
  const body = (await res.json().catch(() => null)) as {
    error?: string;
    message?: string;
    retryAfterSec?: number;
  } | null;

  const lang = getActiveLang();
  const code = body?.error || (res.status === 401 ? 'SPOTIFY_UNAUTHENTICATED' : 'SPOTIFY_ERROR');
  const message =
    body?.message ||
    (code === 'SPOTIFY_DEV_MODE_RESTRICTED'
      ? translate(lang, 'playback.errDevModeRestricted')
      : code === 'SPOTIFY_PREMIUM_REQUIRED'
        ? translate(lang, 'playback.errPremiumRequired')
        : res.status === 429
          ? translate(lang, 'playback.errSpotifyRateLimit')
          : res.status === 403
            ? translate(lang, 'playback.errSpotifyScope')
            : res.status === 401
              ? translate(lang, 'playback.errSpotifyExpired')
              : translate(lang, 'playback.errSpotifyFailed'));
  recordClientError(message);
  return new SpotifyServiceError(message, code, res.status, body?.retryAfterSec);
}

export async function fetchSpotifyStatusStrict(
  signal?: AbortSignal,
  options?: { forceRefresh?: boolean }
): Promise<SpotifyStatusInfo | null> {
  try {
    const suffix = options?.forceRefresh ? '?refresh=1' : '';
    const res = await fetch(`/api/spotify/status${suffix}`, {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as SpotifyStatusInfo;
  } catch {
    return null;
  }
}

export async function fetchSpotifyStatus(
  signal?: AbortSignal
): Promise<SpotifyStatusInfo> {
  const status = await fetchSpotifyStatusStrict(signal);
  return status ?? DEFAULT_SPOTIFY_STATUS;
}

export async function startSpotifyAuthPopup(options?: {
  switchAccount?: boolean;
}): Promise<{
  ok: boolean;
  cancelled?: boolean;
  message: string;
}> {
  const isSwitch = Boolean(options?.switchAccount);
  try {
    const openerOrigin = window.location.origin;
    const urlParams = new URLSearchParams({
      openerOrigin,
      showDialog: '1',
      ...(isSwitch ? { switchAccount: '1' } : {}),
    });
    const res = await fetch(`/api/spotify/auth/url?${urlParams.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = (await res.json()) as {
      url?: string;
      state?: string;
      callbackOrigin?: string | null;
      openerOrigin?: string;
      error?: string;
      message?: string;
    };
    const lang = getActiveLang();
    if (!res.ok || !data.url) {
      return {
        ok: false,
        message:
          data.message || translate(lang, 'playback.errSpotifyNotConfigured'),
      };
    }

    const allowedOrigins = new Set<string>([window.location.origin]);
    if (data.callbackOrigin) allowedOrigins.add(data.callbackOrigin);
    try {
      allowedOrigins.add(new URL(data.url).origin);
    } catch {
      // Ignore
    }

    const isStandalonePwa =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    const uaLower = window.navigator.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(uaLower) ||
      (window.navigator.platform === 'MacIntel' &&
        window.navigator.maxTouchPoints > 1);
    const isMobileUa =
      isIosDevice || /android|mobile|tablet/.test(uaLower);

    // On iOS installed PWAs, window.open opens SFSafariViewController without window.opener,
    // trapping users on a blank close page. Redirecting the PWA window keeps OAuth seamless.
    if (isStandalonePwa && isIosDevice) {
      try {
        window.sessionStorage.setItem('vybe_spotify_oauth_redirect', '1');
      } catch {
        // Ignore sessionStorage restrictions
      }
      window.location.assign(data.url);
      return {
        ok: true,
        message: translate(lang, 'settings.spotifyOpening'),
      };
    }

    const popup = window.open(
      data.url,
      'vybe_spotify_oauth',
      'width=520,height=680,menubar=no,toolbar=no'
    );
    if (!popup) {
      if (isStandalonePwa || isMobileUa) {
        try {
          window.sessionStorage.setItem('vybe_spotify_oauth_redirect', '1');
        } catch {
          // Ignore sessionStorage restrictions
        }
        window.location.assign(data.url);
        return {
          ok: true,
          message: translate(lang, 'settings.spotifyOpening'),
        };
      }
      return {
        ok: false,
        message: translate(lang, 'playback.errSpotifyPopupBlocked'),
      };
    }

    const authState = data.state || '';

    return await new Promise<{
      ok: boolean;
      cancelled?: boolean;
      message: string;
    }>((resolve) => {
      let settled = false;

      const cleanup = () => {
        window.clearTimeout(timeout);
        window.clearInterval(closedPoll);
        window.removeEventListener('message', onMsg);
        document.removeEventListener('visibilitychange', onVisibilityCheck);
      };

      const finish = (result: {
        ok: boolean;
        cancelled?: boolean;
        message: string;
      }) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };

      const onVisibilityCheck = async () => {
        if (settled || document.visibilityState !== 'visible' || !authState) {
          return;
        }
        try {
          const chk = await fetch(
            `/api/spotify/auth/check?state=${encodeURIComponent(authState)}`,
            { credentials: 'include', cache: 'no-store' }
          );
          if (!chk.ok) return;
          const outcome = (await chk.json()) as {
            status?: 'pending' | 'success' | 'error';
            message?: string;
            displayName?: string | null;
          };
          const curLang = getActiveLang();
          if (outcome.status === 'success') {
            await deletePersistentCacheByPrefix('sp:');
            finish({
              ok: true,
              message: outcome.displayName
                ? translate(curLang, 'playback.errSpotifyConnectedAs', {
                    name: outcome.displayName,
                  })
                : outcome.message ||
                  translate(curLang, 'playback.errSpotifyConnected'),
            });
          } else if (outcome.status === 'error') {
            finish({
              ok: false,
              message:
                outcome.message ||
                translate(curLang, 'playback.errSpotifyAuthFailed'),
            });
          }
        } catch {
          // Ignore transient polling error on focus
        }
      };
      document.addEventListener('visibilitychange', onVisibilityCheck);

      const timeout = window.setTimeout(() => {
        finish({
          ok: false,
          message: translate(getActiveLang(), 'playback.errSpotifyAuthTimeout'),
        });
      }, 180_000);

      const closedPoll = window.setInterval(async () => {
        if (settled) return;
        try {
          if (popup.closed) {
            window.clearInterval(closedPoll);
            window.setTimeout(async () => {
              if (settled) return;
              const curLang = getActiveLang();

              // Verify exact OAuth state outcome on the server first so switching accounts
              // never treats closing the popup as a successful switch.
              if (authState) {
                try {
                  const chk = await fetch(
                    `/api/spotify/auth/check?state=${encodeURIComponent(authState)}`,
                    { credentials: 'include', cache: 'no-store' }
                  );
                  if (chk.ok) {
                    const outcome = (await chk.json()) as {
                      status?: 'pending' | 'success' | 'error';
                      message?: string;
                      displayName?: string | null;
                    };
                    if (outcome.status === 'success') {
                      await deletePersistentCacheByPrefix('sp:');
                      finish({
                        ok: true,
                        message: outcome.displayName
                          ? translate(curLang, 'playback.errSpotifyConnectedAs', {
                              name: outcome.displayName,
                            })
                          : outcome.message ||
                            translate(curLang, 'playback.errSpotifyConnected'),
                      });
                      return;
                    }
                    if (outcome.status === 'error') {
                      finish({
                        ok: false,
                        message:
                          outcome.message ||
                          translate(curLang, 'playback.errSpotifyAuthFailed'),
                      });
                      return;
                    }
                    // Still pending -> popup closed before finishing auth
                    finish({
                      ok: false,
                      cancelled: true,
                      message: translate(curLang, 'playback.errSpotifyWindowClosed'),
                    });
                    return;
                  }
                } catch {
                  // Fallback below if /check fails transiently
                }
              }

              if (isSwitch) {
                finish({
                  ok: false,
                  cancelled: true,
                  message: translate(curLang, 'playback.errSpotifyWindowClosed'),
                });
                return;
              }

              const status = await fetchSpotifyStatusStrict();
              if (status?.authenticated) {
                finish({
                  ok: true,
                  message: status.displayName
                    ? translate(curLang, 'playback.errSpotifyConnectedAs', {
                        name: status.displayName,
                      })
                    : translate(curLang, 'playback.errSpotifyConnected'),
                });
              } else {
                finish({
                  ok: false,
                  cancelled: true,
                  message: translate(curLang, 'playback.errSpotifyWindowClosed'),
                });
              }
            }, 350);
          }
        } catch {
          // Cross-origin popup window check can transiently throw; ignore
        }
      }, 500);

      const onMsg = async (ev: MessageEvent) => {
        if (!allowedOrigins.has(ev.origin)) return;
        const d = ev.data as {
          type?: string;
          message?: string;
          claimCode?: string;
        } | null;
        if (!d || typeof d.type !== 'string') return;

        const curLang = getActiveLang();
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
          await deletePersistentCacheByPrefix('sp:');
          finish({
            ok: true,
            message: d.message || translate(curLang, 'playback.errSpotifyConnected'),
          });
        } else if (d.type === 'SPOTIFY_AUTH_ERROR') {
          finish({
            ok: false,
            message: d.message || translate(curLang, 'playback.errSpotifyAuthFailed'),
          });
        }
      };

      window.addEventListener('message', onMsg);
    });
  } catch {
    return {
      ok: false,
      message: translate(getActiveLang(), 'playback.errSpotifyAuthInit'),
    };
  }
}

export async function disconnectSpotify(): Promise<boolean> {
  try {
    const res = await fetch('/api/spotify/disconnect', {
      method: 'POST',
      credentials: 'include',
    });
    await clearAllPersistentCache();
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

export async function fetchSpotifyHome(
  forceRefresh = false,
  signal?: AbortSignal
): Promise<SpotifyHomeFeed> {
  const cacheKey = getScopedCacheKey('home:v1');
  if (!forceRefresh) {
    const hit = await getPersistentCache<SpotifyHomeFeed>(cacheKey);
    if (hit) return hit;
  }

  return dedupeInflight(
    `${cacheKey}:${forceRefresh ? 'fresh' : 'cached'}`,
    async () => {
      const res = await fetch(
        `/api/spotify/home${forceRefresh ? '?refresh=1' : ''}`,
        {
          signal,
          credentials: 'include',
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        throw await parseSpotifyErrorResponse(res);
      }
      const data = (await res.json()) as SpotifyHomeFeed;
      await setPersistentCache(cacheKey, 'home', data);
      return data;
    }
  );
}

export async function fetchSpotifyCarouselPool(
  forceRefresh = false,
  signal?: AbortSignal
): Promise<SpotifyCarouselPool> {
  const cacheKey = getScopedCacheKey('carousel-pool:v1');
  if (!forceRefresh) {
    const hit = await getPersistentCache<SpotifyCarouselPool>(cacheKey);
    if (hit) return hit;
  }

  return dedupeInflight(
    `${cacheKey}:${forceRefresh ? 'fresh' : 'cached'}`,
    async () => {
      const res = await fetch(
        `/api/spotify/carousel-pool${forceRefresh ? '?refresh=1' : ''}`,
        {
          signal,
          credentials: 'include',
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        throw await parseSpotifyErrorResponse(res);
      }
      const data = (await res.json()) as SpotifyCarouselPool;
      await setPersistentCache(cacheKey, 'home', data);
      return data;
    }
  );
}

export async function fetchSpotifyDiscover(
  forceRefresh = false,
  signal?: AbortSignal
): Promise<SpotifyDiscoverData> {
  const cacheKey = getScopedCacheKey('discover:v1');
  if (!forceRefresh) {
    const hit = await getPersistentCache<SpotifyDiscoverData>(cacheKey);
    if (hit) return hit;
  }

  return dedupeInflight(
    `${cacheKey}:${forceRefresh ? 'fresh' : 'cached'}`,
    async () => {
      const res = await fetch(
        `/api/spotify/discover${forceRefresh ? '?refresh=1' : ''}`,
        {
          signal,
          credentials: 'include',
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        throw await parseSpotifyErrorResponse(res);
      }
      const data = (await res.json()) as SpotifyDiscoverData;
      await setPersistentCache(cacheKey, 'home', data);
      return data;
    }
  );
}

export async function fetchSpotifyRecentlyPlayed(
  forceRefresh = false,
  signal?: AbortSignal
): Promise<SpotifyRecentlyPlayedResponse> {
  const res = await fetch(
    `/api/spotify/recently-played${forceRefresh ? '?refresh=1' : ''}`,
    {
      signal,
      credentials: 'include',
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return (await res.json()) as SpotifyRecentlyPlayedResponse;
}

export async function searchSpotifyCatalog(
  query: string,
  filter: SpotifySearchFilter = 'all',
  offset = 0,
  signal?: AbortSignal
): Promise<SpotifySearchResponse> {
  const q = query.trim();
  if (!q) {
    return {
      query: '',
      filter,
      topResult: null,
      tracks: [],
      artists: [],
      albums: [],
      playlists: [],
      hasMore: false,
      nextOffset: null,
    };
  }

  const cacheKey = getScopedCacheKey(`search:${filter}:${q.toLowerCase()}:${offset}`);
  const hit = await getPersistentCache<SpotifySearchResponse>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    const params = new URLSearchParams({
      q,
      filter,
      offset: String(Math.max(0, offset)),
    });
    const res = await fetch(`/api/spotify/search?${params.toString()}`, {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw await parseSpotifyErrorResponse(res);
    }
    const data = (await res.json()) as SpotifySearchResponse;
    await setPersistentCache(cacheKey, 'search', data);
    return data;
  });
}

export async function fetchSpotifyArtistProfile(
  options: { id?: string; name?: string },
  signal?: AbortSignal
): Promise<SpotifyArtistProfileData> {
  const rawId = (options.id || '').trim();
  const rawName = (options.name || '').trim();
  const cacheKey = getScopedCacheKey(`artist:${rawId || rawName.toLowerCase()}`);
  const hit = await getPersistentCache<SpotifyArtistProfileData>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    const params = new URLSearchParams();
    if (rawId) params.set('id', rawId);
    if (rawName) params.set('name', rawName);
    const res = await fetch(`/api/spotify/artist?${params.toString()}`, {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw await parseSpotifyErrorResponse(res);
    }
    const data = (await res.json()) as SpotifyArtistProfileData;
    await setPersistentCache(cacheKey, 'artist', data);
    return data;
  });
}

export async function fetchSpotifyArtistAlbums(
  artistId: string,
  group: SpotifyArtistAlbumGroup,
  offset = 0,
  signal?: AbortSignal
): Promise<{
  items: SpotifyAlbumSummary[];
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
}> {
  const params = new URLSearchParams({
    id: artistId,
    group,
    offset: String(offset),
  });
  const res = await fetch(`/api/spotify/artist/albums?${params.toString()}`, {
    signal,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function searchSpotifyArtistCatalog(
  artistId: string,
  query: string,
  options: { offset?: number; limit?: number } = {},
  signal?: AbortSignal
): Promise<SpotifyArtistTrackSearchResponse> {
  const cleanId = artistId.trim();
  const cleanQuery = query.trim().slice(0, 100);
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 25)));
  const cacheKey = getScopedCacheKey(`artist:search:${cleanId}:${cleanQuery.toLowerCase()}:${offset}:${limit}`);
  const hit = await getPersistentCache<SpotifyArtistTrackSearchResponse>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    const params = new URLSearchParams({
      id: cleanId,
      q: cleanQuery,
      offset: String(offset),
      limit: String(limit),
    });
    const res = await fetch(
      `/api/spotify/artist/search?${params.toString()}`,
      {
        signal,
        credentials: 'include',
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      throw await parseSpotifyErrorResponse(res);
    }
    const data = (await res.json()) as SpotifyArtistTrackSearchResponse;
    await setPersistentCache(cacheKey, 'search', data);
    return data;
  });
}

export async function setSpotifyArtistFollowing(
  artistId: string,
  follow: boolean
): Promise<{ ok: boolean; isFollowing: boolean }> {
  const res = await fetch('/api/spotify/artist/follow', {
    method: follow ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ id: artistId }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await deletePersistentCacheByPrefix(getScopedCacheKey(`artist:${artistId}`));
  return await res.json();
}

export async function fetchSpotifyAlbum(
  albumId: string,
  signal?: AbortSignal
): Promise<SpotifyAlbumDetailData> {
  const cacheKey = getScopedCacheKey(`album:${albumId}`);
  const hit = await getPersistentCache<SpotifyAlbumDetailData>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    const res = await fetch(
      `/api/spotify/album?id=${encodeURIComponent(albumId)}`,
      { signal, credentials: 'include', cache: 'no-store' }
    );
    if (!res.ok) {
      throw await parseSpotifyErrorResponse(res);
    }
    const data = (await res.json()) as SpotifyAlbumDetailData;
    await setPersistentCache(cacheKey, 'album', data);
    return data;
  });
}

export async function setSpotifyAlbumSaved(
  albumId: string,
  save: boolean
): Promise<{ ok: boolean; isSaved: boolean }> {
  const res = await fetch('/api/spotify/album/save', {
    method: save ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ id: albumId }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await deletePersistentCacheByPrefix(getScopedCacheKey(`album:${albumId}`));
  await deletePersistentCacheByPrefix(getScopedCacheKey('home:'));
  return await res.json();
}

export async function fetchSpotifyPlaylist(
  playlistId: string,
  signal?: AbortSignal
): Promise<SpotifyPlaylistDetailData> {
  const cacheKey = getScopedCacheKey(`playlist:v2:${playlistId}`);
  const hit = await getPersistentCache<SpotifyPlaylistDetailData>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    const res = await fetch(
      `/api/spotify/playlist?id=${encodeURIComponent(playlistId)}`,
      { signal, credentials: 'include', cache: 'no-store' }
    );
    if (!res.ok) {
      throw await parseSpotifyErrorResponse(res);
    }
    const data = (await res.json()) as SpotifyPlaylistDetailData;
    await setPersistentCache(cacheKey, 'playlist', data);
    return data;
  });
}

export async function fetchSpotifyTrackById(
  trackId: string,
  signal?: AbortSignal
): Promise<Track | null> {
  const cleanId = trackId.replace(/^sp-trk-/, '').replace(/^spotify:track:/, '').trim();
  if (!cleanId) return null;
  const cacheKey = getScopedCacheKey(`track:v1:${cleanId}`);
  const hit = await getPersistentCache<Track>(cacheKey);
  if (hit) return hit;

  return dedupeInflight(cacheKey, async () => {
    try {
      const res = await fetch(
        `/api/spotify/track?id=${encodeURIComponent(cleanId)}`,
        { signal, credentials: 'include', cache: 'no-store' }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { track?: Track };
      if (data?.track) {
        await setPersistentCache(cacheKey, 'metadata', data.track);
        return data.track;
      }
      return null;
    } catch {
      return null;
    }
  });
}

async function invalidateSpotifyPlaylistCaches(playlistId?: string) {
  if (playlistId) {
    const cleanId = playlistId.replace(/^sp-pl-/, '');
    await deletePersistentCacheByPrefix(getScopedCacheKey(`playlist:v2:sp-pl-${cleanId}`));
    await deletePersistentCacheByPrefix(getScopedCacheKey(`playlist:v2:${cleanId}`));
    await deletePersistentCacheByPrefix(getScopedCacheKey(`playlist:sp-pl-${cleanId}`));
    await deletePersistentCacheByPrefix(getScopedCacheKey(`playlist:${cleanId}`));
  } else {
    await deletePersistentCacheByPrefix(getScopedCacheKey('playlist:'));
  }
  await deletePersistentCacheByPrefix(getScopedCacheKey('home:'));
}

export async function createSpotifyPlaylist(options: {
  name: string;
  description?: string;
  isPublic?: boolean;
}): Promise<SpotifyPlaylistDetailData> {
  const res = await fetch('/api/spotify/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  const data = (await res.json()) as SpotifyPlaylistDetailData;
  await invalidateSpotifyPlaylistCaches(data.id);
  return data;
}

export async function updateSpotifyPlaylistDetails(
  playlistId: string,
  updates: { name?: string; description?: string; isPublic?: boolean }
): Promise<{ ok: boolean }> {
  const cleanId = playlistId.replace(/^sp-pl-/, '');
  const res = await fetch(`/api/spotify/playlists/${encodeURIComponent(cleanId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await invalidateSpotifyPlaylistCaches(cleanId);
  return await res.json();
}

export async function uploadSpotifyPlaylistCover(
  playlistId: string,
  jpegDataUrlOrBase64: string
): Promise<{ ok: boolean }> {
  const cleanId = playlistId.replace(/^sp-pl-/, '');
  const res = await fetch(
    `/api/spotify/playlists/${encodeURIComponent(cleanId)}/images`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ imageBase64: jpegDataUrlOrBase64 }),
    }
  );
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await invalidateSpotifyPlaylistCaches(cleanId);
  return await res.json();
}

export async function addTracksToSpotifyPlaylist(
  playlistId: string,
  uris: string[],
  position?: number
): Promise<{ ok: boolean; snapshotId?: string | null }> {
  const cleanId = playlistId.replace(/^sp-pl-/, '');
  const res = await fetch(
    `/api/spotify/playlists/${encodeURIComponent(cleanId)}/tracks`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ uris, ...(position !== undefined ? { position } : {}) }),
    }
  );
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await invalidateSpotifyPlaylistCaches(cleanId);
  return await res.json();
}

export async function removeTracksFromSpotifyPlaylist(
  playlistId: string,
  tracks: Array<{ uri: string; positions?: number[] }>,
  snapshotId?: string
): Promise<{ ok: boolean; snapshotId?: string | null }> {
  const cleanId = playlistId.replace(/^sp-pl-/, '');
  const res = await fetch(
    `/api/spotify/playlists/${encodeURIComponent(cleanId)}/tracks`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ tracks, ...(snapshotId ? { snapshotId } : {}) }),
    }
  );
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await invalidateSpotifyPlaylistCaches(cleanId);
  return await res.json();
}

export async function reorderSpotifyPlaylistTracks(
  playlistId: string,
  params: {
    rangeStart: number;
    insertBefore: number;
    rangeLength?: number;
    snapshotId?: string;
  }
): Promise<{ ok: boolean; snapshotId?: string | null }> {
  const cleanId = playlistId.replace(/^sp-pl-/, '');
  const res = await fetch(
    `/api/spotify/playlists/${encodeURIComponent(cleanId)}/tracks`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  await invalidateSpotifyPlaylistCaches(cleanId);
  return await res.json();
}

export async function enqueueSpotifyPlaybackQueue(
  uri: string,
  deviceId?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/queue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      uri,
      ...(deviceId ? { deviceId } : {}),
    }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function fetchSpotifyRemoteQueue(
  signal?: AbortSignal
): Promise<{ currentlyPlaying: Track | null; queue: Track[] } | null> {
  try {
    const res = await fetch('/api/spotify/player/queue', {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      currentlyPlaying: Track | null;
      queue: Track[];
    };
  } catch {
    return null;
  }
}

export interface SpotifyPlayerStateResponse {
  isPlaying: boolean;
  progressSec: number;
  durationSec?: number;
  timestamp?: number;
  currentlyPlayingType?: 'track' | 'episode' | 'ad' | 'unknown';
  isAdPlaying?: boolean;
  disallows?: {
    pausing?: boolean;
    resuming?: boolean;
    seeking?: boolean;
    skippingNext?: boolean;
    skippingPrev?: boolean;
  };
  device?: SpotifyConnectDevice | null;
  track: Track | null;
}

export async function fetchSpotifyPlayerState(
  signal?: AbortSignal
): Promise<SpotifyPlayerStateResponse | null> {
  try {
    const res = await fetch('/api/spotify/player/state', {
      signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as SpotifyPlayerStateResponse;
  } catch {
    return null;
  }
}

export async function fetchSpotifyDevices(
  signal?: AbortSignal
): Promise<SpotifyConnectDevice[]> {
  const res = await fetch('/api/spotify/player/devices', {
    signal,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  const data = (await res.json()) as { devices?: SpotifyConnectDevice[] };
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function transferSpotifyPlayback(
  deviceId: string,
  play = false
): Promise<{ ok: boolean; deviceId: string }> {
  const res = await fetch('/api/spotify/player/transfer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ deviceId, play }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function playSpotifyOnDevice(
  uri: string,
  deviceId?: string | null,
  positionMs?: number
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/play', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      uri,
      ...(deviceId ? { deviceId } : {}),
      ...(typeof positionMs === 'number' ? { positionMs } : {}),
    }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function setSpotifyConnectVolume(
  volumePercent: number,
  deviceId?: string | null
): Promise<{ ok: boolean; volumePercent: number }> {
  const clamped = Math.max(0, Math.min(100, Math.round(volumePercent)));
  const res = await fetch('/api/spotify/player/volume', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      volumePercent: clamped,
      ...(deviceId ? { deviceId } : {}),
    }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function pauseSpotifyRemote(
  deviceId?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/pause', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(deviceId ? { deviceId } : {}),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function resumeSpotifyRemote(
  deviceId?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/resume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(deviceId ? { deviceId } : {}),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function nextSpotifyRemote(
  deviceId?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/next', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(deviceId ? { deviceId } : {}),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function previousSpotifyRemote(
  deviceId?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/spotify/player/previous', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(deviceId ? { deviceId } : {}),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

export async function seekSpotifyRemote(
  positionMs: number,
  deviceId?: string | null
): Promise<{ ok: boolean; positionMs: number }> {
  const res = await fetch('/api/spotify/player/seek', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      positionMs: Math.max(0, Math.round(positionMs)),
      ...(deviceId ? { deviceId } : {}),
    }),
  });
  if (!res.ok) {
    throw await parseSpotifyErrorResponse(res);
  }
  return await res.json();
}

