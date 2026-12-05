/**
 * Authorized video matching. Matching metadata never grants rights to a video.
 * The configured endpoint must serve a licensed catalogue, not Spotify private APIs.
 */
export interface CanvasTrackQuery {
  trackId?: string;
  isrc?: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
}
export interface CanvasCandidate {
  videoUrl: string;
  trackId?: string;
  isrc?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
}
const cache = new Map<string, string>();
export type CanvasLookupStatus = 'ready' | 'not-found' | 'endpoint-unavailable' | 'invalid-response' | 'network-error' | 'not-configured';
export interface CanvasLookupResult { url: string | null; status: CanvasLookupStatus; endpoint: string; }
const canvasResult = (url: string | null, status: CanvasLookupStatus, endpoint: string): CanvasLookupResult => ({ url, status, endpoint });
const spotifyIdPattern = /^[A-Za-z0-9]{22}$/;
const normalize = (value?: string) => (value ?? '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function scoreCanvasCandidate(candidate: CanvasCandidate, query: CanvasTrackQuery): number {
  // An explicitly different Spotify track ID must never be treated as this recording.
  if (query.trackId && candidate.trackId && candidate.trackId !== query.trackId) return -1;
  // Reject duration conflicts even when a provider claims an exact Spotify ID or ISRC.
  if (query.durationMs && candidate.durationMs &&
      Math.abs(query.durationMs - candidate.durationMs) > 4000) return -1;
  // A track ID alone must not override contradictory song metadata.
  if (query.trackId && candidate.trackId === query.trackId &&
      (!candidate.title || normalize(candidate.title) === normalize(query.title)) &&
      (!candidate.artist || normalize(candidate.artist) === normalize(query.artist))) return 100;
  if (query.isrc && candidate.isrc?.toUpperCase() === query.isrc.toUpperCase() &&
      (!candidate.title || normalize(candidate.title) === normalize(query.title)) &&
      (!candidate.artist || normalize(candidate.artist) === normalize(query.artist))) return 95;
  if (!candidate.title || !candidate.artist) return -1;
  if (normalize(candidate.title) !== normalize(query.title)) return -1;
  if (normalize(candidate.artist) !== normalize(query.artist)) return -1;
  if (query.durationMs && candidate.durationMs &&
      Math.abs(query.durationMs - candidate.durationMs) > 4000) return -1;
  if (query.album && candidate.album &&
      normalize(candidate.album) !== normalize(query.album)) return -1;
  return 80 + (query.album && candidate.album ? 10 : 0);
}

export function safeCanvasVideoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch { return null; }
}

/** Static fallback for hosting that serves only Vite assets, not Express routes.
 * Only entries with independently verified ambient-video playback rights belong here.
 */
export async function lookupStaticCanvasCatalog(
  query: CanvasTrackQuery,
  signal?: AbortSignal,
): Promise<CanvasLookupResult> {
  const endpoint = '/canvas-catalog.json';
  try {
    const response = await fetch(endpoint, { signal, credentials: 'omit', headers: { Accept: 'application/json' } });
    if (!response.ok) return canvasResult(null, 'endpoint-unavailable', endpoint);
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) return canvasResult(null, 'invalid-response', endpoint);
    const matches = payload
      .filter((entry): entry is CanvasCandidate => Boolean(entry && typeof entry === 'object'))
      .map(candidate => ({ candidate, score: scoreCanvasCandidate(candidate, query) }))
      .filter(entry => entry.score >= 80 && safeCanvasVideoUrl(entry.candidate.videoUrl))
      .sort((a, b) => b.score - a.score);
    if (!matches.length || (matches.length > 1 && matches[0].score === matches[1].score))
      return canvasResult(null, 'not-found', endpoint);
    return canvasResult(safeCanvasVideoUrl(matches[0].candidate.videoUrl), 'ready', endpoint);
  } catch {
    return canvasResult(null, 'endpoint-unavailable', endpoint);
  }
}

export async function lookupAuthorizedCanvasDetailed(
  query: CanvasTrackQuery,
  signal?: AbortSignal,
): Promise<CanvasLookupResult> {
  const trackId = query.trackId && spotifyIdPattern.test(query.trackId)
    ? query.trackId : undefined;
  const key = [trackId, query.isrc, normalize(query.title),
    normalize(query.artist), normalize(query.album)].join('|');
  const endpoint = (import.meta.env.VITE_AUTHORIZED_CANVAS_ENDPOINT || '/api/canvas/lookup') as string;
  if (signal?.aborted) return canvasResult(null, 'network-error', endpoint);
  if (cache.has(key)) return canvasResult(cache.get(key)!, 'ready', endpoint);
  if (!endpoint) return canvasResult(null, 'not-configured', endpoint);
  let url: URL;
  try {
    url = new URL(endpoint, window.location.origin);
    if (url.origin !== window.location.origin &&
        (url.protocol !== 'https:' || !import.meta.env.VITE_AUTHORIZED_CANVAS_ENDPOINT)) return canvasResult(null, 'not-configured', endpoint);
    if (trackId) url.searchParams.set('trackId', trackId);
    if (query.isrc) url.searchParams.set('isrc', query.isrc);
    url.searchParams.set('title', query.title);
    url.searchParams.set('artist', query.artist);
    if (query.album) url.searchParams.set('album', query.album);
    if (query.durationMs) url.searchParams.set('durationMs', String(query.durationMs));
  } catch { return canvasResult(null, 'not-configured', endpoint); }

  try {
    const response = await fetch(url.toString(), { signal, credentials: 'omit' });
    if (signal?.aborted) return canvasResult(null, 'network-error', endpoint);
    if (!response.ok) return response.status === 404 || response.status === 405
      ? lookupStaticCanvasCatalog({ ...query, trackId }, signal)
      : canvasResult(null, 'network-error', endpoint);
    const payload: unknown = await response.json();
    if (signal?.aborted) return canvasResult(null, 'network-error', endpoint);
    if (!payload || typeof payload !== 'object') return canvasResult(null, 'invalid-response', endpoint);
    const body = payload as { videoUrl?: unknown; candidates?: unknown };
    // Legacy exact-ID provider contract: only trust when a valid ID was requested.
    const direct = trackId ? safeCanvasVideoUrl(body.videoUrl) : null;
    if (direct) {
      cache.set(key, direct);
      return canvasResult(direct, 'ready', endpoint);
    }
    if (!Array.isArray(body.candidates)) return url.pathname === '/api/canvas/lookup'
      ? lookupStaticCanvasCatalog({ ...query, trackId }, signal)
      : canvasResult(null, 'invalid-response', endpoint);
    const matches = body.candidates
      .filter((c): c is CanvasCandidate => Boolean(c && typeof c === 'object'))
      .map(c => ({ candidate: c, rank: scoreCanvasCandidate(c, { ...query, trackId }) }))
      .filter(x => x.rank >= 80 && safeCanvasVideoUrl(x.candidate.videoUrl))
      .sort((a, b) => b.rank - a.rank);
    if (!matches.length || (matches.length > 1 && matches[0].rank === matches[1].rank))
      return url.pathname === '/api/canvas/lookup'
        ? lookupStaticCanvasCatalog({ ...query, trackId }, signal)
        : canvasResult(null, 'not-found', endpoint);
    const selected = safeCanvasVideoUrl(matches[0].candidate.videoUrl);
    if (selected) cache.set(key, selected);
    return canvasResult(selected, selected ? 'ready' : 'not-found', endpoint);
  } catch { return url.pathname === '/api/canvas/lookup'
    ? lookupStaticCanvasCatalog({ ...query, trackId }, signal)
    : canvasResult(null, 'network-error', endpoint); }
}

export async function lookupAuthorizedCanvas(query: CanvasTrackQuery, signal?: AbortSignal): Promise<string | null> {
  return (await lookupAuthorizedCanvasDetailed(query, signal)).url;
}

/** Accept the Spotify track ID, Spotify URI or Spotify URL; reject internal IDs. */
export function extractSpotifyTrackId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (spotifyIdPattern.test(raw)) return raw;
  const uri = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(raw);
  if (uri) return uri[1];
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' ||
        !['open.spotify.com', 'play.spotify.com'].includes(url.hostname)) return null;
    const match = /^\/(?:intl-[a-z]{2}\/)?track\/([a-zA-Z0-9]{22})\/?$/.exec(url.pathname);
    return match?.[1] ?? null;
  } catch { return null; }
}

/** A late response may only be displayed for the same Spotify recording. */
export function canvasBelongsToCurrentTrack(
  responseTrackId: string | null | undefined,
  currentTrackId: string | null | undefined,
): boolean {
  const responseId = extractSpotifyTrackId(responseTrackId);
  const currentId = extractSpotifyTrackId(currentTrackId);
  return Boolean(responseId && currentId && responseId === currentId);
}
