import {
  Check,
  Download,
  Film,
  Loader2,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, TrackRatingRecord } from '../../types/music';
import {
  assignAlbumToTier,
  buildAlbumTierBoard,
  buildTopNCountdown,
  computeAlbumComparison,
  easeOutQuart,
  getShowcaseAlbumHighlights,
  TIER_LIST_META,
  type CountdownEntry,
  type CountdownLimit,
  type CountdownTargetType,
  type ShowcaseTrackItem,
} from '../../utils/rankingsExtendedLogic';
import { DEFAULT_TIER_THRESHOLDS, tenthsToScore } from '../../utils/rankingsLogic';
import {
  getRatingColorSpec,
  RATING_COLOR_STOPS,
} from '../../utils/ratingColors';
import {
  buildFallbackShowcaseTheme,
  loadImageForCanvas,
  resolveShowcasePaletteTheme,
  type ShowcasePaletteTheme,
} from '../../utils/showcasePalette';

export type ShareTemplateKind = 'album' | 'top' | 'tier' | 'compare';
export type ShareAspectRatio = 'portrait' | 'card' | 'landscape';

export interface RankingsSharePayload {
  template: ShareTemplateKind;
  album?: ComputedAlbumRanking;
  showcaseTracks?: ShowcaseTrackItem[];
  topTarget?: CountdownTargetType;
  topLimit?: CountdownLimit;
  compareLeft?: ComputedAlbumRanking;
  compareRight?: ComputedAlbumRanking;
}

interface RankingsShareModalProps {
  payload: RankingsSharePayload | null;
  onClose: () => void;
}

const RATIO_DIMS: Record<ShareAspectRatio, { w: number; h: number }> = {
  portrait: { w: 1080, h: 1920 },
  card: { w: 1080, h: 1350 },
  landscape: { w: 1920, h: 1080 },
};

export function isWebmRecordingSupported(): {
  supported: boolean;
  mimeType: string;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, mimeType: '' };
  }
  const hasCapture =
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  if (!hasCapture || !hasRecorder) {
    return { supported: false, mimeType: '' };
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return { supported: true, mimeType: mime };
      }
    } catch {
      // Check next mime candidate
    }
  }
  return { supported: false, mimeType: '' };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number
): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapLines(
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
    lines[maxLines - 1] = truncateLine(ctx, lines[maxLines - 1], maxW);
  }
  return lines;
}

function drawArtworkTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  radius: number,
  fallbackText: string
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (img) {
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
    ctx.fillText(fallbackText.slice(0, 2).toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: ShowcasePaletteTheme
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, theme.primaryHex);
  grad.addColorStop(0.55, theme.secondaryHex);
  grad.addColorStop(1, '#06070c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const glow1 = ctx.createRadialGradient(
    w * 0.22,
    h * 0.18,
    10,
    w * 0.22,
    h * 0.18,
    Math.max(w, h) * 0.55
  );
  glow1.addColorStop(0, theme.glowRgba);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  // Scrim for guaranteed readable typography
  ctx.fillStyle = 'rgba(5, 6, 12, 0.58)';
  ctx.fillRect(0, 0, w, h);
}

function drawCanvasCircularScore(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  score: number | null,
  formattedText: string,
  progress = 1
) {
  const target = score !== null && Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0;
  const current = progress >= 0.999 ? target : target * progress;
  const spec = getRatingColorSpec(target);

  ctx.save();
  // Dark core
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 10, 18, 0.82)';
  ctx.fill();

  // Base track ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Active score arc
  if (score !== null && current > 0) {
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + (Math.PI * 2 * Math.min(10, current)) / 10;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 6, startAngle, endAngle);
    ctx.strokeStyle = spec.hex;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(radius * 0.56)}px "Outfit", sans-serif`;
  const valStr =
    score === null
      ? '—'
      : progress >= 0.999
        ? formattedText
        : current.toFixed(2);
  ctx.fillText(valStr, cx, cy - 6);

  ctx.fillStyle = 'rgba(212, 212, 216, 0.72)';
  ctx.font = `600 ${Math.round(radius * 0.22)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('/ 10', cx, cy + radius * 0.42);
  ctx.restore();
}

function drawCanvasRatingScaleBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  score: number | null
) {
  const hasScore = score !== null && Number.isFinite(score);
  const clampedScore = hasScore ? Math.max(0, Math.min(10, score)) : 0;
  const activeSpec = hasScore ? getRatingColorSpec(clampedScore) : null;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 9, 17, 0.44)';
  drawRoundedRect(ctx, x, y, width, height, 14);
  ctx.fill();

  const innerPad = 6;
  const gap = 5;
  const segW = (width - innerPad * 2 - gap * 10) / 11;
  const segH = height - innerPad * 2;

  for (let i = 0; i < RATING_COLOR_STOPS.length; i += 1) {
    const stop = RATING_COLOR_STOPS[i];
    const spec = getRatingColorSpec(stop.score);
    const sx = x + innerPad + i * (segW + gap);
    const sy = y + innerPad;

    ctx.save();
    ctx.fillStyle = stop.hex;
    drawRoundedRect(ctx, sx, sy, segW, segH, 7);
    ctx.fill();

    ctx.fillStyle = spec.solidTextHex;
    ctx.font = `800 ${Math.round(segH * 0.48)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(stop.score), sx + segW / 2, sy + segH / 2 + 1);
    ctx.restore();
  }

  if (hasScore && activeSpec) {
    const markerX =
      x + innerPad + segW / 2 + clampedScore * (segW + gap);
    ctx.save();
    ctx.shadowColor = activeSpec.strongGlowRgba;
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(markerX - 1.5, y + 2, 3, height - 4);
    ctx.restore();
  }

  ctx.restore();
}

function drawCanvasTrackPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  score: number | null
) {
  ctx.save();
  if (score !== null && Number.isFinite(score)) {
    const spec = getRatingColorSpec(score);
    ctx.fillStyle = spec.hex;
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = spec.solidTextHex;
    ctx.font = `800 ${Math.round(h * 0.56)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(score.toFixed(1), x + w / 2, y + h / 2 + 1);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(161,161,170,0.85)';
    ctx.font = `600 ${Math.round(h * 0.5)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('—', x + w / 2, y + h / 2);
  }
  ctx.restore();
}

export function RankingsShareModal({
  payload,
  onClose,
}: RankingsShareModalProps) {
  const {
    computedAlbums,
    songRatingsList,
    rankingPreferences,
    activePalette,
  } = useVybe();
  const { t, language } = useTranslation();

  const [template, setTemplate] = useState<ShareTemplateKind>('album');
  const [ratio, setRatio] = useState<ShareAspectRatio>('card');
  const [showBranding, setShowBranding] = useState(true);
  const [topTarget, setTopTarget] = useState<CountdownTargetType>('albums');
  const [topLimit, setTopLimit] = useState<CountdownLimit>(5);

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const [webmBusy, setWebmBusy] = useState(false);
  const [webmProgress, setWebmProgress] = useState(0);
  const [webmBlobUrl, setWebmBlobUrl] = useState<string | null>(null);
  const webmAbortRef = useRef(false);

  const webmSupport = useMemo(() => isWebmRecordingSupported(), []);

  useEffect(() => {
    if (!payload) return;
    setTemplate(payload.template);
    if (payload.topTarget) setTopTarget(payload.topTarget);
    if (payload.topLimit) setTopLimit(payload.topLimit);
    setWebmBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    webmAbortRef.current = false;
  }, [payload]);

  useEffect(() => {
    return () => {
      webmAbortRef.current = true;
      if (webmBlobUrl) URL.revokeObjectURL(webmBlobUrl);
    };
  }, [webmBlobUrl]);

  const activeAlbum = useMemo(
    () => payload?.album ?? computedAlbums.eligibleAlbums[0] ?? null,
    [payload?.album, computedAlbums.eligibleAlbums]
  );

  const compareLeft = useMemo(
    () =>
      payload?.compareLeft ?? computedAlbums.eligibleAlbums[0] ?? null,
    [payload?.compareLeft, computedAlbums.eligibleAlbums]
  );

  const compareRight = useMemo(
    () =>
      payload?.compareRight ??
      computedAlbums.eligibleAlbums[1] ??
      computedAlbums.eligibleAlbums[0] ??
      null,
    [payload?.compareRight, computedAlbums.eligibleAlbums]
  );

  const topEntries = useMemo(() => {
    const raw = buildTopNCountdown({
      targetType: topTarget,
      limit: topLimit,
      eligibleAlbums: computedAlbums.eligibleAlbums,
      songRatings: songRatingsList,
      albumsPrefs: rankingPreferences.albums,
      songsPrefs: rankingPreferences.songs,
    });
    // Share cards render #1 -> #N from top to bottom
    return [...raw].reverse();
  }, [
    topTarget,
    topLimit,
    computedAlbums.eligibleAlbums,
    songRatingsList,
    rankingPreferences.albums,
    rankingPreferences.songs,
  ]);

  const renderStaticCanvas = useCallback(
    async (canvas: HTMLCanvasElement) => {
      const { w, h } = RATIO_DIMS[ratio];
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const leadArtwork =
        template === 'album'
          ? activeAlbum?.artwork
          : template === 'top'
            ? topEntries[0]?.artwork
            : template === 'compare'
              ? compareLeft?.artwork
              : computedAlbums.eligibleAlbums[0]?.artwork;

      const theme = leadArtwork
        ? await resolveShowcasePaletteTheme(leadArtwork, activePalette)
        : buildFallbackShowcaseTheme(activePalette);

      drawAtmosphere(ctx, w, h, theme);

      const pad = ratio === 'landscape' ? 88 : 72;

      // Top Label + Optional VYBE Branding
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const headerTag =
        template === 'album'
          ? t('rankings.shareTemplateAlbum').toUpperCase()
          : template === 'top'
            ? `TOP ${topLimit} · ${
                topTarget === 'albums'
                  ? t('rankings.tabAlbums').toUpperCase()
                  : t('rankings.tabSongs').toUpperCase()
              }`
            : template === 'tier'
              ? 'TIER LIST'
              : t('rankings.compareTitle').toUpperCase();
      ctx.fillText(headerTag, pad, pad);

      if (showBranding) {
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = '800 26px "Outfit", sans-serif';
        ctx.fillText('VYBE', w - pad, pad - 2);
      }
      ctx.textAlign = 'left';

      /* ---------------- TEMPLATE 1: ALBUM SUMMARY ---------------- */
      if (template === 'album' && activeAlbum) {
        const img = await loadImageForCanvas(activeAlbum.artwork);
        const isWide = ratio === 'landscape';
        const contentW = w - pad * 2;
        const headerY = pad + 56;
        const artSize = isWide ? 240 : ratio === 'portrait' ? 270 : 220;
        drawArtworkTile(ctx, img, pad, headerY, artSize, 24, activeAlbum.title);

        const ringRadius = isWide ? 82 : 76;
        const ringCx = w - pad - ringRadius;
        const ringCy = headerY + artSize / 2;
        drawCanvasCircularScore(
          ctx,
          ringCx,
          ringCy,
          ringRadius,
          activeAlbum.averageScore,
          activeAlbum.formattedAverage ?? '—',
          1
        );

        const textX = pad + artSize + 36;
        const maxTitleW = ringCx - ringRadius - 28 - textX;

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${isWide ? 46 : 40}px "Outfit", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const titleLines = wrapLines(ctx, activeAlbum.title, maxTitleW, 2);
        let curY = headerY + 10;
        for (const line of titleLines) {
          ctx.fillText(line, textX, curY);
          curY += isWide ? 52 : 46;
        }

        ctx.fillStyle = 'rgba(228,228,231,0.9)';
        ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          truncateLine(
            ctx,
            `${activeAlbum.artistName}${
              activeAlbum.releaseYear ? ` · ${activeAlbum.releaseYear}` : ''
            }`,
            maxTitleW
          ),
          textX,
          curY + 6
        );
        curY += 46;

        const total =
          activeAlbum.totalTracks ?? activeAlbum.ratedTracksCount;
        const statusStr =
          activeAlbum.status === 'provisional'
            ? t('rankings.showcaseProvisionalStatus', {
                rated: activeAlbum.ratedTracksCount,
                total,
              })
            : t('rankings.showcaseCompletedStatus', {
                rated: activeAlbum.ratedTracksCount,
                total,
              });
        ctx.fillStyle = 'rgba(161,161,170,0.95)';
        ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLine(ctx, statusStr, maxTitleW), textX, curY + 6);

        // 0-10 Scale Bar below hero
        const scaleY = headerY + artSize + 28;
        drawCanvasRatingScaleBar(
          ctx,
          pad,
          scaleY,
          contentW,
          48,
          activeAlbum.averageScore
        );

        // Canonical tracklist (2 columns when landscape or card/portrait has >= 6 tracks)
        const trackItems =
          payload?.showcaseTracks && payload.showcaseTracks.length > 0
            ? payload.showcaseTracks
            : [...activeAlbum.ratings]
                .sort((a, b) => a.trackNumber - b.trackNumber)
                .map((r, i) => ({
                  index: i,
                  canonicalTrackKey: r.canonicalTrackKey,
                  discNumber: r.discNumber,
                  trackNumber: r.trackNumber || i + 1,
                  title: r.trackTitle,
                  artistName: r.artistName,
                  durationSec: r.durationSec,
                  rated: true,
                  ratingTenths: r.ratingTenths,
                  score: r.score,
                  category: null,
                }));

        const listTopY = scaleY + 72;
        const availH = h - pad - listTopY;
        const useTwoCols = trackItems.length >= 6;
        const rowH = ratio === 'portrait' ? 54 : 44;
        const rowGap = 8;
        const maxPerCol = Math.max(1, Math.floor((availH + rowGap) / (rowH + rowGap)));
        const colGap = 24;
        const colW = useTwoCols ? (contentW - colGap) / 2 : contentW;
        const visibleTracks = trackItems.slice(
          0,
          useTwoCols ? maxPerCol * 2 : maxPerCol
        );
        const splitAt = useTwoCols ? Math.ceil(visibleTracks.length / 2) : visibleTracks.length;

        const drawTrackItem = (
          tr: (typeof visibleTracks)[number],
          colX: number,
          ry: number
        ) => {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          drawRoundedRect(ctx, colX, ry, colW, rowH, 11);
          ctx.fill();

          const pillW = 62;
          const pillH = rowH - 12;
          drawCanvasTrackPill(
            ctx,
            colX + colW - pillW - 10,
            ry + 6,
            pillW,
            pillH,
            tr.rated && tr.score !== null ? tr.score : null
          );

          ctx.fillStyle = 'rgba(161,161,170,0.85)';
          ctx.font = '700 18px "Outfit", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            String(tr.trackNumber).padStart(2, '0'),
            colX + 14,
            ry + rowH / 2
          );

          ctx.fillStyle = tr.rated ? '#FFFFFF' : 'rgba(161,161,170,0.8)';
          ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            truncateLine(ctx, tr.title, colW - pillW - 68),
            colX + 48,
            ry + rowH / 2
          );
        };

        for (let i = 0; i < splitAt; i += 1) {
          drawTrackItem(visibleTracks[i], pad, listTopY + i * (rowH + rowGap));
        }
        if (useTwoCols) {
          const rightColX = pad + colW + colGap;
          for (let j = splitAt; j < visibleTracks.length; j += 1) {
            drawTrackItem(
              visibleTracks[j],
              rightColX,
              listTopY + (j - splitAt) * (rowH + rowGap)
            );
          }
        }
      }

      /* ---------------- TEMPLATE 2: TOP 5 / 10 / 20 ---------------- */
      if (template === 'top') {
        const displayRows = topEntries.slice(
          0,
          ratio === 'portrait' ? 10 : ratio === 'card' ? 6 : 5
        );
        const imgs = await Promise.all(
          displayRows.map((e) => loadImageForCanvas(e.artwork))
        );
        const rowH = ratio === 'portrait' ? 132 : 122;
        const gap = 16;
        let curY = pad + 64;
        const contentW = w - pad * 2;

        displayRows.forEach((entry, i) => {
          if (curY + rowH > h - pad) return;
          ctx.fillStyle =
            entry.rank === 1
              ? 'rgba(255,255,255,0.14)'
              : 'rgba(255,255,255,0.06)';
          drawRoundedRect(ctx, pad, curY, contentW, rowH, 20);
          ctx.fill();

          ctx.fillStyle =
            entry.rank === 1 ? '#fbbf24' : 'rgba(212,212,216,0.75)';
          ctx.font = '800 32px "Outfit", sans-serif';
          ctx.fillText(`#${entry.rank}`, pad + 24, curY + rowH / 2 - 16);

          const thumbSize = rowH - 28;
          drawArtworkTile(
            ctx,
            imgs[i],
            pad + 98,
            curY + 14,
            thumbSize,
            14,
            entry.title
          );

          const tx = pad + 98 + thumbSize + 24;
          const tw = contentW - (tx - pad) - 130;
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 28px "Outfit", sans-serif';
          ctx.fillText(truncateLine(ctx, entry.title, tw), tx, curY + 28);

          ctx.fillStyle = 'rgba(212,212,216,0.82)';
          ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateLine(ctx, entry.artistName, tw), tx, curY + 68);

          ctx.textAlign = 'right';
          ctx.fillStyle = entry.category.accentHex;
          ctx.font = '800 38px "Outfit", sans-serif';
          ctx.fillText(entry.scoreText, pad + contentW - 26, curY + rowH / 2 - 19);
          ctx.textAlign = 'left';

          curY += rowH + gap;
        });
      }

      /* ---------------- TEMPLATE 3: TIER LIST ---------------- */
      if (template === 'tier') {
        const board = buildAlbumTierBoard(
          computedAlbums.eligibleAlbums,
          rankingPreferences.extended.tierThresholds,
          rankingPreferences.extended.tierListSortByRating
        );
        const startY = pad + 64;
        const availH = h - startY - pad;
        const rowH = Math.floor((availH - 4 * 16) / 5);
        const contentW = w - pad * 2;
        const badgeW = 110;

        for (let tIdx = 0; tIdx < TIER_LIST_META.length; tIdx += 1) {
          const tier = TIER_LIST_META[tIdx];
          const ry = startY + tIdx * (rowH + 16);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          drawRoundedRect(ctx, pad, ry, contentW, rowH, 18);
          ctx.fill();

          ctx.fillStyle = tier.accentHex;
          drawRoundedRect(ctx, pad, ry, badgeW, rowH, 18);
          ctx.fill();

          ctx.fillStyle = '#09090b';
          ctx.font = '900 48px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tier.label, pad + badgeW / 2, ry + rowH / 2);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';

          const items = (board[tier.id] || []).slice(
            0,
            ratio === 'landscape' ? 10 : 5
          );
          const imgs = await Promise.all(
            items.map((a) => loadImageForCanvas(a.artwork))
          );
          const tileSize = Math.min(rowH - 24, 130);
          let cx = pad + badgeW + 20;
          for (let j = 0; j < items.length; j += 1) {
            if (cx + tileSize > pad + contentW - 16) break;
            drawArtworkTile(
              ctx,
              imgs[j],
              cx,
              ry + (rowH - tileSize) / 2,
              tileSize,
              14,
              items[j].title
            );
            cx += tileSize + 14;
          }
        }
      }

      /* ---------------- TEMPLATE 4: ALBUM COMPARISON ---------------- */
      if (template === 'compare' && compareLeft && compareRight) {
        const cmp = computeAlbumComparison(compareLeft, compareRight);
        const [imgL, imgR] = await Promise.all([
          loadImageForCanvas(compareLeft.artwork),
          loadImageForCanvas(compareRight.artwork),
        ]);
        const isWide = ratio === 'landscape';
        const artSize = isWide ? 340 : 320;
        const leftCenterX = isWide ? w * 0.28 : w * 0.28;
        const rightCenterX = isWide ? w * 0.72 : w * 0.72;
        const artY = isWide ? h * 0.24 : h * 0.26;

        drawArtworkTile(
          ctx,
          imgL,
          leftCenterX - artSize / 2,
          artY,
          artSize,
          24,
          compareLeft.title
        );
        drawArtworkTile(
          ctx,
          imgR,
          rightCenterX - artSize / 2,
          artY,
          artSize,
          24,
          compareRight.title
        );

        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 32px "Outfit", sans-serif';
        ctx.fillText(
          truncateLine(ctx, compareLeft.title, 380),
          leftCenterX,
          artY + artSize + 28
        );
        ctx.fillText(
          truncateLine(ctx, compareRight.title, 380),
          rightCenterX,
          artY + artSize + 28
        );

        ctx.fillStyle = 'rgba(212,212,216,0.85)';
        ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          truncateLine(ctx, compareLeft.artistName, 360),
          leftCenterX,
          artY + artSize + 72
        );
        ctx.fillText(
          truncateLine(ctx, compareRight.artistName, 360),
          rightCenterX,
          artY + artSize + 72
        );

        ctx.fillStyle = compareLeft.category?.accentHex || '#38bdf8';
        ctx.font = '800 84px "Outfit", sans-serif';
        ctx.fillText(
          compareLeft.formattedAverage ?? '—',
          leftCenterX,
          artY + artSize + 124
        );

        ctx.fillStyle = compareRight.category?.accentHex || '#38bdf8';
        ctx.fillText(
          compareRight.formattedAverage ?? '—',
          rightCenterX,
          artY + artSize + 124
        );

        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '800 34px "Outfit", sans-serif';
        ctx.fillText('VS', w / 2, artY + artSize / 2 - 14);

        ctx.fillStyle = 'rgba(228,228,231,0.9)';
        ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
        const verdict =
          cmp.winner === 'tie'
            ? `${t('rankings.compareTie')} · 0.00`
            : `${t('rankings.compareDifference')}: +${cmp.formattedDiff}`;
        ctx.fillText(verdict, w / 2, h - pad - 40);
        ctx.textAlign = 'left';
      }
    },
    [
      ratio,
      template,
      activeAlbum,
      payload?.showcaseTracks,
      topEntries,
      topLimit,
      topTarget,
      compareLeft,
      compareRight,
      computedAlbums.eligibleAlbums,
      rankingPreferences.extended.tierThresholds,
      rankingPreferences.extended.tierListSortByRating,
      activePalette,
      showBranding,
      t,
    ]
  );

  // Re-render preview image cleanly when options change
  useEffect(() => {
    if (!payload) return;
    let cancelled = false;
    setRendering(true);
    const c = document.createElement('canvas');
    renderStaticCanvas(c)
      .then(() => {
        if (cancelled) return;
        setPreviewUrl(c.toDataURL('image/png'));
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [payload, renderStaticCanvas]);

  const handleDownloadPng = async () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `vybe-rankings-${template}-${ratio}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleNativeShare = async () => {
    if (!previewUrl) return;
    try {
      const res = await fetch(previewUrl);
      const blob = await res.blob();
      const file = new File([blob], `vybe-rankings-${template}.png`, {
        type: 'image/png',
      });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'VYBE Rankings',
        });
        return;
      }
      await navigator.clipboard?.writeText(window.location.href);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      await handleDownloadPng();
    }
  };

  const handleRecordWebm = async () => {
    if (!webmSupport.supported || !activeAlbum || webmBusy) return;
    webmAbortRef.current = false;
    setWebmBusy(true);
    setWebmProgress(0);
    if (webmBlobUrl) {
      URL.revokeObjectURL(webmBlobUrl);
      setWebmBlobUrl(null);
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const [img, theme] = await Promise.all([
        loadImageForCanvas(activeAlbum.artwork),
        resolveShowcasePaletteTheme(activeAlbum.artwork, activePalette),
      ]);

      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, {
        mimeType: webmSupport.mimeType,
        videoBitsPerSecond: 3_500_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: webmSupport.mimeType || 'video/webm' }));
        };
      });

      recorder.start(150);

      const tracks =
        payload?.showcaseTracks && payload.showcaseTracks.length > 0
          ? payload.showcaseTracks.slice(0, 10)
          : [...activeAlbum.ratings]
              .sort((a, b) => a.trackNumber - b.trackNumber)
              .slice(0, 10)
              .map((r, i) => ({
                index: i,
                canonicalTrackKey: r.canonicalTrackKey,
                discNumber: r.discNumber,
                trackNumber: r.trackNumber || i + 1,
                title: r.trackTitle,
                artistName: r.artistName,
                durationSec: r.durationSec,
                rated: true,
                ratingTenths: r.ratingTenths,
                score: r.score,
                category: null,
              }));

      const totalFrames = 90; // ~3.0 seconds cohesive reveal @ 30fps
      for (let f = 0; f <= totalFrames; f += 1) {
        if (webmAbortRef.current) break;
        const p = f / totalFrames;
        setWebmProgress(Math.round(p * 100));

        drawAtmosphere(ctx, 720, 1280, theme);
        if (showBranding) {
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.font = '800 22px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('VYBE', 360, 48);
        }

        const artSize = 230;
        drawArtworkTile(
          ctx,
          img,
          64,
          104,
          artSize,
          20,
          activeAlbum.title
        );

        const countT = easeOutQuart(Math.min(1, p / 0.55));
        drawCanvasCircularScore(
          ctx,
          566,
          104 + artSize / 2,
          76,
          activeAlbum.averageScore,
          activeAlbum.formattedAverage ?? '—',
          countT
        );

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 34px "Outfit", sans-serif';
        ctx.fillText(truncateLine(ctx, activeAlbum.title, 410), 64, 360);

        ctx.fillStyle = 'rgba(228,228,231,0.86)';
        ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLine(ctx, activeAlbum.artistName, 410), 64, 404);

        const animScaleScore =
          activeAlbum.averageScore !== null
            ? activeAlbum.averageScore * countT
            : null;
        drawCanvasRatingScaleBar(ctx, 64, 456, 592, 42, animScaleScore);

        // Reveal all tracks smoothly across 10% -> 65%
        let y = 528;
        for (let idx = 0; idx < tracks.length; idx += 1) {
          const tr = tracks[idx];
          const itemStart = 0.08 + (idx / Math.max(1, tracks.length)) * 0.42;
          const alpha = Math.max(0, Math.min(1, (p - itemStart) / 0.16));
          if (alpha <= 0.01) continue;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          drawRoundedRect(ctx, 64, y, 592, 54, 12);
          ctx.fill();

          drawCanvasTrackPill(
            ctx,
            572,
            y + 9,
            68,
            36,
            tr.rated && tr.score !== null ? tr.score : null
          );

          ctx.fillStyle = '#ffffff';
          ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            truncateLine(ctx, `${tr.trackNumber}. ${tr.title}`, 470),
            84,
            y + 27
          );
          ctx.restore();
          y += 64;
        }

        await new Promise((r) => window.setTimeout(r, 33));
      }

      recorder.stop();
      const blob = await donePromise;
      if (!webmAbortRef.current && blob.size > 0) {
        setWebmBlobUrl(URL.createObjectURL(blob));
      }
    } catch {
      // Recorder error handled gracefully
    } finally {
      setWebmBusy(false);
    }
  };

  if (!payload) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('rankings.shareTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget && !webmBusy) onClose();
      }}
      className="fixed inset-0 z-[225] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] rounded-3xl vybe-glass-strong border border-white/15 bg-[#0b0d15]/95 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {t('rankings.shareTitle')}
            </h2>
          </div>
          <button
            type="button"
            disabled={webmBusy}
            onClick={onClose}
            aria-label={t('common.close')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-[1fr_1.15fr] gap-6 items-start">
          {/* Preview Canvas Surface */}
          <div className="rounded-2xl bg-black/45 border border-white/10 p-4 flex items-center justify-center min-h-[320px]">
            {rendering || !previewUrl ? (
              <Loader2 className="w-6 h-6 animate-spin text-zinc-300" />
            ) : (
              <img
                src={previewUrl}
                alt={t('rankings.shareTitle')}
                className="max-h-[460px] w-auto rounded-xl shadow-2xl border border-white/15 object-contain"
              />
            )}
          </div>

          {/* Options & Export Actions */}
          <div className="space-y-5">
            {/* Template Switcher */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                {t('common.preview')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['album', t('rankings.shareTemplateAlbum')],
                    ['top', t('rankings.shareTemplateTop', { n: topLimit })],
                    ['tier', t('rankings.shareTemplateTier')],
                    ['compare', t('rankings.shareTemplateCompare')],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    disabled={
                      (id === 'album' && !activeAlbum) ||
                      (id === 'compare' && (!compareLeft || !compareRight))
                    }
                    onClick={() => setTemplate(id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-35 ${
                      template === id
                        ? 'bg-white text-zinc-950 border-white'
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {template === 'top' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTopTarget('albums')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    topTarget === 'albums'
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  {t('rankings.countdownAlbums')}
                </button>
                <button
                  type="button"
                  onClick={() => setTopTarget('songs')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    topTarget === 'songs'
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  {t('rankings.countdownSongs')}
                </button>
                {([5, 10, 20] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTopLimit(n)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-mono-tabular font-bold ${
                      topLimit === n
                        ? 'bg-white text-zinc-950'
                        : 'bg-white/[0.06] text-zinc-300'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}

            {/* Aspect Ratio Selector */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['portrait', 'rankings.shareRatioPortrait'],
                    ['card', 'rankings.shareRatioCard'],
                    ['landscape', 'rankings.shareRatioLandscape'],
                  ] as const
                ).map(([rId, labelKey]) => (
                  <button
                    key={rId}
                    type="button"
                    onClick={() => setRatio(rId)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      ratio === rId
                        ? 'bg-white/18 border-white/35 text-white'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional VYBE Branding Toggle */}
            <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer">
              <span className="text-xs font-medium text-zinc-200">
                {t('rankings.shareBrandingToggle')}
              </span>
              <input
                type="checkbox"
                checked={showBranding}
                onChange={(e) => setShowBranding(e.target.checked)}
                className="accent-white w-4 h-4"
              />
            </label>

            {/* Primary Image Export Actions */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => void handleDownloadPng()}
                className="min-h-[42px] flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                <span>{t('rankings.shareDownloadPng')}</span>
              </button>

              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => void handleNativeShare()}
                className="min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white disabled:opacity-40"
              >
                {copiedNotice ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span>{t('rankings.shareCopied')}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>{t('rankings.shareBtn')}</span>
                  </>
                )}
              </button>
            </div>

            {/* Browser-Native WebM Video Export (Genuine Capability Detection) */}
            {template === 'album' && activeAlbum && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Film className="w-4 h-4 text-sky-300" />
                  <span>{t('rankings.shareWebmTitle')}</span>
                </div>

                {!webmSupport.supported ? (
                  <p className="text-xs text-zinc-400">
                    {t('rankings.shareWebmUnsupported')}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={webmBusy}
                      onClick={() => void handleRecordWebm()}
                      className="min-h-[38px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {webmBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span className="font-mono-tabular">
                            {t('rankings.shareWebmRecording', {
                              pct: webmProgress,
                            })}
                          </span>
                        </>
                      ) : (
                        <>
                          <Film className="w-3.5 h-3.5" />
                          <span>{t('rankings.shareWebmRecord')}</span>
                        </>
                      )}
                    </button>

                    {webmBlobUrl && (
                      <a
                        href={webmBlobUrl}
                        download={`vybe-showcase-${activeAlbum.title
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')}.webm`}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('rankings.shareWebmDownload')}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
