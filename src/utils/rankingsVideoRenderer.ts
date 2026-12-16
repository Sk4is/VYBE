import type { ComputedAlbumRanking } from './rankingsLogic';
import { getRatingColorSpec, RATING_COLOR_STOPS } from './ratingColors';
import { getShowcaseAlbumHighlights, type ShowcaseTrackItem } from './rankingsExtendedLogic';
import {
  drawCanvasSpeakerIndicator,
  getVideoAccentHexForScore,
  type VideoExportTimelineState,
} from './rankingsVideoExport';
import {
  drawCanvasAlbumArtAtmosphere,
  type ShowcasePaletteTheme,
} from './showcasePalette';
import { computeRatingScaleMarkerPosition } from '../components/rankings/RatingVisuals';
import {
  buildTrackBadgeFont,
  buildTrackNumFont,
  buildTrackTitleFont,
  computeTracklistGridLayout,
  computeTrackRowLayout,
} from './shareTrackRowLayout';

export type VideoRatioMode = 'compact' | 'square' | 'portrait' | 'landscape';

export interface VideoFrameDimensions {
  w: number;
  h: number;
}

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawGlassSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill = 'rgba(12, 14, 24, 0.32)',
  border = 'rgba(255, 255, 255, 0.18)'
): void {
  ctx.save();
  ctx.fillStyle = fill;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

export function truncateCanvasLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number
): string {
  if (maxW <= 10) return '…';
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxW) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = truncateCanvasLine(ctx, lines[maxLines - 1], maxW);
  }
  return lines;
}

export function drawCoverArtworkTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  radius: number,
  fallbackTitle: string
): void {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, size, size, radius);
  ctx.fillStyle = 'rgba(14, 16, 28, 0.92)';
  ctx.fill();
  ctx.clip();

  if (img && img.naturalWidth > 0) {
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#181a24';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `700 ${Math.round(size * 0.28)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackTitle.slice(0, 2).toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, x, y, size, size, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawScoreRingFast(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  score: number | null,
  formattedText: string,
  progress: number,
  settleGlow = 0
): void {
  const target = score !== null && Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0;
  const current = progress >= 0.999 ? target : target * progress;
  const spec = getRatingColorSpec(score !== null ? current : 0);

  ctx.save();
  if (settleGlow > 0.05 && score !== null) {
    // Lightweight soft concentric halo (much faster than shadowBlur at 30fps)
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = spec.glowRgba;
    ctx.globalAlpha = 0.22 * settleGlow;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 12, 22, 0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const strokeW = Math.max(5, Math.round(radius * 0.13));
  const arcR = radius - strokeW * 0.85;
  ctx.beginPath();
  ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = strokeW;
  ctx.stroke();

  if (score !== null && current > 0) {
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + (Math.PI * 2 * Math.min(10, current)) / 10;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, startAngle, endAngle);
    ctx.strokeStyle = spec.hex;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(radius * 0.54)}px "Outfit", sans-serif`;
  const valStr =
    score === null
      ? '—'
      : progress >= 0.999
        ? formattedText
        : current.toFixed(2);
  ctx.fillText(valStr, cx, cy - radius * 0.08);

  ctx.fillStyle = 'rgba(228, 228, 231, 0.78)';
  ctx.font = `600 ${Math.max(10, Math.round(radius * 0.21))}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('/ 10', cx, cy + radius * 0.42);
  ctx.restore();
}

export function drawFlooredScaleBarFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  score: number | null
): void {
  const hasScore = score !== null && Number.isFinite(score);
  const clampedScore = hasScore ? Math.max(0, Math.min(10, score)) : 0;
  const markerPos = hasScore
    ? computeRatingScaleMarkerPosition(clampedScore, 4)
    : null;

  const innerPad = 5;
  const gap = 4;
  const innerW = width - innerPad * 2;
  const segW = (innerW - gap * 10) / 11;
  const segH = height - innerPad * 2;

  ctx.save();
  drawGlassSurface(
    ctx,
    x,
    y,
    width,
    height,
    12,
    'rgba(10, 12, 22, 0.36)',
    'rgba(255, 255, 255, 0.16)'
  );

  for (let i = 0; i < RATING_COLOR_STOPS.length; i += 1) {
    const stop = RATING_COLOR_STOPS[i];
    const spec = getRatingColorSpec(stop.score);
    const sx = x + innerPad + i * (segW + gap);
    const sy = y + innerPad;
    const isActiveBlock = markerPos !== null && stop.score === markerPos.activeCategory;

    ctx.globalAlpha = hasScore ? (isActiveBlock ? 1 : 0.72) : 0.9;
    const drawY = isActiveBlock ? sy - 1.5 : sy;
    const drawH = isActiveBlock ? segH + 3 : segH;
    ctx.fillStyle = stop.hex;
    drawRoundedRectPath(ctx, sx, drawY, segW, drawH, 5);
    ctx.fill();

    if (isActiveBlock) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 1.75;
      ctx.stroke();
    }

    ctx.fillStyle = spec.solidTextHex;
    ctx.font = `800 ${Math.max(11, Math.round(segH * 0.48))}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(stop.score), sx + segW / 2, drawY + drawH / 2 + 0.5);
  }

  if (hasScore && markerPos) {
    ctx.globalAlpha = 1;
    const markerX =
      x + innerPad + (markerPos.gridPct / 100) * innerW + markerPos.gapOffsetPx;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, markerX - 1.5, y + 1, 3, height - 2, 1.5);
    ctx.fill();
  }

  ctx.restore();
}

function drawTrackPillFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  score: number | null,
  fontSizeOverride?: number
): void {
  ctx.save();
  const fontSize = fontSizeOverride ?? Math.max(10, Math.round(h * 0.50));
  if (score !== null && Number.isFinite(score)) {
    const spec = getRatingColorSpec(score);
    ctx.fillStyle = spec.hex;
    drawRoundedRectPath(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.fillStyle = spec.solidTextHex;
    ctx.font = buildTrackBadgeFont(fontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(score.toFixed(1), x + w / 2, y + h / 2 + 0.5);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    drawRoundedRectPath(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(228,228,231,0.72)';
    ctx.font = `600 ${Math.max(10, Math.round(h * 0.46))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('—', x + w / 2, y + h / 2);
  }
  ctx.restore();
}

function drawCategoryBadgeFast(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  label: string,
  score: number | null,
  align: 'left' | 'center' | 'right' = 'center',
  fontSize = 13,
  alpha = 1
): void {
  if (!label || score === null || !Number.isFinite(score) || alpha <= 0.01) return;
  const spec = getRatingColorSpec(score);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `800 ${fontSize}px "Outfit", sans-serif`;
  const textW = ctx.measureText(label).width;
  const badgeW = textW + 22;
  const badgeH = Math.round(fontSize * 1.85);
  const bx = align === 'center' ? cx - badgeW / 2 : align === 'right' ? cx - badgeW : cx;

  ctx.fillStyle = spec.hex;
  drawRoundedRectPath(ctx, bx, y, badgeW, badgeH, 8);
  ctx.fill();

  ctx.fillStyle = spec.solidTextHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + badgeW / 2, y + badgeH / 2 + 0.5);
  ctx.restore();
}

export function computeAlbumVideoDimensions(
  ratio: VideoRatioMode,
  trackCount: number,
  hasHighlights: boolean
): VideoFrameDimensions {
  if (ratio === 'square') return { w: 720, h: 720 };
  if (ratio === 'portrait') return { w: 720, h: 1280 };
  if (ratio === 'landscape') return { w: 1280, h: 720 };

  // Compact ratio: exact even dimensions tailored to content with crisp row breathing room
  const capped = Math.min(28, trackCount);
  const grid = computeTracklistGridLayout({
    ratio: 'compact',
    trackCount: capped,
    containerW: 720 - 64 - 32,
    availH: 2000,
    scale: 720 / 1080,
  });
  const rowsPerCol = grid.useTwoCols ? Math.ceil(capped / 2) : Math.max(1, capped);
  const listH = 44 + rowsPerCol * grid.rowH + Math.max(0, rowsPerCol - 1) * grid.rowGap + 14;
  const hlH = hasHighlights ? 62 : 0;
  const rawH = Math.max(540, Math.min(1160, 32 + 34 + 174 + 14 + 40 + 14 + listH + hlH + 34 + 28));
  return { w: 720, h: rawH % 2 === 0 ? rawH : rawH + 1 };
}

/**
 * Pre-renders the 5-layer album-art atmospheric backdrop ONCE onto an offscreen canvas
 * so every video frame blits cleanly in <1ms without re-running gradients/noise 450 times.
 */
export function createCachedVideoBackdropCanvas(
  w: number,
  h: number,
  img: HTMLImageElement | null,
  theme: ShowcasePaletteTheme,
  accentGlowRgba?: string | null
): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (octx) {
    drawCanvasAlbumArtAtmosphere(octx, w, h, img, theme, accentGlowRgba);
  }
  return off;
}

export interface AlbumVideoRenderContext {
  album: ComputedAlbumRanking;
  tracks: ShowcaseTrackItem[];
  img: HTMLImageElement | null;
  backdropCanvas: HTMLCanvasElement;
  theme: ShowcasePaletteTheme;
  ratio: VideoRatioMode;
  timeline: VideoExportTimelineState;
  showBranding: boolean;
  catLabel: string;
  speakerTrackLabel: string | null;
  labels: {
    eyebrow: string;
    songsWord: string;
    ratedWord: string;
    bestTrackWord: string;
    lowestTrackWord: string;
    provisionalStatus: string;
    completedStatus: string;
    moreTracksLabel: (count: number) => string;
  };
}

export function renderAlbumVideoFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rc: AlbumVideoRenderContext
): void {
  const { album, tracks, img, theme, ratio, timeline, showBranding, catLabel, labels } = rc;
  const highlights = getShowcaseAlbumHighlights(tracks);
  const hasHighlights =
    highlights.bestTracks.length > 0 || highlights.lowestTracks.length > 0;
  const accentHex = getVideoAccentHexForScore(album.averageScore, theme.accentHex);

  // 1. Pre-rendered Blurred Album Art Backdrop with smooth zoom & fade-in
  ctx.save();
  ctx.fillStyle = theme.deepHex || '#07080f';
  ctx.fillRect(0, 0, w, h);

  ctx.globalAlpha = timeline.backdropAlpha;
  const zoom = timeline.backdropZoom;
  const dw = w * zoom;
  const dh = h * zoom;
  ctx.drawImage(rc.backdropCanvas, (w - dw) / 2, (h - dh) / 2, dw, dh);

  // Gentle ambient lighting breath during Stage 3 & 4 (lightweight single alpha pass)
  if (timeline.ambientGlowPulse > 0.01) {
    ctx.globalAlpha = 0.08 * timeline.ambientGlowPulse;
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  const pad = ratio === 'landscape' ? 40 : ratio === 'portrait' ? 36 : 32;
  const contentW = w - pad * 2;
  const totalTracks = album.totalTracks ?? Math.max(album.ratedTracksCount, tracks.length);
  const statusStr =
    album.status === 'provisional' ? labels.provisionalStatus : labels.completedStatus;

  // 2. Top Eyebrow + Speaker Wave Indicator + Optional VYBE Branding
  ctx.save();
  ctx.globalAlpha = Math.max(0.4, timeline.backdropAlpha);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(labels.eyebrow.toUpperCase(), pad, pad + 12);

  // Speaker indicator positioned unobtrusively top-right (left of VYBE watermark if shown)
  const speakerX = showBranding ? w - pad - 68 : w - pad;
  drawCanvasSpeakerIndicator(ctx, {
    x: speakerX,
    y: pad - 2,
    align: 'right',
    audible: timeline.speakerWavesActive,
    phaseRad: timeline.speakerPhase,
    accentHex,
    trackLabel: rc.speakerTrackLabel,
    alpha: Math.min(1, timeline.compositionAlpha * 1.1),
  });

  if (showBranding) {
    ctx.globalAlpha = timeline.brandingAlpha;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 17px "Outfit", sans-serif';
    ctx.fillText('VYBE', w - pad, pad + 12);
  }
  ctx.restore();

  const videoScale = 720 / 1080;

  const measureCompactRowWidths = (items: ShowcaseTrackItem[], rowH: number) => {
    const probe = computeTrackRowLayout({
      colX: 0,
      rowY: 0,
      colW: 320,
      rowH,
      scale: videoScale,
    });
    ctx.save();
    ctx.font = buildTrackNumFont(probe.numFontSize);
    let maxNumW = Math.max(
      ctx.measureText('00').width,
      ctx.measureText('88').width
    );
    for (const item of items) {
      maxNumW = Math.max(
        maxNumW,
        ctx.measureText(String(item.trackNumber).padStart(2, '0')).width
      );
    }
    ctx.font = buildTrackBadgeFont(probe.badgeFontSize);
    const maxScoreW = Math.max(
      ctx.measureText('10.0').width,
      ctx.measureText('8.8').width
    );
    ctx.restore();
    return { measuredNumWidth: maxNumW, measuredMaxScoreWidth: maxScoreW };
  };

  const drawCompactTrackRow = (
    tr: ShowcaseTrackItem,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    measured?: { measuredNumWidth: number; measuredMaxScoreWidth: number }
  ) => {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    drawRoundedRectPath(ctx, rx, ry, rw, rh, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const m = computeTrackRowLayout({
      colX: rx,
      rowY: ry,
      colW: rw,
      rowH: rh,
      scale: videoScale,
      measuredNumWidth: measured?.measuredNumWidth,
      measuredMaxScoreWidth: measured?.measuredMaxScoreWidth,
    });

    drawTrackPillFast(
      ctx,
      m.badgeX,
      m.badgeY,
      m.badgeW,
      m.badgeH,
      tr.rated && tr.score !== null ? tr.score : null,
      m.badgeFontSize
    );

    const rowCenterY = ry + rh / 2;
    ctx.fillStyle = 'rgba(228, 228, 231, 0.66)';
    ctx.font = buildTrackNumFont(m.numFontSize);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(tr.trackNumber).padStart(2, '0'), m.numColX, rowCenterY + 0.5);

    ctx.fillStyle = tr.rated ? '#FFFFFF' : 'rgba(212, 212, 216, 0.62)';
    ctx.font = buildTrackTitleFont(m.titleFontSize);
    ctx.fillText(
      truncateCanvasLine(ctx, tr.title, m.titleMaxW),
      m.titleX,
      rowCenterY
    );
    ctx.restore();
  };

  const drawCompactHighlights = (hx: number, hy: number, hw: number, bh = 54) => {
    const hasBest = highlights.bestTracks.length > 0;
    const hasLow = highlights.lowestTracks.length > 0;
    if (!hasBest && !hasLow) return;
    const twoCols = hasBest && hasLow && hw >= 460;
    const gap = 12;
    const iw = twoCols ? (hw - gap) / 2 : hw;

    const drawOne = (
      bx: number,
      label: string,
      color: string,
      list: ShowcaseTrackItem[]
    ) => {
      drawGlassSurface(ctx, bx, hy, iw, bh, 12, 'rgba(12, 14, 24, 0.34)', 'rgba(255, 255, 255, 0.16)');
      const pillW = 46;
      const pillH = 24;
      drawTrackPillFast(ctx, bx + iw - pillW - 10, hy + (bh - pillH) / 2, pillW, pillH, list[0]?.score ?? null);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = color;
      ctx.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(label.toUpperCase(), bx + 12, hy + 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px "Outfit", sans-serif';
      ctx.fillText(
        truncateCanvasLine(ctx, list.map((b) => b.title).join(' · '), iw - pillW - 30),
        bx + 12,
        hy + 26
      );
    };

    if (twoCols) {
      drawOne(hx, labels.bestTrackWord, '#6ee7b7', highlights.bestTracks);
      drawOne(hx + iw + gap, labels.lowestTrackWord, 'rgba(228, 228, 231, 0.78)', highlights.lowestTracks);
    } else {
      drawOne(
        hx,
        hasBest ? labels.bestTrackWord : labels.lowestTrackWord,
        hasBest ? '#6ee7b7' : 'rgba(228, 228, 231, 0.78)',
        hasBest ? highlights.bestTracks : highlights.lowestTracks
      );
    }
  };

  /* ------------------------------------------------------------------------ */
  /* FORMAT 1: LANDSCAPE 16:9 (1280x720)                                      */
  /* ------------------------------------------------------------------------ */
  if (ratio === 'landscape') {
    const topY = pad + 34;
    const colGap = 24;
    const leftW = 410;
    const rightX = pad + leftW + colGap;
    const rightW = contentW - leftW - colGap;
    const panelH = h - topY - pad;

    // Left Hero Card
    ctx.save();
    ctx.globalAlpha = timeline.compositionAlpha;
    drawGlassSurface(ctx, pad, topY, leftW, panelH, 22);

    ctx.save();
    ctx.globalAlpha = timeline.headerAlpha;
    ctx.translate(0, timeline.headerTranslateY);
    const artSize = 186;
    drawCoverArtworkTile(ctx, img, pad + (leftW - artSize) / 2, topY + 20, artSize, 16, album.title);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 24px "Outfit", sans-serif';
    const titleLines = wrapCanvasLines(ctx, album.title, leftW - 36, 2);
    let ty = topY + 20 + artSize + 14;
    for (const line of titleLines) {
      ctx.fillText(line, pad + leftW / 2, ty);
      ty += 28;
    }

    ctx.fillStyle = 'rgba(228, 228, 231, 0.88)';
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateCanvasLine(
        ctx,
        `${album.artistName}${album.releaseYear ? ` · ${album.releaseYear}` : ''}`,
        leftW - 36
      ),
      pad + leftW / 2,
      ty + 2
    );
    ty += 22;

    ctx.fillStyle = 'rgba(212, 212, 216, 0.76)';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateCanvasLine(ctx, statusStr, leftW - 36), pad + leftW / 2, ty + 2);
    ctx.restore();

    const scoreCy = topY + panelH - 120;
    drawScoreRingFast(
      ctx,
      pad + leftW / 2 - (catLabel ? 56 : 0),
      scoreCy,
      46,
      album.averageScore,
      album.formattedAverage ?? '—',
      timeline.scoreProgress,
      timeline.settleEmphasis
    );
    if (catLabel) {
      drawCategoryBadgeFast(
        ctx,
        pad + leftW / 2 + 6,
        scoreCy - 12,
        catLabel,
        album.averageScore,
        'left',
        13,
        timeline.categoryAlpha
      );
    }

    drawFlooredScaleBarFast(ctx, pad + 18, topY + panelH - 56, leftW - 36, 38, timeline.animatedScore);
    ctx.restore();

    // Right Tracklist Panel
    ctx.save();
    ctx.globalAlpha = Math.max(0.08, timeline.tracklistAlpha);
    drawGlassSurface(ctx, rightX, topY, rightW, panelH, 22);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${tracks.length} ${labels.songsWord.toUpperCase()}`, rightX + 20, topY + 16);
    ctx.textAlign = 'right';
    ctx.fillText(`${album.ratedTracksCount}/${totalTracks} ${labels.ratedWord.toUpperCase()}`, rightX + rightW - 20, topY + 16);
    ctx.textAlign = 'left';

    const listTopY = topY + 42;
    const listAvailH = panelH - 42 - (hasHighlights ? 72 : 16);
    const grid = computeTracklistGridLayout({
      ratio: 'landscape',
      trackCount: tracks.length,
      containerW: rightW - 40,
      availH: listAvailH,
      scale: videoScale,
    });
    const visibleTracks = tracks.slice(
      0,
      grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
    );
    const splitAt = grid.useTwoCols ? Math.ceil(visibleTracks.length / 2) : visibleTracks.length;
    const measuredWidths = measureCompactRowWidths(visibleTracks, grid.rowH);
    const startRowY = listTopY + grid.verticalOffsetY;

    for (let i = 0; i < splitAt; i += 1) {
      drawCompactTrackRow(
        visibleTracks[i],
        rightX + 20,
        startRowY + i * (grid.rowH + grid.rowGap),
        grid.colW,
        grid.rowH,
        measuredWidths
      );
    }
    if (grid.useTwoCols) {
      for (let j = splitAt; j < visibleTracks.length; j += 1) {
        drawCompactTrackRow(
          visibleTracks[j],
          rightX + 20 + grid.colW + grid.colGap,
          startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
          grid.colW,
          grid.rowH,
          measuredWidths
        );
      }
    }

    if (hasHighlights) {
      ctx.globalAlpha = timeline.highlightsAlpha;
      drawCompactHighlights(rightX + 20, topY + panelH - 68, rightW - 40, 52);
    }
    ctx.restore();
    return;
  }

  /* ------------------------------------------------------------------------ */
  /* FORMAT 2: PORTRAIT STORY 9:16 (720x1280)                                 */
  /* ------------------------------------------------------------------------ */
  if (ratio === 'portrait') {
    const heroY = pad + 36;
    ctx.save();
    ctx.globalAlpha = timeline.headerAlpha;
    ctx.translate(0, timeline.headerTranslateY);
    const artSize = 232;
    drawCoverArtworkTile(ctx, img, (w - artSize) / 2, heroY, artSize, 18, album.title);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px "Outfit", sans-serif';
    const titleLines = wrapCanvasLines(ctx, album.title, contentW - 24, 2);
    let curY = heroY + artSize + 18;
    for (const line of titleLines) {
      ctx.fillText(line, w / 2, curY);
      curY += 34;
    }

    ctx.fillStyle = 'rgba(228, 228, 231, 0.9)';
    ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateCanvasLine(
        ctx,
        `${album.artistName}${album.releaseYear ? ` · ${album.releaseYear}` : ''}`,
        contentW - 24
      ),
      w / 2,
      curY + 4
    );
    curY += 26;

    ctx.fillStyle = 'rgba(212, 212, 216, 0.78)';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateCanvasLine(ctx, statusStr, contentW - 24), w / 2, curY + 2);
    ctx.restore();

    const scorePanelY = heroY + artSize + 128;
    const scorePanelH = 112;
    ctx.save();
    ctx.globalAlpha = timeline.compositionAlpha;
    drawGlassSurface(ctx, pad, scorePanelY, contentW, scorePanelH, 18);
    const ringR = 44;
    const ringCx = w / 2 - (catLabel ? 68 : 0);
    const ringCy = scorePanelY + scorePanelH / 2;
    drawScoreRingFast(
      ctx,
      ringCx,
      ringCy,
      ringR,
      album.averageScore,
      album.formattedAverage ?? '—',
      timeline.scoreProgress,
      timeline.settleEmphasis
    );
    if (catLabel) {
      drawCategoryBadgeFast(
        ctx,
        ringCx + ringR + 20,
        ringCy - 14,
        catLabel,
        album.averageScore,
        'left',
        14,
        timeline.categoryAlpha
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(228, 228, 231, 0.8)';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `${album.ratedTracksCount}/${totalTracks} ${labels.ratedWord}`,
        ringCx + ringR + 20,
        ringCy + 18
      );
    }

    const scaleY = scorePanelY + scorePanelH + 14;
    drawFlooredScaleBarFast(ctx, pad, scaleY, contentW, 40, timeline.animatedScore);
    ctx.restore();

    const listBoxY = scaleY + 40 + 14;
    const bottomReserved = pad + 26 + (hasHighlights ? 68 : 0);
    const listBoxH = Math.max(220, h - bottomReserved - listBoxY);

    ctx.save();
    ctx.globalAlpha = Math.max(0.06, timeline.tracklistAlpha);
    drawGlassSurface(ctx, pad, listBoxY, contentW, listBoxH, 18);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${tracks.length} ${labels.songsWord.toUpperCase()}`, pad + 16, listBoxY + 14);
    ctx.textAlign = 'right';
    ctx.fillText(`${album.ratedTracksCount}/${totalTracks} ${labels.ratedWord.toUpperCase()}`, pad + contentW - 16, listBoxY + 14);
    ctx.textAlign = 'left';

    const capped = tracks.slice(0, 24);
    const innerTop = listBoxY + 38;
    const innerH = listBoxH - 52;
    const grid = computeTracklistGridLayout({
      ratio: 'portrait',
      trackCount: capped.length,
      containerW: contentW - 32,
      availH: innerH,
      scale: videoScale,
    });
    const visibleTracks = capped.slice(
      0,
      grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
    );
    const splitAt = grid.useTwoCols ? Math.ceil(visibleTracks.length / 2) : visibleTracks.length;
    const measuredWidths = measureCompactRowWidths(visibleTracks, grid.rowH);
    const startRowY = innerTop + grid.verticalOffsetY;

    for (let i = 0; i < splitAt; i += 1) {
      drawCompactTrackRow(
        visibleTracks[i],
        pad + 16,
        startRowY + i * (grid.rowH + grid.rowGap),
        grid.colW,
        grid.rowH,
        measuredWidths
      );
    }
    if (grid.useTwoCols) {
      for (let j = splitAt; j < visibleTracks.length; j += 1) {
        drawCompactTrackRow(
          visibleTracks[j],
          pad + 16 + grid.colW + grid.colGap,
          startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
          grid.colW,
          grid.rowH,
          measuredWidths
        );
      }
    }
    ctx.restore();

    if (hasHighlights) {
      ctx.save();
      ctx.globalAlpha = timeline.highlightsAlpha;
      drawCompactHighlights(pad, listBoxY + listBoxH + 12, contentW, 54);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = timeline.brandingAlpha * 0.85;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      showBranding ? 'VYBE · Personal Music Rankings' : 'Personal Music Rankings',
      w / 2,
      h - pad - 4
    );
    ctx.restore();
    return;
  }

  /* ------------------------------------------------------------------------ */
  /* FORMAT 3 & 4: COMPACT (dynamic tight) & SQUARE 1:1 (720x720)             */
  /* ------------------------------------------------------------------------ */
  const heroY = pad + 34;
  const heroH = 174;

  ctx.save();
  ctx.globalAlpha = timeline.compositionAlpha;
  drawGlassSurface(ctx, pad, heroY, contentW, heroH, 20);

  ctx.save();
  ctx.globalAlpha = timeline.headerAlpha;
  ctx.translate(0, timeline.headerTranslateY);
  const artSize = heroH - 32;
  drawCoverArtworkTile(ctx, img, pad + 16, heroY + 16, artSize, 14, album.title);

  const ringR = 48;
  const ringCx = pad + contentW - 18 - ringR;
  const ringCy = heroY + heroH / 2 - (catLabel ? 11 : 0);

  const textX = pad + 16 + artSize + 18;
  const maxTitleW = ringCx - ringR - 18 - textX;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px "Outfit", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasLines(ctx, album.title, maxTitleW, 2);
  let curY = heroY + 24;
  for (const line of titleLines) {
    ctx.fillText(line, textX, curY);
    curY += 28;
  }

  ctx.fillStyle = 'rgba(228, 228, 231, 0.9)';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    truncateCanvasLine(
      ctx,
      `${album.artistName}${album.releaseYear ? ` · ${album.releaseYear}` : ''}`,
      maxTitleW
    ),
    textX,
    curY + 4
  );
  curY += 26;

  ctx.fillStyle = 'rgba(212, 212, 216, 0.78)';
  ctx.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(truncateCanvasLine(ctx, statusStr, maxTitleW), textX, curY + 2);
  ctx.restore();

  drawScoreRingFast(
    ctx,
    ringCx,
    ringCy,
    ringR,
    album.averageScore,
    album.formattedAverage ?? '—',
    timeline.scoreProgress,
    timeline.settleEmphasis
  );
  if (catLabel) {
    drawCategoryBadgeFast(
      ctx,
      ringCx,
      ringCy + ringR + 6,
      catLabel,
      album.averageScore,
      'center',
      12.5,
      timeline.categoryAlpha
    );
  }

  const scaleY = heroY + heroH + 14;
  const scaleH = 40;
  drawFlooredScaleBarFast(ctx, pad, scaleY, contentW, scaleH, timeline.animatedScore);
  ctx.restore();

  const listBoxY = scaleY + scaleH + 14;
  const bottomReserved = pad + 26 + (hasHighlights ? 66 : 0);
  const listBoxH = Math.max(120, h - bottomReserved - listBoxY);

  ctx.save();
  ctx.globalAlpha = Math.max(0.06, timeline.tracklistAlpha);
  drawGlassSurface(ctx, pad, listBoxY, contentW, listBoxH, 18);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${tracks.length} ${labels.songsWord.toUpperCase()}`, pad + 16, listBoxY + 13);
  ctx.textAlign = 'right';
  ctx.fillText(`${album.ratedTracksCount}/${totalTracks} ${labels.ratedWord.toUpperCase()}`, pad + contentW - 16, listBoxY + 13);
  ctx.textAlign = 'left';

  const capped = tracks.slice(0, 28);
  const innerTop = listBoxY + 36;
  const innerAvailH = listBoxH - 48;
  const grid = computeTracklistGridLayout({
    ratio: ratio === 'square' ? 'square' : 'compact',
    trackCount: capped.length,
    containerW: contentW - 32,
    availH: innerAvailH,
    scale: videoScale,
  });
  const visibleTracks = capped.slice(
    0,
    grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
  );
  const splitAt = grid.useTwoCols ? Math.ceil(visibleTracks.length / 2) : visibleTracks.length;
  const measuredWidths = measureCompactRowWidths(visibleTracks, grid.rowH);
  const startRowY = innerTop + grid.verticalOffsetY;

  for (let i = 0; i < splitAt; i += 1) {
    drawCompactTrackRow(
      visibleTracks[i],
      pad + 16,
      startRowY + i * (grid.rowH + grid.rowGap),
      grid.colW,
      grid.rowH,
      measuredWidths
    );
  }
  if (grid.useTwoCols) {
    for (let j = splitAt; j < visibleTracks.length; j += 1) {
      drawCompactTrackRow(
        visibleTracks[j],
        pad + 16 + grid.colW + grid.colGap,
        startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
        grid.colW,
        grid.rowH,
        measuredWidths
      );
    }
  }

  if (tracks.length > visibleTracks.length) {
    ctx.fillStyle = 'rgba(228, 228, 231, 0.72)';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      labels.moreTracksLabel(tracks.length - visibleTracks.length),
      pad + contentW / 2,
      listBoxY + listBoxH - 14
    );
    ctx.textAlign = 'left';
  }
  ctx.restore();

  if (hasHighlights) {
    ctx.save();
    ctx.globalAlpha = timeline.highlightsAlpha;
    drawCompactHighlights(pad, listBoxY + listBoxH + 12, contentW, 54);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = timeline.brandingAlpha * 0.85;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    showBranding ? 'VYBE · Personal Music Rankings' : 'Personal Music Rankings',
    w / 2,
    h - pad - 4
  );
  ctx.restore();
}
