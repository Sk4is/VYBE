import { RepeatMode } from '../types/music';

export interface QueueStateSnapshot {
  queue: string[];
  queueIndex: number;
  /**
   * Number of tracks immediately following `queueIndex` that were explicitly
   * queued via "Play Next" (so they always play in exact queued order before
   * shuffled/regular upcoming tracks resume).
   */
  manualUpNextCount: number;
}

export function resolveCurrentQueueIndex(
  queue: string[],
  queueIndex: number,
  currentTrackId: string | null
): number {
  if (queue.length === 0) return -1;
  if (
    queueIndex >= 0 &&
    queueIndex < queue.length &&
    (!currentTrackId || queue[queueIndex] === currentTrackId)
  ) {
    return queueIndex;
  }
  if (!currentTrackId) return -1;
  return queue.indexOf(currentTrackId);
}

export function insertTrackPlayNext(
  state: QueueStateSnapshot,
  trackId: string,
  currentTrackId: string | null
): QueueStateSnapshot {
  if (state.queue.length === 0) {
    return {
      queue: [trackId],
      queueIndex: state.queueIndex,
      manualUpNextCount: 0,
    };
  }

  const activeIdx = resolveCurrentQueueIndex(
    state.queue,
    state.queueIndex,
    currentTrackId
  );
  const insertIdx =
    activeIdx >= 0 ? Math.min(state.queue.length, activeIdx + 1) : 0;
  const nextQueue = [...state.queue];
  nextQueue.splice(insertIdx, 0, trackId);

  const maxManual = Math.max(0, nextQueue.length - Math.max(0, activeIdx) - 1);
  const nextManualCount = Math.min(maxManual, state.manualUpNextCount + 1);

  return {
    queue: nextQueue,
    queueIndex: activeIdx >= 0 ? activeIdx : state.queueIndex,
    manualUpNextCount: nextManualCount,
  };
}

export function appendTrackToQueue(
  state: QueueStateSnapshot,
  trackId: string
): QueueStateSnapshot {
  return {
    queue: [...state.queue, trackId],
    queueIndex: state.queueIndex,
    manualUpNextCount: state.manualUpNextCount,
  };
}

export function removeTrackFromQueueAt(
  state: QueueStateSnapshot,
  removeIndex: number,
  currentTrackId: string | null
): QueueStateSnapshot {
  if (removeIndex < 0 || removeIndex >= state.queue.length) return state;

  const activeIdx = resolveCurrentQueueIndex(
    state.queue,
    state.queueIndex,
    currentTrackId
  );
  const nextQueue = state.queue.filter((_, idx) => idx !== removeIndex);

  let nextQueueIndex = state.queueIndex;
  if (nextQueueIndex >= 0) {
    if (removeIndex < nextQueueIndex) nextQueueIndex -= 1;
    else if (removeIndex === nextQueueIndex) {
      nextQueueIndex = Math.min(nextQueue.length - 1, nextQueueIndex);
    }
  }

  let nextManual = state.manualUpNextCount;
  if (
    activeIdx >= 0 &&
    removeIndex > activeIdx &&
    removeIndex <= activeIdx + state.manualUpNextCount
  ) {
    nextManual = Math.max(0, nextManual - 1);
  }
  const remainingAfter = Math.max(
    0,
    nextQueue.length - Math.max(0, nextQueueIndex) - 1
  );
  nextManual = Math.min(nextManual, remainingAfter);

  return {
    queue: nextQueue,
    queueIndex: nextQueueIndex,
    manualUpNextCount: nextManual,
  };
}

export function moveQueueTrack(
  state: QueueStateSnapshot,
  fromIndex: number,
  toIndex: number,
  currentTrackId: string | null
): QueueStateSnapshot {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.queue.length ||
    toIndex >= state.queue.length ||
    fromIndex === toIndex
  ) {
    return state;
  }

  const nextQueue = [...state.queue];
  const [moved] = nextQueue.splice(fromIndex, 1);
  nextQueue.splice(toIndex, 0, moved);

  let nextQueueIndex = state.queueIndex;
  if (nextQueueIndex >= 0) {
    if (nextQueueIndex === fromIndex) nextQueueIndex = toIndex;
    else if (fromIndex < nextQueueIndex && toIndex >= nextQueueIndex) {
      nextQueueIndex -= 1;
    } else if (fromIndex > nextQueueIndex && toIndex <= nextQueueIndex) {
      nextQueueIndex += 1;
    }
  }

  const activeIdx = resolveCurrentQueueIndex(
    nextQueue,
    nextQueueIndex,
    currentTrackId
  );
  let nextManual = state.manualUpNextCount;
  if (activeIdx >= 0) {
    // If moved directly to activeIdx + 1, ensure manual priority includes it
    if (toIndex === activeIdx + 1 && fromIndex > activeIdx + nextManual) {
      nextManual += 1;
    }
    const maxManual = Math.max(0, nextQueue.length - activeIdx - 1);
    nextManual = Math.min(nextManual, maxManual);
  } else {
    nextManual = 0;
  }

  return {
    queue: nextQueue,
    queueIndex: nextQueueIndex,
    manualUpNextCount: nextManual,
  };
}

export interface ComputeNextQueueStepResult {
  action: 'advance' | 'stop';
  nextIndex: number;
  nextManualUpNextCount: number;
}

export function computeNextQueueStep(params: {
  queue: string[];
  queueIndex: number;
  currentTrackId: string | null;
  manualUpNextCount: number;
  shuffle: boolean;
  repeat: RepeatMode;
  randomFn?: () => number;
}): ComputeNextQueueStepResult {
  const {
    queue,
    queueIndex,
    currentTrackId,
    manualUpNextCount,
    shuffle,
    repeat,
    randomFn = Math.random,
  } = params;

  if (queue.length === 0) {
    return { action: 'stop', nextIndex: -1, nextManualUpNextCount: 0 };
  }

  const currentIdx = resolveCurrentQueueIndex(queue, queueIndex, currentTrackId);

  // 1. Respect manually queued "Play Next" tracks in exact order even when Shuffle is active
  if (
    manualUpNextCount > 0 &&
    currentIdx >= 0 &&
    currentIdx + 1 < queue.length
  ) {
    return {
      action: 'advance',
      nextIndex: currentIdx + 1,
      nextManualUpNextCount: Math.max(0, manualUpNextCount - 1),
    };
  }

  // 2. Shuffled next track (excluding currentIdx when > 1 track)
  if (shuffle && queue.length > 1) {
    const candidates = queue
      .map((_, idx) => idx)
      .filter((idx) => idx !== currentIdx);
    const chosen =
      candidates[Math.floor(randomFn() * candidates.length)] ?? 0;
    return {
      action: 'advance',
      nextIndex: chosen,
      nextManualUpNextCount: 0,
    };
  }

  // 3. Linear progression / repeat wrap / stop at queue end
  if (currentIdx === -1) {
    return {
      action: 'advance',
      nextIndex: 0,
      nextManualUpNextCount: 0,
    };
  }

  if (currentIdx >= queue.length - 1) {
    if (repeat === 'off') {
      return {
        action: 'stop',
        nextIndex: currentIdx,
        nextManualUpNextCount: 0,
      };
    }
    return {
      action: 'advance',
      nextIndex: 0,
      nextManualUpNextCount: 0,
    };
  }

  return {
    action: 'advance',
    nextIndex: currentIdx + 1,
    nextManualUpNextCount: 0,
  };
}

export function shouldTriggerSdkTrackEnd(params: {
  activeTrackId: string;
  activeTrackUri?: string;
  endedCycleKey: string | null;
  cycleKey: string;
  prevPosSec: number;
  prevDurSec: number;
  prevWasPlaying: boolean;
  currPosSec: number;
  currDurSec: number;
  currIsPlaying: boolean;
  currUri?: string;
  previousTrackUris?: string[];
}): boolean {
  const {
    activeTrackUri,
    endedCycleKey,
    cycleKey,
    prevPosSec,
    prevDurSec,
    prevWasPlaying,
    currPosSec,
    currDurSec,
    currIsPlaying,
    currUri,
    previousTrackUris,
  } = params;

  if (endedCycleKey === cycleKey) return false;
  if (!prevWasPlaying) return false;

  const effectiveDur = Math.max(prevDurSec, currDurSec);
  if (effectiveDur <= 2) return false;

  // Classic Spotify Web Playback SDK completion: paused with position reset to 0 after reaching near end
  if (
    !currIsPlaying &&
    currPosSec < 1.5 &&
    prevPosSec >= Math.max(0.5, effectiveDur - 3.5)
  ) {
    return true;
  }

  // Track paused right at its duration edge
  if (!currIsPlaying && currPosSec >= effectiveDur - 0.35) {
    return true;
  }

  // SDK placed the active track in previous_tracks while paused at 0 or cleared
  if (
    !currIsPlaying &&
    currPosSec < 1.5 &&
    activeTrackUri &&
    previousTrackUris?.includes(activeTrackUri) &&
    currUri !== activeTrackUri
  ) {
    return true;
  }

  return false;
}
