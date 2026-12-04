import { RefObject, useCallback, useEffect, useLayoutEffect, useState } from 'react';

const MENU_OPEN_EVENT = 'vybe:menu-open';

export function broadcastMenuOpen(menuId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(MENU_OPEN_EVENT, { detail: menuId }));
}

export function useMenuCoordination(
  menuId: string,
  open: boolean,
  onClose: () => void
): void {
  useEffect(() => {
    if (open) {
      broadcastMenuOpen(menuId);
    }
  }, [menuId, open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleOtherOpen = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      if (custom.detail !== menuId) {
        onClose();
      }
    };
    window.addEventListener(MENU_OPEN_EVENT, handleOtherOpen);
    return () => window.removeEventListener(MENU_OPEN_EVENT, handleOtherOpen);
  }, [menuId, open, onClose]);
}

export interface ViewportCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export function computeViewportMenuCoords(params: {
  anchorRect: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right' | 'width'>;
  preferredWidth: number;
  measuredHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  align?: 'left' | 'right';
  matchAnchorWidth?: boolean;
  gap?: number;
  padding?: number;
}): ViewportCoords {
  const {
    anchorRect,
    preferredWidth,
    measuredHeight,
    viewportWidth,
    viewportHeight,
    align = 'right',
    matchAnchorWidth = false,
    gap = 6,
    padding = 12,
  } = params;

  const targetWidth = matchAnchorWidth
    ? Math.max(preferredWidth, Math.round(anchorRect.width))
    : preferredWidth;
  const width = Math.min(targetWidth, Math.max(180, viewportWidth - padding * 2));

  const rawLeft =
    align === 'left' ? anchorRect.left : anchorRect.right - width;
  const left = Math.max(
    padding,
    Math.min(viewportWidth - width - padding, rawLeft)
  );

  const spaceBelow = Math.max(0, viewportHeight - anchorRect.bottom - gap - padding);
  const spaceAbove = Math.max(0, anchorRect.top - gap - padding);
  const openUpward = spaceBelow < measuredHeight && spaceAbove > spaceBelow;

  const availableVertical = Math.max(
    140,
    openUpward ? spaceAbove : spaceBelow
  );
  const clampedHeight = Math.min(measuredHeight, availableVertical);
  const top = openUpward
    ? Math.max(padding, anchorRect.top - gap - clampedHeight)
    : Math.max(
        padding,
        Math.min(viewportHeight - padding - clampedHeight, anchorRect.bottom + gap)
      );

  return {
    top,
    left,
    width,
    maxHeight: availableVertical,
    openUpward,
  };
}

export function useViewportPortalPosition(options: {
  open: boolean;
  anchorEl: HTMLElement | null;
  menuRef: RefObject<HTMLElement | null>;
  preferredWidth: number;
  estimatedHeight?: number;
  align?: 'left' | 'right';
  matchAnchorWidth?: boolean;
  recalcKey?: unknown;
}): ViewportCoords | null {
  const {
    open,
    anchorEl,
    menuRef,
    preferredWidth,
    estimatedHeight = 240,
    align = 'right',
    matchAnchorWidth = false,
    recalcKey,
  } = options;

  const [coords, setCoords] = useState<ViewportCoords | null>(null);

  const measureAndPlace = useCallback(() => {
    if (!open || !anchorEl || typeof window === 'undefined') return;
    const rect = anchorEl.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const menuEl = menuRef.current;
    const measuredHeight =
      menuEl && menuEl.scrollHeight > 0
        ? Math.min(menuEl.scrollHeight, window.innerHeight - 24)
        : estimatedHeight;

    const next = computeViewportMenuCoords({
      anchorRect: rect,
      preferredWidth,
      measuredHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      align,
      matchAnchorWidth,
    });

    setCoords((prev) => {
      if (
        prev &&
        Math.abs(prev.top - next.top) < 1 &&
        Math.abs(prev.left - next.left) < 1 &&
        Math.abs(prev.width - next.width) < 1 &&
        Math.abs(prev.maxHeight - next.maxHeight) < 1 &&
        prev.openUpward === next.openUpward
      ) {
        return prev;
      }
      return next;
    });
  }, [
    open,
    anchorEl,
    menuRef,
    preferredWidth,
    estimatedHeight,
    align,
    matchAnchorWidth,
  ]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    measureAndPlace();
    const raf = window.requestAnimationFrame(() => measureAndPlace());
    const handleViewportChange = () => measureAndPlace();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, measureAndPlace, recalcKey]);

  return coords;
}

export function usePortalDismissal(options: {
  open: boolean;
  anchorEl: HTMLElement | null;
  menuRef: RefObject<HTMLElement | null>;
  onDismiss: () => void;
}): void {
  const { open, anchorEl, menuRef, onDismiss } = options;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        anchorEl?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onDismiss();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onDismiss();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, anchorEl, menuRef, onDismiss]);
}
