import { Disc3 } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ArtworkImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  eager?: boolean;
}

export function ArtworkImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  eager = false,
}: ArtworkImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-zinc-800 via-zinc-900 to-black text-zinc-400 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Disc3 className="w-8 h-8 opacity-60 mb-1.5" />
        {fallbackLabel && (
          <span className="text-[11px] font-medium px-2 text-center truncate max-w-full opacity-75">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={`block ${className}`}
    />
  );
}
