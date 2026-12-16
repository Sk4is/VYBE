import {
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking } from '../../types/music';
import {
  buildAlbumTierBoard,
  buildTopNCountdown,
  computeAlbumComparison,
  getShowcaseAlbumHighlights,
  TIER_LIST_META,
  type CountdownLimit,
  type CountdownTargetType,
  type ShowcaseTrackItem,
} from '../../utils/rankingsExtendedLogic';
import { getRatingCategoryLabel } from '../../utils/rankingsLogic';
import {
  getRatingColorSpec,
  RATING_COLOR_STOPS,
} from '../../utils/ratingColors';
import {
  buildFallbackShowcaseTheme,
  drawCanvasAlbumArtAtmosphere,
  loadImageForCanvas,
  resolveShowcasePaletteTheme,
} from '../../utils/showcasePalette';
import type { MainPlaybackSnapshot } from '../../utils/playbackIsolation';
import {
  computeAudioExcerptWindow,
  computeSafeNormalizationGain,
  evaluateCinematicVideoTimeline,
  findEligibleAlbumTracksForVideo,
  resolveVideoExportAudioEligibility,
  selectHighestRatedTrackForExport,
  summarizeFrameTimingIntervals,
  VIDEO_EXPORT_DURATION_MS,
  VIDEO_EXPORT_TARGET_FPS,
  VIDEO_EXPORT_TOTAL_FRAMES,
  type VideoExportPerformanceMetrics,
} from '../../utils/rankingsVideoExport';
import {
  computeAlbumVideoDimensions,
  createCachedVideoBackdropCanvas,
  renderAlbumVideoFrame,
} from '../../utils/rankingsVideoRenderer';
import {
  buildTrackBadgeFont,
  buildTrackNumFont,
  buildTrackTitleFont,
  computeTracklistGridLayout,
  computeTrackRowLayout,
} from '../../utils/shareTrackRowLayout';
import { computeRatingScaleMarkerPosition } from './RatingVisuals';

export type ShareTemplateKind = 'album' | 'top' | 'tier' | 'compare';
export type ShareAspectRatio = 'compact' | 'square' | 'portrait' | 'landscape';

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

const FIXED_RATIO_DIMS: Record<Exclude<ShareAspectRatio, 'compact'>, { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  portrait: { w: 1080, h: 1920 },
  landscape: { w: 1920, h: 1080 },
};

export function isWebmRecordingSupported(): {
  supported: boolean;
  mimeType: string;
  audioCapableMimeType: string;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, mimeType: '', audioCapableMimeType: '' };
  }
  const hasCapture =
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  if (!hasCapture || !hasRecorder) {
    return { supported: false, mimeType: '', audioCapableMimeType: '' };
  }
  const audioCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const videoCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  let mimeType = '';
  for (const mime of videoCandidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        mimeType = mime;
        break;
      }
    } catch {
      // Check next mime candidate
    }
  }
  let audioCapableMimeType = mimeType;
  for (const mime of audioCandidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        audioCapableMimeType = mime;
        break;
      }
    } catch {
      // Check next mime candidate
    }
  }
  return {
    supported: Boolean(mimeType || audioCapableMimeType),
    mimeType: mimeType || audioCapableMimeType,
    audioCapableMimeType: audioCapableMimeType || mimeType,
  };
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

function drawGlassPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill = 'rgba(12, 14, 24, 0.30)',
  border = 'rgba(255, 255, 255, 0.18)'
) {
  ctx.save();
  ctx.fillStyle = fill;
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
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
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = 'rgba(15, 17, 28, 0.9)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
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
    ctx.fillText(fallbackText.slice(0, 2).toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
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
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 12, 22, 0.56)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 7, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 9;
  ctx.stroke();

  if (score !== null && current > 0) {
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + (Math.PI * 2 * Math.min(10, current)) / 10;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 7, startAngle, endAngle);
    ctx.strokeStyle = spec.hex;
    ctx.shadowColor = spec.glowRgba;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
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
  ctx.fillText(valStr, cx, cy - 5);

  ctx.fillStyle = 'rgba(228, 228, 231, 0.78)';
  ctx.font = `600 ${Math.round(radius * 0.21)}px "Plus Jakarta Sans", sans-serif`;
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
  const innerPad = 6;
  const gap = 5;
  const innerW = width - innerPad * 2;
  const segW = (innerW - gap * 10) / 11;
  const segH = height - innerPad * 2;

  const markerPos = hasScore
    ? computeRatingScaleMarkerPosition(clampedScore, gap)
    : null;

  ctx.save();
  drawGlassPanel(
    ctx,
    x,
    y,
    width,
    height,
    14,
    'rgba(10, 12, 22, 0.34)',
    'rgba(255, 255, 255, 0.16)'
  );

  for (let i = 0; i < RATING_COLOR_STOPS.length; i += 1) {
    const stop = RATING_COLOR_STOPS[i];
    const spec = getRatingColorSpec(stop.score);
    const sx = x + innerPad + i * (segW + gap);
    const sy = y + innerPad;
    const isActiveBlock = markerPos !== null && stop.score === markerPos.activeCategory;

    ctx.save();
    ctx.globalAlpha = hasScore ? (isActiveBlock ? 1 : 0.72) : 0.9;
    const drawY = isActiveBlock ? sy - 2 : sy;
    const drawH = isActiveBlock ? segH + 4 : segH;
    if (isActiveBlock) {
      ctx.shadowColor = spec.glowRgba;
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = stop.hex;
    drawRoundedRect(ctx, sx, drawY, segW, drawH, 7);
    ctx.fill();

    if (isActiveBlock) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = spec.solidTextHex;
    ctx.font = `800 ${Math.round(segH * 0.48)}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(stop.score), sx + segW / 2, drawY + drawH / 2 + 1);
    ctx.restore();
  }

  if (hasScore && activeSpec && markerPos) {
    const markerX =
      x + innerPad + (markerPos.gridPct / 100) * innerW + markerPos.gapOffsetPx;
    ctx.save();
    ctx.shadowColor = activeSpec.strongGlowRgba;
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, markerX - 2, y + 1, 4, height - 2, 2);
    ctx.fill();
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
  score: number | null,
  fontSizeOverride?: number
) {
  ctx.save();
  const pillFontSize =
    fontSizeOverride ?? Math.max(11, Math.round(h * 0.50));
  if (score !== null && Number.isFinite(score)) {
    const spec = getRatingColorSpec(score);
    ctx.fillStyle = spec.hex;
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = spec.solidTextHex;
    ctx.font = buildTrackBadgeFont(pillFontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(score.toFixed(1), x + w / 2, y + h / 2 + 0.5);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(228,228,231,0.75)';
    ctx.font = `600 ${Math.max(11, Math.round(h * 0.46))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('—', x + w / 2, y + h / 2);
  }
  ctx.restore();
}

function drawCanvasCategoryBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  label: string,
  score: number | null,
  align: 'left' | 'center' | 'right' = 'center'
) {
  if (!label || score === null || !Number.isFinite(score)) return;
  const spec = getRatingColorSpec(score);
  ctx.save();
  ctx.font = '800 18px "Outfit", sans-serif';
  const textW = ctx.measureText(label).width;
  const badgeW = textW + 28;
  const badgeH = 32;
  const bx = align === 'center' ? cx - badgeW / 2 : align === 'right' ? cx - badgeW : cx;

  ctx.shadowColor = spec.glowRgba;
  ctx.shadowBlur = 14;
  ctx.fillStyle = spec.hex;
  drawRoundedRect(ctx, bx, y, badgeW, badgeH, 10);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = spec.solidTextHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + badgeW / 2, y + badgeH / 2 + 1);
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
    localAudioTracks,
    getTrackById,
    quickPreviewBridge,
    settings,
  } = useVybe();
  const { t, language } = useTranslation();

  const [template, setTemplate] = useState<ShareTemplateKind>('album');
  const [ratio, setRatio] = useState<ShareAspectRatio>('compact');
  const [showBranding, setShowBranding] = useState(true);
  const [topTarget, setTopTarget] = useState<CountdownTargetType>('albums');
  const [topLimit, setTopLimit] = useState<CountdownLimit>(5);

  const [previewMode, setPreviewMode] = useState<'image' | 'video'>('image');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Session-locked selected track for 15s album video soundtrack (prevents re-randomizing tied picks on render)
  const [sessionAudioTrackKey, setSessionAudioTrackKey] = useState<string | null>(null);
  const [wasTiePickRandom, setWasTiePickRandom] = useState(false);
  const [tiedTopCount, setTiedTopCount] = useState(0);

  // Live 15s interactive preview state
  const liveVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [videoPreviewPlaying, setVideoPreviewPlaying] = useState(false);
  const [videoPreviewElapsedMs, setVideoPreviewElapsedMs] = useState(3200);
  const liveBackdropRef = useRef<{
    cacheKey: string;
    img: HTMLImageElement | null;
    backdropCanvas: HTMLCanvasElement;
    theme: Awaited<ReturnType<typeof resolveShowcasePaletteTheme>>;
  } | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const previewMainSnapRef = useRef<MainPlaybackSnapshot | null>(null);

  const [webmBusy, setWebmBusy] = useState(false);
  const [webmProgress, setWebmProgress] = useState(0);
  const [webmBlobUrl, setWebmBlobUrl] = useState<string | null>(null);
  const [webmMetrics, setWebmMetrics] = useState<VideoExportPerformanceMetrics | null>(null);
  const [webmError, setWebmError] = useState<string | null>(null);
  const webmAbortRef = useRef(false);

  const webmSupport = useMemo(() => isWebmRecordingSupported(), []);

  const stopPreviewAudioOnly = useCallback((restoreMain = true) => {
    try {
      previewSourceNodeRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    try {
      previewSourceNodeRef.current?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    previewSourceNodeRef.current = null;

    if (previewAudioCtxRef.current) {
      const ctxToClose = previewAudioCtxRef.current;
      previewAudioCtxRef.current = null;
      void ctxToClose.close().catch(() => {});
    }

    const snap = previewMainSnapRef.current;
    previewMainSnapRef.current = null;
    quickPreviewBridge.setQuickPreviewActive(false);
    if (restoreMain && snap && snap.wasPlaying && snap.pausedForPreview) {
      void quickPreviewBridge.restoreMainFromPreview(snap);
    }
  }, [quickPreviewBridge]);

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
    return [...raw].reverse();
  }, [
    topTarget,
    topLimit,
    computedAlbums.eligibleAlbums,
    songRatingsList,
    rankingPreferences.albums,
    rankingPreferences.songs,
  ]);

  const buildAlbumTrackItems = useCallback(
    (album: ComputedAlbumRanking): ShowcaseTrackItem[] => {
      if (payload?.showcaseTracks && payload.showcaseTracks.length > 0) {
        return payload.showcaseTracks;
      }
      return [...album.ratings]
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
          trackSnapshot: r.trackSnapshot ?? null,
        }));
    },
    [payload?.showcaseTracks]
  );

  const albumTrackItems = useMemo(
    () => (activeAlbum ? buildAlbumTrackItems(activeAlbum) : []),
    [activeAlbum, buildAlbumTrackItems]
  );

  // Choose highest-rated song ONCE per opened album session (random among ties, never affected by play counts)
  useEffect(() => {
    if (!payload) return;
    setTemplate(payload.template);
    setRatio('compact');
    setPreviewMode('image');
    setVideoPreviewPlaying(false);
    setVideoPreviewElapsedMs(3600);
    setWebmMetrics(null);
    setWebmError(null);
    if (payload.topTarget) setTopTarget(payload.topTarget);
    if (payload.topLimit) setTopLimit(payload.topLimit);
    setWebmBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    webmAbortRef.current = false;

    if (payload.album) {
      const tracks =
        payload.showcaseTracks && payload.showcaseTracks.length > 0
          ? payload.showcaseTracks
          : [...payload.album.ratings]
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
                trackSnapshot: r.trackSnapshot ?? null,
              }));
      const selection = selectHighestRatedTrackForExport(tracks);
      setSessionAudioTrackKey(selection.track?.canonicalTrackKey ?? null);
      setWasTiePickRandom(selection.wasTieBrokenRandomly);
      setTiedTopCount(selection.tiedTracks.length);
    } else {
      setSessionAudioTrackKey(null);
      setWasTiePickRandom(false);
      setTiedTopCount(0);
    }
  }, [payload]);

  useEffect(() => {
    return () => {
      webmAbortRef.current = true;
      stopPreviewAudioOnly(true);
      if (webmBlobUrl) URL.revokeObjectURL(webmBlobUrl);
    };
  }, [webmBlobUrl, stopPreviewAudioOnly]);

  // Stop isolated modal audio immediately if user starts main player
  useEffect(() => {
    const onMainStarted = () => {
      setVideoPreviewPlaying(false);
      stopPreviewAudioOnly(false);
    };
    window.addEventListener('vybe:main-playback-started', onMainStarted);
    return () => {
      window.removeEventListener('vybe:main-playback-started', onMainStarted);
    };
  }, [stopPreviewAudioOnly]);

  const selectedAudioTrack = useMemo(() => {
    if (albumTrackItems.length === 0) return null;
    if (sessionAudioTrackKey) {
      const found = albumTrackItems.find(
        (tr) => tr.canonicalTrackKey === sessionAudioTrackKey
      );
      if (found) return found;
    }
    return selectHighestRatedTrackForExport(albumTrackItems).track;
  }, [albumTrackItems, sessionAudioTrackKey]);

  const selectedAudioEligibility = useMemo(
    () =>
      resolveVideoExportAudioEligibility(
        selectedAudioTrack,
        localAudioTracks,
        getTrackById
      ),
    [selectedAudioTrack, localAudioTracks, getTrackById]
  );

  const eligibleAlbumAudioAlternatives = useMemo(
    () =>
      findEligibleAlbumTracksForVideo(
        albumTrackItems,
        localAudioTracks,
        getTrackById
      ),
    [albumTrackItems, localAudioTracks, getTrackById]
  );

  // Switch back to image preview if template moves away from album
  useEffect(() => {
    if (template !== 'album' && previewMode === 'video') {
      setVideoPreviewPlaying(false);
      stopPreviewAudioOnly(true);
      setPreviewMode('image');
    }
  }, [template, previewMode, stopPreviewAudioOnly]);

  const renderStaticCanvas = useCallback(
    async (canvas: HTMLCanvasElement) => {
      // Ensure web fonts (Outfit & Plus Jakarta Sans) are ready before measuring text & rendering
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready.catch(() => undefined);
      }

      const leadArtwork =
        template === 'album'
          ? activeAlbum?.artwork
          : template === 'top'
            ? topEntries[0]?.artwork
            : template === 'compare'
              ? compareLeft?.artwork
              : computedAlbums.eligibleAlbums[0]?.artwork;

      const [theme, leadImg] = await Promise.all([
        leadArtwork
          ? resolveShowcasePaletteTheme(leadArtwork, activePalette)
          : Promise.resolve(buildFallbackShowcaseTheme(activePalette)),
        leadArtwork ? loadImageForCanvas(leadArtwork) : Promise.resolve(null),
      ]);

      // Determine exact canvas dimensions dynamically for Compact, or fixed for Square / Story / Wide
      let w = 1080;
      let h = 1080;

      const albumTrackItems =
        template === 'album' && activeAlbum ? buildAlbumTrackItems(activeAlbum) : [];
      const albumHighlights =
        template === 'album' && activeAlbum
          ? getShowcaseAlbumHighlights(albumTrackItems)
          : { bestTracks: [], lowestTracks: [] };

      if (ratio !== 'compact') {
        w = FIXED_RATIO_DIMS[ratio].w;
        h = FIXED_RATIO_DIMS[ratio].h;
      } else {
        w = 1080;
        if (template === 'album' && activeAlbum) {
          const padTop = 52;
          const padBottom = 42;
          const headerTagH = 38;
          const heroH = 248;
          const scaleH = 52;
          const capped = albumTrackItems.slice(0, 36);
          const grid = computeTracklistGridLayout({
            ratio: 'compact',
            trackCount: capped.length,
            containerW: w - 104 - 44,
            availH: 4000,
            scale: 1,
          });
          const rowsPerCol = grid.useTwoCols
            ? Math.ceil(capped.length / 2)
            : capped.length;
          const listHeaderH = 32;
          const listPadY = 20;
          const overflowLineH = albumTrackItems.length > 36 ? 26 : 0;
          const listBoxH =
            rowsPerCol > 0
              ? listPadY * 2 +
                listHeaderH +
                rowsPerCol * grid.rowH +
                Math.max(0, rowsPerCol - 1) * grid.rowGap +
                overflowLineH
              : 0;
          const hasHighlights =
            albumHighlights.bestTracks.length > 0 ||
            albumHighlights.lowestTracks.length > 0;
          const highlightsH = hasHighlights ? 78 + 16 : 0;
          const footerAreaH = 28;

          h = Math.max(
            620,
            padTop +
              headerTagH +
              heroH +
              20 +
              scaleH +
              20 +
              listBoxH +
              highlightsH +
              14 +
              footerAreaH +
              padBottom
          );
        } else if (template === 'top') {
          const rowsCount = Math.max(1, Math.min(topEntries.length, 10));
          const rowH = rowsCount >= 8 ? 96 : 112;
          const rowGap = 14;
          h = 56 + 64 + rowsCount * rowH + Math.max(0, rowsCount - 1) * rowGap + 56;
        } else if (template === 'tier') {
          h = 920;
        } else {
          h = 840;
        }
      }

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accentGlow =
        template === 'album' && activeAlbum?.averageScore !== null && activeAlbum?.averageScore !== undefined
          ? getRatingColorSpec(activeAlbum.averageScore).glowRgba
          : null;

      // 5-Layer Blurred Album-Art Atmosphere (guaranteed visible & vibrant)
      drawCanvasAlbumArtAtmosphere(ctx, w, h, leadImg, theme, accentGlow);

      const pad = ratio === 'landscape' ? 68 : ratio === 'portrait' ? 64 : 52;
      const contentW = w - pad * 2;

      // Top Tag + Optional VYBE Branding
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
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
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = '800 25px "Outfit", sans-serif';
        ctx.fillText('VYBE', w - pad, pad - 2);
      }
      ctx.textAlign = 'left';

      const measureRowWidthsForTracklist = (
        items: ShowcaseTrackItem[],
        rowH: number
      ) => {
        const probe = computeTrackRowLayout({
          colX: 0,
          rowY: 0,
          colW: 400,
          rowH,
          scale: 1,
        });
        ctx.save();
        ctx.font = buildTrackNumFont(probe.numFontSize);
        let maxNumW = Math.max(
          ctx.measureText('00').width,
          ctx.measureText('88').width
        );
        for (const item of items) {
          const label = String(item.trackNumber).padStart(2, '0');
          maxNumW = Math.max(maxNumW, ctx.measureText(label).width);
        }
        ctx.font = buildTrackBadgeFont(probe.badgeFontSize);
        const maxScoreW = Math.max(
          ctx.measureText('10.0').width,
          ctx.measureText('8.8').width
        );
        ctx.restore();
        return { measuredNumWidth: maxNumW, measuredMaxScoreWidth: maxScoreW };
      };

      const drawTrackRowItem = (
        tr: ShowcaseTrackItem,
        colX: number,
        ry: number,
        colW: number,
        rowH: number,
        measured?: { measuredNumWidth: number; measuredMaxScoreWidth: number }
      ) => {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        drawRoundedRect(ctx, colX, ry, colW, rowH, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const m = computeTrackRowLayout({
          colX,
          rowY: ry,
          colW,
          rowH,
          scale: 1,
          measuredNumWidth: measured?.measuredNumWidth,
          measuredMaxScoreWidth: measured?.measuredMaxScoreWidth,
        });

        drawCanvasTrackPill(
          ctx,
          m.badgeX,
          m.badgeY,
          m.badgeW,
          m.badgeH,
          tr.rated && tr.score !== null ? tr.score : null,
          m.badgeFontSize
        );

        const rowCenterY = ry + rowH / 2;
        ctx.fillStyle = 'rgba(228, 228, 231, 0.68)';
        ctx.font = buildTrackNumFont(m.numFontSize);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          String(tr.trackNumber).padStart(2, '0'),
          m.numColX,
          rowCenterY + 0.5
        );

        ctx.fillStyle = tr.rated ? '#FFFFFF' : 'rgba(212, 212, 216, 0.68)';
        ctx.font = buildTrackTitleFont(m.titleFontSize);
        ctx.fillText(
          truncateLine(ctx, tr.title, m.titleMaxW),
          m.titleX,
          rowCenterY
        );
        ctx.restore();
      };

      const drawHighlightsStrip = (
        hy: number,
        hx: number,
        hw: number,
        boxH = 78
      ) => {
        const hasBest = albumHighlights.bestTracks.length > 0;
        const hasLow = albumHighlights.lowestTracks.length > 0;
        if (!hasBest && !hasLow) return;
        const twoCols = hasBest && hasLow && hw >= 640;
        const gap = 16;
        const itemW = twoCols ? (hw - gap) / 2 : hw;

        const drawHlCard = (
          bx: number,
          by: number,
          bw: number,
          label: string,
          labelColor: string,
          tracksList: ShowcaseTrackItem[]
        ) => {
          drawGlassPanel(
            ctx,
            bx,
            by,
            bw,
            boxH,
            16,
            'rgba(12, 14, 24, 0.32)',
            'rgba(255, 255, 255, 0.16)'
          );
          const first = tracksList[0];
          const pillW = 68;
          const pillH = 34;
          drawCanvasTrackPill(
            ctx,
            bx + bw - pillW - 14,
            by + (boxH - pillH) / 2,
            pillW,
            pillH,
            first?.score ?? null,
            17
          );

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = labelColor;
          ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(label.toUpperCase(), bx + 16, by + 14);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 20px "Outfit", sans-serif';
          const names = tracksList.map((b) => b.title).join(' · ');
          ctx.fillText(truncateLine(ctx, names, bw - pillW - 46), bx + 16, by + 38);
        };

        if (twoCols) {
          drawHlCard(
            hx,
            hy,
            itemW,
            t('rankings.showcaseBestTrack'),
            '#6ee7b7',
            albumHighlights.bestTracks
          );
          drawHlCard(
            hx + itemW + gap,
            hy,
            itemW,
            t('rankings.showcaseLowestTrack'),
            'rgba(228, 228, 231, 0.78)',
            albumHighlights.lowestTracks
          );
        } else {
          const onlyList = hasBest
            ? albumHighlights.bestTracks
            : albumHighlights.lowestTracks;
          drawHlCard(
            hx,
            hy,
            itemW,
            hasBest
              ? t('rankings.showcaseBestTrack')
              : t('rankings.showcaseLowestTrack'),
            hasBest ? '#6ee7b7' : 'rgba(228, 228, 231, 0.78)',
            onlyList
          );
        }
      };

      /* ---------------- TEMPLATE 1: ALBUM SUMMARY ---------------- */
      if (template === 'album' && activeAlbum) {
        const totalTracks =
          activeAlbum.totalTracks ?? activeAlbum.ratedTracksCount;
        const statusStr =
          activeAlbum.status === 'provisional'
            ? t('rankings.showcaseProvisionalStatus', {
                rated: activeAlbum.ratedTracksCount,
                total: totalTracks,
              })
            : t('rankings.showcaseCompletedStatus', {
                rated: activeAlbum.ratedTracksCount,
                total: totalTracks,
              });
        const catLabel = activeAlbum.category
          ? getRatingCategoryLabel(activeAlbum.category, language)
          : '';

        if (ratio === 'landscape') {
          // Two-column widescreen editorial stage: Left spotlight + Right 2-col tracklist
          const topY = pad + 44;
          const colGap = 32;
          const leftW = 580;
          const rightW = contentW - leftW - colGap;
          const panelH = h - topY - pad;

          drawGlassPanel(ctx, pad, topY, leftW, panelH, 28);
          const artSize = 272;
          const artX = pad + (leftW - artSize) / 2;
          const artY = topY + 28;
          drawArtworkTile(ctx, leadImg, artX, artY, artSize, 22, activeAlbum.title);

          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 36px "Outfit", sans-serif';
          const titleLines = wrapLines(ctx, activeAlbum.title, leftW - 48, 2);
          let ty = artY + artSize + 22;
          for (const line of titleLines) {
            ctx.fillText(line, pad + leftW / 2, ty);
            ty += 42;
          }

          ctx.fillStyle = 'rgba(228, 228, 231, 0.88)';
          ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            truncateLine(
              ctx,
              `${activeAlbum.artistName}${
                activeAlbum.releaseYear ? ` · ${activeAlbum.releaseYear}` : ''
              }`,
              leftW - 48
            ),
            pad + leftW / 2,
            ty + 4
          );
          ty += 34;

          ctx.fillStyle = 'rgba(212, 212, 216, 0.78)';
          ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateLine(ctx, statusStr, leftW - 48), pad + leftW / 2, ty + 4);

          const scoreCy = ty + 104;
          drawCanvasCircularScore(
            ctx,
            pad + leftW / 2 - (catLabel ? 72 : 0),
            scoreCy,
            68,
            activeAlbum.averageScore,
            activeAlbum.formattedAverage ?? '—',
            1
          );
          if (catLabel) {
            drawCanvasCategoryBadge(
              ctx,
              pad + leftW / 2 + 16,
              scoreCy - 16,
              catLabel,
              activeAlbum.averageScore,
              'left'
            );
          }

          drawCanvasRatingScaleBar(
            ctx,
            pad + 24,
            topY + panelH - 80,
            leftW - 48,
            52,
            activeAlbum.averageScore
          );

          // Right Tracklist Panel
          const rightX = pad + leftW + colGap;
          drawGlassPanel(ctx, rightX, topY, rightW, panelH, 28);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            `${albumTrackItems.length} ${t('rankings.tabSongs').toUpperCase()}`,
            rightX + 28,
            topY + 24
          );
          ctx.textAlign = 'right';
          ctx.fillText(
            `${activeAlbum.ratedTracksCount}/${totalTracks} ${t('rankings.ratedBadge').toUpperCase()}`,
            rightX + rightW - 28,
            topY + 24
          );
          ctx.textAlign = 'left';

          const listTopY = topY + 60;
          const listAvailH = panelH - 60 - 22 - 96;
          const grid = computeTracklistGridLayout({
            ratio: 'landscape',
            trackCount: albumTrackItems.length,
            containerW: rightW - 56,
            availH: listAvailH,
            scale: 1,
          });
          const visibleTracks = albumTrackItems.slice(
            0,
            grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
          );
          const splitAt = grid.useTwoCols
            ? Math.ceil(visibleTracks.length / 2)
            : visibleTracks.length;
          const measuredWidths = measureRowWidthsForTracklist(visibleTracks, grid.rowH);
          const startRowY = listTopY + grid.verticalOffsetY;

          for (let i = 0; i < splitAt; i += 1) {
            drawTrackRowItem(
              visibleTracks[i],
              rightX + 28,
              startRowY + i * (grid.rowH + grid.rowGap),
              grid.colW,
              grid.rowH,
              measuredWidths
            );
          }
          if (grid.useTwoCols) {
            for (let j = splitAt; j < visibleTracks.length; j += 1) {
              drawTrackRowItem(
                visibleTracks[j],
                rightX + 28 + grid.colW + grid.colGap,
                startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
                grid.colW,
                grid.rowH,
                measuredWidths
              );
            }
          }

          drawHighlightsStrip(topY + panelH - 98, rightX + 28, rightW - 56, 74);
        } else if (ratio === 'portrait') {
          // Story 9:16 (1080x1920): Intentional vertical showcase with featured art, score, scale, full tracklist & highlights
          const heroY = pad + 44;
          const artSize = 360;
          drawArtworkTile(
            ctx,
            leadImg,
            (w - artSize) / 2,
            heroY,
            artSize,
            26,
            activeAlbum.title
          );

          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 46px "Outfit", sans-serif';
          const titleLines = wrapLines(ctx, activeAlbum.title, contentW - 40, 2);
          let curY = heroY + artSize + 28;
          for (const line of titleLines) {
            ctx.fillText(line, w / 2, curY);
            curY += 52;
          }

          ctx.fillStyle = 'rgba(228, 228, 231, 0.90)';
          ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            truncateLine(
              ctx,
              `${activeAlbum.artistName}${
                activeAlbum.releaseYear ? ` · ${activeAlbum.releaseYear}` : ''
              }`,
              contentW - 40
            ),
            w / 2,
            curY + 6
          );
          curY += 42;

          ctx.fillStyle = 'rgba(212, 212, 216, 0.78)';
          ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateLine(ctx, statusStr, contentW - 40), w / 2, curY + 4);
          curY += 42;

          const scorePanelY = curY;
          const scorePanelH = 164;
          drawGlassPanel(ctx, pad, scorePanelY, contentW, scorePanelH, 24);
          const ringR = 64;
          const ringCx = w / 2 - (catLabel ? 96 : 0);
          const ringCy = scorePanelY + scorePanelH / 2;
          drawCanvasCircularScore(
            ctx,
            ringCx,
            ringCy,
            ringR,
            activeAlbum.averageScore,
            activeAlbum.formattedAverage ?? '—',
            1
          );
          if (catLabel) {
            drawCanvasCategoryBadge(
              ctx,
              ringCx + ringR + 28,
              ringCy - 18,
              catLabel,
              activeAlbum.averageScore,
              'left'
            );
            ctx.textAlign = 'left';
            ctx.fillStyle = 'rgba(228, 228, 231, 0.8)';
            ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
            ctx.fillText(
              `${activeAlbum.ratedTracksCount}/${totalTracks} ${t('rankings.ratedBadge')}`,
              ringCx + ringR + 28,
              ringCy + 26
            );
          }

          const scaleY = scorePanelY + scorePanelH + 20;
          drawCanvasRatingScaleBar(ctx, pad, scaleY, contentW, 56, activeAlbum.averageScore);

          const hasHighlights =
            albumHighlights.bestTracks.length > 0 ||
            albumHighlights.lowestTracks.length > 0;
          const footerAreaH = (hasHighlights ? 94 : 0) + 42;
          const listTopBoxY = scaleY + 56 + 20;
          const listBoxH = Math.max(280, h - pad - footerAreaH - listTopBoxY);

          drawGlassPanel(ctx, pad, listTopBoxY, contentW, listBoxH, 26);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            `${albumTrackItems.length} ${t('rankings.tabSongs').toUpperCase()}`,
            pad + 24,
            listTopBoxY + 20
          );
          ctx.textAlign = 'right';
          ctx.fillText(
            `${activeAlbum.ratedTracksCount}/${totalTracks} ${t('rankings.ratedBadge').toUpperCase()}`,
            pad + contentW - 24,
            listTopBoxY + 20
          );
          ctx.textAlign = 'left';

          const capped = albumTrackItems.slice(0, 26);
          const innerListTop = listTopBoxY + 56;
          const innerListH = listBoxH - 76;
          const grid = computeTracklistGridLayout({
            ratio: 'portrait',
            trackCount: capped.length,
            containerW: contentW - 48,
            availH: innerListH,
            scale: 1,
          });
          const visibleTracks = capped.slice(
            0,
            grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
          );
          const splitAt = grid.useTwoCols
            ? Math.ceil(visibleTracks.length / 2)
            : visibleTracks.length;
          const measuredWidths = measureRowWidthsForTracklist(visibleTracks, grid.rowH);
          const startRowY = innerListTop + grid.verticalOffsetY;

          for (let i = 0; i < splitAt; i += 1) {
            drawTrackRowItem(
              visibleTracks[i],
              pad + 24,
              startRowY + i * (grid.rowH + grid.rowGap),
              grid.colW,
              grid.rowH,
              measuredWidths
            );
          }
          if (grid.useTwoCols) {
            for (let j = splitAt; j < visibleTracks.length; j += 1) {
              drawTrackRowItem(
                visibleTracks[j],
                pad + 24 + grid.colW + grid.colGap,
                startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
                grid.colW,
                grid.rowH,
                measuredWidths
              );
            }
          }

          if (hasHighlights) {
            drawHighlightsStrip(listTopBoxY + listBoxH + 18, pad, contentW, 76);
          }

          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            showBranding ? 'VYBE · Personal Music Rankings' : 'Personal Music Rankings',
            w / 2,
            h - pad - 18
          );
          ctx.textAlign = 'left';
        } else {
          // COMPACT (dynamic tight height) & SQUARE (1080x1080)
          const heroY = pad + 38;
          const heroH = ratio === 'square' ? 236 : 248;
          drawGlassPanel(ctx, pad, heroY, contentW, heroH, 28);

          const artSize = heroH - 48;
          drawArtworkTile(ctx, leadImg, pad + 24, heroY + 24, artSize, 20, activeAlbum.title);

          const ringR = 72;
          const ringCx = pad + contentW - 28 - ringR;
          const ringCy = heroY + heroH / 2 - (catLabel ? 14 : 0);
          drawCanvasCircularScore(
            ctx,
            ringCx,
            ringCy,
            ringR,
            activeAlbum.averageScore,
            activeAlbum.formattedAverage ?? '—',
            1
          );
          if (catLabel) {
            drawCanvasCategoryBadge(
              ctx,
              ringCx,
              ringCy + ringR + 8,
              catLabel,
              activeAlbum.averageScore,
              'center'
            );
          }

          const textX = pad + 24 + artSize + 28;
          const maxTitleW = ringCx - ringR - 28 - textX;
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 38px "Outfit", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          const titleLines = wrapLines(ctx, activeAlbum.title, maxTitleW, 2);
          let curY = heroY + 34;
          for (const line of titleLines) {
            ctx.fillText(line, textX, curY);
            curY += 44;
          }

          ctx.fillStyle = 'rgba(228, 228, 231, 0.90)';
          ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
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
          curY += 42;

          ctx.fillStyle = 'rgba(212, 212, 216, 0.78)';
          ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateLine(ctx, statusStr, maxTitleW), textX, curY + 4);

          const scaleY = heroY + heroH + 20;
          const scaleH = 52;
          drawCanvasRatingScaleBar(ctx, pad, scaleY, contentW, scaleH, activeAlbum.averageScore);

          const hasHighlights =
            albumHighlights.bestTracks.length > 0 ||
            albumHighlights.lowestTracks.length > 0;
          const listTopBoxY = scaleY + scaleH + 20;
          const compactBottomPad = ratio === 'compact' ? 42 : pad;
          const compactFooterH = ratio === 'compact' ? 28 : 34;
          const compactHlGap = ratio === 'compact' ? 16 : 18;
          const compactFooterGap = ratio === 'compact' ? 14 : 18;
          const bottomReserved =
            compactBottomPad +
            compactFooterH +
            compactFooterGap +
            (hasHighlights ? 78 + compactHlGap : 0);
          const listBoxH = Math.max(160, h - bottomReserved - listTopBoxY);

          drawGlassPanel(ctx, pad, listTopBoxY, contentW, listBoxH, 24);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
          ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            `${albumTrackItems.length} ${t('rankings.tabSongs').toUpperCase()}`,
            pad + 22,
            listTopBoxY + 18
          );
          ctx.textAlign = 'right';
          ctx.fillText(
            `${activeAlbum.ratedTracksCount}/${totalTracks} ${t('rankings.ratedBadge').toUpperCase()}`,
            pad + contentW - 22,
            listTopBoxY + 18
          );
          ctx.textAlign = 'left';

          const capped = albumTrackItems.slice(0, 36);
          const innerTop = listTopBoxY + 52;
          const innerAvailH = listBoxH - 72;
          const grid = computeTracklistGridLayout({
            ratio: ratio === 'square' ? 'square' : 'compact',
            trackCount: capped.length,
            containerW: contentW - 44,
            availH: innerAvailH,
            scale: 1,
          });
          const visibleTracks = capped.slice(
            0,
            grid.useTwoCols ? grid.maxPerCol * 2 : grid.maxPerCol
          );
          const splitAt = grid.useTwoCols
            ? Math.ceil(visibleTracks.length / 2)
            : visibleTracks.length;
          const measuredWidths = measureRowWidthsForTracklist(visibleTracks, grid.rowH);
          const startRowY = innerTop + grid.verticalOffsetY;

          for (let i = 0; i < splitAt; i += 1) {
            drawTrackRowItem(
              visibleTracks[i],
              pad + 22,
              startRowY + i * (grid.rowH + grid.rowGap),
              grid.colW,
              grid.rowH,
              measuredWidths
            );
          }
          if (grid.useTwoCols) {
            for (let j = splitAt; j < visibleTracks.length; j += 1) {
              drawTrackRowItem(
                visibleTracks[j],
                pad + 22 + grid.colW + grid.colGap,
                startRowY + (j - splitAt) * (grid.rowH + grid.rowGap),
                grid.colW,
                grid.rowH,
                measuredWidths
              );
            }
          }

          if (albumTrackItems.length > visibleTracks.length) {
            ctx.fillStyle = 'rgba(228, 228, 231, 0.72)';
            ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              `+${albumTrackItems.length - visibleTracks.length} more tracks`,
              pad + contentW / 2,
              listTopBoxY + listBoxH - 22
            );
            ctx.textAlign = 'left';
          }

          if (hasHighlights) {
            drawHighlightsStrip(
              listTopBoxY + listBoxH + compactHlGap,
              pad,
              contentW,
              78
            );
          }

          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
          ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            showBranding ? 'VYBE · Personal Music Rankings' : 'Personal Music Rankings',
            w / 2,
            h - compactBottomPad - 14
          );
          ctx.textAlign = 'left';
        }
      }

      /* ---------------- TEMPLATE 2: TOP 5 / 10 / 20 ---------------- */
      if (template === 'top') {
        const maxRows =
          ratio === 'portrait'
            ? 10
            : ratio === 'compact'
              ? 10
              : ratio === 'square'
                ? 6
                : 5;
        const displayRows = topEntries.slice(0, maxRows);
        const imgs = await Promise.all(
          displayRows.map((e) => loadImageForCanvas(e.artwork))
        );
        const startY = pad + 56;
        const availH = h - startY - pad;
        const gap = 14;
        const rowH =
          ratio === 'compact'
            ? displayRows.length >= 8
              ? 96
              : 112
            : Math.max(
                88,
                Math.min(
                  156,
                  Math.floor((availH - Math.max(0, displayRows.length - 1) * gap) / Math.max(1, displayRows.length))
                )
              );
        let curY = startY;

        displayRows.forEach((entry, i) => {
          if (curY + rowH > h - pad + 4) return;
          drawGlassPanel(
            ctx,
            pad,
            curY,
            contentW,
            rowH,
            20,
            entry.rank === 1 ? 'rgba(255,255,255,0.16)' : 'rgba(12,14,24,0.32)',
            entry.rank === 1 ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.14)'
          );

          ctx.fillStyle =
            entry.rank === 1 ? '#fbbf24' : 'rgba(228,228,231,0.85)';
          ctx.font = '800 30px "Outfit", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(`#${entry.rank}`, pad + 24, curY + rowH / 2);

          const thumbSize = rowH - 24;
          drawArtworkTile(
            ctx,
            imgs[i],
            pad + 96,
            curY + 12,
            thumbSize,
            14,
            entry.title
          );

          const tx = pad + 96 + thumbSize + 22;
          const tw = contentW - (tx - pad) - 132;
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 26px "Outfit", sans-serif';
          ctx.fillText(truncateLine(ctx, entry.title, tw), tx, curY + Math.max(16, rowH * 0.2));

          ctx.fillStyle = 'rgba(228,228,231,0.84)';
          ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateLine(ctx, entry.artistName, tw), tx, curY + Math.max(50, rowH * 0.56));

          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = entry.category.accentHex;
          ctx.font = '800 36px "Outfit", sans-serif';
          ctx.fillText(entry.scoreText, pad + contentW - 26, curY + rowH / 2);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';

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
        const startY = pad + 56;
        const availH = h - startY - pad;
        const rowH = Math.floor((availH - 4 * 16) / 5);
        const badgeW = 110;

        for (let tIdx = 0; tIdx < TIER_LIST_META.length; tIdx += 1) {
          const tier = TIER_LIST_META[tIdx];
          const ry = startY + tIdx * (rowH + 16);
          drawGlassPanel(ctx, pad, ry, contentW, rowH, 18, 'rgba(12,14,24,0.32)', 'rgba(255,255,255,0.16)');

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
        const artSize = isWide ? 340 : ratio === 'portrait' ? 350 : 300;
        const leftCenterX = w * 0.28;
        const rightCenterX = w * 0.72;
        const artY = ratio === 'portrait' ? h * 0.24 : h * 0.19;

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

        ctx.fillStyle = 'rgba(228,228,231,0.88)';
        ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          truncateLine(ctx, compareLeft.artistName, 360),
          leftCenterX,
          artY + artSize + 70
        );
        ctx.fillText(
          truncateLine(ctx, compareRight.artistName, 360),
          rightCenterX,
          artY + artSize + 70
        );

        ctx.fillStyle = compareLeft.category?.accentHex || '#38bdf8';
        ctx.font = '800 84px "Outfit", sans-serif';
        ctx.fillText(
          compareLeft.formattedAverage ?? '—',
          leftCenterX,
          artY + artSize + 120
        );

        ctx.fillStyle = compareRight.category?.accentHex || '#38bdf8';
        ctx.fillText(
          compareRight.formattedAverage ?? '—',
          rightCenterX,
          artY + artSize + 120
        );

        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = '800 34px "Outfit", sans-serif';
        ctx.fillText('VS', w / 2, artY + artSize / 2 - 14);

        ctx.fillStyle = 'rgba(244,244,245,0.92)';
        ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
        const verdict =
          cmp.winner === 'tie'
            ? `${t('rankings.compareTie')} · 0.00`
            : `${t('rankings.compareDifference')}: +${cmp.formattedDiff}`;
        ctx.fillText(verdict, w / 2, h - pad - 42);
        ctx.textAlign = 'left';
      }
    },
    [
      ratio,
      template,
      activeAlbum,
      buildAlbumTrackItems,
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
      language,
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

  const videoDimensions = useMemo(() => {
    const hl = getShowcaseAlbumHighlights(albumTrackItems);
    const hasHl = hl.bestTracks.length > 0 || hl.lowestTracks.length > 0;
    return computeAlbumVideoDimensions(ratio, albumTrackItems.length, hasHl);
  }, [ratio, albumTrackItems]);

  const videoLabels = useMemo(() => {
    if (!activeAlbum) {
      return {
        eyebrow: t('rankings.showcaseEyebrow'),
        songsWord: t('rankings.tabSongs'),
        ratedWord: t('rankings.ratedBadge'),
        bestTrackWord: t('rankings.showcaseBestTrack'),
        lowestTrackWord: t('rankings.showcaseLowestTrack'),
        provisionalStatus: '',
        completedStatus: '',
        moreTracksLabel: (count: number) => `+${count}`,
      };
    }
    const totalCount =
      activeAlbum.totalTracks ?? Math.max(activeAlbum.ratedTracksCount, albumTrackItems.length);
    return {
      eyebrow: t('rankings.showcaseEyebrow'),
      songsWord: t('rankings.tabSongs'),
      ratedWord: t('rankings.ratedBadge'),
      bestTrackWord: t('rankings.showcaseBestTrack'),
      lowestTrackWord: t('rankings.showcaseLowestTrack'),
      provisionalStatus: t('rankings.showcaseProvisionalStatus', {
        rated: activeAlbum.ratedTracksCount,
        total: totalCount,
      }),
      completedStatus: t('rankings.showcaseCompletedStatus', {
        rated: activeAlbum.ratedTracksCount,
        total: totalCount,
      }),
      moreTracksLabel: (count: number) => `+${count} tracks`,
    };
  }, [activeAlbum, albumTrackItems.length, t]);

  // Pre-build cached backdrop canvas for interactive 15s preview whenever album/ratio/theme shifts
  useEffect(() => {
    if (!payload || !activeAlbum || template !== 'album' || previewMode !== 'video') return;
    let cancelled = false;
    const { w, h } = videoDimensions;
    const cacheKey = `${activeAlbum.canonicalAlbumKey}:${w}x${h}:${activeAlbum.artwork || ''}`;

    Promise.all([
      loadImageForCanvas(activeAlbum.artwork),
      resolveShowcasePaletteTheme(activeAlbum.artwork, activePalette),
    ]).then(([img, theme]) => {
      if (cancelled) return;
      const accentGlow =
        activeAlbum.averageScore !== null && activeAlbum.averageScore !== undefined
          ? getRatingColorSpec(activeAlbum.averageScore).glowRgba
          : null;
      const backdropCanvas = createCachedVideoBackdropCanvas(w, h, img, theme, accentGlow);
      liveBackdropRef.current = { cacheKey, img, backdropCanvas, theme };

      const canvas = liveVideoCanvasRef.current;
      if (canvas) {
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const catLabel = activeAlbum.category
            ? getRatingCategoryLabel(activeAlbum.category, language)
            : '';
          const tl = evaluateCinematicVideoTimeline(videoPreviewElapsedMs, activeAlbum, {
            durationMs: VIDEO_EXPORT_DURATION_MS,
            hasAudibleAudio: selectedAudioEligibility.eligible,
            reducedMotion: Boolean(settings.reducedMotion),
          });
          renderAlbumVideoFrame(ctx, w, h, {
            album: activeAlbum,
            tracks: albumTrackItems,
            img,
            backdropCanvas,
            theme,
            ratio,
            timeline: tl,
            showBranding,
            catLabel,
            speakerTrackLabel: selectedAudioTrack?.title ?? null,
            labels: videoLabels,
          });
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    payload,
    activeAlbum,
    template,
    previewMode,
    videoDimensions,
    activePalette,
    ratio,
    showBranding,
    language,
    albumTrackItems,
    selectedAudioEligibility.eligible,
    selectedAudioTrack?.title,
    settings.reducedMotion,
    videoLabels,
  ]);

  // Draw paused scrub/static frame updates when timeline slider or toggle changes while paused
  useEffect(() => {
    if (previewMode !== 'video' || videoPreviewPlaying || !activeAlbum) return;
    const cached = liveBackdropRef.current;
    const canvas = liveVideoCanvasRef.current;
    if (!cached || !canvas) return;
    const { w, h } = videoDimensions;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const catLabel = activeAlbum.category
      ? getRatingCategoryLabel(activeAlbum.category, language)
      : '';
    const tl = evaluateCinematicVideoTimeline(videoPreviewElapsedMs, activeAlbum, {
      durationMs: VIDEO_EXPORT_DURATION_MS,
      hasAudibleAudio: selectedAudioEligibility.eligible,
      reducedMotion: Boolean(settings.reducedMotion),
    });
    renderAlbumVideoFrame(ctx, w, h, {
      album: activeAlbum,
      tracks: albumTrackItems,
      img: cached.img,
      backdropCanvas: cached.backdropCanvas,
      theme: cached.theme,
      ratio,
      timeline: tl,
      showBranding,
      catLabel,
      speakerTrackLabel: selectedAudioTrack?.title ?? null,
      labels: videoLabels,
    });
  }, [
    previewMode,
    videoPreviewPlaying,
    videoPreviewElapsedMs,
    activeAlbum,
    videoDimensions,
    language,
    albumTrackItems,
    ratio,
    showBranding,
    selectedAudioEligibility.eligible,
    selectedAudioTrack?.title,
    settings.reducedMotion,
    videoLabels,
  ]);

  // Drive live 15s interactive preview animation (rAF) synced strictly with Timeline
  useEffect(() => {
    if (previewMode !== 'video' || !videoPreviewPlaying || !activeAlbum) return;
    let rafId = 0;
    const startOffset =
      videoPreviewElapsedMs >= VIDEO_EXPORT_DURATION_MS - 100 ? 0 : videoPreviewElapsedMs;
    const startPerf = performance.now() - startOffset;
    const catLabel = activeAlbum.category
      ? getRatingCategoryLabel(activeAlbum.category, language)
      : '';

    const step = (now: number) => {
      const elapsed = Math.min(VIDEO_EXPORT_DURATION_MS, Math.max(0, now - startPerf));
      setVideoPreviewElapsedMs(elapsed);

      const canvas = liveVideoCanvasRef.current;
      const cached = liveBackdropRef.current;
      if (canvas && cached) {
        const { w, h } = videoDimensions;
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const tl = evaluateCinematicVideoTimeline(elapsed, activeAlbum, {
            durationMs: VIDEO_EXPORT_DURATION_MS,
            hasAudibleAudio: selectedAudioEligibility.eligible,
            reducedMotion: Boolean(settings.reducedMotion),
          });
          renderAlbumVideoFrame(ctx, w, h, {
            album: activeAlbum,
            tracks: albumTrackItems,
            img: cached.img,
            backdropCanvas: cached.backdropCanvas,
            theme: cached.theme,
            ratio,
            timeline: tl,
            showBranding,
            catLabel,
            speakerTrackLabel: selectedAudioTrack?.title ?? null,
            labels: videoLabels,
          });
        }
      }

      if (elapsed < VIDEO_EXPORT_DURATION_MS) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setVideoPreviewPlaying(false);
        stopPreviewAudioOnly(true);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    previewMode,
    videoPreviewPlaying,
    activeAlbum,
    videoDimensions,
    language,
    albumTrackItems,
    ratio,
    showBranding,
    selectedAudioEligibility.eligible,
    selectedAudioTrack?.title,
    settings.reducedMotion,
    videoLabels,
    stopPreviewAudioOnly,
  ]);

  const startIsolatedPreviewAudio = useCallback(
    async (offsetMs: number) => {
      stopPreviewAudioOnly(false);
      if (!selectedAudioEligibility.eligible || !selectedAudioEligibility.audioUrl) return;
      try {
        quickPreviewBridge.setQuickPreviewActive(true);
        if (!previewMainSnapRef.current) {
          previewMainSnapRef.current = await quickPreviewBridge.pauseMainForPreview();
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const res = await fetch(selectedAudioEligibility.audioUrl, { credentials: 'include' });
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const audioCtx = new AudioCtx();
        previewAudioCtxRef.current = audioCtx;
        const decoded = await audioCtx.decodeAudioData(arr);

        const win = computeAudioExcerptWindow(
          decoded.duration,
          selectedAudioEligibility.highlightStartSec,
          VIDEO_EXPORT_DURATION_MS / 1000
        );
        const alreadyPlayedSec = Math.max(0, Math.min(win.playDurationSec, offsetMs / 1000));
        const remainingSec = Math.max(0.1, win.playDurationSec - alreadyPlayedSec);
        const normGain = computeSafeNormalizationGain(decoded, win.startSec, win.playDurationSec);
        const masterGain = quickPreviewBridge.getMasterVolumeGain();
        const effectiveGain = Math.max(0, Math.min(1, normGain * masterGain));

        const srcNode = audioCtx.createBufferSource();
        srcNode.buffer = decoded;
        const gainNode = audioCtx.createGain();
        const now = audioCtx.currentTime;
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.linearRampToValueAtTime(
          Math.max(0.0001, effectiveGain),
          now + Math.min(0.35, remainingSec * 0.25)
        );
        const fadeOutStart = Math.max(0.05, remainingSec - win.fadeOutSec);
        gainNode.gain.setValueAtTime(Math.max(0.0001, effectiveGain), now + fadeOutStart);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + remainingSec);

        srcNode.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        previewSourceNodeRef.current = srcNode;
        srcNode.start(now, win.startSec + alreadyPlayedSec, remainingSec);
      } catch {
        stopPreviewAudioOnly(true);
      }
    },
    [selectedAudioEligibility, quickPreviewBridge, stopPreviewAudioOnly]
  );

  const handleToggleVideoPreviewPlay = useCallback(() => {
    if (videoPreviewPlaying) {
      setVideoPreviewPlaying(false);
      stopPreviewAudioOnly(true);
      return;
    }
    const nextStart =
      videoPreviewElapsedMs >= VIDEO_EXPORT_DURATION_MS - 150 ? 0 : videoPreviewElapsedMs;
    setPreviewMode('video');
    setVideoPreviewElapsedMs(nextStart);
    setVideoPreviewPlaying(true);
    void startIsolatedPreviewAudio(nextStart);
  }, [
    videoPreviewPlaying,
    videoPreviewElapsedMs,
    startIsolatedPreviewAudio,
    stopPreviewAudioOnly,
  ]);

  const handleReplayVideoPreview = useCallback(() => {
    setPreviewMode('video');
    setVideoPreviewElapsedMs(0);
    setVideoPreviewPlaying(true);
    void startIsolatedPreviewAudio(0);
  }, [startIsolatedPreviewAudio]);

  const handleRecordWebm = async () => {
    if (!webmSupport.supported || !activeAlbum || webmBusy) return;
    setVideoPreviewPlaying(false);
    stopPreviewAudioOnly(true);
    webmAbortRef.current = false;
    setWebmBusy(true);
    setWebmProgress(0);
    setWebmError(null);
    setWebmMetrics(null);
    if (webmBlobUrl) {
      URL.revokeObjectURL(webmBlobUrl);
      setWebmBlobUrl(null);
    }

    let exportAudioCtx: AudioContext | null = null;
    let exportSourceNode: AudioBufferSourceNode | null = null;

    try {
      const { w, h } = videoDimensions;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Canvas unavailable');

      const [img, theme] = await Promise.all([
        loadImageForCanvas(activeAlbum.artwork),
        resolveShowcasePaletteTheme(activeAlbum.artwork, activePalette),
      ]);

      const accentGlow =
        activeAlbum.averageScore !== null && activeAlbum.averageScore !== undefined
          ? getRatingColorSpec(activeAlbum.averageScore).glowRgba
          : null;
      const backdropCanvas = createCachedVideoBackdropCanvas(w, h, img, theme, accentGlow);

      // Prepare optional authorized local audio stream WITHOUT touching VYBE's main player
      let hasAudioTrack = false;
      let decodedBuffer: AudioBuffer | null = null;
      let audioWin = { startSec: 0, playDurationSec: 0, fadeInSec: 0.4, fadeOutSec: 1.3 };
      let normGain = 0.8;

      if (selectedAudioEligibility.eligible && selectedAudioEligibility.audioUrl) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const resp = await fetch(selectedAudioEligibility.audioUrl, {
              credentials: 'include',
            });
            if (resp.ok) {
              const buf = await resp.arrayBuffer();
              exportAudioCtx = new AudioCtx();
              decodedBuffer = await exportAudioCtx.decodeAudioData(buf);
              audioWin = computeAudioExcerptWindow(
                decodedBuffer.duration,
                selectedAudioEligibility.highlightStartSec,
                VIDEO_EXPORT_DURATION_MS / 1000
              );
              normGain = computeSafeNormalizationGain(
                decodedBuffer,
                audioWin.startSec,
                audioWin.playDurationSec
              );
              hasAudioTrack = audioWin.playDurationSec > 0.1;
            }
          }
        } catch {
          // Graceful silent fallback if audio decode fails cleanly
          hasAudioTrack = false;
          if (exportAudioCtx) {
            void exportAudioCtx.close().catch(() => {});
            exportAudioCtx = null;
          }
        }
      }

      const supportsManualRequestFrame =
        typeof (window as unknown as { CanvasCaptureMediaStreamTrack?: { prototype?: { requestFrame?: unknown } } })
          .CanvasCaptureMediaStreamTrack?.prototype?.requestFrame === 'function';

      const videoStream = supportsManualRequestFrame
        ? canvas.captureStream(0)
        : canvas.captureStream(VIDEO_EXPORT_TARGET_FPS);
      const videoTrack = videoStream.getVideoTracks()[0] as MediaStreamTrack & {
        requestFrame?: () => void;
      };

      const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      let audioDest: MediaStreamAudioDestinationNode | null = null;
      if (hasAudioTrack && exportAudioCtx && decodedBuffer) {
        audioDest = exportAudioCtx.createMediaStreamDestination();
        const audioTracks = audioDest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          combinedTracks.push(...audioTracks);
        } else {
          hasAudioTrack = false;
        }
      }

      const combinedStream = new MediaStream(combinedTracks);
      const chosenMime = hasAudioTrack
        ? webmSupport.audioCapableMimeType
        : webmSupport.mimeType;

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: chosenMime,
        videoBitsPerSecond: 4_200_000,
        ...(hasAudioTrack ? { audioBitsPerSecond: 128_000 } : {}),
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: chosenMime || 'video/webm' }));
        };
      });

      const catLabel = activeAlbum.category
        ? getRatingCategoryLabel(activeAlbum.category, language)
        : '';

      const frameIntervalMs = 1000 / VIDEO_EXPORT_TARGET_FPS; // 33.333ms
      const totalFrames = VIDEO_EXPORT_TOTAL_FRAMES; // 450 frames = 15.0s

      recorder.start(250);

      // Start muxed local audio synced cleanly at t=0
      if (hasAudioTrack && exportAudioCtx && decodedBuffer && audioDest) {
        if (exportAudioCtx.state === 'suspended') {
          await exportAudioCtx.resume().catch(() => {});
        }
        exportSourceNode = exportAudioCtx.createBufferSource();
        exportSourceNode.buffer = decodedBuffer;
        const gainNode = exportAudioCtx.createGain();
        const t0 = exportAudioCtx.currentTime;
        gainNode.gain.setValueAtTime(0.0001, t0);
        gainNode.gain.linearRampToValueAtTime(normGain, t0 + audioWin.fadeInSec);
        const fadeOutStart = Math.max(
          audioWin.fadeInSec + 0.1,
          audioWin.playDurationSec - audioWin.fadeOutSec
        );
        gainNode.gain.setValueAtTime(normGain, t0 + fadeOutStart);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + audioWin.playDurationSec);
        exportSourceNode.connect(gainNode);
        gainNode.connect(audioDest);
        exportSourceNode.start(t0, audioWin.startSec, audioWin.playDurationSec);
      }

      const startWallMs = performance.now();
      let prevFrameDoneMs = startWallMs;
      let lastUiProgressMs = startWallMs;
      const frameIntervals: number[] = [];
      let framesRendered = 0;

      for (let f = 0; f < totalFrames; f += 1) {
        if (webmAbortRef.current) break;

        const simElapsedMs = Math.min(
          VIDEO_EXPORT_DURATION_MS,
          f * frameIntervalMs
        );
        const tl = evaluateCinematicVideoTimeline(simElapsedMs, activeAlbum, {
          durationMs: VIDEO_EXPORT_DURATION_MS,
          hasAudibleAudio: hasAudioTrack,
          reducedMotion: false,
        });

        renderAlbumVideoFrame(ctx, w, h, {
          album: activeAlbum,
          tracks: albumTrackItems,
          img,
          backdropCanvas,
          theme,
          ratio,
          timeline: tl,
          showBranding,
          catLabel,
          speakerTrackLabel: selectedAudioTrack?.title ?? null,
          labels: videoLabels,
        });

        if (typeof videoTrack?.requestFrame === 'function') {
          videoTrack.requestFrame();
        }

        framesRendered += 1;
        const nowDone = performance.now();
        if (f > 0) {
          frameIntervals.push(nowDone - prevFrameDoneMs);
        }
        prevFrameDoneMs = nowDone;

        // Throttle React progress re-renders (~5/sec) so React never stalls Canvas FPS
        if (nowDone - lastUiProgressMs >= 200 || f === totalFrames - 1) {
          lastUiProgressMs = nowDone;
          setWebmProgress(Math.min(99, Math.round(((f + 1) / totalFrames) * 100)));
        }

        const nextTargetWallMs = startWallMs + (f + 1) * frameIntervalMs;
        const waitMs = nextTargetWallMs - performance.now();
        if (waitMs > 1.5) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
        } else if (f % 15 === 0) {
          // Periodic zero-delay yield keeps UI responsive without adding 33ms stutter overhead
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }

      try {
        exportSourceNode?.stop();
      } catch {
        // Ignore already finished
      }

      recorder.stop();
      const blob = await donePromise;
      const totalElapsedMs = Math.max(1, performance.now() - startWallMs);
      const timingSummary = summarizeFrameTimingIntervals(frameIntervals);
      const effectiveFps =
        Math.round((framesRendered / (totalElapsedMs / 1000)) * 10) / 10;

      if (!webmAbortRef.current && blob.size > 0) {
        setWebmProgress(100);
        setWebmBlobUrl(URL.createObjectURL(blob));
        setWebmMetrics({
          framesRendered,
          targetFrames: totalFrames,
          elapsedMs: Math.round(totalElapsedMs),
          effectiveFps,
          avgFrameIntervalMs: timingSummary.avgFrameIntervalMs,
          p95FrameIntervalMs: timingSummary.p95FrameIntervalMs,
          maxFrameIntervalMs: timingSummary.maxFrameIntervalMs,
          width: w,
          height: h,
          mimeType: chosenMime,
          fileSizeBytes: blob.size,
          hasAudioTrack,
          audioSourceKind: hasAudioTrack ? 'local-owned' : selectedAudioEligibility.sourceKind,
          audioTrackTitle: selectedAudioTrack?.title ?? null,
        });
      }
    } catch (err) {
      setWebmError(
        err instanceof Error ? err.message : 'Unable to encode video in this browser.'
      );
    } finally {
      if (exportAudioCtx) {
        void exportAudioCtx.close().catch(() => {});
      }
      setWebmBusy(false);
    }
  };

  if (!payload) return null;

  const isAlbumTemplate = template === 'album' && Boolean(activeAlbum);
  const effectiveAudioExplanation =
    selectedAudioEligibility.reasonCode === 'local-owned'
      ? t('rankings.shareAudioLocalReady')
      : selectedAudioEligibility.reasonCode === 'spotify-stream-restricted'
        ? t('rankings.shareAudioSpotifyUnavailable')
        : selectedAudioEligibility.reasonCode === 'external-stream-restricted'
          ? t('rankings.shareAudioExternalUnavailable')
          : t('rankings.shareAudioNoneUnavailable');

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('rankings.shareTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget && !webmBusy) {
          stopPreviewAudioOnly(true);
          onClose();
        }
      }}
      className="fixed inset-0 z-[225] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-6 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] overflow-hidden"
    >
      <div className="w-full max-w-4xl max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] rounded-2xl sm:rounded-3xl vybe-glass-strong border border-white/15 bg-[#0b0d15]/95 shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Top Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="text-sm sm:text-lg font-bold text-white truncate">
              {t('rankings.shareTitle')}
            </h2>
          </div>
          <button
            type="button"
            disabled={webmBusy}
            onClick={() => {
              setVideoPreviewPlaying(false);
              stopPreviewAudioOnly(true);
              onClose();
            }}
            aria-label={t('common.close')}
            className="min-w-[38px] min-h-[38px] shrink-0 flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Single Clean Scroll Container — Zero Mobile Overlap */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 sm:p-5 flex flex-col md:grid md:grid-cols-[1.05fr_1fr] gap-4 sm:gap-6 items-stretch md:items-start">
          {/* Preview Column (Strictly Contained & Non-Overlapping) */}
          <div
            data-testid="share-preview-surface"
            className="w-full shrink-0 rounded-2xl bg-white/[0.03] border border-white/10 p-2.5 sm:p-3.5 flex flex-col items-center justify-center gap-2.5"
          >
            {isAlbumTemplate && (
              <div className="w-full flex items-center justify-center gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setVideoPreviewPlaying(false);
                    stopPreviewAudioOnly(true);
                    setPreviewMode('image');
                  }}
                  className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    previewMode === 'image'
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('rankings.shareStaticPreviewTab')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('video')}
                  className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    previewMode === 'video'
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('rankings.shareVideoPreviewTab')}</span>
                </button>
              </div>
            )}

            <div className="w-full flex items-center justify-center overflow-hidden rounded-xl min-h-[180px]">
              {previewMode === 'video' && isAlbumTemplate ? (
                <canvas
                  ref={liveVideoCanvasRef}
                  data-testid="share-video-preview-canvas"
                  className="block max-h-[34dvh] sm:max-h-[40dvh] md:max-h-[440px] max-w-full w-auto h-auto rounded-xl shadow-2xl border border-white/15 object-contain"
                />
              ) : rendering || !previewUrl ? (
                <div className="py-16 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-zinc-300" />
                </div>
              ) : (
                <img
                  src={previewUrl}
                  alt={t('rankings.shareTitle')}
                  className="block max-h-[34dvh] sm:max-h-[40dvh] md:max-h-[450px] max-w-full w-auto h-auto rounded-xl shadow-2xl border border-white/15 object-contain"
                />
              )}
            </div>

            {previewMode === 'video' && isAlbumTemplate && (
              <div className="w-full pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-white/10">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleVideoPreviewPlay}
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {videoPreviewPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>{t('rankings.shareVideoPause')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{t('rankings.shareVideoPlay')}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleReplayVideoPreview}
                    aria-label={t('rankings.shareVideoReplay')}
                    title={t('rankings.shareVideoReplay')}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-zinc-300">
                  <span>
                    {(videoPreviewElapsedMs / 1000).toFixed(1)}s / 15.0s
                  </span>
                  {selectedAudioEligibility.eligible ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Volume2 className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-zinc-400">
                      <VolumeX className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Options & Export Controls Column */}
          <div data-testid="share-controls-panel" className="w-full min-w-0 flex flex-col gap-4">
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
                      webmBusy ||
                      (id === 'album' && !activeAlbum) ||
                      (id === 'compare' && (!compareLeft || !compareRight))
                    }
                    onClick={() => setTemplate(id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-35 ${
                      template === id
                        ? 'bg-white text-zinc-950 border-white'
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                  >
                    <span className="block truncate">{label}</span>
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['compact', 'rankings.shareRatioCompact'],
                  ['square', 'rankings.shareRatioSquare'],
                  ['portrait', 'rankings.shareRatioPortrait'],
                  ['landscape', 'rankings.shareRatioLandscape'],
                ] as const
              ).map(([rId, labelKey]) => (
                <button
                  key={rId}
                  type="button"
                  disabled={webmBusy}
                  onClick={() => setRatio(rId)}
                  className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-40 ${
                    ratio === rId
                      ? 'bg-white/18 border-white/35 text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <span className="block truncate">{t(labelKey)}</span>
                </button>
              ))}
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
                className="accent-white w-4 h-4 shrink-0"
              />
            </label>

            {/* Primary Image Export Actions */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => void handleDownloadPng()}
                className="min-h-[42px] flex-1 min-w-[140px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold disabled:opacity-40"
              >
                <Download className="w-4 h-4 shrink-0" />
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
                    <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>{t('rankings.shareCopied')}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 shrink-0" />
                    <span>{t('rankings.shareBtn')}</span>
                  </>
                )}
              </button>
            </div>

            {/* 15s Audiovisual Showcase Video Export (Supports Compact, 1:1, 9:16, 16:9) */}
            {isAlbumTemplate && activeAlbum && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white min-w-0">
                    <Film className="w-4 h-4 text-sky-300 shrink-0" />
                    <span className="truncate">{t('rankings.shareWebmTitle')}</span>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      selectedAudioEligibility.eligible
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                        : 'bg-white/[0.07] text-zinc-300 border border-white/12'
                    }`}
                  >
                    {selectedAudioEligibility.eligible
                      ? t('rankings.shareAudioAudibleBadge')
                      : t('rankings.shareAudioSilentBadge')}
                  </span>
                </div>

                {/* Selected Soundtrack Track + Tie Info + Eligibility Explanation */}
                {selectedAudioTrack && (
                  <div className="rounded-xl bg-black/25 border border-white/10 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Music className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="text-xs font-semibold text-white truncate">
                          {selectedAudioTrack.title}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-zinc-200">
                        {wasTiePickRandom && tiedTopCount > 1
                          ? t('rankings.shareAudioTiedBadge', { count: tiedTopCount })
                          : t('rankings.shareAudioHighestBadge')}
                      </span>
                    </div>

                    <p className="text-[11px] leading-snug text-zinc-400">
                      {effectiveAudioExplanation}
                    </p>

                    {/* Optional alternate local track chooser if album has other eligible local tracks */}
                    {eligibleAlbumAudioAlternatives.length > 0 && (
                      <div className="pt-1">
                        <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                          {t('rankings.shareAudioAlternateOption')}
                        </label>
                        <select
                          value={sessionAudioTrackKey ?? ''}
                          disabled={webmBusy}
                          onChange={(e) => {
                            setSessionAudioTrackKey(e.target.value || null);
                            setWasTiePickRandom(false);
                          }}
                          className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/15 text-xs text-white focus:outline-none focus:border-white/35"
                        >
                          {!selectedAudioEligibility.eligible && (
                            <option value={selectedAudioTrack.canonicalTrackKey}>
                              {selectedAudioTrack.title} ({t('rankings.shareAudioSilentBadge')})
                            </option>
                          )}
                          {eligibleAlbumAudioAlternatives.map(({ track }) => (
                            <option
                              key={track.canonicalTrackKey}
                              value={track.canonicalTrackKey}
                            >
                              {track.title} ({track.score?.toFixed(1) ?? '—'})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {!webmSupport.supported ? (
                  <p className="text-xs text-zinc-400">
                    {t('rankings.shareWebmUnsupported')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={webmBusy}
                        onClick={() => void handleRecordWebm()}
                        className="min-h-[38px] flex-1 min-w-[165px] flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {webmBusy ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span className="font-mono-tabular">
                              {t('rankings.shareWebmRecording', {
                                pct: webmProgress,
                              })}
                            </span>
                          </>
                        ) : (
                          <>
                            <Film className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('rankings.shareWebmRecord')}</span>
                          </>
                        )}
                      </button>

                      {webmBlobUrl && (
                        <a
                          href={webmBlobUrl}
                          download={`vybe-showcase-${ratio}-${activeAlbum.title
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')}.webm`}
                          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('rankings.shareWebmDownload')}</span>
                        </a>
                      )}
                    </div>

                    {webmError && (
                      <p className="text-[11px] text-rose-300">{webmError}</p>
                    )}

                    {webmMetrics && (
                      <p
                        data-testid="share-video-metrics"
                        className="text-[11px] font-mono-tabular text-zinc-400"
                      >
                        {t('rankings.shareVideoMetrics', {
                          fps: webmMetrics.effectiveFps.toFixed(1),
                          frames: webmMetrics.framesRendered,
                          secs: (webmMetrics.elapsedMs / 1000).toFixed(1),
                          width: webmMetrics.width,
                          height: webmMetrics.height,
                        })}{' '}
                        · {(webmMetrics.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </p>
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
