import { Download, MoreVertical, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { useTranslation } from '../i18n/useTranslation';
import { VybeLogo } from './VybeLogo';

interface PWAInstallTriggerProps {
  variant?: 'drawer' | 'menu' | 'card' | 'landing-drawer';
  onAction?: () => void;
}

export function PWAInstallTrigger({
  variant = 'drawer',
  onAction,
}: PWAInstallTriggerProps) {
  const {
    canPromptInstall,
    isInstalled,
    isStandalone,
    isIOS,
    isAndroid,
    install,
  } = usePWAInstall();
  const { t } = useTranslation();
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  // Completely hide all install controls when already running in standalone mode or installed
  if (isStandalone || isInstalled) {
    return null;
  }

  const handleTrigger = async () => {
    if (canPromptInstall) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onAction?.();
        return;
      }
      if (outcome === 'dismissed') {
        return;
      }
    }
    setGuideOpen(true);
  };

  const guideModal =
    guideOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="vybe-pwa-guide-title"
            className="fixed inset-0 z-[260] flex items-center justify-center p-4 pt-[max(16px,env(safe-area-inset-top,0px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
            onClick={() => setGuideOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl bg-gradient-to-b from-[#1A152C] to-[#0D0A16] border border-[#B9AEFF]/20 shadow-[0_32px_90px_rgba(0,0,0,0.85),0_0_60px_-20px_rgba(121,105,245,0.45)] p-5 sm:p-6 space-y-5 overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#21183D] border border-[#7969F5]/35 flex items-center justify-center shrink-0">
                    <VybeLogo size="xs" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="vybe-pwa-guide-title"
                      className="font-display text-base sm:text-lg font-semibold text-[#F8F7FF]"
                    >
                      {t('pwa.guideTitle')}
                    </h2>
                    <p className="text-xs text-[#B9AEFF]/75 leading-relaxed mt-0.5">
                      {t('pwa.guideSubtitle')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label={t('common.close')}
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/12 text-[#B9AEFF] hover:text-white transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                {/* iOS Safari section (shown first on iOS or together as helpful reference) */}
                {(isIOS || !isAndroid) && (
                  <div className="rounded-2xl bg-[#14111F]/90 border border-[#B9AEFF]/14 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F8F7FF]">
                      <Share className="w-4 h-4 text-[#7969F5] shrink-0" />
                      <span>{t('pwa.iosTitle')}</span>
                    </div>
                    <ol className="space-y-2 text-xs text-[#B9AEFF]/85 leading-relaxed">
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#4A3BD1]/35 border border-[#7969F5]/35 text-[#F8F7FF] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          1
                        </span>
                        <span className="pt-0.5">{t('pwa.iosStep1')}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#4A3BD1]/35 border border-[#7969F5]/35 text-[#F8F7FF] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          2
                        </span>
                        <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{t('pwa.iosStep2')}</span>
                          <PlusSquare className="w-3.5 h-3.5 text-[#B9AEFF] inline shrink-0" />
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#4A3BD1]/35 border border-[#7969F5]/35 text-[#F8F7FF] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          3
                        </span>
                        <span className="pt-0.5">{t('pwa.iosStep3')}</span>
                      </li>
                    </ol>
                  </div>
                )}

                {/* Android Chrome section */}
                {(!isIOS || isAndroid) && (
                  <div className="rounded-2xl bg-[#14111F]/90 border border-[#B9AEFF]/14 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F8F7FF]">
                      <MoreVertical className="w-4 h-4 text-[#7969F5] shrink-0" />
                      <span>{t('pwa.androidTitle')}</span>
                    </div>
                    <ol className="space-y-2 text-xs text-[#B9AEFF]/85 leading-relaxed">
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#4A3BD1]/35 border border-[#7969F5]/35 text-[#F8F7FF] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          1
                        </span>
                        <span className="pt-0.5">{t('pwa.androidStep1')}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#4A3BD1]/35 border border-[#7969F5]/35 text-[#F8F7FF] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          2
                        </span>
                        <span className="pt-0.5">{t('pwa.androidStep2')}</span>
                      </li>
                    </ol>
                  </div>
                )}

                {!isIOS && !isAndroid && (
                  <div className="rounded-2xl bg-[#14111F]/80 border border-white/10 p-3.5 text-xs text-[#B9AEFF]/80 leading-relaxed">
                    <span className="font-semibold text-[#F8F7FF] block mb-0.5">
                      {t('pwa.desktopTitle')}
                    </span>
                    {t('pwa.desktopHint')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  onAction?.();
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] text-xs font-semibold transition-colors"
              >
                {t('common.close')}
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'menu') {
    return (
      <>
        <button
          type="button"
          role="menuitem"
          data-testid="pwa-install-menu-btn"
          onClick={() => void handleTrigger()}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-[#B9AEFF] hover:text-white hover:bg-[#4A3BD1]/25 transition-colors whitespace-nowrap text-left"
        >
          <Download className="w-3.5 h-3.5 text-[#7969F5] shrink-0" />
          <span>{t('pwa.installMenuTitle')}</span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'card') {
    return (
      <>
        <div className="rounded-2xl bg-[#14111F]/80 border border-[#7969F5]/25 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-sm">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#7969F5] shrink-0" />
              <h4 className="font-display text-sm font-semibold text-[#F8F7FF]">
                {t('pwa.installMenuTitle')}
              </h4>
            </div>
            <p className="text-xs text-[#B9AEFF]/75 leading-relaxed">
              {t('pwa.installMenuDesc')}
            </p>
          </div>
          <button
            type="button"
            data-testid="pwa-install-card-btn"
            onClick={() => void handleTrigger()}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] shadow-[0_6px_20px_rgba(74,59,209,0.4)] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>
              {canPromptInstall ? t('pwa.installCta') : t('pwa.howToInstallCta')}
            </span>
          </button>
        </div>
        {guideModal}
      </>
    );
  }

  if (variant === 'landing-drawer') {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-install-landing-btn"
          onClick={() => void handleTrigger()}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-sm font-medium bg-[#21183D]/70 hover:bg-[#4A3BD1]/35 border border-[#7969F5]/25 text-[#F8F7FF] transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Smartphone className="w-4 h-4 text-[#B9AEFF] shrink-0" />
            <span className="truncate">{t('pwa.installMenuTitle')}</span>
          </span>
          <span className="text-[11px] font-semibold text-[#B9AEFF] shrink-0">
            {canPromptInstall ? t('pwa.installCta') : t('pwa.howToInstallCta')}
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  // Default: 'drawer' (Mobile Navigation Drawer inside TopBar)
  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-drawer-btn"
        onClick={() => void handleTrigger()}
        className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium bg-[#4A3BD1]/18 hover:bg-[#4A3BD1]/30 border border-[#7969F5]/25 text-[#F8F7FF] transition-colors whitespace-nowrap"
      >
        <span className="flex items-center gap-3 min-w-0">
          <Download className="w-4 h-4 shrink-0 text-[#B9AEFF]" />
          <span className="truncate">{t('pwa.installMenuTitle')}</span>
        </span>
        <span className="text-[11px] font-semibold text-[#B9AEFF] shrink-0">
          {canPromptInstall ? t('pwa.installCta') : t('pwa.howToInstallCta')}
        </span>
      </button>
      {guideModal}
    </>
  );
}

export function OfflineConnectivityBanner() {
  const isOnline = useOnlineStatus();
  const { t } = useTranslation();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-offline-banner"
      className="fixed top-[max(56px,calc(env(safe-area-inset-top,0px)+52px))] left-1/2 -translate-x-1/2 z-[150] max-w-[calc(100vw-24px)] px-3.5 py-2 rounded-2xl bg-[#14111F]/95 border border-amber-400/35 backdrop-blur-xl shadow-2xl flex items-center gap-2 text-xs text-amber-100 pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span className="leading-snug">{t('pwa.offlineBanner')}</span>
    </div>
  );
}
