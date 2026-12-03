import { motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';

export function VisualModesStage() {
  const {
    settings,
    currentTrack,
    currentAlbum,
    navigateTo,
    isUiHidden,
    isQueueOpen,
  } = useVybe();

  const isVisibleYouTubeVideo =
    currentTrack.sourceType === 'youtube' &&
    Boolean(currentTrack.youtubeVideoId) &&
    !settings.videoWindow.hidden;

  const isHtml5VideoActive =
    settings.backgroundMode === 'video' && Boolean(currentTrack.videoUrl);

  const featuredLine =
    currentTrack.featuredArtists && currentTrack.featuredArtists.length > 0
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName;

  // MODE 2 — CANVAS + LYRICS
  if (settings.visualMode === 'canvas-lyrics') {
    if (isVisibleYouTubeVideo) {
      // Floating YouTube window (with coordinated Song Info Footer) sits on the left by default;
      // synchronized lyrics render cleanly in the unobstructed right half above the playback bar.
      return (
        <div className="w-full h-full pointer-events-none flex flex-col justify-end lg:flex-row lg:items-center lg:justify-end pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] px-4 sm:px-8">
          <div className="pointer-events-auto w-full h-[46%] lg:h-full lg:w-[50%] min-h-[220px] flex flex-col justify-center">
            <LyricsEngine variant="dimensional-3d" compactStage />
          </div>
        </div>
      );
    }

    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] px-4 transition-[padding] duration-300 ${
          isQueueOpen ? 'lg:pl-[296px] xl:pl-[324px] lg:pr-8' : ''
        }`}
      >
        <div className="shrink-0 mb-2">
          <LargeClock />
        </div>

        <div className="flex-1 w-full min-h-0 flex items-center justify-center">
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Balanced left video/artwork + right scrolling lyrics)
  if (isVisibleYouTubeVideo) {
    // Left 5 columns intentionally reserved for the floating YouTube window + its coordinated Song Info Footer;
    // NO duplicate or orphaned floating card is rendered here.
    return (
      <div className="w-full h-full pointer-events-none max-w-7xl mx-auto px-5 sm:px-10 pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end lg:items-center">
        <div className="hidden lg:block lg:col-span-5 h-full pointer-events-none" />

        <div className="lg:col-span-7 h-[46vh] lg:h-full min-h-[240px] pointer-events-auto">
          <LyricsEngine variant="scrolling" />
        </div>
      </div>
    );
  }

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
                    artistId: currentTrack.artistId,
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
    <div className="w-full h-full max-w-6xl mx-auto px-6 sm:px-12 pt-[max(64px,8.5vh)] pb-[clamp(140px,19vh,180px)] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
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
          className="w-52 h-52 sm:w-64 sm:h-64 xl:w-[290px] xl:h-[290px] rounded-xl overflow-hidden ring-1 ring-white/15 hover:scale-[1.02] transition-transform"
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
      <div className="lg:col-span-7 h-full min-h-[240px]">
        <LyricsEngine variant="scrolling" />
      </div>
    </div>
  );
}
