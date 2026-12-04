/**
 * Experimental HTML lookup. Only enable after confirming the source permits
 * automated access and the video rights permit background playback.
 * The feature is disabled by default; no Spotify cookies or private APIs.
 */
const TRACK_ID = /^[a-zA-Z0-9]{22}$/;
const CDN_VIDEO = /https:\/\/canvaz[.]scdn[.]co\/[^\s"'<>]+?[.]mp4/g;
const ALLOWED_HOST = 'canvaz.scdn.co';

export function extractCanvasUrls(html: string): string[] {
  const decoded = html.replace(/\\\\\//g, '/').replace(/&amp;/g, '&')
    .replace(/&#x2F;|&#47;/gi, '/');
  const urls = new Set<string>();
  for (const match of decoded.matchAll(CDN_VIDEO)) {
    try {
      const url = new URL(match[0]);
      if (url.protocol === 'https:' && url.hostname === ALLOWED_HOST) {
        urls.add(url.toString());
      }
    } catch { /* malformed URL */ }
  }
  return [...urls];
}

export async function lookupCanvasDownloader(
  trackId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!TRACK_ID.test(trackId)) return null;
  const url = new URL('https://www.canvasdownloader.com/canvas');
  url.searchParams.set('link', 'https://open.spotify.com/track/' + trackId);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/html', 'User-Agent': 'VYBE-Canvas-Research/1.0' },
      redirect: 'error',
      signal,
    });
    if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) return null;
    const html = await response.text();
    if (html.length > 500_000) return null;
    const matches = extractCanvasUrls(html);
    // Ambiguous pages must never assign another track's video.
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
}
