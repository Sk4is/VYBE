/**
 * Apple Music catalogue discovery only. Apple preview media is promotional
 * content and MUST NOT be used as an ambient looping background without
 * separate permission. Never pass Apple preview URLs to the Canvas renderer.
 * Supply a developer token from a trusted backend, never a public Vite env.
 */
export interface AppleMusicVideoMatch {
  id: string;
  title: string;
  artist: string;
  isrc?: string;
  appleMusicUrl?: string;
  hasPreview: boolean;
}
type AppleMusicResource = {
  id?: string;
  attributes?: {
    name?: string;
    artistName?: string;
    isrc?: string;
    url?: string;
    previews?: unknown[];
  };
};
export function parseAppleMusicVideoMatches(
  payload: unknown,
  requestedIsrc: string,
): AppleMusicVideoMatch[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((item: AppleMusicResource) => {
    const attrs = item?.attributes;
    if (!item?.id || !attrs?.name || !attrs.artistName ||
        !attrs.isrc || attrs.isrc.toUpperCase() !== requestedIsrc.toUpperCase()) return [];
    return [{
      id: item.id,
      title: attrs.name,
      artist: attrs.artistName,
      isrc: attrs.isrc,
      appleMusicUrl: attrs.url,
      hasPreview: Array.isArray(attrs.previews) && attrs.previews.length > 0,
    }];
  });
}
export async function discoverAppleMusicVideosByIsrc(
  isrc: string,
  developerToken: string,
  storefront = 'es',
  signal?: AbortSignal,
): Promise<AppleMusicVideoMatch[]> {
  if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(isrc) ||
      !/^[a-z]{2}$/i.test(storefront) || !developerToken) return [];
  const url = new URL(`https://api.music.apple.com/v1/catalog/${storefront.toLowerCase()}/music-videos`);
  url.searchParams.set('filter[isrc]', isrc.toUpperCase());
  try {
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${developerToken}` },
      signal,
    });
    if (!response.ok) return [];
    return parseAppleMusicVideoMatches(await response.json(), isrc);
  } catch {
    return [];
  }
}
