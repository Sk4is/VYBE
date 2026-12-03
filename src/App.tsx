import { Eye } from 'lucide-react';
import { useEffect } from 'react';
import { AlbumCarousel3D } from './components/AlbumCarousel3D';
import { AudioReactiveBorder } from './components/AudioReactiveBorder';
import { ImmersiveMusicCanvas } from './components/ImmersiveMusicCanvas';
import { LargeClock } from './components/LargeClock';
import { PlaybackBar } from './components/PlaybackBar';
import { QueuePanel } from './components/QueuePanel';
import { TopBar } from './components/TopBar';
import { VisualModesStage } from './components/VisualModesStage';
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

function VybeShell() {
  const {
    activeView,
    currentTrack,
    settings,
    isUiHidden,
    revealControls,
    hideControlsManually,
    togglePlay,
  } = useVybe();

  const isNormalMode = settings.visualMode === 'normal';
  const isHomeNormal = isNormalMode && activeView === 'home';
  const isCanvasLyrics = settings.visualMode === 'canvas-lyrics';
  const isVideoBg =
    isHomeNormal &&
    settings.backgroundMode === 'video' &&
    currentTrack.sourceType === 'youtube' &&
    Boolean(currentTrack.youtubeVideoId);

  // Global keyboard shortcuts: Space (play/pause), Escape / 'i' (reveal/toggle immersive UI)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Escape' && isUiHidden) {
        revealControls();
      } else if (
        (e.key === 'i' || e.key === 'I') &&
        settings.visibilityMode === 'manual-immersive'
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
        if (isVideoBg) {
          // Large Video Stage occupies the center viewport unobstructed; keep optional compact clock & carousel switch cleanly out of the player box
          return (
            <div className="w-full h-full pointer-events-none relative">
              {settings.showClock && !isUiHidden && (
                <div className="hidden xl:block fixed right-7 top-[68px] z-20 opacity-80">
                  <div className="scale-[0.44] origin-top-right">
                    <LargeClock />
                  </div>
                </div>
              )}
            </div>
          );
        }

        return (
          <div className="w-full h-full flex flex-col items-center justify-center pt-12 pb-24 px-4 pointer-events-none">
            {/* Large Top-Center Clock remains visible even when Normal HUD auto-hides */}
            <div className="shrink-0 mb-2">
              <LargeClock />
            </div>

            {/* Curved 3D Album Carousel centered horizontally relative to full viewport */}
            <div
              className={`w-full transition-opacity duration-500 ease-out ${
                isUiHidden
                  ? 'opacity-0 pointer-events-none'
                  : 'opacity-100 pointer-events-auto'
              }`}
            >
              <AlbumCarousel3D />
            </div>
          </div>
        );
    }
  };

  const showQueueLayer =
    (isNormalMode || isCanvasLyrics) && activeView === 'home';

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden ${
        settings.reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      {/* Fullscreen Immersive WebGL Music Visualizer Canvas (z-0) */}
      <ImmersiveMusicCanvas />

      {/* Organic Audio-Reactive Screen Perimeter Waves (z-10, always visible) */}
      <AudioReactiveBorder />

      {/* Center Stage Layer (fixed inset-0 z-20): always centered relative to full viewport width */}
      <main
        className={`fixed inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-out ${
          !isHomeNormal && isNormalMode && isUiHidden
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
      >
        {renderMainStage()}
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

      {/* Left Floating Queue Overlay (independent fixed layer; never shifts center stage) */}
      {showQueueLayer && (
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

      {/* Floating Bottom Playback Capsule (fixed bottom-0 z-30, centered relative to full viewport) */}
      <div
        className={`fixed bottom-0 inset-x-0 z-30 transition-opacity duration-500 ease-out ${
          isUiHidden
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
      >
        <PlaybackBar />
      </div>

      {/* Compliant Official YouTube IFrame Player (persistent & visible when YouTube track is active) */}
      <YouTubePlayerController />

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
