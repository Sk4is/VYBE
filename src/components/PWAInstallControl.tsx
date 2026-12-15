import {
  CheckCircle2,
  Download,
  Info,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { useTranslation } from '../i18n/useTranslation';
import { VybeLogo } from './VybeLogo';

interface PWAInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  isIOS: boolean;
  isAndroid: boolean;
}

function PWAInstallGuideModal({
  open,
  onClose,
  isIOS,
  isAndroid,
}: PWAInstallGuideModalProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vybe-pwa-guide-title"
      className="fixed inset-0 z-[260] flex items-center justify-center p-4 pt-[max(16px,env(safe-area-inset-top,0px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-3xl vybe-glass-strong p-5 sm:p-6 space-y-5 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png?v=2"
              alt="VYBE"
              className="w-11 h-11 rounded-2xl border border-white/15 object-cover shrink-0 bg-[#040509]"
            />
            <div className="min-w-0">
              <h2
                id="vybe-pwa-guide-title"
                className="font-display text-base sm:text-lg font-semibold text-white"
              >
                {t('pwa.guideTitle')}
              </h2>
              <p className="text-xs text-zinc-300/80 leading-relaxed mt-0.5">
                {t('pwa.guideSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-zinc-300 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {(isIOS || !isAndroid) && (
            <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Share className="w-4 h-4 text-zinc-200 shrink-0" />
                <span>{t('pwa.iosTitle')}</span>
              </div>
              <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="pt-0.5">{t('pwa.iosStep1')}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{t('pwa.iosStep2')}</span>
                    <PlusSquare className="w-3.5 h-3.5 text-zinc-200 inline shrink-0" />
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span className="pt-0.5">{t('pwa.iosStep3')}</span>
                </li>
              </ol>
            </div>
          )}

          {(!isIOS || isAndroid) && (
            <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <MoreVertical className="w-4 h-4 text-zinc-200 shrink-0" />
                <span>{t('pwa.androidTitle')}</span>
              </div>
              <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="pt-0.5">{t('pwa.androidStep1')}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="pt-0.5">{t('pwa.androidStep2')}</span>
                </li>
              </ol>
            </div>
          )}

          {!isIOS && !isAndroid && (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-xs text-zinc-300 leading-relaxed">
              <span className="font-semibold text-white block mb-0.5">
                {t('pwa.desktopTitle')}
              </span>
              {t('pwa.desktopHint')}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition-colors"
        >
          {t('common.close')}
        </button>
      </div>
    </div>,
    document.body
  );
}

/**
 * Dedicated Settings section for installing VYBE across Android, iOS, tablets, and Desktop.
 * Uses globally captured beforeinstallprompt when available, displays accurate installed state,
 * and falls back honestly per platform/browser without mislabeling web app installs.
 */
export function PWAInstallSettingsSection() {
  const {
    canPromptInstall,
    isInstalled,
    isStandalone,
    isIOS,
    isAndroid,
    platform,
    browser,
    isPrompting,
    lastPromptOutcome,
    install,
  } = usePWAInstall();
  const { t } = useTranslation();
  const [guideOpen, setGuideOpen] = useState(false);

  const installedActive = isStandalone || isInstalled;
  const platformLabel =
    platform === 'android'
      ? t('pwa.platformAndroid')
      : platform === 'ios'
        ? t('pwa.platformIos')
        : platform === 'windows'
          ? t('pwa.platformWindows')
          : t('pwa.platformDesktop');

  const statusText = installedActive
    ? t('pwa.statusInstalled')
    : canPromptInstall
      ? t('pwa.statusReady')
      : t('pwa.statusManual');

  const handleInstallClick = async () => {
    if (canPromptInstall) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <section
        data-testid="settings-install-vybe-section"
        aria-labelledby="settings-install-vybe-heading"
        className="vybe-glass-subtle rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#040509] border border-white/15 overflow-hidden shrink-0 flex items-center justify-center shadow-md">
              <img
                src="/pwa-192x192.png?v=2"
                alt="VYBE"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="settings-install-vybe-heading"
                  className="font-display text-sm sm:text-base font-semibold text-white"
                >
                  {t('pwa.settingsTitle')}
                </h2>
                <span
                  data-testid="settings-install-vybe-status"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                    installedActive
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      : canPromptInstall
                        ? 'bg-white/12 border-white/25 text-white'
                        : 'bg-white/[0.06] border-white/12 text-zinc-300'
                  }`}
                >
                  {installedActive ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  ) : isAndroid || isIOS ? (
                    <Smartphone className="w-3 h-3 shrink-0" />
                  ) : (
                    <Monitor className="w-3 h-3 shrink-0" />
                  )}
                  <span>
                    {platformLabel} · {statusText}
                  </span>
                </span>
              </div>

              <p className="text-xs text-zinc-300/85 leading-relaxed">
                {t('pwa.settingsSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {installedActive ? (
              <div
                data-testid="settings-install-vybe-installed-badge"
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-100 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{t('pwa.statusInstalled')}</span>
              </div>
            ) : canPromptInstall ? (
              <button
                type="button"
                data-testid="settings-install-vybe-btn"
                disabled={isPrompting}
                onClick={() => void handleInstallClick()}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shadow-lg"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isPrompting ? t('pwa.installing') : t('pwa.settingsTitle')}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="settings-install-vybe-guide-btn"
                onClick={() => setGuideOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-white transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t('pwa.howToInstallCta')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-zinc-300/90 leading-relaxed">
          {isIOS && !installedActive ? (
            <Share className="w-4 h-4 text-zinc-200 shrink-0 mt-0.5" />
          ) : installedActive ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-1">
            {installedActive ? (
              <p>
                {isStandalone
                  ? t('pwa.installedBody')
                  : t('pwa.installedBrowserBody')}
              </p>
            ) : canPromptInstall ? (
              <p>{t('pwa.promptReadyBody')}</p>
            ) : isIOS ? (
              <p>{t('pwa.iosInlineSteps')}</p>
            ) : isAndroid ? (
              <p>{t('pwa.androidBrowserFallback')}</p>
            ) : browser === 'firefox' ? (
              <p>{t('pwa.desktopFirefoxNote')}</p>
            ) : (
              <p>{t('pwa.desktopEdgeChromeSteps')}</p>
            )}

            {!installedActive && lastPromptOutcome === 'dismissed' && (
              <p className="text-[11px] text-amber-200/90">
                {t('pwa.dismissedHint')}
              </p>
            )}
          </div>
        </div>
      </section>

      <PWAInstallGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        isIOS={isIOS}
        isAndroid={isAndroid}
      />
    </>
  );
}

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

  // Hide compact drawer/menu/landing triggers when already running standalone or installed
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

  const guideModal = (
    <PWAInstallGuideModal
      open={guideOpen}
      onClose={() => {
        setGuideOpen(false);
        onAction?.();
      }}
      isIOS={isIOS}
      isAndroid={isAndroid}
    />
  );

  if (variant === 'menu') {
    return (
      <>
        <button
          type="button"
          role="menuitem"
          data-testid="pwa-install-menu-btn"
          onClick={() => void handleTrigger()}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap text-left"
        >
          <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
          <span>{t('pwa.installMenuTitle')}</span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'card') {
    return (
      <>
        <div className="rounded-2xl vybe-glass-subtle p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-sm">
            <div className="flex items-center gap-2">
              <VybeLogo size="xs" className="shrink-0" />
              <h4 className="font-display text-sm font-semibold text-white">
                {t('pwa.installMenuTitle')}
              </h4>
            </div>
            <p className="text-xs text-zinc-300/80 leading-relaxed">
              {t('pwa.installMenuDesc')}
            </p>
          </div>
          <button
            type="button"
            data-testid="pwa-install-card-btn"
            onClick={() => void handleTrigger()}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-lg"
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
          className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-sm font-medium bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Smartphone className="w-4 h-4 text-zinc-200 shrink-0" />
            <span className="truncate">{t('pwa.installMenuTitle')}</span>
          </span>
          <span className="text-[11px] font-semibold text-zinc-300 shrink-0">
            {canPromptInstall ? t('pwa.installCta') : t('pwa.howToInstallCta')}
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-drawer-btn"
        onClick={() => void handleTrigger()}
        className="w-full min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between gap-2 text-sm font-medium bg-white/[0.06] hover:bg-white/[0.11] active:scale-[0.985] border border-white/[0.12] text-white/90 transition-all whitespace-nowrap"
      >
        <span className="flex items-center gap-3 min-w-0">
          <Download className="w-[18px] h-[18px] shrink-0 text-white/65" />
          <span className="truncate">{t('pwa.installMenuTitle')}</span>
        </span>
        <span className="text-[11px] font-semibold text-white/65 shrink-0">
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
      className="fixed top-[max(56px,calc(env(safe-area-inset-top,0px)+52px))] left-1/2 -translate-x-1/2 z-[150] max-w-[calc(100vw-24px)] px-3.5 py-2 rounded-2xl vybe-glass-strong border-amber-400/35 flex items-center gap-2 text-xs text-amber-100 pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span className="leading-snug">{t('pwa.offlineBanner')}</span>
    </div>
  );
}
