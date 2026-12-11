import { Megaphone } from 'lucide-react';

interface SpotifyAdArtworkProps {
  variant?: 'thumb' | 'card' | 'stage';
  className?: string;
}

/**
 * Clean themed artwork replacement rendered when Spotify reports a live advertisement.
 * Keeps VYBE's dynamic palette CSS variables intact without showing the previous track's cover.
 */
export function SpotifyAdArtwork({
  variant = 'card',
  className = '',
}: SpotifyAdArtworkProps) {
  const iconSize =
    variant === 'thumb'
      ? 'w-4 h-4'
      : variant === 'stage'
        ? 'w-14 h-14 sm:w-16 sm:h-16'
        : 'w-7 h-7';

  return (
    <div
      data-testid="spotify-ad-artwork"
      aria-hidden="true"
      className={`relative flex items-center justify-center overflow-hidden select-none ${className}`}
      style={{
        background:
          'radial-gradient(circle at 28% 24%, color-mix(in srgb, var(--music-accent, #9A7BFF) 38%, rgba(255,255,255,0.08)) 0%, color-mix(in srgb, var(--music-secondary, #6B53B8) 28%, rgba(16,14,24,0.92)) 58%, rgba(10,9,16,0.98) 100%)',
      }}
    >
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.14) 0%, transparent 48%, rgba(0,0,0,0.28) 100%)',
        }}
      />
      <div className="relative flex flex-col items-center justify-center gap-1.5 text-white/95">
        <Megaphone
          className={iconSize}
          strokeWidth={1.75}
          style={{
            filter:
              'drop-shadow(0 4px 16px color-mix(in srgb, var(--music-accent, #9A7BFF) 45%, transparent))',
          }}
        />
        {variant === 'stage' && (
          <span className="text-[10px] font-semibold uppercase tracking-[0.26em] text-white/75">
            Spotify
          </span>
        )}
      </div>
    </div>
  );
}
