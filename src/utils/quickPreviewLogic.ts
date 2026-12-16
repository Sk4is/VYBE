import { resolveCanonicalTrackIdentity } from './rankingsLogic';
import type { Track } from '../types/music';

export const FULL_TRACK_PREVIEW_DURATION_SEC = 0;
export const DEFAULT_QUICK_PREVIEW_DURATION_SEC = FULL_TRACK_PREVIEW_DURATION_SEC;
export const MIN_QUICK_PREVIEW_DURATION_SEC = 10;
export const MAX_QUICK_PREVIEW_DURATION_SEC = 30;

export type QuickPreviewStartMode = 'start' | 'highlight_or_midpoint';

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
  | 'none';

export type QuickPreviewStartReason =
  | 'official-highlight'
  | 'midpoint'
  | 'short-track-start'
  | 'fixed-preview'
  | 'full-track-start'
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
  if (raw === 0) return 0;
  if (raw === undefined || raw === null || (typeof raw === 'number' && !Number.isFinite(raw))) {
    return DEFAULT_QUICK_PREVIEW_DURATION_SEC;
  }
  const n = typeof raw === 'number' ? Math.round(raw) : DEFAULT_QUICK_PREVIEW_DURATION_SEC;
  if (n <= 0) return 0;
  return Math.max(
    MIN_QUICK_PREVIEW_DURATION_SEC,
    Math.min(MAX_QUICK_PREVIEW_DURATION_SEC, n)
  );
}

export function normalizeQuickPreviewStartMode(raw: unknown): QuickPreviewStartMode {
  return raw === 'highlight_or_midpoint' ? 'highlight_or_midpoint' : 'start';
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
 * Computes the isolated Quick Preview start position:
 * - Full-track capable sources (e.g. local isolated audio): start at 0:00 by default and play full track (windowDurationSec = 0) unless user explicitly configures midpoint/highlight or a timed snippet window.
 * - Fixed excerpts (e.g. official 30s Spotify preview_url): play from 0:00 for the clip duration (or configured timed snippet).
 * - Unavailable when no Spotify preview or isolated audio source exists.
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
    const naturalClipDur = dur > 0 ? Math.max(1, Math.round(dur)) : 30;
    return {
      startSec: 0,
      reason: 'fixed-preview',
      windowDurationSec:
        windowDurationSec > 0
          ? Math.min(windowDurationSec, naturalClipDur)
          : naturalClipDur,
    };
  }

  const effectiveMode = normalizeQuickPreviewStartMode(params.startMode);

  // Full-track temporary playback mode (default): start cleanly at 0:00 unless user opted into midpoint/highlight
  if (effectiveMode === 'start') {
    return {
      startSec: 0,
      reason: windowDurationSec === 0 ? 'full-track-start' : 'user-start',
      windowDurationSec:
        windowDurationSec === 0
          ? 0
          : dur > 0
            ? Math.min(windowDurationSec, Math.max(1, dur))
            : windowDurationSec,
    };
  }

  const boundedWindow = windowDurationSec > 0 ? windowDurationSec : 20;

  const highlight = params.officialHighlightStartSec;
  if (
    typeof highlight === 'number' &&
    Number.isFinite(highlight) &&
    highlight >= 0 &&
    (dur <= 0 || highlight < Math.max(1, dur - 2))
  ) {
    const safeHighlight =
      dur > boundedWindow
        ? Math.min(highlight, Math.max(0, dur - boundedWindow))
        : highlight;
    return {
      startSec: Math.round(safeHighlight * 10) / 10,
      reason: 'official-highlight',
      windowDurationSec: windowDurationSec === 0 ? 0 : boundedWindow,
    };
  }

  if (dur <= 0) {
    return {
      startSec: 0,
      reason: 'short-track-start',
      windowDurationSec,
    };
  }

  if (dur <= boundedWindow + 2) {
    return {
      startSec: 0,
      reason: 'short-track-start',
      windowDurationSec: windowDurationSec === 0 ? 0 : Math.min(boundedWindow, dur),
    };
  }

  const rawMidpoint = dur / 2;
  const maxSafeStart = Math.max(0, dur - boundedWindow);
  const clampedStart = Math.max(0, Math.min(rawMidpoint, maxSafeStart));

  return {
    startSec: Math.round(clampedStart * 10) / 10,
    reason: 'midpoint',
    windowDurationSec: windowDurationSec === 0 ? 0 : boundedWindow,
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

export type MainPlaybackProviderKind =
  | 'local'
  | 'podcast-audio'
  | 'podcast-video'
  | 'podcast-external'
  | 'spotify-sdk'
  | 'spotify-connect'
  | 'spotify-preview'
  | 'none';

export interface MainPlaybackSnapshot {
  trackId: string | null;
  wasPlaying: boolean;
  pausedForPreview: boolean;
  pauseConfirmed: boolean;
  positionSec: number;
  providerKind: MainPlaybackProviderKind;
  sessionIdentity: string;
  capturedEpoch: number;
  supportsResume: boolean;
}

export interface MainPlaybackCurrentState {
  trackId: string | null;
  isPlaying: boolean;
  providerKind: MainPlaybackProviderKind;
  sessionIdentity: string;
  epoch: number;
  supportsResume: boolean;
}

export interface MainPlaybackRestoreDecision {
  shouldResume: boolean;
  reason:
    | 'eligible'
    | 'not-playing-before-preview'
    | 'not-paused-for-preview'
    | 'pause-unconfirmed'
    | 'user-changed-state'
    | 'track-changed'
    | 'session-mismatch'
    | 'already-playing'
    | 'provider-unsupported';
  targetPositionSec: number;
}

/**
 * Evaluates whether the main player may automatically resume after a Rankings
 * quick preview stops, finishes, or closes. Enforces all 6 isolation guards:
 * 1. Main player was actively playing before the preview
 * 2. Main player was paused specifically for this preview
 * 3. Pause was confirmed cleanly by the provider
 * 4. User did not manually interact with main playback since preview started
 * 5. Active track identity still matches the captured track
 * 6. Active provider and session identity still match & support resume
 */
export function evaluateMainPlaybackAutoRestore(
  snapshot: MainPlaybackSnapshot | null | undefined,
  current: MainPlaybackCurrentState
): MainPlaybackRestoreDecision {
  if (!snapshot || !snapshot.wasPlaying || !snapshot.trackId) {
    return {
      shouldResume: false,
      reason: 'not-playing-before-preview',
      targetPositionSec: snapshot?.positionSec ?? 0,
    };
  }
  if (!snapshot.pausedForPreview) {
    return {
      shouldResume: false,
      reason: 'not-paused-for-preview',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (!snapshot.pauseConfirmed) {
    return {
      shouldResume: false,
      reason: 'pause-unconfirmed',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (current.epoch !== snapshot.capturedEpoch) {
    return {
      shouldResume: false,
      reason: 'user-changed-state',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (current.trackId !== snapshot.trackId) {
    return {
      shouldResume: false,
      reason: 'track-changed',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (
    current.providerKind !== snapshot.providerKind ||
    current.sessionIdentity !== snapshot.sessionIdentity
  ) {
    return {
      shouldResume: false,
      reason: 'session-mismatch',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (!snapshot.supportsResume || !current.supportsResume) {
    return {
      shouldResume: false,
      reason: 'provider-unsupported',
      targetPositionSec: snapshot.positionSec,
    };
  }
  if (current.isPlaying) {
    return {
      shouldResume: false,
      reason: 'already-playing',
      targetPositionSec: snapshot.positionSec,
    };
  }
  return {
    shouldResume: true,
    reason: 'eligible',
    targetPositionSec: Math.max(0, snapshot.positionSec || 0),
  };
}

