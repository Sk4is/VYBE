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
 * Evaluates whether the main player may automatically resume after an isolated
 * export preview stops, finishes, or closes. Enforces all 6 isolation guards:
 * 1. Main player was actively playing before the export preview
 * 2. Main player was paused specifically for the export preview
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
