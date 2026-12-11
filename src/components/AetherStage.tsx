import { ChevronLeft, ChevronRight, Disc3, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ArtworkImage } from './ArtworkImage';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

export function AetherStage() {
  const {
    currentTrack,
    adState,
    activePalette,
    isPlaying,
    togglePlay,
    carouselEntries,
    carouselIndex,
    setCarouselIndex,
    navigateTo,
    settings,
  } = useVybe();
  const { t } = useTranslation();
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [sectionHeight, setSectionHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const h = Math.round(entry.contentRect.height);
        if (h > 0) {
          setSectionHeight((prev) => (prev !== null && Math.abs(prev - h) <= 2 ? prev : h));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const constrainedArtworkCap =
    sectionHeight !== null && sectionHeight < 390
      ? Math.max(148, sectionHeight - 108)
      : null;

  const total = carouselEntries.length;
  const safeIndex =
    total > 0 ? ((carouselIndex % total) + total) % total : 0;
  const focusedEntry = carouselEntries[safeIndex] ?? null;
  const isAdActive = adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;

  const artwork = isAdActive
    ? ''
    : currentTrack?.officialArtwork ||
      currentTrack?.artwork ||
      focusedEntry?.artwork ||
      '';

  const title = isAdActive
    ? adState.label || t('player.adPlaying')
    : currentTrack?.title || focusedEntry?.title || t('player.readyToPlay');
  const artistName = isAdActive
    ? t('player.adSubtitleSpotify')
    : currentTrack?.artistName || focusedEntry?.subtitle || '';
  const albumTitle = isAdActive ? '' : currentTrack?.albumTitle || '';
  const [r, g, b] = activePalette.glow;
  const [pr, pg, pb] = activePalette.primary;

  const handleArtworkAction = () => {
    if (isAdActive) {
      if (!adPauseBlocked) {
        togglePlay();
      }
      return;
    }
    if (currentTrack) {
      togglePlay();
    } else if (focusedEntry?.spotifyAlbum) {
      navigateTo('album', { albumId: focusedEntry.spotifyAlbum.id });
    } else {
      navigateTo('search');
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-label={t('panel.aetherStage')}
      className="w-full h-full flex flex-col items-center justify-center relative select-none px-4"
    >
      {/* Luminous gallery mist halo behind artwork */}
      <div
        aria-hidden="true"
        className="absolute w-[min(360px,70vw)] h-[min(360px,70vw)] rounded-full blur-[72px] pointer-events-none transition-colors duration-1000"
        style={{
          background: `radial-gradient(circle, rgba(${r}, ${g}, ${b}, 0.28) 0%, rgba(${pr}, ${pg}, ${pb}, 0.12) 55%, transparent 78%)`,
        }}
      />

      {/* Centered gallery artwork frame with subtle side release steppers when browsing */}
      <div
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || isAdActive || currentTrack || total <= 1) return;
          touchStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start || e.pointerType !== 'touch' || isAdActive || currentTrack || total <= 1) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
            setCarouselIndex((safeIndex + (dx < 0 ? 1 : -1) + total) % total);
          }
        }}
        onPointerCancel={() => {
          touchStartRef.current = null;
        }}
        style={{ touchAction: 'pan-y' }}
        className="relative flex items-center justify-center gap-2.5 sm:gap-7 z-10"
      >
        {!isAdActive && !currentTrack && total > 1 && (
          <button
            type="button"
            onClick={() => setCarouselIndex((safeIndex - 1 + total) % total)}
            aria-label={t('carousel.prevRelease')}
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <motion.button
          key={isAdActive ? 'spotify-ad' : currentTrack?.id || focusedEntry?.id || 'aether-idle'}
          type="button"
          onClick={handleArtworkAction}
          disabled={adPauseBlocked}
          initial={settings.reducedMotion ? false : { opacity: 0.72, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          aria-label={
            isAdActive
              ? title
              : currentTrack
                ? isPlaying
                  ? `${t('common.pause')} ${title}`
                  : `${t('common.play')} ${title}`
                : focusedEntry
                  ? title
                  : t('player.searchSpotifyCta')
          }
          className={`group relative w-[min(264px,58vw,34vh)] h-[min(264px,58vw,34vh)] sm:w-[min(308px,32vw,37vh)] sm:h-[min(308px,32vw,37vh)] rounded-2xl overflow-hidden ring-1 ring-white/20 bg-white/[0.03] shadow-2xl transition-transform duration-500 ${
            adPauseBlocked ? 'cursor-default' : 'hover:scale-[1.015]'
          }`}
          style={{
            ...(constrainedArtworkCap !== null
              ? {
                  maxWidth: `${constrainedArtworkCap}px`,
                  maxHeight: `${constrainedArtworkCap}px`,
                }
              : {}),
            boxShadow: `0 30px 70px -18px rgba(0,0,0,0.78), 0 0 54px -16px rgba(${r}, ${g}, ${b}, 0.36)`,
          }}
        >
          {isAdActive ? (
            <SpotifyAdArtwork variant="stage" className="w-full h-full" />
          ) : artwork ? (
            <ArtworkImage
              src={artwork}
              alt={title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-zinc-400/80">
              <Disc3 className="w-10 h-10 opacity-70" />
            </div>
          )}

          {/* Subtle frosted hover play/pause veil */}
          {!adPauseBlocked && (
            <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center">
                {(isAdActive || currentTrack) && isPlaying ? (
                  <Pause className="w-5 h-5 text-white fill-white" />
                ) : (
                  <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                )}
              </div>
            </div>
          )}
        </motion.button>

        {!isAdActive && !currentTrack && total > 1 && (
          <button
            type="button"
            onClick={() => setCarouselIndex((safeIndex + 1) % total)}
            aria-label={t('carousel.nextRelease')}
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Whisper-light unboxed gallery typography */}
      <div className="mt-5 text-center max-w-[min(90vw,28rem)] px-4 space-y-1 relative z-10">
        {isAdActive ? (
          <>
            <p className="font-display text-xl sm:text-2xl font-light tracking-[0.02em] text-white/95 truncate max-w-full drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
              {title}
            </p>
            <p className="text-xs sm:text-[13px] font-light tracking-wide text-zinc-200/75 truncate">
              {artistName}
            </p>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                if (currentTrack?.albumId?.startsWith('sp-alb-')) {
                  navigateTo('album', { albumId: currentTrack.albumId });
                } else if (focusedEntry?.spotifyAlbum) {
                  navigateTo('album', { albumId: focusedEntry.spotifyAlbum.id });
                } else if (!currentTrack) {
                  navigateTo('search');
                }
              }}
              className="block mx-auto font-display text-xl sm:text-2xl font-light tracking-[0.02em] text-white/95 hover:text-white truncate max-w-full drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)] transition-opacity"
            >
              {title}
            </button>

            <div className="flex items-center justify-center gap-2 text-xs sm:text-[13px] font-light tracking-wide text-zinc-200/75 truncate">
              {currentTrack ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('artist', {
                        artistId: currentTrack.artistId || undefined,
                        artistName: currentTrack.artistName,
                      })
                    }
                    className="hover:text-white transition-colors truncate"
                  >
                    {artistName}
                  </button>
                  {albumTitle && albumTitle !== title && (
                    <>
                      <span className="text-white/30">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (currentTrack.albumId?.startsWith('sp-alb-')) {
                            navigateTo('album', { albumId: currentTrack.albumId });
                          }
                        }}
                        className="text-zinc-300/65 hover:text-white transition-colors truncate"
                      >
                        {albumTitle}
                      </button>
                    </>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="hover:text-white transition-colors truncate"
                >
                  {artistName || t('aether.connectPrompt')}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
