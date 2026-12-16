import {
  AlertCircle,
  Disc3,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Square,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { useQuickPreview } from '../context/QuickPreviewContext';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import type { Track } from '../types/music';
import {
  extractArtworkShareSuggestions,
  rgbToHex,
} from '../utils/artworkPalette';
import { formatPreviewCountdownSec } from '../utils/quickPreviewLogic';
import { ArtworkImage } from './ArtworkImage';

interface QuickPreviewButtonProps {
  previewKey: string;
  track: Track;
  size?: 'xs' | 'sm';
  className?: string;
}

export function QuickPreviewButton({
  previewKey,
  track,
  size = 'sm',
  className = '',
}: QuickPreviewButtonProps) {
  const { isRowActive, isRowPlaying, status, togglePreview, closePreview } =
    useQuickPreview();
  const { t } = useTranslation();

  const active = isRowActive(previewKey);
  const playing = isRowPlaying(previewKey);
  const loading = active && status === 'loading';
  const isActiveStoppable = active && status !== 'idle';

  const label = isActiveStoppable
    ? t('quickPreview.close')
    : t('quickPreview.play');

  const sizeClass =
    size === 'xs'
      ? 'min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] rounded-lg'
      : 'min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] rounded-xl';

  return (
    <button
      type="button"
      data-testid="quick-preview-toggle"
      data-preview-key={previewKey}
      aria-label={`${label}: ${track.title}`}
      aria-pressed={active && status !== 'idle'}
      title={label}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (isActiveStoppable) {
          closePreview(true);
        } else {
          togglePreview(previewKey, track);
        }
      }}
      className={`${sizeClass} inline-flex items-center justify-center shrink-0 border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
        active && status !== 'idle' && status !== 'unavailable' && status !== 'error'
          ? 'bg-white text-zinc-950 border-white shadow-[0_0_14px_rgba(255,255,255,0.28)]'
          : 'bg-white/[0.06] hover:bg-white/[0.15] border-white/10 text-zinc-200 hover:text-white'
      } ${className}`}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : playing ? (
        <Square className="w-3 h-3 fill-current" />
      ) : (
        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
      )}
    </button>
  );
}

interface QuickPreviewPanelProps {
  previewKey: string;
  track: Track;
  className?: string;
}

export function QuickPreviewPanel({
  previewKey,
  track,
  className = '',
}: QuickPreviewPanelProps) {
  const {
    isRowExpanded,
    activeTrack,
    matchedLocalTrack,
    playingSourceTrack,
    status,
    capability,
    limitationCode,
    isBuffering,
    startReason,
    positionSec,
    windowDurationMs,
    remainingMs,
    errorMessage,
    togglePreview,
    playMatchedLocalTrack,
    closePreview,
    seekPreview,
    setSeekingVisual,
  } = useQuickPreview();
  const { activePalette, settings } = useVybe();
  const { t } = useTranslation();

  const expanded = isRowExpanded(previewKey);
  const displayTrack = (expanded && (playingSourceTrack || activeTrack)) || track;

  const [accentColor, setAccentColor] = useState<string>(() =>
    rgbToHex(activePalette.accent || activePalette.primary)
  );
  const [secondaryColor, setSecondaryColor] = useState<string>(() =>
    rgbToHex(activePalette.primary)
  );

  // Touch-scroll safety state so vertical swiping on mobile does not accidentally trigger seeks
  const touchGestureRef = useRef<{
    pointerType: string;
    startX: number;
    startY: number;
    confirmedHorizontal: boolean;
    cancelledByScroll: boolean;
  } | null>(null);

  // Resolve artwork-adaptive subtle accent lazily when this row expands
  useEffect(() => {
    if (!expanded) return;
    setAccentColor(rgbToHex(activePalette.accent || activePalette.primary));
    setSecondaryColor(rgbToHex(activePalette.primary));
    if (!displayTrack.artwork) return;

    let cancelled = false;
    void extractArtworkShareSuggestions(displayTrack.artwork, activePalette).then(
      (options) => {
        if (cancelled || !options.length) return;
        const picked =
          options.find((o) => o.kind === 'dominant') ?? options[0];
        if (picked?.accentHex) setAccentColor(picked.accentHex);
        if (picked?.primaryHex) setSecondaryColor(picked.primaryHex);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [expanded, displayTrack.artwork, activePalette]);

  const reasonLabel = useMemo(() => {
    switch (startReason) {
      case 'official-highlight':
        return t('quickPreview.sourceHighlight');
      case 'midpoint':
        return t('quickPreview.sourceMidpoint');
      case 'full-track-start':
        return t('quickPreview.sourceFullTrack');
      case 'short-track-start':
      case 'user-start':
        return t('quickPreview.sourceStart');
      default:
        return '';
    }
  }, [startReason, t]);

  const sourceLabel = useMemo(() => {
    switch (capability?.sourceKind) {
      case 'local-audio':
        return t('quickPreview.sourceLocal');
      case 'spotify-preview':
        return t('quickPreview.sourceFixedClip');
      default:
        return '';
    }
  }, [capability?.sourceKind, t]);

  const honestUnavailableMessage = useMemo(() => {
    if (status === 'error' && errorMessage) return errorMessage;
    if (limitationCode === 'spotify-free-tier') {
      return t('quickPreview.unavailableReasonSpotifyFree');
    }
    if (
      limitationCode === 'spotify-single-session' ||
      limitationCode === 'spotify-no-preview-clip' ||
      displayTrack.sourceType === 'spotify' ||
      Boolean(displayTrack.spotifyId)
    ) {
      return t('quickPreview.unavailableReasonSpotify');
    }
    return t('quickPreview.unavailableReasonExternal');
  }, [
    displayTrack.sourceType,
    displayTrack.spotifyId,
    errorMessage,
    limitationCode,
    status,
    t,
  ]);

  if (!expanded) return null;

  const isPlaying = status === 'playing';
  const isLoading = status === 'loading';
  const isUnavailable = status === 'unavailable' || status === 'error';
  const canSeek = Boolean(capability?.supportsSeekInClip) && !isLoading && !isUnavailable;

  const seekMaxSec = capability?.supportsFullSeek
    ? Math.max(1, Math.floor(capability.trackDurationSec || displayTrack.duration || 0))
    : Math.max(1, Math.floor(capability?.clipDurationSec || 30));

  const clampedPos = Math.max(0, Math.min(seekMaxSec, positionSec));
  const progressRatio = seekMaxSec > 0 ? Math.min(1, clampedPos / seekMaxSec) : 0;

  const handleSliderPointerDown = (e: PointerEvent<HTMLInputElement>) => {
    if (!canSeek) return;
    if (e.pointerType === 'touch') {
      touchGestureRef.current = {
        pointerType: 'touch',
        startX: e.clientX,
        startY: e.clientY,
        confirmedHorizontal: false,
        cancelledByScroll: false,
      };
    } else {
      touchGestureRef.current = {
        pointerType: e.pointerType || 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        confirmedHorizontal: true,
        cancelledByScroll: false,
      };
      setSeekingVisual(true, clampedPos);
    }
  };

  const handleSliderPointerMove = (e: PointerEvent<HTMLInputElement>) => {
    const g = touchGestureRef.current;
    if (!g || g.pointerType !== 'touch' || g.cancelledByScroll) return;
    const dx = Math.abs(e.clientX - g.startX);
    const dy = Math.abs(e.clientY - g.startY);
    if (!g.confirmedHorizontal) {
      if (dy > 8 && dy > dx) {
        g.cancelledByScroll = true;
        setSeekingVisual(false);
        return;
      }
      if (dx >= 6 && dx >= dy) {
        g.confirmedHorizontal = true;
        setSeekingVisual(true, clampedPos);
      }
    }
  };

  const handleSliderChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (!canSeek) return;
    if (touchGestureRef.current?.cancelledByScroll) return;
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    setSeekingVisual(true, val);
  };

  const commitSlider = (val: number) => {
    const g = touchGestureRef.current;
    touchGestureRef.current = null;
    if (!canSeek || g?.cancelledByScroll) {
      setSeekingVisual(false);
      return;
    }
    if (!Number.isFinite(val)) return;
    seekPreview(val);
  };

  const handleSliderKeyUp = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!canSeek) return;
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown'
    ) {
      seekPreview(Number(e.currentTarget.value));
    }
  };

  const badgeText = isLoading
    ? t('quickPreview.loading')
    : isUnavailable
      ? status === 'error'
        ? t('quickPreview.error')
        : t('quickPreview.unavailable')
      : isBuffering
        ? [sourceLabel, t('quickPreview.buffering')].filter(Boolean).join(' · ')
        : [sourceLabel, reasonLabel].filter(Boolean).join(' · ');

  const canOfferOwnedMp3 =
    Boolean(matchedLocalTrack?.audioUrl) &&
    (isUnavailable || Boolean(capability?.isFixedExcerpt));

  return (
    <div
      data-testid="quick-preview-panel"
      data-preview-key={previewKey}
      onClick={(e) => e.stopPropagation()}
      style={{
        background: `linear-gradient(125deg, ${secondaryColor}2a 0%, rgba(16,18,28,0.88) 55%, ${accentColor}1e 100%)`,
        borderColor: `${accentColor}45`,
        boxShadow: `0 10px 28px -12px ${accentColor}55`,
      }}
      className={`mt-2 w-full max-w-full overflow-hidden rounded-2xl border px-3 py-2.5 backdrop-blur-md transition-all duration-200 ${className}`}
    >
      <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
        {/* Track Artwork */}
        <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-md">
          <ArtworkImage
            src={displayTrack.artwork}
            alt={displayTrack.albumTitle || displayTrack.title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Top Metadata, Source Pill & Playback Controls */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2 min-w-0">
                {!isUnavailable && (
                  <span
                    aria-hidden="true"
                    className="inline-flex items-end gap-[2px] h-3 shrink-0"
                  >
                    {[0.55, 1, 0.72].map((h, i) => (
                      <span
                        key={i}
                        style={{
                          backgroundColor: accentColor,
                          height: `${Math.round(h * 100)}%`,
                          animation:
                            isPlaying && !settings.reducedMotion
                              ? `vybe-qp-bar ${0.7 + i * 0.14}s ease-in-out ${i * 0.12}s infinite alternate`
                              : 'none',
                          opacity: isPlaying ? 0.95 : 0.4,
                        }}
                        className="w-[2.5px] rounded-full origin-bottom transition-opacity"
                      />
                    ))}
                  </span>
                )}
                <p className="text-xs font-semibold text-white truncate">
                  {displayTrack.title}
                </p>
              </div>
              <p className="text-[11px] text-zinc-300/85 truncate">
                {displayTrack.artistName}
                {badgeText ? ` · ${badgeText}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isUnavailable && !isLoading && windowDurationMs > 0 && (
                <span
                  data-testid="quick-preview-countdown"
                  style={{ color: accentColor }}
                  className="text-[11px] font-semibold font-mono-tabular px-1.5 py-0.5 rounded-md bg-black/35 border border-white/10"
                >
                  {formatPreviewCountdownSec(remainingMs)}
                </span>
              )}

              {!isUnavailable && !isLoading && windowDurationMs === 0 && (
                <span
                  data-testid="quick-preview-countdown"
                  style={{ color: accentColor }}
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-black/35 border border-white/10"
                >
                  {t('quickPreview.durationFull')}
                </span>
              )}

              {!isUnavailable && !isLoading && (
                <button
                  type="button"
                  onClick={() => togglePreview(previewKey, displayTrack)}
                  aria-label={
                    isPlaying
                      ? t('quickPreview.pause')
                      : t('quickPreview.resume')
                  }
                  className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center transition-colors"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                data-testid="quick-preview-close"
                onClick={() => closePreview(true)}
                aria-label={t('quickPreview.close')}
                title={t('quickPreview.close')}
                className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white inline-flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Seekable Progress Bar (only rendered interactive when real seek is supported) or Honest Explanation */}
          {isUnavailable ? (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-start gap-1.5 text-[11px] text-zinc-300 leading-relaxed">
                <AlertCircle className="w-3.5 h-3.5 text-amber-300/90 shrink-0 mt-0.5" />
                <p className="min-w-0 break-words">{honestUnavailableMessage}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canOfferOwnedMp3 && matchedLocalTrack && (
                  <button
                    type="button"
                    data-testid="quick-preview-play-matched-local"
                    onClick={() => playMatchedLocalTrack()}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Disc3 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('quickPreview.playMatchedLocalBtn')}</span>
                  </button>
                )}

                {displayTrack.externalUrl && (
                  <a
                    href={displayTrack.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-100 hover:text-white transition-colors"
                  >
                    <span>{t('quickPreview.openInSpotify')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span
                  data-testid="quick-preview-position"
                  className="text-[10px] text-zinc-300 font-mono-tabular min-w-[32px]"
                >
                  {formatTime(Math.floor(clampedPos))}
                </span>

                <div className="relative flex-1 flex items-center h-6 touch-pan-y">
                  <div className="w-full h-1.5 rounded-full bg-white/14 overflow-hidden pointer-events-none">
                    <div
                      style={{
                        width: `${Math.round(progressRatio * 1000) / 10}%`,
                        backgroundColor: accentColor,
                      }}
                      className="h-full rounded-full transition-[width] duration-75"
                    />
                  </div>
                  {canSeek && (
                    <input
                      type="range"
                      data-testid="quick-preview-seek"
                      aria-label={t('quickPreview.seekAria')}
                      min={0}
                      max={seekMaxSec}
                      step={1}
                      disabled={isLoading || !capability?.supportsSeekInClip}
                      value={Math.round(clampedPos)}
                      onPointerDown={handleSliderPointerDown}
                      onPointerMove={handleSliderPointerMove}
                      onChange={handleSliderChange}
                      onPointerUp={(e) => commitSlider(Number(e.currentTarget.value))}
                      onPointerCancel={() => {
                        touchGestureRef.current = null;
                        setSeekingVisual(false);
                      }}
                      onKeyUp={handleSliderKeyUp}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default touch-pan-y"
                    />
                  )}
                </div>

                <span
                  data-testid="quick-preview-duration"
                  className="text-[10px] text-zinc-400 font-mono-tabular min-w-[32px] text-right"
                >
                  {formatTime(seekMaxSec)}
                </span>
              </div>

              {capability?.isFixedExcerpt && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] text-zinc-400 leading-snug break-words flex-1 min-w-0">
                    {t('quickPreview.sourceFixedNote')}
                  </p>
                  {canOfferOwnedMp3 && matchedLocalTrack && (
                    <button
                      type="button"
                      data-testid="quick-preview-play-matched-local"
                      onClick={() => playMatchedLocalTrack()}
                      className="min-h-[26px] px-2 py-0.5 rounded-md bg-white/[0.12] hover:bg-white/[0.22] border border-white/15 text-[10px] font-semibold text-white inline-flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <Disc3 className="w-3 h-3 shrink-0" />
                      <span>{t('quickPreview.playMatchedLocalBtn')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
