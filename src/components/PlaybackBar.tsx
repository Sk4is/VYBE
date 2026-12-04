import {
  Disc3,
  ExternalLink,
  Film,
  Heart,
  ListMusic,
  Mic2,
  MonitorSpeaker,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { TranslationKey } from '../i18n/translations';
import { formatTime } from '../services/musicProvider';
import { PlaybackBarConfig, RGBTuple, ThemePalette, VisualMode } from '../types/music';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';

const VISUAL_MODES: { id: VisualMode; labelKey: TranslationKey }[] = [
  { id: 'normal', labelKey: 'player.modeNormalShort' },
  { id: 'canvas-lyrics', labelKey: 'player.modeCanvasShort' },
  { id: 'lyrics-only', labelKey: 'player.modeLyricsShort' },
];

function hexToRgbTuple(hex: string): RGBTuple {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [245, 178, 102];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [245, 178, 102];
  return [r, g, b];
}

function resolveBarRgb(
  cfg: PlaybackBarConfig,
  activePalette: ThemePalette
): { primary: string; accent: string; glow: string } {
  if (cfg.accentSource === 'custom') {
    const [r, g, b] = hexToRgbTuple(cfg.customAccentColor);
    const rgb = `${r}, ${g}, ${b}`;
    return { primary: rgb, accent: rgb, glow: rgb };
  }
  if (cfg.accentSource === 'artwork') {
    return {
      primary: activePalette.primary.join(', '),
      accent: activePalette.accent.join(', '),
      glow: activePalette.glow.join(', '),
    };
  }
  return {
    primary: 'var(--vybe-primary)',
    accent: 'var(--vybe-accent)',
    glow: 'var(--vybe-glow)',
  };
}

export function PlaybackProgressBar({
  embedded = false,
  configOverride,
  previewMode = false,
}: {
  embedded?: boolean;
  configOverride?: PlaybackBarConfig;
  previewMode?: boolean;
}) {
  const {
    currentTrack,
    currentTime,
    duration,
    seek,
    activePlaybackBarConfig,
    activePalette,
  } = useVybe();
  const { t } = useTranslation();

  const cfg = configOverride ?? activePlaybackBarConfig;
  const rgb = resolveBarRgb(cfg, activePalette);

  const safeDuration =
    currentTrack && duration > 0 ? duration : previewMode ? 214 : 0;
  const safeTime = currentTrack ? currentTime : previewMode ? 82 : 0;
  const progressPct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100))
      : 0;

  const glowAlpha = Math.max(0, Math.min(0.95, cfg.glowIntensity / 100));
  const segmentsCount = 28;
  const activeSegments = Math.round((progressPct / 100) * segmentsCount);

  const timeFontClass =
    cfg.typography === 'editorial'
      ? 'font-clock-serif text-xs'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[10px]'
        : 'font-mono-tabular text-[11px]';

  return (
    <div
      data-testid="playback-progress-bar"
      className={
        embedded
          ? 'w-full h-full flex items-center gap-3 px-3 rounded-full'
          : 'w-full max-w-[820px] flex items-center gap-3 px-2'
      }
    >
      <span
        className={`${timeFontClass} text-zinc-200/80 w-10 text-right shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] tabular-nums`}
      >
        {formatTime(safeTime)}
      </span>

      <div className="relative flex-1 h-4 flex items-center group">
        {cfg.progressStyle === 'segmented' ? (
          <div className="w-full flex items-center gap-[3px]">
            {Array.from({ length: segmentsCount }, (_, idx) => {
              const filled = idx < activeSegments;
              return (
                <span
                  key={idx}
                  className="flex-1 h-[4px] rounded-full transition-colors duration-150"
                  style={{
                    backgroundColor: filled
                      ? `rgb(${rgb.accent})`
                      : 'rgba(255, 255, 255, 0.16)',
                    boxShadow:
                      filled && glowAlpha > 0.15
                        ? `0 0 8px rgba(${rgb.glow}, ${glowAlpha * 0.65})`
                        : undefined,
                  }}
                />
              );
            })}
          </div>
        ) : (
          <div
            className={`w-full rounded-full overflow-hidden backdrop-blur-sm ${
              cfg.progressStyle === 'integrated'
                ? 'h-[2px] bg-white/14'
                : cfg.progressStyle === 'line'
                  ? 'h-[2.5px] bg-white/18'
                  : 'h-[4px] bg-white/20'
            }`}
          >
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${progressPct}%`,
                background:
                  cfg.progressStyle === 'line'
                    ? `rgb(${rgb.accent})`
                    : `linear-gradient(90deg, rgba(${rgb.primary}, 0.95) 0%, rgba(${rgb.accent}, 1) 100%)`,
                boxShadow:
                  cfg.progressStyle === 'glow'
                    ? `0 0 ${8 + Math.round(glowAlpha * 14)}px rgba(${rgb.glow}, ${0.35 + glowAlpha * 0.55})`
                    : cfg.progressStyle === 'integrated'
                      ? undefined
                      : `0 0 8px rgba(${rgb.glow}, ${glowAlpha * 0.45})`,
              }}
            />
          </div>
        )}

        <input
          type="range"
          min={0}
          max={safeDuration || 1}
          step={0.1}
          value={safeTime}
          disabled={!currentTrack || safeDuration <= 0}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={t('player.seek')}
          className="vybe-slider absolute inset-0 w-full h-full opacity-0 group-hover:opacity-100 focus:opacity-100 disabled:cursor-default"
        />
      </div>

      <span
        className={`${timeFontClass} text-zinc-200/80 w-10 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] tabular-nums`}
      >
        {formatTime(safeDuration)}
      </span>
    </div>
  );
}

export function PlaybackControlsCapsule({
  embedded = false,
  configOverride,
  previewMode = false,
}: {
  embedded?: boolean;
  configOverride?: PlaybackBarConfig;
  previewMode?: boolean;
}) {
  const {
    currentTrack,
    currentTime,
    duration,
    queue,
    isPlaying,
    shuffle,
    repeat,
    isMuted,
    settings,
    isQueueOpen,
    setIsQueueOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    isFavoriteTrack,
    toggleFavoriteTrack,
    setVisualMode,
    setBackgroundMode,
    navigateTo,
    activePlaybackBarConfig,
    activePalette,
    spotifyStatus,
    spotifyCompatibility,
    spotifyDevices,
    spotifyDevicesLoading,
    selectedConnectDeviceId,
    setSelectedConnectDeviceId,
    refreshSpotifyDevices,
    transferToConnectDevice,
    playOnConnectDevice,
  } = useVybe();
  const { t } = useTranslation();

  const [connectOpen, setConnectOpen] = useState(false);
  const [mobileVolumeOpen, setMobileVolumeOpen] = useState(false);

  const cfg = configOverride ?? activePlaybackBarConfig;
  const rgb = resolveBarRgb(cfg, activePalette);

  const liked = currentTrack ? isFavoriteTrack(currentTrack.id) : false;
  const activeVol = isMuted ? 0 : settings.volume;
  const canPlayOrControl = Boolean(currentTrack) || queue.length > 0;

  const safeDuration =
    currentTrack && duration > 0 ? duration : previewMode ? 214 : 0;
  const safeTime = currentTrack ? currentTime : previewMode ? 82 : 0;
  const progressPct =
    safeDuration > 0
      ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100))
      : 0;

  const artistDisplay = currentTrack
    ? currentTrack.featuredArtists &&
      currentTrack.featuredArtists.length > 0 &&
      !currentTrack.artistName.toLowerCase().includes('ft.') &&
      !currentTrack.artistName.toLowerCase().includes('feat.')
      ? `${currentTrack.artistName} ft. ${currentTrack.featuredArtists.join(', ')}`
      : currentTrack.artistName
    : previewMode
      ? 'Artist Preview'
      : '';

  const openArtist = () => {
    if (!currentTrack) return;
    navigateTo('artist', {
      artistId: currentTrack.artistId || undefined,
      artistName: currentTrack.artistName,
    });
  };

  const openAlbumOrDetails = () => {
    if (!currentTrack) {
      if (!previewMode) navigateTo('search');
      return;
    }
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else if (currentTrack.artistId || currentTrack.artistName) {
      openArtist();
    }
  };

  const hasLocalVideo = Boolean(currentTrack?.videoUrl);

  // Derived visual metrics from PlaybackBarConfig
  const isTransparentFloat =
    cfg.preset === 'transparent-float' || cfg.transparency >= 96;
  const surfaceAlpha = isTransparentFloat
    ? 0
    : Math.max(0.03, Math.min(0.95, 1 - cfg.transparency / 100));
  const blurPx = isTransparentFloat
    ? 0
    : Math.round((cfg.glassIntensity / 100) * 32);
  const sheenAlpha = isTransparentFloat
    ? 0
    : Math.max(0.03, (cfg.glassIntensity / 100) * 0.24);
  const shadowAlpha = isTransparentFloat
    ? 0
    : Math.max(0, (cfg.shadowIntensity / 100) * 0.72);
  const glowAlpha = Math.max(0, (cfg.glowIntensity / 100) * 0.48);

  const cornerRadiusCss =
    cfg.cornerRadius >= 100 ? '9999px' : `${cfg.cornerRadius}px`;
  const thumbRadiusCss =
    cfg.cornerRadius >= 100
      ? '9999px'
      : cfg.cornerRadius >= 12
        ? '10px'
        : '4px';

  const spacingClasses =
    cfg.spacing === 'spacious'
      ? 'px-3 sm:px-5 gap-2 sm:gap-5'
      : cfg.spacing === 'compact'
        ? 'px-2 sm:px-3 gap-1 sm:gap-2'
        : 'px-2.5 sm:px-4 gap-1.5 sm:gap-3.5';

  const maxThumbForHeight = cfg.heightPx < 50 ? 'w-7 h-7' : null;
  const thumbSizeClass =
    maxThumbForHeight ??
    (cfg.artworkSize === 'lg'
      ? 'w-10 h-10 sm:w-11 sm:h-11'
      : cfg.artworkSize === 'sm'
        ? 'w-7 h-7 sm:w-8 sm:h-8'
        : 'w-9 h-9');

  const titleFontClass =
    cfg.typography === 'editorial'
      ? 'font-clock-serif text-sm sm:text-base font-normal tracking-wide'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[11px] sm:text-xs font-medium tracking-tight'
        : 'font-display text-xs sm:text-sm font-medium';

  const subtitleFontClass =
    cfg.typography === 'editorial'
      ? 'text-[10px] uppercase tracking-[0.16em]'
      : cfg.typography === 'mono'
        ? 'font-clock-mono text-[10px]'
        : 'text-[11px]';

  const isMinimalLine = cfg.preset === 'minimal-line';
  const isCinematicDock = cfg.preset === 'cinematic-dock';

  const containerStyle: React.CSSProperties = {
    borderRadius: cornerRadiusCss,
    height: `${cfg.heightPx}px`,
    ...(embedded && !previewMode
      ? { width: '100%' }
      : { width: `${cfg.widthPct}%`, maxWidth: '100%' }),
    background: isTransparentFloat
      ? 'transparent'
      : isMinimalLine
        ? `rgba(10, 12, 18, ${Math.min(0.68, surfaceAlpha * 0.72)})`
        : isCinematicDock
          ? `linear-gradient(180deg, rgba(255,255,255,${(sheenAlpha * 0.45).toFixed(3)}) 0%, rgba(12, 14, 20, ${surfaceAlpha.toFixed(3)}) 24%, rgba(6, 7, 12, ${Math.min(0.97, surfaceAlpha + 0.08).toFixed(3)}) 100%)`
          : `linear-gradient(180deg, rgba(255,255,255,${(sheenAlpha * 0.6).toFixed(3)}) 0%, rgba(16, 18, 26, ${surfaceAlpha.toFixed(3)}) 32%, rgba(8, 10, 16, ${Math.min(0.96, surfaceAlpha + 0.08).toFixed(3)}) 100%)`,
    backdropFilter: blurPx > 0 ? `blur(${blurPx}px) saturate(145%)` : undefined,
    WebkitBackdropFilter:
      blurPx > 0 ? `blur(${blurPx}px) saturate(145%)` : undefined,
    border: isTransparentFloat
      ? '1px solid transparent'
      : isMinimalLine
        ? '1px solid rgba(255, 255, 255, 0.14)'
        : isCinematicDock
          ? '1px solid rgba(255, 255, 255, 0.12)'
          : '1px solid rgba(255, 255, 255, 0.15)',
    boxShadow: isTransparentFloat
      ? 'none'
      : [
          `inset 0 1px 0 rgba(255, 255, 255, ${sheenAlpha.toFixed(3)})`,
          shadowAlpha > 0.02
            ? `0 ${Math.round(10 + shadowAlpha * 20)}px ${Math.round(24 + shadowAlpha * 34)}px -10px rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`
            : '',
          glowAlpha > 0.02
            ? `0 0 ${Math.round(18 + glowAlpha * 28)}px -10px rgba(${rgb.glow}, ${glowAlpha.toFixed(3)})`
            : '',
        ]
          .filter(Boolean)
          .join(', '),
    textShadow: isTransparentFloat
      ? '0 2px 10px rgba(0, 0, 0, 0.88)'
      : undefined,
  };

  const playBtnRadius =
    cfg.cornerRadius >= 100
      ? 'rounded-full'
      : cfg.cornerRadius <= 6
        ? 'rounded-md'
        : 'rounded-xl';

  const playButtonStyle: React.CSSProperties = isTransparentFloat
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.14)',
        border: '1px solid rgba(255, 255, 255, 0.28)',
        color: '#ffffff',
        boxShadow:
          glowAlpha > 0.05
            ? `0 0 18px rgba(${rgb.glow}, ${(glowAlpha * 0.65).toFixed(2)})`
            : undefined,
      }
    : cfg.buttonStyle === 'outlined'
      ? {
          backgroundColor: 'transparent',
          border: `1.5px solid rgb(${rgb.accent})`,
          color: '#ffffff',
          boxShadow:
            glowAlpha > 0.05
              ? `0 0 16px rgba(${rgb.glow}, ${(glowAlpha * 0.7).toFixed(2)})`
              : undefined,
        }
      : cfg.buttonStyle === 'solid'
        ? {
            backgroundColor: `rgb(${rgb.accent})`,
            color: '#090a0f',
            boxShadow: `0 6px 20px rgba(${rgb.glow}, ${(0.25 + glowAlpha * 0.65).toFixed(2)})`,
          }
        : {
            backgroundColor: `rgb(${rgb.primary})`,
            color: '#ffffff',
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.4), 0 6px 20px rgba(${rgb.glow}, ${(0.25 + glowAlpha * 0.7).toFixed(2)})`,
          };

  const transportWellClass = isTransparentFloat
    ? 'bg-transparent border border-transparent hover:bg-white/[0.04]'
    : cfg.buttonStyle === 'outlined'
      ? 'border border-white/15 bg-black/15'
      : cfg.buttonStyle === 'solid'
        ? 'bg-white/[0.08] border border-white/12'
        : 'vybe-transport-well';

  const iconBtnStyleClass =
    cfg.buttonStyle === 'outlined'
      ? 'border border-transparent hover:border-white/25 hover:bg-white/[0.06]'
      : cfg.buttonStyle === 'solid'
        ? 'hover:bg-white/18'
        : 'hover:bg-white/12';

  const displayTitle =
    currentTrack?.title ||
    (previewMode ? 'Midnight Horizon' : t('player.readyToPlay'));

  return (
    <div
      data-testid="playback-controls-capsule"
      data-bar-preset={cfg.preset}
      style={containerStyle}
      className={`relative flex flex-nowrap items-center justify-between overflow-visible transition-[border-radius,height,background,box-shadow] duration-200 ${spacingClasses} ${
        isTransparentFloat ? 'hover:bg-white/[0.03]' : ''
      } ${cfg.density === 'expanded' ? 'py-2' : 'py-1'}`}
    >
      {/* Integrated hairline progress strip along top border when selected */}
      {cfg.progressStyle === 'integrated' && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 h-[2px] bg-white/10 pointer-events-none"
        >
          <div
            className="h-full transition-[width] duration-100"
            style={{
              width: `${progressPct}%`,
              background: `linear-gradient(90deg, rgba(${rgb.primary}, 0.9), rgb(${rgb.accent}))`,
              boxShadow:
                glowAlpha > 0.05
                  ? `0 0 10px rgba(${rgb.glow}, ${glowAlpha.toFixed(2)})`
                  : undefined,
            }}
          />
        </div>
      )}

      {/* Left: Artwork, Track Info, Favorite & Playlist */}
      <div
        className={`flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial ${
          cfg.density === 'expanded' ? 'md:w-[270px]' : 'md:w-[240px]'
        }`}
      >
        {currentTrack || previewMode ? (
          <>
            <button
              type="button"
              onClick={openAlbumOrDetails}
              style={{ borderRadius: thumbRadiusCss }}
              className={`${thumbSizeClass} overflow-hidden shrink-0 ring-1 ring-white/25 hover:scale-105 transition-transform shadow-md bg-white/10 flex items-center justify-center`}
              aria-label={`Open ${displayTitle}`}
            >
              {currentTrack?.artwork ? (
                <ArtworkImage
                  src={currentTrack.artwork}
                  alt={`${currentTrack.albumTitle} artwork`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-4 h-4 text-zinc-300" />
              )}
            </button>

            <div
              className={`min-w-0 flex-1 flex flex-col ${
                cfg.infoAlign === 'center'
                  ? 'items-center text-center'
                  : 'items-start text-left'
              }`}
            >
              <button
                type="button"
                onClick={openAlbumOrDetails}
                className={`block ${titleFontClass} text-white truncate hover:underline underline-offset-2 max-w-full`}
              >
                {displayTitle}
              </button>
              <button
                type="button"
                onClick={openArtist}
                className={`block ${subtitleFontClass} text-zinc-300/80 truncate hover:text-white transition-colors max-w-full`}
              >
                {artistDisplay}
                {cfg.density === 'expanded' && currentTrack?.albumTitle
                  ? ` · ${currentTrack.albumTitle}`
                  : ''}
              </button>
            </div>

            {currentTrack && (
              <>
              <button
                type="button"
                onClick={() =>
                  toggleFavoriteTrack(currentTrack.id, currentTrack)
                }
                aria-label={
                  liked ? t('common.removeFavorite') : t('common.favorite')
                }
                className={`p-1.5 rounded-full transition-all shrink-0 hover:-translate-y-0.5 ${
                  liked
                    ? 'text-rose-400 hover:bg-white/10'
                    : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                />
              </button>

              <AddToPlaylistButton
                trackId={currentTrack.id}
                trackObj={currentTrack}
                compact
              />
            </>
          )}
        </>
        ) : (
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className={`flex items-center gap-2 sm:gap-2.5 min-w-0 group ${
              cfg.infoAlign === 'center' ? 'text-center' : 'text-left'
            }`}
          >
            <div
              style={{ borderRadius: thumbRadiusCss }}
              className={`${thumbSizeClass} bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-zinc-300 group-hover:text-white transition-colors`}
            >
              <Disc3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className={`${titleFontClass} text-zinc-200 group-hover:text-white truncate`}>
                {t('player.readyToPlay')}
              </p>
              <p className={`${subtitleFontClass} text-zinc-400 truncate hidden sm:block`}>
                {t('player.selectTrackHint')}
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Center: Sculpted Transport Well */}
      <div
        className={`${transportWellClass} ${playBtnRadius} px-1.5 sm:px-2.5 py-1 flex items-center shrink-0 ${
          cfg.spacing === 'spacious'
            ? 'gap-1 sm:gap-3'
            : cfg.spacing === 'compact'
              ? 'gap-0.5 sm:gap-1.5'
              : 'gap-0.5 sm:gap-2.5'
        }`}
      >
        <button
          type="button"
          onClick={toggleShuffle}
          aria-label={shuffle ? t('player.shuffleOn') : t('player.shuffleOff')}
          title={shuffle ? t('player.shuffleOn') : t('player.shuffleOff')}
          aria-pressed={shuffle}
          className={`hidden sm:inline-flex p-1.5 rounded-full transition-all hover:-translate-y-0.5 ${
            shuffle
              ? 'bg-white/14'
              : `text-zinc-300/75 hover:text-white ${iconBtnStyleClass}`
          }`}
          style={shuffle ? { color: `rgb(${rgb.accent})` } : undefined}
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={prevTrack}
          disabled={!canPlayOrControl && !previewMode}
          aria-label={t('player.previous')}
          title={t('player.previous')}
          className={`p-1 sm:p-1.5 rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none ${iconBtnStyleClass}`}
        >
          <SkipBack className="w-4 h-4 fill-current" />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          disabled={!canPlayOrControl && !previewMode}
          aria-label={isPlaying ? t('common.pause') : t('common.play')}
          className={`${
            cfg.density === 'expanded' ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-8 h-8 sm:w-9 sm:h-9'
          } ${playBtnRadius} flex items-center justify-center transition-transform active:scale-95 hover:scale-105 disabled:opacity-40 disabled:pointer-events-none`}
          style={playButtonStyle}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={nextTrack}
          disabled={!canPlayOrControl && !previewMode}
          aria-label={t('player.next')}
          title={t('player.next')}
          className={`p-1 sm:p-1.5 rounded-full text-zinc-100 transition-all hover:-translate-y-0.5 disabled:opacity-35 disabled:pointer-events-none ${iconBtnStyleClass}`}
        >
          <SkipForward className="w-4 h-4 fill-current" />
        </button>

        <button
          type="button"
          onClick={cycleRepeat}
          aria-label={
            repeat === 'one'
              ? t('player.repeatOne')
              : repeat === 'all'
                ? t('player.repeatAll')
                : t('player.repeatOff')
          }
          title={
            repeat === 'one'
              ? t('player.repeatOne')
              : repeat === 'all'
                ? t('player.repeatAll')
                : t('player.repeatOff')
          }
          className={`hidden sm:inline-flex p-1.5 rounded-full transition-all hover:-translate-y-0.5 ${
            repeat !== 'off'
              ? 'bg-white/14'
              : `text-zinc-300/75 hover:text-white ${iconBtnStyleClass}`
          }`}
          style={repeat !== 'off' ? { color: `rgb(${rgb.accent})` } : undefined}
        >
          {repeat === 'one' ? (
            <Repeat1 className="w-3.5 h-3.5" />
          ) : (
            <Repeat className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Right: Mode Selector, Lyrics, Local Video Bg, Queue, Volume */}
      <div
        className={`flex items-center shrink-0 ${
          cfg.spacing === 'spacious' ? 'gap-1 sm:gap-2.5' : 'gap-1 sm:gap-2'
        }`}
      >
        <div
          role="group"
          aria-label={t('player.visualModeHeading')}
          className={`hidden sm:flex items-center p-0.5 rounded-full ${
            isTransparentFloat
              ? 'bg-transparent border border-transparent'
              : 'bg-white/[0.07] border border-white/[0.08]'
          }`}
        >
          {VISUAL_MODES.map((mode) => {
            const active = settings.visualMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setVisualMode(mode.id)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? isTransparentFloat
                      ? 'bg-white/15 text-white border border-white/20'
                      : 'bg-white/20 text-white shadow-sm'
                    : 'text-zinc-300/75 hover:text-white'
                }`}
              >
                {t(mode.labelKey)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            setVisualMode(
              settings.visualMode === 'normal' ? 'canvas-lyrics' : 'normal'
            )
          }
          aria-label={t('player.toggleLyrics')}
          title={t('player.toggleLyrics')}
          className={`p-1.5 rounded-full transition-colors shrink-0 ${
            settings.visualMode !== 'normal'
              ? 'bg-white/20 text-white'
              : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          <Mic2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={!hasLocalVideo}
          onClick={() => {
            if (!hasLocalVideo) return;
            setBackgroundMode(
              settings.backgroundMode === 'video' ? 'visualizer' : 'video'
            );
          }}
          aria-label={
            !hasLocalVideo
              ? t('bg.visualizer')
              : settings.backgroundMode === 'video'
                ? t('bg.visualizer')
                : t('bg.video')
          }
          title={
            !hasLocalVideo
              ? t('bg.visualizer')
              : settings.backgroundMode === 'video'
                ? t('bg.visualizer')
                : t('bg.video')
          }
          className={`relative p-1.5 rounded-full transition-colors shrink-0 hidden md:flex ${
            !hasLocalVideo
              ? 'opacity-30 cursor-not-allowed text-zinc-400'
              : settings.backgroundMode === 'video'
                ? 'bg-white/20 text-white'
                : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          {settings.backgroundMode === 'video' && hasLocalVideo ? (
            <Sparkles className="w-3.5 h-3.5" />
          ) : (
            <Film className="w-3.5 h-3.5" />
          )}
        </button>

        {spotifyStatus?.authenticated && !previewMode && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !connectOpen;
                setMobileVolumeOpen(false);
                setConnectOpen(next);
                if (next) void refreshSpotifyDevices();
              }}
              aria-label={t('player.connectDevices')}
              aria-expanded={connectOpen}
              title={t('player.connectDevices')}
              className={`flex p-1.5 rounded-full transition-colors shrink-0 ${
                connectOpen
                  ? 'bg-white/20 text-white'
                  : !spotifyCompatibility.drmSupported
                    ? 'text-amber-300 hover:bg-white/10'
                    : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <MonitorSpeaker className="w-3.5 h-3.5" />
            </button>

            {connectOpen && (
              <div
                role="dialog"
                aria-label={t('player.connectDevices')}
                className="absolute bottom-full right-0 mb-3 w-72 max-w-[calc(100vw-24px)] rounded-2xl vybe-glass-floating border border-white/15 p-3 shadow-2xl z-50 space-y-2.5 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {t('player.connectDevices')}
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshSpotifyDevices()}
                    disabled={spotifyDevicesLoading}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] bg-white/10 hover:bg-white/20 text-zinc-200"
                  >
                    <RefreshCw
                      className={`w-2.5 h-2.5 ${
                        spotifyDevicesLoading ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{t('common.refresh')}</span>
                  </button>
                </div>

                {!spotifyCompatibility.drmSupported && (
                  <p className="text-[11px] text-amber-200/90 leading-snug">
                    {t('settings.drmFallbackDesc', {
                      browser: spotifyCompatibility.browserName,
                    })}
                  </p>
                )}

                {spotifyDevices.length === 0 ? (
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    {t('player.noDevicesFound')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto vybe-scroll">
                    {spotifyDevices.map((dev) => (
                      <button
                        key={dev.id}
                        type="button"
                        disabled={dev.isRestricted}
                        onClick={() => {
                          setSelectedConnectDeviceId(dev.id);
                          if (currentTrack?.spotifyUri) {
                            void playOnConnectDevice(currentTrack, dev.id);
                          } else {
                            void transferToConnectDevice(dev.id, true);
                          }
                          setConnectOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                          dev.isActive || selectedConnectDeviceId === dev.id
                            ? 'bg-emerald-500/20 text-white border border-emerald-400/35'
                            : 'bg-white/[0.06] hover:bg-white/12 text-zinc-200'
                        }`}
                      >
                        <div className="min-w-0 text-left">
                          <p className="font-medium truncate">{dev.name}</p>
                          <p className="text-[10px] text-zinc-400">
                            {dev.type}
                            {dev.isActive ? ` · ${t('player.deviceActive')}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold text-emerald-300 shrink-0">
                          {currentTrack?.spotifyUri
                            ? t('player.playHere')
                            : t('player.useDevice')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <a
                  href={currentTrack?.externalUrl || 'https://open.spotify.com/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 w-full px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  <span>{t('common.openInSpotify')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsQueueOpen(!isQueueOpen)}
          aria-label={t('player.toggleQueue')}
          aria-pressed={isQueueOpen}
          title={t('player.toggleQueue')}
          className={`flex p-1.5 rounded-full transition-colors shrink-0 ${
            isQueueOpen && settings.visualMode !== 'lyrics-only'
              ? 'bg-white/20 text-white'
              : 'text-zinc-300/80 hover:text-white hover:bg-white/10'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" />
        </button>

        {/* Mobile Volume Popover (< sm) */}
        <div className="relative flex sm:hidden items-center">
          <button
            type="button"
            onClick={() => {
              setConnectOpen(false);
              setMobileVolumeOpen((v) => !v);
            }}
            aria-label={t('player.volume')}
            aria-expanded={mobileVolumeOpen}
            className={`p-1.5 rounded-full transition-colors shrink-0 ${
              mobileVolumeOpen
                ? 'bg-white/20 text-white'
                : 'text-zinc-200/85 hover:text-white hover:bg-white/10'
            }`}
          >
            {isMuted || activeVol === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          {mobileVolumeOpen && (
            <div
              role="dialog"
              aria-label={t('player.volume')}
              className="absolute bottom-full right-0 mb-3 w-52 rounded-2xl vybe-glass-floating border border-white/15 px-3 py-2.5 shadow-2xl z-50 flex items-center gap-2.5"
            >
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? t('player.unmute') : t('player.mute')}
                className="p-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/10 shrink-0"
              >
                {isMuted || activeVol === 0 ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={activeVol}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label={t('player.volume')}
                className="flex-1 accent-white"
              />
              <span className="text-[11px] font-mono-tabular text-zinc-200 w-8 text-right shrink-0">
                {Math.round(activeVol * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Desktop Inline Mute + Volume Slider (>= sm) */}
        <div className="hidden sm:flex items-center gap-1.5 pl-0.5">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? t('player.unmute') : t('player.mute')}
            className="p-1.5 rounded-full text-zinc-200/85 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            {isMuted || activeVol === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <div className="relative w-16 h-4 flex items-center">
            <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-white/90"
                style={{ width: `${Math.round(activeVol * 100)}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={activeVol}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label={t('player.volume')}
              className="vybe-slider absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus:opacity-100"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlaybackBar() {
  return (
    <footer className="w-full px-4 sm:px-6 pb-4 pt-1 flex flex-col items-center gap-2 z-30">
      <PlaybackProgressBar />
      <PlaybackControlsCapsule />
    </footer>
  );
}
