import {
  Check,
  Copy,
  Disc3,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  MessageCircle,
  Palette,
  Share2,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { Track } from '../types/music';
import {
  extractArtworkShareSuggestions,
  getFallbackShareColors,
  hexToRgb,
  relativeLuminance,
  rgbToHex,
  ShareColorOption,
} from '../utils/artworkPalette';
import { ArtworkImage } from './ArtworkImage';

export type ShareTemplateId = 'minimal' | 'cinematic' | 'vybe' | 'story' | 'canvas';
export type ShareBackgroundMode = 'album' | 'gradient' | 'solid' | 'blurred' | 'canvas';
export type ShareLockupAlign = 'classic' | 'centered';

interface MobileShareSheetProps {
  open: boolean;
  onClose: () => void;
  track: Track;
  canvasVideoUrl: string | null;
}

function getShareableTrackUrl(track: Track): string {
  if (track.externalUrl) return track.externalUrl;
  if (track.spotifyId) {
    const cleanId = track.spotifyId.replace(/^sp-trk-/, '');
    if (/^[A-Za-z0-9]{15,30}$/.test(cleanId)) {
      return `https://open.spotify.com/track/${cleanId}`;
    }
  }
  if (typeof window !== 'undefined') return window.location.origin;
  return 'https://vybe.app';
}

function drawRoundedRectPath(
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
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  const lastIdx = lines.length - 1;
  while (ctx.measureText(lines[lastIdx]).width > maxWidth && lines[lastIdx].length > 3) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -2)}…`;
  }
  return lines;
}

function resolveCorsSafeArtworkUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('https://')) {
    return `/api/thumbnail?url=${encodeURIComponent(url)}`;
  }
  return url;
}

async function loadCorsArtwork(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const readable = resolveCorsSafeArtworkUrl(url);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 4000);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = readable;
  });
}

function drawCoverArtwork(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  color: ShareColorOption,
  fallbackTitle: string
) {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  if (img) {
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const artGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    artGrad.addColorStop(0, color.primaryHex);
    artGrad.addColorStop(1, color.secondaryHex);
    ctx.fillStyle = artGrad;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color.accentHex;
    ctx.font = `700 ${Math.round(w * 0.22)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackTitle.slice(0, 2).toUpperCase(), x + w / 2, y + h / 2);
  }
  ctx.restore();
}

async function renderShareCardBlob(options: {
  track: Track;
  template: ShareTemplateId;
  bgMode: ShareBackgroundMode;
  color: ShareColorOption;
  lockupAlign: ShareLockupAlign;
  glassSheen: boolean;
  listenOnLabel: string;
}): Promise<Blob | null> {
  const {
    track,
    template,
    bgMode,
    color,
    lockupAlign,
    glassSheen,
    listenOnLabel,
  } = options;
  const isVertical = template === 'story' || template === 'canvas';
  const width = 1080;
  const height = isVertical ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Export uses permitted official album artwork even when Canvas live preview is active
  const effectiveBg = bgMode === 'canvas' ? 'album' : bgMode;
  const img = await loadCorsArtwork(track.officialArtwork || track.artwork);

  // 1. Base Backdrop Layer
  if (effectiveBg === 'solid') {
    ctx.fillStyle = color.primaryHex;
    ctx.fillRect(0, 0, width, height);
  } else {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, color.primaryHex);
    grad.addColorStop(1, color.secondaryHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Full-bleed artwork or blurred backdrop
  if (img && (template === 'canvas' || effectiveBg === 'blurred' || effectiveBg === 'album')) {
    ctx.save();
    if (template === 'canvas' && effectiveBg === 'album') {
      ctx.globalAlpha = 0.94;
      ctx.filter = 'none';
    } else if (effectiveBg === 'blurred') {
      ctx.globalAlpha = 0.62;
      ctx.filter = 'blur(42px) saturate(1.22)';
    } else {
      ctx.globalAlpha = 0.36;
      ctx.filter = 'blur(26px)';
    }
    const scale = Math.max(width / img.width, height / img.height) * (effectiveBg === 'blurred' ? 1.15 : 1.02);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();

    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(8, 10, 15, 0.34)');
    scrim.addColorStop(0.5, 'rgba(8, 10, 15, 0.28)');
    scrim.addColorStop(1, 'rgba(8, 10, 15, 0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  const useDarkInk =
    template !== 'canvas' &&
    (effectiveBg === 'solid' || effectiveBg === 'gradient') &&
    color.isLightSurface;

  const primaryText = useDarkInk ? '#10131A' : '#F8FAFC';
  const secondaryText = useDarkInk
    ? 'rgba(16, 19, 26, 0.72)'
    : 'rgba(232, 238, 248, 0.78)';
  const subtleStroke = useDarkInk
    ? 'rgba(16, 19, 26, 0.14)'
    : 'rgba(255, 255, 255, 0.2)';

  // Optional diagonal glass sheen across backdrop
  if (glassSheen && template !== 'vybe') {
    const sheen = ctx.createLinearGradient(0, 0, width, height * 0.65);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Template Composition
  if (template === 'canvas') {
    // Vertical 9:16 Tarjeta Canvas full-bleed composition with bottom glass dock
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText('VYBE', 76, 106);

    if (track.sourceType === 'spotify') {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
      ctx.font = '600 28px system-ui, -apple-system, sans-serif';
      ctx.fillText('Spotify', width - 76, 106);
    }

    const dockW = width - 112;
    const dockH = 264;
    const dockX = 56;
    const dockY = height - dockH - 84;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    drawRoundedRectPath(ctx, dockX, dockY, dockW, dockH, 42);
    ctx.fillStyle = 'rgba(12, 14, 22, 0.72)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, dockX, dockY, dockW, dockH, 42);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();
    ctx.restore();

    const thumbSize = 184;
    const thumbX = dockX + 40;
    const thumbY = dockY + (dockH - thumbSize) / 2;
    drawCoverArtwork(ctx, img, thumbX, thumbY, thumbSize, thumbSize, 26, color, track.title);

    const txtX = thumbX + thumbSize + 36;
    const txtMaxW = dockW - thumbSize - 112;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 46px system-ui, -apple-system, sans-serif';
    const titleLines = wrapCanvasText(ctx, track.title, txtMaxW, 2);
    const titleStartY = titleLines.length > 1 ? dockY + 96 : dockY + 118;
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, txtX, titleStartY + idx * 54);
    });

    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.font = '500 32px system-ui, -apple-system, sans-serif';
    const artistLine = wrapCanvasText(ctx, track.artistName, txtMaxW, 1)[0];
    ctx.fillText(artistLine, txtX, titleStartY + titleLines.length * 54 + 12);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.94);
    });
  }

  if (template === 'vybe') {
    // Redesigned Collectible VYBE Signature Card — concentric geometry, zero clipping
    const pad = 48;
    const cardX = pad;
    const cardY = pad;
    const cardW = width - pad * 2;
    const cardH = height - pad * 2;
    const innerRad = 44;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 48;
    ctx.shadowOffsetY = 20;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, innerRad);
    ctx.fillStyle = useDarkInk
      ? 'rgba(255, 255, 255, 0.62)'
      : 'rgba(11, 13, 20, 0.66)';
    ctx.fill();
    ctx.restore();

    if (glassSheen) {
      ctx.save();
      drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, innerRad);
      ctx.clip();
      const foilGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
      foilGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      foilGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.03)');
      foilGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = foilGrad;
      ctx.fillRect(cardX, cardY, cardW, cardH);
      ctx.restore();
    }

    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, innerRad);
    ctx.lineWidth = 3;
    ctx.strokeStyle = subtleStroke;
    ctx.stroke();
    ctx.restore();

    // Inner card header
    ctx.textAlign = 'left';
    ctx.fillStyle = primaryText;
    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('VYBE', cardX + 54, cardY + 86);

    const editionLabel =
      track.releaseDate?.slice(0, 4) ||
      (track.sourceType === 'spotify' ? 'Spotify' : 'EDITION');
    ctx.textAlign = 'right';
    ctx.fillStyle = secondaryText;
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(editionLabel.toUpperCase(), cardX + cardW - 54, cardY + 86);

    // Framed collectible artwork
    const artSize = 640;
    const artX = (width - artSize) / 2;
    const artY = cardY + 148;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 20;
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 32);
    ctx.fillStyle = color.secondaryHex;
    ctx.fill();
    ctx.restore();

    drawCoverArtwork(ctx, img, artX, artY, artSize, artSize, 32, color, track.title);

    ctx.save();
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 32);
    ctx.lineWidth = 2;
    ctx.strokeStyle = subtleStroke;
    ctx.stroke();
    ctx.restore();

    const isCentered = lockupAlign === 'centered';
    const textX = isCentered ? width / 2 : cardX + 62;
    const maxTextW = isCentered ? cardW - 140 : cardW - 124;
    ctx.textAlign = isCentered ? 'center' : 'left';

    const titleY = artY + artSize + 92;
    ctx.fillStyle = primaryText;
    ctx.font = '700 54px system-ui, -apple-system, sans-serif';
    const titleLines = wrapCanvasText(ctx, track.title, maxTextW, 2);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, textX, titleY + i * 64);
    });

    const artistY = titleY + titleLines.length * 64 + 14;
    ctx.fillStyle = secondaryText;
    ctx.font = '500 35px system-ui, -apple-system, sans-serif';
    const artistLine = wrapCanvasText(ctx, track.artistName, maxTextW, 1)[0];
    ctx.fillText(artistLine, textX, artistY);

    // Hairline divider + footer
    const dividerY = cardY + cardH - 102;
    ctx.strokeStyle = subtleStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cardX + 54, dividerY);
    ctx.lineTo(cardX + cardW - 54, dividerY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = secondaryText;
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    const albumFoot = wrapCanvasText(
      ctx,
      track.albumTitle || listenOnLabel,
      cardW * 0.58,
      1
    )[0];
    ctx.fillText(albumFoot.toUpperCase(), cardX + 54, cardY + cardH - 46);

    ctx.textAlign = 'right';
    ctx.fillText(
      track.sourceType === 'spotify' ? 'SPOTIFY' : 'VYBE',
      cardX + cardW - 54,
      cardY + cardH - 46
    );

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.94);
    });
  }

  // Minimal / Cinematic / Story 9:16
  ctx.textAlign = 'left';
  ctx.fillStyle = primaryText;
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('VYBE', 76, 102);

  if (track.sourceType === 'spotify') {
    ctx.textAlign = 'right';
    ctx.fillStyle = secondaryText;
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('Spotify', width - 76, 102);
  }

  const artSize = isVertical ? 690 : template === 'cinematic' ? 760 : 620;
  const artX = (width - artSize) / 2;
  const artY = isVertical ? 360 : template === 'cinematic' ? 160 : 195;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 24;
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 40);
  ctx.fillStyle = color.secondaryHex;
  ctx.fill();
  ctx.restore();

  drawCoverArtwork(ctx, img, artX, artY, artSize, artSize, 40, color, track.title);

  const isCentered =
    lockupAlign === 'centered' || (lockupAlign === 'classic' && template !== 'cinematic');
  const textX = isCentered ? width / 2 : artX;
  const maxTextW = isCentered ? width - 170 : artSize;
  ctx.textAlign = isCentered ? 'center' : 'left';

  const textYBase = artY + artSize + (isVertical ? 110 : 88);
  ctx.fillStyle = primaryText;
  ctx.font = '700 56px system-ui, -apple-system, sans-serif';
  const titleLines = wrapCanvasText(ctx, track.title, maxTextW, 2);
  titleLines.forEach((line, i) => {
    ctx.fillText(line, textX, textYBase + i * 66);
  });

  const artistY = textYBase + titleLines.length * 66 + 18;
  ctx.fillStyle = secondaryText;
  ctx.font = '500 36px system-ui, -apple-system, sans-serif';
  const artistLines = wrapCanvasText(ctx, track.artistName, maxTextW, 1);
  ctx.fillText(artistLines[0], textX, artistY);

  const footerY = isVertical ? height - 135 : height - 88;
  ctx.textAlign = 'center';
  ctx.fillStyle = secondaryText;
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(`VYBE · ${listenOnLabel.toUpperCase()}`, width / 2, footerY);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.94);
  });
}

export function MobileShareSheet({
  open,
  onClose,
  track,
  canvasVideoUrl,
}: MobileShareSheetProps) {
  const { activePalette, settings } = useVybe();
  const { t } = useTranslation();

  const [template, setTemplate] = useState<ShareTemplateId>('vybe');
  const [bgMode, setBgMode] = useState<ShareBackgroundMode>('album');
  const [lockupAlign, setLockupAlign] = useState<ShareLockupAlign>('classic');
  const [glassSheen, setGlassSheen] = useState<boolean>(true);
  const [suggestions, setSuggestions] = useState<ShareColorOption[]>(() =>
    getFallbackShareColors(activePalette)
  );
  const [selectedColorId, setSelectedColorId] = useState<string>('dominant');
  const [customHex, setCustomHex] = useState<string>(() =>
    rgbToHex(activePalette.primary)
  );
  const [isCustomSelected, setIsCustomSelected] = useState<boolean>(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    extractArtworkShareSuggestions(
      track.officialArtwork || track.artwork,
      activePalette
    ).then((list) => {
      if (!cancelled) setSuggestions(list);
    });
    return () => {
      cancelled = true;
    };
  }, [open, track.officialArtwork, track.artwork, activePalette]);

  useEffect(() => {
    if (!isCustomSelected) {
      setCustomHex(rgbToHex(activePalette.primary));
    }
  }, [activePalette.primary, isCustomSelected]);

  useEffect(() => {
    if (!canvasVideoUrl && bgMode === 'canvas') {
      setBgMode('album');
    }
  }, [canvasVideoUrl, bgMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeColor: ShareColorOption = useMemo(() => {
    if (isCustomSelected) {
      const rgb = hexToRgb(customHex);
      const isLight = relativeLuminance(rgb) > 0.45;
      return {
        id: 'custom',
        kind: 'dominant',
        primaryHex: customHex,
        secondaryHex: '#0A0C12',
        accentHex: isLight ? '#12151E' : '#E2E8F0',
        isLightSurface: isLight,
      };
    }
    return (
      suggestions.find((c) => c.id === selectedColorId) ??
      suggestions[0] ??
      getFallbackShareColors(activePalette)[0]
    );
  }, [isCustomSelected, customHex, suggestions, selectedColorId, activePalette]);

  const shareUrl = useMemo(() => getShareableTrackUrl(track), [track]);
  const shareMessage = `${track.title} — ${track.artistName} · VYBE`;

  const flashToast = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast(null), 2400);
  };

  const handleSelectTemplate = (nextTpl: ShareTemplateId) => {
    setTemplate(nextTpl);
    if (nextTpl === 'canvas') {
      setBgMode(canvasVideoUrl ? 'canvas' : 'album');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      flashToast(t('mobileShare.copied'));
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      flashToast(shareUrl);
    }
  };

  const handleDownloadCard = async () => {
    setBusyExport(true);
    try {
      const blob = await renderShareCardBlob({
        track,
        template,
        bgMode,
        color: activeColor,
        lockupAlign,
        glassSheen,
        listenOnLabel: t('mobileShare.shareListenOn'),
      });
      if (!blob) {
        flashToast(t('mobileShare.exportError'));
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = `${track.title}-${track.artistName}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 48);
      link.href = objectUrl;
      link.download = `vybe-${safeName || 'track'}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      flashToast(t('mobileShare.cardSaved'));
    } catch {
      flashToast(t('mobileShare.exportError'));
    } finally {
      setBusyExport(false);
    }
  };

  const handleNativeShare = async () => {
    setBusyExport(true);
    try {
      const blob = await renderShareCardBlob({
        track,
        template,
        bgMode,
        color: activeColor,
        lockupAlign,
        glassSheen,
        listenOnLabel: t('mobileShare.shareListenOn'),
      });

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = blob
          ? new File([blob], 'vybe-share-card.png', { type: 'image/png' })
          : null;
        if (file && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: track.title,
            text: shareMessage,
            url: shareUrl,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: track.title,
          text: shareMessage,
          url: shareUrl,
        });
        return;
      }

      if (blob) {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = 'vybe-share-card.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        flashToast(t('mobileShare.cardSaved'));
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        await handleCopyLink();
      }
    } finally {
      setBusyExport(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const isVerticalTemplate = template === 'story' || template === 'canvas';
  const showVideoPreview = Boolean(canvasVideoUrl && bgMode === 'canvas');

  const isLightPreview =
    template !== 'canvas' &&
    (bgMode === 'solid' || bgMode === 'gradient') &&
    activeColor.isLightSurface;

  const cardBackgroundStyle: React.CSSProperties =
    bgMode === 'solid'
      ? { background: activeColor.primaryHex }
      : bgMode === 'gradient'
        ? {
            background: `linear-gradient(145deg, ${activeColor.primaryHex} 0%, ${activeColor.secondaryHex} 100%)`,
          }
        : {
            background: `linear-gradient(155deg, ${activeColor.primaryHex} 0%, ${activeColor.secondaryHex} 70%, #090B10 100%)`,
          };

  const templates: { id: ShareTemplateId; label: string }[] = [
    { id: 'minimal', label: t('mobileShare.tplMinimal') },
    { id: 'cinematic', label: t('mobileShare.tplCinematic') },
    { id: 'vybe', label: t('mobileShare.tplVybe') },
    { id: 'story', label: t('mobileShare.tplStory') },
    { id: 'canvas', label: t('mobileShare.tplCanvas') },
  ];

  const bgOptions: { id: ShareBackgroundMode; label: string; available: boolean }[] = [
    { id: 'album', label: t('mobileShare.bgAlbum'), available: true },
    { id: 'gradient', label: t('mobileShare.bgGradient'), available: true },
    { id: 'solid', label: t('mobileShare.bgSolid'), available: true },
    { id: 'blurred', label: t('mobileShare.bgBlurred'), available: true },
    {
      id: 'canvas',
      label: t('mobileShare.bgCanvas'),
      available: Boolean(canvasVideoUrl),
    },
  ];

  const colorLabels: Record<ShareColorOption['kind'], string> = {
    dominant: t('mobileShare.colorDominant'),
    gradient: t('mobileShare.colorGradient'),
    cinematic: t('mobileShare.colorCinematic'),
    pastel: t('mobileShare.colorPastel'),
    vybe: t('mobileShare.colorVybe'),
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `${shareMessage} ${shareUrl}`
  )}`;

  const editionText =
    track.releaseDate?.slice(0, 4) ||
    (track.sourceType === 'spotify' ? 'Spotify' : 'VYBE');

  const artworkSrc = track.officialArtwork || track.artwork;

  const isCenteredLockup =
    lockupAlign === 'centered' ||
    (lockupAlign === 'classic' && (template === 'minimal' || template === 'story'));

  const hasNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return createPortal(
    <div
      className="fixed inset-0 z-[195] flex flex-col justify-end md:items-center md:justify-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t('mobileShare.title')}
      data-testid="mobile-share-sheet"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        style={{ borderColor: 'var(--music-border)' }}
        className="relative w-full md:max-w-xl max-h-[92dvh] md:max-h-[88dvh] flex flex-col rounded-t-3xl md:rounded-3xl vybe-liquid-glass border-t md:border shadow-[0_-24px_70px_rgba(0,0,0,0.85)] md:shadow-[0_28px_80px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        {/* Drag Handle + Header */}
        <div className="shrink-0 px-4 pt-2.5 md:pt-4 pb-2 md:pb-3 border-b border-white/10 flex flex-col">
          <span
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-2 md:hidden"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2
                className="font-display text-base font-bold truncate"
                style={{ color: 'var(--music-text-primary)' }}
              >
                {t('mobileShare.title')}
              </h2>
              <p
                className="text-[11px] truncate"
                style={{ color: 'var(--music-text-secondary)' }}
              >
                {t('mobileShare.customizeHeading')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll px-4 py-4 space-y-4">
          {/* Live Interactive Preview */}
          <div className="flex flex-col items-center justify-center">
            <div
              data-testid="mobile-share-preview-card"
              style={{
                ...cardBackgroundStyle,
                borderColor:
                  template === 'vybe'
                    ? isLightPreview
                      ? 'rgba(16, 19, 26, 0.16)'
                      : 'rgba(255, 255, 255, 0.28)'
                    : 'rgba(255, 255, 255, 0.16)',
              }}
              className={`relative overflow-hidden rounded-[26px] shadow-[0_22px_54px_rgba(0,0,0,0.68)] border transition-all duration-300 ${
                isVerticalTemplate
                  ? 'w-[184px] aspect-[9/16]'
                  : 'w-[248px] aspect-[4/5]'
              }`}
            >
              {/* In-app Canvas live background OR full-bleed / blurred artwork */}
              {showVideoPreview && canvasVideoUrl && (
                <video
                  key={canvasVideoUrl}
                  src={canvasVideoUrl}
                  autoPlay={!settings.reducedMotion}
                  loop
                  muted
                  playsInline
                  disableRemotePlayback
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              )}

              {!showVideoPreview &&
                artworkSrc &&
                (template === 'canvas' || bgMode === 'blurred' || bgMode === 'album') && (
                  <img
                    src={artworkSrc}
                    alt=""
                    aria-hidden="true"
                    className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                      bgMode === 'blurred'
                        ? 'scale-125 blur-xl opacity-75 saturate-125'
                        : template === 'canvas'
                          ? 'scale-[1.03] opacity-95'
                          : 'scale-125 blur-2xl opacity-38'
                    }`}
                  />
                )}

              {/* Readability scrim over artwork / Canvas video */}
              {(showVideoPreview ||
                template === 'canvas' ||
                bgMode === 'blurred' ||
                bgMode === 'album') && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/22 to-black/86 pointer-events-none"
                />
              )}

              {/* Optional Subtle Glass Specular Sheen */}
              {glassSheen && template !== 'vybe' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.16] via-transparent to-transparent"
                />
              )}

              {/* Template 5: Tarjeta Canvas (Full-bleed 9:16 + floating bottom glass dock) */}
              {template === 'canvas' ? (
                <div className="relative z-10 w-full h-full flex flex-col justify-between p-3">
                  <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
                    <span className="font-display text-[10px] font-bold tracking-[0.22em] uppercase text-white drop-shadow">
                      VYBE
                    </span>
                    {track.sourceType === 'spotify' && (
                      <span className="text-[9px] font-semibold tracking-wide text-white/80 drop-shadow">
                        Spotify
                      </span>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#0B0D14]/70 backdrop-blur-md border border-white/20 p-2 flex items-center gap-2 shadow-xl">
                    <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 ring-1 ring-white/20 bg-white/10 flex items-center justify-center">
                      {artworkSrc ? (
                        <ArtworkImage
                          src={artworkSrc}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-4 h-4 text-white/75" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-left">
                      <p className="font-display text-[11px] font-bold text-white leading-tight line-clamp-1">
                        {track.title}
                      </p>
                      <p className="text-[10px] text-white/75 truncate leading-tight mt-0.5">
                        {track.artistName}
                      </p>
                    </div>
                  </div>
                </div>
              ) : template === 'vybe' ? (
                /* Template 3: VYBE Signature Collectible Card — exact concentric geometry, zero clipping */
                <div className="relative z-10 w-full h-full p-2.5 flex flex-col">
                  <div
                    style={{
                      background: isLightPreview
                        ? 'linear-gradient(155deg, rgba(255,255,255,0.72) 0%, rgba(244,246,250,0.58) 100%)'
                        : 'linear-gradient(155deg, rgba(255,255,255,0.09) 0%, rgba(11,13,20,0.68) 45%, rgba(8,10,16,0.78) 100%)',
                      borderColor: isLightPreview
                        ? 'rgba(16, 19, 26, 0.14)'
                        : 'rgba(255, 255, 255, 0.22)',
                      boxShadow: isLightPreview
                        ? 'inset 0 1px 0 rgba(255,255,255,0.85)'
                        : 'inset 0 1px 0 rgba(255,255,255,0.24)',
                    }}
                    className="relative flex-1 min-h-0 w-full rounded-[17px] border backdrop-blur-md overflow-hidden flex flex-col justify-between p-3.5"
                  >
                    {glassSheen && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.18] via-transparent to-white/[0.04]"
                      />
                    )}

                    {/* Collectible Top Metadata Row */}
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span
                        className={`font-display text-[10px] font-bold tracking-[0.22em] uppercase ${
                          isLightPreview ? 'text-[#10131A]' : 'text-white'
                        }`}
                      >
                        VYBE
                      </span>
                      <span
                        className={`text-[9px] font-semibold tracking-[0.14em] uppercase ${
                          isLightPreview ? 'text-[#10131A]/65' : 'text-white/70'
                        }`}
                      >
                        {editionText}
                      </span>
                    </div>

                    {/* Framed Artwork */}
                    <div
                      className={`relative z-10 mx-auto w-[124px] h-[124px] rounded-[14px] overflow-hidden shadow-[0_14px_30px_rgba(0,0,0,0.42)] flex items-center justify-center ${
                        isLightPreview
                          ? 'ring-1 ring-black/15 bg-black/5'
                          : 'ring-1 ring-white/25 bg-white/[0.08]'
                      }`}
                    >
                      {artworkSrc ? (
                        <ArtworkImage
                          src={artworkSrc}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3
                          className={`w-8 h-8 ${
                            isLightPreview ? 'text-[#10131A]/60' : 'text-white/75'
                          }`}
                        />
                      )}
                    </div>

                    {/* Bottom Song Lockup + Collectible Footer */}
                    <div className="relative z-10 space-y-2">
                      <div className={isCenteredLockup ? 'text-center' : 'text-left'}>
                        <p
                          className={`font-display text-[13px] font-bold leading-snug line-clamp-1 ${
                            isLightPreview ? 'text-[#10131A]' : 'text-[#F8FAFC]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p
                          className={`text-[11px] truncate ${
                            isLightPreview ? 'text-[#10131A]/72' : 'text-white/75'
                          }`}
                        >
                          {track.artistName}
                        </p>
                      </div>

                      <div
                        className={`pt-1.5 border-t flex items-center justify-between gap-2 text-[8.5px] font-semibold uppercase tracking-[0.12em] ${
                          isLightPreview
                            ? 'border-black/10 text-[#10131A]/60'
                            : 'border-white/14 text-white/60'
                        }`}
                      >
                        <span className="truncate">
                          {track.albumTitle || t('mobileShare.shareListenOn')}
                        </span>
                        {track.sourceType === 'spotify' && (
                          <span className="shrink-0">Spotify</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Templates 1, 2, 4: Minimal / Cinematic / Story 9:16 */
                <div className="relative z-10 w-full h-full flex flex-col justify-between p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-display text-[10px] font-bold tracking-[0.22em] uppercase ${
                        isLightPreview ? 'text-[#10131A]/85' : 'text-white'
                      }`}
                    >
                      VYBE
                    </span>
                    {track.sourceType === 'spotify' && (
                      <span
                        className={`text-[9px] font-semibold tracking-wide ${
                          isLightPreview ? 'text-[#10131A]/65' : 'text-white/75'
                        }`}
                      >
                        Spotify
                      </span>
                    )}
                  </div>

                  <div
                    className={`mx-auto overflow-hidden shadow-2xl flex items-center justify-center ${
                      isLightPreview
                        ? 'ring-1 ring-black/15 bg-black/5'
                        : 'ring-1 ring-white/22 bg-white/[0.08]'
                    } ${
                      template === 'story'
                        ? 'w-28 h-28 rounded-2xl'
                        : template === 'cinematic'
                          ? 'w-36 h-36 rounded-2xl'
                          : 'w-32 h-32 rounded-2xl'
                    }`}
                  >
                    {artworkSrc ? (
                      <ArtworkImage
                        src={artworkSrc}
                        alt={track.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3
                        className={`w-8 h-8 ${
                          isLightPreview ? 'text-[#10131A]/60' : 'text-white/75'
                        }`}
                      />
                    )}
                  </div>

                  <div className={`space-y-0.5 ${isCenteredLockup ? 'text-center' : 'text-left'}`}>
                    <p
                      className={`font-display text-sm font-bold leading-snug line-clamp-2 ${
                        isLightPreview ? 'text-[#10131A]' : 'text-[#F8FAFC]'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p
                      className={`text-xs truncate ${
                        isLightPreview ? 'text-[#10131A]/75' : 'text-white/78'
                      }`}
                    >
                      {track.artistName}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {template === 'canvas' && !canvasVideoUrl ? (
              <p
                className="mt-2.5 text-[11px] text-center max-w-xs leading-snug"
                style={{ color: 'var(--music-text-secondary)' }}
              >
                {t('mobileShare.canvasUnavailableNote')}
              </p>
            ) : (bgMode === 'canvas' || (template === 'canvas' && canvasVideoUrl)) ? (
              <p
                className="mt-2.5 text-[11px] text-center max-w-xs leading-snug"
                style={{ color: 'var(--music-text-secondary)' }}
              >
                {t('mobileShare.canvasExportNote')}
              </p>
            ) : null}
          </div>

          {/* Template Selector (5 Templates including Tarjeta Canvas) */}
          <div className="space-y-1.5">
            <p
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--music-text-secondary)' }}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t('mobileShare.templateHeading')}</span>
            </p>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {templates.map((tpl) => {
                const active = template === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl.id)}
                    aria-pressed={active}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--music-accent-soft)',
                            borderColor: 'rgba(var(--music-accent-rgb), 0.55)',
                            color: '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`shrink-0 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors border flex items-center gap-1.5 ${
                      active
                        ? ''
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.09]'
                    }`}
                  >
                    {tpl.id === 'canvas' && (
                      <Film
                        className="w-3.5 h-3.5 shrink-0"
                        style={active ? { color: 'var(--music-accent)' } : undefined}
                      />
                    )}
                    <span className="whitespace-nowrap">{tpl.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background Selector */}
          <div className="space-y-1.5">
            <p
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--music-text-secondary)' }}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{t('mobileShare.backgroundHeading')}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {bgOptions
                .filter((opt) => opt.available)
                .map((opt) => {
                  const active = bgMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBgMode(opt.id)}
                      aria-pressed={active}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--music-accent-soft)',
                              borderColor: 'rgba(var(--music-accent-rgb), 0.55)',
                              color: '#FFFFFF',
                            }
                          : undefined
                      }
                      className={`min-h-[38px] flex-1 min-w-[82px] px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors border ${
                        active
                          ? ''
                          : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.09]'
                      }`}
                    >
                      {opt.id === 'canvas' && (
                        <Film
                          className="w-3.5 h-3.5 shrink-0"
                          style={active ? { color: 'var(--music-accent)' } : undefined}
                        />
                      )}
                      {opt.id === 'gradient' && (
                        <Sparkles
                          className="w-3.5 h-3.5 shrink-0"
                          style={active ? { color: 'var(--music-accent)' } : undefined}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Artwork-Suggested Color Palette + Custom Picker */}
          <div className="space-y-2">
            <p
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--music-text-secondary)' }}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{t('mobileShare.colorsHeading')}</span>
            </p>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {suggestions.map((c) => {
                const selected = !isCustomSelected && selectedColorId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setIsCustomSelected(false);
                      setSelectedColorId(c.id);
                      if (bgMode === 'canvas') setBgMode('gradient');
                    }}
                    aria-pressed={selected}
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--music-accent-soft)',
                            borderColor: 'rgba(var(--music-accent-rgb), 0.55)',
                            color: '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 min-h-[40px] rounded-xl border text-xs transition-all ${
                      selected ? '' : 'bg-white/[0.04] border-white/10 text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full ring-1 ring-white/30 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${c.primaryHex}, ${c.secondaryHex})`,
                      }}
                    />
                    <span className="whitespace-nowrap">{colorLabels[c.kind]}</span>
                  </button>
                );
              })}

              {/* Manual Custom Color Input */}
              <label
                style={
                  isCustomSelected
                    ? {
                        backgroundColor: 'var(--music-accent-soft)',
                        borderColor: 'rgba(var(--music-accent-rgb), 0.55)',
                      }
                    : undefined
                }
                className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-xl border border-white/15 bg-white/[0.05] text-xs text-zinc-200 cursor-pointer"
              >
                <input
                  type="color"
                  value={customHex}
                  onChange={(e) => {
                    setCustomHex(e.target.value);
                    setIsCustomSelected(true);
                    if (bgMode === 'canvas') setBgMode('solid');
                  }}
                  aria-label={t('mobileShare.customColorAria')}
                  className="w-5 h-5 rounded-full border-0 bg-transparent p-0 cursor-pointer"
                />
                <span className="sr-only">{t('mobileShare.customColorAria')}</span>
              </label>
            </div>
          </div>

          {/* Compact Layout Alignment & Card Finish Controls */}
          <div className="space-y-1.5">
            <p
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--music-text-secondary)' }}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t('mobileShare.styleHeading')}</span>
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setLockupAlign('classic')}
                aria-pressed={lockupAlign === 'classic'}
                style={
                  lockupAlign === 'classic'
                    ? {
                        backgroundColor: 'var(--music-accent-soft)',
                        borderColor: 'rgba(var(--music-accent-rgb), 0.5)',
                        color: '#FFFFFF',
                      }
                    : undefined
                }
                className={`min-h-[38px] px-2.5 rounded-xl text-xs font-medium border transition-colors ${
                  lockupAlign === 'classic'
                    ? ''
                    : 'bg-white/[0.05] border-white/10 text-zinc-200'
                }`}
              >
                {t('mobileShare.alignBottom')}
              </button>
              <button
                type="button"
                onClick={() => setLockupAlign('centered')}
                aria-pressed={lockupAlign === 'centered'}
                style={
                  lockupAlign === 'centered'
                    ? {
                        backgroundColor: 'var(--music-accent-soft)',
                        borderColor: 'rgba(var(--music-accent-rgb), 0.5)',
                        color: '#FFFFFF',
                      }
                    : undefined
                }
                className={`min-h-[38px] px-2.5 rounded-xl text-xs font-medium border transition-colors ${
                  lockupAlign === 'centered'
                    ? ''
                    : 'bg-white/[0.05] border-white/10 text-zinc-200'
                }`}
              >
                {t('mobileShare.alignCentered')}
              </button>
              <button
                type="button"
                onClick={() => setGlassSheen((v) => !v)}
                aria-pressed={glassSheen}
                style={
                  glassSheen
                    ? {
                        backgroundColor: 'var(--music-accent-soft)',
                        borderColor: 'rgba(var(--music-accent-rgb), 0.5)',
                        color: '#FFFFFF',
                      }
                    : undefined
                }
                className={`min-h-[38px] px-2.5 rounded-xl text-xs font-medium border transition-colors ${
                  glassSheen
                    ? ''
                    : 'bg-white/[0.05] border-white/10 text-zinc-200'
                }`}
              >
                {glassSheen ? t('mobileShare.foilOn') : t('mobileShare.foilOff')}
              </button>
            </div>
          </div>

          {actionToast && (
            <div
              role="status"
              style={{
                backgroundColor: 'var(--music-accent-soft)',
                borderColor: 'var(--music-border)',
                color: 'var(--music-text-primary)',
              }}
              className="rounded-xl border px-3 py-2 text-xs text-center"
            >
              {actionToast}
            </div>
          )}
        </div>

        {/* Sticky Bottom Share Actions */}
        <div
          style={{ borderColor: 'var(--music-border)' }}
          className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t bg-[#0A0C12]/90 backdrop-blur-xl space-y-2"
        >
          <button
            type="button"
            disabled={busyExport}
            onClick={() =>
              void (hasNativeShare ? handleNativeShare() : handleDownloadCard())
            }
            style={{
              backgroundColor: 'var(--music-accent)',
              color: 'var(--music-accent-contrast)',
              boxShadow: '0 10px 28px -6px rgba(var(--music-accent-rgb), 0.44)',
            }}
            className="w-full min-h-[48px] rounded-2xl active:scale-[0.99] text-sm font-semibold flex items-center justify-center gap-2 transition-[transform,background-color,color,box-shadow] duration-300 disabled:opacity-60"
          >
            {hasNativeShare ? (
              <Share2 className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {hasNativeShare
                ? t('mobileShare.shareNow')
                : t('mobileShare.downloadPngCard')}
            </span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="min-h-[44px] px-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {copiedLink ? t('mobileShare.copied') : t('mobileShare.copyLink')}
              </span>
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={() => void handleDownloadCard()}
              className="min-h-[44px] px-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('mobileShare.downloadCard')}</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-medium text-emerald-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('mobileShare.shareWhatsApp')}</span>
            </a>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
