import type { ShowcasePaletteTheme } from '../../utils/showcasePalette';

interface AlbumArtAtmosphereProps {
  artworkUrl?: string | null;
  theme: ShowcasePaletteTheme;
  accentGlowRgba?: string | null;
  /** Optional entrance opacity / zoom scale (used by showcase reveal) */
  opacity?: number;
  zoomScale?: number;
  drift?: boolean;
  fixed?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Shared 5-layer blurred album-art atmospheric backdrop:
 *  1. Base chromatic tone from album palette
 *  2. Enlarged, strongly blurred & saturated cover artwork (cached pre-blurred data URL when available)
 *  3. Album-derived ambient radial lighting washes
 *  4. Balanced translucent contrast gradient (keeps cover colors & shapes clearly visible)
 *  5. Subtle film grain texture
 */
export function AlbumArtAtmosphere({
  artworkUrl,
  theme,
  accentGlowRgba,
  opacity = 1,
  zoomScale = 1,
  drift = false,
  fixed = false,
  className = '',
  testId,
}: AlbumArtAtmosphereProps) {
  const bgSrc = theme.blurredArtworkUrl || artworkUrl || null;

  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className={`${
        fixed ? 'fixed' : 'absolute'
      } inset-0 pointer-events-none overflow-hidden ${className}`}
      style={{
        backgroundColor: theme.deepHex,
        opacity,
      }}
    >
      {/* Layer 1: Enlarged blurred album artwork preserving true cover tones & forms */}
      {bgSrc && (
        <div
          className="absolute inset-0"
          style={{
            transform: `scale(${zoomScale.toFixed(4)})`,
          }}
        >
          <img
            src={bgSrc}
            alt=""
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover opacity-95 vybe-showcase-artwork-bg ${
              drift ? 'vybe-showcase-ambient-drift' : ''
            }`}
          />
        </div>
      )}

      {/* Layer 2: Album-derived ambient radial light washes */}
      <div
        className="absolute -top-[16%] -left-[10%] w-[68%] h-[68%] rounded-full blur-[86px] opacity-65"
        style={{
          background: `radial-gradient(circle, ${theme.primaryHex}88 0%, ${theme.softGlowRgba} 48%, transparent 76%)`,
        }}
      />
      <div
        className="absolute -bottom-[18%] -right-[10%] w-[62%] h-[62%] rounded-full blur-[92px] opacity-60"
        style={{
          background: `radial-gradient(circle, ${
            accentGlowRgba || theme.glowRgba
          } 0%, ${theme.secondaryHex}55 50%, transparent 78%)`,
        }}
      />

      {/* Layer 3: Balanced translucent contrast scrim (preserves artwork legibility without blacking it out) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 28% 22%, rgba(8,10,18,0.12) 0%, rgba(8,10,18,0.30) 58%, rgba(5,6,12,0.52) 100%), linear-gradient(180deg, rgba(8,10,18,0.18) 0%, rgba(7,9,16,0.32) 55%, rgba(5,6,12,0.54) 100%)',
        }}
      />

      {/* Layer 4: Subtle monochromatic film grain */}
      <div className="vybe-landing-grain-layer absolute inset-0" />
    </div>
  );
}
