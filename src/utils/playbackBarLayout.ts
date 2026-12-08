import { AppLanguage, PlaybackBarSpacing } from '../types/music';

export type PlaybackCapsuleLayoutMode =
  | 'wide-centered'
  | 'wide-flex'
  | 'condensed'
  | 'compact';

export interface PlaybackCapsuleLayoutPlan {
  mode: PlaybackCapsuleLayoutMode;
  /** True when the 4 inline Visual Mode buttons fit cleanly without touching transport controls. */
  showInlineModes: boolean;
  /** True when Shuffle and Repeat render inside the transport well. */
  showFullTransport: boolean;
  /** True when Spotify Connect device text badge can sit inline beside the speaker icon. */
  showInlineDeviceName: boolean;
  /** True when AddToPlaylist renders inline in the left track cluster. */
  showInlineAddToPlaylist: boolean;
  /** True when Favorite heart renders inline in the left track cluster. */
  showInlineFavorite: boolean;
  /** True when Lyrics toggle button renders inline in the right cluster. */
  showInlineLyricsBtn: boolean;
  /** True when inline Mute + Volume slider render in the right cluster. */
  showInlineVolume: boolean;
  /** Computed right cluster budget needed for wide inline mode. */
  estimatedRightInlineWidth: number;
  /** Minimum capsule width required to safely center transport with symmetric 1fr columns. */
  minCenteredWidth: number;
  /** Minimum capsule width required for flex side-by-side layout with all 4 mode buttons. */
  minWideFlexWidth: number;
}

export interface ComputeCapsuleLayoutInput {
  capsuleWidth: number;
  language: AppLanguage;
  spacing: PlaybackBarSpacing;
  density: 'compact' | 'expanded';
  hasCurrentTrack: boolean;
  spotifyAuthenticated: boolean;
  previewMode: boolean;
  hasActiveConnectDeviceBadge: boolean;
  /** Optional live DOM width of the transport well measured via ResizeObserver. */
  measuredCenterWidth?: number | null;
  /** Optional live DOM width of the full inline right cluster measured while rendered wide. */
  measuredRightInlineWidth?: number | null;
  /** Previous mode used to apply hysteresis and prevent resize oscillation. */
  previousMode?: PlaybackCapsuleLayoutMode;
}

const HYSTERESIS_PX = 24;

export function computePlaybackCapsuleLayoutPlan(
  input: ComputeCapsuleLayoutInput
): PlaybackCapsuleLayoutPlan {
  const {
    capsuleWidth,
    language,
    spacing,
    density,
    hasCurrentTrack,
    spotifyAuthenticated,
    previewMode,
    hasActiveConnectDeviceBadge,
    measuredCenterWidth,
    measuredRightInlineWidth,
    previousMode,
  } = input;

  const padX = spacing === 'spacious' ? 40 : spacing === 'compact' ? 24 : 32;
  const regionGap = spacing === 'spacious' ? 20 : spacing === 'compact' ? 8 : 14;

  // Transport well width (Shuffle + Prev + Play + Next + Repeat)
  const fallbackCenterW =
    spacing === 'spacious'
      ? density === 'expanded'
        ? 234
        : 226
      : spacing === 'compact'
        ? 188
        : density === 'expanded'
          ? 216
          : 208;
  const centerWidth =
    measuredCenterWidth && measuredCenterWidth > 100
      ? Math.max(fallbackCenterW, measuredCenterWidth)
      : fallbackCenterW;

  // Estimate width of the 4 inline visual mode buttons across EN and ES
  // EN: "Normal" | "Canvas + Lyrics" | "Lyrics Only" | "Cinema"
  // ES: "Normal" | "Lienzo + Letras" | "Solo letras" | "Cine"
  const modesGroupW = language === 'es' ? 304 : 300;
  const itemGap = spacing === 'spacious' ? 10 : 8;
  const lyricsBtnW = 28;
  const showConnectBtn = spotifyAuthenticated && !previewMode;
  const connectIconW = showConnectBtn ? 28 : 0;
  const queueBtnW = 28;
  const volGroupW = 94; // mute button + gap + 64px slider

  const rightControlCount = 3 + (showConnectBtn ? 1 : 0) + 1; // modes + lyrics + (connect) + queue + vol
  const rightBaseNoDeviceLabel =
    modesGroupW +
    lyricsBtnW +
    connectIconW +
    queueBtnW +
    volGroupW +
    (rightControlCount - 1) * itemGap;

  const deviceLabelExtraW = hasActiveConnectDeviceBadge ? 106 : 0;
  const rightInlineCoreW =
    measuredRightInlineWidth && measuredRightInlineWidth > 260
      ? measuredRightInlineWidth
      : rightBaseNoDeviceLabel;

  // Minimum left track cluster needed so artwork + title/artist + heart + playlist never vanish
  const leftMinForWide = hasCurrentTrack ? 204 : 156;
  const safetyPad = 14;

  // 1. Symmetric grid (`grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`) is ONLY safe
  //    when BOTH side columns exceed the right cluster width so right never bleeds onto center.
  const rightWithBadgeW = rightInlineCoreW + deviceLabelExtraW;
  const requiredHalfForCenteredWithBadge = Math.max(
    leftMinForWide,
    rightWithBadgeW + safetyPad
  );
  const requiredHalfForCenteredCompactConnect = Math.max(
    leftMinForWide,
    rightBaseNoDeviceLabel + safetyPad
  );

  const minCenteredWidthWithBadge =
    padX + 2 * regionGap + centerWidth + 2 * requiredHalfForCenteredWithBadge;
  const minCenteredWidthCompactConnect =
    padX + 2 * regionGap + centerWidth + 2 * requiredHalfForCenteredCompactConnect;
  const minCenteredWidth = minCenteredWidthCompactConnect;

  // 2. Flex row (`left: flex-1`, `center: shrink-0`, `right: shrink-0`) keeps all 4 mode buttons
  //    visible side-by-side at much smaller capsule widths (e.g. 1280x720 / 1440x900)
  //    with ZERO possibility of right cluster overlapping center transport.
  const minWideFlexWidth =
    padX +
    2 * regionGap +
    leftMinForWide +
    centerWidth +
    rightBaseNoDeviceLabel +
    safetyPad;

  const minCondensedWidth = 600;

  const centeredThreshold =
    previousMode === 'wide-centered'
      ? minCenteredWidth - HYSTERESIS_PX
      : minCenteredWidth;
  const wideFlexThreshold =
    previousMode === 'wide-flex' || previousMode === 'wide-centered'
      ? minWideFlexWidth - HYSTERESIS_PX
      : minWideFlexWidth;

  let mode: PlaybackCapsuleLayoutMode;
  if (capsuleWidth >= centeredThreshold) {
    mode = 'wide-centered';
  } else if (capsuleWidth >= wideFlexThreshold) {
    mode = 'wide-flex';
  } else if (capsuleWidth >= minCondensedWidth) {
    mode = 'condensed';
  } else {
    mode = 'compact';
  }

  const isWide = mode === 'wide-centered' || mode === 'wide-flex';
  const showInlineDeviceName =
    hasActiveConnectDeviceBadge &&
    ((mode === 'wide-centered' && capsuleWidth >= minCenteredWidthWithBadge) ||
      (mode === 'wide-flex' &&
        capsuleWidth >= minWideFlexWidth + deviceLabelExtraW + 16));

  return {
    mode,
    showInlineModes: isWide,
    showFullTransport: mode !== 'compact',
    showInlineDeviceName,
    showInlineAddToPlaylist: isWide,
    showInlineFavorite: mode !== 'compact',
    showInlineLyricsBtn: mode !== 'compact',
    showInlineVolume: mode !== 'compact',
    estimatedRightInlineWidth: rightBaseNoDeviceLabel,
    minCenteredWidth,
    minWideFlexWidth,
  };
}
