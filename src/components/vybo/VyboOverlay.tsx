import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
  Disc3,
  ExternalLink,
  ListMusic,
  Loader2,
  Mic,
  MicOff,
  Play,
  Radio,
  RefreshCw,
  Square,
  User,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n/useTranslation';
import type {
  VyboVoiceErrorCode,
  VyboVoiceState,
} from '../../services/vyboVoice';
import {
  RGBTuple,
  VyboAudioInputDevice,
  VyboClarificationOption,
  VyboExpression,
  VyboPendingClarification,
  VyboResultCard,
} from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';
import { VyboCharacter } from './VyboCharacter';
import { VyboTypewriterText } from './VyboTypewriterText';

interface VyboOverlayProps {
  open: boolean;
  phase: 'entering' | 'open' | 'closing';
  getLauncherRect: () => DOMRect | null;
  expression: VyboExpression;
  idleColorRgb: RGBTuple;
  promptText: string;
  onPromptTypingComplete?: (completedText: string) => void;
  inputValue: string;
  onInputChange: (val: string) => void;
  onInputFocusChange: (focused: boolean) => void;
  onSubmitText: (overrideText?: string) => void;
  isListening: boolean;
  voiceState?: VyboVoiceState;
  voiceErrorCode?: VyboVoiceErrorCode | null;
  hearingSpeech: boolean;
  micSupported: boolean;
  onToggleListening: () => void;
  onRetryListening?: () => void;
  micLevel: number;
  isSpeaking: boolean;
  speakingPulse: number;
  autoSpeakEnabled: boolean;
  onToggleAutoSpeak: () => void;
  handsFreeEnabled: boolean;
  handsFreeConsentGranted: boolean;
  micMuted: boolean;
  isInputFocused: boolean;
  isTabHidden: boolean;
  consentPromptOpen: boolean;
  onToggleHandsFree: () => void;
  onToggleMicMute: () => void;
  onAcceptConsent: () => void;
  onDeclineConsent: () => void;
  pendingClarification: VyboPendingClarification | null;
  onSelectClarification: (opt: VyboClarificationOption, index: number) => void;
  resultCards: VyboResultCard[];
  onPlayResultCard: (card: VyboResultCard) => void;
  onRequestClose: () => void;
  reducedMotion: boolean;
  // Interactive tutorial & replay props
  tutorialActive: boolean;
  tutorialStep: number;
  tutorialTotalSteps: number;
  tutorialInputValue: string;
  tutorialFocus: 'input' | 'mic' | null;
  tutorialSendPulse: boolean;
  tutorialDemoCardVisible: boolean;
  onReplayTutorial: () => void;
  onSkipTutorial: () => void;
  onPrevTutorialStep: () => void;
  onNextTutorialStep: () => void;
  // Microphone device selection props
  audioInputs: VyboAudioInputDevice[];
  audioInputsSupported: boolean;
  audioLabelsAvailable: boolean;
  selectedMicDeviceId: string;
  onSelectMicDevice: (deviceId: string) => void;
  onRefreshMicDevices: () => void;
  micPermissionError: string | null;
  serverTranscriptionAvailable: boolean;
}

export function VyboOverlay({
  open,
  phase,
  getLauncherRect,
  expression,
  idleColorRgb,
  promptText,
  onPromptTypingComplete,
  inputValue,
  onInputChange,
  onInputFocusChange,
  onSubmitText,
  isListening,
  voiceState = 'idle',
  voiceErrorCode = null,
  hearingSpeech,
  micSupported,
  onToggleListening,
  onRetryListening,
  micLevel,
  isSpeaking,
  speakingPulse,
  autoSpeakEnabled,
  onToggleAutoSpeak,
  handsFreeEnabled,
  handsFreeConsentGranted,
  micMuted,
  isInputFocused,
  isTabHidden,
  consentPromptOpen,
  onToggleHandsFree,
  onToggleMicMute,
  onAcceptConsent,
  onDeclineConsent,
  pendingClarification,
  onSelectClarification,
  resultCards,
  onPlayResultCard,
  onRequestClose,
  reducedMotion,
  tutorialActive,
  tutorialStep,
  tutorialTotalSteps,
  tutorialInputValue,
  tutorialFocus,
  tutorialSendPulse,
  tutorialDemoCardVisible,
  onReplayTutorial,
  onSkipTutorial,
  onPrevTutorialStep,
  onNextTutorialStep,
  audioInputs,
  audioInputsSupported,
  audioLabelsAvailable,
  selectedMicDeviceId,
  onSelectMicDevice,
  onRefreshMicDevices,
  micPermissionError,
  serverTranscriptionAvailable,
}: VyboOverlayProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const headStageRef = useRef<HTMLDivElement | null>(null);
  const micPopoverRef = useRef<HTMLDivElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);

  const [backdropActive, setBackdropActive] = useState(false);
  const [shellVisible, setShellVisible] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [isMessageOverflowing, setIsMessageOverflowing] = useState(false);
  const [isMessageExpanded, setIsMessageExpanded] = useState(false);
  const [eyesOffset, setEyesOffset] = useState<{
    x: number;
    y: number;
    scale: number;
  } | null>(null);

  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number;
    offsetTop: number;
  }>(() => ({
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    offsetTop: 0,
  }));

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (vv) {
        setViewportMetrics({ height: vv.height, offsetTop: vv.offsetTop });
      } else {
        setViewportMetrics({ height: window.innerHeight, offsetTop: 0 });
      }
    };
    syncViewport();
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [open]);

  // Reset expanded message sheet when text changes or tutorial starts
  useEffect(() => {
    setIsMessageExpanded(false);
  }, [promptText, tutorialActive, open]);

  // Detect overflow inside the fixed-height Message Region cleanly
  useEffect(() => {
    if (!open) {
      setIsMessageOverflowing(false);
      return;
    }
    const el = messageScrollRef.current;
    if (!el) return;

    const measure = () => {
      setIsMessageOverflowing(el.scrollHeight > el.clientHeight + 6);
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
      return () => ro.disconnect();
    }
  }, [open, promptText, viewportMetrics.height]);

  // Close mic selector popover on outside click or tutorial launch
  useEffect(() => {
    if (tutorialActive || !open) {
      setMicMenuOpen(false);
    }
  }, [tutorialActive, open]);

  useEffect(() => {
    if (!micMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        micPopoverRef.current &&
        !micPopoverRef.current.contains(e.target as Node)
      ) {
        setMicMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [micMenuOpen]);

  const computeLauncherFlightOffset = (): {
    x: number;
    y: number;
    scale: number;
  } => {
    const launcherRect = getLauncherRect();
    const headRect = headStageRef.current?.getBoundingClientRect();
    if (
      !launcherRect ||
      !headRect ||
      launcherRect.width <= 0 ||
      launcherRect.height <= 0
    ) {
      // Graceful fallback when launcher isn't currently visible on screen
      return { x: 0, y: -32, scale: 0.72 };
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const isVisibleInViewport =
      launcherRect.bottom >= -12 &&
      launcherRect.top <= vh + 12 &&
      launcherRect.right >= -12 &&
      launcherRect.left <= vw + 12;

    if (!isVisibleInViewport) {
      return { x: 0, y: -32, scale: 0.72 };
    }

    const lx = launcherRect.left + launcherRect.width / 2;
    const ly = launcherRect.top + launcherRect.height / 2;
    const hx = headRect.left + headRect.width / 2;
    const hy = headRect.top + headRect.height / 2;
    const visorWidth = vw >= 640 ? 186 : 158;
    const ratio = Math.max(0.22, Math.min(0.36, launcherRect.width / visorWidth));

    return {
      x: lx - hx,
      y: ly - hy,
      scale: ratio,
    };
  };

  // Single coherent shared-element open/close timeline
  useLayoutEffect(() => {
    if (!open) {
      setBackdropActive(false);
      setShellVisible(false);
      setControlsVisible(false);
      setEyesOffset(null);
      return;
    }

    if (phase === 'entering') {
      if (reducedMotion) {
        setBackdropActive(true);
        setEyesOffset(null);
        setShellVisible(true);
        setControlsVisible(true);
        return;
      }

      const startOffset = computeLauncherFlightOffset();
      setBackdropActive(false);
      setShellVisible(false);
      setControlsVisible(false);
      setEyesOffset(startOffset);

      let tFly: number | null = null;
      let tShell: number | null = null;
      let tControls: number | null = null;
      const raf = window.requestAnimationFrame(() => {
        setBackdropActive(true);
        tFly = window.setTimeout(() => {
          setEyesOffset(null);
        }, 16);
        tShell = window.setTimeout(() => {
          setShellVisible(true);
        }, 145);
        tControls = window.setTimeout(() => {
          setControlsVisible(true);
        }, 235);
      });
      return () => {
        window.cancelAnimationFrame(raf);
        if (tFly !== null) window.clearTimeout(tFly);
        if (tShell !== null) window.clearTimeout(tShell);
        if (tControls !== null) window.clearTimeout(tControls);
      };
    }

    if (phase === 'open') {
      setBackdropActive(true);
      setEyesOffset(null);
      setShellVisible(true);
      setControlsVisible(true);
      return;
    }

    if (phase === 'closing') {
      setControlsVisible(false);
      if (reducedMotion) {
        setShellVisible(false);
        setBackdropActive(false);
        setEyesOffset(null);
        return;
      }

      const backOffset = computeLauncherFlightOffset();
      const tShell = window.setTimeout(() => {
        setShellVisible(false);
        setBackdropActive(false);
      }, 75);
      const tReturn = window.setTimeout(() => {
        setEyesOffset(backOffset);
      }, 95);

      return () => {
        window.clearTimeout(tShell);
        window.clearTimeout(tReturn);
      };
    }
  }, [open, phase, reducedMotion]);

  // Escape to close overlay cleanly (or collapse sub-popovers first)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isMessageExpanded) {
          setIsMessageExpanded(false);
          return;
        }
        if (micMenuOpen) {
          setMicMenuOpen(false);
          return;
        }
        onRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, micMenuOpen, isMessageExpanded, onRequestClose]);

  if (!open || typeof document === 'undefined') return null;

  const isShortViewport = viewportMetrics.height < 590;
  const displayedInputValue = tutorialActive ? tutorialInputValue : inputValue;
  const showSendBtn =
    (tutorialActive && (tutorialInputValue.length > 0 || tutorialSendPulse)) ||
    (!tutorialActive && inputValue.trim().length > 0 && !isListening);

  // Mouse eye tracking active ONLY during steady idle state (disabled during transitions & action states)
  const mouseTrackingEnabled =
    open &&
    phase === 'open' &&
    expression === 'idle' &&
    !reducedMotion &&
    !(tutorialActive && tutorialStep >= 3 && tutorialStep <= 6);

  const selectedMicObj = audioInputs.find(
    (d) => d.deviceId === selectedMicDeviceId
  );
  const selectedMicLabel = selectedMicObj
    ? selectedMicObj.label
    : t('vybo.settingsMicDefault');

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tutorialActive) return;
    if (!inputValue.trim() || expression === 'processing') return;
    onSubmitText();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="VYBO"
      data-no-immersive="true"
      data-testid="vybo-overlay"
      className="fixed inset-x-0 z-[170] flex flex-col items-center justify-center px-4 select-none"
      style={{
        top: `${viewportMetrics.offsetTop}px`,
        height: `${viewportMetrics.height}px`,
      }}
    >
      {/* Dimmed Blurred Backdrop Keeping Live VYBE Canvas & Playback Active Behind */}
      <motion.div
        initial={false}
        animate={{
          opacity: backdropActive ? 1 : 0,
        }}
        transition={{
          duration: reducedMotion ? 0.01 : phase === 'closing' ? 0.3 : 0.34,
          ease: 'easeOut',
        }}
        onClick={onRequestClose}
        className="absolute inset-0 bg-[#04060c]/68 backdrop-blur-xl"
      />

      {/* Top-Left Circular "i" Information Button (Replay Tutorial) */}
      <motion.div
        initial={false}
        animate={{ opacity: controlsVisible ? 1 : 0, y: controlsVisible ? 0 : -8 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
        className="absolute top-[max(0.85rem,env(safe-area-inset-top,0px))] left-4 sm:left-6 z-20 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={onReplayTutorial}
          title={t('vybo.infoTooltip')}
          aria-label={t('vybo.infoTooltip')}
          data-testid="vybo-info-btn"
          className={`w-11 h-11 rounded-full vybe-glass-subtle border transition-colors flex items-center justify-center font-serif italic text-[15px] font-semibold ${
            tutorialActive
              ? 'border-white/45 bg-white/15 text-white'
              : 'border-white/15 text-zinc-200 hover:text-white hover:bg-white/14 hover:border-white/30'
          }`}
        >
          i
        </button>
      </motion.div>

      {/* Top-Right Controls (Hands-Free Toggle, Persistent Mic Mute, TTS Toggle & Close) */}
      <motion.div
        initial={false}
        animate={{ opacity: controlsVisible ? 1 : 0, y: controlsVisible ? 0 : -8 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
        className="absolute top-[max(0.85rem,env(safe-area-inset-top,0px))] right-4 sm:right-6 z-20 flex items-center gap-1.5 sm:gap-2"
      >
        {micSupported && !tutorialActive && (
          <>
            <button
              type="button"
              onClick={onToggleHandsFree}
              aria-pressed={handsFreeEnabled && handsFreeConsentGranted}
              aria-label={t('vybo.handsFreeToggleAria')}
              data-testid="vybo-handsfree-toggle"
              className={`min-w-[44px] min-h-[44px] px-3 rounded-2xl vybe-glass-subtle border flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                handsFreeEnabled && handsFreeConsentGranted
                  ? 'border-cyan-300/50 bg-cyan-400/15 text-cyan-100'
                  : 'border-white/15 text-zinc-200 hover:text-white hover:bg-white/12'
              }`}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {handsFreeEnabled && handsFreeConsentGranted
                  ? t('vybo.handsFreeOnShort')
                  : t('vybo.handsFreeOffShort')}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMicMute}
              aria-pressed={micMuted}
              aria-label={micMuted ? t('vybo.micUnmuteAria') : t('vybo.micMuteAria')}
              title={micMuted ? t('vybo.micUnmuteAria') : t('vybo.micMuteAria')}
              data-testid="vybo-mic-mute-btn"
              className={`min-w-[44px] min-h-[44px] px-2.5 sm:px-3 rounded-2xl vybe-glass-subtle border flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                micMuted
                  ? 'border-amber-300/50 bg-amber-500/15 text-amber-100'
                  : 'border-white/15 text-zinc-200 hover:text-white hover:bg-white/12'
              }`}
            >
              {micMuted ? (
                <MicOff className="w-4 h-4 text-amber-300 shrink-0" />
              ) : (
                <Mic className="w-4 h-4 shrink-0" />
              )}
              {micMuted && (
                <span className="hidden sm:inline">{t('vybo.micMutedLabel')}</span>
              )}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleAutoSpeak}
          aria-pressed={autoSpeakEnabled}
          aria-label={
            autoSpeakEnabled ? t('vybo.muteVoiceAria') : t('vybo.enableVoiceAria')
          }
          title={
            autoSpeakEnabled ? t('vybo.voiceRepliesOn') : t('vybo.voiceRepliesOff')
          }
          className="min-w-[44px] min-h-[44px] px-3 rounded-2xl vybe-glass-subtle border border-white/15 text-zinc-200 hover:text-white hover:bg-white/12 flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
        >
          {autoSpeakEnabled ? (
            <Volume2 className="w-4 h-4 vybe-adaptive-text shrink-0" />
          ) : (
            <VolumeX className="w-4 h-4 text-zinc-400 shrink-0" />
          )}
          <span className="hidden sm:inline">
            {autoSpeakEnabled ? t('vybo.voiceOnShort') : t('vybo.voiceOffShort')}
          </span>
        </button>

        <button
          type="button"
          onClick={onRequestClose}
          aria-label={t('common.close')}
          data-testid="vybo-close-btn"
          className="min-w-[44px] min-h-[44px] rounded-2xl vybe-glass-subtle border border-white/15 text-zinc-200 hover:text-white hover:bg-white/15 flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </motion.div>

      {/* Fixed Three-Region Centered Stage (Head + Reserved Message + Input + Reserved Lower Slot) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-[540px] flex flex-col items-center pt-safe pb-safe"
      >
        {/* REGION A: ROBOT HEAD REGION (Strictly fixed height; never shifts when text wraps) */}
        <div
          ref={headStageRef}
          data-testid="vybo-head-region"
          className={`w-full shrink-0 flex items-center justify-center ${
            isShortViewport ? 'h-[122px]' : 'h-[144px] sm:h-[162px]'
          }`}
        >
          <div className={isShortViewport ? 'scale-[0.86] origin-center' : ''}>
            <VyboCharacter
              expression={expression}
              idleColorRgb={idleColorRgb}
              micLevel={micLevel}
              isSpeaking={isSpeaking}
              speakingPulse={speakingPulse}
              reducedMotion={reducedMotion}
              shellVisible={shellVisible}
              transitionPhase={phase}
              eyesOffset={eyesOffset}
              mouseTrackingEnabled={mouseTrackingEnabled}
              faceAnchorRef={headStageRef}
            />
          </div>
        </div>

        {/* REGION B: RESERVED MESSAGE REGION (Fixed height; vertically centered; internal scroll + expandable view) */}
        <motion.div
          initial={false}
          animate={{
            opacity: controlsVisible ? 1 : 0,
            y: controlsVisible ? 0 : 10,
          }}
          transition={{ duration: reducedMotion ? 0.01 : 0.22, ease: 'easeOut' }}
          data-testid="vybo-message-region"
          className={`w-full max-w-[500px] shrink-0 relative flex flex-col items-center justify-center ${
            isShortViewport ? 'h-[78px] my-1.5' : 'h-[98px] sm:h-[106px] my-2.5'
          }`}
        >
          <div
            ref={messageScrollRef}
            className="w-full h-full overflow-y-auto vybe-scroll px-3 flex flex-col items-center"
          >
            <div className="my-auto w-full flex flex-col items-center py-1">
              <VyboTypewriterText
                text={promptText}
                reducedMotion={reducedMotion}
                charDelayMs={26}
                fadeOutBeforeSwap
                showCursor={
                  tutorialActive ||
                  expression === 'idle' ||
                  expression === 'processing'
                }
                onTypingComplete={onPromptTypingComplete}
                testId="vybo-prompt-text"
                className={`text-center text-sm sm:text-base font-medium leading-snug max-w-md transition-colors ${
                  expression === 'worried'
                    ? 'text-amber-100'
                    : expression === 'confused'
                      ? 'text-violet-100'
                      : expression === 'listening'
                        ? 'text-cyan-100'
                        : expression === 'success'
                          ? 'text-emerald-100'
                          : 'text-white/95'
                }`}
              />
            </div>
          </div>

          {/* Expandable Full-Message Trigger when text exceeds 3-line view (never shifts layout) */}
          {isMessageOverflowing && !isMessageExpanded && (
            <button
              type="button"
              onClick={() => setIsMessageExpanded(true)}
              data-testid="vybo-message-expand-btn"
              className="absolute bottom-0.5 right-2 px-2 py-0.5 rounded-lg bg-[#0d1018]/90 hover:bg-[#171c29] border border-white/15 text-[11px] font-medium text-zinc-200 hover:text-white flex items-center gap-1 shadow-md transition-colors"
            >
              <span>{t('vybo.readMore')}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          )}

          {/* Non-displacing Floating Expanded Message Card anchored over Region B */}
          <AnimatePresence>
            {isMessageExpanded && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                data-testid="vybo-message-expanded-popover"
                className="absolute bottom-0 inset-x-1 z-40 rounded-2xl vybe-glass-strong border border-white/20 p-3.5 shadow-2xl max-h-[210px] flex flex-col gap-2"
              >
                <div className="overflow-y-auto vybe-scroll text-center text-sm sm:text-[15px] leading-relaxed text-white/95 px-1">
                  {promptText}
                </div>
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setIsMessageExpanded(false)}
                    className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/18 text-[11px] font-medium text-zinc-200 hover:text-white flex items-center gap-1 transition-colors"
                  >
                    <ChevronUp className="w-3 h-3" />
                    <span>{t('vybo.readLess')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* REGION C: FIXED INPUT REGION (Locked vertical coordinate below Region B) */}
        <motion.div
          initial={false}
          animate={{
            opacity: controlsVisible ? 1 : 0,
            y: controlsVisible ? 0 : 12,
          }}
          transition={{ duration: reducedMotion ? 0.01 : 0.24, ease: 'easeOut' }}
          data-testid="vybo-input-region"
          className="w-full max-w-[490px] shrink-0 flex flex-col items-center"
        >
          <form
            onSubmit={handleFormSubmit}
            className={`w-full vybe-liquid-glass rounded-[26px] p-1.5 pl-4 flex items-center gap-2 border transition-[border-color,box-shadow] duration-200 shadow-2xl ${
              tutorialActive && tutorialFocus === 'input'
                ? 'border-white/60 ring-2 ring-white/35'
                : 'border-white/20'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={displayedInputValue}
              onChange={(e) => {
                if (!tutorialActive) onInputChange(e.target.value);
              }}
              onFocus={() => onInputFocusChange(true)}
              onBlur={() => onInputFocusChange(false)}
              readOnly={tutorialActive}
              placeholder={
                voiceState === 'requesting_permission'
                  ? t('vybo.micRequestingPlaceholder')
                  : isListening
                    ? t('vybo.listeningPlaceholder')
                    : t('vybo.inputPlaceholder')
              }
              aria-label={t('vybo.inputAria')}
              data-testid="vybo-text-input"
              disabled={!tutorialActive && expression === 'processing'}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-white placeholder:text-zinc-400 focus:outline-none py-2 disabled:opacity-60"
            />

            {/* Submit Text Button */}
            {showSendBtn && (
              <button
                type="submit"
                disabled={tutorialActive || expression === 'processing'}
                aria-label={t('vybo.sendAria')}
                data-testid="vybo-send-btn"
                className={`min-w-[44px] min-h-[44px] rounded-[18px] vybe-adaptive-accent flex items-center justify-center shrink-0 transition-transform active:scale-95 disabled:opacity-80 ${
                  tutorialSendPulse
                    ? 'scale-[0.92] ring-2 ring-white shadow-[0_0_22px_rgba(255,255,255,0.55)]'
                    : ''
                }`}
              >
                <CornerDownLeft className="w-4 h-4" />
              </button>
            )}

            {/* Tap-to-Talk Microphone Button */}
            {micSupported && (
              <button
                type="button"
                onClick={() => {
                  if (!tutorialActive) onToggleListening();
                }}
                disabled={!tutorialActive && expression === 'processing'}
                aria-pressed={isListening}
                aria-busy={voiceState === 'requesting_permission'}
                aria-label={
                  isListening ? t('vybo.stopMicAria') : t('vybo.startMicAria')
                }
                data-testid="vybo-mic-btn"
                className={`relative min-w-[44px] min-h-[44px] rounded-[18px] flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-50 ${
                  tutorialActive && tutorialFocus === 'mic'
                    ? 'bg-white/25 text-white border border-white/75 ring-2 ring-white/50 shadow-[0_0_24px_rgba(var(--vybe-glow),0.65)]'
                    : voiceState === 'requesting_permission'
                      ? 'bg-amber-400/20 text-amber-100 border border-amber-300/60'
                      : isListening
                        ? 'bg-cyan-400/25 text-cyan-100 border border-cyan-300/70 shadow-[0_0_20px_rgba(64,221,242,0.5)]'
                        : voiceState === 'error' || voiceState === 'unavailable'
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 border border-amber-300/45'
                          : 'bg-white/[0.09] hover:bg-white/[0.16] text-white border border-white/15'
                }`}
              >
                {voiceState === 'requesting_permission' ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" />
                ) : isListening ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    {!reducedMotion && (
                      <span
                        className="absolute inset-0 rounded-[18px] border border-cyan-300/70 pointer-events-none transition-transform duration-75"
                        style={{
                          transform: `scale(${(1 + micLevel * 0.28).toFixed(3)})`,
                          opacity: (0.35 + micLevel * 0.55).toFixed(2),
                        }}
                      />
                    )}
                  </>
                ) : (
                  <Mic className="w-4.5 h-4.5" />
                )}
              </button>
            )}
          </form>
        </motion.div>

        {/* RESERVED LOWER AUXILIARY SLOT (Keeps Head, Message, and Input Bar completely stable!) */}
        <motion.div
          initial={false}
          animate={{
            opacity: controlsVisible ? 1 : 0,
          }}
          transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
          className={`w-full max-w-[520px] shrink-0 mt-2.5 flex flex-col items-center justify-start relative ${
            isShortViewport ? 'h-[124px]' : 'h-[150px] sm:h-[164px]'
          }`}
        >
          {/* Microphone Selector Popover Trigger (Fixed height slot, never moves input bar) */}
          {micSupported && audioInputsSupported && !tutorialActive && (
            <div ref={micPopoverRef} className="relative flex justify-center">
              <button
                type="button"
                onClick={() => setMicMenuOpen((v) => !v)}
                aria-expanded={micMenuOpen}
                aria-label={t('vybo.micDeviceButtonAria')}
                data-testid="vybo-mic-device-trigger"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors max-w-[300px]"
              >
                <Mic className="w-3 h-3 shrink-0" />
                <span className="truncate">{selectedMicLabel}</span>
                <ChevronDown className="w-3 h-3 shrink-0" />
              </button>

              {micMenuOpen && (
                <div
                  role="dialog"
                  aria-label={t('vybo.settingsMicTitle')}
                  className="absolute bottom-full mb-2 w-[min(320px,calc(100vw-32px))] rounded-2xl vybe-glass-strong border border-white/18 p-2.5 shadow-2xl z-40 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 px-1.5 pb-1 border-b border-white/10">
                    <span className="text-[11px] font-semibold text-white">
                      {t('vybo.settingsMicTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshMicDevices}
                      className="flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white px-1.5 py-0.5 rounded-lg hover:bg-white/10 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t('vybo.settingsMicRefresh')}</span>
                    </button>
                  </div>

                  <div className="max-h-44 overflow-y-auto vybe-scroll space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMicDevice('');
                        setMicMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 ${
                        !selectedMicDeviceId
                          ? 'bg-white/16 text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{t('vybo.settingsMicDefault')}</span>
                    </button>
                    {audioInputs.map((dev) => (
                      <button
                        key={dev.deviceId}
                        type="button"
                        onClick={() => {
                          onSelectMicDevice(dev.deviceId);
                          setMicMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 ${
                          selectedMicDeviceId === dev.deviceId
                            ? 'bg-white/16 text-white font-semibold'
                            : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{dev.label}</span>
                      </button>
                    ))}
                  </div>

                  {!audioLabelsAvailable && (
                    <p className="text-[11px] text-zinc-400 px-1.5 leading-snug">
                      {t('vybo.settingsMicUnlockHint')}
                    </p>
                  )}

                  {micPermissionError && (
                    <p className="text-[11px] text-amber-200 px-1.5 leading-snug">
                      {micPermissionError}
                    </p>
                  )}

                  {selectedMicDeviceId && (
                    <p className="text-[11px] text-zinc-400 px-1.5 leading-snug">
                      {serverTranscriptionAvailable
                        ? t('vybo.settingsMicSelectedReady')
                        : t('vybo.settingsMicFallbackNote')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Subtle Hands-Free / Mute / Retry Voice Status Line (unboxed text, zero pills) */}
          {!tutorialActive &&
            !consentPromptOpen &&
            (micMuted ||
              voiceState === 'requesting_permission' ||
              voiceState === 'error' ||
              voiceState === 'unavailable' ||
              (handsFreeEnabled && handsFreeConsentGranted)) && (
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2 max-w-full px-2">
                <p
                  data-testid="vybo-voice-status-line"
                  className={`text-center text-[11px] font-medium leading-snug break-words max-w-full ${
                    micMuted || voiceState === 'error' || voiceState === 'unavailable'
                      ? 'text-amber-200/90'
                      : voiceState === 'requesting_permission'
                        ? 'text-amber-100/90'
                        : hearingSpeech
                          ? 'text-cyan-200'
                          : isSpeaking
                            ? 'text-emerald-200/85'
                            : 'text-zinc-400'
                  }`}
                >
                  {micMuted
                    ? t('vybo.micMutedBanner')
                    : voiceState === 'requesting_permission'
                      ? t('vybo.micRequestingPermission')
                      : voiceState === 'error' || voiceState === 'unavailable'
                        ? voiceErrorCode === 'MIC_POLICY_BLOCKED'
                          ? t('vybo.micPolicyBlocked')
                          : micPermissionError || t('vybo.micUnavailableBanner')
                        : isTabHidden
                          ? t('vybo.handsFreeTabHidden')
                          : isInputFocused
                            ? t('vybo.handsFreeTypingPaused')
                            : expression === 'processing'
                              ? t('vybo.handsFreeProcessing')
                              : isSpeaking
                                ? t('vybo.handsFreeResponding')
                                : hearingSpeech
                                  ? t('vybo.handsFreeHearingSpeech')
                                  : t('vybo.handsFreeWaitingSpeech')}
                </p>
                {onRetryListening &&
                  (voiceState === 'error' || voiceState === 'unavailable') &&
                  voiceErrorCode !== 'MIC_POLICY_BLOCKED' &&
                  voiceErrorCode !== 'TRANSCRIPTION_UNAVAILABLE' && (
                    <button
                      type="button"
                      onClick={onRetryListening}
                      data-testid="vybo-mic-retry-btn"
                      className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 transition-colors shrink-0 touch-manipulation"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t('vybo.micRetry')}</span>
                    </button>
                  )}
              </div>
            )}

          {/* Explicit Hands-Free Microphone Consent Prompt */}
          <AnimatePresence>
            {!tutorialActive && consentPromptOpen && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                data-testid="vybo-consent-prompt"
                className="w-full mt-1.5 rounded-2xl vybe-glass-strong border border-cyan-300/35 p-3 shadow-2xl space-y-2 text-left"
              >
                <p className="text-xs font-semibold text-white">
                  {t('vybo.consentTitle')}
                </p>
                <p className="text-[11px] text-zinc-300 leading-snug">
                  {t('vybo.consentBody')}
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onDeclineConsent}
                    data-testid="vybo-consent-decline"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {t('vybo.consentManualOnly')}
                  </button>
                  <button
                    type="button"
                    onClick={onAcceptConsent}
                    data-testid="vybo-consent-accept"
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl vybe-adaptive-accent text-xs font-semibold whitespace-nowrap shrink-0 transition-transform active:scale-95"
                  >
                    {t('vybo.consentEnable')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Interactive Clarification Choices (docked cleanly in Region D so head/input never shift) */}
          <AnimatePresence>
            {!tutorialActive &&
              !consentPromptOpen &&
              pendingClarification &&
              pendingClarification.options.length > 0 && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  data-testid="vybo-clarification-list"
                  className={`w-full pt-2 overflow-y-auto vybe-scroll pr-0.5 ${
                    isShortViewport ? 'max-h-[96px]' : 'max-h-[124px] sm:max-h-[136px]'
                  } ${
                    pendingClarification.kind === 'confirm_repeat'
                      ? 'flex flex-wrap items-center justify-center gap-2'
                      : 'grid grid-cols-1 sm:grid-cols-2 gap-2'
                  }`}
                >
                  {pendingClarification.options.map((opt, idx) => {
                    const metaParts = [
                      opt.subtitle,
                      opt.albumTitle && opt.albumTitle !== opt.subtitle
                        ? opt.albumTitle
                        : undefined,
                      opt.sourceLabel,
                    ].filter(Boolean);
                    const isCompactAction = opt.itemType === 'action';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectClarification(opt, idx)}
                        data-testid={`vybo-clarify-option-${idx}`}
                        className={`min-h-[48px] px-2.5 py-1.5 rounded-2xl vybe-glass border border-white/18 hover:border-white/38 hover:bg-white/12 text-left transition-all active:scale-[0.98] flex items-center gap-2.5 min-w-0 ${
                          isCompactAction && pendingClarification.kind === 'confirm_repeat'
                            ? 'w-auto px-3.5'
                            : 'w-full'
                        }`}
                      >
                        {!isCompactAction && (
                          <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
                            {opt.artwork ? (
                              <ArtworkImage
                                src={opt.artwork}
                                alt={opt.label}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-4 h-4 text-zinc-400" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">
                            {idx + 1}. {opt.label}
                          </div>
                          {metaParts.length > 0 && (
                            <div className="text-[11px] text-zinc-300 truncate">
                              {metaParts.join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </motion.div>
              )}
          </AnimatePresence>

          {/* Interactive Replay / Favorites / Room Result Cards */}
          <AnimatePresence>
            {!tutorialActive &&
              !consentPromptOpen &&
              (!pendingClarification || pendingClarification.options.length === 0) &&
              resultCards.length > 0 && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  data-testid="vybo-result-cards"
                  className={`w-full pt-2 overflow-y-auto vybe-scroll pr-0.5 grid gap-2 ${
                    resultCards.length === 1 ? 'grid-cols-1 max-w-[390px]' : 'grid-cols-1 sm:grid-cols-2'
                  } ${
                    isShortViewport ? 'max-h-[96px]' : 'max-h-[124px] sm:max-h-[136px]'
                  }`}
                >
                  {resultCards.map((card) => {
                    const statsMeta = [
                      card.subtitle,
                      typeof card.playCount === 'number' && card.kind === 'track'
                        ? `${card.playCount}x`
                        : undefined,
                      card.albumTitle && card.albumTitle !== card.subtitle
                        ? card.albumTitle
                        : undefined,
                      card.sourceLabel,
                    ].filter(Boolean);
                    return (
                      <div
                        key={card.id}
                        data-testid={`vybo-result-card-${card.kind}`}
                        className="min-h-[54px] px-2.5 py-1.5 rounded-2xl vybe-glass border border-white/18 flex items-center gap-2.5 min-w-0"
                      >
                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
                          {card.artwork ? (
                            <ArtworkImage
                              src={card.artwork}
                              alt={card.title}
                              className="w-full h-full object-cover"
                            />
                          ) : card.kind === 'artist' ? (
                            <User className="w-4 h-4 text-zinc-400" />
                          ) : card.kind === 'video_source' ? (
                            <Video className="w-4 h-4 text-zinc-400" />
                          ) : card.kind === 'ranking' ? (
                            <Award className="w-4 h-4 text-zinc-400" />
                          ) : card.kind === 'playlist' ? (
                            <ListMusic className="w-4 h-4 text-zinc-400" />
                          ) : (
                            <Disc3 className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 text-left">
                          <div className="text-xs font-semibold text-white truncate">
                            {card.title}
                          </div>
                          {statsMeta.length > 0 && (
                            <div className="text-[11px] text-zinc-300 truncate tabular-nums">
                              {statsMeta.join(' · ')}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayResultCard(card)}
                          data-testid={`vybo-result-play-${card.id}`}
                          aria-label={
                            card.kind === 'artist' ||
                            card.kind === 'podcast' ||
                            card.kind === 'ranking' ||
                            (card.kind === 'album' && !card.tracks?.length)
                              ? card.title
                              : `Play ${card.title}`
                          }
                          className="min-w-[40px] min-h-[40px] rounded-xl vybe-adaptive-accent flex items-center justify-center shrink-0 transition-transform active:scale-95"
                        >
                          {card.kind === 'artist' ||
                          card.kind === 'podcast' ||
                          card.kind === 'ranking' ||
                          (card.kind === 'album' && !card.tracks?.length) ? (
                            <ExternalLink className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </motion.div>
              )}
          </AnimatePresence>

          {/* Interactive Tutorial Progress Controls & Simulated Demo Card */}
          <AnimatePresence>
            {tutorialActive && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                data-testid="vybo-tutorial-controls"
                className="w-full flex flex-col items-center gap-2 px-1"
              >
                <div className="w-full flex items-center justify-between gap-2 text-[11px] text-zinc-300 tabular-nums">
                  <span>{t('vybo.demoModeLabel')}</span>
                  <span>
                    {t('vybo.demoStepProgress', {
                      step: tutorialStep,
                      total: tutorialTotalSteps,
                    })}
                  </span>
                </div>

                <div className="w-full flex items-center gap-1" aria-hidden="true">
                  {Array.from({ length: tutorialTotalSteps }).map((_, idx) => {
                    const activeOrDone = idx + 1 <= tutorialStep;
                    return (
                      <div
                        key={idx}
                        className="h-1 flex-1 rounded-full transition-colors duration-300"
                        style={{
                          backgroundColor: activeOrDone
                            ? 'var(--vybe-accent-primary)'
                            : 'rgba(255, 255, 255, 0.16)',
                          opacity:
                            idx + 1 === tutorialStep ? 1 : activeOrDone ? 0.65 : 0.45,
                        }}
                      />
                    );
                  })}
                </div>

                <div className="w-full flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onSkipTutorial}
                    data-testid="vybo-tutorial-skip-btn"
                    className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    {t('vybo.tutorialSkip')}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onPrevTutorialStep}
                      disabled={tutorialStep <= 1}
                      data-testid="vybo-tutorial-prev-btn"
                      className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1 transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>{t('vybo.tutorialPrev')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onNextTutorialStep}
                      data-testid="vybo-tutorial-next-btn"
                      className="min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold vybe-adaptive-accent flex items-center gap-1 transition-transform active:scale-95"
                    >
                      <span>
                        {tutorialStep >= tutorialTotalSteps
                          ? t('vybo.tutorialDone')
                          : t('vybo.tutorialNext')}
                      </span>
                      {tutorialStep < tutorialTotalSteps && (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Sandboxed Simulated Track Confirmation Card (Floating unobtrusively without shifting input/head!) */}
                <AnimatePresence>
                  {tutorialDemoCardVisible && (
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      transition={{ duration: 0.22 }}
                      data-testid="vybo-tutorial-demo-card"
                      className="w-full max-w-[380px] vybe-liquid-glass-card rounded-2xl px-3.5 py-2 flex items-center gap-3 border border-emerald-300/30 mt-0.5 shadow-xl"
                    >
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400/20 to-white/5 border border-emerald-300/25 flex items-center justify-center shrink-0">
                        <Disc3 className="w-4.5 h-4.5 text-emerald-200" />
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <p className="text-xs font-semibold text-white truncate">
                          {t('vybo.tutorialDemoCardTrack')}
                        </p>
                        <p className="text-[11px] text-emerald-200/85 truncate">
                          {t('vybo.tutorialDemoCardTag')}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>,
    document.body
  );
}
