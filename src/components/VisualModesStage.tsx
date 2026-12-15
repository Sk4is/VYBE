import {
  Disc3,
  Eye,
  EyeOff,
  Film,
  LogOut,
  Maximize2,
  Minimize2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { CinemaLyricsPosition, CinemaSubMode } from '../types/music';
import { ArtworkImage } from './ArtworkImage';
import { LargeClock } from './LargeClock';
import { LyricsEngine } from './LyricsEngine';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

export function VisualModesStage() {
  const {
    settings,
    updateSettings,
    setVisualMode,
    currentTrack,
    adState,
    navigateTo,
    setHomeSurfaceMode,
    isUiHidden,
    isFullscreenActive,
    toggleImmersiveFullscreen,
    activeMoodAtmosphere,
    setActiveMoodAtmosphere,
    activeRoomId,
    setMenuInteracting,
    lyricsState,
  } = useVybe();
  const { t } = useTranslation();
  const [cinemaControlsOpen, setCinemaControlsOpen] = useState(false);

  useEffect(() => {
    if (settings.visualMode !== 'cinema') {
      setCinemaControlsOpen(false);
      return;
    }
    setMenuInteracting(cinemaControlsOpen);
    return () => setMenuInteracting(false);
  }, [settings.visualMode, cinemaControlsOpen, setMenuInteracting]);

  const isHtml5VideoActive =
    Boolean(currentTrack?.videoUrl) && settings.backgroundMode === 'video';
  const lyricsHidden = Boolean(settings.lyricsHiddenInLyricsMode);

  const stagePadTransition = settings.reducedMotion
    ? ''
    : 'transition-[padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]';

  const fullImmersiveSafePad =
    'pt-[max(20px,env(safe-area-inset-top,0px))] pb-[max(20px,env(safe-area-inset-bottom,0px))] pl-[max(14px,env(safe-area-inset-left,0px))] pr-[max(14px,env(safe-area-inset-right,0px))]';

  const isAdActive = adState.active;

  // Idle stage across visual modes
  if (!currentTrack && !isAdActive) {
    if (settings.visualMode === 'canvas-lyrics') {
      const canShowCanvasFullscreenBtn = !isUiHidden && !isFullscreenActive;
      return (
        <div
          data-testid="canvas-lyrics-stage"
          className={`w-full h-full flex flex-col items-center justify-center px-4 sm:px-8 text-center ${stagePadTransition} ${
            isUiHidden
              ? fullImmersiveSafePad
              : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))]'
          }`}
        >
          {canShowCanvasFullscreenBtn && (
            <button
              type="button"
              data-testid="canvas-lyrics-fullscreen-btn"
              data-no-immersive="true"
              onClick={() => void toggleImmersiveFullscreen()}
              aria-label={t('nav.enterFullscreen')}
              title={t('nav.enterFullscreen')}
              className={`fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[64px] ${
                settings.canvasModeEnabled
                  ? 'right-[max(60px,calc(env(safe-area-inset-right,0px)+58px))] sm:right-[70px]'
                  : 'right-[max(12px,env(safe-area-inset-right,0px))] sm:right-6'
              } z-[37] min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-2xl vybe-glass-subtle border border-white/15 flex items-center justify-center text-zinc-100 hover:bg-white/15 shadow-lg transition-colors`}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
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

  const displayTitle = isAdActive
    ? adState.label || t('player.adPlaying')
    : currentTrack?.title || '';
  const featuredLine = isAdActive
    ? 'Spotify'
    : currentTrack?.featuredArtists && currentTrack.featuredArtists.length > 0
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack?.artistName || '';
  const displayAlbumTitle = isAdActive ? '' : currentTrack?.albumTitle || '';

  const openAlbumOrArtist = () => {
    if (isAdActive || !currentTrack) return;
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else if (currentTrack.artistId || currentTrack.artistName) {
      navigateTo('artist', {
        artistId: currentTrack.artistId || undefined,
        artistName: currentTrack.artistName,
      });
    }
  };

  // MODE 4 — VYBE CINEMA (Fullscreen atmospheric Canvas / Reactive / Lyrics stage)
  if (settings.visualMode === 'cinema') {
    const cinemaSubMode: CinemaSubMode = settings.cinemaSubMode ?? 'canvas';
    const cinemaShowLyrics = settings.cinemaShowLyrics ?? true;
    const cinemaLyricsPos: CinemaLyricsPosition =
      settings.cinemaLyricsPosition ?? 'center';
    const cinemaLyricsSize = settings.cinemaLyricsSize ?? 'large';
    const cinemaBgDim = settings.cinemaBgDim ?? 38;
    const cinemaIntensity = settings.cinemaEffectIntensity ?? 78;

    const lyricsAlignClass =
      cinemaLyricsPos === 'upper'
        ? 'justify-start pt-4 sm:pt-8'
        : cinemaLyricsPos === 'lower'
          ? 'justify-end pb-4 sm:pb-8'
          : 'justify-center';

    const lyricsScaleStyle =
      cinemaLyricsSize === 'xlarge'
        ? {
            transform: 'scale(1.08)',
            transformOrigin: 'center center',
            width: '92%',
            maxWidth: '92%',
            marginInline: 'auto',
          }
        : cinemaLyricsSize === 'medium'
          ? { transform: 'scale(0.92)', transformOrigin: 'center center' }
          : undefined;

    return (
      <div
        data-testid="vybe-cinema-stage"
        className={`relative w-full h-full flex flex-col items-center justify-center px-4 sm:px-10 overflow-x-clip overflow-y-hidden ${stagePadTransition} ${
          isUiHidden
            ? fullImmersiveSafePad
            : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))] sm:pt-[max(60px,7.5vh)] sm:pb-[clamp(138px,18.5vh,176px)]'
        }`}
      >
        {/* Ambient backdrop dimming scrim for reactive & lyrics submodes */}
        {cinemaSubMode !== 'canvas' && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 w-full h-full min-w-full min-h-full z-[2] transition-opacity duration-500"
            style={{
              backgroundColor: `rgba(4, 5, 10, ${Math.min(0.85, Math.max(0.15, cinemaBgDim / 100))})`,
            }}
          />
        )}

        {/* Floating Top-Right Cinema Dock (Fades cleanly with auto-hide / tap-to-hide) */}
        <div
          data-no-immersive="true"
          className={`fixed top-[max(62px,calc(env(safe-area-inset-top,0px)+58px))] sm:top-[64px] right-3 sm:right-6 z-[39] flex items-center gap-1.5 transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isUiHidden && !cinemaControlsOpen
              ? 'opacity-0 -translate-y-2 pointer-events-none'
              : 'opacity-100 translate-y-0 pointer-events-auto'
          }`}
        >
          {activeMoodAtmosphere && (
            <button
              type="button"
              onClick={() => setActiveMoodAtmosphere(null)}
              title={t('cinema.clearMood')}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-xl vybe-glass-subtle border border-white/15 text-[11px] font-medium text-zinc-100 hover:bg-white/15 transition-colors"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeMoodAtmosphere.accentHex }}
              />
              <span>{t(`moods.${activeMoodAtmosphere.moodId}.name`)}</span>
              <X className="w-3 h-3 text-zinc-400" />
            </button>
          )}

          {/* Compact Submode Switcher */}
          <div className="inline-flex items-center p-0.5 rounded-xl vybe-glass-subtle border border-white/14">
            {(
              [
                { id: 'canvas', icon: Film, label: t('cinema.modeCanvas') },
                { id: 'ambient', icon: Sparkles, label: t('cinema.modeAmbient') },
                { id: 'lyrics', icon: Type, label: t('cinema.modeLyrics') },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = cinemaSubMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ cinemaSubMode: opt.id })}
                  aria-pressed={active}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-all ${
                    active
                      ? 'vybe-adaptive-selected'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => updateSettings({ cinemaShowLyrics: !cinemaShowLyrics })}
            aria-pressed={cinemaShowLyrics}
            title={cinemaShowLyrics ? t('cinema.hideLyrics') : t('cinema.showLyrics')}
            className={`min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
              cinemaShowLyrics
                ? 'vybe-glass-subtle border-white/25 text-white'
                : 'vybe-glass-subtle border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            {cinemaShowLyrics ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setCinemaControlsOpen((v) => !v)}
            aria-expanded={cinemaControlsOpen}
            aria-label={t('cinema.openControls')}
            title={t('cinema.openControls')}
            className={`min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-xl border flex items-center justify-center transition-colors ${
              cinemaControlsOpen
                ? 'bg-white/20 border-white/30 text-white'
                : 'vybe-glass-subtle border-white/14 text-zinc-200 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="cinema-fullscreen-btn"
            onClick={() => void toggleImmersiveFullscreen()}
            aria-pressed={isFullscreenActive}
            aria-label={
              isFullscreenActive ? t('nav.exitFullscreen') : t('nav.enterFullscreen')
            }
            title={
              isFullscreenActive ? t('nav.exitFullscreen') : t('nav.enterFullscreen')
            }
            className="min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-xl vybe-glass-subtle border border-white/14 text-zinc-200 hover:text-white hover:bg-white/15 flex items-center justify-center transition-colors"
          >
            {isFullscreenActive ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setVisualMode('normal');
              if (activeRoomId) {
                navigateTo('rooms');
              }
            }}
            aria-label={activeRoomId ? t('rooms.exitLocalCinema') : t('cinema.exit')}
            title={activeRoomId ? t('rooms.exitLocalCinema') : t('cinema.exit')}
            className="min-h-[36px] px-2.5 py-1 rounded-xl vybe-glass-subtle border border-white/14 text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/15 flex items-center gap-1 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {activeRoomId ? t('rooms.exitLocalCinema') : t('cinema.exit')}
            </span>
          </button>
        </div>

        {/* Cinema Controls Popover */}
        {cinemaControlsOpen && (
          <div
            data-no-immersive="true"
            role="dialog"
            aria-label={t('cinema.title')}
            className="fixed top-[max(110px,calc(env(safe-area-inset-top,0px)+106px))] right-3 sm:right-6 z-[45] w-[min(320px,calc(100vw-24px))] rounded-2xl vybe-glass-strong border border-white/18 p-4 shadow-2xl space-y-3.5 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-white truncate">
                  {t('cinema.title')}
                </h3>
                <p className="text-[11px] text-zinc-400 truncate">
                  {displayTitle} · {featuredLine}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCinemaControlsOpen(false)}
                aria-label={t('common.close')}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1 text-xs text-zinc-200">
              <div className="flex justify-between">
                <span>{t('cinema.intensity')}</span>
                <span className="font-mono-tabular text-zinc-400">{cinemaIntensity}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={100}
                value={cinemaIntensity}
                onChange={(e) =>
                  updateSettings({ cinemaEffectIntensity: Number(e.target.value) })
                }
                style={{ accentColor: 'var(--vybe-accent-text)' }}
                className="w-full cursor-pointer"
              />
            </label>

            <label className="block space-y-1 text-xs text-zinc-200">
              <div className="flex justify-between">
                <span>{t('cinema.bgDim')}</span>
                <span className="font-mono-tabular text-zinc-400">{cinemaBgDim}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={80}
                value={cinemaBgDim}
                onChange={(e) =>
                  updateSettings({ cinemaBgDim: Number(e.target.value) })
                }
                style={{ accentColor: 'var(--vybe-accent-text)' }}
                className="w-full cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-300">
                {t('cinema.lyricsSize')}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['medium', 'large', 'xlarge'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => updateSettings({ cinemaLyricsSize: sz })}
                    className={`min-h-[34px] rounded-xl text-[11px] font-medium transition-all ${
                      cinemaLyricsSize === sz
                        ? 'vybe-adaptive-selected'
                        : 'bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {sz === 'medium' ? 'M' : sz === 'large' ? 'L' : 'XL'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-300">
                {t('cinema.lyricsPosition')}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'upper', label: t('cinema.posUpper') },
                    { id: 'center', label: t('cinema.posCenter') },
                    { id: 'lower', label: t('cinema.posLower') },
                  ] as const
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => updateSettings({ cinemaLyricsPosition: pos.id })}
                    className={`min-h-[34px] rounded-xl text-[11px] font-medium transition-all ${
                      cinemaLyricsPos === pos.id
                        ? 'vybe-adaptive-selected'
                        : 'bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCinemaControlsOpen(false);
                navigateTo('settings');
              }}
              className="w-full min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-200 transition-colors"
            >
              {t('cinema.settingsLink')}
            </button>
          </div>
        )}

        {/* Main Cinema Stage Content */}
        {cinemaSubMode === 'lyrics' ? (
          <div className="relative z-10 w-full max-w-5xl h-full grid grid-cols-1 lg:grid-cols-[minmax(220px,300px)_minmax(0,560px)] lg:justify-center gap-4 lg:gap-12 items-center">
            <div
              className={`flex flex-row lg:flex-col items-center gap-3 transition-opacity duration-[380ms] ${
                isUiHidden ? 'opacity-85' : 'opacity-100'
              }`}
            >
              <button
                type="button"
                disabled={isAdActive}
                onClick={openAlbumOrArtist}
                className="w-14 h-14 sm:w-20 sm:h-20 lg:w-64 lg:h-64 rounded-2xl overflow-hidden ring-1 ring-white/20 shadow-2xl shrink-0 disabled:cursor-default"
              >
                {isAdActive ? (
                  <SpotifyAdArtwork variant="stage" className="w-full h-full" />
                ) : (
                  <ArtworkImage
                    src={currentTrack!.artwork}
                    alt={displayTitle}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
              <div className="min-w-0 flex-1 lg:text-center lg:w-full">
                <h2 className="font-display text-base sm:text-xl font-bold text-white truncate">
                  {displayTitle}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-300/85 truncate mt-0.5">
                  {featuredLine}
                </p>
              </div>
            </div>
            <div className="h-full min-h-0 w-full" style={lyricsScaleStyle}>
              {cinemaShowLyrics ? (
                <LyricsEngine variant="scrolling" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                  {t('cinema.hideLyrics')}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className={`relative z-10 flex-1 w-full min-h-0 flex flex-col items-center ${lyricsAlignClass}`}>
            {cinemaShowLyrics && !isAdActive ? (
              <div className="w-full flex-1 min-h-0 flex items-center justify-center" style={lyricsScaleStyle}>
                {lyricsState.instrumental ? (
                  <div className="text-center space-y-3">
                    <button
                      type="button"
                      onClick={openAlbumOrArtist}
                      className="w-44 h-44 sm:w-56 sm:h-56 rounded-2xl overflow-hidden ring-1 ring-white/20 shadow-2xl mx-auto block"
                    >
                      <ArtworkImage
                        src={currentTrack!.artwork}
                        alt={displayTitle}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <p className="text-xs font-medium text-zinc-300">
                      {t('cinema.instrumentalNotice')}
                    </p>
                  </div>
                ) : (
                  <LyricsEngine variant="dimensional-3d" />
                )}
              </div>
            ) : (
              <div
                className={`flex flex-col items-center text-center transition-opacity duration-[500ms] ${
                  isUiHidden ? 'opacity-60' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  disabled={isAdActive}
                  onClick={openAlbumOrArtist}
                  className="w-[min(320px,62vw,38dvh)] h-[min(320px,62vw,38dvh)] rounded-3xl overflow-hidden ring-1 ring-white/20 shadow-2xl hover:scale-[1.02] transition-transform disabled:hover:scale-100 disabled:cursor-default"
                  style={{
                    boxShadow:
                      '0 32px 90px -16px rgba(0,0,0,0.8), 0 0 80px -12px rgba(var(--vybe-glow), 0.36)',
                  }}
                >
                  {isAdActive ? (
                    <SpotifyAdArtwork variant="stage" className="w-full h-full" />
                  ) : (
                    <ArtworkImage
                      src={currentTrack!.artwork}
                      alt={displayTitle}
                      className="w-full h-full object-cover"
                    />
                  )}
                </button>
                <div className="mt-4 max-w-md px-4">
                  <h2 className="font-display text-lg sm:text-2xl font-bold text-white truncate">
                    {displayTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-300/85 truncate mt-0.5">
                    {featuredLine}
                  </p>
                  {isAdActive && (
                    <p className="text-xs text-zinc-400 mt-1">
                      {t('player.adSubtitleSpotify')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // MODE 2 — CANVAS + LYRICS (Always centered horizontally on full viewport, independent of left Queue state)
  if (settings.visualMode === 'canvas-lyrics') {
    return (
      <div
        data-testid="canvas-lyrics-stage"
        className={`w-full h-full flex flex-col items-center justify-center gap-1 sm:gap-3 px-3 sm:px-8 ${stagePadTransition} ${
          isUiHidden
            ? fullImmersiveSafePad
            : 'pt-[max(56px,calc(env(safe-area-inset-top,0px)+50px))] pb-[max(102px,calc(env(safe-area-inset-bottom,0px)+100px))] [@media(max-height:460px)]:pt-[46px] [@media(max-height:460px)]:pb-[94px] sm:pt-[max(58px,7.5vh)] sm:pb-[clamp(138px,18.5vh,176px)]'
        }`}
      >
        {!isUiHidden && !isFullscreenActive && (
          <button
            type="button"
            data-testid="canvas-lyrics-fullscreen-btn"
            data-no-immersive="true"
            onClick={() => void toggleImmersiveFullscreen()}
            aria-label={t('nav.enterFullscreen')}
            title={t('nav.enterFullscreen')}
            className={`fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[64px] ${
              settings.canvasModeEnabled
                ? 'right-[max(60px,calc(env(safe-area-inset-right,0px)+58px))] sm:right-[70px]'
                : 'right-[max(12px,env(safe-area-inset-right,0px))] sm:right-6'
            } z-[37] min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-2xl vybe-glass-subtle border border-white/15 flex items-center justify-center text-zinc-100 hover:bg-white/15 shadow-lg transition-colors`}
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}
        <div className="w-full max-w-[min(100%,calc(100vw-136px))] sm:max-w-[calc(100vw-240px)] lg:max-w-none flex items-center justify-center shrink-0 [@media(max-height:460px)]:scale-[0.75] [@media(max-height:460px)]:-my-2">
          <LargeClock />
        </div>

        <div
          data-testid="canvas-lyrics-right-region"
          className="flex-1 w-full min-h-0 flex items-center justify-center"
        >
          <LyricsEngine variant="dimensional-3d" />
        </div>
      </div>
    );
  }

  // MODE 3 — LYRICS ONLY (Hide Lyrics / Show Lyrics toggle + Centered Artwork fallback)
  const renderVisibilityToggle = (inlineMobile = false) => (
    <div
      data-no-immersive="true"
      className={`${
        inlineMobile
          ? 'lg:absolute lg:top-[max(60px,7.5vh)] lg:right-[max(2rem,env(safe-area-inset-right,0px))]'
          : 'absolute top-[max(64px,calc(env(safe-area-inset-top,0px)+62px))] sm:top-[max(60px,7.5vh)] right-[max(0.75rem,env(safe-area-inset-right,0px))] sm:right-[max(2rem,env(safe-area-inset-right,0px))]'
      } z-30 flex items-center gap-1.5 shrink-0 pointer-events-auto transition-[opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isUiHidden ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      {!isFullscreenActive && (
        <button
          type="button"
          data-testid="lyrics-fullscreen-btn"
          onClick={() => void toggleImmersiveFullscreen()}
          aria-hidden={isUiHidden}
          tabIndex={isUiHidden ? -1 : 0}
          aria-label={t('nav.enterFullscreen')}
          title={t('nav.enterFullscreen')}
          className="min-[800px]:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-zinc-100 shrink-0 shadow-lg transition-colors"
        >
          <Maximize2 className="w-4 h-4 shrink-0" />
        </button>
      )}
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
        className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 flex items-center justify-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-xl vybe-glass-subtle border border-white/15 hover:bg-white/15 text-xs font-medium text-zinc-100 whitespace-nowrap shrink-0 transition-colors shadow-lg"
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
    </div>
  );

  if (isHtml5VideoActive && currentTrack && !isAdActive) {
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
        {lyricsHidden || isAdActive ? (
          <motion.div
            key={isAdActive ? 'ad-artwork-focus' : 'centered-artwork-focus'}
            data-testid="lyrics-hidden-centered-artwork"
            initial={settings.reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={settings.reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="w-full h-full flex flex-col items-center justify-center text-center"
          >
            <button
              type="button"
              disabled={isAdActive}
              onClick={openAlbumOrArtist}
              className="w-[min(340px,64vw,40dvh)] h-[min(340px,64vw,40dvh)] aspect-square rounded-2xl overflow-hidden ring-1 ring-white/20 hover:scale-[1.02] transition-transform disabled:hover:scale-100 disabled:cursor-default"
              style={{
                boxShadow:
                  '0 32px 80px -14px rgba(0,0,0,0.78), 0 0 70px -12px rgba(var(--vybe-glow), 0.34)',
              }}
              aria-label={`Inspect ${displayTitle}`}
            >
              {isAdActive ? (
                <SpotifyAdArtwork variant="stage" className="w-full h-full" />
              ) : (
                <ArtworkImage
                  src={currentTrack!.artwork}
                  alt={`${displayAlbumTitle} artwork`}
                  className="w-full h-full object-cover object-center"
                />
              )}
            </button>

            <div className="mt-4 sm:mt-5 text-center max-w-md w-full px-4">
              <h2 className="font-display text-lg sm:text-2xl font-semibold text-white tracking-tight truncate drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                {displayTitle}
              </h2>
              {isAdActive ? (
                <>
                  <p className="text-xs sm:text-sm text-zinc-200/85 mt-1 truncate">
                    {featuredLine}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {t('player.adSubtitleSpotify')}
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('artist', {
                        artistId: currentTrack?.artistId || undefined,
                        artistName: currentTrack?.artistName || '',
                      })
                    }
                    className="text-xs sm:text-sm text-zinc-200/85 hover:text-white hover:underline underline-offset-2 transition-colors mt-1 truncate max-w-full block mx-auto"
                  >
                    {featuredLine}
                  </button>
                  {displayAlbumTitle && (
                    <button
                      type="button"
                      onClick={openAlbumOrArtist}
                      className="text-[11px] sm:text-xs text-zinc-400/85 hover:text-zinc-200 hover:underline underline-offset-2 truncate mt-0.5 max-w-full block mx-auto"
                    >
                      {displayAlbumTitle}
                    </button>
                  )}
                </>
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
                aria-label={`Inspect ${displayTitle}`}
              >
                <ArtworkImage
                  src={currentTrack!.artwork}
                  alt={`${displayAlbumTitle} artwork`}
                  className="w-full h-full object-cover object-center"
                />
              </button>

              <div className="lg:mt-4 text-left lg:text-center min-w-0 flex-1 lg:w-full lg:max-w-[288px]">
                <h2 className="font-display text-sm sm:text-lg font-semibold text-white tracking-tight truncate">
                  {displayTitle}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    navigateTo('artist', {
                      artistId: currentTrack?.artistId || undefined,
                      artistName: currentTrack?.artistName || '',
                    })
                  }
                  className="text-xs sm:text-sm text-zinc-300/75 hover:text-white hover:underline underline-offset-2 transition-colors mt-0.5 truncate max-w-full block lg:mx-auto"
                >
                  {featuredLine}
                </button>
                {displayAlbumTitle && (
                  <button
                    type="button"
                    onClick={openAlbumOrArtist}
                    className="text-[11px] text-zinc-400/80 hover:text-zinc-200 hover:underline underline-offset-2 truncate mt-0.5 max-w-full block lg:mx-auto"
                  >
                    {displayAlbumTitle}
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
