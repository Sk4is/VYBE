import { useEffect, useRef } from 'react';
import {
  buildMediaMetadataPayload,
  computeValidPositionState,
  isMobileDeviceContext,
} from '../services/mediaSessionService';
import { Track } from '../types/music';

interface UseMobileMediaSessionOptions {
  enabled: boolean;
  isMobileViewport: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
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

  const syncPlaybackStateNow = () => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      if (!active || !refs.current.currentTrack) {
        navigator.mediaSession.playbackState = 'none';
      } else {
        navigator.mediaSession.playbackState = refs.current.isPlaying
          ? 'playing'
          : 'paused';
      }
    } catch {
      // Ignore unsupported playbackState writes
    }
  };

  const syncPositionStateNow = (force = false) => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }

    const track = refs.current.currentTrack;
    if (!active || !track) {
      if (force) {
        try {
          navigator.mediaSession.setPositionState();
        } catch {
          // Ignore
        }
      }
      return;
    }

    const effectiveDur =
      refs.current.duration > 0 ? refs.current.duration : track.duration || 0;
    const rawPos = refs.current.getCurrentTime();
    const posState = computeValidPositionState({
      duration: effectiveDur,
      currentTime: rawPos,
      isPlaying: refs.current.isPlaying,
    });

    if (!posState) {
      return;
    }

    const nowMs = Date.now();
    const prev = lastPositionPushRef.current;
    const isSameTrack = prev.trackId === track.id;
    const durChanged = Math.abs(posState.duration - prev.dur) > 0.25;
    const jumpDetected =
      isSameTrack && Math.abs(posState.position - prev.pos) > 1.5;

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

  // Register & clean up system media action handlers
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    const actions: MediaSessionAction[] = [
      'play',
      'pause',
      'previoustrack',
      'nexttrack',
      'seekbackward',
      'seekforward',
      'seekto',
    ];

    if (!active) {
      for (const action of actions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore unsupported action name
        }
      }
      syncMetadataNow(true);
      syncPlaybackStateNow();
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
      syncPlaybackStateNow();
      syncPositionStateNow(true);
    });

    setHandler('pause', () => {
      if (!allowBurst('pause', 140)) return;
      refs.current.onPause();
      syncPlaybackStateNow();
      syncPositionStateNow(true);
    });

    setHandler('previoustrack', () => {
      if (!allowBurst('prev', 180)) return;
      refs.current.onPrevTrack();
    });

    setHandler('nexttrack', () => {
      if (!allowBurst('next', 180)) return;
      refs.current.onNextTrack();
    });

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
      syncPositionStateNow(true);
    });

    setHandler('seekforward', (details) => {
      if (!allowBurst('seek', 80)) return;
      const offset =
        typeof details?.seekOffset === 'number' &&
        Number.isFinite(details.seekOffset) &&
        details.seekOffset > 0
          ? details.seekOffset
          : DEFAULT_SEEK_STEP_SEC;
      const dur =
        refs.current.duration > 0
          ? refs.current.duration
          : refs.current.currentTrack?.duration || 0;
      const rawNext = refs.current.getCurrentTime() + offset;
      const nextPos = dur > 0 ? Math.min(dur, rawNext) : rawNext;
      refs.current.onSeek(nextPos);
      syncPositionStateNow(true);
    });

    setHandler('seekto', (details) => {
      if (
        typeof details?.seekTime !== 'number' ||
        !Number.isFinite(details.seekTime)
      ) {
        return;
      }
      const dur =
        refs.current.duration > 0
          ? refs.current.duration
          : refs.current.currentTrack?.duration || 0;
      const clamped =
        dur > 0
          ? Math.max(0, Math.min(dur, details.seekTime))
          : Math.max(0, details.seekTime);
      refs.current.onSeek(clamped);
      syncPositionStateNow(true);
    });

    return () => {
      for (const action of actions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Keep metadata synchronized with the active track (plus delayed re-assert in case
  // Spotify Web Playback SDK creates/updates an internal audio element right after play)
  useEffect(() => {
    syncMetadataNow(true);
    if (!active || !currentTrack) return;

    const reassertTimer = window.setTimeout(() => {
      syncMetadataNow(true);
      syncPlaybackStateNow();
      syncPositionStateNow(true);
    }, 360);

    return () => window.clearTimeout(reassertTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrack?.albumTitle,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
  ]);

  // Keep playbackState & position snapshot synchronized on play/pause/duration transitions
  useEffect(() => {
    syncPlaybackStateNow();
    syncPositionStateNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isPlaying, duration, currentTrack?.id]);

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
