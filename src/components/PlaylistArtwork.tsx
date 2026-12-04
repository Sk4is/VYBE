import { useMemo } from 'react';
import { ArtworkImage } from './ArtworkImage';

interface PlaylistArtworkProps {
  customArtwork?: string | null;
  fallbackUrl?: string;
  trackArtworks?: string[];
  alt: string;
  className?: string;
}

export function PlaylistArtwork({
  customArtwork,
  fallbackUrl,
  trackArtworks = [],
  alt,
  className = 'w-full h-full',
}: PlaylistArtworkProps) {
  const uniqueArtworks = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of trackArtworks) {
      const url = (raw || '').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push(url);
      if (out.length === 4) break;
    }
    return out;
  }, [trackArtworks]);

  if (customArtwork) {
    return (
      <ArtworkImage
        src={customArtwork}
        alt={alt}
        className={`${className} object-cover`}
      />
    );
  }

  if (fallbackUrl) {
    return (
      <ArtworkImage
        src={fallbackUrl}
        alt={alt}
        className={`${className} object-cover`}
      />
    );
  }

  if (uniqueArtworks.length >= 4) {
    return (
      <div
        className={`grid grid-cols-2 grid-rows-2 overflow-hidden bg-zinc-900 ${className}`}
        role="img"
        aria-label={alt}
      >
        {uniqueArtworks.slice(0, 4).map((url, idx) => (
          <ArtworkImage
            key={`${url}-${idx}`}
            src={url}
            alt={`${alt} tile ${idx + 1}`}
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }

  if (uniqueArtworks.length > 0) {
    return (
      <ArtworkImage
        src={uniqueArtworks[0]}
        alt={alt}
        className={`${className} object-cover`}
      />
    );
  }

  return <ArtworkImage src="" alt={alt} className={className} />;
}
