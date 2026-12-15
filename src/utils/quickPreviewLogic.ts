import { resolveCanonicalTrackIdentity } from './rankingsLogic';
import type { Track } from '../types/music';

export const DEFAULT_QUICK_PREVIEW_DURATION_SEC = 20;
export const MIN_QUICK_PREVIEW_DURATION_SEC = 10;
export const MAX_QUICK_PREVIEW_DURATION_SEC = 30;

export type QuickPreviewStartMode = 'highlight_or_midpoint' | 'start';

export type QuickPreviewStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'seeking'
  | 'completed'
  | 'unavailable'
  | 'error';

export type QuickPreviewSourceKind =
  | 'local-audio'
  | 'spotify-preview'
  | 'spotify-sdk'
  | 'youtube-embed'
  | 'none';

export type QuickPreviewStartReason =
  | 'official-highlight'
  | 'midpoint'
  | 'short-track-start'
  | 'fixed-preview'
  | 'user-start'
  | 'unavailable';

export interface QuickPreviewCapability {
  sourceKind: QuickPreviewSourceKind;
  supportsFullSeek: boolean;
  supportsSeekInClip: boolean;
  isIsolated: boolean;
  isFixedExcerpt: boolean;
  trackDurationSec: number;
  clipDurationSec: number;
}

export interface QuickPreviewStartPlan {
  startSec: number;
  reason: QuickPreviewStartReason;
  windowDurationSec: number;
}

export interface QuickPreviewTimerStep {
  elapsedMs: number;
  remainingMs: number;
  completed: boolean;
}

export function clampQuickPreviewDurationSec(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : DEFAULT_QUICK_PREVIEW_DURATION_SEC;
  return Math.max(
    MIN_QUICK_PREVIEW_DURATION_SEC,
    Math.min(MAX_QUICK_PREVIEW_DURATION_SEC, n)
  );
}

export function normalizeQuickPreviewStartMode(raw: unknown): QuickPreviewStartMode {
  return raw === 'start' ? 'start' : 'highlight_or_midpoint';
}

/**
 * Generates a unique, deterministic preview key for a song row.
 * Including an optional scope prefix ensures duplicate appearances of the same song
 * across separate sections on a page do not simultaneously expand when only one row
 * was clicked, while still preserving canonical track identity.
 */
export function buildQuickPreviewKey(
  track: Pick<Track, 'id' | 'sourceType' | 'spotifyId' | 'isrc' | 'title' | 'artistName' | 'albumId' | 'albumTitle' | 'duration' | 'discNumber' | 'trackNumber'> & {
    localTrackId?: string;
    sha256?: string;
  },
  rowScope?: string
): string {
  const canonical = resolveCanonicalTrackIdentity({
    id: track.id,
    sourceType: track.sourceType,
    spotifyId: track.spotifyId ?? null,
    isrc: track.isrc ?? null,
    localTrackId: track.localTrackId ?? null,
    localSha256: track.sha256 ?? null,
    title: track.title,
    artistName: track.artistName,
    albumId: track.albumId,
    albumTitle: track.albumTitle,
    duration: track.duration,
    discNumber: track.discNumber,
    trackNumber: track.trackNumber,
  }).canonicalTrackKey;
  const base = canonical || track.id || 'unknown-track';
  return rowScope ? `${rowScope}::${base}` : base;
}

/**
 * Computes the Smart Quick Preview start position strictly following priority rules:
 * 1. Verified official highlight/excerpt timestamp metadata (never invented)
 * 2. Track midpoint (~duration / 2) for seekable full-track sources, safely clamped
 *    so short tracks do not immediately hit EOF
 * 3. Fixed preview clip start (0s) when source only exposes a fixed preview clip
 * 4. Unavailable when no authorized audio/video source exists
 */
export function computeQuickPreviewStart(params: {
  durationSec: number;
  previewDurationSec?: number;
  officialHighlightStartSec?: number | null;
  startMode?: QuickPreviewStartMode;
  supportsFullSeek: boolean;
  isFixedExcerpt?: boolean;
  hasAuthorizedSource: boolean;
}): QuickPreviewStartPlan {
  const windowDurationSec = clampQuickPreviewDurationSec(
    params.previewDurationSec ?? DEFAULT_QUICK_PREVIEW_DURATION_SEC
  );

  if (!params.hasAuthorizedSource) {
    return {
      startSec: 0,
      reason: 'unavailable',
      windowDurationSec,
    };
  }

  const dur =
    typeof params.durationSec === 'number' &&
    Number.isFinite(params.durationSec) &&
    params.durationSec > 0
      ? params.durationSec
      : 0;

  if (!params.supportsFullSeek || params.isFixedExcerpt) {
    return {
      startSec: 0,
      reason: 'fixed-preview',
      windowDurationSec:
        dur > 0 ? Math.min(windowDurationSec, Math.max(1, Math.round(dur))) : windowDurationSec,
    };
  }

  const highlight = params.officialHighlightStartSec;
  if (
    typeof highlight === 'number' &&
    Number.isFinite(highlight) &&
    highlight >= 0 &&
    (dur <= 0 || highlight < Math.max(1, dur - 2))
  ) {
    const safeHighlight =
      dur > windowDurationSec
        ? Math.min(highlight, Math.max(0, dur - windowDurationSec))
        : highlight;
    return {
      startSec: Math.round(safeHighlight * 10) / 10,
      reason: 'official-highlight',
      windowDurationSec,
    };
  }

  if (params.startMode === 'start') {
    return {
      startSec: 0,
      reason: 'user-start',
      windowDurationSec: dur > 0 ? Math.min(windowDurationSec, Math.max(1, dur)) : windowDurationSec,
    };
  }

  if (dur <= 0) {
    return {
      startSec: 0,
      reason: 'short-track-start',
      windowDurationSec,
    };
  }

  // Short tracks <= preview duration play from start so the user hears the whole track
  if (dur <= windowDurationSec + 2) {
    return {
      startSec: 0,
      reason: 'short-track-start',
      windowDurationSec: Math.min(windowDurationSec, dur),
    };
  }

  // Midpoint bounded so the 20s window fits cleanly before track end (e.g. 200s -> 100s)
  const rawMidpoint = dur / 2;
  const maxSafeStart = Math.max(0, dur - windowDurationSec);
  const clampedStart = Math.max(0, Math.min(rawMidpoint, maxSafeStart));

  return {
    startSec: Math.round(clampedStart * 10) / 10,
    reason: 'midpoint',
    windowDurationSec,
  };
}

/**
 * Advances the active preview countdown ONLY while status === 'playing'.
 * Paused, loading, and seeking states never consume the 20-second playback budget.
 */
export function advancePreviewPlaybackTimer(params: {
  status: QuickPreviewStatus;
  elapsedMs: number;
  deltaMs: number;
  maxDurationMs: number;
}): QuickPreviewTimerStep {
  const safeMax = Math.max(1000, Math.round(params.maxDurationMs));
  const safeElapsed = Math.max(0, Math.min(safeMax, params.elapsedMs));

  if (params.status !== 'playing') {
    return {
      elapsedMs: safeElapsed,
      remainingMs: Math.max(0, safeMax - safeElapsed),
      completed: safeElapsed >= safeMax,
    };
  }

  const safeDelta =
    typeof params.deltaMs === 'number' && Number.isFinite(params.deltaMs)
      ? Math.max(0, Math.min(1000, params.deltaMs))
      : 0;
  const nextElapsed = Math.min(safeMax, safeElapsed + safeDelta);
  const remaining = Math.max(0, safeMax - nextElapsed);

  return {
    elapsedMs: nextElapsed,
    remainingMs: remaining,
    completed: nextElapsed >= safeMax,
  };
}

export function clampPreviewSeekTarget(
  requestedSec: number,
  capability: QuickPreviewCapability
): number | null {
  if (!Number.isFinite(requestedSec)) return null;
  if (!capability.supportsFullSeek && !capability.supportsSeekInClip) {
    return null;
  }
  const maxDur = capability.supportsFullSeek
    ? capability.trackDurationSec
    : capability.clipDurationSec;
  if (!(maxDur > 0)) return Math.max(0, requestedSec);
  const safeUpper = Math.max(0, maxDur - 0.25);
  return Math.max(0, Math.min(safeUpper, requestedSec));
}

export function formatPreviewCountdownSec(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
