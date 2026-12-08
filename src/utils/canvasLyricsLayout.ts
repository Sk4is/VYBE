import { PanelGeometry } from '../types/music';

export const CANVAS_LYRICS_QUEUE_BOUNDS = {
  minLeftPct: 1.5,
  maxRightPct: 36,
  minWPct: 18,
  maxWPct: 26,
  minTopPct: 8.5,
  maxBottomPct: 78,
  minHPct: 34,
  maxHPct: 62,
} as const;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes an ephemeral desktop Queue geometry for Canvas + Lyrics mode:
 * - Always constrains Queue strictly into the LEFT region (1.5% .. 36% X)
 *   clear of the TopBar (8.5%+) and bottom progress/controls (<= 78%).
 * - Mirrors right-docked presets (Orbit Player, Nocturne, Music Hub) or
 *   user-customized right-side queues onto the left cleanly without mutating
 *   saved `layoutsByPreset` or Neon `customLayouts`.
 */
export function computeCanvasLyricsQueueGeometry(
  baseGeom: PanelGeometry,
  ephemeralOverride?: Partial<PanelGeometry> | null
): PanelGeometry {
  const b = CANVAS_LYRICS_QUEUE_BOUNDS;
  const merged: PanelGeometry = {
    ...baseGeom,
    ...(ephemeralOverride ?? {}),
  };

  const wPct = Number(
    clamp(merged.wPct ?? 21, b.minWPct, b.maxWPct).toFixed(2)
  );
  const hPct = Number(
    clamp(merged.hPct ?? 52, b.minHPct, b.maxHPct).toFixed(2)
  );

  const halfW = wPct / 2;
  const halfH = hPct / 2;
  const minCenterX = b.minLeftPct + halfW;
  const maxCenterX = Math.max(minCenterX, b.maxRightPct - halfW);

  let targetCenterX = merged.xPct;
  // If coming from a right-docked preset or right-side user layout (no left override),
  // mirror cleanly into the left lane.
  if (ephemeralOverride?.xPct === undefined && baseGeom.xPct > 42) {
    targetCenterX = 100 - baseGeom.xPct;
  }

  const xPct = Number(clamp(targetCenterX, minCenterX, maxCenterX).toFixed(2));
  const minCenterY = b.minTopPct + halfH;
  const maxCenterY = Math.max(minCenterY, b.maxBottomPct - halfH);
  const yPct = Number(clamp(merged.yPct, minCenterY, maxCenterY).toFixed(2));

  return {
    xPct,
    yPct,
    wPct,
    hPct,
    visible: merged.visible !== false,
  };
}

/**
 * Canvas + Lyrics stage remains anchored strictly to the viewport horizontal
 * center regardless of left Queue panel visibility or collapse state, so
 * horizontal inset reserve is always 0.
 */
export function computeCanvasLyricsStageInset(_params: {
  isDesktopQueueVisible: boolean;
  isCollapsed: boolean;
  queueGeom: PanelGeometry;
}): { leftReservePct: number } {
  return { leftReservePct: 0 };
}
