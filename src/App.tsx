import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Database, ExternalLink, Eye, Info, Minimize2, MonitorSpeaker, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { AccountModal } from './components/AccountModal';
import { AetherStage } from './components/AetherStage';
import { AlbumCarousel3D } from './components/AlbumCarousel3D';
import { AuthModal } from './components/AuthModal';
import { VybeLogo } from './components/VybeLogo';
import { DraggablePanel } from './components/DraggablePanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthorizedHtml5VideoBackground } from './components/FullscreenVideoStage';
import { ImmersiveMusicCanvas } from './components/ImmersiveMusicCanvas';
import { LandingPage } from './components/LandingPage';
import { SpotifyCanvasBackground } from './components/SpotifyCanvasBackground';
import { LargeClock } from './components/LargeClock';
import { LayoutEditorStage } from './components/LayoutEditor';
import { LocalTrackEditorModal } from './components/LocalTrackEditorModal';
import { LyricsEngine } from './components/LyricsEngine';
import { MobileNowPlaying } from './components/MobileNowPlaying';
import { MobileShareSheet } from './components/MobileShareSheet';
import { MusicHubPanels } from './components/MusicHubPanels';
import { MusicSourceSelector } from './components/MusicSourceSelector';
import { NocturneStage } from './components/NocturneStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { OrbitPlayer } from './components/OrbitPlayer';
import { PodcastVideoStage } from './components/PodcastVideoStage';
import {
  PlaybackControlsCapsule,
  PlaybackProgressBar,
} from './components/PlaybackBar';
import { OfflineConnectivityBanner } from './components/PWAInstallControl';
import { QueueOverlayLauncher, QueuePanel } from './components/QueuePanel';
import { TopBar } from './components/TopBar';
import { TrackRatingModal } from './components/TrackRatingModal';
import { UnsavedSettingsDialog } from './components/UnsavedSettingsDialog';
import { RankingsShareModal } from './components/rankings/RankingsShareModal';
import { VybeShowcaseModal } from './components/rankings/VybeShowcaseModal';
import { VisualModesStage } from './components/VisualModesStage';
import { AlbumDetailsView } from './components/views/AlbumDetailsView';
import { ArtistProfileView } from './components/views/ArtistProfileView';
import { DiscoverView } from './components/views/DiscoverView';
import { LibraryView } from './components/views/LibraryView';
import { PlaylistView } from './components/views/PlaylistView';
import { PodcastDetailsView } from './components/views/PodcastDetailsView';
import { PodcastsView } from './components/views/PodcastsView';
import { RankingsView } from './components/views/RankingsView';
import { ReplayView } from './components/views/ReplayView';
import { RoomsView } from './components/views/RoomsView';
import { SearchView } from './components/views/SearchView';
import { SettingsView } from './components/views/SettingsView';
import { SpotifyHomeView } from './components/views/SpotifyHomeView';
import { VyboCompanion } from './components/vybo/VyboCompanion';
import { QuickPreviewProvider } from './context/QuickPreviewContext';
import { VybeProvider, useVybe } from './context/VybeContext';
import { LAYOUT_PRESETS } from './data/layoutPresets';
import { useTranslation } from './i18n/useTranslation';
import { computeFullscreenChromeState } from './services/fullscreenService';
import { LayoutModuleId } from './types/music';
import { buildStageTransitionKey } from './utils/scrollNavbarLogic';

function ModularHomeStage() {
  const {
    settings,
    effectiveLayoutPreset,
    isUiHidden,
    isQueueOpen,
    shouldOverlayQueuePanel,
    isEditingLayout,
    isMobileViewport,
  } = useVybe();
  const { t } = useTranslation();
  const presetMeta =
    LAYOUT_PRESETS.find((p) => p.id === effectiveLayoutPreset) ??
    LAYOUT_PRESETS[0];
  const stageModules = presetMeta.modules.filter(
    (m) => m !== 'progress' && m !== 'controls'
  );

  const fadeClass = `transition-opacity duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
    isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
  }`;

  const renderModule = (mod: LayoutModuleId) => {
    switch (mod) {
      case 'clock':
        return (
          <DraggablePanel
            key="clock"
            moduleId="clock"
            zIndex={22}
            allowPointerEventsInNormal={false}
          >
            <LargeClock embedded />
          </DraggablePanel>
        );
      case 'queue':
        if ((isMobileViewport || shouldOverlayQueuePanel) && !isEditingLayout) {
          return null;
        }
        if (!isQueueOpen && !isEditingLayout) return null;
        return (
          <DraggablePanel
            key="queue"
            moduleId="queue"
            zIndex={26}
            allowPointerEventsInNormal={!settings.leftPanelCollapsed}
          >
            <div className={`w-full h-full ${fadeClass}`}>
              {isQueueOpen ? (
                <QueuePanel embedded />
              ) : (
                <div className="w-full h-full rounded-3xl vybe-glass-floating flex items-center justify-center text-xs text-zinc-300 px-3 text-center">
                  {t('layout.queueHiddenPlaceholder')}
                </div>
              )}
            </div>
          </DraggablePanel>
        );
      case 'carousel':
        return (
          <DraggablePanel key="carousel" moduleId="carousel" zIndex={24}>
            <div className="w-full h-full">
              <AlbumCarousel3D embedded />
            </div>
          </DraggablePanel>
        );
      case 'aetherStage':
        return (
          <DraggablePanel key="aetherStage" moduleId="aetherStage" zIndex={24}>
            <div className="w-full h-full">
              <AetherStage />
            </div>
          </DraggablePanel>
        );
      case 'nocturneStage':
        return (
          <DraggablePanel
            key="nocturneStage"
            moduleId="nocturneStage"
            zIndex={24}
          >
            <div className="w-full h-full">
              <NocturneStage />
            </div>
          </DraggablePanel>
        );
      case 'orbit':
        return (
          <DraggablePanel key="orbit" moduleId="orbit" zIndex={24}>
            <div className="w-full h-full">
              <OrbitPlayer />
            </div>
          </DraggablePanel>
        );
      case 'nowPlaying':
        return (
          <DraggablePanel key="nowPlaying" moduleId="nowPlaying" zIndex={25}>
            <div className={`w-full h-full ${fadeClass}`}>
              <NowPlayingCard />
            </div>
          </DraggablePanel>
        );
      case 'lyrics':
        return (
          <DraggablePanel key="lyrics" moduleId="lyrics" zIndex={24}>
            <div
              className={`w-full h-full vybe-glass-floating rounded-3xl p-3 overflow-hidden ${fadeClass}`}
            >
              <LyricsEngine variant="scrolling" compactStage />
            </div>
          </DraggablePanel>
        );
      case 'sourceSelector':
        return (
          <DraggablePanel
            key="sourceSelector"
            moduleId="sourceSelector"
            zIndex={25}
          >
            <div className={`w-full h-full ${fadeClass}`}>
              <MusicSourceSelector />
            </div>
          </DraggablePanel>
        );
      case 'searchPanel':
        return (
          <DraggablePanel key="searchPanel" moduleId="searchPanel" zIndex={24}>
            <div className={`w-full h-full ${fadeClass}`}>
              <MusicHubPanels />
            </div>
          </DraggablePanel>
        );
      default:
        return null;
    }
  };

  const wrappedRenderModule = (mod: LayoutModuleId) => {
    const inner = renderModule(mod);
    if (!inner) return null;
    return (
      <ErrorBoundary
        key={`eb-${mod}`}
        sectionName={mod}
        compact
        resetKey={`${effectiveLayoutPreset}-${mod}`}
      >
        {inner}
      </ErrorBoundary>
    );
  };

  return settings.reducedMotion ? (
    <>{stageModules.map((mod) => wrappedRenderModule(mod))}</>
  ) : (
    <AnimatePresence initial={false}>
      <motion.div
        key={effectiveLayoutPreset}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        {stageModules.map((mod) => wrappedRenderModule(mod))}
      </motion.div>
    </AnimatePresence>
  );
}

function VybeShell() {
  const {
    activeView,
    homeSurfaceMode,
    settings,
    effectiveLayoutPreset,
    previewLayoutPreset,
    applyPreviewLayoutPreset,
    cancelPreviewLayoutPreset,
    canGoBack,
    goBack,
    navigateTo,
    isUiHidden,
    isImmersivePlayerView,
    isFullscreenActive,
    autoHideDelayMs,
    isEditingLayout,
    setIsEditingLayout,
    revealControls,
    hideControlsManually,
    toggleUiHidden,
    exitImmersiveFullscreen,
    togglePlay,
    playbackError,
    clearPlaybackError,
    queueNotice,
    dismissQueueNotice,
    currentTrack,
    spotifyCompatibility,
    isQueueOpen,
    shouldOverlayQueuePanel,
    isCompactQueueOpen,
    isMobileViewport,
    isMobileNowPlayingOpen,
    user,
    accountHydrationStatus,
    accountHydrationError,
    retryAccountHydration,
  } = useVybe();
  const stageTapRef = useRef<{
    x: number;
    y: number;
    pointerType: string;
    wasHidden: boolean;
  } | null>(null);
  const { t, presetCopy } = useTranslation();

  const presetMeta =
    LAYOUT_PRESETS.find((p) => p.id === effectiveLayoutPreset) ??
    LAYOUT_PRESETS[0];

  const isNormalMode = settings.visualMode === 'normal';
  const isHomeNormal = isNormalMode && activeView === 'home';
  const isCanvasLyrics = settings.visualMode === 'canvas-lyrics';
  const isModularHome = isHomeNormal && homeSurfaceMode === 'stage';

  // Exit layout edit mode if navigating away from modular home stage
  useEffect(() => {
    if (!isModularHome && isEditingLayout) {
      setIsEditingLayout(false);
    }
  }, [isModularHome, isEditingLayout, setIsEditingLayout]);

  // Measure actual persistent bottom player + safe-area clearance dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;

    const updateClearance = () => {
      if (activeView === 'settings') {
        root.style.setProperty('--vybe-bottom-player-clearance', '0px');
        return;
      }
      const vh = window.innerHeight;
      let highestTop = vh;
      for (const sel of [
        '[data-testid="mobile-expandable-mini-player"]',
        '[data-testid="playback-controls-capsule"]',
        '[data-testid="playback-progress-bar"]',
      ]) {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > vh * 0.5 && rect.top < highestTop) {
          highestTop = rect.top;
        }
      }
      const clearance =
        highestTop < vh ? Math.max(0, Math.ceil(vh - highestTop)) : 0;
      root.style.setProperty('--vybe-bottom-player-clearance', `${clearance}px`);
    };

    updateClearance();
    const rafId = window.requestAnimationFrame(updateClearance);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateClearance);
      for (const sel of [
        '[data-testid="mobile-expandable-mini-player"]',
        '[data-testid="playback-controls-capsule"]',
        '[data-testid="playback-progress-bar"]',
      ]) {
        const el = document.querySelector(sel);
        if (el) observer.observe(el);
      }
    }

    window.addEventListener('resize', updateClearance, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', updateClearance);
    };
  }, [
    activeView,
    isMobileViewport,
    effectiveLayoutPreset,
    currentTrack?.id,
  ]);

  // Global keyboard shortcuts: Space (play/pause), Escape / 'i' (reveal/toggle immersive UI)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (target?.closest('[role="dialog"]')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Escape') {
        if (previewLayoutPreset) {
          cancelPreviewLayoutPreset();
        } else if (isEditingLayout) {
          setIsEditingLayout(false);
        } else if (isFullscreenActive) {
          void exitImmersiveFullscreen();
        } else if (isUiHidden) {
          revealControls();
        }
      } else if ((e.key === 'i' || e.key === 'I') && !isEditingLayout && activeView !== 'settings') {
        toggleUiHidden();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    togglePlay,
    isUiHidden,
    isFullscreenActive,
    isEditingLayout,
    activeView,
    previewLayoutPreset,
    cancelPreviewLayoutPreset,
    setIsEditingLayout,
    revealControls,
    exitImmersiveFullscreen,
    toggleUiHidden,
  ]);

  const renderMainStage = () => {
    if (!isNormalMode) {
      return <VisualModesStage />;
    }

    switch (activeView) {
      case 'discover':
        return <DiscoverView />;
      case 'album':
        return <AlbumDetailsView />;
      case 'artist':
        return <ArtistProfileView />;
      case 'search':
        return <SearchView />;
      case 'library':
        return <LibraryView />;
      case 'playlist':
        return <PlaylistView />;
      case 'podcasts':
        return <PodcastsView />;
      case 'podcast':
        return <PodcastDetailsView />;
      case 'rankings':
        return <RankingsView />;
      case 'replay':
        return <ReplayView />;
      case 'rooms':
        return <RoomsView />;
      case 'settings':
        return <SettingsView />;
      case 'home':
      default:
        return homeSurfaceMode === 'feed' ? (
          <SpotifyHomeView />
        ) : (
          <ModularHomeStage />
        );
    }
  };

  const { hideTopBar, hideDesktopSidePanels, showExitButton } =
    computeFullscreenChromeState({
      isFullscreenActive,
      isUiHidden,
    });

  const showDesktopOuterQueueLayer =
    !isMobileViewport &&
    !shouldOverlayQueuePanel &&
    !isModularHome &&
    !hideDesktopSidePanels &&
    isCanvasLyrics &&
    activeView !== 'settings' &&
    isQueueOpen;
  const showCompactQueueOverlay =
    !isMobileViewport &&
    shouldOverlayQueuePanel &&
    !isEditingLayout &&
    activeView !== 'settings';
  const showCompactQueueLauncher =
    showCompactQueueOverlay &&
    !hideDesktopSidePanels &&
    !isCompactQueueOpen &&
    (isModularHome || isCanvasLyrics);
  const showMobileQueueDrawer =
    isMobileViewport && !isEditingLayout && isQueueOpen && activeView !== 'settings';

  const stageTransitionKey = buildStageTransitionKey({
    visualMode: settings.visualMode,
    activeView,
    homeSurfaceMode,
  });

  const playbackFadeClass = `transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
    isUiHidden ? '!opacity-0 translate-y-3 !pointer-events-none' : 'opacity-100 translate-y-0'
  }`;

  const interactiveTapExclusionSelector =
    'button, a, input, select, textarea, [role="button"], [role="slider"], [role="tab"], [role="menuitem"], [role="listbox"], [role="option"], [role="dialog"], [data-portal-menu="true"], [data-no-immersive="true"]';

  return (
    <div
      onPointerDown={(e) => {
        if (isEditingLayout || isMobileNowPlayingOpen || (!isImmersivePlayerView && !isUiHidden)) {
          stageTapRef.current = null;
          return;
        }
        const target = e.target as HTMLElement | null;
        if (target?.closest(interactiveTapExclusionSelector)) {
          stageTapRef.current = null;
          return;
        }
        stageTapRef.current = {
          x: e.clientX,
          y: e.clientY,
          pointerType: e.pointerType,
          wasHidden: isUiHidden,
        };
      }}
      onClick={(e) => {
        const start = stageTapRef.current;
        stageTapRef.current = null;
        if (!start || isEditingLayout || isMobileNowPlayingOpen) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest(interactiveTapExclusionSelector)) return;
        if (start.wasHidden || isUiHidden) {
          revealControls();
        } else if (
          isImmersivePlayerView &&
          (start.pointerType === 'touch' ||
            isMobileViewport ||
            settings.visibilityMode === 'manual-immersive')
        ) {
          hideControlsManually();
        }
      }}
      className={`fixed inset-0 w-full h-full overflow-hidden bg-[#040509] ${
        settings.reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      {/* Fullscreen Immersive WebGL Music Visualizer Canvas (z-0, yields to Video Background when active) */}
      <ImmersiveMusicCanvas />

      {/* Fullscreen Authorized HTML5 Video Background (z-[1], edge-to-edge behind HUD when playing authorized HTML5 video files) */}
      <AuthorizedHtml5VideoBackground />
      <SpotifyCanvasBackground />

      <LayoutEditorStage
        activeModules={
          isCanvasLyrics ? ['queue', 'progress', 'controls'] : presetMeta.modules
        }
      >
        {/* Center Stage Layer (fixed inset-0 z-20) — smoothly crossfades without unmounting background, video, or playback bar */}
        <main
          data-vybe-main-stage="true"
          className={`fixed inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-out opacity-100 ${
            isModularHome ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
              {settings.reducedMotion ? (
            <div
              data-vybe-stage-key={stageTransitionKey}
              className={`w-full h-full flex items-center justify-center ${
                isModularHome ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            >
              <ErrorBoundary
                sectionName="Main Stage"
                resetKey={stageTransitionKey}
              >
                {renderMainStage()}
              </ErrorBoundary>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              <motion.div
                key={stageTransitionKey}
                data-vybe-stage-key={stageTransitionKey}
                initial={{ opacity: 0, scale: 0.988 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.992 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className={`absolute inset-0 w-full h-full flex items-center justify-center ${
                  isModularHome ? 'pointer-events-none' : 'pointer-events-auto'
                }`}
              >
                <ErrorBoundary
                  sectionName="Main Stage"
                  resetKey={stageTransitionKey}
                >
                  {renderMainStage()}
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          )}
        </main>

        {/* Top Navigation Bar (fixed top-0 z-30, fades smoothly on Auto-Hide or Immersive Fullscreen) */}
        <div
          className={`fixed top-0 inset-x-0 z-30 transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            hideTopBar
              ? 'opacity-0 -translate-y-3 pointer-events-none'
              : 'opacity-100 pointer-events-auto'
          }`}
        >
          <ErrorBoundary sectionName="Navigation" compact>
            <TopBar />
          </ErrorBoundary>
        </div>

        {/* Discreet Floating Back Button below Header (only when backward navigation is available) */}
        {canGoBack && activeView !== 'home' && isNormalMode && (
          <div
            className={`fixed top-[max(70px,calc(env(safe-area-inset-top,0px)+68px))] sm:top-[max(68px,calc(env(safe-area-inset-top,0px)+64px))] left-[max(0.75rem,env(safe-area-inset-left,0px))] sm:left-[max(1.75rem,env(safe-area-inset-left,0px))] z-[31] pointer-events-none transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isUiHidden ? 'opacity-0 -translate-y-2' : 'opacity-100 translate-y-0'
            }`}
          >
            <button
              type="button"
              data-testid="floating-back-btn"
              onClick={goBack}
              aria-label={t('nav.back')}
              title={t('nav.back')}
              className={`group min-h-[40px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 active:scale-[0.97] transition-all duration-200 shadow-lg backdrop-blur-xl border border-white/10 ${
                isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
              <span>{t('nav.back')}</span>
            </button>
          </div>
        )}

        {/* Transient Full-Stage Layout Preview Banner */}
        {previewLayoutPreset && isModularHome && !isEditingLayout && (
          <div
            role="region"
            aria-label={t('layout.previewTitle')}
            className="fixed top-[max(60px,calc(env(safe-area-inset-top,0px)+56px))] left-1/2 -translate-x-1/2 z-[45] max-w-[calc(100vw-24px)] pointer-events-auto vybe-glass-floating rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 border border-white/25 shadow-2xl"
          >
            <Eye className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-xs font-medium text-white whitespace-nowrap">
              {t('nav.previewingPreset')}{' '}
              <strong>{presetCopy(previewLayoutPreset).name}</strong>
            </span>
            <button
              type="button"
              onClick={applyPreviewLayoutPreset}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
            >
              <Check className="w-3 h-3" />
              <span>{t('common.apply')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('settings');
              }}
              className="px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:bg-white/15 transition-colors"
            >
              {t('common.cancel')}
            </button>
          </div>
        )}

        {/* Queue Overlay: Desktop Canvas+Lyrics Left Sidebar (matches Normal mode geometry, glass & collapse parity) */}
        {showDesktopOuterQueueLayer && (
          <DraggablePanel
            key="canvas-queue"
            moduleId="queue"
            zIndex={32}
            allowPointerEventsInNormal={!settings.leftPanelCollapsed}
          >
            <div
              className={`w-full h-full transition-opacity duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              <ErrorBoundary
                sectionName="Playback Queue"
                compact
                resetKey={`${activeView}-${settings.visualMode}-d`}
              >
                <QueuePanel embedded />
              </ErrorBoundary>
            </div>
          </DraggablePanel>
        )}

        {/* Compact Desktop / Portrait Floating Queue Launcher + Glass Overlay Drawer */}
        {showCompactQueueLauncher && (
          <div
            className={`fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+58px))] left-3 sm:left-5 z-[34] transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isUiHidden
                ? 'opacity-0 -translate-y-2 pointer-events-none'
                : 'opacity-100 translate-y-0'
            }`}
          >
            <QueueOverlayLauncher />
          </div>
        )}

        {showCompactQueueOverlay && (
          <ErrorBoundary
            sectionName="Playback Queue"
            compact
            resetKey={`${activeView}-${settings.visualMode}-c`}
          >
            <QueuePanel compactOverlay />
          </ErrorBoundary>
        )}

        {/* Mobile Queue Drawer (portals cleanly to document.body at z-[115]/z-[185]) */}
        {showMobileQueueDrawer && (
          <ErrorBoundary
            sectionName="Playback Queue"
            compact
            resetKey={`${activeView}-${settings.visualMode}-m`}
          >
            <QueuePanel />
          </ErrorBoundary>
        )}

        {/* Single Persistent Bottom Playback Bar (hidden in Settings while preserving background audio & playback state) */}
        {activeView !== 'settings' && (
          <>
            <DraggablePanel
              moduleId="progress"
              zIndex={30}
              className={playbackFadeClass}
            >
              <div className="w-full h-full">
                <ErrorBoundary sectionName="Progress Bar" compact>
                  <PlaybackProgressBar embedded />
                </ErrorBoundary>
              </div>
            </DraggablePanel>
            <DraggablePanel
              moduleId="controls"
              zIndex={30}
              className={playbackFadeClass}
            >
              <div className="w-full h-full flex items-center justify-center">
                <ErrorBoundary sectionName="Playback Controls" compact>
                  <PlaybackControlsCapsule embedded />
                </ErrorBoundary>
              </div>
            </DraggablePanel>
          </>
        )}
      </LayoutEditorStage>

      {/* Queue Action Toast Notice (Add to Queue / Play Next / Errors / Remote Info) */}
      <AnimatePresence>
        {queueNotice && (
          <motion.div
            key={queueNotice.id}
            role={queueNotice.type === 'error' ? 'alert' : 'status'}
            initial={settings.reducedMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={settings.reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={`fixed top-[max(62px,calc(env(safe-area-inset-top,0px)+58px))] right-3 sm:right-7 z-[195] max-w-[min(360px,calc(100vw-24px))] px-3.5 py-2.5 rounded-2xl vybe-glass-strong flex items-center gap-2.5 text-xs shadow-2xl pointer-events-auto ${
              queueNotice.type === 'error'
                ? 'border border-rose-400/35 text-rose-100'
                : queueNotice.type === 'success'
                  ? 'border border-emerald-400/30 text-emerald-50'
                  : 'border border-white/20 text-zinc-100'
            }`}
          >
            {queueNotice.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
            ) : queueNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span className="flex-1 min-w-0 leading-snug">{queueNotice.text}</span>
            <button
              type="button"
              onClick={dismissQueueNotice}
              aria-label={t('common.close')}
              className="p-1 rounded-lg hover:bg-white/12 text-zinc-300 hover:text-white shrink-0 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle Offline Connectivity Notice */}
      <OfflineConnectivityBanner />

      {/* Non-blocking Cloud Hydration Error Banner (prevents accidental overwrite of server state) */}
      {user && accountHydrationStatus === 'ERROR' && (
        <div
          role="alert"
          className="fixed top-[max(60px,calc(env(safe-area-inset-top,0px)+56px))] left-1/2 -translate-x-1/2 z-[195] max-w-xl w-[calc(100vw-24px)] px-3.5 py-2.5 rounded-2xl vybe-glass-strong border border-amber-400/40 bg-[#18121E]/95 flex flex-wrap items-center gap-2.5 text-xs text-amber-100 shadow-2xl"
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="flex-1 min-w-[180px] leading-snug">
            {accountHydrationError || t('persistence.hydrationErrorBanner')}
          </span>
          <button
            type="button"
            onClick={() => void retryAccountHydration()}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-50 text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t('persistence.retryLoad')}</span>
          </button>
        </div>
      )}

      {/* Dismissible Playback Notice (e.g. Spotify DRM / Free account / Spotify Connect fallback) */}
      {playbackError && (
        <div
          role="alert"
          className={`fixed ${
            activeView === 'settings'
              ? 'bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))]'
              : 'bottom-[max(6.25rem,calc(env(safe-area-inset-bottom,0px)+6rem))] sm:bottom-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+7rem))]'
          } left-1/2 -translate-x-1/2 z-40 max-w-lg w-[92vw] px-3.5 py-2.5 rounded-2xl vybe-glass-floating border border-amber-400/30 flex flex-wrap items-center gap-2.5 text-xs text-amber-100 shadow-xl`}
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="flex-1 min-w-[180px] leading-snug">
            {playbackError}
          </span>
          {!spotifyCompatibility.drmSupported && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  clearPlaybackError();
                  navigateTo('settings');
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium transition-colors"
              >
                <MonitorSpeaker className="w-3 h-3" />
                <span>{t('player.connectShort')}</span>
              </button>
              <a
                href={currentTrack?.externalUrl || 'https://open.spotify.com/'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 text-[11px] font-medium transition-colors"
              >
                <span>Spotify</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
          <button
            type="button"
            onClick={clearPlaybackError}
            aria-label={t('common.close')}
            className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Accessible Exit from Manual Immersive Mode (hidden at rest, appears on hover/keyboard focus) */}
      {isUiHidden && autoHideDelayMs === 0 && (
        <button
          type="button"
          onClick={revealControls}
          aria-label={t('nav.showControls')}
          className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom,0px))] left-4 sm:left-6 z-40 min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-zinc-200 vybe-glass-subtle opacity-0 hover:opacity-95 focus-visible:opacity-100 transition-opacity duration-200"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{t('nav.showControls')}</span>
        </button>
      )}

      {/* Discoverable Safe-Area Exit Button for User-Initiated Immersive Fullscreen */}
      {showExitButton && !isMobileNowPlayingOpen && (
        <button
          type="button"
          data-testid="exit-immersive-fullscreen-btn"
          data-no-immersive="true"
          onClick={() => void exitImmersiveFullscreen()}
          aria-label={t('nav.exitFullscreen')}
          title={t('nav.exitFullscreen')}
          className={`fixed top-[max(12px,env(safe-area-inset-top,0px))] right-[max(12px,env(safe-area-inset-right,0px))] z-[42] min-w-[44px] min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl vybe-glass-subtle border border-white/15 text-xs font-medium text-white shadow-lg transition-[opacity,background-color] duration-300 hover:bg-white/15 focus-visible:opacity-100 ${
            isUiHidden ? 'opacity-40 hover:opacity-100' : 'opacity-100'
          }`}
        >
          <Minimize2 className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">{t('nav.exitFullscreen')}</span>
        </button>
      )}

      {/* VYBO Intelligent Robotic Companion */}
      <ErrorBoundary sectionName="VYBO Companion" compact>
        <VyboCompanion />
      </ErrorBoundary>

      {/* Unified Podcast Video Stage (Audio/Video synchronized coordinator) */}
      <ErrorBoundary sectionName="Podcast Video" compact>
        <PodcastVideoStage />
      </ErrorBoundary>

      {/* Mobile Full-Screen Expandable Now Playing & Custom Share Sheet */}
      <ErrorBoundary sectionName="Mobile Now Playing" compact>
        <MobileNowPlaying />
      </ErrorBoundary>
    </div>
  );
}

function VybeRoot() {
  const {
    user,
    authLoading,
    pendingLocalMigration,
    importLocalDataToAccount,
    dismissLocalMigration,
    shareModalTrack,
    shareModalCanvasUrl,
    closeShareModal,
    rankingsSharePayload,
    openRankingsShare,
    closeRankingsShare,
  } = useVybe();
  const { t } = useTranslation();

  if (authLoading) {
    return (
      <div className="fixed inset-0 w-full h-full bg-[#040509] flex items-center justify-center pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
        <div className="flex flex-col items-center gap-3.5">
          <VybeLogo size="lg" withWordmark floating glow />
          <div className="w-28 h-[2px] rounded-full bg-white/10 overflow-hidden">
            <div className="h-full w-1/2 bg-gradient-to-r from-white/40 via-white to-white/40 animate-pulse" />
          </div>
          <p className="text-xs text-zinc-400 tracking-wide">
            {t('auth.restoringSession')}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingPage />
        <OfflineConnectivityBanner />
        <AuthModal />
      </>
    );
  }

  return (
    <>
      <VybeShell />
      <AuthModal />
      <AccountModal />
      <LocalTrackEditorModal />
      <TrackRatingModal />
      <VybeShowcaseModal
        onShareAlbum={(album, tracks) =>
          openRankingsShare({
            template: 'album',
            album,
            showcaseTracks: tracks,
          })
        }
      />
      <RankingsShareModal
        payload={rankingsSharePayload}
        onClose={closeRankingsShare}
      />
      <UnsavedSettingsDialog />
      {shareModalTrack && (
        <MobileShareSheet
          open={Boolean(shareModalTrack)}
          onClose={closeShareModal}
          track={shareModalTrack}
          canvasVideoUrl={shareModalCanvasUrl}
        />
      )}
      {pendingLocalMigration && (
        <div
          role="dialog"
          aria-label={t('migration.title')}
          className="fixed bottom-24 sm:bottom-28 right-4 sm:right-7 z-[140] max-w-sm w-[calc(100vw-32px)] rounded-2xl vybe-glass-strong border border-white/20 p-4 shadow-2xl space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <Database className="w-4 h-4 vybe-adaptive-text shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-white">
                {t('migration.title')}
              </p>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                {t('migration.body', {
                  playlists: pendingLocalMigration.playlistsCount,
                  favorites: pendingLocalMigration.favoritesCount,
                  albums: pendingLocalMigration.savedAlbumsCount,
                  name: user.displayName,
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissLocalMigration}
              className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/12 text-zinc-200 transition-colors"
            >
              {t('migration.dismiss')}
            </button>
            <button
              type="button"
              onClick={() => void importLocalDataToAccount()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold vybe-adaptive-accent"
            >
              {t('migration.importAll')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <VybeProvider>
      <QuickPreviewProvider>
        <VybeRoot />
      </QuickPreviewProvider>
    </VybeProvider>
  );
}
