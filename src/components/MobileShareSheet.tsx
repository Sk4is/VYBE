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
  ShareColorOption,
} from '../utils/artworkPalette';
import { ArtworkImage } from './ArtworkImage';

export type ShareTemplateId = 'minimal' | 'cinematic' | 'vybe' | 'story';
export type ShareBackgroundMode = 'album' | 'gradient' | 'solid' | 'blurred' | 'canvas';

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

async function loadCorsArtwork(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 2600);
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
    img.src = url;
  });
}

async function renderShareCardBlob(options: {
  track: Track;
  template: ShareTemplateId;
  bgMode: ShareBackgroundMode;
  color: ShareColorOption;
  listenOnLabel: string;
}): Promise<Blob | null> {
  const { track, template, bgMode, color, listenOnLabel } = options;
  const isStory = template === 'story';
  const width = 1080;
  const height = isStory ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Export uses permitted static album artwork even when Canvas live preview is selected
  const effectiveBg = bgMode === 'canvas' ? 'album' : bgMode;
  const img = await loadCorsArtwork(track.artwork);

  // 1. Background Layer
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

  if (img && (effectiveBg === 'blurred' || effectiveBg === 'album')) {
    ctx.save();
    ctx.globalAlpha = effectiveBg === 'blurred' ? 0.56 : 0.34;
    ctx.filter = effectiveBg === 'blurred' ? 'blur(42px) saturate(1.25)' : 'blur(24px)';
    const scale = Math.max(width / img.width, height / img.height) * 1.15;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();

    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(8, 7, 13, 0.25)');
    scrim.addColorStop(0.55, 'rgba(8, 7, 13, 0.42)');
    scrim.addColorStop(1, 'rgba(8, 7, 13, 0.85)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  const useDarkInk =
    (effectiveBg === 'solid' || effectiveBg === 'gradient') && color.isLightSurface;
  const primaryText = useDarkInk ? '#120F1D' : '#F8F7FF';
  const secondaryText = useDarkInk ? 'rgba(18,15,29,0.72)' : 'rgba(229,224,255,0.8)';

  // 2. Template Composition
  if (template === 'vybe') {
    // VYBE signature luminous glass card frame
    const cardX = 96;
    const cardY = isStory ? 280 : 140;
    const cardW = width - 192;
    const cardH = height - cardY * 2;
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 56);
    ctx.fillStyle = 'rgba(20, 17, 31, 0.72)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(185, 174, 255, 0.32)';
    ctx.stroke();
    ctx.restore();
  }

  const artSize = isStory ? 660 : template === 'cinematic' ? 760 : 620;
  const artX = (width - artSize) / 2;
  const artY = isStory ? 380 : template === 'vybe' ? 230 : 185;

  // Drop shadow & artwork block
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 24;
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 42);
  ctx.fillStyle = '#14111F';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 42);
  ctx.clip();
  if (img) {
    const scale = Math.max(artSize / img.width, artSize / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, artX + (artSize - dw) / 2, artY + (artSize - dh) / 2, dw, dh);
  } else {
    const artGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    artGrad.addColorStop(0, '#4A3BD1');
    artGrad.addColorStop(1, '#21183D');
    ctx.fillStyle = artGrad;
    ctx.fillRect(artX, artY, artSize, artSize);
    ctx.fillStyle = '#B9AEFF';
    ctx.font = '700 120px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(track.title.slice(0, 2).toUpperCase(), width / 2, artY + artSize / 2);
  }
  ctx.restore();

  // Song Title & Artist Typography
  const textYBase = artY + artSize + 86;
  ctx.textAlign = template === 'minimal' || template === 'story' ? 'center' : 'left';
  const textX = template === 'minimal' || template === 'story' ? width / 2 : artX;
  const maxTextW = template === 'minimal' || template === 'story' ? width - 180 : artSize;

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

  // VYBE Signature Footer Badge
  const footerY = isStory ? height - 150 : height - 108;
  ctx.textAlign = 'center';
  ctx.fillStyle = template === 'vybe' ? '#B9AEFF' : secondaryText;
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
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
  const [suggestions, setSuggestions] = useState<ShareColorOption[]>(() =>
    getFallbackShareColors(activePalette)
  );
  const [selectedColorId, setSelectedColorId] = useState<string>('vybe');
  const [customHex, setCustomHex] = useState<string>('#4A3BD1');
  const [isCustomSelected, setIsCustomSelected] = useState<boolean>(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    extractArtworkShareSuggestions(track.artwork, activePalette).then((list) => {
      if (!cancelled) setSuggestions(list);
    });
    return () => {
      cancelled = true;
    };
  }, [open, track.artwork, activePalette]);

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
        secondaryHex: '#08070D',
        accentHex: isLight ? '#14111F' : '#B9AEFF',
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
      // Ignore user cancellation
      if (err instanceof Error && err.name !== 'AbortError') {
        await handleCopyLink();
      }
    } finally {
      setBusyExport(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const isLightPreview =
    (bgMode === 'solid' || bgMode === 'gradient') && activeColor.isLightSurface;
  const cardBackgroundStyle: React.CSSProperties =
    bgMode === 'solid'
      ? { background: activeColor.primaryHex }
      : bgMode === 'gradient'
        ? {
            background: `linear-gradient(145deg, ${activeColor.primaryHex} 0%, ${activeColor.secondaryHex} 100%)`,
          }
        : {
            background: `linear-gradient(155deg, ${activeColor.primaryHex} 0%, ${activeColor.secondaryHex} 65%, #08070D 100%)`,
          };

  const templates: { id: ShareTemplateId; label: string }[] = [
    { id: 'minimal', label: t('mobileShare.tplMinimal') },
    { id: 'cinematic', label: t('mobileShare.tplCinematic') },
    { id: 'vybe', label: t('mobileShare.tplVybe') },
    { id: 'story', label: t('mobileShare.tplStory') },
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

  return createPortal(
    <div
      className="fixed inset-0 z-[195] flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t('mobileShare.title')}
      data-testid="mobile-share-sheet"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#08070D]/80 backdrop-blur-sm"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-h-[92dvh] flex flex-col rounded-t-3xl bg-gradient-to-b from-[#171326] to-[#0B0912] border-t border-[#B9AEFF]/20 shadow-[0_-24px_70px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        {/* Drag Handle + Header */}
        <div className="shrink-0 px-4 pt-2.5 pb-2 border-b border-white/10 flex flex-col">
          <span
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-2"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#F8F7FF] truncate">
                {t('mobileShare.title')}
              </h2>
              <p className="text-[11px] text-[#B9AEFF]/75 truncate">
                {t('mobileShare.customizeHeading')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white"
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
              style={cardBackgroundStyle}
              className={`relative overflow-hidden rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] border transition-all duration-300 ${
                template === 'story'
                  ? 'w-[178px] aspect-[9/16]'
                  : 'w-[244px] aspect-[4/5]'
              } ${
                template === 'vybe'
                  ? 'border-[#7969F5]/65 ring-1 ring-[#B9AEFF]/25'
                  : 'border-white/15'
              }`}
            >
              {/* In-app Canvas live background OR Blurred artwork backdrop */}
              {bgMode === 'canvas' && canvasVideoUrl && (
                <video
                  src={canvasVideoUrl}
                  autoPlay={!settings.reducedMotion}
                  loop
                  muted
                  playsInline
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              )}

              {(bgMode === 'blurred' || bgMode === 'album') && track.artwork && (
                <img
                  src={track.artwork}
                  alt=""
                  aria-hidden="true"
                  className={`absolute inset-0 w-full h-full object-cover scale-125 pointer-events-none ${
                    bgMode === 'blurred'
                      ? 'blur-xl opacity-75 saturate-125'
                      : 'blur-2xl opacity-35'
                  }`}
                />
              )}

              {/* Readability scrim when over artwork / video */}
              {(bgMode === 'canvas' || bgMode === 'blurred' || bgMode === 'album') && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/30 to-black/82 pointer-events-none"
                />
              )}

              {/* Card Inner Layout */}
              <div
                className={`relative z-10 w-full h-full flex flex-col justify-between p-4 ${
                  template === 'vybe'
                    ? 'bg-[#14111F]/50 backdrop-blur-md m-2 w-[calc(100%-16px)] h-[calc(100%-16px)] rounded-2xl border border-[#B9AEFF]/20'
                    : ''
                }`}
              >
                {/* Top Story/Brand header */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-display text-[10px] font-bold tracking-[0.22em] uppercase ${
                      isLightPreview ? 'text-[#14111F]/80' : 'text-[#B9AEFF]'
                    }`}
                  >
                    VYBE
                  </span>
                  {track.sourceType === 'spotify' && (
                    <span
                      className={`text-[9px] font-medium tracking-wide ${
                        isLightPreview ? 'text-[#14111F]/65' : 'text-white/70'
                      }`}
                    >
                      Spotify
                    </span>
                  )}
                </div>

                {/* Center Artwork */}
                <div
                  className={`mx-auto overflow-hidden shadow-2xl ring-1 ring-white/20 bg-[#21183D] flex items-center justify-center ${
                    template === 'story'
                      ? 'w-28 h-28 rounded-2xl'
                      : template === 'cinematic'
                        ? 'w-36 h-36 rounded-2xl'
                        : 'w-32 h-32 rounded-2xl'
                  }`}
                >
                  {track.artwork ? (
                    <ArtworkImage
                      src={track.artwork}
                      alt={track.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-8 h-8 text-[#B9AEFF]" />
                  )}
                </div>

                {/* Bottom Song Lockup */}
                <div
                  className={`space-y-0.5 ${
                    template === 'minimal' || template === 'story'
                      ? 'text-center'
                      : 'text-left'
                  }`}
                >
                  <p
                    className={`font-display text-sm font-bold leading-snug line-clamp-2 ${
                      isLightPreview ? 'text-[#120F1D]' : 'text-[#F8F7FF]'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p
                    className={`text-xs truncate ${
                      isLightPreview ? 'text-[#120F1D]/75' : 'text-[#B9AEFF]/90'
                    }`}
                  >
                    {track.artistName}
                  </p>
                </div>
              </div>
            </div>

            {bgMode === 'canvas' && (
              <p className="mt-2 text-[11px] text-[#B9AEFF]/80 text-center max-w-xs leading-snug">
                {t('mobileShare.canvasExportNote')}
              </p>
            )}
          </div>

          {/* Template Selector */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9AEFF]/70 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>{t('mobileShare.templateHeading')}</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplate(tpl.id)}
                  aria-pressed={template === tpl.id}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors border ${
                    template === tpl.id
                      ? 'bg-[#4A3BD1] border-[#7969F5]/70 text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.09]'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Background Selector */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9AEFF]/70 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{t('mobileShare.backgroundHeading')}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {bgOptions
                .filter((opt) => opt.available)
                .map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBgMode(opt.id)}
                    aria-pressed={bgMode === opt.id}
                    className={`min-h-[38px] flex-1 min-w-[82px] px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors border ${
                      bgMode === opt.id
                        ? 'bg-[#4A3BD1] border-[#7969F5]/70 text-white'
                        : 'bg-white/[0.05] border-white/10 text-zinc-200 hover:bg-white/[0.09]'
                    }`}
                  >
                    {opt.id === 'canvas' && <Film className="w-3.5 h-3.5 shrink-0" />}
                    {opt.id === 'gradient' && <Sparkles className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{opt.label}</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Artwork-Suggested Color Palette + Custom Picker */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9AEFF]/70 flex items-center gap-1.5">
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
                    className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 min-h-[40px] rounded-xl border text-xs transition-all ${
                      selected
                        ? 'bg-white/15 border-[#B9AEFF]/60 text-white'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300'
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
              <label className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-xl border border-white/15 bg-white/[0.05] text-xs text-zinc-200 cursor-pointer">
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

          {actionToast && (
            <div
              role="status"
              className="rounded-xl bg-[#4A3BD1]/25 border border-[#7969F5]/40 px-3 py-2 text-xs text-[#F8F7FF] text-center"
            >
              {actionToast}
            </div>
          )}
        </div>

        {/* Sticky Bottom Share Actions */}
        <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t border-white/10 bg-[#0B0912]/96 space-y-2">
          <button
            type="button"
            disabled={busyExport}
            onClick={() => void handleNativeShare()}
            className="w-full min-h-[48px] rounded-2xl bg-[#4A3BD1] hover:bg-[#5E4FE0] active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(74,59,209,0.45)] transition-all disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" />
            <span>{t('mobileShare.shareNow')}</span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="min-h-[44px] px-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5"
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
              className="min-h-[44px] px-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('mobileShare.downloadCard')}</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-medium text-emerald-100 flex items-center justify-center gap-1.5"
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
