import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Disc3,
  Mic,
  RefreshCw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n/useTranslation';
import {
  VyboAudioInputDevice,
  VyboClarificationOption,
  VyboExpression,
  VyboPendingClarification,
} from '../../types/music';
import { VyboCharacter } from './VyboCharacter';
import { VyboTypewriterText } from './VyboTypewriterText';

interface VyboOverlayProps {
  open: boolean;
  phase: 'entering' | 'open' | 'closing';
  getLauncherRect: () => DOMRect | null;
  expression: VyboExpression;
  promptText: string;
  onPromptTypingComplete?: (completedText: string) => void;
  inputValue: string;
  onInputChange: (val: string) => void;
  onSubmitText: (overrideText?: string) => void;
  isListening: boolean;
  micSupported: boolean;
  onToggleListening: () => void;
  micLevel: number;
  isSpeaking: boolean;
  speakingPulse: number;
  autoSpeakEnabled: boolean;
  onToggleAutoSpeak: () => void;
  pendingClarification: VyboPendingClarification | null;
  onSelectClarification: (opt: VyboClarificationOption, index: number) => void;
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
  promptText,
  onPromptTypingComplete,
  inputValue,
  onInputChange,
  onSubmitText,
  isListening,
  micSupported,
  onToggleListening,
  micLevel,
  isSpeaking,
  speakingPulse,
  autoSpeakEnabled,
  onToggleAutoSpeak,
  pendingClarification,
  onSelectClarification,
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

  const [shellVisible, setShellVisible] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [micMenuOpen, setMicMenuOpen] = useState(false);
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
  } | null => {
    const launcherRect = getLauncherRect();
    const headRect = headStageRef.current?.getBoundingClientRect();
    if (!launcherRect || !headRect) return null;
    const lx = launcherRect.left + launcherRect.width / 2;
    const ly = launcherRect.top + launcherRect.height / 2;
    const hx = headRect.left + headRect.width / 2;
    const hy = headRect.top + headRect.height / 2;
    return {
      x: lx - hx,
      y: ly - hy,
      scale: 0.24,
    };
  };

  useLayoutEffect(() => {
    if (!open) {
      setShellVisible(false);
      setControlsVisible(false);
      setEyesOffset(null);
      return;
    }

    if (phase === 'entering') {
      if (reducedMotion) {
        setEyesOffset(null);
        setShellVisible(true);
        setControlsVisible(true);
        return;
      }

      const startOffset = computeLauncherFlightOffset();
      setShellVisible(false);
      setControlsVisible(false);
      setEyesOffset(startOffset);

      let tFly: number | null = null;
      let tShell: number | null = null;
      const raf = window.requestAnimationFrame(() => {
        tFly = window.setTimeout(() => {
          setEyesOffset(null);
        }, 20);
        tShell = window.setTimeout(() => {
          setShellVisible(true);
          setControlsVisible(true);
        }, 220);
      });
      return () => {
        window.cancelAnimationFrame(raf);
        if (tFly !== null) window.clearTimeout(tFly);
        if (tShell !== null) window.clearTimeout(tShell);
      };
    }

    if (phase === 'open') {
      setEyesOffset(null);
      setShellVisible(true);
      setControlsVisible(true);
      return;
    }

    if (phase === 'closing') {
      setControlsVisible(false);
      setShellVisible(false);
      if (reducedMotion) {
        setEyesOffset(null);
        return;
      }
      const backOffset = computeLauncherFlightOffset();
      const timer = window.setTimeout(() => {
        setEyesOffset(backOffset);
      }, 130);
      return () => window.clearTimeout(timer);
    }
  }, [open, phase, reducedMotion]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (micMenuOpen) {
          setMicMenuOpen(false);
          return;
        }
        onRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, micMenuOpen, onRequestClose]);

  if (!open || typeof document === 'undefined') return null;

  const displayedInputValue = tutorialActive ? tutorialInputValue : inputValue;
  const showSendBtn =
    (tutorialActive && (tutorialInputValue.length > 0 || tutorialSendPulse)) ||
    (!tutorialActive && inputValue.trim().length > 0 && !isListening);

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
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: phase === 'closing' ? 0 : 1 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.28, ease: 'easeOut' }}
        onClick={onRequestClose}
        className="absolute inset-0 bg-[#04060c]/68 backdrop-blur-xl"
      />

      {/* Top-Left Circular "i" Information Button (Replay Tutorial) */}
      <motion.div
        initial={false}
        animate={{ opacity: controlsVisible ? 1 : 0, y: controlsVisible ? 0 : -8 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
        className="absolute top-[max(1rem,env(safe-area-inset-top,0px))] left-4 sm:left-6 z-20 flex items-center gap-2"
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

      {/* Top-Right Minimal Controls (TTS Toggle & Close) */}
      <motion.div
        initial={false}
        animate={{ opacity: controlsVisible ? 1 : 0, y: controlsVisible ? 0 : -8 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
        className="absolute top-[max(1rem,env(safe-area-inset-top,0px))] right-4 sm:right-6 z-20 flex items-center gap-2"
      >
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
          className="min-w-[44px] min-h-[44px] px-3 rounded-2xl vybe-glass-subtle border border-white/15 text-zinc-200 hover:text-white hover:bg-white/12 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors"
        >
          {autoSpeakEnabled ? (
            <Volume2 className="w-4 h-4 vybe-adaptive-text" />
          ) : (
            <VolumeX className="w-4 h-4 text-zinc-400" />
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
          className="min-w-[44px] min-h-[44px] rounded-2xl vybe-glass-subtle border border-white/15 text-zinc-200 hover:text-white hover:bg-white/15 flex items-center justify-center transition-colors"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </motion.div>

      {/* Centered VYBO Companion Presence */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-[540px] flex flex-col items-center gap-4 sm:gap-5"
      >
        {/* Head Anchor Stage */}
        <div ref={headStageRef} className="relative flex items-center justify-center">
          <VyboCharacter
            expression={expression}
            micLevel={micLevel}
            isSpeaking={isSpeaking}
            speakingPulse={speakingPulse}
            reducedMotion={reducedMotion}
            shellVisible={shellVisible}
            eyesOffset={eyesOffset}
          />
        </div>

        {/* Prompt Line + Simulated Demo Card + Tutorial Controls + Compact Voice/Text Bar */}
        <motion.div
          initial={false}
          animate={{
            opacity: controlsVisible ? 1 : 0,
            y: controlsVisible ? 0 : 12,
          }}
          transition={{ duration: reducedMotion ? 0.01 : 0.24, ease: 'easeOut' }}
          className="w-full flex flex-col items-center gap-3.5"
        >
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
            className={`text-center text-sm sm:text-base font-medium leading-snug max-w-md px-3 transition-colors ${
              expression === 'worried'
                ? 'text-amber-100'
                : expression === 'success'
                  ? 'text-emerald-100'
                  : 'text-white/95'
            }`}
          />

          {/* Sandboxed Simulated Track Confirmation Card (Tutorial Step 5 Only) */}
          <AnimatePresence>
            {tutorialActive && tutorialDemoCardVisible && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                transition={{ duration: 0.22 }}
                data-testid="vybo-tutorial-demo-card"
                className="w-full max-w-[380px] vybe-liquid-glass-card rounded-2xl px-3.5 py-2.5 flex items-center gap-3 border border-emerald-300/25"
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-white/15 to-white/5 border border-white/15 flex items-center justify-center shrink-0">
                  <Disc3 className="w-5 h-5 text-emerald-200" />
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-xs font-semibold text-white truncate">
                    {t('vybo.tutorialDemoCardTrack')}
                  </p>
                  <p className="text-[11px] text-emerald-200/80 truncate">
                    {t('vybo.tutorialDemoCardTag')}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Interactive Tutorial Progress & Navigation Controls */}
          <AnimatePresence>
            {tutorialActive && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                data-testid="vybo-tutorial-controls"
                className="w-full max-w-[460px] flex flex-col items-center gap-2 px-2"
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

                {/* Progress Segments */}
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
                          opacity: idx + 1 === tutorialStep ? 1 : activeOrDone ? 0.65 : 0.45,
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
              </motion.div>
            )}
          </AnimatePresence>

          {/* Interactive Clarification Options (Only shown when genuinely ambiguous outside tutorial) */}
          <AnimatePresence>
            {!tutorialActive &&
              pendingClarification &&
              pendingClarification.options.length > 0 && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  className="w-full flex flex-wrap items-center justify-center gap-2 px-1"
                >
                  {pendingClarification.options.map((opt, idx) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectClarification(opt, idx)}
                      className="min-h-[44px] max-w-[240px] px-3.5 py-2 rounded-2xl vybe-glass border border-white/18 hover:border-white/35 hover:bg-white/12 text-left transition-all active:scale-[0.98]"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {idx + 1}. {opt.label}
                      </div>
                      {opt.subtitle && (
                        <div className="text-[11px] text-zinc-300 truncate">
                          {opt.subtitle}
                        </div>
                      )}
                    </button>
                  ))}
                </motion.div>
              )}
          </AnimatePresence>

          {/* Compact Translucent Input + Mic Capsule */}
          <form
            onSubmit={handleFormSubmit}
            className={`w-full max-w-[490px] vybe-liquid-glass rounded-[26px] p-1.5 pl-4 flex items-center gap-2 border transition-[border-color,box-shadow] duration-200 shadow-2xl ${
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
              readOnly={tutorialActive}
              placeholder={
                isListening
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
                aria-label={
                  isListening ? t('vybo.stopMicAria') : t('vybo.startMicAria')
                }
                data-testid="vybo-mic-btn"
                className={`relative min-w-[44px] min-h-[44px] rounded-[18px] flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-50 ${
                  tutorialActive && tutorialFocus === 'mic'
                    ? 'bg-white/25 text-white border border-white/75 ring-2 ring-white/50 shadow-[0_0_24px_rgba(var(--vybe-glow),0.65)]'
                    : isListening
                      ? 'bg-rose-500/85 text-white border border-rose-300/60 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                      : 'bg-white/[0.09] hover:bg-white/[0.16] text-white border border-white/15'
                }`}
              >
                {isListening ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    {!reducedMotion && (
                      <span
                        className="absolute inset-0 rounded-[18px] border border-rose-300/70 pointer-events-none transition-transform duration-75"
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

          {/* Discreet Microphone Device Selector (Below input when supported & not in tutorial) */}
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
                  className="absolute bottom-full mb-2 w-[min(320px,calc(100vw-32px))] rounded-2xl vybe-glass-strong border border-white/18 p-2.5 shadow-2xl z-30 space-y-1.5"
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
        </motion.div>
      </div>
    </div>,
    document.body
  );
}
