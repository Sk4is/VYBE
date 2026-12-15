import { CSSProperties, ReactNode, useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  yOffset?: number;
  blurPx?: number;
  scaleFrom?: number;
  /**
   * When true, plays immediately on mount (coordinated hero entrance) instead of waiting for scroll intersection.
   */
  immediate?: boolean;
  /**
   * Optional explicit ready gate (useful for parent hero choreography). Defaults to true.
   */
  active?: boolean;
  as?: 'div' | 'section' | 'header' | 'footer';
}

/**
 * Signature VYBE Landing Blur-to-Sharp Reveal wrapper.
 * - Uses IntersectionObserver to reveal once when entering viewport.
 * - Blur clears early while transform decelerates smoothly via cubic-bezier(0.16, 1, 0.3, 1).
 * - Cleans up temporary GPU will-change hints once settled.
 * - Falls back immediately to crisp visible state under prefers-reduced-motion or unsupported environments.
 */
export function ScrollReveal({
  children,
  className = '',
  delayMs = 0,
  yOffset = 24,
  blurPx = 12,
  scaleFrom = 0.985,
  immediate = false,
  active = true,
  as = 'div',
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    if (!immediate && typeof IntersectionObserver === 'undefined') return true;
    return false;
  });
  const [settled, setSettled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!active) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setRevealed(true);
      setSettled(true);
      return;
    }

    if (immediate) {
      const raf = window.requestAnimationFrame(() => setRevealed(true));
      return () => window.cancelAnimationFrame(raf);
    }

    if (typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.95) {
      setRevealed(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top < window.innerHeight * 0.95
          ) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -36px 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [active, immediate]);

  useEffect(() => {
    if (!revealed || settled) return;
    const totalMs = Math.max(0, delayMs) + 840;
    const timer = window.setTimeout(() => {
      setSettled(true);
    }, totalMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, revealed, settled]);

  const revealStyle = {
    '--vybe-reveal-delay': `${delayMs}ms`,
    '--vybe-reveal-y': `${yOffset}px`,
    '--vybe-reveal-blur': `${blurPx}px`,
    '--vybe-reveal-scale': `${scaleFrom}`,
  } as CSSProperties;

  const Component = as;

  return (
    <Component
      ref={ref}
      data-reveal-state={revealed ? 'revealed' : 'pending'}
      data-reveal-animating={revealed && !settled ? 'true' : 'false'}
      data-reveal-settled={settled ? 'true' : 'false'}
      className={`vybe-landing-reveal ${className}`}
      style={revealStyle}
    >
      {children}
    </Component>
  );
}
