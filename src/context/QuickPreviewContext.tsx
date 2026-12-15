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
import type { SpotifyWebPlayerState } from '../services/spotifyWebPlayback';
import type { Track } from '../types/music';
import {
  advancePreviewPlaybackTimer,
  clampPreviewSeekTarget,
  clampQuickPreviewDurationSec,
  computeQuickPreviewStart,
  normalizeQuickPreviewStartMode,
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
  seekPreview: (targetSec: number) => void;
  setSeekingVisual: (seeking: boolean, previewSec?: number) => void;
  // Callbacks used by embedded YouTube quick preview player
  reportYoutubeReady: (durationSec: number) => void;
  reportYoutubeState: (playing: boolean, buffering: boolean, currentSec: number, durationSec?: number) => void;
  reportYoutubeError: (msg?: string) => void;
  registerYoutubeActions: (actions: {
    play: () => void;
    pause: () => void;
    seekTo: (sec: number) => void;
  } | null) => void;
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
  const sdkPosAnchorRef = useRef<{ posSec: number; wallMs: number; playing: boolean }>({
    posSec: 0,
    wallMs: 0,
    playing: false,
  });
  const mainRestoreRef = useRef<{ wasPlaying: boolean; restore: () => void } | null>(
    null
  );
  const ytActionsRef = useRef<{
    play: () => void;
    pause: () => void;
    seekTo: (sec: number) => void;
  } | null>(null);
  const isClosingInternallyRef = useRef<boolean>(false);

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

  const stopMediaEnginesOnly = useCallback(
    (restoreMain: boolean) => {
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

      void quickPreviewBridge.releaseSpotifySdkPreview(restoreMain);

      const mainSnap = mainRestoreRef.current;
      mainRestoreRef.current = null;
      if (restoreMain && mainSnap?.wasPlaying) {
        isClosingInternallyRef.current = true;
        try {
          mainSnap.restore();
        } finally {
          window.setTimeout(() => {
            isClosingInternallyRef.current = false;
          }, 50);
        }
      }
    },
    [quickPreviewBridge]
  );

  const closePreview = useCallback(
    (restoreMain = true) => {
      requestSeqRef.current += 1;
      stopMediaEnginesOnly(restoreMain);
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
    },
    [stopMediaEnginesOnly]
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopMediaEnginesOnly(false);
    };
  }, [stopMediaEnginesOnly]);

  // Stop active quick preview when navigating or changing/logging out user
  useEffect(() => {
    if (activeKeyRef.current) {
      closePreview(false);
    }
  }, [
    user?.id,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    closePreview,
  ]);

  // Stop active quick preview cleanly if user initiates normal main playback
  useEffect(() => {
    const onMainStarted = () => {
      if (isClosingInternallyRef.current) return;
      if (activeKeyRef.current) {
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
    });

    previewAudioRef.current = el;
    return el;
  }, [closePreview, quickPreviewBridge]);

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

      const cap = capabilityRef.current;
      if (cap?.sourceKind === 'spotify-sdk' && sdkPosAnchorRef.current.playing) {
        const sdkDeltaSec = Math.max(0, (Date.now() - sdkPosAnchorRef.current.wallMs) / 1000);
        const projected = sdkPosAnchorRef.current.posSec + sdkDeltaSec;
        setPositionSec(
          cap.trackDurationSec > 0
            ? Math.min(cap.trackDurationSec, projected)
            : projected
        );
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

      mainRestoreRef.current = quickPreviewBridge.pauseMainForPreview();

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
      }
    },
    [
      configuredStartMode,
      configuredWindowSec,
      ensurePreviewAudio,
      quickPreviewBridge,
    ]
  );

  const startFixedClipPreview = useCallback(
    async (seq: number, track: Track, previewUrl: string) => {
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

      mainRestoreRef.current = quickPreviewBridge.pauseMainForPreview();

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
      }
    },
    [configuredWindowSec, ensurePreviewAudio, quickPreviewBridge]
  );

  const beginQuickPreview = useCallback(
    async (key: string, inputTrack: Track) => {
      const seq = ++requestSeqRef.current;
      stopMediaEnginesOnly(false);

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

      // 2. Spotify Premium Web Playback SDK (managed takeover with full seek + midpoint)
      const spotifyUri =
        resolvedTrack.spotifyUri ||
        (resolvedTrack.spotifyId
          ? `spotify:track:${resolvedTrack.spotifyId}`
          : null);
      if (
        resolvedTrack.sourceType === 'spotify' &&
        resolvedTrack.isPlayable !== false &&
        spotifyUri &&
        quickPreviewBridge.isSpotifyPremiumSdkAvailable()
      ) {
        const plan = computeQuickPreviewStart({
          durationSec: resolvedTrack.duration || 180,
          previewDurationSec: configuredWindowSec,
          officialHighlightStartSec: resolvedTrack.highlightStartSec ?? null,
          startMode: configuredStartMode,
          supportsFullSeek: true,
          isFixedExcerpt: false,
          hasAuthorizedSource: true,
        });
        const cap: QuickPreviewCapability = {
          sourceKind: 'spotify-sdk',
          supportsFullSeek: true,
          supportsSeekInClip: true,
          isIsolated: false,
          isFixedExcerpt: false,
          trackDurationSec: resolvedTrack.duration || 180,
          clipDurationSec: resolvedTrack.duration || 180,
        };
        setCapability(cap);
        setStartReason(plan.reason);
        const maxMs = plan.windowDurationSec * 1000;
        setWindowDurationMs(maxMs);
        windowDurationMsRef.current = maxMs;
        setPositionSec(plan.startSec);

        const started = await quickPreviewBridge.startSpotifySdkPreview(
          spotifyUri,
          plan.startSec,
          (st: SpotifyWebPlayerState) => {
            if (requestSeqRef.current !== seq) return;
            const dur = st.durationSec > 0 ? st.durationSec : resolvedTrack.duration || 180;
            sdkPosAnchorRef.current = {
              posSec: st.positionSec || 0,
              wallMs: Date.now(),
              playing: st.isPlaying,
            };
            setCapability((prev) =>
              prev ? { ...prev, trackDurationSec: dur, clipDurationSec: dur } : prev
            );
            if (!isSeekingDragRef.current) {
              setPositionSec(st.positionSec || 0);
              if (st.isPlaying) {
                isAudioBufferingRef.current = false;
                lastTickWallMsRef.current = performance.now();
                setStatus('playing');
              } else if (statusRef.current === 'playing') {
                setStatus('paused');
              }
            }
          }
        );

        if (requestSeqRef.current !== seq) {
          void quickPreviewBridge.releaseSpotifySdkPreview(false);
          return;
        }
        if (started) {
          sdkPosAnchorRef.current = {
            posSec: plan.startSec,
            wallMs: Date.now(),
            playing: true,
          };
          lastTickWallMsRef.current = performance.now();
          setStatus('playing');
          return;
        }
      }

      // 3. Existing fixed authorized previewUrl (isolated HTML5 Audio)
      if (resolvedTrack.previewUrl) {
        await startFixedClipPreview(seq, resolvedTrack, resolvedTrack.previewUrl);
        return;
      }

      // 4. Ask backend resolver for fresh Spotify previewUrl OR verified embeddable YouTube match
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

            mainRestoreRef.current = quickPreviewBridge.pauseMainForPreview();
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
    },
    [
      configuredStartMode,
      configuredWindowSec,
      getTrackById,
      quickPreviewBridge,
      startFixedClipPreview,
      startLocalAudioPreview,
      stopMediaEnginesOnly,
    ]
  );

  const pausePreview = useCallback(() => {
    if (!activeKeyRef.current) return;
    const cap = capabilityRef.current;
    if (cap?.sourceKind === 'local-audio' || cap?.sourceKind === 'spotify-preview') {
      previewAudioRef.current?.pause();
    } else if (cap?.sourceKind === 'spotify-sdk') {
      sdkPosAnchorRef.current.playing = false;
      void quickPreviewBridge.pauseSpotifySdkPreview();
    } else if (cap?.sourceKind === 'youtube-embed') {
      ytActionsRef.current?.pause();
    }
    setStatus('paused');
  }, [quickPreviewBridge]);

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
          .catch(() => setStatus('error'));
      }
    } else if (cap?.sourceKind === 'spotify-sdk') {
      sdkPosAnchorRef.current.wallMs = Date.now();
      sdkPosAnchorRef.current.playing = true;
      void quickPreviewBridge.resumeSpotifySdkPreview();
      setStatus('playing');
    } else if (cap?.sourceKind === 'youtube-embed') {
      ytActionsRef.current?.play();
      setStatus('playing');
    }
  }, [quickPreviewBridge]);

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

  const seekPreview = useCallback(
    (requestedSec: number) => {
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
      } else if (cap.sourceKind === 'spotify-sdk') {
        sdkPosAnchorRef.current = {
          posSec: target,
          wallMs: Date.now(),
          playing: keepPlaying,
        };
        void quickPreviewBridge.seekSpotifySdkPreview(target);
        setStatus(keepPlaying ? 'playing' : 'paused');
      } else if (cap.sourceKind === 'youtube-embed') {
        ytActionsRef.current?.seekTo(target);
        setStatus(keepPlaying ? 'playing' : 'paused');
      }
    },
    [quickPreviewBridge]
  );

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

  const reportYoutubeError = useCallback((msg?: string) => {
    if (capabilityRef.current?.sourceKind !== 'youtube-embed') return;
    isAudioBufferingRef.current = false;
    setStatus('unavailable');
    setErrorMessage(msg || null);
  }, []);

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
