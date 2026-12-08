import { AppLanguage, PlaybackBarSpacing } from '../types/music';

export type PlaybackCapsuleLayoutMode =
  | 'wide-centered'
  | 'condensed'
  | 'compact';

export interface PlaybackCapsuleLayoutPlan {
  mode: PlaybackCapsuleLayoutMode;
  /** True when the 4 inline Visual Mode buttons fit cleanly inside the right 1fr column. */
  showInlineModes: boolean;
  /** True when the compact visual mode dropdown renders the active mode label alongside its icon. */
  showModeLabel: boolean;
  /** True when Shuffle and Repeat render symmetrically inside the transport well. */
  showFullTransport: boolean;
  /** True when Spotify Connect trigger renders inline inside the right cluster. */
  showInlineConnectBtn: boolean;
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
  /** True when condensed inline volume uses a slightly narrower 48px track. */
  useCompactVolumeSlider: boolean;
  /** Available half-column pixel width on each side of the centered transport well. */
  availableHalfColumnWidth: number;
  /** Computed right cluster width budget for wide inline mode. */
  estimatedRightInlineWidth: number;
  /** Computed right cluster width budget for the currently chosen mode/controls. */
  estimatedActiveRightWidth: number;
  /** Minimum capsule width required for full 4-button wide-centered mode. */
  minCenteredWidth: number;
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

  // Wide mode container padding/gap (matches PlaybackBar.tsx spacingClasses)
  const widePadX = spacing === 'spacious' ? 40 : spacing === 'compact' ? 24 : 32;
  const wideRegionGap = spacing === 'spacious' ? 20 : spacing === 'compact' ? 8 : 14;
  // Condensed & compact container padding/gap (!px-3 / !px-2.5 and !gap-2)
  const condensedPadX = 24;
  const condensedRegionGap = 8;
  const compactPadX = 20;
  const compactRegionGap = 8;

  // Full transport well width (Shuffle + Prev + Play + Next + Repeat)
  const fallbackFullCenterW =
    spacing === 'spacious'
      ? density === 'expanded'
        ? 234
        : 226
      : spacing === 'compact'
        ? 188
        : density === 'expanded'
          ? 216
          : 208;
  const fullCenterWidth =
    measuredCenterWidth && measuredCenterWidth > 150
      ? Math.max(fallbackFullCenterW, measuredCenterWidth)
      : fallbackFullCenterW;
  const compactCenterWidth = density === 'expanded' ? 140 : 132;

  // Element upper-bound widths in PlaybackBar.tsx
  const modesGroupW = language === 'es' ? 304 : 300;
  const modeDropdownFullW = language === 'es' ? 136 : 132;
  const modeDropdownIconW = 48;
  const wideItemGap = spacing === 'spacious' ? 10 : 8;
  const condensedItemGap = 8;

  const lyricsBtnW = 28;
  const showConnectFeature = spotifyAuthenticated && !previewMode;
  const connectIconW = showConnectFeature ? 28 : 0;
  const queueBtnW = 30;
  const moreBtnW = 30;
  const volWideW = 98;
  const volCompactW = 82;

  const wideRightCount = 3 + (showConnectFeature ? 1 : 0) + 1;
  const wideRightNoBadge =
    modesGroupW +
    lyricsBtnW +
    connectIconW +
    queueBtnW +
    volWideW +
    (wideRightCount - 1) * wideItemGap;

  const deviceLabelExtraW = hasActiveConnectDeviceBadge ? 106 : 0;
  const wideRightCore =
    measuredRightInlineWidth && measuredRightInlineWidth > 260
      ? Math.max(wideRightNoBadge, measuredRightInlineWidth)
      : wideRightNoBadge;

  const safetyPad = 12;
  const wideHalfForNoBadge = wideRightCore + safetyPad;
  const wideHalfForBadge = wideRightCore + deviceLabelExtraW + safetyPad;

  const minCenteredWidth =
    widePadX + 2 * wideRegionGap + fullCenterWidth + 2 * wideHalfForNoBadge;
  const minCenteredWidthWithBadge =
    widePadX + 2 * wideRegionGap + fullCenterWidth + 2 * wideHalfForBadge;

  // Condensed mode keeps Shuffle + Prev + Play + Next + Repeat directly visible as long as
  // each flanking side cluster retains enough room for Mode + Queue + More + safety margin.
  const minCondensedSideCluster =
    modeDropdownIconW + queueBtnW + moreBtnW + 2 * condensedItemGap + safetyPad;
  const minCondensedCapsuleWidth =
    condensedPadX +
    2 * condensedRegionGap +
    fullCenterWidth +
    2 * minCondensedSideCluster;

  const centeredThreshold =
    previousMode === 'wide-centered'
      ? minCenteredWidth - HYSTERESIS_PX
      : minCenteredWidth;
  const condensedThreshold =
    previousMode === 'condensed' || previousMode === 'wide-centered'
      ? minCondensedCapsuleWidth - HYSTERESIS_PX
      : minCondensedCapsuleWidth;

  let mode: PlaybackCapsuleLayoutMode;
  if (capsuleWidth >= centeredThreshold) {
    mode = 'wide-centered';
  } else if (capsuleWidth >= condensedThreshold) {
    mode = 'condensed';
  } else {
    mode = 'compact';
  }

  const showFullTransport = mode !== 'compact';
  const activePadX =
    mode === 'wide-centered'
      ? widePadX
      : mode === 'condensed'
        ? condensedPadX
        : compactPadX;
  const activeRegionGap =
    mode === 'wide-centered'
      ? wideRegionGap
      : mode === 'condensed'
        ? condensedRegionGap
        : compactRegionGap;
  const activeCenterW = showFullTransport ? fullCenterWidth : compactCenterWidth;

  const availableHalfColumnWidth = Math.max(
    80,
    Math.floor((capsuleWidth - activePadX - 2 * activeRegionGap - activeCenterW) / 2)
  );
  const maxRightBudget = Math.max(80, availableHalfColumnWidth - safetyPad);

  if (mode === 'wide-centered') {
    const showInlineDeviceName =
      hasActiveConnectDeviceBadge && capsuleWidth >= minCenteredWidthWithBadge;
    return {
      mode,
      showInlineModes: true,
      showModeLabel: true,
      showFullTransport: true,
      showInlineConnectBtn: showConnectFeature,
      showInlineDeviceName,
      showInlineAddToPlaylist: availableHalfColumnWidth >= 244,
      showInlineFavorite: availableHalfColumnWidth >= 200,
      showInlineLyricsBtn: true,
      showInlineVolume: true,
      useCompactVolumeSlider: false,
      availableHalfColumnWidth,
      estimatedRightInlineWidth: wideRightNoBadge,
      estimatedActiveRightWidth:
        wideRightNoBadge + (showInlineDeviceName ? deviceLabelExtraW : 0),
      minCenteredWidth,
    };
  }

  // Condensed & Compact tiers ALSO render strictly inside the symmetric 3-column grid
  // (`grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`) so Play/Pause never moves off-center.
  // Progressively fold secondary right controls into the overflow popover so the right
  // cluster strictly fits inside `maxRightBudget` (`<= availableHalfColumnWidth - safetyPad`).
  const calcRightWidth = (opts: {
    modeLabel: boolean;
    lyrics: boolean;
    connect: boolean;
    volume: boolean;
    compactVol: boolean;
  }) => {
    const items: number[] = [
      opts.modeLabel ? modeDropdownFullW : modeDropdownIconW,
    ];
    if (opts.lyrics) items.push(lyricsBtnW);
    if (opts.connect) items.push(connectIconW);
    items.push(queueBtnW);
    items.push(moreBtnW);
    if (opts.volume) items.push(opts.compactVol ? volCompactW : volWideW);
    const total = items.reduce((sum, w) => sum + w, 0);
    return total + Math.max(0, items.length - 1) * condensedItemGap;
  };

  let showModeLabel = mode === 'condensed';
  let showInlineLyricsBtn = true;
  let showInlineConnectBtn = showConnectFeature && mode === 'condensed';
  let showInlineVolume = mode === 'condensed';
  let useCompactVolumeSlider = mode === 'condensed';

  // Step 1: check full condensed set (modeLabel + lyrics + connect + queue + more + volWide/volCompact)
  if (
    showInlineVolume &&
    calcRightWidth({
      modeLabel: showModeLabel,
      lyrics: showInlineLyricsBtn,
      connect: showInlineConnectBtn,
      volume: true,
      compactVol: false,
    }) <= maxRightBudget
  ) {
    useCompactVolumeSlider = false;
  } else if (
    calcRightWidth({
      modeLabel: showModeLabel,
      lyrics: showInlineLyricsBtn,
      connect: showInlineConnectBtn,
      volume: showInlineVolume,
      compactVol: true,
    }) > maxRightBudget
  ) {
    // Step 2: move Spotify Connect trigger into the More (...) popover first
    showInlineConnectBtn = false;
  }

  // Step 3: if still tight, move inline Volume into the More (...) popover
  if (
    showInlineVolume &&
    calcRightWidth({
      modeLabel: showModeLabel,
      lyrics: showInlineLyricsBtn,
      connect: showInlineConnectBtn,
      volume: true,
      compactVol: useCompactVolumeSlider,
    }) > maxRightBudget
  ) {
    showInlineVolume = false;
  }

  // Step 4: if still tight, switch mode selector to icon + chevron
  if (
    showModeLabel &&
    calcRightWidth({
      modeLabel: true,
      lyrics: showInlineLyricsBtn,
      connect: showInlineConnectBtn,
      volume: showInlineVolume,
      compactVol: useCompactVolumeSlider,
    }) > maxRightBudget
  ) {
    showModeLabel = false;
  }

  // Step 5: in extreme narrow previews, move inline Lyrics into More (...)
  if (
    showInlineLyricsBtn &&
    calcRightWidth({
      modeLabel: showModeLabel,
      lyrics: true,
      connect: showInlineConnectBtn,
      volume: showInlineVolume,
      compactVol: useCompactVolumeSlider,
    }) > maxRightBudget
  ) {
    showInlineLyricsBtn = false;
  }

  const estimatedActiveRightWidth = calcRightWidth({
    modeLabel: showModeLabel,
    lyrics: showInlineLyricsBtn,
    connect: showInlineConnectBtn,
    volume: showInlineVolume,
    compactVol: useCompactVolumeSlider,
  });

  // Left zone keeps artwork + track title/artist readable before showing secondary icons
  const minLeftTextBudget = hasCurrentTrack ? 168 : 136;
  const showInlineFavorite = availableHalfColumnWidth >= minLeftTextBudget + 34;
  const showInlineAddToPlaylist = availableHalfColumnWidth >= minLeftTextBudget + 72;

  return {
    mode,
    showInlineModes: false,
    showModeLabel,
    showFullTransport,
    showInlineConnectBtn,
    showInlineDeviceName: false,
    showInlineAddToPlaylist,
    showInlineFavorite,
    showInlineLyricsBtn,
    showInlineVolume,
    useCompactVolumeSlider,
    availableHalfColumnWidth,
    estimatedRightInlineWidth: wideRightNoBadge,
    estimatedActiveRightWidth,
    minCenteredWidth,
  };
}
