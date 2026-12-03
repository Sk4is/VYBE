import { motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';

export function VisualModesStage() {
  const { settings, currentTrack, currentAlbum, navigateTo, isQueueOpen, isUiHidden } = useVybe();

  const isYouTubeVideoActive =
    settings.backgroundMode === 'video' &&
    currentTrack.sourceType === 'youtube' &&
    Boolean(currentTrack.youtubeVideoId);

  // MODE 2 — CANVAS + LYRICS
  if (settings.visualMode === 'canvas-lyrics') {
    if (isYouTubeVideoActive) {
      // Compliant side-by-side layout: FullscreenVideoStage sits on the left, dedicated synchronized lyrics on the right
      return (
        <div className="w-full h-full flex flex-col lg:flex-row lg:items-center lg:justify-end pt-[320px] sm:pt-[410px] lg:pt-[70px] pb-28 px-4 sm:px-8">
          <div
            className={`w-full h-full min-h-[220px] max-h-[68vh] lg:max-h-[74vh] flex flex-col rounded-3xl vybe-glass-subtle p-4 sm:p-6 ${
              isQueueOpen && !isUiHidden
                ? 'lg:w-[calc(62vw-320px)] lg:min-w-[340px]'
                : 'lg:w-[44vw] xl:w-[42vw]'
            }`}
          >
            <div className="shrink-0 flex items-center justify-between gap-3 border-b border-white/10 pb-2.5 mb-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {currentTrack.title}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    navigateTo('artist', {
                      artistId: currentTrack.musicBrainz?.artistId,
                      artistName: currentTrack.artistName,
                    })
                  }
                  className="text-[11px] text-zinc-400 hover:text-white hover:underline underline-offset-2 truncate block text-left"
                >
                  {currentTrack.artistName}
                </button>
              </div>
              {settings.showClock && (
                <div className="hidden xl:block shrink-0 scale-[0.38] origin-right -my-8">
                  <LargeClock />
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0">
              <LyricsEngine variant="scrolling" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="w-full h-full flex flex-col items-center justify-center pt-6 pb-24 px-4">
        <div className="shrink-0 mb-2">
          <LargeClock />
        </div>

        <div className="flex-1 w-full min-h-0 flex items-center justify-center">
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Preserved: left official album artwork + right scrolling lyrics)
  const featuredLine =
    currentTrack.featuredArtists && currentTrack.featuredArtists.length > 0
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName;

  return (
    <div className="w-full h-full max-w-6xl mx-auto px-6 sm:px-12 pt-14 pb-28 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
      {/* Left: Square Official Artwork + Minimal Centered Title & Normalized Artist */}
      <motion.div
        initial={settings.reducedMotion ? false : { opacity: 0, x: -14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.45 }}
        className="lg:col-span-5 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          onClick={() => {
            if (currentTrack.sourceType === 'demo' && currentAlbum) {
              navigateTo('album', { albumId: currentAlbum.id });
            } else if (currentTrack.musicBrainz?.releaseGroupId) {
              navigateTo('mb-album', {
                mbReleaseId: currentTrack.musicBrainz.releaseGroupId,
              });
            } else if (currentTrack.channelId) {
              navigateTo('yt-channel', {
                youtubeChannelId: currentTrack.channelId,
              });
            }
          }}
          className="w-56 h-56 sm:w-68 sm:h-68 xl:w-[300px] xl:h-[300px] rounded-xl overflow-hidden ring-1 ring-white/15 hover:scale-[1.02] transition-transform"
          style={{
            boxShadow:
              '0 28px 65px -12px rgba(0,0,0,0.72), 0 0 55px -12px rgba(var(--vybe-glow), 0.28)',
          }}
          aria-label={`Inspect ${currentTrack.title}`}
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
              navigateTo('artist', {
                artistId:
                  currentTrack.sourceType === 'demo'
                    ? currentTrack.artistId
                    : currentTrack.musicBrainz?.artistId,
                artistName: currentTrack.artistName,
              })
            }
            className="text-xs sm:text-sm text-zinc-300/75 hover:text-white hover:underline underline-offset-2 transition-colors mt-0.5 truncate max-w-full block mx-auto"
          >
            {featuredLine}
          </button>
          {currentTrack.albumTitle && (
            <p className="text-[11px] text-zinc-400/80 truncate mt-0.5">
              {currentTrack.albumTitle}
            </p>
          )}
        </div>
      </motion.div>

      {/* Right: Synchronized Scrolling Lyrics */}
      <div className="lg:col-span-7 h-full min-h-[260px] max-h-[68vh]">
        <LyricsEngine variant="scrolling" />
      </div>
    </div>
  );
}
