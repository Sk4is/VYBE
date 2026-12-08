import { ManualQueueItem, RepeatMode, Track } from '../types/music';

export interface PlayTrackListResolution {
  playableTracks: Track[];
  orderedIds: string[];
  targetTrack: Track;
  resolvedIndex: number;
}

/**
 * Resolves the exact clicked track inside a rendered playlist/album/artist array
 * before filtering out unplayable items (`isPlayable === false`), so unplayable
 * rows earlier in the list never shift the tapped row index onto the next song.
 */
export function resolvePlayTrackListSelection(
  trackList: Track[],
  startIndex = 0
): PlayTrackListResolution | null {
  if (!Array.isArray(trackList) || trackList.length === 0) {
    return null;
  }

  const normalizedStart = Number.isFinite(startIndex)
    ? Math.max(0, Math.min(Math.trunc(startIndex), trackList.length - 1))
    : 0;

  const playableEntries = trackList
    .map((track, rawIndex) => ({ track, rawIndex }))
    .filter(({ track }) => track.isPlayable !== false);

  const effectiveEntries =
    playableEntries.length > 0
      ? playableEntries
      : trackList.map((track, rawIndex) => ({ track, rawIndex }));

  let resolvedIndex = effectiveEntries.findIndex(
    (entry) => entry.rawIndex === normalizedStart
  );

  if (resolvedIndex === -1) {
    resolvedIndex = effectiveEntries.findIndex(
      (entry) => entry.rawIndex > normalizedStart
    );
  }
  if (resolvedIndex === -1) {
    resolvedIndex = 0;
  }

  const targetEntry = effectiveEntries[resolvedIndex];
  if (!targetEntry) return null;

  return {
    playableTracks: effectiveEntries.map((entry) => entry.track),
    orderedIds: effectiveEntries.map((entry) => entry.track.id),
    targetTrack: targetEntry.track,
    resolvedIndex,
  };
}

export function insertManualPlayNext(
  manualQueue: ManualQueueItem[],
  entry: ManualQueueItem
): ManualQueueItem[] {
  return [entry, ...manualQueue];
}

export function insertManualPlayNextAfter(
  manualQueue: ManualQueueItem[],
  entry: ManualQueueItem,
  afterUid: string | null | undefined
): ManualQueueItem[] {
  if (afterUid) {
    const idx = manualQueue.findIndex((item) => item.uid === afterUid);
    if (idx >= 0) {
      return [
        ...manualQueue.slice(0, idx + 1),
        entry,
        ...manualQueue.slice(idx + 1),
      ];
    }
  }
  return [entry, ...manualQueue];
}

export function appendManualQueue(
  manualQueue: ManualQueueItem[],
  entries: ManualQueueItem[]
): ManualQueueItem[] {
  if (entries.length === 0) return manualQueue;
  return [...manualQueue, ...entries];
}

export function removeManualQueueByUid(
  manualQueue: ManualQueueItem[],
  uid: string
): ManualQueueItem[] {
  return manualQueue.filter((item) => item.uid !== uid);
}

export function moveManualQueueEntry(
  manualQueue: ManualQueueItem[],
  fromIndex: number,
  toIndex: number
): ManualQueueItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= manualQueue.length ||
    toIndex >= manualQueue.length ||
    fromIndex === toIndex
  ) {
    return manualQueue;
  }
  const next = [...manualQueue];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export interface DualQueueNextStep {
  action: 'play-manual' | 'play-context' | 'stop';
  nextTrackId: string | null;
  nextManualQueue: ManualQueueItem[];
  nextActiveManualUid?: string | null;
  nextManualIndex?: number;
  nextContextIndex: number;
}

export function computeDualQueuePrevManualStep(params: {
  manualQueue: ManualQueueItem[];
  activeManualUid: string | null;
  fallbackManualIndex?: number;
  isTrackPlayable?: (trackId: string) => boolean;
}): { uid: string; trackId: string; index: number } | null {
  const {
    manualQueue,
    activeManualUid,
    fallbackManualIndex,
    isTrackPlayable = () => true,
  } = params;

  const len = manualQueue.length;
  if (len === 0) return null;

  const currentIdx = activeManualUid
    ? manualQueue.findIndex((item) => item.uid === activeManualUid)
    : -1;
  const anchorIdx =
    currentIdx >= 0
      ? currentIdx
      : typeof fallbackManualIndex === 'number' && fallbackManualIndex >= 0
        ? Math.min(fallbackManualIndex, len - 1)
        : 0;

  for (let step = 1; step <= len; step++) {
    const idx = (((anchorIdx - step) % len) + len) % len;
    const candidate = manualQueue[idx];
    if (candidate && isTrackPlayable(candidate.trackId)) {
      return { uid: candidate.uid, trackId: candidate.trackId, index: idx };
    }
  }
  return null;
}

/**
 * Computes the next track to play across VYBE's dual-layer queue:
 * 1. Consumes playable tracks from `manualQueue` first (even when Shuffle is on),
 *    preserving the exact context index so context playback resumes seamlessly afterward.
 *    When `repeatQueue` is enabled, tracks remain in `manualQueue` and loop indefinitely
 *    in exact order (`A -> B -> C -> A...`) without draining.
 * 2. Falls back cleanly to `contextQueue` starting after `contextIndex` (respecting Shuffle & Repeat).
 */
export function computeDualQueueNextStep(params: {
  manualQueue: ManualQueueItem[];
  contextQueue: string[];
  contextIndex: number;
  currentTrackId: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
  repeatQueue?: boolean;
  activeManualUid?: string | null;
  fallbackManualIndex?: number;
  isTrackPlayable?: (trackId: string) => boolean;
  randomFn?: () => number;
}): DualQueueNextStep {
  const {
    manualQueue,
    contextQueue,
    contextIndex,
    currentTrackId,
    shuffle,
    repeat,
    repeatQueue = false,
    activeManualUid = null,
    fallbackManualIndex,
    isTrackPlayable = () => true,
    randomFn = Math.random,
  } = params;

  const effectiveRepeat: RepeatMode = repeat;

  const safeContextIndex =
    contextIndex >= 0 && contextIndex < contextQueue.length
      ? contextIndex
      : currentTrackId
        ? contextQueue.indexOf(currentTrackId)
        : -1;

  // 1. Handle manually queued tracks first in exact order
  if (manualQueue.length > 0) {
    if (repeatQueue) {
      const len = manualQueue.length;
      const activeIdx = activeManualUid
        ? manualQueue.findIndex((item) => item.uid === activeManualUid)
        : -1;
      const startIdx =
        activeIdx >= 0
          ? (activeIdx + 1) % len
          : typeof fallbackManualIndex === 'number' && fallbackManualIndex >= 0
            ? fallbackManualIndex % len
            : 0;

      for (let offset = 0; offset < len; offset++) {
        const candIdx = (startIdx + offset) % len;
        const candidate = manualQueue[candIdx];
        if (candidate && isTrackPlayable(candidate.trackId)) {
          return {
            action: 'play-manual',
            nextTrackId: candidate.trackId,
            nextManualQueue: manualQueue,
            nextActiveManualUid: candidate.uid,
            nextManualIndex: candIdx,
            nextContextIndex: safeContextIndex,
          };
        }
      }
    } else {
      for (let i = 0; i < manualQueue.length; i++) {
        const candidate = manualQueue[i];
        if (isTrackPlayable(candidate.trackId)) {
          return {
            action: 'play-manual',
            nextTrackId: candidate.trackId,
            nextManualQueue: manualQueue.slice(i + 1),
            nextActiveManualUid: null,
            nextContextIndex: safeContextIndex,
          };
        }
      }
    }
  }

  if (contextQueue.length === 0) {
    return {
      action: 'stop',
      nextTrackId: null,
      nextManualQueue: repeatQueue ? manualQueue : [],
      nextActiveManualUid: null,
      nextContextIndex: -1,
    };
  }

  // 2. When resuming context after a manual track (so currentTrackId may differ from contextQueue[safeContextIndex]),
  // pass contextQueue[safeContextIndex] as the anchor so linear advance moves to safeContextIndex + 1 instead of replaying index 0.
  const anchorTrackId =
    safeContextIndex >= 0 ? contextQueue[safeContextIndex] : currentTrackId;

  const step = computeNextPlayableQueueStep({
    queue: contextQueue,
    queueIndex: safeContextIndex,
    currentTrackId: anchorTrackId,
    manualUpNextCount: 0,
    shuffle,
    repeat: effectiveRepeat,
    isTrackPlayable,
    randomFn,
  });

  if (step.action === 'stop' || step.nextIndex < 0) {
    return {
      action: 'stop',
      nextTrackId: null,
      nextManualQueue: repeatQueue ? manualQueue : [],
      nextActiveManualUid: null,
      nextContextIndex: safeContextIndex,
    };
  }

  return {
    action: 'play-context',
    nextTrackId: contextQueue[step.nextIndex] ?? null,
    nextManualQueue: repeatQueue ? manualQueue : [],
    nextActiveManualUid: null,
    nextContextIndex: step.nextIndex,
  };
}

export function isNearEndPauseCandidate(params: {
  posSec: number;
  projectedPosSec?: number;
  durSec: number;
  hasStartedPlayback: boolean;
  isPlaying: boolean;
  userPausedRecently?: boolean;
}): boolean {
  const {
    posSec,
    projectedPosSec,
    durSec,
    hasStartedPlayback,
    isPlaying,
    userPausedRecently,
  } = params;
  if (!hasStartedPlayback || isPlaying || userPausedRecently) return false;
  if (durSec <= 2) return false;
  const threshold = durSec > 12 ? 5.2 : 2.8;
  const effectivePos = Math.max(posSec, projectedPosSec ?? 0);
  return effectivePos >= durSec - threshold && posSec >= durSec - threshold;
}

export function shouldTriggerSdkTrackEnd(params: {
  activeTrackId: string;
  activeTrackUri?: string;
  endedCycleKey: string | null;
  cycleKey: string;
  prevPosSec: number;
  projectedPosSec?: number;
  maxObservedPosSec?: number;
  prevDurSec: number;
  prevWasPlaying: boolean;
  hasStartedPlayback?: boolean;
  nearEndLatchActive?: boolean;
  userPausedRecently?: boolean;
  currPosSec: number;
  currDurSec: number;
  currIsPlaying: boolean;
  currUri?: string;
  previousTrackUris?: string[];
  nextTrackUris?: string[];
}): boolean {
  const {
    activeTrackUri,
    endedCycleKey,
    cycleKey,
    prevPosSec,
    projectedPosSec,
    maxObservedPosSec,
    prevDurSec,
    prevWasPlaying,
    hasStartedPlayback = true,
    nearEndLatchActive = false,
    userPausedRecently = false,
    currPosSec,
    currDurSec,
    currIsPlaying,
    currUri,
    previousTrackUris,
  } = params;

  if (endedCycleKey === cycleKey) return false;

  const effectiveDur = Math.max(prevDurSec, currDurSec);
  if (effectiveDur <= 2) return false;

  const bestPrevPos = Math.max(
    prevPosSec,
    projectedPosSec ?? 0,
    maxObservedPosSec ?? 0
  );

  const effectiveHasStarted =
    hasStartedPlayback ||
    (prevWasPlaying && bestPrevPos >= Math.max(1.5, effectiveDur - 5.5));
  if (!effectiveHasStarted) return false;

  const effectiveWasPlaying = prevWasPlaying || nearEndLatchActive;
  if (!effectiveWasPlaying) return false;

  // Classic or tab-throttled Spotify Web Playback SDK completion:
  // paused with position reset to 0 after playback reached near duration
  if (
    !currIsPlaying &&
    currPosSec < 1.5 &&
    bestPrevPos >= Math.max(0.5, effectiveDur - 5.5)
  ) {
    return true;
  }

  // Track paused right at its duration edge (when SDK stops slightly before duration_ms)
  if (
    !currIsPlaying &&
    !userPausedRecently &&
    currPosSec >= effectiveDur - 1.1
  ) {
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

  // SDK cleared current track completely after reaching near end
  if (
    !currIsPlaying &&
    !currUri &&
    bestPrevPos >= Math.max(0.5, effectiveDur - 5.5)
  ) {
    return true;
  }

  return false;
}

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

export function computeNextPlayableQueueStep(params: {
  queue: string[];
  queueIndex: number;
  currentTrackId: string | null;
  manualUpNextCount: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isTrackPlayable?: (trackId: string) => boolean;
  randomFn?: () => number;
}): ComputeNextQueueStepResult {
  const {
    queue,
    queueIndex,
    currentTrackId,
    manualUpNextCount,
    shuffle,
    repeat,
    isTrackPlayable = () => true,
    randomFn = Math.random,
  } = params;

  if (queue.length === 0) {
    return { action: 'stop', nextIndex: -1, nextManualUpNextCount: 0 };
  }

  const currentIdx = resolveCurrentQueueIndex(queue, queueIndex, currentTrackId);

  // 1. Respect manually queued "Play Next" tracks in exact order even when Shuffle is active,
  // skipping any unplayable entry inside the manual block.
  if (manualUpNextCount > 0 && currentIdx >= 0) {
    let offset = 1;
    let remainingManual = manualUpNextCount;
    while (remainingManual > 0 && currentIdx + offset < queue.length) {
      const candidateIdx = currentIdx + offset;
      remainingManual = Math.max(0, remainingManual - 1);
      if (isTrackPlayable(queue[candidateIdx])) {
        return {
          action: 'advance',
          nextIndex: candidateIdx,
          nextManualUpNextCount: remainingManual,
        };
      }
      offset += 1;
    }
    // Fall through if all manually queued items were unplayable
    const fallbackStartIdx = Math.min(
      queue.length - 1,
      currentIdx + Math.min(manualUpNextCount, queue.length - 1 - currentIdx)
    );
    return computeNextPlayableQueueStep({
      queue,
      queueIndex: fallbackStartIdx,
      currentTrackId: queue[fallbackStartIdx] ?? null,
      manualUpNextCount: 0,
      shuffle,
      repeat,
      isTrackPlayable,
      randomFn,
    });
  }

  // 2. Shuffled next playable track (excluding currentIdx when another playable track exists)
  if (shuffle && queue.length > 1) {
    const otherPlayable = queue
      .map((id, idx) => ({ id, idx }))
      .filter((entry) => entry.idx !== currentIdx && isTrackPlayable(entry.id));

    if (otherPlayable.length > 0) {
      const chosen =
        otherPlayable[Math.floor(randomFn() * otherPlayable.length)];
      return {
        action: 'advance',
        nextIndex: chosen.idx,
        nextManualUpNextCount: 0,
      };
    }

    if (
      currentIdx >= 0 &&
      repeat !== 'off' &&
      isTrackPlayable(queue[currentIdx])
    ) {
      return {
        action: 'advance',
        nextIndex: currentIdx,
        nextManualUpNextCount: 0,
      };
    }

    return {
      action: 'stop',
      nextIndex: currentIdx >= 0 ? currentIdx : -1,
      nextManualUpNextCount: 0,
    };
  }

  // 3. Linear progression / skip unplayable / repeat wrap / stop at queue end
  if (currentIdx === -1) {
    const firstPlayable = queue.findIndex((id) => isTrackPlayable(id));
    if (firstPlayable === -1) {
      return { action: 'stop', nextIndex: -1, nextManualUpNextCount: 0 };
    }
    return {
      action: 'advance',
      nextIndex: firstPlayable,
      nextManualUpNextCount: 0,
    };
  }

  for (let idx = currentIdx + 1; idx < queue.length; idx++) {
    if (isTrackPlayable(queue[idx])) {
      return {
        action: 'advance',
        nextIndex: idx,
        nextManualUpNextCount: 0,
      };
    }
  }

  if (repeat === 'off') {
    return {
      action: 'stop',
      nextIndex: currentIdx,
      nextManualUpNextCount: 0,
    };
  }

  for (let idx = 0; idx <= currentIdx; idx++) {
    if (isTrackPlayable(queue[idx])) {
      return {
        action: 'advance',
        nextIndex: idx,
        nextManualUpNextCount: 0,
      };
    }
  }

  return {
    action: 'stop',
    nextIndex: currentIdx,
    nextManualUpNextCount: 0,
  };
}

export function computePrevPlayableQueueIndex(params: {
  queue: string[];
  queueIndex: number;
  currentTrackId: string | null;
  isTrackPlayable?: (trackId: string) => boolean;
}): number {
  const {
    queue,
    queueIndex,
    currentTrackId,
    isTrackPlayable = () => true,
  } = params;
  if (queue.length === 0) return -1;
  const currentIdx = resolveCurrentQueueIndex(queue, queueIndex, currentTrackId);
  const startIdx = currentIdx >= 0 ? currentIdx : 0;

  for (let step = 1; step <= queue.length; step++) {
    const candidateIdx = (startIdx - step + queue.length) % queue.length;
    if (isTrackPlayable(queue[candidateIdx])) {
      return candidateIdx;
    }
  }
  return -1;
}
