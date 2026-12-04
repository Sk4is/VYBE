import { ArrowLeft, EyeOff, Move, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';

export function TopBar() {
  const {
    activeView,
    homeSurfaceMode,
    setHomeSurfaceMode,
    canGoBack,
    goBack,
    navigateTo,
    settings,
    activeClockConfig,
    isEditingLayout,
    setIsEditingLayout,
    cancelPreviewLayoutPreset,
    hideControlsManually,
  } = useVybe();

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

  return (
    <header className="w-full px-5 sm:px-7 pt-3.5 pb-1 flex items-center justify-between gap-4 z-30">
      {/* Left: Interactive VYBE Wordmark + Back + Accessible Primary Navigation */}
      <div className="flex items-center gap-4 sm:gap-6 min-w-0">
        <button
          type="button"
          onClick={handleReturnHomeStage}
          aria-label="Return to VYBE Home Stage"
          title="Return to Home Stage"
          className="font-display text-base sm:text-lg font-semibold tracking-[0.2em] text-white/95 hover:text-white hover:opacity-100 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md px-1 cursor-pointer"
        >
          VYBE
        </button>

        {canGoBack && activeView !== 'home' && (
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-3.5 sm:gap-5 text-xs sm:text-sm font-medium overflow-x-auto vybe-scroll"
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
            Stage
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
            For You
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
            Search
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
            Library
          </button>
        </nav>
      </div>

      {/* Right: Optional Reserved Clock + Edit Layout + Immersive Hide + Settings */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {isVideoBgNormal && activeClockConfig.visible && (
          <time
            aria-label={`Current time ${compactTime}`}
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
            title="Drag, snap, and resize layout panels"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isEditingLayout
                ? 'bg-white text-zinc-950 font-semibold shadow'
                : 'text-zinc-200 vybe-glass-subtle hover:bg-white/15'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {isEditingLayout ? 'Done' : 'Edit Layout'}
            </span>
          </button>
        )}

        {settings.visibilityMode === 'manual-immersive' && !isEditingLayout && (
          <button
            type="button"
            onClick={hideControlsManually}
            title="Hide interface controls (Immersive Mode)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Hide UI</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (isEditingLayout) setIsEditingLayout(false);
            cancelPreviewLayoutPreset();
            navigateTo(activeView === 'settings' ? 'home' : 'settings');
          }}
          aria-label="Open settings"
          className={`p-2 rounded-xl vybe-glass-subtle transition-colors shrink-0 ${
            activeView === 'settings'
              ? 'bg-white/20 text-white'
              : 'text-zinc-200/85 hover:text-white hover:bg-white/15'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
