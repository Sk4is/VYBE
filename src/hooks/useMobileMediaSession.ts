import { useEffect, useRef } from 'react';
import {
  buildMediaMetadataPayload,
  computeValidPositionState,
  getMediaSessionCapabilities,
  isMobileDeviceContext,
  PlaybackSourceMode,
} from '../services/mediaSessionService';
import { Track } from '../types/music';

interface UseMobileMediaSessionOptions {
  enabled: boolean;
  isMobileViewport: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  playbackMode: PlaybackSourceMode;
  mediaSyncTick: number;
  getCurrentTime: () => number;
  subscribePlaybackTiming: (listener: () => void) => () => void;
  onPlay: () => void;
  onPause: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSeek: (seconds: number) => void;
}

const DEFAULT_SEEK_STEP_SEC = 10;

export function useMobileMediaSession({
  enabled,
  isMobileViewport,
  currentTrack,
  isPlaying,
  duration,
  playbackMode,
  mediaSyncTick,
  getCurrentTime,
  subscribePlaybackTiming,
  onPlay,
  onPause,
  onNextTrack,
  onPrevTrack,
  onSeek,
}: UseMobileMediaSessionOptions): void {
  const isMobile = isMobileDeviceContext(isMobileViewport);
  const active = Boolean(enabled && isMobile);

  const refs = useRef({
    currentTrack,
    isPlaying,
    duration,
    playbackMode,
    getCurrentTime,
    onPlay,
    onPause,
    onNextTrack,
    onPrevTrack,
    onSeek,
  });
  refs.current = {
    currentTrack,
    isPlaying,
    duration,
    playbackMode,
    getCurrentTime,
    onPlay,
    onPause,
    onNextTrack,
    onPrevTrack,
    onSeek,
  };

  const lastMetaSignatureRef = useRef<string>('');
  const lastActionAtRef = useRef<Record<string, number>>({});
  const lastPositionPushRef = useRef<{
    atMs: number;
    pos: number;
    dur: number;
    trackId: string;
  }>({
    atMs: 0,
    pos: -1,
    dur: -1,
    trackId: '',
  });

  const syncMetadataNow = (force = false) => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }

    const track = refs.current.currentTrack;
    if (!active || !track) {
      if (lastMetaSignatureRef.current !== '' || force) {
        lastMetaSignatureRef.current = '';
        try {
          navigator.mediaSession.metadata = null;
        } catch {
          // Ignore browser MediaSession restriction
        }
      }
      return;
    }

    const payload = buildMediaMetadataPayload(track);
    if (!payload) {
      if (lastMetaSignatureRef.current !== '' || force) {
        lastMetaSignatureRef.current = '';
        try {
          navigator.mediaSession.metadata = null;
        } catch {
          // Ignore
        }
      }
      return;
    }

    const signature = [
      track.id,
      payload.title,
      payload.artist,
      payload.album,
      payload.artwork.map((a) => a.src).join('|'),
    ].join('::');

    if (!force && lastMetaSignatureRef.current === signature) {
      return;
    }

    lastMetaSignatureRef.current = signature;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: payload.title,
        artist: payload.artist,
        album: payload.album,
        artwork: payload.artwork,
      });
    } catch {
      // Ignore invalid artwork/metadata edge errors
    }
  };

  const syncPlaybackStateNow = (explicitState?: MediaSessionPlaybackState) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      if (!active || !refs.current.currentTrack) {
        navigator.mediaSession.playbackState = 'none';
      } else {
        navigator.mediaSession.playbackState =
          explicitState ?? (refs.current.isPlaying ? 'playing' : 'paused');
      }
    } catch {
      // Ignore unsupported playbackState writes
    }
  };

  const syncPositionStateNow = (
    force = false,
    explicitPositionSec?: number,
    explicitIsPlaying?: boolean
  ) => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }

    const track = refs.current.currentTrack;
    const { effectiveDuration } = getMediaSessionCapabilities({
      track,
      playbackMode: refs.current.playbackMode,
      duration: refs.current.duration,
    });

    if (!active || !track || effectiveDuration <= 0) {
      if (force) {
        lastPositionPushRef.current = {
          atMs: 0,
          pos: -1,
          dur: -1,
          trackId: '',
        };
        try {
          navigator.mediaSession.setPositionState();
        } catch {
          // Ignore
        }
      }
      return;
    }

    const rawPos =
      typeof explicitPositionSec === 'number' && Number.isFinite(explicitPositionSec)
        ? explicitPositionSec
        : refs.current.getCurrentTime();
    const posState = computeValidPositionState({
      duration: effectiveDuration,
      currentTime: rawPos,
      isPlaying: explicitIsPlaying ?? refs.current.isPlaying,
    });

    if (!posState) {
      return;
    }

    const nowMs = Date.now();
    const prev = lastPositionPushRef.current;
    const isSameTrack = prev.trackId === track.id;
    const durChanged = Math.abs(posState.duration - prev.dur) > 0.25;
    const jumpDetected =
      isSameTrack && Math.abs(posState.position - prev.pos) > 1.25;

    if (
      !force &&
      isSameTrack &&
      !durChanged &&
      !jumpDetected &&
      nowMs - prev.atMs < 950
    ) {
      return;
    }

    lastPositionPushRef.current = {
      atMs: nowMs,
      pos: posState.position,
      dur: posState.duration,
      trackId: track.id,
    };

    try {
      navigator.mediaSession.setPositionState(posState);
    } catch {
      // Ignore browser-specific setPositionState exceptions
    }
  };

  const { canSeek: canSeekCurrentTrack } = getMediaSessionCapabilities({
    track: currentTrack,
    playbackMode,
    duration,
  });

  // Register & clean up system media action handlers
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    const allActions: MediaSessionAction[] = [
      'play',
      'pause',
      'previoustrack',
      'nexttrack',
      'seekbackward',
      'seekforward',
      'seekto',
    ];

    if (!active || !currentTrack) {
      for (const action of allActions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore unsupported action name
        }
      }
      syncMetadataNow(true);
      syncPlaybackStateNow('none');
      syncPositionStateNow(true);
      return;
    }

    const allowBurst = (key: string, minGapMs: number): boolean => {
      const now = Date.now();
      const prev = lastActionAtRef.current[key] ?? 0;
      if (now - prev < minGapMs) return false;
      lastActionAtRef.current[key] = now;
      return true;
    };

    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action on older mobile browsers
      }
    };

    setHandler('play', () => {
      if (!allowBurst('play', 140)) return;
      refs.current.onPlay();
      syncPlaybackStateNow('playing');
      syncPositionStateNow(true, undefined, true);
    });

    setHandler('pause', () => {
      if (!allowBurst('pause', 140)) return;
      refs.current.onPause();
      syncPlaybackStateNow('paused');
      syncPositionStateNow(true, undefined, false);
    });

    setHandler('previoustrack', () => {
      if (!allowBurst('prev', 180)) return;
      refs.current.onPrevTrack();
    });

    setHandler('nexttrack', () => {
      if (!allowBurst('next', 180)) return;
      refs.current.onNextTrack();
    });

    if (canSeekCurrentTrack) {
      setHandler('seekbackward', (details) => {
        if (!allowBurst('seek', 80)) return;
        const offset =
          typeof details?.seekOffset === 'number' &&
          Number.isFinite(details.seekOffset) &&
          details.seekOffset > 0
            ? details.seekOffset
            : DEFAULT_SEEK_STEP_SEC;
        const nextPos = Math.max(0, refs.current.getCurrentTime() - offset);
        refs.current.onSeek(nextPos);
        syncPositionStateNow(true, nextPos);
      });

      setHandler('seekforward', (details) => {
        if (!allowBurst('seek', 80)) return;
        const offset =
          typeof details?.seekOffset === 'number' &&
          Number.isFinite(details.seekOffset) &&
          details.seekOffset > 0
            ? details.seekOffset
            : DEFAULT_SEEK_STEP_SEC;
        const { effectiveDuration } = getMediaSessionCapabilities({
          track: refs.current.currentTrack,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
        });
        const rawNext = refs.current.getCurrentTime() + offset;
        const nextPos =
          effectiveDuration > 0 ? Math.min(effectiveDuration, rawNext) : rawNext;
        refs.current.onSeek(nextPos);
        syncPositionStateNow(true, nextPos);
      });

      setHandler('seekto', (details) => {
        if (
          typeof details?.seekTime !== 'number' ||
          !Number.isFinite(details.seekTime)
        ) {
          return;
        }
        const { effectiveDuration } = getMediaSessionCapabilities({
          track: refs.current.currentTrack,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
        });
        const clamped =
          effectiveDuration > 0
            ? Math.max(0, Math.min(effectiveDuration, details.seekTime))
            : Math.max(0, details.seekTime);
        refs.current.onSeek(clamped);
        syncPositionStateNow(true, clamped);
      });
    } else {
      setHandler('seekbackward', null);
      setHandler('seekforward', null);
      setHandler('seekto', null);
    }

    return () => {
      for (const action of allActions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, currentTrack?.id, canSeekCurrentTrack, mediaSyncTick]);

  // Keep metadata synchronized with the active track & re-assert across delayed
  // checkpoints because Spotify Web Playback SDK attaches/resets an internal <audio>
  // element asynchronously after EME/DRM initialization finishes.
  useEffect(() => {
    syncMetadataNow(true);
    if (!active || !currentTrack) return;

    const checkpointsMs = [80, 420, 1200, 2400];
    const timers = checkpointsMs.map((delay) =>
      window.setTimeout(() => {
        syncMetadataNow(true);
        syncPlaybackStateNow();
        syncPositionStateNow(true);
      }, delay)
    );

    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.albumTitle,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
    playbackMode,
    mediaSyncTick,
  ]);

  // Keep playbackState & position snapshot synchronized on play/pause/duration/provider transitions
  useEffect(() => {
    syncMetadataNow(false);
    syncPlaybackStateNow();
    syncPositionStateNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isPlaying, duration, playbackMode, mediaSyncTick, currentTrack?.id]);

  // Throttled live position updates from real player timing events
  useEffect(() => {
    if (!active || !currentTrack) return;
    return subscribePlaybackTiming(() => {
      syncPositionStateNow(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, currentTrack?.id, subscribePlaybackTiming]);

  // Re-assert metadata, playback state, and position when returning from background/lock screen
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    const handleReconcile = () => {
      if (document.visibilityState === 'visible') {
        syncMetadataNow(true);
        syncPlaybackStateNow();
        syncPositionStateNow(true);
      }
    };
    document.addEventListener('visibilitychange', handleReconcile);
    window.addEventListener('focus', handleReconcile);
    return () => {
      document.removeEventListener('visibilitychange', handleReconcile);
      window.removeEventListener('focus', handleReconcile);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
