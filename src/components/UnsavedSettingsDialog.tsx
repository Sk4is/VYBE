import { AlertTriangle, Loader2, Save, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';

export function UnsavedSettingsDialog() {
  const {
    pendingUnsavedExit,
    unsavedSaveBusy,
    unsavedSaveError,
    resolveUnsavedSettings,
    settings,
  } = useVybe();
  const { t } = useTranslation();

  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = Boolean(settings.reducedMotion);

  useEffect(() => {
    if (!pendingUnsavedExit) return;

    const raf = window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !unsavedSaveBusy) {
        e.preventDefault();
        e.stopPropagation();
        void resolveUnsavedSettings('cancel');
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pendingUnsavedExit, unsavedSaveBusy, resolveUnsavedSettings]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {pendingUnsavedExit && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center p-4"
          role="presentation"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!unsavedSaveBusy) {
                void resolveUnsavedSettings('cancel');
              }
            }}
            className="absolute inset-0 bg-[#08070D]/78 backdrop-blur-md"
          />

          <motion.div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="unsaved-settings-title"
            aria-describedby="unsaved-settings-desc"
            data-testid="unsaved-settings-dialog"
            initial={
              reducedMotion ? false : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }
            }
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-md rounded-3xl bg-gradient-to-b from-[#1A152C]/98 to-[#0D0A16]/99 border border-[#B9AEFF]/22 p-5 sm:p-6 shadow-[0_28px_72px_rgba(0,0,0,0.85),0_0_48px_-14px_rgba(74,59,209,0.45)] space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h2
                    id="unsaved-settings-title"
                    className="font-display text-base sm:text-lg font-semibold text-[#F8F7FF]"
                  >
                    {t('settings.unsavedModalTitle')}
                  </h2>
                  <p
                    id="unsaved-settings-desc"
                    className="text-xs sm:text-sm text-[#B9AEFF]/80 leading-relaxed"
                  >
                    {t('settings.unsavedModalBody')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={unsavedSaveBusy}
                onClick={() => void resolveUnsavedSettings('cancel')}
                aria-label={t('settings.unsavedCancel')}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#B9AEFF]/70 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {unsavedSaveError && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-100 leading-relaxed"
              >
                {t('settings.unsavedSaveError')}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={unsavedSaveBusy}
                data-testid="unsaved-cancel-btn"
                onClick={() => void resolveUnsavedSettings('cancel')}
                className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/14 border border-white/10 text-zinc-200 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {t('settings.unsavedCancel')}
              </button>

              <button
                type="button"
                disabled={unsavedSaveBusy}
                data-testid="unsaved-discard-btn"
                onClick={() => void resolveUnsavedSettings('discard')}
                className="min-h-[44px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-100 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t('settings.unsavedDiscardAndExit')}</span>
              </button>

              <button
                type="button"
                disabled={unsavedSaveBusy}
                data-testid="unsaved-save-exit-btn"
                onClick={() => void resolveUnsavedSettings('save')}
                className="min-h-[44px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] shadow-[0_8px_24px_rgba(74,59,209,0.4)] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {unsavedSaveBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Save className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {unsavedSaveBusy
                    ? t('settings.saving')
                    : t('settings.unsavedSaveAndExit')}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
