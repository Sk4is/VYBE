import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useVybe } from './VybeContext';
import type { Track } from '../types/music';
import {
  advancePreviewPlaybackTimer,
  clampPreviewSeekTarget,
  clampQuickPreviewDurationSec,
  computeQuickPreviewStart,
  normalizeQuickPreviewStartMode,
  type MainPlaybackSnapshot,
  type QuickPreviewCapability,
  type QuickPreviewStartReason,
  type QuickPreviewStatus,
} from '../utils/quickPreviewLogic';

export interface QuickPreviewControllerApi {
  activeKey: string | null;
  activeTrack: Track | null;
  status: QuickPreviewStatus;
  capability: QuickPreviewCapability | null;
  startReason: QuickPreviewStartReason;
  positionSec: number;
  elapsedMs: number;
  windowDurationMs: number;
  remainingMs: number;
  errorMessage: string | null;
  youtubeVideoId: string | null;
  youtubeStartSec: number;
  isRowActive: (key: string) => boolean;
  isRowExpanded: (key: string) => boolean;
  isRowPlaying: (key: string) => boolean;
  togglePreview: (key: string, track: Track) => void;
  pausePreview: () => void;
  resumePreview: () => void;
  closePreview: (restoreMain?: boolean) => void;
  cleanupScope: (scopePrefix: string) => void;
  seekPreview: (targetSec: number) => void;
  setSeekingVisual: (seeking: boolean, previewSec?: number) => void;
  // Callbacks used by embedded YouTube quick preview player
  reportYoutubeReady: (durationSec: number) => void;
  reportYoutubeState: (
    playing: boolean,
    buffering: boolean,
    currentSec: number,
    durationSec?: number
  ) => void;
  reportYoutubeError: (msg?: string) => void;
  registerYoutubeActions: (
    actions: {
      play: () => void;
      pause: () => void;
      seekTo: (sec: number) => void;
    } | null
  ) => void;
}

const QuickPreviewContext = createContext<QuickPreviewControllerApi | null>(null);

export function QuickPreviewProvider({ children }: { children: React.ReactNode }) {
  const {
    user,
    settings,
    getTrackById,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    quickPreviewBridge,
  } = useVybe();

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [status, setStatus] = useState<QuickPreviewStatus>('idle');
  const [capability, setCapability] = useState<QuickPreviewCapability | null>(null);
  const [startReason, setStartReason] =
    useState<QuickPreviewStartReason>('unavailable');
  const [positionSec, setPositionSec] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [windowDurationMs, setWindowDurationMs] = useState<number>(20_000);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [youtubeStartSec, setYoutubeStartSec] = useState<number>(0);

  const activeKeyRef = useRef<string | null>(null);
  activeKeyRef.current = activeKey;
  const statusRef = useRef<QuickPreviewStatus>('idle');
  statusRef.current = status;
  const capabilityRef = useRef<QuickPreviewCapability | null>(null);
  capabilityRef.current = capability;
  const elapsedMsRef = useRef<number>(0);
  elapsedMsRef.current = elapsedMs;
  const windowDurationMsRef = useRef<number>(20_000);
  windowDurationMsRef.current = windowDurationMs;

  const requestSeqRef = useRef<number>(0);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekSecRef = useRef<number | null>(null);
  const isAudioBufferingRef = useRef<boolean>(false);
  const isSeekingDragRef = useRef<boolean>(false);
  const wasPlayingBeforeDragRef = useRef<boolean>(false);
  const lastTickWallMsRef = useRef<number>(0);

  // Strictly isolated main-session pause/restore snapshot & race cancellation refs
  const mainSessionSnapshotRef = useRef<MainPlaybackSnapshot | null>(null);
  const mainPausePromiseRef = useRef<Promise<MainPlaybackSnapshot> | null>(null);
  const pendingRestoreOnCancelRef = useRef<boolean>(true);
  const ytActionsRef = useRef<{
    play: () => void;
    pause: () => void;
    seekTo: (sec: number) => void;
  } | null>(null);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  const configuredWindowSec = clampQuickPreviewDurationSec(
    settings.quickPreviewDurationSec
  );
  const configuredStartMode = normalizeQuickPreviewStartMode(
    settings.quickPreviewStartMode
  );

  // Sync preview audio volume smoothly with master volume
  useEffect(() => {
    const audio = previewAudioRef.current;
    if (audio) {
      const gain = quickPreviewBridge.getMasterVolumeGain();
      audio.volume = gain;
      audio.muted = gain <= 0;
    }
  }, [settings.volume, quickPreviewBridge]);

  const stopPreviewMediaOnly = useCallback(() => {
    if (resolveAbortRef.current) {
      resolveAbortRef.current.abort();
      resolveAbortRef.current = null;
    }
    pendingSeekSecRef.current = null;
    isAudioBufferingRef.current = false;
    isSeekingDragRef.current = false;

    const audio = previewAudioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore cleanup errors
      }
    }

    if (ytActionsRef.current) {
      try {
        ytActionsRef.current.pause();
      } catch {
        // Ignore
      }
      ytActionsRef.current = null;
    }
  }, []);

  const releaseMainSnapshot = useCallback(
    (restoreMain: boolean) => {
      pendingRestoreOnCancelRef.current = restoreMain;
      const snap = mainSessionSnapshotRef.current;
      mainSessionSnapshotRef.current = null;
      quickPreviewBridge.setQuickPreviewActive(false);

      if (restoreMain && snap && snap.wasPlaying && snap.pausedForPreview) {
        void quickPreviewBridge.restoreMainFromPreview(snap);
      }
    },
    [quickPreviewBridge]
  );

  const ensureMainPausedForPreview = useCallback(
    async (seq: number): Promise<boolean> => {
      quickPreviewBridge.setQuickPreviewActive(true);
      pendingRestoreOnCancelRef.current = true;

      // Preserve the original Song A snapshot cleanly across preview switches (Test C)
      if (mainSessionSnapshotRef.current) {
        return requestSeqRef.current === seq;
      }

      let pausePromise = mainPausePromiseRef.current;
      if (!pausePromise) {
        pausePromise = quickPreviewBridge.pauseMainForPreview();
        mainPausePromiseRef.current = pausePromise;
      }

      const snap = await pausePromise;
      if (mainPausePromiseRef.current === pausePromise) {
        mainPausePromiseRef.current = null;
      }

      // Preview session closed or interrupted while async pause was in flight
      if (!activeKeyRef.current) {
        quickPreviewBridge.setQuickPreviewActive(false);
        if (pendingRestoreOnCancelRef.current && snap.wasPlaying && snap.pausedForPreview) {
          void quickPreviewBridge.restoreMainFromPreview(snap);
        }
        return false;
      }

      if (!mainSessionSnapshotRef.current) {
        mainSessionSnapshotRef.current = snap;
      }

      return requestSeqRef.current === seq;
    },
    [quickPreviewBridge]
  );

  const closePreview = useCallback(
    (restoreMain = true) => {
      requestSeqRef.current += 1;
      activeKeyRef.current = null;
      stopPreviewMediaOnly();
      setActiveKey(null);
      setActiveTrack(null);
      setStatus('idle');
      setCapability(null);
      setStartReason('unavailable');
      setPositionSec(0);
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setErrorMessage(null);
      setYoutubeVideoId(null);
      setYoutubeStartSec(0);
      releaseMainSnapshot(restoreMain);
    },
    [releaseMainSnapshot, stopPreviewMediaOnly]
  );

  const cleanupScope = useCallback(
    (scopePrefix: string) => {
      if (activeKeyRef.current && activeKeyRef.current.startsWith(scopePrefix)) {
        closePreview(true);
      }
    },
    [closePreview]
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      stopPreviewMediaOnly();
      releaseMainSnapshot(false);
    };
  }, [releaseMainSnapshot, stopPreviewMediaOnly]);

  // Account switch / logout: close preview WITHOUT auto-resuming previous user's playback
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (prevUserIdRef.current !== nextUserId) {
      prevUserIdRef.current = nextUserId;
      if (activeKeyRef.current) {
        closePreview(false);
      }
    }
  }, [user?.id, closePreview]);

  // Navigating away from Rankings or switching view/album: close preview & restore main playback
  useEffect(() => {
    if (activeKeyRef.current) {
      closePreview(true);
    }
  }, [
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    closePreview,
  ]);

  // Stop active quick preview immediately if user initiates normal main playback (Test D)
  useEffect(() => {
    const onMainStarted = () => {
      if (activeKeyRef.current || mainSessionSnapshotRef.current || mainPausePromiseRef.current) {
        closePreview(false);
      }
    };
    window.addEventListener('vybe:main-playback-started', onMainStarted);
    return () => {
      window.removeEventListener('vybe:main-playback-started', onMainStarted);
    };
  }, [closePreview]);

  // Ensure isolated HTML5 Audio element exists & wire playback events cleanly
  const ensurePreviewAudio = useCallback((): HTMLAudioElement => {
    if (previewAudioRef.current) return previewAudioRef.current;
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    const gain = quickPreviewBridge.getMasterVolumeGain();
    el.volume = gain;
    el.muted = gain <= 0;

    el.addEventListener('loadedmetadata', () => {
      const cap = capabilityRef.current;
      if (!cap || (cap.sourceKind !== 'local-audio' && cap.sourceKind !== 'spotify-preview')) {
        return;
      }
      const realDur =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      if (realDur > 0) {
        if (cap.sourceKind === 'local-audio') {
          setCapability((prev) =>
            prev ? { ...prev, trackDurationSec: realDur, clipDurationSec: realDur } : prev
          );
        } else {
          setCapability((prev) =>
            prev ? { ...prev, clipDurationSec: realDur } : prev
          );
        }
      }
      if (pendingSeekSecRef.current !== null) {
        const target =
          realDur > 0
            ? Math.max(0, Math.min(pendingSeekSecRef.current, Math.max(0, realDur - 0.5)))
            : Math.max(0, pendingSeekSecRef.current);
        pendingSeekSecRef.current = null;
        try {
          el.currentTime = target;
          setPositionSec(target);
        } catch {
          // Ignore seek before buffer ready
        }
      }
    });

    el.addEventListener('waiting', () => {
      isAudioBufferingRef.current = true;
    });
    el.addEventListener('playing', () => {
      isAudioBufferingRef.current = false;
      lastTickWallMsRef.current = performance.now();
      if (!isSeekingDragRef.current) {
        setStatus('playing');
      }
    });
    el.addEventListener('pause', () => {
      if (statusRef.current === 'playing' && !isSeekingDragRef.current) {
        setStatus('paused');
      }
    });
    el.addEventListener('timeupdate', () => {
      if (isSeekingDragRef.current) return;
      const cap = capabilityRef.current;
      if (!cap || (cap.sourceKind !== 'local-audio' && cap.sourceKind !== 'spotify-preview')) {
        return;
      }
      setPositionSec(el.currentTime || 0);
    });
    el.addEventListener('ended', () => {
      closePreview(true);
    });
    el.addEventListener('error', () => {
      if (!activeKeyRef.current) return;
      const cap = capabilityRef.current;
      if (!cap || (cap.sourceKind !== 'local-audio' && cap.sourceKind !== 'spotify-preview')) {
        return;
      }
      isAudioBufferingRef.current = false;
      setStatus('error');
      setErrorMessage('Audio unavailable');
      // Never leave main playback stuck paused if isolated preview fails (Test G)
      releaseMainSnapshot(true);
    });

    previewAudioRef.current = el;
    return el;
  }, [closePreview, quickPreviewBridge, releaseMainSnapshot]);

  // Real playback countdown clock: only advances when actively playing & NOT buffering/paused/seeking
  useEffect(() => {
    if (status !== 'playing') return;
    lastTickWallMsRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const deltaMs = now - lastTickWallMsRef.current;
      lastTickWallMsRef.current = now;

      if (isAudioBufferingRef.current || isSeekingDragRef.current) {
        return;
      }

      const step = advancePreviewPlaybackTimer({
        status: statusRef.current,
        elapsedMs: elapsedMsRef.current,
        deltaMs,
        maxDurationMs: windowDurationMsRef.current,
      });
      elapsedMsRef.current = step.elapsedMs;
      setElapsedMs(step.elapsedMs);

      if (step.completed) {
        closePreview(true);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [status, closePreview]);

  const startLocalAudioPreview = useCallback(
    async (seq: number, track: Track, url: string) => {
      const pausedOk = await ensureMainPausedForPreview(seq);
      if (!pausedOk || requestSeqRef.current !== seq) return;

      const plan = computeQuickPreviewStart({
        durationSec: track.duration || 0,
        previewDurationSec: configuredWindowSec,
        officialHighlightStartSec: track.highlightStartSec ?? null,
        startMode: configuredStartMode,
        supportsFullSeek: true,
        isFixedExcerpt: false,
        hasAuthorizedSource: true,
      });

      const cap: QuickPreviewCapability = {
        sourceKind: 'local-audio',
        supportsFullSeek: true,
        supportsSeekInClip: true,
        isIsolated: true,
        isFixedExcerpt: false,
        trackDurationSec: track.duration || 0,
        clipDurationSec: track.duration || 0,
      };

      setCapability(cap);
      setStartReason(plan.reason);
      const maxMs = plan.windowDurationSec * 1000;
      setWindowDurationMs(maxMs);
      windowDurationMsRef.current = maxMs;
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setPositionSec(plan.startSec);

      const audio = ensurePreviewAudio();
      const gain = quickPreviewBridge.getMasterVolumeGain();
      audio.volume = gain;
      audio.muted = gain <= 0;
      pendingSeekSecRef.current = plan.startSec;
      isAudioBufferingRef.current = true;
      audio.src = url;
      audio.load();

      try {
        await audio.play();
        if (requestSeqRef.current !== seq) {
          audio.pause();
          return;
        }
        lastTickWallMsRef.current = performance.now();
        setStatus('playing');
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        isAudioBufferingRef.current = false;
        setStatus('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to play local preview.'
        );
        releaseMainSnapshot(true);
      }
    },
    [
      configuredStartMode,
      configuredWindowSec,
      ensureMainPausedForPreview,
      ensurePreviewAudio,
      quickPreviewBridge,
      releaseMainSnapshot,
    ]
  );

  const startFixedClipPreview = useCallback(
    async (seq: number, track: Track, previewUrl: string) => {
      const pausedOk = await ensureMainPausedForPreview(seq);
      if (!pausedOk || requestSeqRef.current !== seq) return;

      const plan = computeQuickPreviewStart({
        durationSec: 30,
        previewDurationSec: configuredWindowSec,
        officialHighlightStartSec: null,
        startMode: 'start',
        supportsFullSeek: false,
        isFixedExcerpt: true,
        hasAuthorizedSource: true,
      });

      const cap: QuickPreviewCapability = {
        sourceKind: 'spotify-preview',
        supportsFullSeek: false,
        supportsSeekInClip: true,
        isIsolated: true,
        isFixedExcerpt: true,
        trackDurationSec: track.duration || 30,
        clipDurationSec: 30,
      };

      setCapability(cap);
      setStartReason('fixed-preview');
      const maxMs = plan.windowDurationSec * 1000;
      setWindowDurationMs(maxMs);
      windowDurationMsRef.current = maxMs;
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setPositionSec(0);

      const audio = ensurePreviewAudio();
      const gain = quickPreviewBridge.getMasterVolumeGain();
      audio.volume = gain;
      audio.muted = gain <= 0;
      pendingSeekSecRef.current = 0;
      isAudioBufferingRef.current = true;
      audio.src = previewUrl;
      audio.load();

      try {
        await audio.play();
        if (requestSeqRef.current !== seq) {
          audio.pause();
          return;
        }
        lastTickWallMsRef.current = performance.now();
        setStatus('playing');
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        isAudioBufferingRef.current = false;
        setStatus('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to play preview clip.'
        );
        releaseMainSnapshot(true);
      }
    },
    [
      configuredWindowSec,
      ensureMainPausedForPreview,
      ensurePreviewAudio,
      quickPreviewBridge,
      releaseMainSnapshot,
    ]
  );

  const beginQuickPreview = useCallback(
    async (key: string, inputTrack: Track) => {
      const seq = ++requestSeqRef.current;
      stopPreviewMediaOnly();

      const storeMatch = getTrackById(inputTrack.id);
      const resolvedTrack: Track = storeMatch
        ? {
            ...inputTrack,
            ...storeMatch,
            audioUrl: inputTrack.audioUrl || storeMatch.audioUrl,
            previewUrl: inputTrack.previewUrl || storeMatch.previewUrl,
            highlightStartSec:
              inputTrack.highlightStartSec ?? storeMatch.highlightStartSec ?? null,
            duration: inputTrack.duration || storeMatch.duration || 0,
          }
        : inputTrack;

      activeKeyRef.current = key;
      setActiveKey(key);
      setActiveTrack(resolvedTrack);
      setStatus('loading');
      setCapability(null);
      setStartReason('unavailable');
      setPositionSec(0);
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setWindowDurationMs(configuredWindowSec * 1000);
      windowDurationMsRef.current = configuredWindowSec * 1000;
      setErrorMessage(null);
      setYoutubeVideoId(null);
      setYoutubeStartSec(0);

      // 1. Local MP3 / Local audio (strictly isolated HTML5 Audio + full seek + midpoint)
      if (resolvedTrack.sourceType === 'local' && resolvedTrack.audioUrl) {
        await startLocalAudioPreview(seq, resolvedTrack, resolvedTrack.audioUrl);
        return;
      }

      // 2. Existing fixed authorized previewUrl (isolated HTML5 Audio)
      // Main Spotify SDK playback is never repurposed for previews so Song A,
      // its playback position, artwork, queue, and Replay session stay untouched.
      if (resolvedTrack.previewUrl) {
        await startFixedClipPreview(seq, resolvedTrack, resolvedTrack.previewUrl);
        return;
      }

      // 3. Resolve an isolated preview source via backend (fresh Spotify preview_url, YouTube embed, or iTunes audio preview)
      const ctrl = new AbortController();
      resolveAbortRef.current = ctrl;
      try {
        const qs = new URLSearchParams();
        if (resolvedTrack.spotifyId) qs.set('spotifyId', resolvedTrack.spotifyId);
        if (resolvedTrack.title) qs.set('title', resolvedTrack.title);
        if (resolvedTrack.artistName) qs.set('artist', resolvedTrack.artistName);
        if (resolvedTrack.duration > 0) {
          qs.set('durationSec', String(Math.round(resolvedTrack.duration)));
        }
        const resp = await fetch(`/api/music/preview-resolve?${qs.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (requestSeqRef.current !== seq) return;

        if (resp.ok) {
          const data = (await resp.json()) as {
            previewUrl?: string | null;
            youtubeVideoId?: string | null;
            youtubeDurationSec?: number;
            durationSec?: number;
          };

          if (data.previewUrl) {
            await startFixedClipPreview(seq, resolvedTrack, data.previewUrl);
            return;
          }

          if (data.youtubeVideoId) {
            const pausedOk = await ensureMainPausedForPreview(seq);
            if (!pausedOk || requestSeqRef.current !== seq) return;

            const effDur =
              (data.youtubeDurationSec && data.youtubeDurationSec > 0
                ? data.youtubeDurationSec
                : data.durationSec || resolvedTrack.duration) || 180;
            const plan = computeQuickPreviewStart({
              durationSec: effDur,
              previewDurationSec: configuredWindowSec,
              officialHighlightStartSec: resolvedTrack.highlightStartSec ?? null,
              startMode: configuredStartMode,
              supportsFullSeek: true,
              isFixedExcerpt: false,
              hasAuthorizedSource: true,
            });
            const cap: QuickPreviewCapability = {
              sourceKind: 'youtube-embed',
              supportsFullSeek: true,
              supportsSeekInClip: true,
              isIsolated: true,
              isFixedExcerpt: false,
              trackDurationSec: effDur,
              clipDurationSec: effDur,
            };

            setCapability(cap);
            setStartReason(plan.reason);
            const maxMs = plan.windowDurationSec * 1000;
            setWindowDurationMs(maxMs);
            windowDurationMsRef.current = maxMs;
            setPositionSec(plan.startSec);
            setYoutubeStartSec(plan.startSec);
            setYoutubeVideoId(data.youtubeVideoId);
            isAudioBufferingRef.current = true;
            return;
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }

      if (requestSeqRef.current !== seq) return;
      setCapability({
        sourceKind: 'none',
        supportsFullSeek: false,
        supportsSeekInClip: false,
        isIsolated: true,
        isFixedExcerpt: false,
        trackDurationSec: resolvedTrack.duration || 0,
        clipDurationSec: 0,
      });
      setStartReason('unavailable');
      setStatus('unavailable');
      // If an earlier preview in the session had paused Song A before switching to this unavailable track, restore Song A
      if (mainSessionSnapshotRef.current) {
        releaseMainSnapshot(true);
      }
    },
    [
      configuredStartMode,
      configuredWindowSec,
      ensureMainPausedForPreview,
      getTrackById,
      releaseMainSnapshot,
      startFixedClipPreview,
      startLocalAudioPreview,
      stopPreviewMediaOnly,
    ]
  );

  const pausePreview = useCallback(() => {
    if (!activeKeyRef.current) return;
    const cap = capabilityRef.current;
    if (cap?.sourceKind === 'local-audio' || cap?.sourceKind === 'spotify-preview') {
      previewAudioRef.current?.pause();
    } else if (cap?.sourceKind === 'youtube-embed') {
      ytActionsRef.current?.pause();
    }
    setStatus('paused');
  }, []);

  const resumePreview = useCallback(() => {
    if (!activeKeyRef.current) return;
    const cap = capabilityRef.current;
    lastTickWallMsRef.current = performance.now();
    if (cap?.sourceKind === 'local-audio' || cap?.sourceKind === 'spotify-preview') {
      const audio = previewAudioRef.current;
      if (audio) {
        audio
          .play()
          .then(() => {
            lastTickWallMsRef.current = performance.now();
            setStatus('playing');
          })
          .catch(() => {
            setStatus('error');
            releaseMainSnapshot(true);
          });
      }
    } else if (cap?.sourceKind === 'youtube-embed') {
      ytActionsRef.current?.play();
      setStatus('playing');
    }
  }, [releaseMainSnapshot]);

  const togglePreview = useCallback(
    (key: string, track: Track) => {
      if (activeKeyRef.current === key) {
        if (statusRef.current === 'playing') {
          pausePreview();
          return;
        }
        if (statusRef.current === 'paused') {
          resumePreview();
          return;
        }
      }
      void beginQuickPreview(key, track);
    },
    [beginQuickPreview, pausePreview, resumePreview]
  );

  const seekPreview = useCallback((requestedSec: number) => {
    const cap = capabilityRef.current;
    if (!activeKeyRef.current || !cap) return;
    const target = clampPreviewSeekTarget(requestedSec, cap);
    if (target === null) return;

    const keepPlaying =
      wasPlayingBeforeDragRef.current || statusRef.current === 'playing';
    isSeekingDragRef.current = false;
    wasPlayingBeforeDragRef.current = false;
    setPositionSec(target);

    // Reset 20s preview window cleanly on full-track seek so user gets a full 20s from the sought point
    if (cap.supportsFullSeek) {
      elapsedMsRef.current = 0;
      setElapsedMs(0);
      lastTickWallMsRef.current = performance.now();
    }

    if (cap.sourceKind === 'local-audio' || cap.sourceKind === 'spotify-preview') {
      const audio = previewAudioRef.current;
      if (audio) {
        try {
          audio.currentTime = target;
        } catch {
          pendingSeekSecRef.current = target;
        }
        setStatus(keepPlaying ? 'playing' : 'paused');
      }
    } else if (cap.sourceKind === 'youtube-embed') {
      ytActionsRef.current?.seekTo(target);
      setStatus(keepPlaying ? 'playing' : 'paused');
    }
  }, []);

  const setSeekingVisual = useCallback((seeking: boolean, previewSec?: number) => {
    if (seeking) {
      if (!isSeekingDragRef.current) {
        wasPlayingBeforeDragRef.current = statusRef.current === 'playing';
      }
      isSeekingDragRef.current = true;
      if (typeof previewSec === 'number' && Number.isFinite(previewSec)) {
        setPositionSec(previewSec);
      }
      setStatus('seeking');
    } else {
      isSeekingDragRef.current = false;
      setStatus(wasPlayingBeforeDragRef.current ? 'playing' : 'paused');
    }
  }, []);

  const reportYoutubeReady = useCallback((durSec: number) => {
    if (durSec > 0) {
      setCapability((prev) =>
        prev && prev.sourceKind === 'youtube-embed'
          ? { ...prev, trackDurationSec: durSec, clipDurationSec: durSec }
          : prev
      );
    }
  }, []);

  const reportYoutubeState = useCallback(
    (playing: boolean, buffering: boolean, currentSec: number, durSec?: number) => {
      if (capabilityRef.current?.sourceKind !== 'youtube-embed') return;
      if (durSec && durSec > 0) {
        setCapability((prev) =>
          prev && prev.sourceKind === 'youtube-embed'
            ? { ...prev, trackDurationSec: durSec, clipDurationSec: durSec }
            : prev
        );
      }
      isAudioBufferingRef.current = buffering;
      if (!isSeekingDragRef.current) {
        setPositionSec(Math.max(0, currentSec));
        if (playing) {
          lastTickWallMsRef.current = performance.now();
          setStatus('playing');
        } else if (!buffering && statusRef.current === 'playing') {
          setStatus('paused');
        }
      }
    },
    []
  );

  const reportYoutubeError = useCallback(
    (msg?: string) => {
      if (capabilityRef.current?.sourceKind !== 'youtube-embed') return;
      isAudioBufferingRef.current = false;
      setStatus('unavailable');
      setErrorMessage(msg || null);
      releaseMainSnapshot(true);
    },
    [releaseMainSnapshot]
  );

  const registerYoutubeActions = useCallback(
    (
      actions: {
        play: () => void;
        pause: () => void;
        seekTo: (sec: number) => void;
      } | null
    ) => {
      ytActionsRef.current = actions;
    },
    []
  );

  const remainingMs = Math.max(0, windowDurationMs - elapsedMs);

  const api: QuickPreviewControllerApi = useMemo(
    () => ({
      activeKey,
      activeTrack,
      status,
      capability,
      startReason,
      positionSec,
      elapsedMs,
      windowDurationMs,
      remainingMs,
      errorMessage,
      youtubeVideoId,
      youtubeStartSec,
      isRowActive: (key: string) => activeKey === key,
      isRowExpanded: (key: string) =>
        activeKey === key && status !== 'idle' && status !== 'completed',
      isRowPlaying: (key: string) =>
        activeKey === key && (status === 'playing' || status === 'seeking'),
      togglePreview,
      pausePreview,
      resumePreview,
      closePreview,
      cleanupScope,
      seekPreview,
      setSeekingVisual,
      reportYoutubeReady,
      reportYoutubeState,
      reportYoutubeError,
      registerYoutubeActions,
    }),
    [
      activeKey,
      activeTrack,
      status,
      capability,
      startReason,
      positionSec,
      elapsedMs,
      windowDurationMs,
      remainingMs,
      errorMessage,
      youtubeVideoId,
      youtubeStartSec,
      togglePreview,
      pausePreview,
      resumePreview,
      closePreview,
      cleanupScope,
      seekPreview,
      setSeekingVisual,
      reportYoutubeReady,
      reportYoutubeState,
      reportYoutubeError,
      registerYoutubeActions,
    ]
  );

  return (
    <QuickPreviewContext.Provider value={api}>
      {children}
    </QuickPreviewContext.Provider>
  );
}

export function useQuickPreview(): QuickPreviewControllerApi {
  const ctx = useContext(QuickPreviewContext);
  if (!ctx) {
    throw new Error('useQuickPreview must be used within a QuickPreviewProvider');
  }
  return ctx;
}
