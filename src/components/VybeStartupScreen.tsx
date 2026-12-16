import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n/useTranslation';
import {
  getStartupPhaseTranslationKey,
  type StartupPhase,
} from '../utils/startupLifecycle';
import { VybeLogo } from './VybeLogo';

interface VybeStartupScreenProps {
  visible: boolean;
  phase: StartupPhase;
  errorMessage: string | null;
  reducedMotion?: boolean;
  onRetry: () => void;
  onDismissToGuest: () => void;
}

export function VybeStartupScreen({
  visible,
  phase,
  errorMessage,
  reducedMotion = false,
  onRetry,
  onDismissToGuest,
}: VybeStartupScreenProps) {
  const { t } = useTranslation();
  const [hasExited, setHasExited] = useState(!visible);
  const isError = phase === 'error';
  const statusLabel = t(getStartupPhaseTranslationKey(phase));

  useEffect(() => {
    if (visible) {
      setHasExited(false);
    }
  }, [visible]);

  if (!visible && hasExited) {
    return null;
  }

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-[300] ${
        visible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <AnimatePresence
        onExitComplete={() => {
          if (!visible) {
            setHasExited(true);
          }
        }}
      >
        {visible && (
          <motion.div
            key="vybe-startup-screen"
            data-testid="vybe-startup-screen"
            data-phase={phase}
            role={isError ? 'alertdialog' : 'status'}
            aria-live="polite"
            aria-busy={!isError}
            initial={false}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 1.012 }
            }
            transition={{
              duration: reducedMotion ? 0.08 : 0.38,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="w-full h-full bg-[#040509] flex items-center justify-center px-6 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] select-none"
          >
          {/* Restrained ambient violet light behind branding (pure CSS radial gradient, GPU-only) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              className={`w-[320px] h-[320px] sm:w-[420px] sm:h-[420px] rounded-full ${
                reducedMotion ? 'opacity-60' : 'vybe-startup-glow'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(124, 58, 237, 0.18) 0%, rgba(91, 33, 182, 0.08) 44%, rgba(4, 5, 9, 0) 74%)',
              }}
            />
          </div>

          <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full gap-4">
            {/* Centered VYBE Logo + Wordmark with smooth blur-to-sharp entrance */}
            <VybeLogo
              size="lg"
              withWordmark
              glow={false}
              imgClassName="drop-shadow-[0_0_20px_rgba(139,92,246,0.34)]"
              logoEntranceClassName={
                reducedMotion ? '' : 'vybe-startup-logo-enter'
              }
              wordmarkEntranceClassName={
                reducedMotion ? '' : 'vybe-startup-wordmark-enter'
              }
            />

            {!isError ? (
              <>
                {/* Thin Horizontal Violet Gradient Loading Line (indeterminate, no fake percentages) */}
                <div
                  aria-hidden="true"
                  className="relative w-32 sm:w-36 h-[2.5px] rounded-full bg-white/[0.08] overflow-hidden"
                >
                  <div
                    className="vybe-startup-line-bar absolute inset-y-0 left-0 w-[46%] rounded-full"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(139, 92, 246, 0.12) 0%, rgba(196, 181, 253, 0.95) 50%, rgba(139, 92, 246, 0.15) 100%)',
                      boxShadow: '0 0 12px rgba(139, 92, 246, 0.6)',
                    }}
                  />
                </div>

                {/* Real Contextual Startup Stage Message */}
                <div className="min-h-[20px] flex items-center justify-center">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.p
                      key={phase}
                      data-testid="vybe-startup-message"
                      initial={
                        reducedMotion ? false : { opacity: 0, y: 3 }
                      }
                      animate={{ opacity: 1, y: 0 }}
                      exit={
                        reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }
                      }
                      transition={{
                        duration: reducedMotion ? 0 : 0.18,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="text-xs sm:text-[13px] text-zinc-400 tracking-wide font-medium"
                    >
                      {statusLabel}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </>
            ) : (
              /* Clear, non-destructive startup recovery state */
              <div
                data-testid="vybe-startup-error"
                className="w-full rounded-2xl vybe-glass-violet-menu p-4 sm:p-5 space-y-3.5 text-center"
              >
                <div className="flex items-center justify-center gap-2 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
                  <p className="text-sm font-semibold text-white">
                    {statusLabel}
                  </p>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {errorMessage || t('auth.startupErrorBody')}
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="vybe-startup-retry-btn"
                    onClick={onRetry}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_22px_-6px_rgba(124,58,237,0.65)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('common.retry')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="vybe-startup-guest-btn"
                    onClick={onDismissToGuest}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                  >
                    {t('auth.startupContinueGuest')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
