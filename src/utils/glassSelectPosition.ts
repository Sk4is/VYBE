export interface TriggerRectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface ViewportSizeLike {
  width: number;
  height: number;
}

export interface PopoverLayoutResult {
  mode: 'bottom-sheet' | 'popover';
  placement: 'bottom' | 'top';
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * Computes viewport-safe positioning for custom Rankings dropdown menus.
 * Automatically flips upward if space below is constrained, clamps horizontally
 * inside viewport bounds, and switches to a bottom sheet on compact mobile viewports
 * or when insufficient vertical space exists around the trigger.
 */
export function computeGlassSelectLayout(params: {
  triggerRect: TriggerRectLike;
  viewport: ViewportSizeLike;
  preferredMinWidth?: number;
  preferredMaxHeight?: number;
  mobileBreakpoint?: number;
}): PopoverLayoutResult {
  const {
    triggerRect,
    viewport,
    preferredMinWidth = 240,
    preferredMaxHeight = 320,
    mobileBreakpoint = 640,
  } = params;

  const vw = Math.max(320, viewport.width);
  const vh = Math.max(320, viewport.height);
  const margin = 12;
  const gap = 8;

  if (vw < mobileBreakpoint) {
    return {
      mode: 'bottom-sheet',
      placement: 'bottom',
      top: 0,
      left: 0,
      width: vw,
      maxHeight: Math.min(Math.round(vh * 0.68), 480),
    };
  }

  const spaceBelow = Math.max(0, vh - triggerRect.bottom - margin - gap);
  const spaceAbove = Math.max(0, triggerRect.top - margin - gap);

  // If neither direction has comfortable room for a floating menu, use bottom sheet
  if (Math.max(spaceBelow, spaceAbove) < 168) {
    return {
      mode: 'bottom-sheet',
      placement: 'bottom',
      top: 0,
      left: 0,
      width: vw,
      maxHeight: Math.min(Math.round(vh * 0.68), 460),
    };
  }

  const openTop = spaceBelow < 220 && spaceAbove > spaceBelow;
  const availSpace = openTop ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(168, Math.min(preferredMaxHeight, availSpace));

  const targetWidth = Math.min(
    vw - margin * 2,
    Math.max(triggerRect.width, preferredMinWidth)
  );

  // Prefer aligning right edge with trigger right edge if trigger sits on right side,
  // or left edge otherwise, then clamp cleanly inside [margin, vw - margin - targetWidth].
  const idealLeft =
    triggerRect.left + targetWidth > vw - margin
      ? triggerRect.right - targetWidth
      : triggerRect.left;
  const clampedLeft = Math.max(
    margin,
    Math.min(idealLeft, vw - margin - targetWidth)
  );

  const top = openTop
    ? Math.max(margin, triggerRect.top - gap)
    : Math.min(vh - margin - 160, triggerRect.bottom + gap);

  return {
    mode: 'popover',
    placement: openTop ? 'top' : 'bottom',
    top,
    left: clampedLeft,
    width: targetWidth,
    maxHeight,
  };
}

/**
 * Computes next keyboard-highlighted option index safely across filtered lists.
 */
export function stepOptionHighlightIndex(
  currentIndex: number,
  direction: 'next' | 'prev' | 'first' | 'last',
  totalOptions: number
): number {
  if (totalOptions <= 0) return -1;
  if (direction === 'first') return 0;
  if (direction === 'last') return totalOptions - 1;
  if (direction === 'next') {
    if (currentIndex < 0 || currentIndex >= totalOptions - 1) return 0;
    return currentIndex + 1;
  }
  if (currentIndex <= 0 || currentIndex >= totalOptions) {
    return totalOptions - 1;
  }
  return currentIndex - 1;
}
