import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ExternalLink, Eye, Info, MonitorSpeaker, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { AetherStage } from './components/AetherStage';
import { AlbumCarousel3D } from './components/AlbumCarousel3D';
import { AudioReactiveBorder } from './components/AudioReactiveBorder';
import { DraggablePanel } from './components/DraggablePanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthorizedHtml5VideoBackground } from './components/FullscreenVideoStage';
import { SpotifyCanvasBackground } from './components/SpotifyCanvasBackground';
import { ImmersiveMusicCanvas } from './components/ImmersiveMusicCanvas';
import { LargeClock } from './components/LargeClock';
import { LayoutEditorStage } from './components/LayoutEditor';
import { LyricsEngine } from './components/LyricsEngine';
import { MusicHubPanels } from './components/MusicHubPanels';
import { MusicSourceSelector } from './components/MusicSourceSelector';
import { NocturneStage } from './components/NocturneStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { OrbitPlayer } from './components/OrbitPlayer';
import {
  PlaybackControlsCapsule,
  PlaybackProgressBar,
} from './components/PlaybackBar';
import { QueuePanel } from './components/QueuePanel';
import { TopBar } from './components/TopBar';
import { VisualModesStage } from './components/VisualModesStage';
import { AlbumDetailsView } from './components/views/AlbumDetailsView';
import { ArtistProfileView } from './components/views/ArtistProfileView';
import { LibraryView } from './components/views/LibraryView';
import { PlaylistView } from './components/views/PlaylistView';
import { SearchView } from './components/views/SearchView';
import { SettingsView } from './components/views/SettingsView';
import { SpotifyHomeView } from './components/views/SpotifyHomeView';
import { VybeProvider, useVybe } from './context/VybeContext';
import { LAYOUT_PRESETS } from './data/layoutPresets';
import { useTranslation } from './i18n/useTranslation';
import { LayoutModuleId } from './types/music';

function ModularHomeStage() {
  const {
    settings,
    effectiveLayoutPreset,
    isUiHidden,
    isQueueOpen,
    isEditingLayout,
  } = useVybe();
  const { t } = useTranslation();
  const presetMeta =
    LAYOUT_PRESETS.find((p) => p.id === effectiveLayoutPreset) ??
    LAYOUT_PRESETS[0];
  const stageModules = presetMeta.modules.filter(
    (m) => m !== 'progress' && m !== 'controls'
  );

  const fadeClass = `transition-opacity duration-500 ease-out ${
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
            <div className={`w-full h-full ${fadeClass}`}>
              <AlbumCarousel3D embedded />
            </div>
          </DraggablePanel>
        );
      case 'aetherStage':
        return (
          <DraggablePanel key="aetherStage" moduleId="aetherStage" zIndex={24}>
            <div className={`w-full h-full ${fadeClass}`}>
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
            <div className={`w-full h-full ${fadeClass}`}>
              <NocturneStage />
            </div>
          </DraggablePanel>
        );
      case 'orbit':
        return (
          <DraggablePanel key="orbit" moduleId="orbit" zIndex={24}>
            <div className={`w-full h-full ${fadeClass}`}>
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
    isEditingLayout,
    setIsEditingLayout,
    revealControls,
    hideControlsManually,
    togglePlay,
    playbackError,
    clearPlaybackError,
    queueNotice,
    dismissQueueNotice,
    currentTrack,
    spotifyCompatibility,
  } = useVybe();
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

  // Global keyboard shortcuts: Space (play/pause), Escape / 'i' (reveal/toggle immersive UI)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Escape') {
        if (previewLayoutPreset) {
          cancelPreviewLayoutPreset();
        } else if (isEditingLayout) {
          setIsEditingLayout(false);
        } else if (isUiHidden) {
          revealControls();
        }
      } else if (
        (e.key === 'i' || e.key === 'I') &&
        settings.visibilityMode === 'manual-immersive' &&
        !isEditingLayout
      ) {
        if (isUiHidden) {
          revealControls();
        } else {
          hideControlsManually();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    togglePlay,
    isUiHidden,
    isEditingLayout,
    previewLayoutPreset,
    cancelPreviewLayoutPreset,
    setIsEditingLayout,
    revealControls,
    hideControlsManually,
    settings.visibilityMode,
  ]);

  const renderMainStage = () => {
    if (!isNormalMode) {
      return <VisualModesStage />;
    }

    switch (activeView) {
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

  const showOuterQueueLayer =
    !isModularHome && isCanvasLyrics && activeView === 'home';

  const stageTransitionKey = !isNormalMode
    ? 'mode-visual-stage'
    : activeView === 'home'
      ? homeSurfaceMode === 'feed'
        ? 'home-feed'
        : 'home-modular'
      : `view-${activeView}`;

  const playbackFadeClass = `transition-opacity duration-500 ease-out ${
    isUiHidden ? '!opacity-0 !pointer-events-none' : 'opacity-100'
  }`;

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden bg-[#040509] ${
        settings.reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      {/* Fullscreen Immersive WebGL Music Visualizer Canvas (z-0, yields to Video Background when active) */}
      <ImmersiveMusicCanvas />

      {/* Fullscreen Authorized HTML5 Video Background (z-[1], edge-to-edge behind HUD when playing authorized HTML5 video files) */}
      <AuthorizedHtml5VideoBackground />
      {/* Silent Spotify Canvas layer; independent from local video/audio playback. */}
      <SpotifyCanvasBackground />

      {/* Organic Audio-Reactive Screen Perimeter Waves (z-10, always visible) */}
      <AudioReactiveBorder />

      <LayoutEditorStage activeModules={presetMeta.modules}>
        {/* Center Stage Layer (fixed inset-0 z-20) — smoothly crossfades without unmounting background, video, or playback bar */}
        <main
          className={`fixed inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-out ${
            isModularHome ? 'pointer-events-none' : ''
          } ${
            !isHomeNormal && isNormalMode && isUiHidden
              ? 'opacity-0 pointer-events-none'
              : isModularHome
                ? 'opacity-100'
                : 'opacity-100 pointer-events-auto'
          }`}
        >
              {settings.reducedMotion ? (
            <div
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
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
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

        {/* Top Navigation Bar (fixed top-0 z-30, fades smoothly on Auto-Hide) */}
        <div
          className={`fixed top-0 inset-x-0 z-30 transition-opacity duration-500 ease-out ${
            isUiHidden
              ? 'opacity-0 pointer-events-none'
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
            className={`fixed top-[56px] sm:top-[64px] left-3 sm:left-7 z-[31] pointer-events-none transition-opacity duration-500 ease-out ${
              isUiHidden ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <button
              type="button"
              data-testid="floating-back-btn"
              onClick={goBack}
              aria-label={t('nav.back')}
              title={t('nav.back')}
              className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 active:scale-[0.97] transition-all duration-200 shadow-lg backdrop-blur-xl border border-white/10 ${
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
            className="fixed top-[60px] left-1/2 -translate-x-1/2 z-[45] max-w-[calc(100vw-24px)] pointer-events-auto vybe-glass-floating rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 border border-white/25 shadow-2xl"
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

        {/* Left Floating Queue Overlay (for Video Stage & Canvas+Lyrics when not modular home) */}
        {showOuterQueueLayer && (
          <div
            className={`transition-opacity duration-500 ease-out ${
              isUiHidden
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100 pointer-events-auto'
            }`}
          >
            <ErrorBoundary
              sectionName="Playback Queue"
              compact
              resetKey={`${activeView}-${settings.visualMode}`}
            >
              <QueuePanel />
            </ErrorBoundary>
          </div>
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
            className={`fixed top-[62px] right-3 sm:right-7 z-[130] max-w-[min(360px,calc(100vw-24px))] px-3.5 py-2.5 rounded-2xl vybe-glass-strong flex items-center gap-2.5 text-xs shadow-2xl pointer-events-auto ${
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

      {/* Dismissible Playback Notice (e.g. Spotify DRM / Free account / Spotify Connect fallback) */}
      {playbackError && (
        <div
          role="alert"
          className={`fixed ${
            activeView === 'settings' ? 'bottom-5' : 'bottom-28'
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

      {/* Accessible Exit from Manual Immersive Mode */}
      {isUiHidden && settings.visibilityMode === 'manual-immersive' && (
        <button
          type="button"
          onClick={revealControls}
          aria-label={t('nav.showControls')}
          className="fixed bottom-6 left-4 sm:left-6 z-40 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-zinc-200 vybe-glass-subtle opacity-75 hover:opacity-100 hover:bg-white/15 transition-all"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{t('nav.showControls')}</span>
        </button>
      )}
    </div>
  );
}

export default function App() {
  return (
    <VybeProvider>
      <VybeShell />
    </VybeProvider>
  );
}
