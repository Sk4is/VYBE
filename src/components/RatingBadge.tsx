import { Star } from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import type { Track } from '../types/music';
import {
  formatSongScoreFromTenths,
  getRatingCategoryForTenths,
  getRatingCategoryLabel,
} from '../utils/rankingsLogic';
import { getRatingColorSpecFromTenths } from '../utils/ratingColors';

interface RatingBadgeProps {
  track: Track;
  showWhenUnrated?: boolean;
  compact?: boolean;
  albumContext?: {
    albumId?: string;
    spotifyAlbumId?: string;
    title?: string;
    artistId?: string;
    artistName?: string;
    artwork?: string;
    releaseDate?: string;
    totalTracks?: number;
    trackKeys?: string[];
  };
  className?: string;
}

export function RatingBadge({
  track,
  showWhenUnrated = false,
  compact = false,
  albumContext,
  className = '',
}: RatingBadgeProps) {
  const { getTrackRating, openRatingModal } = useVybe();
  const { t, language } = useTranslation();

  if (track.sourceType === 'podcast') return null;

  const existing = getTrackRating(track);

  if (!existing && !showWhenUnrated) return null;

  if (existing) {
    const category = getRatingCategoryForTenths(existing.ratingTenths);
    const formatted = formatSongScoreFromTenths(existing.ratingTenths);
    const categoryLabel = getRatingCategoryLabel(category, language);
    const colorSpec = getRatingColorSpecFromTenths(existing.ratingTenths);

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openRatingModal(track, { albumContext });
        }}
        title={`${formatted} / 10 · ${categoryLabel} — ${t('rankings.editRating')}`}
        aria-label={`${t('rankings.editRating')}: ${formatted} / 10 (${categoryLabel})`}
        style={{
          backgroundColor: colorSpec.hex,
          color: colorSpec.solidTextHex,
          boxShadow: colorSpec.isPerfect
            ? `0 0 14px ${colorSpec.strongGlowRgba}, inset 0 1px 0 rgba(255,255,255,0.45)`
            : colorSpec.isElite
              ? `0 0 8px ${colorSpec.glowRgba}`
              : undefined,
        }}
        className={`inline-flex items-center justify-center rounded-lg font-mono-tabular font-extrabold tracking-tight transition-transform hover:brightness-110 active:scale-95 touch-manipulation shrink-0 ${
          compact
            ? 'min-h-[30px] min-w-[42px] px-2 py-0.5 text-xs'
            : 'min-h-[40px] sm:min-h-[32px] min-w-[48px] px-2.5 py-1 text-xs'
        } ${colorSpec.isPerfect ? 'ring-1 ring-white/75' : ''} ${className}`}
      >
        {formatted}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openRatingModal(track, { albumContext });
      }}
      title={t('rankings.rateSong')}
      aria-label={t('rankings.rateSong')}
      className={`inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.12] text-zinc-300 hover:text-white transition-colors touch-manipulation shrink-0 ${
        compact
          ? 'min-h-[30px] px-2 py-0.5 text-[11px]'
          : 'min-h-[40px] sm:min-h-[32px] px-2.5 py-1 text-xs'
      } ${className}`}
    >
      <Star className="w-3.5 h-3.5 shrink-0" />
      {!compact && <span>{t('rankings.rateShort')}</span>}
    </button>
  );
}
