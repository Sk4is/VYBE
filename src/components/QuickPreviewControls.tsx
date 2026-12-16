import {
  AlertCircle,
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
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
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
    status,
    capability,
    startReason,
    positionSec,
    windowDurationMs,
    remainingMs,
    errorMessage,
    togglePreview,
    closePreview,
    seekPreview,
    setSeekingVisual,
  } = useQuickPreview();
  const { activePalette, settings } = useVybe();
  const { t } = useTranslation();

  const expanded = isRowExpanded(previewKey);
  const displayTrack = (expanded && activeTrack) || track;

  const [accentColor, setAccentColor] = useState<string>(() =>
    rgbToHex(activePalette.accent || activePalette.primary)
  );
  const [secondaryColor, setSecondaryColor] = useState<string>(() =>
    rgbToHex(activePalette.primary)
  );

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

  if (!expanded) return null;

  const isPlaying = status === 'playing';
  const isLoading = status === 'loading';
  const isUnavailable = status === 'unavailable' || status === 'error';

  const seekMaxSec = capability?.supportsFullSeek
    ? Math.max(1, Math.floor(capability.trackDurationSec || displayTrack.duration || 0))
    : Math.max(1, Math.floor(capability?.clipDurationSec || 30));

  const clampedPos = Math.max(0, Math.min(seekMaxSec, positionSec));
  const progressRatio = seekMaxSec > 0 ? Math.min(1, clampedPos / seekMaxSec) : 0;

  const handleSliderChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    setSeekingVisual(true, val);
  };

  const commitSlider = (val: number) => {
    if (!Number.isFinite(val)) return;
    seekPreview(val);
  };

  const handleSliderKeyUp = (e: KeyboardEvent<HTMLInputElement>) => {
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown'
    ) {
      commitSlider(Number(e.currentTarget.value));
    }
  };

  const badgeText = isLoading
    ? t('quickPreview.loading')
    : isUnavailable
      ? errorMessage ||
        (status === 'error'
          ? t('quickPreview.error')
          : t('quickPreview.unavailable'))
      : [sourceLabel, reasonLabel].filter(Boolean).join(' · ');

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
      className={`mt-1.5 rounded-2xl border px-3 py-2.5 backdrop-blur-md transition-all duration-200 ${className}`}
    >
      <div className="flex items-start gap-3">
        {/* Preview Track Artwork */}
        <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-md">
          <ArtworkImage
            src={displayTrack.artwork}
            alt={displayTrack.albumTitle || displayTrack.title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Top Metadata, Source Pill & Controls Row */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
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

          {/* Interactive Seek / Progress Bar (Source-Capability Aware) or Honest Unavailable UI */}
          {isUnavailable ? (
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-zinc-300">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-amber-300/90 shrink-0" />
                <span className="truncate">
                  {displayTrack.sourceType === 'spotify' || displayTrack.spotifyId
                    ? t('quickPreview.unavailableReasonSpotify')
                    : t('quickPreview.unavailable')}
                </span>
              </span>
              {displayTrack.externalUrl && (
                <a
                  href={displayTrack.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-100 hover:text-white underline underline-offset-2 shrink-0"
                >
                  <span>Spotify</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  data-testid="quick-preview-position"
                  className="text-[10px] text-zinc-300 font-mono-tabular min-w-[32px]"
                >
                  {formatTime(Math.floor(clampedPos))}
                </span>

                <div className="relative flex-1 flex items-center h-5">
                  <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden pointer-events-none">
                    <div
                      style={{
                        width: `${Math.round(progressRatio * 1000) / 10}%`,
                        backgroundColor: accentColor,
                      }}
                      className="h-full rounded-full transition-[width] duration-75"
                    />
                  </div>
                  <input
                    type="range"
                    data-testid="quick-preview-seek"
                    aria-label={t('quickPreview.seekAria')}
                    min={0}
                    max={seekMaxSec}
                    step={1}
                    disabled={isLoading || !capability?.supportsSeekInClip}
                    value={Math.round(clampedPos)}
                    onPointerDown={() => setSeekingVisual(true, clampedPos)}
                    onTouchStart={() => setSeekingVisual(true, clampedPos)}
                    onChange={handleSliderChange}
                    onPointerUp={(e) => commitSlider(Number(e.currentTarget.value))}
                    onTouchEnd={(e) => commitSlider(Number(e.currentTarget.value))}
                    onKeyUp={handleSliderKeyUp}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
                  />
                </div>

                <span
                  data-testid="quick-preview-duration"
                  className="text-[10px] text-zinc-400 font-mono-tabular min-w-[32px] text-right"
                >
                  {formatTime(seekMaxSec)}
                </span>
              </div>

              {capability?.isFixedExcerpt && (
                <p className="text-[10px] text-zinc-400 leading-tight">
                  {t('quickPreview.sourceFixedNote')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
