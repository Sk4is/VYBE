import { ChevronLeft, ChevronRight, Disc3, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ArtworkImage } from './ArtworkImage';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

export function NocturneStage() {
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
    sectionHeight !== null && sectionHeight < 410
      ? Math.max(148, sectionHeight - 126)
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
    : currentTrack?.title || focusedEntry?.title || t('preset.nocturne.name');
  const artistName = isAdActive
    ? t('player.adSubtitleSpotify')
    : currentTrack?.artistName ||
      focusedEntry?.subtitle ||
      t('nocturne.connectPrompt');
  const albumTitle = isAdActive
    ? ''
    : currentTrack?.albumTitle || focusedEntry?.title || '';
  const releaseYear = isAdActive
    ? ''
    : currentTrack?.releaseDate
      ? currentTrack.releaseDate.slice(0, 4)
      : focusedEntry?.spotifyAlbum?.releaseDate
        ? focusedEntry.spotifyAlbum.releaseDate.slice(0, 4)
        : '';

  const [ar, ag, ab] = activePalette.accent;
  const [gr, gg, gb] = activePalette.glow;

  const indexLabel =
    total > 0
      ? `${String(safeIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`
      : '00 / 00';

  const handleFrameClick = () => {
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
      aria-label={t('panel.nocturneStage')}
      className="w-full h-full flex flex-col items-center justify-center relative select-none px-4"
    >
      {/* Subtle architectural dark vignette halo */}
      <div
        aria-hidden="true"
        className="absolute w-[min(420px,78vw)] h-[min(360px,54vh)] rounded-full blur-[90px] pointer-events-none opacity-45"
        style={{
          background: `radial-gradient(circle, rgba(${gr}, ${gg}, ${gb}, 0.24) 0%, rgba(4, 5, 10, 0.85) 70%, transparent 100%)`,
        }}
      />

      {/* Precision Geometric Corner-Tick Architectural Frame */}
      <div
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || isAdActive || total <= 1) return;
          touchStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start || e.pointerType !== 'touch' || isAdActive || total <= 1) return;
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
        className="relative p-3 sm:p-4 z-10"
      >
        {/* Four hairline architectural corner ticks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t border-l border-white/35"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t border-r border-white/35"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b border-l border-white/35"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b border-r border-white/35"
        />

        <motion.button
          key={isAdActive ? 'spotify-ad' : currentTrack?.id || focusedEntry?.id || 'nocturne-idle'}
          type="button"
          onClick={handleFrameClick}
          disabled={adPauseBlocked}
          initial={settings.reducedMotion ? false : { opacity: 0.78 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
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
          className={`group relative w-[min(276px,60vw,36vh)] h-[min(276px,60vw,36vh)] sm:w-[min(324px,33vw,39vh)] sm:h-[min(324px,33vw,39vh)] rounded-md overflow-hidden border border-white/15 bg-[#07080d] shadow-2xl block ${
            adPauseBlocked ? 'cursor-default' : ''
          }`}
          style={{
            ...(constrainedArtworkCap !== null
              ? {
                  maxWidth: `${constrainedArtworkCap}px`,
                  maxHeight: `${constrainedArtworkCap}px`,
                }
              : {}),
            boxShadow: `0 32px 80px -16px rgba(0,0,0,0.92), 0 0 38px -18px rgba(${ar}, ${ag}, ${ab}, 0.28)`,
          }}
        >
          {isAdActive ? (
            <SpotifyAdArtwork variant="stage" className="w-full h-full" />
          ) : artwork ? (
            <ArtworkImage
              src={artwork}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.025]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-zinc-500">
              <Disc3 className="w-10 h-10 opacity-65" />
            </div>
          )}

          {/* Architectural corner overlay controls */}
          {!adPauseBlocked && (
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end justify-between p-3.5">
              <span className="font-clock-mono text-[10px] tracking-[0.2em] uppercase text-white/80">
                {isPlaying ? t('common.pause') : t('common.play')}
              </span>
              <span className="w-9 h-9 rounded-md bg-black/70 border border-white/25 flex items-center justify-center text-white">
                {(isAdActive || currentTrack) && isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </span>
            </div>
          )}
        </motion.button>
      </div>

      {/* Editorial Cinema Hierarchy: Hairline Accent Rule + Serif Title + Monospace Index */}
      <div className="mt-3 w-full max-w-[min(calc(100vw-32px),380px)] px-2 relative z-10">
        <div
          aria-hidden="true"
          className="w-full h-px mb-3"
          style={{
            background: `linear-gradient(90deg, rgba(${ar}, ${ag}, ${ab}, 0.85) 0%, rgba(255,255,255,0.22) 55%, rgba(255,255,255,0.04) 100%)`,
          }}
        />

        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="min-w-0 flex-1 text-left">
            {isAdActive ? (
              <>
                <p className="font-clock-serif text-xl sm:text-[28px] leading-tight font-normal tracking-[0.01em] text-white/95 truncate max-w-full text-left">
                  {title}
                </p>
                <div className="mt-1 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-zinc-300/80 truncate">
                  <span className="truncate">{artistName}</span>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrack?.albumId?.startsWith('sp-alb-')) {
                      navigateTo('album', { albumId: currentTrack.albumId });
                    } else if (focusedEntry?.spotifyAlbum) {
                      navigateTo('album', {
                        albumId: focusedEntry.spotifyAlbum.id,
                      });
                    } else if (!currentTrack) {
                      navigateTo('search');
                    }
                  }}
                  className="block font-clock-serif text-xl sm:text-[28px] leading-tight font-normal tracking-[0.01em] text-white/95 hover:text-white truncate max-w-full text-left"
                >
                  {title}
                </button>

                <div className="mt-1 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-zinc-300/80 truncate">
                  {currentTrack ? (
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
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigateTo('search')}
                      className="hover:text-white transition-colors truncate"
                    >
                      {artistName}
                    </button>
                  )}
                  {albumTitle && albumTitle !== title && (
                    <>
                      <span className="text-white/25">/</span>
                      <span className="text-zinc-400/85 truncate">{albumTitle}</span>
                    </>
                  )}
                  {releaseYear && (
                    <>
                      <span className="text-white/25">/</span>
                      <span className="font-clock-mono text-zinc-400/85">
                        {releaseYear}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Release Index + Optional Stepper */}
          {!isAdActive && (
            <div className="flex items-center gap-0.5 sm:gap-1 pt-0.5 shrink-0">
              {total > 1 && (
                <button
                  type="button"
                  onClick={() => setCarouselIndex((safeIndex - 1 + total) % total)}
                  aria-label={t('carousel.prevRelease')}
                  className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1 flex items-center justify-center rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="font-clock-mono text-[11px] tabular-nums tracking-wider text-zinc-400 px-1">
                {indexLabel}
              </span>
              {total > 1 && (
                <button
                  type="button"
                  onClick={() => setCarouselIndex((safeIndex + 1) % total)}
                  aria-label={t('carousel.nextRelease')}
                  className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1 flex items-center justify-center rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
