import { Disc3, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';

export function VisualModesStage() {
  const {
    settings,
    currentTrack,
    navigateTo,
    setHomeSurfaceMode,
    isUiHidden,
  } = useVybe();

  const isHtml5VideoActive =
    Boolean(currentTrack?.videoUrl) && settings.backgroundMode === 'video';

  // Idle stage across visual modes
  if (!currentTrack) {
    if (settings.visualMode === 'canvas-lyrics') {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] px-4 sm:px-8 text-center">
          <div className="shrink-0 mb-4">
            <LargeClock />
          </div>
          <div className="vybe-glass-subtle rounded-2xl px-6 py-4 max-w-sm space-y-2.5">
            <p className="text-sm font-medium text-white">
              Waiting for a track
            </p>
            <p className="text-xs text-zinc-300/80">
              Play a Spotify song or local audio file to unlock synchronized
              lyrics.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search Spotify</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHomeSurfaceMode('feed');
                  navigateTo('home');
                }}
                className="px-3.5 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs text-zinc-200 transition-colors"
              >
                For You
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="w-full h-full flex items-center justify-center px-5 sm:px-10 pt-[max(68px,8.5vh)] pb-[clamp(142px,18.5vh,178px)]">
        <div className="vybe-glass-floating rounded-3xl p-8 max-w-sm text-center space-y-3">
          <Disc3 className="w-9 h-9 text-zinc-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            No Active Track
          </h2>
          <p className="text-xs text-zinc-300/80 leading-relaxed">
            Choose a track from Spotify Search or For You to view synchronized
            lyrics and artwork.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search Spotify</span>
          </button>
        </div>
      </div>
    );
  }

  const featuredLine =
    currentTrack.featuredArtists && currentTrack.featuredArtists.length > 0
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName;

  const openAlbumOrArtist = () => {
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else if (currentTrack.artistId || currentTrack.artistName) {
      navigateTo('artist', {
        artistId: currentTrack.artistId || undefined,
        artistName: currentTrack.artistName,
      });
    }
  };

  // MODE 2 — CANVAS + LYRICS
  if (settings.visualMode === 'canvas-lyrics') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] px-4 sm:px-8">
        <div className="shrink-0 mb-2 sm:mb-3">
          <LargeClock />
        </div>

        <div className="flex-1 w-full min-h-0 flex items-center justify-center">
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Balanced left video/artwork + right scrolling lyrics)
  if (isHtml5VideoActive) {
    return (
      <div className="w-full h-full pointer-events-none max-w-7xl mx-auto px-5 sm:px-10 pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end lg:items-center">
        <div className="lg:col-span-5 flex flex-col items-center justify-end h-full pb-2 pointer-events-none">
          {!isUiHidden && (
            <div className="pointer-events-auto mt-auto text-center max-w-xs vybe-glass-subtle rounded-2xl px-4 py-2.5">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                {currentTrack.title}
              </h2>
              <button
                type="button"
                onClick={() =>
                  navigateTo('artist', {
                    artistId: currentTrack.artistId || undefined,
                    artistName: currentTrack.artistName,
                  })
                }
                className="text-xs sm:text-sm text-zinc-300/80 hover:text-white hover:underline underline-offset-2 transition-colors mt-0.5 truncate max-w-full block mx-auto"
              >
                {featuredLine}
              </button>
              {currentTrack.albumTitle && (
                <p className="text-[11px] text-zinc-400/80 truncate mt-0.5">
                  {currentTrack.albumTitle}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 h-[46vh] lg:h-full min-h-[240px] pointer-events-auto">
          <LyricsEngine variant="scrolling" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex items-center justify-center px-5 sm:px-10 pt-[max(68px,8.5vh)] pb-[clamp(142px,18.5vh,178px)]">
      <div className="w-full max-w-5xl h-full grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-rows-1 lg:grid-cols-[minmax(240px,320px)_minmax(0,540px)] lg:justify-center gap-5 lg:gap-14 items-center">
        {/* Left: Square Official Artwork + Minimal Centered Title & Normalized Artist */}
        <motion.div
          initial={settings.reducedMotion ? false : { opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45 }}
          className="flex flex-col items-center justify-center"
        >
          <button
            type="button"
            onClick={openAlbumOrArtist}
            className="w-36 h-36 sm:w-48 sm:h-48 lg:w-64 lg:h-64 xl:w-[288px] xl:h-[288px] aspect-square rounded-2xl overflow-hidden ring-1 ring-white/15 hover:scale-[1.02] transition-transform"
            style={{
              boxShadow:
                '0 28px 65px -12px rgba(0,0,0,0.72), 0 0 55px -12px rgba(var(--vybe-glow), 0.28)',
            }}
            aria-label={`Inspect ${currentTrack.title}`}
          >
            <ArtworkImage
              src={currentTrack.artwork}
              alt={`${currentTrack.albumTitle} artwork`}
              className="w-full h-full object-cover object-center"
            />
          </button>

          <div className="mt-3 sm:mt-4 text-center max-w-[288px] w-full">
            <h2 className="font-display text-base sm:text-lg font-semibold text-white tracking-tight truncate">
              {currentTrack.title}
            </h2>
            <button
              type="button"
              onClick={() =>
                navigateTo('artist', {
                  artistId: currentTrack.artistId || undefined,
                  artistName: currentTrack.artistName,
                })
              }
              className="text-xs sm:text-sm text-zinc-300/75 hover:text-white hover:underline underline-offset-2 transition-colors mt-0.5 truncate max-w-full block mx-auto"
            >
              {featuredLine}
            </button>
            {currentTrack.albumTitle && (
              <button
                type="button"
                onClick={openAlbumOrArtist}
                className="text-[11px] text-zinc-400/80 hover:text-zinc-200 hover:underline underline-offset-2 truncate mt-0.5 max-w-full block mx-auto"
              >
                {currentTrack.albumTitle}
              </button>
            )}
          </div>
        </motion.div>

        {/* Right: Synchronized Scrolling Lyrics */}
        <div className="h-full min-h-0 w-full">
          <LyricsEngine variant="scrolling" />
        </div>
      </div>
    </div>
  );
}
