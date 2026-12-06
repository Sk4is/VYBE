import { ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Soft purple ambient cursor glow for fine-pointer desktop devices only.
 * Never alters system cursor, blocks pointer events, or activates on touch screens.
 */
export function LandingCursorGlow() {
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointer.matches || reducedMotion.matches) return;

    const el = glowRef.current;
    if (!el) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let currentX = targetX;
    let currentY = targetY;
    let visible = false;
    let rafId = 0;

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = () => {
      if (document.hidden || !finePointer.matches || reducedMotion.matches) {
        stopLoop();
        return;
      }

      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.14;
      currentY += dy * 0.14;

      el.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`;

      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        stopLoop();
      }
    };

    const ensureLoop = () => {
      if (!rafId && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        currentX = targetX;
        currentY = targetY;
        visible = true;
        el.style.opacity = '1';
      }
      ensureLoop();
    };

    const onPointerLeave = () => {
      visible = false;
      el.style.opacity = '0';
      stopLoop();
    };

    const onVisibility = () => {
      if (document.hidden) stopLoop();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopLoop();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div
      ref={glowRef}
      aria-hidden="true"
      className="fixed top-0 left-0 w-[480px] h-[480px] rounded-full pointer-events-none z-[2] opacity-0 transition-opacity duration-500 hidden md:block will-change-transform"
      style={{
        background:
          'radial-gradient(circle, rgba(226, 232, 240, 0.065) 0%, rgba(148, 163, 184, 0.028) 40%, transparent 72%)',
      }}
    />
  );
}

interface MagneticActionProps {
  children: ReactNode;
  className?: string;
  strength?: number;
}

/**
 * Subtle magnetic translation (max a few pixels) on desktop hover for primary CTA controls.
 * Completely passive on touch screens and when prefers-reduced-motion is enabled.
 */
export function MagneticAction({
  children,
  className = '',
  strength = 5,
}: MagneticActionProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const canHoverRef = useRef(false);

  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    canHoverRef.current = fine.matches && !reduced.matches;
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canHoverRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setOffset({
      x: Math.max(-1, Math.min(1, relX)) * strength,
      y: Math.max(-1, Math.min(1, relY)) * strength,
    });
  };

  const handleMouseLeave = () => {
    if (offset.x !== 0 || offset.y !== 0) {
      setOffset({ x: 0, y: 0 });
    }
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`inline-block transition-transform duration-200 ease-out will-change-transform ${className}`}
      style={{
        transform: `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Interactive pointer-reactive purple border & interior surface spotlight for cards.
 */
export function useSurfaceSpotlight() {
  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty('--vybe-spot-x', `${x}px`);
    e.currentTarget.style.setProperty('--vybe-spot-y', `${y}px`);
  };

  return { onPointerMove: handlePointerMove };
}
