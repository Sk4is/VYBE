import { motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';

export function VisualModesStage() {
  const { settings, currentTrack, currentAlbum, navigateTo } = useVybe();

  // MODE 2 — CANVAS + LYRICS (Image 3: Top-center clock + centered dimensional 3D lyrics)
  if (settings.visualMode === 'canvas-lyrics') {
    return (
      <div className="flex-1 w-full h-full min-h-0 flex flex-col items-center justify-between pt-2 pb-4 px-4">
        <div className="shrink-0">
          <LargeClock />
        </div>

        <div className="flex-1 w-full min-h-0 flex items-center justify-center">
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Image 2: Clean square artwork + title/artist on left, scrolling glow lyrics on right)
  return (
    <div className="flex-1 w-full h-full min-h-0 max-w-6xl mx-auto px-6 sm:px-12 py-4 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
      {/* Left: Square Artwork + Minimal Centered Title & Artist */}
      <motion.div
        initial={settings.reducedMotion ? false : { opacity: 0, x: -14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.45 }}
        className="lg:col-span-5 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          onClick={() => navigateTo('album', { albumId: currentAlbum.id })}
          className="w-56 h-56 sm:w-68 sm:h-68 xl:w-[300px] xl:h-[300px] rounded-xl overflow-hidden ring-1 ring-white/15 hover:scale-[1.02] transition-transform"
          style={{
            boxShadow:
              '0 28px 65px -12px rgba(0,0,0,0.72), 0 0 55px -12px rgba(var(--vybe-glow), 0.28)',
          }}
          aria-label={`Open ${currentAlbum.title}`}
        >
          <ArtworkImage
            src={currentTrack.artwork}
            alt={`${currentTrack.albumTitle} artwork`}
            className="w-full h-full object-cover"
          />
        </button>

        <div className="mt-4 text-center max-w-xs">
          <h2 className="font-display text-base sm:text-lg font-semibold text-white tracking-tight truncate">
            {currentTrack.title}
          </h2>
          <button
            type="button"
            onClick={() =>
              navigateTo('artist', { artistId: currentTrack.artistId })
            }
            className="text-xs sm:text-sm text-zinc-300/75 hover:text-white transition-colors mt-0.5"
          >
            {currentTrack.artistName}
          </button>
        </div>
      </motion.div>

      {/* Right: Synchronized Scrolling Lyrics */}
      <div className="lg:col-span-7 h-full min-h-[260px] max-h-[72vh]">
        <LyricsEngine variant="scrolling" />
      </div>
    </div>
  );
}
