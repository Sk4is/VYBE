import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  ListPlus,
  Loader2,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { startSpotifyAuthPopup } from '../services/spotifyProvider';
import { ArtworkImage } from './ArtworkImage';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

function getCircularOffset(index: number, active: number, total: number): number {
  let diff = index - active;
  const half = total / 2;
  if (diff > half) diff -= total;
  if (diff < -half) diff += total;
  return diff;
}

export function AlbumCarousel3D({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const {
    user,
    authLoading,
    carouselEntries,
    carouselIndex,
    setCarouselIndex,
    carouselPoolLoading,
    carouselPoolError,
    refreshCarouselDiscovery,
    notifyCarouselInteraction,
    artistReleasesLoading,
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeedLoading,
    homeFeedError,
    setHomeSurfaceMode,
    navigateTo,
    togglePlay,
    playTrack,
    currentTrack,
    adState,
    isPlaying,
    isFavoriteTrack,
    toggleFavoriteTrack,
    addToQueue,
    settings,
    isUiHidden,
  } = useVybe();
  const { t } = useTranslation();
  const isAdActive = adState.active;

  const total = carouselEntries.length;
  const safeIndex = total > 0 ? carouselIndex % total : 0;
  const wheelLockRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const preloadedArtworkRef = useRef<Set<string>>(new Set());
  const [stageWidth, setStageWidth] = useState<number>(860);
  const [sectionHeight, setSectionHeight] = useState<number | null>(null);

  const isCheckingSpotifyAuth =
    authLoading || (Boolean(user) && spotifyStatus === null);
  const isSpotifyConnected = Boolean(spotifyStatus?.authenticated);
  const isLoadingCarouselData =
    isCheckingSpotifyAuth ||
    (isSpotifyConnected &&
      (carouselPoolLoading || homeFeedLoading || artistReleasesLoading));

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setStageWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [total, isLoadingCarouselData]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!embedded || !el || typeof ResizeObserver === 'undefined') {
      setSectionHeight(null);
      return;
    }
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
  }, [embedded, total]);

  // Preload nearby cover artwork (offset <= 4) so swiping/stepping feels instantaneous
  useEffect(() => {
    if (total === 0 || typeof Image === 'undefined') return;
    for (let idx = 0; idx < total; idx++) {
      const absOffset = Math.abs(getCircularOffset(idx, safeIndex, total));
      if (absOffset > 4) continue;
      const src = carouselEntries[idx]?.artwork;
      if (!src || preloadedArtworkRef.current.has(src)) continue;
      preloadedArtworkRef.current.add(src);
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = src;
    }
    if (preloadedArtworkRef.current.size > 80) {
      preloadedArtworkRef.current.clear();
    }
  }, [carouselEntries, safeIndex, total]);

  const isConstrainedHeight =
    embedded && sectionHeight !== null && sectionHeight < 304;
  const maxStageHeightPx = isConstrainedHeight
    ? Math.max(120, sectionHeight! - (sectionHeight! < 250 ? 78 : 84))
    : null;
  const maxCoverSizePx = maxStageHeightPx !== null
    ? Math.max(104, Math.floor(maxStageHeightPx - 18))
    : null;

  const spacingScale =
    stageWidth > 0 ? Math.min(1, Math.max(0.58, stageWidth / 860)) : 1;

  const stepCarousel = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      notifyCarouselInteraction();
      setCarouselIndex((safeIndex + delta + total) % total);
    },
    [notifyCarouselInteraction, safeIndex, setCarouselIndex, total]
  );

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCarousel(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepCarousel(1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [stepCarousel]);

  const handleWheel = (e: React.WheelEvent) => {
    notifyCarouselInteraction();
    const now = performance.now();
    if (now - wheelLockRef.current < 150) return;
    const dominantDelta =
      Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dominantDelta) < 12) return;
    wheelLockRef.current = now;
    stepCarousel(dominantDelta > 0 ? 1 : -1);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    notifyCarouselInteraction(true);
    if (e.pointerType !== 'touch' || total <= 1) return;
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    notifyCarouselInteraction(false);
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.pointerType !== 'touch' || total <= 1) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      stepCarousel(dx < 0 ? 1 : -1);
    }
  };

  // Preserve exact carousel stage dimensions during loading, unauthenticated, or empty states (prevents layout shifts)
  if (total === 0) {
    return (
      <section
        aria-label={
          isLoadingCarouselData
            ? t('carousel.loadingMusic')
            : !isSpotifyConnected
              ? t('carousel.connectPromptTitle')
              : t('carousel.emptyTitle')
        }
        className={`relative flex flex-col items-center justify-center w-full select-none ${
          embedded ? 'h-full' : 'py-1'
        }`}
      >
        <div className="relative w-full max-w-4xl h-[196px] sm:h-[214px] xl:h-[232px] flex items-center justify-center px-4">
          {isLoadingCarouselData ? (
            <div
              data-testid="carousel-loading-state"
              className="w-[154px] h-[154px] sm:w-[194px] sm:h-[194px] xl:w-[206px] xl:h-[206px] rounded-2xl vybe-liquid-glass flex flex-col items-center justify-center gap-3"
            >
              <Loader2 className="w-6 h-6 text-white/80 animate-spin" />
              <span className="text-[11px] text-white/80 px-3 text-center leading-snug">
                {t('carousel.loadingMusic')}
              </span>
            </div>
          ) : !isSpotifyConnected ? (
            <div
              data-testid="carousel-connect-spotify"
              className="w-[min(88vw,320px)] rounded-3xl vybe-liquid-glass px-5 py-6 text-center space-y-4"
            >
              <div className="w-10 h-10 rounded-2xl mx-auto flex items-center justify-center bg-white/[0.08] border border-white/[0.16]">
                <Disc3 className="w-5 h-5 text-white/85" />
              </div>
              <p className="font-display text-sm font-medium text-white leading-snug">
                {t('carousel.connectPromptTitle')}
              </p>
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    void startSpotifyAuthPopup().then((res) => {
                      if (res.ok) {
                        void refreshSpotifyStatus();
                      }
                    });
                  }}
                  className="px-5 py-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold transition-colors shadow-lg"
                >
                  {t('carousel.connectCta')}
                </button>
              </div>
            </div>
          ) : (
            <div
              data-testid="carousel-empty-retry"
              className="w-[min(88vw,330px)] rounded-3xl vybe-liquid-glass p-5 text-center space-y-3"
            >
              <div className="w-10 h-10 rounded-2xl mx-auto flex items-center justify-center bg-white/[0.08] border border-white/[0.16]">
                <Disc3 className="w-5 h-5 text-white/85" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {carouselPoolError || homeFeedError
                    ? t('carousel.errorTitle')
                    : t('carousel.emptyTitle')}
                </p>
                <p className="text-[11px] text-white/65 leading-relaxed">
                  {carouselPoolError || homeFeedError || t('carousel.emptyBody')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => refreshCarouselDiscovery()}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('carousel.retryBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full vybe-glass-subtle hover:bg-white/15 text-zinc-200 text-xs font-medium transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{t('nav.search')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHomeSurfaceMode('feed')}
                  className="px-3.5 py-1.5 rounded-full vybe-glass-subtle hover:bg-white/15 text-zinc-200 text-xs font-medium transition-colors"
                >
                  {t('nav.forYou')}
                </button>
              </div>
            </div>
          )}
        </div>
        {/* Reserve matching fixed metadata/dots vertical footprint so layout never jumps */}
        <div className="mt-2 h-[82px] sm:h-[86px] shrink-0" aria-hidden="true" />
      </section>
    );
  }

  const selected = carouselEntries[safeIndex] ?? carouselEntries[0];
  const isSelectedShowingAd = isAdActive && selected.isCurrentRelease;

  const handleActivateCenter = () => {
    notifyCarouselInteraction();
    if (isSelectedShowingAd) {
      if (!isPlaying || adState.canPause) {
        togglePlay();
      }
      return;
    }
    if (selected.kind === 'spotify-song' && selected.track) {
      if (currentTrack?.id === selected.track.id) {
        togglePlay();
      } else {
        const songQueue = carouselEntries
          .map((e) => e.track?.id)
          .filter((id): id is string => Boolean(id));
        playTrack(
          selected.track.id,
          songQueue.length > 0 ? songQueue : [selected.track.id],
          selected.track
        );
      }
    } else if (selected.kind === 'spotify-album' && selected.spotifyAlbum) {
      navigateTo('album', { albumId: selected.spotifyAlbum.id });
    } else if (selected.kind === 'track-fallback') {
      togglePlay();
    }
  };

  return (
    <section
      ref={sectionRef}
      data-testid="album-carousel-3d"
      aria-label={t('panel.carousel')}
      onWheel={handleWheel}
      onPointerEnter={() => notifyCarouselInteraction(true)}
      onPointerLeave={() => notifyCarouselInteraction(false)}
      className={`relative flex flex-col items-center justify-center w-full select-none overflow-hidden ${
        embedded ? 'h-full' : 'py-1'
      }`}
    >
      {/* Compact Curved CoverFlow 3D Perspective Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          touchStartRef.current = null;
          notifyCarouselInteraction(false);
        }}
        className="relative w-full max-w-4xl h-[196px] sm:h-[214px] xl:h-[232px] flex items-center justify-center"
        style={{
          ...(maxStageHeightPx !== null ? { height: `${maxStageHeightPx}px` } : {}),
          perspective: '1320px',
          transformStyle: 'preserve-3d',
          touchAction: 'pan-y',
        }}
      >
        {/* Ambient spotlight behind centered cover */}
        <div
          className="absolute w-[240px] h-[240px] rounded-full pointer-events-none blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--vybe-glow), 0.42) 0%, rgba(var(--vybe-primary), 0.16) 45%, transparent 74%)',
          }}
          aria-hidden="true"
        />

        {carouselEntries.map((entry, idx) => {
          const offset = getCircularOffset(idx, safeIndex, total);
          const absOffset = Math.abs(offset);
          const isCenter = offset === 0;
          const visible = absOffset <= 3;

          if (!visible) return null;

          const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;
          const baseOffsetX = absOffset === 1 ? 162 : absOffset === 2 ? 286 : 382;
          const translateX =
            offset === 0 ? 0 : sign * Math.round(baseOffsetX * spacingScale);
          const translateY = absOffset * absOffset * 3.8;
          const translateZ = isCenter
            ? 34
            : absOffset === 1
              ? -98
              : absOffset === 2
                ? -220
                : -330;
          const rotateY =
            offset === 0
              ? 0
              : sign * (absOffset === 1 ? -36 : absOffset === 2 ? -46 : -52);
          const rotateX = isCenter ? 0 : absOffset * 2.2;
          const scale = isCenter
            ? 1.02
            : absOffset === 1
              ? 0.84
              : absOffset === 2
                ? 0.68
                : 0.53;
          const opacity = isCenter
            ? 1
            : absOffset === 1
              ? 0.88
              : absOffset === 2
                ? 0.64
                : 0.3;
          const zIndex = 40 - absOffset * 10;

          return (
            <motion.div
              key={entry.id}
              initial={false}
              animate={{
                x: translateX,
                y: translateY,
                z: translateZ,
                rotateY,
                rotateX,
                scale,
                opacity,
              }}
              transition={
                settings.reducedMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 235,
                      damping: 26,
                      mass: 0.85,
                    }
              }
              whileHover={
                isCenter
                  ? { scale: 1.05, y: -4 }
                  : {
                      scale: scale * 1.06,
                      opacity: Math.min(1, opacity + 0.14),
                    }
              }
              onClick={() => {
                notifyCarouselInteraction();
                if (isCenter) {
                  handleActivateCenter();
                } else {
                  setCarouselIndex(idx);
                }
              }}
              style={{
                zIndex,
                transformStyle: 'preserve-3d',
              }}
              className="absolute cursor-pointer group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              role="button"
              tabIndex={isCenter ? 0 : -1}
              aria-label={
                isCenter
                  ? t('carousel.openReleaseAria', {
                      title: entry.title,
                      artist: entry.subtitle,
                    })
                  : t('carousel.selectReleaseAria', {
                      title: entry.title,
                    })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  notifyCarouselInteraction();
                  if (isCenter) {
                    handleActivateCenter();
                  } else {
                    setCarouselIndex(idx);
                  }
                }
              }}
            >
              {/* Exact Square Cover with Clipped Rounded Frame */}
              <div
                className={`relative aspect-square w-[154px] h-[154px] sm:w-[194px] sm:h-[194px] xl:w-[206px] xl:h-[206px] rounded-2xl overflow-hidden isolate transition-shadow duration-500 ${
                  entry.isCurrentRelease
                    ? 'ring-2 ring-white/60'
                    : isCenter
                      ? 'ring-1 ring-white/35'
                      : 'ring-1 ring-white/15'
                }`}
                style={{
                  ...(maxCoverSizePx !== null
                    ? {
                        width: `min(100%, ${maxCoverSizePx}px)`,
                        height: `min(100%, ${maxCoverSizePx}px)`,
                        maxWidth: `${maxCoverSizePx}px`,
                        maxHeight: `${maxCoverSizePx}px`,
                      }
                    : {}),
                  boxShadow: isCenter
                    ? '0 22px 48px -12px rgba(0, 0, 0, 0.8), 0 0 40px -10px rgba(var(--vybe-glow), 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.35)'
                    : '0 16px 34px -10px rgba(0, 0, 0, 0.72)',
                }}
              >
                {isAdActive && entry.isCurrentRelease ? (
                  <SpotifyAdArtwork
                    variant="card"
                    className="w-full h-full"
                  />
                ) : (
                  <ArtworkImage
                    src={entry.artwork}
                    alt={`${entry.title} — ${entry.subtitle}`}
                    fallbackLabel={entry.title}
                    eager={absOffset <= 2}
                    className="w-full h-full object-cover object-center"
                  />
                )}

                {/* Soft top-glass edge sheen clipped strictly to cover */}
                <div
                  className="absolute inset-0 rounded-2xl pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(155deg, rgba(255,255,255,0.18) 0%, transparent 32%, rgba(0,0,0,0.22) 100%)',
                  }}
                />

                {entry.isCurrentRelease && (
                  <div
                    className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-white shadow"
                    style={{
                      boxShadow: '0 0 12px rgb(var(--vybe-accent))',
                    }}
                    title={
                      isAdActive
                        ? adState.label || t('player.adPlaying')
                        : t('carousel.currentPlayingRelease')
                    }
                  />
                )}

                {!isUiHidden && !(isAdActive && entry.isCurrentRelease) && (
                  <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-black/25 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                    {isCenter && entry.kind === 'spotify-album' && (
                      <div className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-[11px] font-medium text-white border border-white/20 flex items-center gap-1.5">
                        <Disc3 className="w-3.5 h-3.5" />
                        <span>{t('carousel.openAlbum')}</span>
                      </div>
                    )}
                    {isCenter && entry.kind === 'spotify-song' && (
                      <div className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-medium text-white border border-white/25 flex items-center gap-1.5 shadow-lg">
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {currentTrack?.id === entry.track?.id && isPlaying
                            ? t('common.pause')
                            : t('carousel.playSong')}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}

        {/* Prev / Next Arrows (hidden simultaneously when immersive UI hides) */}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label={t('carousel.prevRelease')}
              tabIndex={isUiHidden ? -1 : 0}
              className={`absolute left-1.5 sm:left-3 z-50 w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all duration-300 ${
                isUiHidden
                  ? 'opacity-0 pointer-events-none scale-95'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label={t('carousel.nextRelease')}
              tabIndex={isUiHidden ? -1 : 0}
              className={`absolute right-1.5 sm:right-3 z-50 w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full vybe-glass-subtle text-zinc-200/80 hover:text-white hover:bg-white/15 transition-all duration-300 ${
                isUiHidden
                  ? 'opacity-0 pointer-events-none scale-95'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Fixed-Height Metadata & Pagination Region (prevents stage shifts across 1-line/2-line titles) */}
      <div
        data-testid="carousel-fixed-metadata"
        className={`shrink-0 overflow-hidden ${
          isConstrainedHeight
            ? 'mt-1.5 h-[72px]'
            : 'mt-2 h-[82px] sm:h-[86px]'
        } flex flex-col items-center justify-between z-20 w-full max-w-[min(88vw,28rem)] px-4 text-center`}
      >
        <div
          className={`w-full flex items-center justify-center shrink-0 ${
            isConstrainedHeight ? 'h-[32px]' : 'h-[34px] sm:h-[36px]'
          }`}
        >
          <button
            type="button"
            data-testid="carousel-centered-title"
            onClick={handleActivateCenter}
            className="text-xs sm:text-[13px] font-semibold tracking-wide text-white/95 hover:text-white transition-colors line-clamp-2 max-w-[min(82vw,24rem)] leading-[1.2] drop-shadow-[0_2px_8px_rgba(0,0,0,0.78)]"
          >
            {isSelectedShowingAd
              ? adState.label || t('player.adPlaying')
              : selected.title}
          </button>
        </div>

        <p
          data-testid="carousel-centered-artist"
          className={`w-full shrink-0 text-[11px] sm:text-xs font-normal text-white/75 truncate max-w-[min(82vw,24rem)] drop-shadow-[0_1px_6px_rgba(0,0,0,0.78)] ${
            isConstrainedHeight
              ? 'h-[16px] leading-[16px]'
              : 'h-[18px] leading-[18px]'
          }`}
        >
          {isSelectedShowingAd
            ? t('player.adSubtitleSpotify')
            : selected.subtitle || '\u00A0'}
        </p>

        <div
          className={`w-full shrink-0 flex items-center justify-center gap-2 transition-opacity duration-300 ${
            isConstrainedHeight ? 'h-[22px]' : 'h-[24px]'
          } ${
            isUiHidden
              ? 'opacity-0 pointer-events-none'
              : 'opacity-100'
          }`}
        >
          {total > 1 && (
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label={t('carousel.selectionAria')}
            >
              {carouselEntries.map((entry, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    tabIndex={isUiHidden ? -1 : 0}
                    aria-selected={active}
                    aria-label={t('carousel.selectReleaseAria', { title: entry.title })}
                    onClick={() => {
                      notifyCarouselInteraction();
                      setCarouselIndex(idx);
                    }}
                    className={`rounded-full transition-all ${
                      active
                        ? 'w-4 h-1.5 bg-white'
                        : 'w-1.5 h-1.5 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                );
              })}
            </div>
          )}

          {!isSelectedShowingAd && selected.kind === 'spotify-song' && selected.track && (
            <div className="flex items-center gap-0.5 shrink-0 pl-1 border-l border-white/15">
              <button
                type="button"
                tabIndex={isUiHidden ? -1 : 0}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavoriteTrack(selected.track!.id, selected.track!);
                }}
                aria-label={
                  isFavoriteTrack(selected.track.id)
                    ? t('common.removeFavorite')
                    : t('common.favorite')
                }
                className="p-1 rounded-full text-zinc-300 hover:text-white hover:bg-white/15 transition-colors"
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    isFavoriteTrack(selected.track.id)
                      ? 'fill-rose-400 text-rose-400'
                      : ''
                  }`}
                />
              </button>
              <button
                type="button"
                tabIndex={isUiHidden ? -1 : 0}
                onClick={(e) => {
                  e.stopPropagation();
                  void addToQueue(selected.track!.id, selected.track!);
                }}
                aria-label={t('carousel.addSongToQueue')}
                title={t('carousel.addSongToQueue')}
                className="p-1 rounded-full text-zinc-300 hover:text-white hover:bg-white/15 transition-colors"
              >
                <ListPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
