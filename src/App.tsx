import { AlertTriangle, Eye, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { AlbumCarousel3D } from './components/AlbumCarousel3D';
import {
  ArtistInfoPanel,
  ArtistReleasesPanel,
  ArtistTracksPanel,
} from './components/ArtistStudioPanels';
import { AudioReactiveBorder } from './components/AudioReactiveBorder';
import { DraggablePanel } from './components/DraggablePanel';
import { ImmersiveMusicCanvas } from './components/ImmersiveMusicCanvas';
import { LargeClock } from './components/LargeClock';
import { LayoutEditorStage } from './components/LayoutEditor';
import { LyricsEngine } from './components/LyricsEngine';
import { MusicHubPanels } from './components/MusicHubPanels';
import { MusicSourceSelector } from './components/MusicSourceSelector';
import { NowPlayingCard } from './components/NowPlayingCard';
import { OrbitPlayer } from './components/OrbitPlayer';
import {
  PlaybackControlsCapsule,
  PlaybackProgressBar,
} from './components/PlaybackBar';
import { QueuePanel } from './components/QueuePanel';
import { TopBar } from './components/TopBar';
import { VisualModesStage } from './components/VisualModesStage';
import { AuthorizedHtml5VideoBackground } from './components/FullscreenVideoStage';
import { YouTubePlayerController } from './components/YouTubePlayerController';
import { AlbumDetailsView } from './components/views/AlbumDetailsView';
import { ArtistProfileView } from './components/views/ArtistProfileView';
import { LibraryView } from './components/views/LibraryView';
import { MusicBrainzAlbumView } from './components/views/MusicBrainzAlbumView';
import { PlaylistView } from './components/views/PlaylistView';
import { SearchView } from './components/views/SearchView';
import { SettingsView } from './components/views/SettingsView';
import { YouTubeChannelView } from './components/views/YouTubeChannelView';
import { YouTubePlaylistView } from './components/views/YouTubePlaylistView';
import { VybeProvider, useVybe } from './context/VybeContext';
import { LAYOUT_PRESETS } from './data/layoutPresets';
import { LayoutModuleId } from './types/music';

function ModularHomeStage() {
  const { settings, isUiHidden, isQueueOpen, isEditingLayout } = useVybe();
  const presetMeta =
    LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset) ??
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
          <DraggablePanel key="queue" moduleId="queue" zIndex={26}>
            <div className={`w-full h-full ${fadeClass}`}>
              {isQueueOpen ? (
                <QueuePanel embedded />
              ) : (
                <div className="w-full h-full rounded-3xl vybe-glass-floating flex items-center justify-center text-xs text-zinc-300 px-3 text-center">
                  Queue (currently hidden)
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
      case 'artistInfo':
        return (
          <DraggablePanel key="artistInfo" moduleId="artistInfo" zIndex={25}>
            <div className={`w-full h-full ${fadeClass}`}>
              <ArtistInfoPanel />
            </div>
          </DraggablePanel>
        );
      case 'artistTracks':
        return (
          <DraggablePanel key="artistTracks" moduleId="artistTracks" zIndex={24}>
            <div className={`w-full h-full ${fadeClass}`}>
              <ArtistTracksPanel />
            </div>
          </DraggablePanel>
        );
      case 'artistReleases':
        return (
          <DraggablePanel
            key="artistReleases"
            moduleId="artistReleases"
            zIndex={24}
          >
            <div className={`w-full h-full ${fadeClass}`}>
              <ArtistReleasesPanel />
            </div>
          </DraggablePanel>
        );
      default:
        return null;
    }
  };

  return settings.reducedMotion ? (
    <>{stageModules.map((mod) => renderModule(mod))}</>
  ) : (
    <AnimatePresence initial={false}>
      <motion.div
        key={settings.layoutPreset}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        {stageModules.map((mod) => renderModule(mod))}
      </motion.div>
    </AnimatePresence>
  );
}

function VybeShell() {
  const {
    activeView,
    currentTrack,
    settings,
    isUiHidden,
    isEditingLayout,
    setIsEditingLayout,
    revealControls,
    hideControlsManually,
    togglePlay,
    playbackError,
    clearPlaybackError,
  } = useVybe();

  const presetMeta =
    LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset) ??
    LAYOUT_PRESETS[0];

  const isNormalMode = settings.visualMode === 'normal';
  const isHomeNormal = isNormalMode && activeView === 'home';
  const isCanvasLyrics = settings.visualMode === 'canvas-lyrics';
  const hasYouTubeVideo =
    currentTrack.sourceType === 'youtube' && Boolean(currentTrack.youtubeVideoId);
  const isVisibleYouTubeVideo = hasYouTubeVideo && !settings.videoWindow.hidden;

  const isModularHome = isHomeNormal;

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
        if (isEditingLayout) {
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
      case 'mb-album':
        return <MusicBrainzAlbumView />;
      case 'artist':
        return <ArtistProfileView />;
      case 'search':
        return <SearchView />;
      case 'library':
        return <LibraryView />;
      case 'playlist':
        return <PlaylistView />;
      case 'yt-playlist':
        return <YouTubePlaylistView />;
      case 'yt-channel':
        return <YouTubeChannelView />;
      case 'settings':
        return <SettingsView />;
      case 'home':
      default:
        return <ModularHomeStage />;
    }
  };

  const showOuterQueueLayer =
    !isModularHome &&
    isCanvasLyrics &&
    activeView === 'home' &&
    !isVisibleYouTubeVideo;

  const isVideoInteractiveStage =
    activeView === 'home' &&
    isVisibleYouTubeVideo &&
    !isNormalMode;

  const stageTransitionKey = !isNormalMode
    ? 'mode-visual-stage'
    : activeView === 'home'
      ? 'home-modular'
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

      {/* Organic Audio-Reactive Screen Perimeter Waves (z-10, always visible) */}
      <AudioReactiveBorder />

      <LayoutEditorStage activeModules={presetMeta.modules}>
        {/* Center Stage Layer (fixed inset-0 z-20) — smoothly crossfades without unmounting background, video, or playback bar */}
        <main
          className={`fixed inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-out ${
            isVideoInteractiveStage || isModularHome ? 'pointer-events-none' : ''
          } ${
            !isHomeNormal && isNormalMode && isUiHidden
              ? 'opacity-0 pointer-events-none'
              : isVideoInteractiveStage || isModularHome
                ? 'opacity-100'
                : 'opacity-100 pointer-events-auto'
          }`}
        >
          {settings.reducedMotion ? (
            <div
              className={`w-full h-full flex items-center justify-center ${
                isVideoInteractiveStage || isModularHome
                  ? 'pointer-events-none'
                  : 'pointer-events-auto'
              }`}
            >
              {renderMainStage()}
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
                  isVideoInteractiveStage || isModularHome
                    ? 'pointer-events-none'
                    : 'pointer-events-auto'
                }`}
              >
                {renderMainStage()}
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
          <TopBar />
        </div>

        {/* Left Floating Queue Overlay (for Video Stage & Canvas+Lyrics when not modular home) */}
        {showOuterQueueLayer && (
          <div
            className={`transition-opacity duration-500 ease-out ${
              isUiHidden
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100 pointer-events-auto'
            }`}
          >
            <QueuePanel />
          </div>
        )}

        {/* Single Persistent Bottom Playback Bar (never remounts across Normal, Canvas+Lyrics, Lyrics Only, or Subviews) */}
        <DraggablePanel
          moduleId="progress"
          zIndex={30}
          className={playbackFadeClass}
        >
          <div className="w-full h-full">
            <PlaybackProgressBar embedded />
          </div>
        </DraggablePanel>
        <DraggablePanel
          moduleId="controls"
          zIndex={30}
          className={playbackFadeClass}
        >
          <div className="w-full h-full">
            <PlaybackControlsCapsule embedded />
          </div>
        </DraggablePanel>
      </LayoutEditorStage>

      {/* Compliant Official YouTube IFrame Player (persistent & visible when YouTube track is active) */}
      <YouTubePlayerController />

      {/* Dismissible Playback Notice for non-YouTube sources (e.g. Spotify DRM / Free account limits) */}
      {playbackError && currentTrack.sourceType !== 'youtube' && (
        <div
          role="alert"
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 max-w-md w-[90vw] px-3.5 py-2.5 rounded-2xl vybe-glass-floating border border-amber-400/30 flex items-center gap-2.5 text-xs text-amber-100 shadow-xl"
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="flex-1 leading-snug">{playbackError}</span>
          <button
            type="button"
            onClick={clearPlaybackError}
            aria-label="Dismiss playback notice"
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
          aria-label="Show player controls"
          className="fixed bottom-6 left-6 z-40 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-zinc-200 vybe-glass-subtle opacity-70 hover:opacity-100 hover:bg-white/15 transition-all"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Show Controls</span>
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
