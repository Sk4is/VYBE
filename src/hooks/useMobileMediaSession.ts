import { useEffect, useRef } from 'react';
import {
  buildMediaMetadataPayload,
  computeValidPositionState,
  DEFAULT_VYBE_PAGE_TITLE,
  formatDocumentTitle,
  generateSizedArtworkVariants,
  getMediaSessionCapabilities,
  MediaArtworkEntry,
  MediaSessionDisallows,
  mergeGeneratedArtworkEntries,
  PlaybackSourceMode,
  shouldPreferGeneratedArtworkFirst,
} from '../services/mediaSessionService';
import { SpotifyAdPlaybackState, Track } from '../types/music';

interface UseMobileMediaSessionOptions {
  enabled: boolean;
  isMobileViewport: boolean;
  currentTrack: Track | null;
  fallbackArtwork?: string | null;
  spotifyDisallows?: MediaSessionDisallows | null;
  adState?: SpotifyAdPlaybackState | null;
  isPlaying: boolean;
  duration: number;
  playbackMode: PlaybackSourceMode;
  playbackRate?: number;
  mediaSyncTick: number;
  getCurrentTime: () => number;
  subscribePlaybackTiming: (listener: () => void) => () => void;
  onPlay: () => void;
  onPause: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSeek: (seconds: number) => void;
}

const ALL_MEDIA_ACTIONS: MediaSessionAction[] = [
  'play',
  'pause',
  'previoustrack',
  'nexttrack',
  'seekbackward',
  'seekforward',
  'seekto',
];

export function useMobileMediaSession({
  enabled,
  isMobileViewport,
  currentTrack,
  fallbackArtwork = null,
  spotifyDisallows = null,
  adState = null,
  isPlaying,
  duration,
  playbackMode,
  playbackRate = 1,
  mediaSyncTick,
  getCurrentTime,
  subscribePlaybackTiming,
  onPlay,
  onPause,
  onNextTrack,
  onPrevTrack,
  onSeek,
}: UseMobileMediaSessionOptions): void {
  void isMobileViewport;
  const active = Boolean(enabled);

  const refs = useRef({
    active,
    currentTrack,
    fallbackArtwork,
    spotifyDisallows,
    adState,
    isPlaying,
    duration,
    playbackMode,
    playbackRate,
    getCurrentTime,
    onPlay,
    onPause,
    onNextTrack,
    onPrevTrack,
    onSeek,
  });
  refs.current = {
    active,
    currentTrack,
    fallbackArtwork,
    spotifyDisallows,
    adState,
    isPlaying,
    duration,
    playbackMode,
    playbackRate,
    getCurrentTime,
    onPlay,
    onPause,
    onNextTrack,
    onPrevTrack,
    onSeek,
  };

  const lastMetaSignatureRef = useRef<string>('');
  const lastActionSignatureRef = useRef<string>('');
  const lastActionAtRef = useRef<Record<string, number>>({});
  const lastPositionPushRef = useRef<{
    atMs: number;
    pos: number;
    dur: number;
    rate: number;
    trackId: string;
  }>({
    atMs: 0,
    pos: -1,
    dur: -1,
    rate: 1,
    trackId: '',
  });
  const resolvedArtworkRef = useRef<{
    trackId: string;
    sourceKey: string;
    entries: MediaArtworkEntry[];
  } | null>(null);
  const artworkRequestSeqRef = useRef<number>(0);

  const syncDocumentTitleNow = () => {
    if (typeof document === 'undefined') return;
    const nextTitle = formatDocumentTitle({
      enabled: refs.current.active,
      track: refs.current.currentTrack,
      adState: refs.current.adState,
    });
    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  };

  const syncMetadataNow = (force = false) => {
    syncDocumentTitleNow();

    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }

    const track = refs.current.currentTrack;
    const ad = refs.current.adState;
    if (!refs.current.active || (!track && !ad?.active)) {
      resolvedArtworkRef.current = null;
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

    if (ad?.active) {
      resolvedArtworkRef.current = null;
      const adTitle = ad.label || 'Publicidad en reproducción';
      const adSignature = `ad::${ad.source}::${adTitle}`;
      if (!force && lastMetaSignatureRef.current === adSignature) {
        return;
      }
      lastMetaSignatureRef.current = adSignature;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: adTitle,
          artist: 'Spotify',
          album: '',
          artwork: [],
        });
      } catch {
        // Ignore MediaMetadata edge errors
      }
      return;
    }

    const payload = buildMediaMetadataPayload(
      track,
      undefined,
      refs.current.fallbackArtwork
    );
    if (!payload) {
      resolvedArtworkRef.current = null;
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

    const trackId = track?.id || '';
    const artworkSourceKey = payload.artwork.map((a) => a.src).join('|');
    const cachedResolved = resolvedArtworkRef.current;
    const hasFreshResolved = Boolean(
      cachedResolved &&
        cachedResolved.trackId === trackId &&
        cachedResolved.sourceKey === artworkSourceKey &&
        cachedResolved.entries.length > 0
    );
    if (cachedResolved && !hasFreshResolved) {
      resolvedArtworkRef.current = null;
    }
    const effectiveArtwork = hasFreshResolved
      ? cachedResolved!.entries
      : payload.artwork;

    const signature = [
      trackId,
      refs.current.playbackMode,
      payload.title,
      payload.artist,
      payload.album,
      effectiveArtwork
        .map((a) => `${a.src}:${a.sizes || ''}:${a.type || ''}`)
        .join('|'),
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
        artwork: effectiveArtwork,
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
      if (
        !refs.current.active ||
        (!refs.current.currentTrack && !refs.current.adState?.active)
      ) {
        navigator.mediaSession.playbackState = 'none';
      } else if (refs.current.adState?.active) {
        navigator.mediaSession.playbackState =
          explicitState ?? (refs.current.adState.isPlaying ? 'playing' : 'paused');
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
    const ad = refs.current.adState;
    if (ad?.active) {
      const adDur = Number.isFinite(ad.durationSec) && ad.durationSec > 0 ? ad.durationSec : 0;
      if (!refs.current.active || adDur <= 0) {
        try {
          navigator.mediaSession.setPositionState();
        } catch {
          // Ignore
        }
        return;
      }
      const adPosState = computeValidPositionState({
        duration: adDur,
        currentTime: explicitPositionSec ?? ad.progressSec,
        playbackRate: 1,
        isPlaying: explicitIsPlaying ?? ad.isPlaying,
      });
      if (adPosState) {
        try {
          navigator.mediaSession.setPositionState(adPosState);
        } catch {
          // Ignore
        }
      }
      return;
    }

    const { effectiveDuration } = getMediaSessionCapabilities({
      track,
      playbackMode: refs.current.playbackMode,
      duration: refs.current.duration,
      spotifyDisallows: refs.current.spotifyDisallows,
    });

    if (!refs.current.active || !track || effectiveDuration <= 0) {
      if (force) {
        lastPositionPushRef.current = {
          atMs: 0,
          pos: -1,
          dur: -1,
          rate: 1,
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
      playbackRate: refs.current.playbackRate,
      isPlaying: explicitIsPlaying ?? refs.current.isPlaying,
    });

    if (!posState) {
      return;
    }

    const nowMs = Date.now();
    const prev = lastPositionPushRef.current;
    const isSameTrack = prev.trackId === track.id;
    const durChanged = Math.abs(posState.duration - prev.dur) > 0.25;
    const rateChanged = Math.abs(posState.playbackRate - prev.rate) > 0.01;
    const jumpDetected =
      isSameTrack && Math.abs(posState.position - prev.pos) > 1.25;

    if (
      !force &&
      isSameTrack &&
      !durChanged &&
      !rateChanged &&
      !jumpDetected &&
      nowMs - prev.atMs < 950
    ) {
      return;
    }

    lastPositionPushRef.current = {
      atMs: nowMs,
      pos: posState.position,
      dur: posState.duration,
      rate: posState.playbackRate,
      trackId: track.id,
    };

    try {
      navigator.mediaSession.setPositionState(posState);
    } catch {
      // Ignore browser-specific setPositionState exceptions
    }
  };

  const syncActionHandlersNow = (force = true) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    const track = refs.current.currentTrack;
    const ad = refs.current.adState;

    if (!refs.current.active || (!track && !ad?.active)) {
      if (!force && lastActionSignatureRef.current === 'inactive') {
        return;
      }
      lastActionSignatureRef.current = 'inactive';
      for (const action of ALL_MEDIA_ACTIONS) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
      return;
    }

    const caps = ad?.active
      ? {
          canSeek: false,
          effectiveDuration: ad.durationSec || 0,
          supportsPlayPause: Boolean(ad.canPause),
          supportsPrevNext: false,
          supportsPlay: Boolean(ad.canPause),
          supportsPause: Boolean(ad.canPause),
          supportsPrev: false,
          supportsNext: false,
          seekBackwardSec: 10,
          seekForwardSec: 10,
        }
      : getMediaSessionCapabilities({
          track,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
          spotifyDisallows: refs.current.spotifyDisallows,
        });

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

    const allowPlay = caps.supportsPlay ?? caps.supportsPlayPause;
    const allowPause = caps.supportsPause ?? caps.supportsPlayPause;
    const allowPrev = caps.supportsPrev ?? caps.supportsPrevNext;
    const allowNext = caps.supportsNext ?? caps.supportsPrevNext;

    const actionSig = [
      refs.current.playbackMode,
      ad?.active ? `ad:${ad.canPause}` : 'track',
      allowPlay ? '1' : '0',
      allowPause ? '1' : '0',
      allowPrev ? '1' : '0',
      allowNext ? '1' : '0',
      caps.canSeek ? '1' : '0',
    ].join('|');

    if (!force && lastActionSignatureRef.current === actionSig) {
      return;
    }
    lastActionSignatureRef.current = actionSig;

    if (allowPlay) {
      setHandler('play', () => {
        if (!allowBurst('play', 140)) return;
        refs.current.onPlay();
        syncPlaybackStateNow('playing');
        syncPositionStateNow(true, undefined, true);
      });
    } else {
      setHandler('play', null);
    }

    if (allowPause) {
      setHandler('pause', () => {
        if (!allowBurst('pause', 140)) return;
        refs.current.onPause();
        syncPlaybackStateNow('paused');
        syncPositionStateNow(true, undefined, false);
      });
    } else {
      setHandler('pause', null);
    }

    if (allowPrev) {
      setHandler('previoustrack', () => {
        if (!allowBurst('prev', 180)) return;
        refs.current.onPrevTrack();
      });
    } else {
      setHandler('previoustrack', null);
    }

    if (allowNext) {
      setHandler('nexttrack', () => {
        if (!allowBurst('next', 180)) return;
        refs.current.onNextTrack();
      });
    } else {
      setHandler('nexttrack', null);
    }

    if (caps.canSeek) {
      setHandler('seekbackward', (details) => {
        if (!allowBurst('seek', 80)) return;
        const latestCaps = getMediaSessionCapabilities({
          track: refs.current.currentTrack,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
          spotifyDisallows: refs.current.spotifyDisallows,
        });
        const offset =
          typeof details?.seekOffset === 'number' &&
          Number.isFinite(details.seekOffset) &&
          details.seekOffset > 0
            ? details.seekOffset
            : latestCaps.seekBackwardSec;
        const nextPos = Math.max(0, refs.current.getCurrentTime() - offset);
        refs.current.onSeek(nextPos);
        syncPositionStateNow(true, nextPos);
      });

      setHandler('seekforward', (details) => {
        if (!allowBurst('seek', 80)) return;
        const latestCaps = getMediaSessionCapabilities({
          track: refs.current.currentTrack,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
          spotifyDisallows: refs.current.spotifyDisallows,
        });
        const offset =
          typeof details?.seekOffset === 'number' &&
          Number.isFinite(details.seekOffset) &&
          details.seekOffset > 0
            ? details.seekOffset
            : latestCaps.seekForwardSec;
        const rawNext = refs.current.getCurrentTime() + offset;
        const nextPos =
          latestCaps.effectiveDuration > 0
            ? Math.min(latestCaps.effectiveDuration, rawNext)
            : rawNext;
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
        const latestCaps = getMediaSessionCapabilities({
          track: refs.current.currentTrack,
          playbackMode: refs.current.playbackMode,
          duration: refs.current.duration,
          spotifyDisallows: refs.current.spotifyDisallows,
        });
        const clamped =
          latestCaps.effectiveDuration > 0
            ? Math.max(0, Math.min(latestCaps.effectiveDuration, details.seekTime))
            : Math.max(0, details.seekTime);
        refs.current.onSeek(clamped);
        syncPositionStateNow(true, clamped);
      });
    } else {
      setHandler('seekbackward', null);
      setHandler('seekforward', null);
      setHandler('seekto', null);
    }
  };

  const {
    canSeek: canSeekCurrentTrack,
    supportsPlayPause: canPlayPauseCurrentTrack,
    supportsPrevNext: canPrevNextCurrentTrack,
  } = getMediaSessionCapabilities({
    track: currentTrack,
    playbackMode,
    duration,
    spotifyDisallows,
  });

  // Keep system media action handlers registered WITHOUT wiping them to null between seeks/metadata ticks
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    syncActionHandlersNow(false);
    if (!active || (!currentTrack && !adState?.active)) {
      syncMetadataNow(true);
      syncPlaybackStateNow('none');
      syncPositionStateNow(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    currentTrack?.id,
    adState?.active,
    adState?.canPause,
    playbackMode,
    canSeekCurrentTrack,
    canPlayPauseCurrentTrack,
    canPrevNextCurrentTrack,
    spotifyDisallows?.pausing,
    spotifyDisallows?.resuming,
    spotifyDisallows?.seeking,
    spotifyDisallows?.skippingNext,
    spotifyDisallows?.skippingPrev,
    mediaSyncTick,
  ]);

  // Clear handlers and metadata only when the hook unmounts completely
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.title = DEFAULT_VYBE_PAGE_TITLE;
      }
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
        return;
      }
      for (const action of ALL_MEDIA_ACTIONS) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // Ignore
      }
    };
  }, []);

  const currentTrackArtistsKey = currentTrack?.artists
    ?.map((a) => a.name)
    .join(',') || '';
  const currentTrackFeaturedKey = currentTrack?.featuredArtists?.join(',') || '';

  // Keep metadata & action handlers synchronized with the active track & re-assert across delayed
  // checkpoints because Spotify Web Playback SDK and YouTube IFrame attach/reset internal media
  // elements asynchronously after DRM/embed initialization finishes.
  useEffect(() => {
    syncMetadataNow(true);
    syncActionHandlersNow(false);
    if (!active || (!currentTrack && !adState?.active)) return;

    const checkpointsMs =
      playbackMode === 'sdk' || playbackMode === 'podcast-youtube'
        ? [80, 420, 1200, 2400, 4200]
        : [80, 420];
    const timers = checkpointsMs.map((delay) =>
      window.setTimeout(() => {
        syncMetadataNow(true);
        syncActionHandlersNow();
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
    currentTrack?.sourceType,
    currentTrack?.title,
    currentTrack?.artistName,
    currentTrackArtistsKey,
    currentTrackFeaturedKey,
    currentTrack?.albumTitle,
    currentTrack?.podcastTitle,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
    currentTrack?.duration,
    currentTrack?.metadataStatus,
    currentTrack?.isPlayable,
    fallbackArtwork,
    adState?.active,
    adState?.label,
    adState?.canPause,
    playbackMode,
    mediaSyncTick,
  ]);

  // Resolve verified multi-resolution (96x96..512x512) artwork variants asynchronously so Windows SMTC
  // and desktop browsers receive exact pixel dimensions and self-contained images without stale bleed.
  useEffect(() => {
    if (!active || adState?.active || !currentTrack) {
      artworkRequestSeqRef.current += 1;
      resolvedArtworkRef.current = null;
      return;
    }

    const payload = buildMediaMetadataPayload(
      currentTrack,
      undefined,
      fallbackArtwork
    );
    if (!payload || payload.artwork.length === 0) {
      artworkRequestSeqRef.current += 1;
      resolvedArtworkRef.current = null;
      return;
    }

    const targetTrackId = currentTrack.id;
    const sourceKey = payload.artwork.map((a) => a.src).join('|');
    if (
      resolvedArtworkRef.current &&
      resolvedArtworkRef.current.trackId === targetTrackId &&
      resolvedArtworkRef.current.sourceKey === sourceKey &&
      resolvedArtworkRef.current.entries.length > 0
    ) {
      return;
    }

    const controller = new AbortController();
    const mySeq = ++artworkRequestSeqRef.current;

    void generateSizedArtworkVariants(payload.artwork, {
      signal: controller.signal,
    })
      .then((variants) => {
        if (controller.signal.aborted || artworkRequestSeqRef.current !== mySeq) {
          return;
        }
        const latestTrack = refs.current.currentTrack;
        if (
          !refs.current.active ||
          refs.current.adState?.active ||
          !latestTrack ||
          latestTrack.id !== targetTrackId
        ) {
          return;
        }
        const latestPayload = buildMediaMetadataPayload(
          latestTrack,
          undefined,
          refs.current.fallbackArtwork
        );
        const latestSourceKey =
          latestPayload?.artwork.map((a) => a.src).join('|') || '';
        if (!latestPayload || latestSourceKey !== sourceKey) {
          return;
        }
        if (variants.length > 0) {
          const merged = mergeGeneratedArtworkEntries(
            latestPayload.artwork,
            variants,
            shouldPreferGeneratedArtworkFirst(latestPayload.artwork)
          );
          resolvedArtworkRef.current = {
            trackId: targetTrackId,
            sourceKey,
            entries: merged,
          };
          syncMetadataNow(true);
        } else {
          resolvedArtworkRef.current = null;
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && artworkRequestSeqRef.current === mySeq) {
          resolvedArtworkRef.current = null;
        }
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    currentTrack?.id,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
    fallbackArtwork,
    adState?.active,
    mediaSyncTick,
  ]);

  // Keep playbackState & position snapshot synchronized on play/pause/duration/rate/provider transitions
  useEffect(() => {
    syncMetadataNow(false);
    syncPlaybackStateNow();
    syncPositionStateNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    isPlaying,
    duration,
    playbackRate,
    playbackMode,
    mediaSyncTick,
    currentTrack?.id,
    adState?.active,
    adState?.isPlaying,
    adState?.durationSec,
    adState?.progressSec,
  ]);

  // Throttled live position updates from real player timing events
  useEffect(() => {
    if (!active || (!currentTrack && !adState?.active)) return;
    return subscribePlaybackTiming(() => {
      syncPositionStateNow(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, currentTrack?.id, adState?.active, subscribePlaybackTiming]);

  // Re-assert top-frame Media Session metadata/handlers if Spotify Web Playback SDK inserts or reloads
  // its hidden cross-origin DRM iframe (sdk.scdn.co) after playback begins.
  useEffect(() => {
    if (
      !active ||
      playbackMode !== 'sdk' ||
      typeof document === 'undefined' ||
      typeof MutationObserver === 'undefined'
    ) {
      return;
    }

    const attachedIframes = new Set<HTMLIFrameElement>();
    const onIframeLoad = () => {
      if (!refs.current.currentTrack && !refs.current.adState?.active) return;
      syncMetadataNow(true);
      syncActionHandlersNow();
      syncPlaybackStateNow();
      syncPositionStateNow(true);
    };

    const inspectNode = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      const frames: HTMLIFrameElement[] = [];
      if (node.tagName === 'IFRAME') {
        frames.push(node as HTMLIFrameElement);
      } else if (node.querySelectorAll) {
        frames.push(...Array.from(node.querySelectorAll<HTMLIFrameElement>('iframe')));
      }
      for (const frame of frames) {
        const src = frame.getAttribute('src') || frame.src || '';
        if (!/sdk\.scdn\.co/i.test(src) || attachedIframes.has(frame)) continue;
        attachedIframes.add(frame);
        frame.addEventListener('load', onIframeLoad);
        onIframeLoad();
      }
    };

    if (document.body) {
      inspectNode(document.body);
    }

    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const added of Array.from(m.addedNodes)) {
          inspectNode(added);
        }
      }
    });

    if (document.body) {
      mo.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      mo.disconnect();
      for (const frame of attachedIframes) {
        frame.removeEventListener('load', onIframeLoad);
      }
      attachedIframes.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, playbackMode, currentTrack?.id]);

  // Re-assert metadata, handlers, playback state, and position when returning from background/lock screen
  // or immediately when any HTML5 <audio>/<video> element binds hardware audio focus on Android/iOS.
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    const handleReconcile = () => {
      if (document.visibilityState === 'visible') {
        syncMetadataNow(true);
        syncActionHandlersNow();
        syncPlaybackStateNow();
        syncPositionStateNow(true);
      }
    };
    const handleMediaElementFocus = () => {
      if (!refs.current.currentTrack && !refs.current.adState?.active) return;
      syncMetadataNow(true);
      syncActionHandlersNow();
      syncPlaybackStateNow();
      syncPositionStateNow(true);
    };
    document.addEventListener('visibilitychange', handleReconcile);
    document.addEventListener('playing', handleMediaElementFocus, true);
    document.addEventListener('loadedmetadata', handleMediaElementFocus, true);
    window.addEventListener('focus', handleReconcile);
    return () => {
      document.removeEventListener('visibilitychange', handleReconcile);
      document.removeEventListener('playing', handleMediaElementFocus, true);
      document.removeEventListener('loadedmetadata', handleMediaElementFocus, true);
      window.removeEventListener('focus', handleReconcile);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
