import { Eye } from 'lucide-react';
import { useEffect } from 'react';
import { AlbumCarousel3D } from './components/AlbumCarousel3D';
import { AmbientBackground } from './components/AmbientBackground';
import { LargeClock } from './components/LargeClock';
import { PlaybackBar } from './components/PlaybackBar';
import { QueuePanel } from './components/QueuePanel';
import { ReactiveBorders } from './components/ReactiveBorders';
import { TopBar } from './components/TopBar';
import { VisualModesStage } from './components/VisualModesStage';
import { AlbumDetailsView } from './components/views/AlbumDetailsView';
import { ArtistProfileView } from './components/views/ArtistProfileView';
import { LibraryView } from './components/views/LibraryView';
import { PlaylistView } from './components/views/PlaylistView';
import { SearchView } from './components/views/SearchView';
import { SettingsView } from './components/views/SettingsView';
import { VybeProvider, useVybe } from './context/VybeContext';

function VybeShell() {
  const {
    activeView,
    settings,
    isUiHidden,
    revealControls,
    hideControlsManually,
    togglePlay,
  } = useVybe();

  const isNormalMode = settings.visualMode === 'normal';
  const isHomeNormal = isNormalMode && activeView === 'home';
  const isCanvasLyrics = settings.visualMode === 'canvas-lyrics';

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
        return (
          <div className="flex-1 flex flex-col items-center justify-center min-h-0 w-full gap-2">
            {/* Large Top-Center Clock remains visible even when Normal HUD auto-hides */}
            <div className="shrink-0">
              <LargeClock />
            </div>

            {/* Curved 3D Album Carousel fades out when Auto-Hide activates */}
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

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden flex flex-col justify-between ${
        settings.reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      {/* Fullscreen Animated Canvas / Gradient Engine */}
      <AmbientBackground />

      {/* Music-Reactive Screen Perimeter Lighting (always visible) */}
      <ReactiveBorders />

      {/* Top Navigation Bar (fades out over 500ms on Auto-Hide / Manual Immersive) */}
      <div
        className={`relative z-30 transition-opacity duration-500 ease-out ${
          isUiHidden
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
      >
        <TopBar />
      </div>

      {/* Main Content Stage */}
      <main className="relative z-20 flex-1 min-h-0 w-full flex items-stretch gap-5 px-4 sm:px-6 py-1 overflow-hidden">
        {/* Left Floating Queue: visible in Normal Mode & optionally Canvas+Lyrics when UI is visible */}
        {(isNormalMode || isCanvasLyrics) && (
          <div
            className={`flex transition-opacity duration-500 ease-out ${
              isUiHidden
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100 pointer-events-auto'
            }`}
          >
            <QueuePanel />
          </div>
        )}

        {/* Center Stage:
            - In Home Normal mode, LargeClock stays visible while Carousel inside fades on isUiHidden.
            - In Canvas+Lyrics mode, LargeClock & Centered 3D Lyrics stay visible even when UI hides.
            - In subviews (Search/Album/Artist/Library/Playlist), fades cleanly on isUiHidden. */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex transition-opacity duration-500 ease-out ${
            !isHomeNormal && isNormalMode && isUiHidden
              ? 'opacity-0 pointer-events-none'
              : 'opacity-100 pointer-events-auto'
          }`}
        >
          {renderMainStage()}
        </div>
      </main>

      {/* Floating Bottom Playback Capsule */}
      <div
        className={`relative z-30 transition-opacity duration-500 ease-out ${
          isUiHidden
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
      >
        <PlaybackBar />
      </div>

      {/* Accessible Exit from Manual Immersive Mode */}
      {isUiHidden && settings.visibilityMode === 'manual-immersive' && (
        <button
          type="button"
          onClick={revealControls}
          aria-label="Show player controls"
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-zinc-200 vybe-glass-subtle opacity-60 hover:opacity-100 hover:bg-white/15 transition-all"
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
