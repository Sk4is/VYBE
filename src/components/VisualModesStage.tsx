import { Disc3, Eye, EyeOff, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';

export function VisualModesStage() {
  const {
    settings,
    updateSettings,
    currentTrack,
    navigateTo,
    setHomeSurfaceMode,
    isUiHidden,
  } = useVybe();
  const { t } = useTranslation();

  const isHtml5VideoActive =
    Boolean(currentTrack?.videoUrl) && settings.backgroundMode === 'video';
  const lyricsHidden = Boolean(settings.lyricsHiddenInLyricsMode);

  const stagePadTransition = settings.reducedMotion
    ? ''
    : 'transition-[padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]';

  const fullImmersiveSafePad =
    'pt-[max(20px,env(safe-area-inset-top,0px))] pb-[max(20px,env(safe-area-inset-bottom,0px))]';

  // Idle stage across visual modes
  if (!currentTrack) {
    if (settings.visualMode === 'canvas-lyrics') {
      return (
        <div
          className={`w-full h-full flex flex-col items-center justify-center px-4 sm:px-8 text-center ${stagePadTransition} ${
            isUiHidden
              ? fullImmersiveSafePad
              : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))]'
          }`}
        >
          <div className="shrink-0 mb-3 sm:mb-4 max-w-[min(100%,calc(100vw-136px))] sm:max-w-[calc(100vw-240px)] lg:max-w-none">
            <LargeClock />
          </div>
          <div
            className={`vybe-glass-subtle rounded-2xl px-5 py-4 max-w-sm w-full space-y-2.5 transition-opacity duration-[380ms] ${
              isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <p className="text-sm font-medium text-white">
              {t('player.noTrackSelected')}
            </p>
            <p className="text-xs text-zinc-300/80">
              {t('player.selectTrackHint')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{t('player.searchSpotifyCta')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHomeSurfaceMode('feed');
                  navigateTo('home');
                }}
                className="min-h-[44px] sm:min-h-0 px-4 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs text-zinc-200 transition-colors"
              >
                {t('nav.forYou')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`w-full h-full flex items-center justify-center px-4 sm:px-10 ${stagePadTransition} ${
          isUiHidden
            ? fullImmersiveSafePad
            : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))]'
        }`}
      >
        <div
          className={`vybe-glass-floating rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center space-y-3 transition-opacity duration-[380ms] ${
            isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <Disc3 className="w-9 h-9 text-zinc-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            {t('player.noTrackSelected')}
          </h2>
          <p className="text-xs text-zinc-300/80 leading-relaxed">
            {t('player.selectTrackHint')}
          </p>
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{t('player.searchSpotifyCta')}</span>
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

  // MODE 2 — CANVAS + LYRICS (strictly centered to full viewport)
  if (settings.visualMode === 'canvas-lyrics') {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-1 sm:gap-3 px-3 sm:px-8 ${stagePadTransition} ${
          isUiHidden
            ? fullImmersiveSafePad
            : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))] [@media(max-height:460px)]:pt-[46px] [@media(max-height:460px)]:pb-[94px] sm:pt-[max(58px,7.5vh)] sm:pb-[clamp(138px,18.5vh,176px)]'
        }`}
      >
        <div className="w-full max-w-[min(100%,calc(100vw-136px))] sm:max-w-[calc(100vw-240px)] lg:max-w-none flex items-center justify-center shrink-0 [@media(max-height:460px)]:scale-[0.75] [@media(max-height:460px)]:-my-2">
          <LargeClock />
        </div>

        <div className="flex-1 w-full min-h-0 flex items-center justify-center">
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Hide Lyrics / Show Lyrics toggle + Centered Artwork fallback)
  const renderVisibilityToggle = (inlineMobile = false) => (
    <button
      type="button"
      data-testid="lyrics-visibility-toggle"
      onClick={() =>
        updateSettings({ lyricsHiddenInLyricsMode: !lyricsHidden })
      }
      aria-pressed={lyricsHidden}
      aria-hidden={isUiHidden}
      tabIndex={isUiHidden ? -1 : 0}
      aria-label={lyricsHidden ? t('lyrics.showOverlay') : t('lyrics.hideOverlay')}
      title={lyricsHidden ? t('lyrics.showOverlay') : t('lyrics.hideOverlay')}
      className={`${
        inlineMobile
          ? 'lg:absolute lg:top-[max(60px,7.5vh)] lg:right-[max(2rem,env(safe-area-inset-right,0px))]'
          : 'absolute top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[max(60px,7.5vh)] right-[max(0.75rem,env(safe-area-inset-right,0px))] sm:right-[max(2rem,env(safe-area-inset-right,0px))]'
      } z-30 min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 flex items-center justify-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-xs font-medium text-zinc-100 whitespace-nowrap shrink-0 transition-[opacity,background-color] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] shadow-lg ${
        isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      {lyricsHidden ? (
        <>
          <Eye className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-white shrink-0" />
          <span>{t('lyrics.showOverlay')}</span>
        </>
      ) : (
        <>
          <EyeOff className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-zinc-300 shrink-0" />
          <span className="hidden min-[400px]:inline">{t('lyrics.hideOverlay')}</span>
        </>
      )}
    </button>
  );

  if (isHtml5VideoActive) {
    return (
      <div
        className={`relative w-full h-full pointer-events-none max-w-7xl mx-auto px-3.5 sm:px-10 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-10 items-end lg:items-center ${stagePadTransition} ${
          isUiHidden
            ? fullImmersiveSafePad
            : 'pt-[max(58px,calc(env(safe-area-inset-top,0px)+54px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))]'
        }`}
      >
        {renderVisibilityToggle(false)}

        <div
          className={`${
            lyricsHidden ? 'lg:col-span-12 items-center justify-center' : 'lg:col-span-5 items-center justify-end pb-1'
          } flex flex-col h-full pointer-events-none`}
        >
          <div
            className={`text-center max-w-xs vybe-glass-subtle rounded-2xl px-4 py-2.5 transition-opacity duration-[380ms] ${
              isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
            }`}
          >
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
        </div>

        {!lyricsHidden && (
          <div className="lg:col-span-7 h-[46dvh] lg:h-full min-h-[200px] pointer-events-auto">
            <LyricsEngine variant="scrolling" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center pl-[max(14px,env(safe-area-inset-left,0px))] pr-[max(14px,env(safe-area-inset-right,0px))] sm:pl-[max(40px,env(safe-area-inset-left,0px))] sm:pr-[max(40px,env(safe-area-inset-right,0px))] ${stagePadTransition} ${
        isUiHidden
          ? fullImmersiveSafePad
          : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+52px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))] [@media(max-height:460px)]:pt-[46px] [@media(max-height:460px)]:pb-[94px] sm:pt-[max(68px,8.5vh)] sm:pb-[clamp(142px,18.5vh,178px)]'
      }`}
    >
      {lyricsHidden && renderVisibilityToggle(false)}

      <AnimatePresence mode="wait" initial={false}>
        {lyricsHidden ? (
          <motion.div
            key="centered-artwork-focus"
            data-testid="lyrics-hidden-centered-artwork"
            initial={settings.reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={settings.reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="w-full h-full flex flex-col items-center justify-center text-center"
          >
            <button
              type="button"
              onClick={openAlbumOrArtist}
              className="w-[min(340px,64vw,40dvh)] h-[min(340px,64vw,40dvh)] aspect-square rounded-2xl overflow-hidden ring-1 ring-white/20 hover:scale-[1.02] transition-transform"
              style={{
                boxShadow:
                  '0 32px 80px -14px rgba(0,0,0,0.78), 0 0 70px -12px rgba(var(--vybe-glow), 0.34)',
              }}
              aria-label={`Inspect ${currentTrack.title}`}
            >
              <ArtworkImage
                src={currentTrack.artwork}
                alt={`${currentTrack.albumTitle} artwork`}
                className="w-full h-full object-cover object-center"
              />
            </button>

            <div className="mt-4 sm:mt-5 text-center max-w-md w-full px-4">
              <h2 className="font-display text-lg sm:text-2xl font-semibold text-white tracking-tight truncate drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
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
                className="text-xs sm:text-sm text-zinc-200/85 hover:text-white hover:underline underline-offset-2 transition-colors mt-1 truncate max-w-full block mx-auto"
              >
                {featuredLine}
              </button>
              {currentTrack.albumTitle && (
                <button
                  type="button"
                  onClick={openAlbumOrArtist}
                  className="text-[11px] sm:text-xs text-zinc-400/85 hover:text-zinc-200 hover:underline underline-offset-2 truncate mt-0.5 max-w-full block mx-auto"
                >
                  {currentTrack.albumTitle}
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="split-lyrics-layout"
            initial={settings.reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={settings.reducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-5xl h-full grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-rows-1 lg:grid-cols-[minmax(240px,320px)_minmax(0,540px)] lg:justify-center gap-2 sm:gap-5 lg:gap-14 items-center"
          >
            {/* Mobile Compact Track Row + Non-Overlapping Toggle (< lg) / Desktop Square Artwork Column (>= lg) */}
            <div className="flex flex-row lg:flex-col items-center lg:justify-center gap-2.5 sm:gap-3.5 lg:gap-0 min-w-0">
              <button
                type="button"
                onClick={openAlbumOrArtist}
                className="w-12 h-12 sm:w-20 sm:h-20 lg:w-64 lg:h-64 xl:w-[288px] xl:h-[288px] aspect-square rounded-xl lg:rounded-2xl overflow-hidden ring-1 ring-white/15 hover:scale-[1.02] transition-transform shrink-0"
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

              <div className="lg:mt-4 text-left lg:text-center min-w-0 flex-1 lg:w-full lg:max-w-[288px]">
                <h2 className="font-display text-sm sm:text-lg font-semibold text-white tracking-tight truncate">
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
                  className="text-xs sm:text-sm text-zinc-300/75 hover:text-white hover:underline underline-offset-2 transition-colors mt-0.5 truncate max-w-full block lg:mx-auto"
                >
                  {featuredLine}
                </button>
                {currentTrack.albumTitle && (
                  <button
                    type="button"
                    onClick={openAlbumOrArtist}
                    className="text-[11px] text-zinc-400/80 hover:text-zinc-200 hover:underline underline-offset-2 truncate mt-0.5 max-w-full block lg:mx-auto"
                  >
                    {currentTrack.albumTitle}
                  </button>
                )}
              </div>

              {renderVisibilityToggle(true)}
            </div>

            {/* Right: Synchronized Scrolling Lyrics */}
            <div className="h-full min-h-0 w-full">
              <LyricsEngine variant="scrolling" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
