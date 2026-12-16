import { RGBTuple, SpotifyAdPlaybackState, ThemePalette, Track } from '../types/music';

export const DEFAULT_VYBE_PAGE_TITLE =
  'VYBE — Reproductor Musical Espacial Inmersivo';

export interface MediaArtworkEntry {
  src: string;
  sizes?: string;
  type?: string;
}

export interface MediaMetadataPayload {
  title: string;
  artist: string;
  album: string;
  artwork: MediaArtworkEntry[];
}

export interface MediaPositionPayload {
  duration: number;
  playbackRate: number;
  position: number;
}

export type NormalizedMediaProvider =
  | 'spotify'
  | 'youtube'
  | 'podcast'
  | 'local'
  | 'none';

export type NormalizedPlaybackStatus =
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'none';

export interface NormalizedPlaybackMetadata {
  trackId: string | null;
  title: string;
  artist: string;
  album: string;
  artwork: MediaArtworkEntry[];
  primaryArtworkUrl: string | null;
  duration: number;
  provider: NormalizedMediaProvider;
  playbackMode: PlaybackSourceMode;
  playbackStatus: NormalizedPlaybackStatus;
  isAd: boolean;
}

const PLACEHOLDER_ARTIST_NAMES = new Set([
  'artist',
  'unknown artist',
  'artista desconocido',
  'unavailable',
]);

const PLACEHOLDER_ALBUM_NAMES = new Set([
  'spotify release',
  'unknown album',
  'álbum desconocido',
]);

const GENERIC_PAGE_TITLE_RE =
  /^vybe\s*[—\-–|]\s*reproductor(?:\s+musical)?/i;

const SPOTIFY_CDN_IMAGE_RE =
  /^(https:\/\/i\.scdn\.co\/image\/ab67616d0000)(?:b273|1e02|4851)([a-f0-9]+)$/i;

const SPOTIFY_GENERAL_CDN_RE =
  /^https:\/\/(?:i\.scdn\.co|mosaic\.scdn\.co|image-cdn-[^.]+\.spotifycdn\.com|seeded-session-images\.scdn\.co)\//i;

const GENERIC_SITE_ICON_RE =
  /(?:^|\/)(?:vybe-logo|vybe_dba3f1ca|favicon|pwa-(?:maskable-)?\d+x\d+|apple-touch-icon)(?:\.[a-z0-9]+)?(?:\?.*)?$/i;

/**
 * Determines whether the current runtime represents a mobile/tablet device or PWA context.
 * Desktop browsers (non-touch mouse monitors >= 768px) return false so desktop
 * media & UI behavior stays untouched.
 */
export function isMobileDeviceContext(isMobileViewport?: boolean): boolean {
  if (isMobileViewport) return true;
  if (typeof navigator === 'undefined') return false;

  const navWithUaData = navigator as unknown as {
    userAgentData?: { mobile?: boolean; platform?: string };
  };
  if (navWithUaData.userAgentData?.mobile) {
    return true;
  }
  if (/android/i.test(navWithUaData.userAgentData?.platform || '')) {
    return true;
  }

  const ua = navigator.userAgent || '';
  if (/android|iphone|ipad|ipod|mobile|tablet/i.test(ua)) {
    return true;
  }
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    return true;
  }
  // Handle Chrome Android "Desktop site" mode & Android tablets with external mouse/keyboard (DeX)
  if (
    typeof window !== 'undefined' &&
    navigator.maxTouchPoints > 0 &&
    Boolean(
      window.matchMedia?.('(pointer: coarse)').matches ||
        window.matchMedia?.('(any-pointer: coarse)').matches
    )
  ) {
    return true;
  }
  return false;
}

function isPlaceholderArtist(name: string): boolean {
  return PLACEHOLDER_ARTIST_NAMES.has(name.trim().toLowerCase());
}

function isUnavailablePlaceholderTrack(track: Track): boolean {
  if (track.isPlayable !== false) return false;
  const title = (track.title || '').trim().toLowerCase();
  const artist = (track.artistName || '').trim().toLowerCase();
  const hasRealArt = Boolean((track.officialArtwork || track.artwork || '').trim());
  const hasDur = Number.isFinite(track.duration) && track.duration > 0;
  if (hasRealArt || hasDur) return false;
  return (
    artist === 'unavailable' ||
    title === '' ||
    title === 'spotify track' ||
    title === 'local track'
  );
}

/**
 * Formats track artist / creator metadata cleanly for system media controls without
 * duplicating featured artists or leaking album/playlist titles into artist.
 */
export function formatTrackArtistForMediaSession(track: Track): string {
  if (isUnavailablePlaceholderTrack(track)) {
    return '';
  }

  const rawBaseArtist = (track.artistName || '').trim();
  const baseArtist = isPlaceholderArtist(rawBaseArtist) ? '' : rawBaseArtist;
  const featured = (track.featuredArtists || [])
    .map((a) => a.trim())
    .filter((a) => Boolean(a) && !isPlaceholderArtist(a));

  if (track.metadataStatus === 'manual' && baseArtist) {
    if (featured.length > 0) {
      const lowerBase = baseArtist.toLowerCase();
      if (!lowerBase.includes('ft.') && !lowerBase.includes('feat.')) {
        return `${baseArtist} ft. ${featured.join(', ')}`;
      }
    }
    return baseArtist;
  }

  if (track.artists && track.artists.length > 1) {
    const names = Array.from(
      new Set(
        track.artists
          .map((a) => (a.name || '').trim())
          .filter((name) => Boolean(name) && !isPlaceholderArtist(name))
      )
    );
    if (names.length > 0) {
      return names.join(', ');
    }
  }

  const singleArtistFromList =
    !baseArtist && track.artists && track.artists.length === 1
      ? (track.artists[0]?.name || '').trim()
      : '';
  const resolvedBase =
    baseArtist ||
    (singleArtistFromList && !isPlaceholderArtist(singleArtistFromList)
      ? singleArtistFromList
      : '');

  if (featured.length > 0 && resolvedBase) {
    const lowerBase = resolvedBase.toLowerCase();
    if (!lowerBase.includes('ft.') && !lowerBase.includes('feat.')) {
      return `${resolvedBase} ft. ${featured.join(', ')}`;
    }
  }

  if (!resolvedBase && track.sourceType === 'podcast') {
    return (track.podcastTitle || track.sourceLabel || '').trim();
  }

  return resolvedBase;
}

function normalizeArtworkUrl(rawUrl: string, origin?: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || GENERIC_SITE_ICON_RE.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('blob:')) {
    return null;
  }
  try {
    const base =
      origin ||
      (typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://vybe.app');
    const baseUrl = new URL(base);
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
      return null;
    }
    if (GENERIC_SITE_ICON_RE.test(resolved.pathname)) {
      return null;
    }
    // Upgrade insecure http:// podcast cover art to https:// when running under HTTPS
    // so Android Chrome / PWAs never block MediaMetadata artwork as mixed content.
    if (resolved.protocol === 'http:' && baseUrl.protocol === 'https:') {
      resolved.protocol = 'https:';
    }
    return resolved.href;
  } catch {
    return null;
  }
}

/**
 * Builds valid, high-resolution MediaImage artwork entries for the active track/episode.
 * Preserves aspect ratio, prefers genuine Spotify CDN artwork sizes, and never
 * substitutes the generic VYBE site logo as song cover art.
 */
export function buildMediaArtworkList(
  track: Track | null | undefined,
  origin?: string,
  fallbackArtwork?: string | null
): MediaArtworkEntry[] {
  if (!track) return [];

  const rawCandidates = [
    track.officialArtwork || '',
    track.artwork || '',
    fallbackArtwork || '',
  ]
    .map((u) => normalizeArtworkUrl(u, origin))
    .filter((u): u is string => Boolean(u));

  const seen = new Set<string>();
  const entries: MediaArtworkEntry[] = [];

  const pushEntry = (entry: MediaArtworkEntry) => {
    if (!entry.src || seen.has(entry.src)) return;
    seen.add(entry.src);
    entries.push(entry);
  };

  const resolvedOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://vybe.app');

function inferArtworkMimeType(url: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) {
    const match = trimmed.match(/^data:(image\/[a-z0-9.+-]+)(?:;|,)/i);
    if (match?.[1]) {
      const mime = match[1].toLowerCase();
      return mime === 'image/jpg' ? 'image/jpeg' : mime;
    }
    return undefined;
  }
  try {
    const parsed = new URL(trimmed, 'https://vybe.app');
    const pathLower = parsed.pathname.toLowerCase();
    if (pathLower.endsWith('.png')) return 'image/png';
    if (pathLower.endsWith('.webp')) return 'image/webp';
    if (pathLower.endsWith('.avif')) return 'image/avif';
    if (pathLower.endsWith('.gif')) return 'image/gif';
    if (pathLower.endsWith('.jpg') || pathLower.endsWith('.jpeg')) {
      return 'image/jpeg';
    }
  } catch {
    // Omit unknown MIME type rather than guessing
  }
  return undefined;
}

  for (const url of rawCandidates) {
    const spotifyMatch = url.match(SPOTIFY_CDN_IMAGE_RE);
    if (spotifyMatch) {
      const prefix = spotifyMatch[1];
      const hash = spotifyMatch[2];
      pushEntry({
        src: `${prefix}b273${hash}`,
        sizes: '640x640',
        type: 'image/jpeg',
      });
      pushEntry({
        src: `${prefix}1e02${hash}`,
        sizes: '300x300',
        type: 'image/jpeg',
      });
      pushEntry({
        src: `${prefix}4851${hash}`,
        sizes: '64x64',
        type: 'image/jpeg',
      });
    } else if (SPOTIFY_GENERAL_CDN_RE.test(url)) {
      const inferred = inferArtworkMimeType(url) || 'image/jpeg';
      pushEntry({ src: url, type: inferred });
    } else {
      const inferredType = inferArtworkMimeType(url);
      pushEntry(inferredType ? { src: url, type: inferredType } : { src: url });
      if (
        track.sourceType === 'podcast' &&
        url.startsWith('https://') &&
        !url.startsWith(resolvedOrigin)
      ) {
        pushEntry({
          src: `${resolvedOrigin.replace(/\/$/, '')}/api/thumbnail?url=${encodeURIComponent(url)}`,
          sizes: '512x512',
        });
      }
    }
  }

  return entries;
}

export type PlaybackSourceMode =
  | 'none'
  | 'local'
  | 'sdk'
  | 'preview'
  | 'connect'
  | 'podcast-audio'
  | 'podcast-video'
  | 'podcast-youtube';

export interface MediaSessionDisallows {
  pausing?: boolean;
  resuming?: boolean;
  seeking?: boolean;
  skippingNext?: boolean;
  skippingPrev?: boolean;
}

export interface MediaSessionCapabilities {
  canSeek: boolean;
  effectiveDuration: number;
  supportsPlayPause: boolean;
  supportsPrevNext: boolean;
  supportsPlay?: boolean;
  supportsPause?: boolean;
  supportsPrev?: boolean;
  supportsNext?: boolean;
  seekBackwardSec: number;
  seekForwardSec: number;
}

/**
 * Resolves honest playback duration, seek support, and skip increments for the active provider.
 * In 30-second Spotify preview mode, avoids reporting the full 3+ minute catalog
 * duration before `<audio>` loadedmetadata resolves the real ~30s preview length.
 * Preserves basic play/pause/skip controls while playable Spotify tracks are still attaching
 * to SDK/Connect so Android Media Session handlers are never wiped to null mid-transition.
 */
export function getMediaSessionCapabilities(params: {
  track: Track | null | undefined;
  playbackMode: PlaybackSourceMode;
  duration: number;
  spotifyDisallows?: MediaSessionDisallows | null;
}): MediaSessionCapabilities {
  const { track, playbackMode, duration, spotifyDisallows } = params;
  if (!track) {
    return {
      canSeek: false,
      effectiveDuration: 0,
      supportsPlayPause: false,
      supportsPrevNext: false,
      supportsPlay: false,
      supportsPause: false,
      supportsPrev: false,
      supportsNext: false,
      seekBackwardSec: 10,
      seekForwardSec: 10,
    };
  }

  const catalogDur =
    Number.isFinite(track.duration) && track.duration > 0 ? track.duration : 0;

  if (playbackMode === 'none') {
    if (track.sourceType === 'spotify' && track.isPlayable !== false) {
      return {
        canSeek: false,
        effectiveDuration: catalogDur,
        supportsPlayPause: true,
        supportsPrevNext: true,
        supportsPlay: true,
        supportsPause: true,
        supportsPrev: true,
        supportsNext: true,
        seekBackwardSec: 10,
        seekForwardSec: 10,
      };
    }
    return {
      canSeek: false,
      effectiveDuration: 0,
      supportsPlayPause: false,
      supportsPrevNext: false,
      supportsPlay: false,
      supportsPause: false,
      supportsPrev: false,
      supportsNext: false,
      seekBackwardSec: 10,
      seekForwardSec: 10,
    };
  }

  const isPodcast =
    track.sourceType === 'podcast' ||
    playbackMode === 'podcast-audio' ||
    playbackMode === 'podcast-video' ||
    playbackMode === 'podcast-youtube';
  const seekBackwardSec = isPodcast ? 15 : 10;
  const seekForwardSec = isPodcast ? 30 : 10;

  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;

  if (track.sourceType === 'spotify' && playbackMode === 'preview') {
    const previewDur = safeDur > 0 && safeDur <= 35 ? safeDur : 0;
    return {
      canSeek: previewDur > 0,
      effectiveDuration: previewDur,
      supportsPlayPause: true,
      supportsPrevNext: true,
      supportsPlay: true,
      supportsPause: true,
      supportsPrev: true,
      supportsNext: true,
      seekBackwardSec,
      seekForwardSec,
    };
  }

  if (track.sourceType === 'local' && !track.audioUrl && !track.videoUrl) {
    return {
      canSeek: false,
      effectiveDuration: catalogDur,
      supportsPlayPause: false,
      supportsPrevNext: true,
      supportsPlay: false,
      supportsPause: false,
      supportsPrev: true,
      supportsNext: true,
      seekBackwardSec,
      seekForwardSec,
    };
  }

  const effectiveDuration = safeDur > 0 ? safeDur : catalogDur;
  const disallows = track.sourceType === 'spotify' ? spotifyDisallows : null;
  const supportsPlay = !disallows?.resuming;
  const supportsPause = !disallows?.pausing;
  const supportsPrev = !disallows?.skippingPrev;
  const supportsNext = !disallows?.skippingNext;

  return {
    canSeek: effectiveDuration > 0 && !disallows?.seeking,
    effectiveDuration,
    supportsPlayPause: supportsPlay || supportsPause,
    supportsPrevNext: supportsPrev || supportsNext,
    supportsPlay,
    supportsPause,
    supportsPrev,
    supportsNext,
    seekBackwardSec,
    seekForwardSec,
  };
}

/**
 * Builds MediaMetadata payload strictly from the active track/episode's real metadata.
 * Never exposes the page title ("VYBE — ...") or placeholder unavailable labels as song metadata.
 */
export function buildMediaMetadataPayload(
  track: Track | null | undefined,
  origin?: string,
  fallbackArtwork?: string | null
): MediaMetadataPayload | null {
  if (!track || isUnavailablePlaceholderTrack(track)) return null;
  const candidateTitle = (track.title || '').trim();
  const rawTitle =
    candidateTitle === DEFAULT_VYBE_PAGE_TITLE ||
    GENERIC_PAGE_TITLE_RE.test(candidateTitle)
      ? ''
      : candidateTitle;
  const artist = formatTrackArtistForMediaSession(track);
  const rawAlbum =
    track.sourceType === 'podcast'
      ? (track.podcastTitle || track.albumTitle || track.sourceLabel || '').trim()
      : (track.albumTitle || '').trim();
  const album =
    rawAlbum && PLACEHOLDER_ALBUM_NAMES.has(rawAlbum.toLowerCase())
      ? ''
      : rawAlbum;
  const artwork = buildMediaArtworkList(track, origin, fallbackArtwork);

  if (!rawTitle && !artist) return null;

  return {
    title: rawTitle || artist,
    artist,
    album,
    artwork,
  };
}

export function resolveNormalizedProvider(
  track: Track | null | undefined,
  playbackMode: PlaybackSourceMode,
  adState?: SpotifyAdPlaybackState | null
): NormalizedMediaProvider {
  if (adState?.active) return 'spotify';
  if (!track) return 'none';
  if (playbackMode === 'podcast-youtube') return 'youtube';
  if (
    track.sourceType === 'podcast' ||
    playbackMode === 'podcast-audio' ||
    playbackMode === 'podcast-video'
  ) {
    return 'podcast';
  }
  if (track.sourceType === 'spotify') return 'spotify';
  if (track.sourceType === 'local') return 'local';
  return 'none';
}

export function buildNormalizedPlaybackMetadata(params: {
  enabled: boolean;
  track: Track | null | undefined;
  adState?: SpotifyAdPlaybackState | null;
  playbackMode: PlaybackSourceMode;
  isPlaying: boolean;
  isBuffering?: boolean;
  duration: number;
  origin?: string;
  fallbackArtwork?: string | null;
}): NormalizedPlaybackMetadata {
  const {
    enabled,
    track,
    adState,
    playbackMode,
    isPlaying,
    isBuffering = false,
    duration,
    origin,
    fallbackArtwork,
  } = params;

  if (!enabled || (!track && !adState?.active)) {
    return {
      trackId: null,
      title: '',
      artist: '',
      album: '',
      artwork: [],
      primaryArtworkUrl: null,
      duration: 0,
      provider: 'none',
      playbackMode: 'none',
      playbackStatus: 'none',
      isAd: false,
    };
  }

  if (adState?.active) {
    const adTitle = (adState.label || 'Publicidad en reproducción').trim();
    const adDur =
      Number.isFinite(adState.durationSec) && adState.durationSec > 0
        ? adState.durationSec
        : 0;
    return {
      trackId: `ad::${adState.source}`,
      title: adTitle,
      artist: 'Spotify',
      album: '',
      artwork: [],
      primaryArtworkUrl: null,
      duration: adDur,
      provider: 'spotify',
      playbackMode,
      playbackStatus: adState.isPlaying ? 'playing' : 'paused',
      isAd: true,
    };
  }

  const payload = buildMediaMetadataPayload(track, origin, fallbackArtwork);
  if (!payload || !track) {
    return {
      trackId: null,
      title: '',
      artist: '',
      album: '',
      artwork: [],
      primaryArtworkUrl: null,
      duration: 0,
      provider: 'none',
      playbackMode: 'none',
      playbackStatus: 'none',
      isAd: false,
    };
  }

  const caps = getMediaSessionCapabilities({
    track,
    playbackMode,
    duration,
  });

  return {
    trackId: track.id,
    title: payload.title,
    artist: payload.artist,
    album: payload.album,
    artwork: payload.artwork,
    primaryArtworkUrl: payload.artwork[0]?.src ?? null,
    duration: caps.effectiveDuration,
    provider: resolveNormalizedProvider(track, playbackMode, adState),
    playbackMode,
    playbackStatus: isPlaying ? 'playing' : isBuffering ? 'buffering' : 'paused',
    isAd: false,
  };
}

/**
 * Computes the browser document.title for the active playback state.
 * Falls back to the default static VYBE page title when no song is active.
 */
export function formatDocumentTitle(params: {
  enabled: boolean;
  track: Track | null | undefined;
  adState?: SpotifyAdPlaybackState | null;
}): string {
  const { enabled, track, adState } = params;
  if (!enabled) return DEFAULT_VYBE_PAGE_TITLE;

  if (adState?.active) {
    const adTitle = (adState.label || 'Publicidad en reproducción').trim();
    return `${adTitle} — Spotify | VYBE`;
  }

  const payload = buildMediaMetadataPayload(track);
  if (!payload || !payload.title) {
    return DEFAULT_VYBE_PAGE_TITLE;
  }

  if (
    payload.artist &&
    payload.artist.toLowerCase() !== payload.title.toLowerCase()
  ) {
    return `${payload.title} — ${payload.artist} | VYBE`;
  }

  return `${payload.title} | VYBE`;
}

/**
 * Produces a spec-compliant MediaPositionState for navigator.mediaSession.setPositionState.
 * Returns null if track duration is unavailable or invalid so Chrome never throws TypeError.
 */
export function computeValidPositionState(params: {
  duration: number;
  currentTime: number;
  playbackRate?: number;
  isPlaying?: boolean;
}): MediaPositionPayload | null {
  const { duration, currentTime, playbackRate } = params;
  if (!Number.isFinite(duration) || duration <= 0) {
    return null;
  }
  const safeCurrent = Number.isFinite(currentTime) ? currentTime : 0;
  const clampedPos = Math.max(0, Math.min(duration, safeCurrent));
  const safeRate =
    typeof playbackRate === 'number' &&
    Number.isFinite(playbackRate) &&
    playbackRate > 0
      ? Math.max(0.25, Math.min(4, playbackRate))
      : 1;
  return {
    duration,
    playbackRate: safeRate,
    position: clampedPos,
  };
}

function rgbTupleToHex([r, g, b]: RGBTuple): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Computes a dark, high-contrast status-bar theme color for mobile edge-to-edge display
 * derived from the active song/album ambient palette, keeping Android light status icons crisp.
 */
export function computeMobileStatusBarThemeColor(options: {
  isAuthenticated: boolean;
  hasTrack: boolean;
  activePalette: ThemePalette;
  isCanvasVideoActive?: boolean;
}): string {
  if (!options.isAuthenticated) {
    return '#06070A';
  }

  if (!options.hasTrack) {
    return '#040509';
  }

  const deep = options.activePalette.deep ?? [10, 12, 18];
  const primary = options.activePalette.primary ?? [118, 132, 156];
  const secondary = options.activePalette.secondary ?? [28, 32, 44];

  const primaryWeight = options.isCanvasVideoActive ? 0.16 : 0.24;
  const secondaryWeight = options.isCanvasVideoActive ? 0.18 : 0.24;
  const deepWeight = 1 - primaryWeight - secondaryWeight;

  const blended: RGBTuple = [
    deep[0] * deepWeight + secondary[0] * secondaryWeight + primary[0] * primaryWeight,
    deep[1] * deepWeight + secondary[1] * secondaryWeight + primary[1] * primaryWeight,
    deep[2] * deepWeight + secondary[2] * secondaryWeight + primary[2] * primaryWeight,
  ];

  const maxChannel = Math.max(blended[0], blended[1], blended[2], 1);
  const maxAllowed = 56;
  const scale = maxChannel > maxAllowed ? maxAllowed / maxChannel : 1;

  return rgbTupleToHex([
    blended[0] * scale,
    blended[1] * scale,
    blended[2] * scale,
  ]);
}
