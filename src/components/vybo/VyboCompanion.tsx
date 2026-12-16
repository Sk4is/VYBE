import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { computeMusicAdaptiveTheme } from '../../services/colorEngine';
import { fetchSpotifyTrackById } from '../../services/spotifyProvider';
import {
  executeVyboAssistantPayload,
  executeVyboIntent,
  VyboActionContext,
} from '../../services/vyboActionExecutor';
import { tryDeterministicParse } from '../../services/vyboDeterministicParser';
import { playVyboCue, VyboSoundCue } from '../../services/vyboSound';
import {
  ActiveListeningController,
  cancelVyboSpeech,
  enumerateVyboAudioInputs,
  getVoiceEnvironmentDiagnostics,
  isVoiceRecordingSupported,
  speakVyboReply,
  startVyboListening,
  subscribeVyboAudioDeviceChanges,
  unlockMicrophoneLabelsWithPermission,
  VyboVoiceErrorCode,
  VyboVoiceState,
} from '../../services/vyboVoice';
import {
  AppLanguage,
  VyboAssistantResponsePayload,
  VyboAudioInputDevice,
  VyboClarificationOption,
  VyboConversationContext,
  VyboExecutionResult,
  VyboExpression,
  VyboPendingClarification,
  VyboResultCard,
  VyboServerCapabilities,
  VyboStructuredIntent,
} from '../../types/music';
import { VyboOverlay } from './VyboOverlay';

interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

const TUTORIAL_TOTAL_STEPS = 7;

export function VyboCompanion() {
  const vybe = useVybe();
  const { t, language } = useTranslation();

  const listeningCtrlRef = useRef<ActiveListeningController | null>(null);
  const listeningIsHandsFreeRef = useRef(false);
  const handsFreeTimerRef = useRef<number | null>(null);
  const autoCloseTimerRef = useRef<number | null>(null);
  const closeAnimTimerRef = useRef<number | null>(null);
  const openPhaseTimerRef = useRef<number | null>(null);
  const ttsCooldownUntilRef = useRef<number>(0);
  const requestSeqRef = useRef(0);
  const listeningAttemptSeqRef = useRef(0);
  const lastHandledOpenSeqRef = useRef<number>(vybe.vyboOpenRequestSeq);

  // Tutorial coordination refs
  const tutorialSeqRef = useRef(0);
  const tutorialTimersRef = useRef<number[]>([]);
  const tutorialTypingResolveRef = useRef<(() => void) | null>(null);
  const tutorialModeRef = useRef<'none' | 'first-use' | 'replay'>('none');
  const firstUseAttemptedThisOpenRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [phase, setPhase] = useState<'entering' | 'open' | 'closing'>('open');
  const [expression, setExpression] = useState<VyboExpression>('idle');
  const [promptText, setPromptText] = useState<string>('');
  const [inputValue, setInputValue] = useState<string>('');
  const [isListening, setIsListening] = useState(false);
  const [voiceState, setVoiceState] = useState<VyboVoiceState>('idle');
  const [voiceErrorCode, setVoiceErrorCode] =
    useState<VyboVoiceErrorCode | null>(null);
  const [hearingSpeech, setHearingSpeech] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingPulse, setSpeakingPulse] = useState(0);
  const [pendingClarification, setPendingClarification] =
    useState<VyboPendingClarification | null>(null);
  const [resultCards, setResultCards] = useState<VyboResultCard[]>([]);
  const conversationContextRef = useRef<VyboConversationContext>({});
  const [history, setHistory] = useState<ConversationTurn[]>([]);
  const [capabilities, setCapabilities] = useState<VyboServerCapabilities | null>(
    null
  );
  const [hasActiveResponseLock, setHasActiveResponseLock] = useState(false);

  // Hands-free state guards
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );
  const [consentPromptOpen, setConsentPromptOpen] = useState(false);
  const [handsFreeCycleNonce, setHandsFreeCycleNonce] = useState(0);
  const handsFreeEmptyRetryRef = useRef(0);

  // Interactive tutorial state
  const [tutorialMode, setTutorialMode] = useState<
    'none' | 'first-use' | 'replay'
  >('none');
  tutorialModeRef.current = tutorialMode;
  const [tutorialStep, setTutorialStep] = useState<number>(1);
  const [tutorialInputValue, setTutorialInputValue] = useState<string>('');
  const [tutorialFocus, setTutorialFocus] = useState<'input' | 'mic' | null>(
    null
  );
  const [tutorialSendPulse, setTutorialSendPulse] = useState<boolean>(false);
  const [tutorialDemoCardVisible, setTutorialDemoCardVisible] =
    useState<boolean>(false);

  // Audio input devices state
  const [audioInputs, setAudioInputs] = useState<VyboAudioInputDevice[]>([]);
  const [audioInputsSupported, setAudioInputsSupported] = useState<boolean>(true);
  const [audioLabelsAvailable, setAudioLabelsAvailable] =
    useState<boolean>(false);
  const [micPermissionError, setMicPermissionError] = useState<string | null>(
    null
  );

  // Idle prompt rotation index
  const idlePromptIndexRef = useRef(0);

  const voiceEnvDiag = useMemo(() => getVoiceEnvironmentDiagnostics(), []);
  const micSupported = isVoiceRecordingSupported();
  const reducedMotion = Boolean(vybe.settings.reducedMotion);
  const autoSpeakEnabled = Boolean(vybe.settings.vyboVoiceAutoSpeak);
  const handsFreeEnabled = Boolean(vybe.settings.vyboHandsFreeEnabled);
  const handsFreeConsentGranted = Boolean(vybe.settings.vyboHandsFreeConsentGranted);
  const micMuted = Boolean(vybe.settings.vyboMicMuted);
  const preferredMicDeviceId = vybe.settings.vyboMicDeviceId || '';
  const updateSettingsRef = useRef(vybe.updateSettings);
  updateSettingsRef.current = vybe.updateSettings;
  const silenceTimeoutMs = Math.max(
    1200,
    Math.min(2500, Number(vybe.settings.vyboSilenceTimeoutMs) || 1500)
  );
  const resolvedVoiceLang: AppLanguage =
    vybe.settings.vyboVoiceLang === 'es' || vybe.settings.vyboVoiceLang === 'en'
      ? vybe.settings.vyboVoiceLang
      : language;

  const idleColorRgb = useMemo(
    () => computeMusicAdaptiveTheme(vybe.activePalette).accentTextRgb,
    [vybe.activePalette]
  );

  const playSfx = useCallback(
    (cue: VyboSoundCue) => {
      playVyboCue(cue, {
        enabled: vybe.settings.vyboSfxEnabled !== false,
        volume: vybe.settings.vyboSfxVolume ?? 0.45,
      });
    },
    [vybe.settings.vyboSfxEnabled, vybe.settings.vyboSfxVolume]
  );

  // Track browser tab visibility so mic capture & speech cancel immediately when backgrounded
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsTabHidden(hidden);
      if (hidden && listeningCtrlRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('idle');
        setHearingSpeech(false);
        setMicLevel(0);
      }
    };
    const onPageHide = () => {
      if (listeningCtrlRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('idle');
        setHearingSpeech(false);
        setMicLevel(0);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Keep shared context open flag synced with TopBar launcher eyes
  const { setVyboOpenState } = vybe;
  useEffect(() => {
    setVyboOpenState(isOpen);
  }, [isOpen, setVyboOpenState]);

  // Fetch server VYBO AI capabilities cleanly on mount
  useEffect(() => {
    if (!vybe.user) return;
    let active = true;
    fetch('/api/vybo/status', { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && typeof data.geminiConfigured === 'boolean') {
          setCapabilities({
            geminiConfigured: data.geminiConfigured,
            features: data.features || {
              aiNlu: data.geminiConfigured,
              serverTranscription: data.geminiConfigured,
              geminiTts: data.geminiConfigured,
            },
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [vybe.user]);

  // Enumerate & watch microphone devices live
  const refreshAudioInputs = useCallback(async () => {
    const res = await enumerateVyboAudioInputs(language);
    setAudioInputsSupported(res.supported);
    setAudioInputs(res.devices);
    setAudioLabelsAvailable(res.labelsAvailable);
  }, [language]);

  useEffect(() => {
    if (!vybe.user) return;
    void refreshAudioInputs();
    const unsub = subscribeVyboAudioDeviceChanges(() => {
      void refreshAudioInputs();
    });
    return unsub;
  }, [vybe.user, refreshAudioInputs]);

  const handleExplicitMicDetect = useCallback(async () => {
    setMicPermissionError(null);
    const unlock = await unlockMicrophoneLabelsWithPermission();
    if (!unlock.ok) {
      setMicPermissionError(
        unlock.errorCode === 'MIC_PERMISSION_DENIED'
          ? t('vybo.settingsMicPermDenied')
          : t('vybo.settingsMicUnsupported')
      );
    }
    await refreshAudioInputs();
  }, [refreshAudioInputs, t]);

  const clearPendingTimers = useCallback(() => {
    if (handsFreeTimerRef.current !== null) {
      window.clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (closeAnimTimerRef.current !== null) {
      window.clearTimeout(closeAnimTimerRef.current);
      closeAnimTimerRef.current = null;
    }
    if (openPhaseTimerRef.current !== null) {
      window.clearTimeout(openPhaseTimerRef.current);
      openPhaseTimerRef.current = null;
    }
  }, []);

  const clearTutorialTimers = useCallback(() => {
    tutorialSeqRef.current += 1;
    for (const id of tutorialTimersRef.current) {
      window.clearTimeout(id);
    }
    tutorialTimersRef.current = [];
    if (tutorialTypingResolveRef.current) {
      const resolve = tutorialTypingResolveRef.current;
      tutorialTypingResolveRef.current = null;
      resolve();
    }
  }, []);

  const resetTutorialVisuals = useCallback(() => {
    setTutorialMode('none');
    setTutorialStep(1);
    setTutorialInputValue('');
    setTutorialFocus(null);
    setTutorialSendPulse(false);
    setTutorialDemoCardVisible(false);
  }, []);

  const stopHardwareAndSpeech = useCallback(() => {
    listeningAttemptSeqRef.current += 1;
    if (handsFreeTimerRef.current !== null) {
      window.clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (listeningCtrlRef.current) {
      listeningCtrlRef.current.cancel();
      listeningCtrlRef.current = null;
    }
    listeningIsHandsFreeRef.current = false;
    setIsListening(false);
    setVoiceState('idle');
    setHearingSpeech(false);
    setMicLevel(0);
    cancelVyboSpeech();
    setIsSpeaking(false);
    setSpeakingPulse(0);
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTimers();
      clearTutorialTimers();
      stopHardwareAndSpeech();
    };
  }, [clearPendingTimers, clearTutorialTimers, stopHardwareAndSpeech]);

  const scheduleTutorialTimeout = useCallback(
    (seq: number, ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        if (seq !== tutorialSeqRef.current) return;
        fn();
      }, ms);
      tutorialTimersRef.current.push(id);
      return id;
    },
    []
  );

  const waitForPromptTypingDone = useCallback((seq: number): Promise<void> => {
    return new Promise((resolve) => {
      if (seq !== tutorialSeqRef.current) {
        resolve();
        return;
      }
      tutorialTypingResolveRef.current = resolve;
      // Safety fallback timeout in case prompt text didn't trigger change
      const guard = window.setTimeout(() => {
        if (tutorialTypingResolveRef.current === resolve) {
          tutorialTypingResolveRef.current = null;
          resolve();
        }
      }, 4200);
      tutorialTimersRef.current.push(guard);
    });
  }, []);

  const handlePromptTypingComplete = useCallback(() => {
    if (tutorialTypingResolveRef.current) {
      const resolve = tutorialTypingResolveRef.current;
      tutorialTypingResolveRef.current = null;
      resolve();
    }
  }, []);

  const markTutorialCompletedPersistently = useCallback(() => {
    if (vybe.settings.vyboTutorialCompleted !== true) {
      vybe.updateSettings({ vyboTutorialCompleted: true });
    }
  }, [vybe]);

  const finishTutorialToReady = useCallback(
    (persistCompletion: boolean) => {
      clearTutorialTimers();
      resetTutorialVisuals();
      setExpression('idle');
      setInputValue('');
      setHasActiveResponseLock(true);
      setPromptText(t('vybo.tutorialStep7'));
      if (persistCompletion) {
        markTutorialCompletedPersistently();
      }
    },
    [
      clearTutorialTimers,
      markTutorialCompletedPersistently,
      resetTutorialVisuals,
      t,
    ]
  );

  const runTutorialStep = useCallback(
    async (step: number, seq: number, mode: 'first-use' | 'replay') => {
      if (seq !== tutorialSeqRef.current) return;

      setTutorialStep(step);
      setTutorialInputValue('');
      setTutorialFocus(null);
      setTutorialSendPulse(false);
      setTutorialDemoCardVisible(false);

      const wait = (ms: number) =>
        new Promise<boolean>((resolve) => {
          scheduleTutorialTimeout(seq, ms, () => resolve(true));
        });

      switch (step) {
        case 1: {
          setExpression('idle');
          setPromptText(t('vybo.tutorialStep1'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 1100 : 2100);
          if (seq !== tutorialSeqRef.current) return;
          void runTutorialStep(2, seq, mode);
          break;
        }

        case 2: {
          setExpression('idle');
          setPromptText(t('vybo.tutorialStep2'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 1100 : 2300);
          if (seq !== tutorialSeqRef.current) return;
          void runTutorialStep(3, seq, mode);
          break;
        }

        case 3: {
          setExpression('idle');
          setTutorialFocus('input');
          setPromptText(t('vybo.tutorialStep3'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;

          await wait(reducedMotion ? 200 : 420);
          if (seq !== tutorialSeqRef.current) return;

          const demoCmd = t('vybo.tutorialDemoCommand');
          if (reducedMotion) {
            setTutorialInputValue(demoCmd);
          } else {
            for (let i = 1; i <= demoCmd.length; i++) {
              if (seq !== tutorialSeqRef.current) return;
              setTutorialInputValue(demoCmd.slice(0, i));
              const jitter = 46 + Math.round(Math.random() * 34);
              await wait(jitter);
            }
          }

          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 250 : 480);
          if (seq !== tutorialSeqRef.current) return;

          // Animate the Send button press visually WITHOUT executing real playback
          setTutorialSendPulse(true);
          await wait(reducedMotion ? 150 : 380);
          if (seq !== tutorialSeqRef.current) return;
          setTutorialSendPulse(false);
          setTutorialInputValue('');
          setTutorialFocus(null);
          void runTutorialStep(4, seq, mode);
          break;
        }

        case 4: {
          setExpression('processing');
          playSfx('processing');
          setPromptText(t('vybo.tutorialStep4'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 900 : 1550);
          if (seq !== tutorialSeqRef.current) return;
          void runTutorialStep(5, seq, mode);
          break;
        }

        case 5: {
          setExpression('success');
          playSfx('success');
          setTutorialDemoCardVisible(true);
          setPromptText(t('vybo.tutorialStep5'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 1400 : 2700);
          if (seq !== tutorialSeqRef.current) return;
          void runTutorialStep(6, seq, mode);
          break;
        }

        case 6: {
          setTutorialDemoCardVisible(false);
          setExpression('idle');
          setTutorialFocus('mic');
          setPromptText(t('vybo.tutorialStep6'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 1400 : 2800);
          if (seq !== tutorialSeqRef.current) return;
          void runTutorialStep(7, seq, mode);
          break;
        }

        case 7:
        default: {
          setTutorialFocus(null);
          setExpression('idle');
          setPromptText(t('vybo.tutorialStep7'));
          await waitForPromptTypingDone(seq);
          if (seq !== tutorialSeqRef.current) return;
          await wait(reducedMotion ? 600 : 1400);
          if (seq !== tutorialSeqRef.current) return;
          finishTutorialToReady(mode === 'first-use');
          break;
        }
      }
    },
    [
      finishTutorialToReady,
      playSfx,
      reducedMotion,
      scheduleTutorialTimeout,
      t,
      waitForPromptTypingDone,
    ]
  );

  const startTutorial = useCallback(
    (mode: 'first-use' | 'replay') => {
      clearPendingTimers();
      clearTutorialTimers();
      stopHardwareAndSpeech();
      requestSeqRef.current += 1;

      const seq = tutorialSeqRef.current;
      setConsentPromptOpen(false);
      setPendingClarification(null);
      setInputValue('');
      setHasActiveResponseLock(false);
      setTutorialMode(mode);
      void runTutorialStep(1, seq, mode);
    },
    [clearPendingTimers, clearTutorialTimers, runTutorialStep, stopHardwareAndSpeech]
  );

  const handleSkipTutorial = useCallback(() => {
    const wasFirstUse = tutorialModeRef.current === 'first-use';
    finishTutorialToReady(
      wasFirstUse || vybe.settings.vyboTutorialCompleted !== true
    );
  }, [finishTutorialToReady, vybe.settings.vyboTutorialCompleted]);

  const handlePrevTutorialStep = useCallback(() => {
    if (tutorialModeRef.current === 'none') return;
    const prevStep = Math.max(1, tutorialStep - 1);
    const mode = tutorialModeRef.current;
    clearTutorialTimers();
    const seq = tutorialSeqRef.current;
    void runTutorialStep(prevStep, seq, mode);
  }, [clearTutorialTimers, runTutorialStep, tutorialStep]);

  const handleNextTutorialStep = useCallback(() => {
    if (tutorialModeRef.current === 'none') return;
    const mode = tutorialModeRef.current;
    if (tutorialStep >= TUTORIAL_TOTAL_STEPS) {
      finishTutorialToReady(mode === 'first-use');
      return;
    }
    clearTutorialTimers();
    const seq = tutorialSeqRef.current;
    void runTutorialStep(tutorialStep + 1, seq, mode);
  }, [clearTutorialTimers, finishTutorialToReady, runTutorialStep, tutorialStep]);

  const closeWithSignatureAnimation = useCallback(() => {
    clearPendingTimers();
    clearTutorialTimers();
    stopHardwareAndSpeech();
    requestSeqRef.current += 1;
    setConsentPromptOpen(false);
    setPhase('closing');
    closeAnimTimerRef.current = window.setTimeout(
      () => {
        setIsOpen(false);
        setVyboOpenState(false);
        setPhase('open');
        setExpression('idle');
        setPendingClarification(null);
        setResultCards([]);
        setInputValue('');
        setHasActiveResponseLock(false);
        setIsInputFocused(false);
        resetTutorialVisuals();
      },
      reducedMotion ? 30 : 440
    );
  }, [
    clearPendingTimers,
    clearTutorialTimers,
    reducedMotion,
    resetTutorialVisuals,
    setVyboOpenState,
    stopHardwareAndSpeech,
  ]);

  const handleOpen = useCallback(() => {
    clearPendingTimers();
    clearTutorialTimers();
    stopHardwareAndSpeech();
    resetTutorialVisuals();
    firstUseAttemptedThisOpenRef.current = false;
    setVyboOpenState(true);
    setExpression('idle');
    setHasActiveResponseLock(false);
    setPromptText(t('vybo.idlePrompt1'));
    setPendingClarification(null);
    setResultCards([]);
    setInputValue('');
    setIsInputFocused(false);
    setConsentPromptOpen(false);
    setMicPermissionError(null);
    setVoiceErrorCode(null);
    setVoiceState('idle');
    handsFreeEmptyRetryRef.current = 0;
    setPhase(reducedMotion ? 'open' : 'entering');
    setIsOpen(true);
    playSfx('open');

    if (!reducedMotion) {
      openPhaseTimerRef.current = window.setTimeout(() => {
        openPhaseTimerRef.current = null;
        setPhase((cur) => (cur === 'entering' ? 'open' : cur));
      }, 370);
    }
  }, [
    clearPendingTimers,
    clearTutorialTimers,
    playSfx,
    reducedMotion,
    resetTutorialVisuals,
    setVyboOpenState,
    stopHardwareAndSpeech,
    t,
  ]);

  // Listen for launcher clicks coming from TopBar (desktop or mobile)
  useEffect(() => {
    if (vybe.vyboOpenRequestSeq > lastHandledOpenSeqRef.current) {
      lastHandledOpenSeqRef.current = vybe.vyboOpenRequestSeq;
      if (!isOpen) {
        handleOpen();
      }
    }
  }, [vybe.vyboOpenRequestSeq, isOpen, handleOpen]);

  // Auto-trigger first-use tutorial cleanly ONLY once user settings have hydrated & flag is false
  useEffect(() => {
    if (!isOpen || phase !== 'open') return;
    if (firstUseAttemptedThisOpenRef.current) return;
    if (vybe.accountHydrationStatus !== 'READY') return;

    firstUseAttemptedThisOpenRef.current = true;
    if (vybe.settings.vyboTutorialCompleted !== true) {
      const delay = reducedMotion ? 60 : 320;
      const id = window.setTimeout(() => {
        startTutorial('first-use');
      }, delay);
      return () => window.clearTimeout(id);
    }
  }, [
    isOpen,
    phase,
    vybe.accountHydrationStatus,
    vybe.settings.vyboTutorialCompleted,
    reducedMotion,
    startTutorial,
  ]);

  // If hands-free mode was enabled in settings without granting explicit consent yet, ask politely
  useEffect(() => {
    if (!isOpen || phase !== 'open' || tutorialMode !== 'none') return;
    if (handsFreeEnabled && !handsFreeConsentGranted && micSupported && !micMuted) {
      setConsentPromptOpen(true);
    }
  }, [
    isOpen,
    phase,
    tutorialMode,
    handsFreeEnabled,
    handsFreeConsentGranted,
    micSupported,
    micMuted,
  ]);

  // Gentle idle typewriter prompt rotation below the robot when resting
  useEffect(() => {
    if (
      !isOpen ||
      phase !== 'open' ||
      tutorialMode !== 'none' ||
      expression !== 'idle' ||
      isListening ||
      isSpeaking ||
      consentPromptOpen ||
      Boolean(pendingClarification) ||
      resultCards.length > 0 ||
      inputValue.trim().length > 0
    ) {
      return;
    }

    const keys = [
      'vybo.idlePrompt1',
      'vybo.idlePrompt2',
      'vybo.idlePrompt3',
      'vybo.idlePrompt4',
      'vybo.idlePrompt5',
      'vybo.idlePrompt6',
    ] as const;

    const timer = window.setInterval(
      () => {
        if (hasActiveResponseLock) {
          setHasActiveResponseLock(false);
        }
        idlePromptIndexRef.current =
          (idlePromptIndexRef.current + 1) % keys.length;
        setPromptText(t(keys[idlePromptIndexRef.current]));
      },
      reducedMotion ? 7000 : 5400
    );

    return () => window.clearInterval(timer);
  }, [
    isOpen,
    phase,
    tutorialMode,
    expression,
    isListening,
    isSpeaking,
    consentPromptOpen,
    pendingClarification,
    resultCards.length,
    inputValue,
    hasActiveResponseLock,
    reducedMotion,
    t,
  ]);

  const speakIfEnabled = useCallback(
    async (text: string, lang: AppLanguage): Promise<void> => {
      if (!autoSpeakEnabled || !vybe.settings.vyboVoiceEnabled) return;
      // Pause active microphone before VYBO speaks so it never hears itself
      if (listeningCtrlRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setHearingSpeech(false);
        setMicLevel(0);
      }
      await speakVyboReply({
        text,
        language: lang,
        volume: vybe.settings.vyboVoiceVolume ?? 0.9,
        voiceName: vybe.settings.vyboVoiceName || 'Puck',
        useGeminiTts: Boolean(capabilities?.features.geminiTts),
        onSpeakingChange: (speaking, pulse) => {
          setIsSpeaking(speaking);
          setSpeakingPulse(pulse);
        },
      });
      ttsCooldownUntilRef.current = Date.now() + 360;
    },
    [
      autoSpeakEnabled,
      capabilities?.features.geminiTts,
      vybe.settings.vyboVoiceEnabled,
      vybe.settings.vyboVoiceName,
      vybe.settings.vyboVoiceVolume,
    ]
  );

  const buildActionContext = useCallback((): VyboActionContext => {
    return {
      language,
      userAuthenticated: Boolean(vybe.user),
      spotifyStatus: vybe.spotifyStatus,
      currentTrack: vybe.currentTrack,
      isPlaying: vybe.isPlaying,
      duration: vybe.duration,
      getPlaybackTimingSnapshot: vybe.getPlaybackTimingSnapshot,
      queue: vybe.queue,
      queueIndex: vybe.queueIndex,
      manualQueue: vybe.manualQueue,
      shuffle: vybe.shuffle,
      repeat: vybe.repeat,
      isMuted: vybe.isMuted,
      settings: vybe.settings,
      activeView: vybe.activeView,
      activeRoomId: vybe.activeRoomId,
      playlists: vybe.playlists,
      spotifyPlaylists: vybe.homeFeed?.playlists || [],
      favorites: vybe.favorites,
      localAudioTracks: vybe.localAudioTracks,
      getTrackById: vybe.getTrackById,
      registerTracks: vybe.registerTracks,
      isFavoriteTrack: vybe.isFavoriteTrack,
      togglePlay: vybe.togglePlay,
      playTrack: vybe.playTrack,
      playTrackList: vybe.playTrackList,
      playPlaylist: vybe.playPlaylist,
      nextTrack: vybe.nextTrack,
      prevTrack: vybe.prevTrack,
      seek: vybe.seek,
      toggleShuffle: vybe.toggleShuffle,
      cycleRepeat: vybe.cycleRepeat,
      setVolume: vybe.setVolume,
      toggleMute: vybe.toggleMute,
      playNext: vybe.playNext,
      addToQueue: vybe.addToQueue,
      addTracksToQueue: vybe.addTracksToQueue,
      removeManualQueueItem: vybe.removeManualQueueItem,
      moveManualQueueItem: vybe.moveManualQueueItem,
      clearManualQueue: vybe.clearManualQueue,
      removeFromQueue: vybe.removeFromQueue,
      moveQueueItem: vybe.moveQueueItem,
      clearUpcomingQueue: vybe.clearUpcomingQueue,
      shuffleQueueTracks: vybe.shuffleQueueTracks,
      applyServerPlaylistSync: vybe.applyServerPlaylistSync,
      setRequestedRankingsTarget: vybe.setRequestedRankingsTarget,
      toggleFavoriteTrack: vybe.toggleFavoriteTrack,
      createPlaylist: vybe.createPlaylist,
      addTrackToPlaylist: vybe.addTrackToPlaylist,
      navigateTo: vybe.navigateTo,
      setHomeSurfaceMode: vybe.setHomeSurfaceMode,
      setSearchQuery: vybe.setSearchQuery,
      setVisualMode: vybe.setVisualMode,
      getVisualStateSnapshot: vybe.getVisualStateSnapshot,
      isMobileViewport: vybe.isMobileViewport,
      isSettingsDirty: vybe.settingsDirty,
      closeMobileNowPlaying: vybe.closeMobileNowPlaying,
      setLayoutPreset: vybe.setLayoutPreset,
      setIsQueueOpen: vybe.setIsQueueOpen,
      updateSettings: vybe.updateSettings,
      setActiveRoomId: vybe.setActiveRoomId,
      setRequestedReplayRange: vybe.setRequestedReplayRange,
      awaitPlaybackOutcome: vybe.awaitPlaybackOutcome,
      podcastLibrary: vybe.podcastLibrary,
      refreshPodcastLibrary: vybe.refreshPodcastLibrary,
      followPodcastShow: vybe.followPodcastShow,
      unfollowPodcastShow: vybe.unfollowPodcastShow,
      savePodcastEpisodeAction: vybe.savePodcastEpisodeAction,
      unsavePodcastEpisodeAction: vybe.unsavePodcastEpisodeAction,
      playPodcastEpisode: vybe.playPodcastEpisode,
      skipForwardSec: vybe.skipForwardSec,
      skipBackwardSec: vybe.skipBackwardSec,
      podcastPlaybackSpeed: vybe.podcastPlaybackSpeed,
      setPodcastPlaybackSpeed: vybe.setPodcastPlaybackSpeed,
      podcastMediaMode: vybe.podcastMediaMode,
      setPodcastMediaMode: vybe.setPodcastMediaMode,
      setPodcastVideoCompact: vybe.setPodcastVideoCompact,
      podcastVideoResolution: vybe.podcastVideoResolution,
      resolveVideoForCurrentPodcast: vybe.resolveVideoForCurrentPodcast,
      selectPodcastVideoSource: vybe.selectPodcastVideoSource,
      setPodcastSearchQuery: vybe.setPodcastSearchQuery,
      setRequestedPodcastSection: vybe.setRequestedPodcastSection,
      setRequestedReplayCategory: vybe.setRequestedReplayCategory,
      conversationContext: conversationContextRef.current,
    };
  }, [vybe, language]);

  const handleOutcome = useCallback(
    async (
      seq: number,
      result: VyboExecutionResult,
      replyLang: AppLanguage
    ) => {
      if (seq !== requestSeqRef.current) return;

      if (result.contextPatch) {
        conversationContextRef.current = {
          ...conversationContextRef.current,
          ...result.contextPatch,
        };
      } else if (result.ok) {
        conversationContextRef.current = {
          ...conversationContextRef.current,
          awaitingField: undefined,
        };
      }

      setExpression(result.expression);
      setHasActiveResponseLock(true);
      setPromptText(result.message);
      setPendingClarification(result.pendingClarification ?? null);
      setResultCards(Array.isArray(result.resultCards) ? result.resultCards : []);
      setHistory((prev) => [
        ...prev.slice(-5),
        { role: 'assistant', text: result.message },
      ]);

      if (result.expression === 'success') playSfx('success');
      else if (result.expression === 'worried') playSfx('worried');
      else if (result.expression === 'confused') playSfx('confused');

      await speakIfEnabled(result.message, replyLang);
      if (seq !== requestSeqRef.current) return;

      // Stay persistently open after every command until user explicitly dismisses VYBO
      if (result.dismiss === true) {
        closeWithSignatureAnimation();
      }
    },
    [closeWithSignatureAnimation, playSfx, speakIfEnabled]
  );

  const runUtterance = useCallback(
    async (rawUtterance: string) => {
      const utterance = rawUtterance.trim();
      if (!utterance || tutorialModeRef.current !== 'none') return;

      clearPendingTimers();
      if (listeningCtrlRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
      }
      listeningIsHandsFreeRef.current = false;
      setIsListening(false);
      setHearingSpeech(false);
      setMicLevel(0);
      cancelVyboSpeech();
      setIsSpeaking(false);
      setSpeakingPulse(0);

      const seq = ++requestSeqRef.current;
      setInputValue('');
      setResultCards([]);
      setExpression('processing');
      setHasActiveResponseLock(true);
      setPromptText(t('vybo.processing'));
      playSfx('processing');

      const nextHistory: ConversationTurn[] = [
        ...history.slice(-5),
        { role: 'user', text: utterance },
      ];
      setHistory(nextHistory);

      const localFallbackIntent = tryDeterministicParse(
        utterance,
        resolvedVoiceLang,
        pendingClarification,
        conversationContextRef.current
      );

      let resolvedIntent: VyboStructuredIntent | null = null;
      let resolvedAssistantPayload: VyboAssistantResponsePayload | null = null;

      const manualQueueSnapshot = vybe.manualQueue.map((m) => {
        const tr = vybe.getTrackById(m.trackId);
        return {
          uid: m.uid,
          trackId: m.trackId,
          title: tr?.title || m.trackId,
          artistName: tr?.artistName || '',
        };
      });
      const upcomingStart = vybe.queueIndex >= 0 ? vybe.queueIndex + 1 : 0;
      const upcomingQueueSnapshot = vybe.queue.slice(upcomingStart).map((tid) => {
        const tr = vybe.getTrackById(tid);
        return {
          trackId: tid,
          title: tr?.title || tid,
          artistName: tr?.artistName || '',
        };
      });

      try {
        const res = await fetch('/api/vybo/interpret', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({
            utterance,
            language: resolvedVoiceLang,
            pendingClarification,
            conversationHistory: nextHistory.slice(-4),
            contextSummary: {
              language: resolvedVoiceLang,
              activeView: vybe.activeView,
              visualMode: vybe.settings.visualMode,
              layoutPreset: vybe.settings.layoutPreset,
              isPlaying: vybe.isPlaying,
              volumePct: Math.round((vybe.settings.volume ?? 0.75) * 100),
              isMuted: vybe.isMuted,
              shuffle: vybe.shuffle,
              repeat: vybe.repeat,
              podcastPlaybackSpeed: vybe.podcastPlaybackSpeed,
              podcastMediaMode: vybe.podcastMediaMode,
              spotifyAuthenticated: Boolean(vybe.spotifyStatus?.authenticated),
              activeRoomId: vybe.activeRoomId,
              currentTrack: vybe.currentTrack
                ? {
                    id: vybe.currentTrack.id,
                    title: vybe.currentTrack.title,
                    artist: vybe.currentTrack.artistName,
                    album: vybe.currentTrack.albumTitle,
                    releaseDate: vybe.currentTrack.releaseDate,
                    spotifyId: vybe.currentTrack.spotifyId,
                    isrc: vybe.currentTrack.isrc,
                    artwork: vybe.currentTrack.artwork,
                    duration: vybe.currentTrack.duration,
                    sourceType: vybe.currentTrack.sourceType,
                  }
                : null,
              queueSnapshot: {
                currentTrackId: vybe.currentTrack?.id || null,
                manualQueue: manualQueueSnapshot,
                upcomingQueue: upcomingQueueSnapshot,
                totalCount:
                  manualQueueSnapshot.length + upcomingQueueSnapshot.length,
              },
              playlistNames: [
                ...vybe.playlists.map((p) => p.name),
                ...(vybe.homeFeed?.playlists || []).map((p) => p.title),
              ].slice(0, 25),
              localTrackCount: vybe.localAudioTracks.length,
              conversationContext: conversationContextRef.current,
            },
          }),
        });

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          message?: string;
          intent?: VyboStructuredIntent;
          assistantResult?: VyboAssistantResponsePayload;
        } | null;

        if (seq !== requestSeqRef.current) return;

        if (res.ok && data?.assistantResult) {
          resolvedAssistantPayload = data.assistantResult;
        } else if (res.ok && data?.intent) {
          resolvedIntent = data.intent;
        } else if (
          localFallbackIntent &&
          res.status !== 401 &&
          res.status !== 403
        ) {
          resolvedIntent = localFallbackIntent;
        } else {
          let errMsg = data?.message?.trim() || '';
          let expr: VyboExpression = 'worried';

          if (res.status === 401) {
            errMsg =
              errMsg ||
              (resolvedVoiceLang === 'es'
                ? 'Tu sesión expiró. Inicia sesión de nuevo para usar VYBO.'
                : 'Your session expired. Sign in again to use VYBO.');
          } else if (res.status === 403) {
            errMsg =
              errMsg ||
              (resolvedVoiceLang === 'es'
                ? 'Petición rechazada por seguridad de origen. Recarga la página e inténtalo otra vez.'
                : 'Request rejected by origin security check. Reload the page and try again.');
          } else if (res.status === 429) {
            errMsg =
              errMsg ||
              (resolvedVoiceLang === 'es'
                ? 'Demasiadas peticiones al asistente. Espera unos segundos o usa un comando directo.'
                : 'Too many assistant requests. Wait a few seconds or use a direct command.');
          } else if (
            data?.error === 'INVALID_AI_RESPONSE' ||
            data?.error === 'EMPTY_AI_RESPONSE'
          ) {
            expr = 'confused';
            errMsg =
              errMsg ||
              (resolvedVoiceLang === 'es'
                ? 'No pude interpretar esa frase con claridad. Prueba con el título o una orden directa.'
                : 'I could not interpret that phrase clearly. Try the title or a direct command.');
          } else if (!errMsg) {
            errMsg = t('vybo.errorServerUnavailable');
          }

          await handleOutcome(
            seq,
            {
              ok: false,
              expression: expr,
              autoClose: false,
              message: errMsg,
              pendingClarification: null,
            },
            resolvedVoiceLang
          );
          return;
        }
      } catch {
        if (seq !== requestSeqRef.current) return;
        if (localFallbackIntent) {
          resolvedIntent = localFallbackIntent;
        } else {
          await handleOutcome(
            seq,
            {
              ok: false,
              expression: 'worried',
              autoClose: false,
              message: t('vybo.errorConnection'),
              pendingClarification: null,
            },
            resolvedVoiceLang
          );
          return;
        }
      }

      if (seq !== requestSeqRef.current) return;

      if (resolvedAssistantPayload) {
        try {
          const execResult = await executeVyboAssistantPayload(
            resolvedAssistantPayload,
            buildActionContext()
          );
          await handleOutcome(
            seq,
            execResult,
            resolvedAssistantPayload.language || resolvedVoiceLang
          );
        } catch (execErr) {
          if (seq !== requestSeqRef.current) return;
          const execMessage =
            execErr instanceof Error && execErr.message.trim()
              ? execErr.message.trim()
              : t('vybo.errorServerUnavailable');
          await handleOutcome(
            seq,
            {
              ok: false,
              expression: 'worried',
              autoClose: false,
              message: execMessage,
              pendingClarification: null,
            },
            resolvedAssistantPayload.language || resolvedVoiceLang
          );
        }
        return;
      }

      if (!resolvedIntent) return;

      try {
        const execResult = await executeVyboIntent(
          resolvedIntent,
          buildActionContext(),
          pendingClarification
        );
        await handleOutcome(
          seq,
          execResult,
          resolvedIntent.language || resolvedVoiceLang
        );
      } catch (execErr) {
        if (seq !== requestSeqRef.current) return;
        const execMessage =
          execErr instanceof Error && execErr.message.trim()
            ? execErr.message.trim()
            : t('vybo.errorServerUnavailable');
        await handleOutcome(
          seq,
          {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: execMessage,
            pendingClarification: null,
          },
          resolvedIntent.language || resolvedVoiceLang
        );
      }
    },
    [
      buildActionContext,
      clearPendingTimers,
      handleOutcome,
      history,
      pendingClarification,
      playSfx,
      resolvedVoiceLang,
      t,
      vybe.activeRoomId,
      vybe.activeView,
      vybe.currentTrack,
      vybe.getTrackById,
      vybe.homeFeed?.playlists,
      vybe.isMuted,
      vybe.isPlaying,
      vybe.localAudioTracks.length,
      vybe.manualQueue,
      vybe.playlists,
      vybe.podcastMediaMode,
      vybe.podcastPlaybackSpeed,
      vybe.queue,
      vybe.queueIndex,
      vybe.repeat,
      vybe.settings.layoutPreset,
      vybe.settings.visualMode,
      vybe.settings.volume,
      vybe.shuffle,
      vybe.spotifyStatus?.authenticated,
    ]
  );

  // Continuous Hands-Free Conversational Listener Effect
  const canRunHandsFreeLoop =
    isOpen &&
    phase === 'open' &&
    tutorialMode === 'none' &&
    micSupported &&
    !voiceEnvDiag.blockingReason &&
    handsFreeEnabled &&
    handsFreeConsentGranted &&
    !micMuted &&
    !isInputFocused &&
    !isTabHidden &&
    !isSpeaking &&
    expression !== 'processing' &&
    !consentPromptOpen;

  useEffect(() => {
    if (!canRunHandsFreeLoop) {
      if (handsFreeTimerRef.current !== null) {
        window.clearTimeout(handsFreeTimerRef.current);
        handsFreeTimerRef.current = null;
      }
      if (listeningCtrlRef.current && listeningIsHandsFreeRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('idle');
        setHearingSpeech(false);
        setMicLevel(0);
      }
      return;
    }

    if (listeningCtrlRef.current) return;

    let cancelled = false;
    const waitMs = Math.max(180, ttsCooldownUntilRef.current - Date.now());
    handsFreeTimerRef.current = window.setTimeout(() => {
      handsFreeTimerRef.current = null;
      if (cancelled || listeningCtrlRef.current) return;

      void (async () => {
        const attemptSeq = ++listeningAttemptSeqRef.current;
        let endedDuringStartup = false;
        listeningIsHandsFreeRef.current = true;
        setVoiceState('requesting_permission');
        setVoiceErrorCode(null);
        setHearingSpeech(false);
        setMicPermissionError(null);

        const ctrl = await startVyboListening({
          language: resolvedVoiceLang,
          serverTranscriptionAvailable: Boolean(
            capabilities?.features.serverTranscription
          ),
          preferredDeviceId: preferredMicDeviceId,
          handsFreeMode: true,
          silenceTimeoutMs,
          onStateChange: (nextState) => {
            if (cancelled || attemptSeq !== listeningAttemptSeqRef.current) return;
            setVoiceState(nextState);
            if (nextState === 'listening') {
              setIsListening(true);
            } else {
              setIsListening(false);
            }
          },
          onSpeechStateChange: (hearing) => {
            if (!cancelled && attemptSeq === listeningAttemptSeqRef.current) {
              setHearingSpeech(hearing);
              if (hearing) {
                handsFreeEmptyRetryRef.current = 0;
                setExpression((cur) => (cur === 'idle' ? 'listening' : cur));
              }
            }
          },
          onAmplitude: (rms) => {
            if (!cancelled && attemptSeq === listeningAttemptSeqRef.current) {
              setMicLevel(rms);
            }
          },
          onInterimText: (text) => {
            if (!cancelled && attemptSeq === listeningAttemptSeqRef.current) {
              handsFreeEmptyRetryRef.current = 0;
              setInputValue(text);
            }
          },
          onNotice: (msg) => {
            if (!cancelled && attemptSeq === listeningAttemptSeqRef.current) {
              setMicPermissionError(msg);
            }
          },
          onFinalTranscript: (transcript) => {
            endedDuringStartup = true;
            listeningCtrlRef.current = null;
            listeningIsHandsFreeRef.current = false;
            handsFreeEmptyRetryRef.current = 0;
            setIsListening(false);
            setVoiceState('processing');
            setVoiceErrorCode(null);
            setHearingSpeech(false);
            setMicLevel(0);
            if (!cancelled && attemptSeq === listeningAttemptSeqRef.current) {
              playSfx('listening_stop');
              void runUtterance(transcript);
            }
          },
          onError: (code, msg) => {
            endedDuringStartup = true;
            listeningCtrlRef.current = null;
            listeningIsHandsFreeRef.current = false;
            setIsListening(false);
            setHearingSpeech(false);
            setMicLevel(0);
            if (cancelled || attemptSeq !== listeningAttemptSeqRef.current) return;

            setVoiceErrorCode(code);

            if (code === 'NO_SPEECH_DETECTED') {
              // Avoid infinite mic spin loops on mobile/PWA if SpeechRecognition ends repeatedly with 0 audio
              handsFreeEmptyRetryRef.current += 1;
              if (handsFreeEmptyRetryRef.current <= (voiceEnvDiag.isMobile ? 2 : 5)) {
                ttsCooldownUntilRef.current =
                  Date.now() +
                  Math.min(2000, 650 + handsFreeEmptyRetryRef.current * 450);
                setVoiceState('idle');
                setHandsFreeCycleNonce((n) => n + 1);
                return;
              }
              updateSettingsRef.current({ vyboHandsFreeEnabled: false });
              setVoiceState('error');
              setMicPermissionError(msg);
              return;
            }
            if (
              code === 'MIC_PERMISSION_DENIED' ||
              code === 'MIC_POLICY_BLOCKED' ||
              code === 'MIC_UNAVAILABLE' ||
              code === 'TRANSCRIPTION_UNAVAILABLE'
            ) {
              updateSettingsRef.current({ vyboHandsFreeEnabled: false });
              playSfx('worried');
              setExpression('worried');
              setVoiceState(
                code === 'MIC_POLICY_BLOCKED' || code === 'TRANSCRIPTION_UNAVAILABLE'
                  ? 'unavailable'
                  : 'error'
              );
              setMicPermissionError(msg);
              setPromptText(
                code === 'MIC_PERMISSION_DENIED' ? t('vybo.handsFreePermDenied') : msg
              );
              return;
            }
            if (code === 'ABORTED') {
              setVoiceState('idle');
              return;
            }
            setVoiceState('error');
            setMicPermissionError(msg);
          },
        });

        if (cancelled || attemptSeq !== listeningAttemptSeqRef.current) {
          ctrl.cancel();
        } else if (!endedDuringStartup) {
          listeningCtrlRef.current = ctrl;
          void refreshAudioInputs();
        }
      })();
    }, waitMs);

    return () => {
      cancelled = true;
      if (handsFreeTimerRef.current !== null) {
        window.clearTimeout(handsFreeTimerRef.current);
        handsFreeTimerRef.current = null;
      }
    };
  }, [
    canRunHandsFreeLoop,
    handsFreeCycleNonce,
    capabilities?.features.serverTranscription,
    playSfx,
    preferredMicDeviceId,
    refreshAudioInputs,
    resolvedVoiceLang,
    runUtterance,
    silenceTimeoutMs,
    t,
    voiceEnvDiag.isMobile,
  ]);

  const handleToggleListening = useCallback(async () => {
    if (tutorialModeRef.current !== 'none') return;

    if (isListening || voiceState === 'requesting_permission') {
      playSfx('listening_stop');
      if (voiceState === 'requesting_permission') {
        listeningAttemptSeqRef.current += 1;
        if (listeningCtrlRef.current) {
          listeningCtrlRef.current.cancel();
          listeningCtrlRef.current = null;
        }
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('idle');
        setHearingSpeech(false);
        setMicLevel(0);
      } else if (listeningCtrlRef.current) {
        listeningCtrlRef.current.stop();
      }
      return;
    }

    // Explicitly unmute mic if user manually presses talk
    if (micMuted) {
      updateSettingsRef.current({ vyboMicMuted: false });
      if (handsFreeEnabled && handsFreeConsentGranted) {
        return;
      }
    }

    clearPendingTimers();
    cancelVyboSpeech();
    setIsSpeaking(false);
    setSpeakingPulse(0);
    setMicPermissionError(null);
    setVoiceErrorCode(null);
    listeningIsHandsFreeRef.current = false;
    handsFreeEmptyRetryRef.current = 0;

    // Show honest requesting_permission state UNTIL actual capture/SpeechRecognition starts!
    setIsListening(false);
    setVoiceState('requesting_permission');
    setHearingSpeech(false);
    setHasActiveResponseLock(true);
    setPromptText(t('vybo.micRequestingPermission'));
    setInputValue('');

    const attemptSeq = ++listeningAttemptSeqRef.current;
    let startedSoundPlayed = false;
    let endedDuringStartup = false;

    const ctrl = await startVyboListening({
      language: resolvedVoiceLang,
      serverTranscriptionAvailable: Boolean(
        capabilities?.features.serverTranscription
      ),
      preferredDeviceId: preferredMicDeviceId,
      silenceTimeoutMs,
      onStateChange: (nextState) => {
        if (attemptSeq !== listeningAttemptSeqRef.current) return;
        setVoiceState(nextState);
        if (nextState === 'listening') {
          setIsListening(true);
          setExpression('listening');
          setPromptText(t('vybo.listeningPrompt'));
          if (!startedSoundPlayed) {
            startedSoundPlayed = true;
            playSfx('listening_start');
          }
        } else if (nextState === 'processing') {
          setIsListening(false);
          setExpression('processing');
          setPromptText(t('vybo.processing'));
        } else {
          setIsListening(false);
        }
      },
      onSpeechStateChange: (hearing) => {
        if (attemptSeq === listeningAttemptSeqRef.current) {
          setHearingSpeech(hearing);
        }
      },
      onAmplitude: (rms) => {
        if (attemptSeq === listeningAttemptSeqRef.current) {
          setMicLevel(rms);
        }
      },
      onInterimText: (text) => {
        if (attemptSeq === listeningAttemptSeqRef.current) {
          setInputValue(text);
        }
      },
      onNotice: (msg) => {
        if (attemptSeq === listeningAttemptSeqRef.current) {
          setMicPermissionError(msg);
        }
      },
      onFinalTranscript: (transcript) => {
        endedDuringStartup = true;
        if (attemptSeq !== listeningAttemptSeqRef.current) return;
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('processing');
        setVoiceErrorCode(null);
        setHearingSpeech(false);
        setMicLevel(0);
        playSfx('listening_stop');
        void runUtterance(transcript);
      },
      onError: (code, msg) => {
        endedDuringStartup = true;
        if (attemptSeq !== listeningAttemptSeqRef.current) return;
        listeningCtrlRef.current = null;
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setHearingSpeech(false);
        setMicLevel(0);
        if (code === 'ABORTED') {
          setVoiceState('idle');
          return;
        }
        setVoiceErrorCode(code);
        setVoiceState(
          code === 'MIC_POLICY_BLOCKED' || code === 'TRANSCRIPTION_UNAVAILABLE'
            ? 'unavailable'
            : 'error'
        );
        setMicPermissionError(msg);
        playSfx(code === 'NO_SPEECH_DETECTED' ? 'confused' : 'worried');
        setExpression(code === 'NO_SPEECH_DETECTED' ? 'confused' : 'worried');
        setPromptText(msg);
      },
    });

    if (attemptSeq !== listeningAttemptSeqRef.current) {
      ctrl.cancel();
      return;
    }
    if (!endedDuringStartup) {
      listeningCtrlRef.current = ctrl;
      void refreshAudioInputs();
    }
  }, [
    capabilities?.features.serverTranscription,
    clearPendingTimers,
    handsFreeConsentGranted,
    handsFreeEnabled,
    isListening,
    micMuted,
    playSfx,
    preferredMicDeviceId,
    refreshAudioInputs,
    resolvedVoiceLang,
    runUtterance,
    silenceTimeoutMs,
    t,
    voiceState,
  ]);

  const handleToggleMicMute = useCallback(() => {
    const nextMuted = !vybe.settings.vyboMicMuted;
    if (nextMuted) {
      listeningAttemptSeqRef.current += 1;
      if (listeningCtrlRef.current) {
        listeningCtrlRef.current.cancel();
        listeningCtrlRef.current = null;
      }
      listeningIsHandsFreeRef.current = false;
      setIsListening(false);
      setVoiceState('idle');
      setHearingSpeech(false);
      setMicLevel(0);
    }
    vybe.updateSettings({ vyboMicMuted: nextMuted });
  }, [vybe]);

  const handleToggleHandsFree = useCallback(() => {
    if (!micSupported) return;
    if (handsFreeEnabled) {
      if (listeningIsHandsFreeRef.current || voiceState === 'requesting_permission') {
        listeningAttemptSeqRef.current += 1;
        if (listeningCtrlRef.current && listeningIsHandsFreeRef.current) {
          listeningCtrlRef.current.cancel();
          listeningCtrlRef.current = null;
        }
        listeningIsHandsFreeRef.current = false;
        setIsListening(false);
        setVoiceState('idle');
        setHearingSpeech(false);
        setMicLevel(0);
      }
      setConsentPromptOpen(false);
      vybe.updateSettings({ vyboHandsFreeEnabled: false });
      return;
    }
    if (!handsFreeConsentGranted) {
      setConsentPromptOpen(true);
      return;
    }
    vybe.updateSettings({ vyboHandsFreeEnabled: true, vyboMicMuted: false });
  }, [handsFreeConsentGranted, handsFreeEnabled, micSupported, vybe]);

  const handleAcceptConsent = useCallback(() => {
    setConsentPromptOpen(false);
    vybe.updateSettings({
      vyboHandsFreeConsentGranted: true,
      vyboHandsFreeEnabled: true,
      vyboMicMuted: false,
    });
  }, [vybe]);

  const handleDeclineConsent = useCallback(() => {
    setConsentPromptOpen(false);
    vybe.updateSettings({
      vyboHandsFreeEnabled: false,
    });
  }, [vybe]);

  const handleSelectClarification = useCallback(
    async (opt: VyboClarificationOption, idx: number) => {
      if (opt.payload?.confirmUtterance) {
        setPendingClarification(null);
        await runUtterance(opt.payload.confirmUtterance);
        return;
      }
      if (
        pendingClarification?.kind === 'confirm_action' &&
        opt.payload?.rejectRetry
      ) {
        clearPendingTimers();
        const seq = ++requestSeqRef.current;
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'idle',
            autoClose: false,
            pendingClarification: null,
            message:
              resolvedVoiceLang === 'es'
                ? 'Operación cancelada. No hice cambios.'
                : 'Cancelled. No changes were made.',
          },
          resolvedVoiceLang
        );
        return;
      }

      clearPendingTimers();
      const seq = ++requestSeqRef.current;
      setExpression('processing');
      setHasActiveResponseLock(true);
      setPromptText(t('vybo.processing'));
      playSfx('processing');

      try {
        const execResult = await executeVyboIntent(
          {
            action: 'clarify',
            language: resolvedVoiceLang,
            confidence: 1,
            clarificationChoiceIndex: idx,
          },
          buildActionContext(),
          pendingClarification
        );
        await handleOutcome(seq, execResult, resolvedVoiceLang);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        await handleOutcome(
          seq,
          {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message:
              err instanceof Error && err.message.trim()
                ? err.message.trim()
                : t('vybo.errorServerUnavailable'),
            pendingClarification: null,
          },
          resolvedVoiceLang
        );
      }
    },
    [
      buildActionContext,
      clearPendingTimers,
      handleOutcome,
      pendingClarification,
      playSfx,
      resolvedVoiceLang,
      runUtterance,
      t,
    ]
  );

  const handlePlayResultCard = useCallback(
    async (card: VyboResultCard) => {
      clearPendingTimers();
      const seq = ++requestSeqRef.current;

      if (card.kind === 'artist') {
        vybe.setVisualMode('normal');
        if (card.rankingsTarget) {
          vybe.setRequestedRankingsTarget(card.rankingsTarget);
          vybe.navigateTo('rankings');
        } else {
          vybe.navigateTo('artist', {
            artistId: card.artistId || undefined,
            artistName: card.artistName || card.title,
          });
        }
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'success',
            autoClose: false,
            message:
              resolvedVoiceLang === 'es'
                ? `Abriendo perfil de ${card.artistName || card.title}.`
                : `Opening ${card.artistName || card.title}.`,
          },
          resolvedVoiceLang
        );
        return;
      }

      if (card.kind === 'album' || card.kind === 'ranking') {
        if (card.rankingsTarget) {
          vybe.setVisualMode('normal');
          vybe.setRequestedRankingsTarget(card.rankingsTarget);
          vybe.navigateTo('rankings');
          await handleOutcome(
            seq,
            {
              ok: true,
              expression: 'success',
              autoClose: false,
              message:
                resolvedVoiceLang === 'es'
                  ? `Abriendo ${card.title} en Rankings.`
                  : `Opening ${card.title} in Rankings.`,
            },
            resolvedVoiceLang
          );
          return;
        }
        if (card.tracks && card.tracks.length > 0) {
          vybe.registerTracks(card.tracks);
          vybe.playTrackList(card.tracks, 0, false, card.title);
          const outcome = await vybe.awaitPlaybackOutcome(card.tracks[0].id, 5500);
          if (seq !== requestSeqRef.current) return;
          await handleOutcome(
            seq,
            outcome.ok
              ? {
                  ok: true,
                  expression: 'success',
                  autoClose: false,
                  message:
                    resolvedVoiceLang === 'es'
                      ? `Reproduciendo «${card.title}».`
                      : `Playing "${card.title}".`,
                }
              : {
                  ok: false,
                  expression: 'worried',
                  autoClose: false,
                  message:
                    outcome.error ||
                    (resolvedVoiceLang === 'es'
                      ? 'No se pudo iniciar la reproducción.'
                      : 'Playback could not be started.'),
                  resultCards,
                },
            resolvedVoiceLang
          );
          return;
        }
        if (card.albumId) {
          vybe.setVisualMode('normal');
          vybe.navigateTo('album', { albumId: card.albumId });
          await handleOutcome(
            seq,
            {
              ok: true,
              expression: 'success',
              autoClose: false,
              message:
                resolvedVoiceLang === 'es'
                  ? `Abriendo álbum «${card.title}».`
                  : `Opening album "${card.title}".`,
            },
            resolvedVoiceLang
          );
          return;
        }
      }

      if (card.kind === 'playlist' && card.playlistId) {
        if (card.tracks && card.tracks.length > 0) {
          vybe.registerTracks(card.tracks);
          vybe.playTrackList(card.tracks, 0, false, card.title);
        } else if (!card.isSpotifyPlaylist) {
          vybe.playPlaylist(card.playlistId, 0);
        } else {
          vybe.setVisualMode('normal');
          vybe.navigateTo('playlist', { playlistId: card.playlistId });
        }
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'success',
            autoClose: false,
            message:
              resolvedVoiceLang === 'es'
                ? `Abriendo playlist «${card.title}».`
                : `Opening playlist "${card.title}".`,
          },
          resolvedVoiceLang
        );
        return;
      }

      if (card.kind === 'podcast' && card.podcast) {
        vybe.setVisualMode('normal');
        vybe.navigateTo('podcast', {
          podcastId: card.podcast.id,
          podcastFeedUrl: card.podcast.feedUrl,
        });
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'success',
            autoClose: false,
            message:
              resolvedVoiceLang === 'es'
                ? `Abriendo podcast «${card.podcast.title}».`
                : `Opening podcast "${card.podcast.title}".`,
          },
          resolvedVoiceLang
        );
        return;
      }

      setExpression('processing');
      setHasActiveResponseLock(true);
      setPromptText(t('vybo.processing'));
      playSfx('processing');

      if (card.kind === 'video_source' && card.videoSource) {
        const ep = card.episode;
        if (ep) {
          await vybe.playPodcastEpisode(ep, [ep], true, { startInVideo: true });
        } else {
          vybe.setPodcastMediaMode('video');
        }
        vybe.selectPodcastVideoSource(card.videoSource.id);
        vybe.setVisualMode('normal');
        vybe.navigateTo('home');
        vybe.closeMobileNowPlaying();
        if (seq !== requestSeqRef.current) return;
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'success',
            autoClose: false,
            pendingClarification: null,
            message:
              resolvedVoiceLang === 'es'
                ? `Reproduciendo vídeo «${card.videoSource.title || card.title}».`
                : `Playing video "${card.videoSource.title || card.title}".`,
          },
          resolvedVoiceLang
        );
        return;
      }

      if (card.kind === 'episode' && card.episode) {
        await vybe.playPodcastEpisode(card.episode, [card.episode], true);
        const outcome = await vybe.awaitPlaybackOutcome(card.episode.id, 5500);
        if (seq !== requestSeqRef.current) return;
        await handleOutcome(
          seq,
          outcome.ok
            ? {
                ok: true,
                expression: 'success',
                autoClose: false,
                message:
                  resolvedVoiceLang === 'es'
                    ? `Reproduciendo «${card.episode.title}» de ${card.episode.podcastTitle}.`
                    : `Playing "${card.episode.title}" from ${card.episode.podcastTitle}.`,
                contextPatch: {
                  lastPodcastId: card.episode.podcastId,
                  lastPodcastTitle: card.episode.podcastTitle,
                  lastEpisodeId: card.episode.id,
                  lastEpisodeTitle: card.episode.title,
                },
              }
            : {
                ok: false,
                expression: 'worried',
                autoClose: false,
                message:
                  outcome.error ||
                  (resolvedVoiceLang === 'es'
                    ? 'No se pudo iniciar la reproducción del episodio.'
                    : 'Could not start episode playback.'),
                resultCards,
              },
          resolvedVoiceLang
        );
        return;
      }

      let targetTrack =
        card.track ||
        (card.trackId ? vybe.getTrackById(card.trackId) : undefined) ||
        (card.trackId
          ? vybe.localAudioTracks.find((tr) => tr.id === card.trackId)
          : undefined);

      if (
        !targetTrack &&
        card.trackId &&
        card.trackId.startsWith('sp-trk-') &&
        vybe.spotifyStatus?.authenticated
      ) {
        targetTrack = (await fetchSpotifyTrackById(card.trackId)) || undefined;
      }

      if (!targetTrack || targetTrack.isPlayable === false) {
        await handleOutcome(
          seq,
          {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message:
              resolvedVoiceLang === 'es'
                ? `No pude iniciar la reproducción de «${card.title}». Verifica tu conexión o fuente de audio.`
                : `Could not play "${card.title}". Check your connection or audio source.`,
            resultCards,
          },
          resolvedVoiceLang
        );
        return;
      }

      vybe.registerTracks([targetTrack]);
      vybe.playTrack(targetTrack.id, undefined, targetTrack);
      const outcome = await vybe.awaitPlaybackOutcome(targetTrack.id, 5500);

      if (seq !== requestSeqRef.current) return;
      if (outcome.ok) {
        await handleOutcome(
          seq,
          {
            ok: true,
            expression: 'success',
            autoClose: false,
            message:
              resolvedVoiceLang === 'es'
                ? `Reproduciendo «${targetTrack.title}» de ${targetTrack.artistName}.`
                : `Playing "${targetTrack.title}" by ${targetTrack.artistName}.`,
            contextPatch: {
              lastTrackId: targetTrack.id,
              lastTrackTitle: targetTrack.title,
              lastArtist: targetTrack.artistName,
            },
          },
          resolvedVoiceLang
        );
      } else {
        await handleOutcome(
          seq,
          {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message:
              outcome.error ||
              (resolvedVoiceLang === 'es'
                ? 'No se pudo iniciar la reproducción en este dispositivo.'
                : 'Playback could not be started on this device.'),
            resultCards,
          },
          resolvedVoiceLang
        );
      }
    },
    [
      clearPendingTimers,
      handleOutcome,
      playSfx,
      resolvedVoiceLang,
      resultCards,
      t,
      vybe,
    ]
  );

  // Only render VYBO overlay inside authenticated VYBE shell (never on public Landing Page or when Layout Editor is open)
  if (!vybe.user || vybe.isEditingLayout) {
    return null;
  }

  return (
    <VyboOverlay
      open={isOpen}
      phase={phase}
      getLauncherRect={vybe.getVyboLauncherRect}
      expression={expression}
      idleColorRgb={idleColorRgb}
      promptText={promptText}
      onPromptTypingComplete={handlePromptTypingComplete}
      inputValue={inputValue}
      onInputChange={(val) => {
        setInputValue(val);
        if (val.trim()) {
          setHasActiveResponseLock(false);
        }
      }}
      onInputFocusChange={setIsInputFocused}
      onSubmitText={(override) => void runUtterance(override ?? inputValue)}
      isListening={isListening}
      voiceState={voiceState}
      voiceErrorCode={voiceErrorCode}
      hearingSpeech={hearingSpeech}
      micSupported={micSupported}
      onToggleListening={() => void handleToggleListening()}
      onRetryListening={() => void handleToggleListening()}
      micLevel={micLevel}
      isSpeaking={isSpeaking}
      speakingPulse={speakingPulse}
      autoSpeakEnabled={autoSpeakEnabled}
      onToggleAutoSpeak={() =>
        vybe.updateSettings({
          vyboVoiceAutoSpeak: !vybe.settings.vyboVoiceAutoSpeak,
        })
      }
      handsFreeEnabled={handsFreeEnabled}
      handsFreeConsentGranted={handsFreeConsentGranted}
      micMuted={micMuted}
      isInputFocused={isInputFocused}
      isTabHidden={isTabHidden}
      consentPromptOpen={consentPromptOpen}
      onToggleHandsFree={handleToggleHandsFree}
      onToggleMicMute={handleToggleMicMute}
      onAcceptConsent={handleAcceptConsent}
      onDeclineConsent={handleDeclineConsent}
      pendingClarification={pendingClarification}
      onSelectClarification={(opt, idx) =>
        void handleSelectClarification(opt, idx)
      }
      resultCards={resultCards}
      onPlayResultCard={(card) => void handlePlayResultCard(card)}
      onRequestClose={closeWithSignatureAnimation}
      reducedMotion={reducedMotion}
      tutorialActive={tutorialMode !== 'none'}
      tutorialStep={tutorialStep}
      tutorialTotalSteps={TUTORIAL_TOTAL_STEPS}
      tutorialInputValue={tutorialInputValue}
      tutorialFocus={tutorialFocus}
      tutorialSendPulse={tutorialSendPulse}
      tutorialDemoCardVisible={tutorialDemoCardVisible}
      onReplayTutorial={() => startTutorial('replay')}
      onSkipTutorial={handleSkipTutorial}
      onPrevTutorialStep={handlePrevTutorialStep}
      onNextTutorialStep={handleNextTutorialStep}
      audioInputs={audioInputs}
      audioInputsSupported={audioInputsSupported}
      audioLabelsAvailable={audioLabelsAvailable}
      selectedMicDeviceId={vybe.settings.vyboMicDeviceId || ''}
      onSelectMicDevice={(deviceId) => {
        setMicPermissionError(null);
        setVoiceErrorCode(null);
        vybe.updateSettings({ vyboMicDeviceId: deviceId });
      }}
      onRefreshMicDevices={() => void handleExplicitMicDetect()}
      micPermissionError={micPermissionError}
      serverTranscriptionAvailable={Boolean(
        capabilities?.features.serverTranscription
      )}
    />
  );
}
