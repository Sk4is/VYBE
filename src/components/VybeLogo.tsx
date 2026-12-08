import { useState } from 'react';

export type VybeLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero';

interface VybeLogoProps {
  size?: VybeLogoSize;
  withWordmark?: boolean;
  wordmarkClassName?: string;
  floating?: boolean;
  glow?: boolean;
  className?: string;
  imgClassName?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<VybeLogoSize, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-14 h-14',
  hero: 'w-20 h-20 sm:w-24 sm:h-24',
};

const WORDMARK_CLASSES: Record<VybeLogoSize, string> = {
  xs: 'text-sm tracking-[0.2em]',
  sm: 'text-base sm:text-lg tracking-[0.2em]',
  md: 'text-lg sm:text-xl tracking-[0.22em]',
  lg: 'text-xl sm:text-2xl tracking-[0.24em]',
  hero: 'text-2xl sm:text-3xl tracking-[0.26em]',
};

export function VybeLogo({
  size = 'sm',
  withWordmark = false,
  wordmarkClassName = '',
  floating = false,
  glow = true,
  className = '',
  imgClassName = '',
  alt = 'VYBE',
}: VybeLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none ${
        floating ? 'animate-vybe-logo-float' : ''
      } ${className}`}
    >
      {!imgFailed ? (
        <img
          src="/vybe-logo.png"
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${SIZE_CLASSES[size]} object-contain shrink-0 pointer-events-none select-none ${
            glow
              ? 'drop-shadow-[0_0_16px_rgba(var(--vybe-glow),0.48)]'
              : ''
          } ${imgClassName}`}
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          aria-label={alt}
          className={`${SIZE_CLASSES[size]} shrink-0`}
        >
          <defs>
            <linearGradient id="vybeFallbackGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
          </defs>
          <path
            d="M14 14 L32 50 L50 14"
            fill="none"
            stroke="url(#vybeFallbackGrad)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse
            cx="32"
            cy="33"
            rx="26"
            ry="9"
            transform="rotate(-16 32 33)"
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="2.4"
          />
        </svg>
      )}

      {withWordmark && (
        <span
          className={`font-display font-semibold text-[#F8F7FF] leading-none whitespace-nowrap ${WORDMARK_CLASSES[size]} ${wordmarkClassName}`}
        >
          VYBE
        </span>
      )}
    </span>
  );
}
