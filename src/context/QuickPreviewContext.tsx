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
import {
  classifySpotifyLimitation,
  createSecondaryPlaybackAdapter,
  findOwnedLocalTrackCandidate,
  SECONDARY_PROVIDER_CAPABILITY_MATRIX,
  toLegacyQuickPreviewCapability,
  type SecondaryLimitationCode,
  type SecondaryPlaybackAdapter,
  type SecondaryPlaybackAdapterCapabilities,
} from '../utils/secondaryPlaybackAdapters';

export interface QuickPreviewControllerApi {
  activeKey: string | null;
  activeTrack: Track | null;
  matchedLocalTrack: Track | null;
  playingSourceTrack: Track | null;
  status: QuickPreviewStatus;
  capability: QuickPreviewCapability | null;
  adapterCapabilities: SecondaryPlaybackAdapterCapabilities | null;
  limitationCode: SecondaryLimitationCode;
  isBuffering: boolean;
  startReason: QuickPreviewStartReason;
  positionSec: number;
  elapsedMs: number;
  windowDurationMs: number;
  remainingMs: number;
  errorMessage: string | null;
  isRowActive: (key: string) => boolean;
  isRowExpanded: (key: string) => boolean;
  isRowPlaying: (key: string) => boolean;
  togglePreview: (key: string, track: Track) => void;
  playMatchedLocalTrack: () => void;
  pausePreview: () => void;
  resumePreview: () => void;
  closePreview: (restoreMain?: boolean) => void;
  cleanupScope: (scopePrefix: string) => void;
  seekPreview: (targetSec: number) => void;
  setSeekingVisual: (seeking: boolean, previewSec?: number) => void;
}

const QuickPreviewContext = createContext<QuickPreviewControllerApi | null>(null);

export function QuickPreviewProvider({ children }: { children: React.ReactNode }) {
  const {
    user,
    settings,
    spotifyTier,
    localAudioTracks,
    getTrackById,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    quickPreviewBridge,
  } = useVybe();

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [matchedLocalTrack, setMatchedLocalTrack] = useState<Track | null>(null);
  const [playingSourceTrack, setPlayingSourceTrack] = useState<Track | null>(null);
  const [status, setStatus] = useState<QuickPreviewStatus>('idle');
  const [capability, setCapability] = useState<QuickPreviewCapability | null>(null);
  const [adapterCapabilities, setAdapterCapabilities] =
    useState<SecondaryPlaybackAdapterCapabilities | null>(null);
  const [limitationCode, setLimitationCode] =
    useState<SecondaryLimitationCode>('none');
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [startReason, setStartReason] =
    useState<QuickPreviewStartReason>('unavailable');
  const [positionSec, setPositionSec] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [windowDurationMs, setWindowDurationMs] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeKeyRef = useRef<string | null>(null);
  activeKeyRef.current = activeKey;
  const activeTrackRef = useRef<Track | null>(null);
  activeTrackRef.current = activeTrack;
  const matchedLocalTrackRef = useRef<Track | null>(null);
  matchedLocalTrackRef.current = matchedLocalTrack;
  const statusRef = useRef<QuickPreviewStatus>('idle');
  statusRef.current = status;
  const capabilityRef = useRef<QuickPreviewCapability | null>(null);
  capabilityRef.current = capability;
  const elapsedMsRef = useRef<number>(0);
  elapsedMsRef.current = elapsedMs;
  const windowDurationMsRef = useRef<number>(0);
  windowDurationMsRef.current = windowDurationMs;

  const requestSeqRef = useRef<number>(0);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const activeAdapterRef = useRef<SecondaryPlaybackAdapter | null>(null);
  const pendingSeekSecRef = useRef<number | null>(null);
  const isAudioBufferingRef = useRef<boolean>(false);
  const isSeekingDragRef = useRef<boolean>(false);
  const wasPlayingBeforeDragRef = useRef<boolean>(false);
  const lastTickWallMsRef = useRef<number>(0);

  // Strictly isolated main-session pause/restore snapshot & race cancellation refs.
  // Secondary playback NEVER mutates VybeContext queues or Replay history.
  const mainSessionSnapshotRef = useRef<MainPlaybackSnapshot | null>(null);
  const mainPausePromiseRef = useRef<Promise<MainPlaybackSnapshot> | null>(null);
  const pendingRestoreOnCancelRef = useRef<boolean>(true);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  const configuredWindowSec = clampQuickPreviewDurationSec(
    settings.quickPreviewDurationSec
  );
  const configuredStartMode = normalizeQuickPreviewStartMode(
    settings.quickPreviewStartMode
  );

  // Keep adapter volume synced with master volume
  useEffect(() => {
    const adapter = activeAdapterRef.current;
    if (adapter) {
      adapter.setVolume(quickPreviewBridge.getMasterVolumeGain());
    }
  }, [settings.volume, quickPreviewBridge]);

  const stopPreviewMediaOnly = useCallback(() => {
    if (resolveAbortRef.current) {
      resolveAbortRef.current.abort();
      resolveAbortRef.current = null;
    }
    pendingSeekSecRef.current = null;
    isAudioBufferingRef.current = false;
    setIsBuffering(false);
    isSeekingDragRef.current = false;

    const adapter = activeAdapterRef.current;
    if (adapter) {
      adapter.stop();
    }
  }, []);

  const disposeAdapter = useCallback(() => {
    if (activeAdapterRef.current) {
      activeAdapterRef.current.dispose();
      activeAdapterRef.current = null;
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

      // Preserve the original Song A snapshot across Song B -> Song C switches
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

      if (!activeKeyRef.current) {
        quickPreviewBridge.setQuickPreviewActive(false);
        if (
          pendingRestoreOnCancelRef.current &&
          snap.wasPlaying &&
          snap.pausedForPreview
        ) {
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
      disposeAdapter();
      setActiveKey(null);
      setActiveTrack(null);
      setMatchedLocalTrack(null);
      setPlayingSourceTrack(null);
      setStatus('idle');
      setCapability(null);
      setAdapterCapabilities(null);
      setLimitationCode('none');
      setIsBuffering(false);
      setStartReason('unavailable');
      setPositionSec(0);
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setWindowDurationMs(0);
      windowDurationMsRef.current = 0;
      setErrorMessage(null);
      releaseMainSnapshot(restoreMain);
    },
    [disposeAdapter, releaseMainSnapshot, stopPreviewMediaOnly]
  );

  const cleanupScope = useCallback(
    (scopePrefix: string) => {
      if (activeKeyRef.current && activeKeyRef.current.startsWith(scopePrefix)) {
        closePreview(true);
      }
    },
    [closePreview]
  );

  // Dispose adapter cleanly on unmount
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      stopPreviewMediaOnly();
      disposeAdapter();
      releaseMainSnapshot(false);
    };
  }, [disposeAdapter, releaseMainSnapshot, stopPreviewMediaOnly]);

  // Account switch / logout: close preview without resuming previous user's playback
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (prevUserIdRef.current !== nextUserId) {
      prevUserIdRef.current = nextUserId;
      if (activeKeyRef.current) {
        closePreview(false);
      }
    }
  }, [user?.id, closePreview]);

  // Navigating away from Rankings or changing view closes active secondary session & restores main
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

  // Initiating any main track playback preempts secondary playback cleanly without auto-restore
  useEffect(() => {
    const onMainStarted = () => {
      if (
        activeKeyRef.current ||
        mainSessionSnapshotRef.current ||
        mainPausePromiseRef.current
      ) {
        closePreview(false);
      }
    };
    window.addEventListener('vybe:main-playback-started', onMainStarted);
    return () => {
      window.removeEventListener('vybe:main-playback-started', onMainStarted);
    };
  }, [closePreview]);

  // Timed window countdown runs ONLY when configuredWindowSec > 0 or fixed 30s excerpt
  useEffect(() => {
    if (status !== 'playing' || windowDurationMs <= 0) return;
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
  }, [status, windowDurationMs, closePreview]);

  const startAdapterSession = useCallback(
    async (
      seq: number,
      providerId: 'local-audio' | 'spotify-preview',
      sourceTrack: Track,
      mediaUrl: string
    ) => {
      const pausedOk = await ensureMainPausedForPreview(seq);
      if (!pausedOk || requestSeqRef.current !== seq) return;

      disposeAdapter();
      const adapter = createSecondaryPlaybackAdapter(providerId);
      activeAdapterRef.current = adapter;
      adapter.setVolume(quickPreviewBridge.getMasterVolumeGain());

      const isFullTrackSource = providerId === 'local-audio';
      const plan = computeQuickPreviewStart({
        durationSec: isFullTrackSource ? sourceTrack.duration || 0 : 30,
        previewDurationSec: configuredWindowSec,
        officialHighlightStartSec: isFullTrackSource
          ? sourceTrack.highlightStartSec ?? null
          : null,
        startMode: isFullTrackSource ? configuredStartMode : 'start',
        supportsFullSeek: isFullTrackSource,
        isFixedExcerpt: !isFullTrackSource,
        hasAuthorizedSource: true,
      });

      const baseCaps: SecondaryPlaybackAdapterCapabilities = {
        ...SECONDARY_PROVIDER_CAPABILITY_MATRIX[providerId],
        trackDurationSec: isFullTrackSource
          ? sourceTrack.duration || 0
          : sourceTrack.duration || 30,
        clipDurationSec: isFullTrackSource ? sourceTrack.duration || 0 : 30,
        limitationCode:
          providerId === 'spotify-preview'
            ? classifySpotifyLimitation(spotifyTier)
            : 'none',
      };

      setPlayingSourceTrack(sourceTrack);
      setAdapterCapabilities(baseCaps);
      setCapability(toLegacyQuickPreviewCapability(baseCaps));
      setLimitationCode(baseCaps.limitationCode);
      setStartReason(plan.reason);

      const maxMs =
        providerId === 'local-audio'
          ? plan.windowDurationSec > 0
            ? plan.windowDurationSec * 1000
            : 0
          : plan.windowDurationSec > 0
            ? plan.windowDurationSec * 1000
            : 30_000;
      setWindowDurationMs(maxMs);
      windowDurationMsRef.current = maxMs;
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setPositionSec(plan.startSec);

      pendingSeekSecRef.current = plan.startSec > 0 ? plan.startSec : null;
      isAudioBufferingRef.current = true;
      setIsBuffering(true);

      try {
        await adapter.load(sourceTrack, mediaUrl, {
          onMetadata: ({ durationSec }) => {
            if (requestSeqRef.current !== seq) return;
            const updatedCaps = adapter.getCapabilities();
            const mergedCaps: SecondaryPlaybackAdapterCapabilities = {
              ...updatedCaps,
              trackDurationSec:
                providerId === 'local-audio'
                  ? durationSec
                  : updatedCaps.trackDurationSec,
              clipDurationSec: durationSec,
              limitationCode:
                providerId === 'spotify-preview'
                  ? classifySpotifyLimitation(spotifyTier)
                  : 'none',
            };
            setAdapterCapabilities(mergedCaps);
            setCapability(toLegacyQuickPreviewCapability(mergedCaps));

            if (pendingSeekSecRef.current !== null) {
              const target = pendingSeekSecRef.current;
              pendingSeekSecRef.current = null;
              void adapter.seek(target).then((applied) => {
                if (applied !== null && requestSeqRef.current === seq) {
                  setPositionSec(applied);
                }
              });
            }
          },
          onPosition: (pos) => {
            if (requestSeqRef.current !== seq || isSeekingDragRef.current) return;
            setPositionSec(pos);
          },
          onBufferingChange: (buffering) => {
            if (requestSeqRef.current !== seq) return;
            isAudioBufferingRef.current = buffering;
            setIsBuffering(buffering);
          },
          onStateChange: (nextState) => {
            if (requestSeqRef.current !== seq) return;
            if (nextState === 'playing') {
              lastTickWallMsRef.current = performance.now();
              if (!isSeekingDragRef.current) setStatus('playing');
            } else if (nextState === 'paused') {
              if (statusRef.current === 'playing' && !isSeekingDragRef.current) {
                setStatus('paused');
              }
            } else if (nextState === 'ended') {
              closePreview(true);
            }
          },
          onError: (msg) => {
            if (requestSeqRef.current !== seq || !activeKeyRef.current) return;
            isAudioBufferingRef.current = false;
            setIsBuffering(false);
            setStatus('error');
            setErrorMessage(msg);
            releaseMainSnapshot(true);
          },
        });

        if (requestSeqRef.current !== seq) {
          adapter.stop();
          return;
        }

        await adapter.play();
        if (requestSeqRef.current !== seq) {
          adapter.stop();
          return;
        }

        lastTickWallMsRef.current = performance.now();
        isAudioBufferingRef.current = false;
        setIsBuffering(false);
        setStatus('playing');
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        isAudioBufferingRef.current = false;
        setIsBuffering(false);
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to start secondary audio playback.'
        );
        releaseMainSnapshot(true);
      }
    },
    [
      closePreview,
      configuredStartMode,
      configuredWindowSec,
      disposeAdapter,
      ensureMainPausedForPreview,
      quickPreviewBridge,
      releaseMainSnapshot,
      spotifyTier,
    ]
  );

  const beginQuickPreview = useCallback(
    async (key: string, inputTrack: Track) => {
      const seq = ++requestSeqRef.current;
      stopPreviewMediaOnly();
      disposeAdapter();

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

      const localCandidate = findOwnedLocalTrackCandidate(
        resolvedTrack,
        localAudioTracks
      );

      activeKeyRef.current = key;
      setActiveKey(key);
      setActiveTrack(resolvedTrack);
      setMatchedLocalTrack(
        localCandidate && localCandidate.id !== resolvedTrack.id
          ? localCandidate
          : localCandidate && resolvedTrack.sourceType !== 'local'
            ? localCandidate
            : null
      );
      setPlayingSourceTrack(null);
      setStatus('loading');
      setCapability(null);
      setAdapterCapabilities(null);
      setLimitationCode('none');
      setIsBuffering(false);
      setStartReason('unavailable');
      setPositionSec(0);
      setElapsedMs(0);
      elapsedMsRef.current = 0;
      setWindowDurationMs(0);
      windowDurationMsRef.current = 0;
      setErrorMessage(null);

      // 1. Authorized own-uploaded/local MP3 tracks support true full-track isolated playback at 0:00
      if (resolvedTrack.sourceType === 'local' && resolvedTrack.audioUrl) {
        await startAdapterSession(
          seq,
          'local-audio',
          resolvedTrack,
          resolvedTrack.audioUrl
        );
        return;
      }

      // 2. Spotify catalog tracks: check official Spotify 30s preview_url strictly (never YouTube fallback).
      // Spotify Web Playback SDK & Connect do NOT permit an isolated second stream without replacing Song A.
      const isSpotifyTrack =
        resolvedTrack.sourceType === 'spotify' ||
        Boolean(resolvedTrack.spotifyId);

      if (isSpotifyTrack && resolvedTrack.previewUrl) {
        await startAdapterSession(
          seq,
          'spotify-preview',
          resolvedTrack,
          resolvedTrack.previewUrl
        );
        return;
      }

      if (resolvedTrack.spotifyId) {
        const ctrl = new AbortController();
        resolveAbortRef.current = ctrl;
        try {
          const qs = new URLSearchParams();
          qs.set('spotifyId', resolvedTrack.spotifyId);
          qs.set('spotifyOnly', '1');
          qs.set('youtube', '0');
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
              previewSource?: string | null;
            };
            if (data.previewSource === 'spotify' && data.previewUrl) {
              await startAdapterSession(
                seq,
                'spotify-preview',
                resolvedTrack,
                data.previewUrl
              );
              return;
            }
          }
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }

      if (requestSeqRef.current !== seq) return;

      // 3. Direct authorized audioUrl attached to non-Spotify track
      if (resolvedTrack.audioUrl) {
        await startAdapterSession(
          seq,
          'local-audio',
          resolvedTrack,
          resolvedTrack.audioUrl
        );
        return;
      }

      // 4. Honest unsupported explanation (never silent YouTube/source swap).
      // If localCandidate exists, quickPreviewControls surfaces an explicit button for user consent.
      const reasonCode: SecondaryLimitationCode = isSpotifyTrack
        ? classifySpotifyLimitation(spotifyTier)
        : 'provider-not-integrated';
      const matrixEntry = isSpotifyTrack
        ? spotifyTier === 'free'
          ? SECONDARY_PROVIDER_CAPABILITY_MATRIX['spotify-free']
          : SECONDARY_PROVIDER_CAPABILITY_MATRIX['spotify-premium']
        : SECONDARY_PROVIDER_CAPABILITY_MATRIX['youtube-music'];

      setLimitationCode(reasonCode);
      setAdapterCapabilities({
        ...matrixEntry,
        trackDurationSec: resolvedTrack.duration || 0,
        limitationCode: reasonCode,
      });
      setCapability({
        sourceKind: 'none',
        supportsFullSeek: false,
        supportsSeekInClip: false,
        isIsolated: false,
        isFixedExcerpt: false,
        trackDurationSec: resolvedTrack.duration || 0,
        clipDurationSec: 0,
      });
      setStartReason('unavailable');
      setStatus('unavailable');

      if (mainSessionSnapshotRef.current) {
        releaseMainSnapshot(true);
      }
    },
    [
      disposeAdapter,
      getTrackById,
      localAudioTracks,
      releaseMainSnapshot,
      spotifyTier,
      startAdapterSession,
      stopPreviewMediaOnly,
    ]
  );

  // Explicit user-initiated opt-in to play their owned uploaded MP3 for a Spotify-catalog song
  const playMatchedLocalTrack = useCallback(() => {
    const key = activeKeyRef.current;
    const owned = matchedLocalTrackRef.current;
    if (!key || !owned || !owned.audioUrl) return;
    const seq = ++requestSeqRef.current;
    stopPreviewMediaOnly();
    setStatus('loading');
    setErrorMessage(null);
    void startAdapterSession(seq, 'local-audio', owned, owned.audioUrl);
  }, [startAdapterSession, stopPreviewMediaOnly]);

  const pausePreview = useCallback(() => {
    if (!activeKeyRef.current) return;
    void activeAdapterRef.current?.pause();
    setStatus('paused');
  }, []);

  const resumePreview = useCallback(() => {
    if (!activeKeyRef.current) return;
    const adapter = activeAdapterRef.current;
    if (!adapter) return;
    lastTickWallMsRef.current = performance.now();
    adapter
      .play()
      .then(() => {
        lastTickWallMsRef.current = performance.now();
        setStatus('playing');
      })
      .catch(() => {
        setStatus('error');
        setErrorMessage('Unable to resume playback');
        releaseMainSnapshot(true);
      });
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
    const adapter = activeAdapterRef.current;
    if (!activeKeyRef.current || !cap || !adapter) return;
    const target = clampPreviewSeekTarget(requestedSec, cap);
    if (target === null) return;

    const keepPlaying =
      wasPlayingBeforeDragRef.current || statusRef.current === 'playing';
    isSeekingDragRef.current = false;
    wasPlayingBeforeDragRef.current = false;
    setPositionSec(target);

    if (cap.supportsFullSeek && windowDurationMsRef.current > 0) {
      elapsedMsRef.current = 0;
      setElapsedMs(0);
      lastTickWallMsRef.current = performance.now();
    }

    void adapter.seek(target).then((applied) => {
      if (applied === null) {
        pendingSeekSecRef.current = target;
      }
      setStatus(keepPlaying ? 'playing' : 'paused');
    });
  }, []);

  const setSeekingVisual = useCallback(
    (seeking: boolean, previewSec?: number) => {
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
    },
    []
  );

  const remainingMs =
    windowDurationMs > 0 ? Math.max(0, windowDurationMs - elapsedMs) : 0;

  const api: QuickPreviewControllerApi = useMemo(
    () => ({
      activeKey,
      activeTrack,
      matchedLocalTrack,
      playingSourceTrack,
      status,
      capability,
      adapterCapabilities,
      limitationCode,
      isBuffering,
      startReason,
      positionSec,
      elapsedMs,
      windowDurationMs,
      remainingMs,
      errorMessage,
      isRowActive: (key: string) => activeKey === key,
      isRowExpanded: (key: string) =>
        activeKey === key && status !== 'idle' && status !== 'completed',
      isRowPlaying: (key: string) =>
        activeKey === key && (status === 'playing' || status === 'seeking'),
      togglePreview,
      playMatchedLocalTrack,
      pausePreview,
      resumePreview,
      closePreview,
      cleanupScope,
      seekPreview,
      setSeekingVisual,
    }),
    [
      activeKey,
      activeTrack,
      matchedLocalTrack,
      playingSourceTrack,
      status,
      capability,
      adapterCapabilities,
      limitationCode,
      isBuffering,
      startReason,
      positionSec,
      elapsedMs,
      windowDurationMs,
      remainingMs,
      errorMessage,
      togglePreview,
      playMatchedLocalTrack,
      pausePreview,
      resumePreview,
      closePreview,
      cleanupScope,
      seekPreview,
      setSeekingVisual,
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
