import { ArrowLeft, EyeOff, Move, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';

export function TopBar() {
  const {
    activeView,
    homeSurfaceMode,
    setHomeSurfaceMode,
    canGoBack,
    goBack,
    navigateTo,
    settings,
    effectiveLayoutPreset,
    activeClockConfig,
    isEditingLayout,
    setIsEditingLayout,
    cancelPreviewLayoutPreset,
    hideControlsManually,
  } = useVybe();
  const { t, language } = useTranslation();

  const isUltraMinimal = effectiveLayoutPreset === 'ultra-minimal';
  const isVideoBgNormal = false;

  const canEditHomeLayout =
    activeView === 'home' &&
    homeSurfaceMode === 'stage' &&
    settings.visualMode === 'normal';

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isVideoBgNormal || !activeClockConfig.visible) return;
    setNow(new Date());
    const id = window.setInterval(
      () => setNow(new Date()),
      activeClockConfig.showSeconds ? 1000 : 5000
    );
    return () => window.clearInterval(id);
  }, [
    isVideoBgNormal,
    activeClockConfig.visible,
    activeClockConfig.showSeconds,
  ]);

  const hours24 = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const seconds = now.getSeconds().toString().padStart(2, '0');
  const displayHour =
    activeClockConfig.format === '24h'
      ? hours24.toString().padStart(2, '0')
      : String(hours24 % 12 || 12);
  const compactTime = activeClockConfig.showSeconds
    ? `${displayHour}:${minutes}:${seconds}`
    : `${displayHour}:${minutes}`;

  const handleReturnHomeStage = () => {
    if (isEditingLayout) setIsEditingLayout(false);
    cancelPreviewLayoutPreset();
    setHomeSurfaceMode('stage');
    navigateTo('home');
  };

  const ghostBtnClass = isUltraMinimal
    ? 'bg-transparent border border-transparent hover:bg-white/[0.08] text-white/75 hover:text-white'
    : 'text-zinc-200 vybe-glass-subtle hover:bg-white/15';

  return (
    <header
      className={`w-full px-3 sm:px-7 pt-3 sm:pt-3.5 pb-1 flex items-center justify-between gap-2 sm:gap-4 z-30 transition-opacity duration-300 ${
        isUltraMinimal ? 'bg-transparent' : ''
      }`}
      style={
        isUltraMinimal
          ? { textShadow: '0 2px 10px rgba(0, 0, 0, 0.8)' }
          : undefined
      }
    >
      {/* Left: Interactive VYBE Wordmark + Back + Accessible Primary Navigation */}
      <div className="flex items-center gap-2.5 sm:gap-6 min-w-0">
        <button
          type="button"
          onClick={handleReturnHomeStage}
          aria-label={t('nav.returnHome')}
          title={t('nav.returnHome')}
          className={`font-display text-sm sm:text-lg font-semibold tracking-[0.18em] sm:tracking-[0.2em] hover:text-white hover:opacity-100 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md px-1 cursor-pointer ${
            isUltraMinimal ? 'text-white/80' : 'text-white/95'
          }`}
        >
          VYBE
        </button>

        {canGoBack && activeView !== 'home' && (
          <button
            type="button"
            onClick={goBack}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${ghostBtnClass}`}
            aria-label={t('nav.back')}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('nav.back')}</span>
          </button>
        )}

        <nav
          aria-label={t('nav.primaryNav')}
          className={`flex items-center gap-2.5 sm:gap-5 text-xs sm:text-sm font-medium overflow-x-auto vybe-scroll transition-opacity duration-300 ${
            isUltraMinimal ? 'opacity-70 hover:opacity-100 focus-within:opacity-100' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => {
              cancelPreviewLayoutPreset();
              setHomeSurfaceMode('stage');
              navigateTo('home');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'home' && homeSurfaceMode === 'stage'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            {t('nav.stage')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (isEditingLayout) setIsEditingLayout(false);
              cancelPreviewLayoutPreset();
              setHomeSurfaceMode('feed');
              navigateTo('home');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'home' && homeSurfaceMode === 'feed'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            {t('nav.forYou')}
          </button>
          <button
            type="button"
            onClick={() => {
              cancelPreviewLayoutPreset();
              navigateTo('search');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'search'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            {t('nav.search')}
          </button>
          <button
            type="button"
            onClick={() => {
              cancelPreviewLayoutPreset();
              navigateTo('library');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'library' || activeView === 'playlist'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            {t('nav.library')}
          </button>
        </nav>
      </div>

      {/* Right: Optional Reserved Clock + Edit Layout + Immersive Hide + Settings */}
      <div
        className={`flex items-center gap-1.5 sm:gap-2.5 shrink-0 transition-opacity duration-300 ${
          isUltraMinimal ? 'opacity-75 hover:opacity-100 focus-within:opacity-100' : ''
        }`}
      >
        {isVideoBgNormal && activeClockConfig.visible && (
          <time
            aria-label={
              language === 'es'
                ? `Hora actual ${compactTime}`
                : `Current time ${compactTime}`
            }
            className="hidden sm:inline-block font-clock text-xl font-light tracking-wider text-zinc-100 tabular-nums px-2 select-none"
            style={{
              opacity: Math.max(0.35, activeClockConfig.opacity / 100),
              textShadow: '0 0 18px rgba(var(--vybe-glow), 0.45)',
            }}
          >
            {compactTime}
          </time>
        )}

        {canEditHomeLayout && (
          <button
            type="button"
            onClick={() => setIsEditingLayout(!isEditingLayout)}
            aria-pressed={isEditingLayout}
            title={t('layout.editorSubtitle')}
            aria-label={isEditingLayout ? t('nav.done') : t('nav.editLayout')}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isEditingLayout
                ? 'bg-white text-zinc-950 font-semibold shadow'
                : ghostBtnClass
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            {!isUltraMinimal && (
              <span className="hidden lg:inline">
                {isEditingLayout ? t('nav.done') : t('nav.editLayout')}
              </span>
            )}
          </button>
        )}

        {settings.visibilityMode === 'manual-immersive' && !isEditingLayout && (
          <button
            type="button"
            onClick={hideControlsManually}
            title={t('nav.hideControls')}
            aria-label={t('nav.hideControls')}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${ghostBtnClass}`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            {!isUltraMinimal && (
              <span className="hidden lg:inline">{t('nav.hideUi')}</span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (isEditingLayout) setIsEditingLayout(false);
            cancelPreviewLayoutPreset();
            navigateTo(activeView === 'settings' ? 'home' : 'settings');
          }}
          aria-label={t('nav.settings')}
          title={t('nav.settings')}
          className={`p-2 rounded-xl transition-colors shrink-0 ${
            activeView === 'settings'
              ? 'bg-white/20 text-white'
              : isUltraMinimal
                ? 'bg-transparent text-white/75 hover:text-white hover:bg-white/[0.08]'
                : 'vybe-glass-subtle text-zinc-200/85 hover:text-white hover:bg-white/15'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
