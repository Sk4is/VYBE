import { Star } from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import type { Track } from '../types/music';
import {
  formatSongScoreFromTenths,
  getRatingCategoryForTenths,
  getRatingCategoryLabel,
} from '../utils/rankingsLogic';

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

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openRatingModal(track, { albumContext });
        }}
        title={`${formatted} / 10 · ${categoryLabel} — ${t('rankings.editRating')}`}
        aria-label={`${t('rankings.editRating')}: ${formatted} / 10 (${categoryLabel})`}
        className={`inline-flex items-center gap-1.5 rounded-lg border transition-colors touch-manipulation shrink-0 ${
          compact ? 'min-h-[32px] px-2 py-0.5 text-xs' : 'min-h-[44px] sm:min-h-[34px] px-2.5 py-1 text-xs'
        } ${category.badgeBgClass} ${category.badgeBorderClass} ${category.badgeTextClass} hover:brightness-110 ${className}`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${category.dotClass}`}
          aria-hidden="true"
        />
        <span className="font-mono-tabular font-semibold">{formatted}</span>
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
        compact ? 'min-h-[32px] px-2 py-0.5 text-[11px]' : 'min-h-[44px] sm:min-h-[34px] px-2.5 py-1 text-xs'
      } ${className}`}
    >
      <Star className="w-3.5 h-3.5 shrink-0" />
      {!compact && <span>{t('rankings.rateShort')}</span>}
    </button>
  );
}
