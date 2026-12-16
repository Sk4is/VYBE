export type ShareLayoutRatio = 'compact' | 'square' | 'portrait' | 'landscape';

export interface TrackRowLayoutInput {
  colX: number;
  rowY: number;
  colW: number;
  rowH: number;
  /** Render resolution scale relative to 1080px reference (1.0 for static export, ~0.68 for 720p video) */
  scale?: number;
  /** Optional measured width of widest track number (e.g. "88" or "100") in active num font */
  measuredNumWidth?: number;
  /** Optional measured width of "10.0" in active badge font */
  measuredMaxScoreWidth?: number;
}

export interface TrackRowLayoutMetrics {
  padX: number;
  numColX: number;
  numColW: number;
  numToTitleGap: number;
  titleX: number;
  titleMaxW: number;
  titleToBadgeGap: number;
  badgeX: number;
  badgeY: number;
  badgeW: number;
  badgeH: number;
  numFontSize: number;
  titleFontSize: number;
  badgeFontSize: number;
}

export interface TracklistGridLayout {
  useTwoCols: boolean;
  colGap: number;
  colW: number;
  rowH: number;
  rowGap: number;
  maxPerCol: number;
  verticalOffsetY: number;
}

export const SHARE_CARD_FONT_SPEC = {
  numWeight: 700,
  numFamily: '"Outfit", sans-serif',
  titleWeight: 600,
  titleFamily: '"Plus Jakarta Sans", sans-serif',
  badgeWeight: 800,
  badgeFamily: '"Outfit", sans-serif',
} as const;

export function buildTrackNumFont(numFontSize: number): string {
  return `${SHARE_CARD_FONT_SPEC.numWeight} ${numFontSize}px ${SHARE_CARD_FONT_SPEC.numFamily}`;
}

export function buildTrackTitleFont(titleFontSize: number): string {
  return `${SHARE_CARD_FONT_SPEC.titleWeight} ${titleFontSize}px ${SHARE_CARD_FONT_SPEC.titleFamily}`;
}

export function buildTrackBadgeFont(badgeFontSize: number): string {
  return `${SHARE_CARD_FONT_SPEC.badgeWeight} ${badgeFontSize}px ${SHARE_CARD_FONT_SPEC.badgeFamily}`;
}

/**
 * Computes pixel-accurate, non-overlapping geometry for a single tracklist row:
 * [padX] [TRACK NUMBER (fixed col)] [numToTitleGap] [SONG TITLE] [titleToBadgeGap] [RATING BADGE] [padX]
 */
export function computeTrackRowLayout(
  input: TrackRowLayoutInput
): TrackRowLayoutMetrics {
  const scale =
    typeof input.scale === 'number' && Number.isFinite(input.scale) && input.scale > 0
      ? input.scale
      : 1;

  const padX = Math.max(8, Math.round(14 * scale));
  const numToTitleGap = Math.max(8, Math.round(12 * scale));
  const titleToBadgeGap = Math.max(9, Math.round(14 * scale));

  const numFontSize = Math.max(
    Math.round(11 * scale),
    Math.min(Math.round(20 * scale), Math.round(input.rowH * 0.35))
  );
  const titleFontSize = Math.max(
    Math.round(11 * scale),
    Math.min(Math.round(21 * scale), Math.round(input.rowH * 0.37))
  );

  const badgeH = Math.max(
    Math.round(18 * scale),
    Math.min(Math.round(34 * scale), input.rowH - Math.round(12 * scale))
  );
  const badgeFontSize = Math.max(
    Math.round(11 * scale),
    Math.round(badgeH * 0.50)
  );

  // Conservative font-metric estimates when Canvas context measurement isn't passed directly
  const estNumWidth = Math.ceil(numFontSize * 1.48);
  const measuredNumW =
    typeof input.measuredNumWidth === 'number' && Number.isFinite(input.measuredNumWidth)
      ? input.measuredNumWidth
      : estNumWidth;
  const numColW = Math.max(
    Math.round(28 * scale),
    Math.ceil(measuredNumW) + Math.round(2 * scale)
  );

  const estScoreWidth = Math.ceil(badgeFontSize * 2.25);
  const measuredScoreW =
    typeof input.measuredMaxScoreWidth === 'number' &&
    Number.isFinite(input.measuredMaxScoreWidth)
      ? input.measuredMaxScoreWidth
      : estScoreWidth;

  const badgeW = Math.max(
    Math.round(62 * scale),
    Math.ceil(measuredScoreW) + Math.round(22 * scale)
  );

  const numColX = input.colX + padX;
  const titleX = numColX + numColW + numToTitleGap;
  const badgeX = input.colX + input.colW - padX - badgeW;
  const badgeY = input.rowY + (input.rowH - badgeH) / 2;
  const titleMaxW = Math.max(20, badgeX - titleToBadgeGap - titleX);

  return {
    padX,
    numColX,
    numColW,
    numToTitleGap,
    titleX,
    titleMaxW,
    titleToBadgeGap,
    badgeX,
    badgeY,
    badgeW,
    badgeH,
    numFontSize,
    titleFontSize,
    badgeFontSize,
  };
}

/**
 * Computes consistent column count, row height, row gap, and subtle vertical balancing
 * across Compact, Square, Portrait, and Landscape album summary cards.
 */
export function computeTracklistGridLayout(params: {
  ratio: ShareLayoutRatio;
  trackCount: number;
  containerW: number;
  availH: number;
  scale?: number;
}): TracklistGridLayout {
  const scale =
    typeof params.scale === 'number' && Number.isFinite(params.scale) && params.scale > 0
      ? params.scale
      : 1;

  const count = Math.max(0, params.trackCount);
  const twoColThreshold = params.ratio === 'portrait' ? 10 : 6;
  const useTwoCols = count >= twoColThreshold;
  const colGap = Math.round((params.ratio === 'landscape' ? 20 : 16) * scale);
  const colW = useTwoCols
    ? (params.containerW - colGap) / 2
    : params.containerW;

  if (count === 0) {
    return {
      useTwoCols,
      colGap,
      colW,
      rowH: Math.round(48 * scale),
      rowGap: Math.round(10 * scale),
      maxPerCol: 0,
      verticalOffsetY: 0,
    };
  }

  const rowsNeeded = useTwoCols ? Math.ceil(count / 2) : count;

  if (params.ratio === 'compact') {
    const rowH = Math.round((count > 22 ? 42 : 48) * scale);
    const rowGap = Math.round((count > 22 ? 8 : 10) * scale);
    const maxPerCol = Math.max(
      1,
      Math.floor((params.availH + rowGap) / (rowH + rowGap))
    );
    return {
      useTwoCols,
      colGap,
      colW,
      rowH,
      rowGap,
      maxPerCol,
      verticalOffsetY: 0,
    };
  }

  const minRowH = Math.round((params.ratio === 'square' ? 38 : 44) * scale);
  const maxRowH = Math.round(
    (params.ratio === 'portrait' ? 62 : params.ratio === 'landscape' ? 60 : 54) *
      scale
  );
  const baseGap = Math.round(
    (rowsNeeded <= 8
      ? params.ratio === 'portrait'
        ? 14
        : 12
      : rowsNeeded <= 12
        ? 10
        : 8) * scale
  );

  const fitted = Math.floor(
    (params.availH - Math.max(0, rowsNeeded - 1) * baseGap) / rowsNeeded
  );
  const rowH = Math.max(minRowH, Math.min(maxRowH, fitted));
  const rowGap = baseGap;

  const maxPerCol = Math.max(
    1,
    Math.floor((params.availH + rowGap) / (rowH + rowGap))
  );
  const drawnRows = Math.min(rowsNeeded, maxPerCol);
  const usedH = drawnRows * rowH + Math.max(0, drawnRows - 1) * rowGap;
  const leftoverH = Math.max(0, params.availH - usedH);

  // Distribute modest top breathing room when tracklists are shorter than fixed frame heights
  const maxOffset = Math.round((params.ratio === 'landscape' ? 44 : 36) * scale);
  const verticalOffsetY =
    leftoverH > Math.round(28 * scale)
      ? Math.min(maxOffset, Math.floor(leftoverH * 0.28))
      : 0;

  return {
    useTwoCols,
    colGap,
    colW,
    rowH,
    rowGap,
    maxPerCol,
    verticalOffsetY,
  };
}
