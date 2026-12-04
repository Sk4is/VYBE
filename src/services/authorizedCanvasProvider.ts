/**
 * Optional, authorized Canvas lookup adapter.
 * No Spotify private API, session cookies or third-party scraping is used here.
 * An operator must provide an endpoint they are authorized to call.
 */
export interface CanvasLookupResult {
  trackId: string;
  videoUrl: string;
}

const cache = new Map<string, string | null>();
const spotifyIdPattern = /^[A-Za-z0-9]{22}$/;

export async function lookupAuthorizedCanvas(
  trackId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!spotifyIdPattern.test(trackId)) return null;
  if (cache.has(trackId)) return cache.get(trackId) ?? null;

  const endpoint = import.meta.env.VITE_AUTHORIZED_CANVAS_ENDPOINT as string | undefined;
  if (!endpoint) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return null;
    url.searchParams.set('trackId', trackId);
  } catch {
    return null;
  }

  try {
    const response = await fetch(url.toString(), { signal, credentials: 'omit' });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object') return null;
    const candidate = (payload as { videoUrl?: unknown }).videoUrl;
    if (typeof candidate !== 'string') return null;
    const video = new URL(candidate);
    if (video.protocol !== 'https:') return null;
    cache.set(trackId, video.toString());
    return video.toString();
  } catch {
    return null;
  }
}
