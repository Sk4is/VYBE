export const TOPBAR_SCROLL_ENTER_PX = 30;
export const TOPBAR_SCROLL_EXIT_PX = 12;

/**
 * Computes the next navbar scrolled state using hysteresis thresholds so
 * crossing near the boundary never flickers between transparent and frosted glass.
 */
export function computeNextNavbarScrolled(
  currentScrolled: boolean,
  scrollTop: number
): boolean {
  const y = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
  if (!currentScrolled && y >= TOPBAR_SCROLL_ENTER_PX) return true;
  if (currentScrolled && y <= TOPBAR_SCROLL_EXIT_PX) return false;
  return currentScrolled;
}

export function buildStageTransitionKey(params: {
  visualMode: string;
  activeView: string;
  homeSurfaceMode: string;
}): string {
  if (params.visualMode !== 'normal') {
    return `mode-${params.visualMode}`;
  }
  if (params.activeView === 'home') {
    return params.homeSurfaceMode === 'feed' ? 'home-feed' : 'home-modular';
  }
  return `view-${params.activeView}`;
}

export function readWindowScrollTop(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  return Math.max(
    0,
    window.scrollY ||
      document.documentElement?.scrollTop ||
      document.body?.scrollTop ||
      0
  );
}

/**
 * Determines whether a DOM scroll target represents a primary full-viewport
 * view scroller inside the active main stage (ignoring modals, drawers,
 * horizontal carousels, small inner lists, and lyrics auto-scroll boxes).
 */
export function isPrimaryStageScrollElement(
  el: HTMLElement,
  expectedStageKey: string
): boolean {
  if (typeof window === 'undefined') return false;

  const stageWrapper = el.closest<HTMLElement>('[data-vybe-stage-key]');
  if (!stageWrapper) return false;
  if (stageWrapper.dataset.vybeStageKey !== expectedStageKey) return false;

  if (
    el.closest(
      '[role="dialog"], [data-portal-menu="true"], [data-ignore-topbar-scroll="true"], .lyrics-scroll-container'
    )
  ) {
    return false;
  }

  // Must actually scroll vertically (ignores horizontal-only carousels)
  if (el.scrollHeight <= el.clientHeight + 2) return false;

  // Must span the main viewport area beneath or behind the fixed top navbar
  const rect = el.getBoundingClientRect();
  const minPrimaryHeight = Math.max(220, window.innerHeight * 0.5);
  if (rect.top > 120 || el.clientHeight < minPrimaryHeight) return false;

  // Ensure there is no outer scrollable ancestor between el and stageWrapper
  let parent = el.parentElement;
  while (parent && parent !== stageWrapper) {
    if (parent.scrollHeight > parent.clientHeight + 2) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
        return false;
      }
    }
    parent = parent.parentElement;
  }

  return true;
}

export function measurePrimaryStageScrollTop(expectedStageKey: string): number {
  if (typeof document === 'undefined') return 0;

  let maxScroll = readWindowScrollTop();
  const activeStage = document.querySelector<HTMLElement>(
    `[data-vybe-main-stage="true"] [data-vybe-stage-key="${expectedStageKey}"]`
  );
  if (!activeStage) return maxScroll;

  const candidates = activeStage.querySelectorAll<HTMLElement>(
    '[class*="overflow-y-auto"], .vybe-scroll, .vybe-scroll-purple'
  );
  for (const el of candidates) {
    if (isPrimaryStageScrollElement(el, expectedStageKey)) {
      if (el.scrollTop > maxScroll) {
        maxScroll = el.scrollTop;
      }
    }
  }

  return maxScroll;
}
