import { Check, Copy, Download, Share2, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ReplayRange, ReplaySummaryResponse } from '../types/music';
import { resolveReplayThemeTokens } from '../utils/replayTheme';
import { drawIdentityEmblemOnCanvas } from './ReplayIdentityEmblem';

type ShareTheme = 'artwork' | 'obsidian' | 'aurora' | 'nocturne' | 'monochrome';
type ShareSubject = 'summary' | 'artist' | 'track' | 'identity';
type ShareFormat = 'portrait' | 'square' | 'story';

function formatHoursMinutes(
  ms: number,
  t: ReturnType<typeof useTranslation>['t']
): string {
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0
    ? t('replay.hoursMinutes', { h, m })
    : t('replay.minutesShort', { m: totalMin });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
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

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1], maxWidth);
  }
  return lines;
}

async function loadImageViaProxy(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const src = url.startsWith('http')
    ? `/api/artwork?url=${encodeURIComponent(url)}`
    : url;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      resolve(result);
    };
    const timeout = window.setTimeout(() => finish(null), 6500);
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Proceed with loaded natural dimensions
      }
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img);
      } else {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function sampleDominantRgb(
  img: HTMLImageElement | null,
  fallback: [number, number, number]
): [number, number, number] {
  if (!img) return fallback;
  try {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const g = c.getContext('2d');
    if (!g) return fallback;
    g.drawImage(img, 0, 0, 16, 16);
    const data = g.getImageData(0, 0, 16, 16).data;
    let r = 0;
    let gr = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 120) continue;
      r += data[i];
      gr += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (!count) return fallback;
    return [
      Math.max(48, Math.round(r / count)),
      Math.max(48, Math.round(gr / count)),
      Math.max(58, Math.round(b / count)),
    ];
  } catch {
    return fallback;
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawArtworkOrFallback(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  label: string,
  x: number,
  y: number,
  size: number,
  radius: number,
  primaryHex: string,
  accentHex: string
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();

  if (img) {
    drawCoverImage(ctx, img, x, y, size, size);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, '#1B2234');
    grad.addColorStop(0.55, '#101420');
    grad.addColorStop(1, '#090B12');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, size, size);

    // Subtle concentric groove rings so non-artwork frames look intentional and bespoke
    const cx = x + size / 2;
    const cy = y + size / 2;
    ctx.strokeStyle = accentHex;
    for (const factor of [0.42, 0.31, 0.2]) {
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * factor, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = primaryHex;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(size * 0.26)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(label), cx, cy + 4);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.stroke();
}

export function ReplayShareModal({
  open,
  onClose,
  summary,
  range,
}: {
  open: boolean;
  onClose: () => void;
  summary: ReplaySummaryResponse | null;
  range: ReplayRange;
}) {
  const { user, activePalette, showQueueNotice } = useVybe();
  const { t } = useTranslation();

  const themeTokens = useMemo(
    () => resolveReplayThemeTokens(activePalette),
    [activePalette]
  );

  const [theme, setTheme] = useState<ShareTheme>('artwork');
  const [subject, setSubject] = useState<ShareSubject>('summary');
  const [format, setFormat] = useState<ShareFormat>('portrait');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [exported, setExported] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const rangeLabel =
    range === 'today'
      ? t('replay.rangeToday')
      : range === '7d'
        ? t('replay.range7d')
        : range === '30d'
          ? t('replay.range30d')
          : range === 'year'
            ? t('replay.rangeYear')
            : t('replay.rangeAll');

  useEffect(() => {
    if (!open || !summary) return;
    let cancelled = false;
    setRendering(true);
    setExported(false);

    (async () => {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed cleanly
        }
      }

      const W = 1080;
      const H = format === 'square' ? 1080 : format === 'story' ? 1920 : 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const topTrack = summary.topTracks[0];
      const topArtist = summary.topArtists[0];
      const heroArt =
        subject === 'artist'
          ? topArtist?.artwork || topTrack?.artwork || ''
          : topTrack?.artwork || topArtist?.artwork || '';

      const img = heroArt ? await loadImageViaProxy(heroArt) : null;
      if (cancelled) return;

      const [ar, ag, ab] = sampleDominantRgb(img, themeTokens.primaryRgb);

      // Theme palette selection (zero hardcoded purple)
      let accentColor = themeTokens.accentHex;
      let primaryColor = themeTokens.primaryHex;
      let labelTint = 'rgba(255,255,255,0.68)';

      const bg = ctx.createLinearGradient(0, 0, W, H);
      if (theme === 'artwork') {
        accentColor = `rgb(${Math.min(255, ar + 90)}, ${Math.min(255, ag + 90)}, ${Math.min(255, ab + 90)})`;
        primaryColor = `rgb(${ar}, ${ag}, ${ab})`;
        bg.addColorStop(0, `rgb(${Math.round(ar * 0.44)}, ${Math.round(ag * 0.44)}, ${Math.round(ab * 0.48)})`);
        bg.addColorStop(0.55, `rgb(${Math.round(ar * 0.18)}, ${Math.round(ag * 0.18)}, ${Math.round(ab * 0.22)})`);
        bg.addColorStop(1, '#07090F');
      } else if (theme === 'aurora') {
        accentColor = '#7CE8FF';
        primaryColor = '#2DD4BF';
        bg.addColorStop(0, '#0D2936');
        bg.addColorStop(0.5, '#0F1B33');
        bg.addColorStop(1, '#07090E');
      } else if (theme === 'nocturne') {
        accentColor = '#F3C969';
        primaryColor = '#4F7CAC';
        bg.addColorStop(0, '#101D33');
        bg.addColorStop(0.55, '#0B1222');
        bg.addColorStop(1, '#05070D');
      } else if (theme === 'monochrome') {
        accentColor = '#E4E4E7';
        primaryColor = '#A1A1AA';
        bg.addColorStop(0, '#18181B');
        bg.addColorStop(0.6, '#0E0E11');
        bg.addColorStop(1, '#060608');
      } else {
        // Obsidian with live track palette accent
        accentColor = themeTokens.accentHex;
        primaryColor = themeTokens.primaryHex;
        bg.addColorStop(0, '#141720');
        bg.addColorStop(0.55, '#0D0F16');
        bg.addColorStop(1, '#06070B');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Ambient Glow
      const glowCy = format === 'story' ? 560 : format === 'square' ? 350 : 410;
      const glow = ctx.createRadialGradient(540, glowCy, 40, 540, glowCy, 560);
      if (theme === 'artwork') {
        glow.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.4)`);
      } else if (theme === 'aurora') {
        glow.addColorStop(0, 'rgba(45, 212, 191, 0.28)');
      } else if (theme === 'nocturne') {
        glow.addColorStop(0, 'rgba(243, 201, 105, 0.22)');
      } else if (theme === 'monochrome') {
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
      } else {
        glow.addColorStop(0, `rgba(${themeTokens.glowStr}, 0.28)`);
      }
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Top Header (Strictly public nickname + range — never email)
      ctx.fillStyle = accentColor;
      ctx.font = '700 26px Inter, system-ui, sans-serif';
      ctx.fillText('VYBE REPLAY', 80, 96);

      ctx.fillStyle = labelTint;
      ctx.font = '600 24px Inter, system-ui, sans-serif';
      const rightTxt = rangeLabel.toUpperCase();
      const rightW = ctx.measureText(rightTxt).width;
      ctx.fillText(rightTxt, W - 80 - rightW, 96);

      const safeName = user?.displayName || 'VYBE Listener';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 42px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, safeName, W - 160), 80, 156);

      // Hero region scaled per format
      const artSize = format === 'square' ? 290 : format === 'story' ? 470 : 390;
      const artX = (W - artSize) / 2;
      const artY = format === 'square' ? 200 : format === 'story' ? 260 : 210;

      if (subject === 'identity' && summary.identity) {
        drawIdentityEmblemOnCanvas(
          ctx,
          summary.identity.archetype,
          W / 2,
          artY + artSize / 2,
          artSize * 0.44,
          primaryColor,
          accentColor
        );
      } else {
        const fallbackTitle =
          subject === 'artist'
            ? topArtist?.artistName || safeName
            : topTrack?.title || topArtist?.artistName || 'VYBE';
        drawArtworkOrFallback(
          ctx,
          img,
          fallbackTitle,
          artX,
          artY,
          artSize,
          subject === 'artist' ? artSize / 2 : 36,
          primaryColor,
          accentColor
        );
      }

      // Subject Headline + Subline
      let headline = topTrack?.title || topArtist?.artistName || 'VYBE';
      let subline = topTrack?.artistName || t('replay.badge');
      if (subject === 'artist' && topArtist) {
        headline = topArtist.artistName;
        subline = `${formatHoursMinutes(topArtist.listenedMs, t)} · ${t(
          'replay.artistShare',
          { pct: topArtist.sharePct }
        )}`;
      } else if (subject === 'track' && topTrack) {
        headline = topTrack.title;
        subline = `${topTrack.artistName} · ${t('replay.playsCount', {
          count: topTrack.plays,
        })}`;
      } else if (subject === 'identity') {
        headline = summary.identity
          ? t(`replay.archetype.${summary.identity.archetype}`)
          : t('replay.identityTitle');
        subline = summary.identity
          ? t('replay.identityAvgDaily', { min: summary.identity.avgDailyMinutes })
          : formatHoursMinutes(summary.totals.listenedMs, t);
      }

      const titleY = artY + artSize + (format === 'square' ? 66 : 78);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 40px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, headline, W - 160), W / 2, titleY);

      ctx.fillStyle = accentColor;
      ctx.font = '500 27px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, subline, W - 180), W / 2, titleY + 46);

      // Extra Story-format archetype line when Story aspect & Identity selected
      if (format === 'story' && subject === 'identity' && summary.identity) {
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = '400 26px Inter, system-ui, sans-serif';
        const lines = wrapLines(
          ctx,
          t(`replay.archetypeDesc.${summary.identity.archetype}`),
          W - 200,
          2
        );
        lines.forEach((line, i) => {
          ctx.fillText(line, W / 2, titleY + 106 + i * 36);
        });
      }
      ctx.textAlign = 'left';

      // Bottom Metrics Grid
      const gridTop =
        format === 'square'
          ? 690
          : format === 'story'
            ? 1060
            : 810;
      const cardW = 440;
      const cardH = format === 'square' ? 124 : format === 'story' ? 180 : 154;
      const gap = 40;
      const rowGap = format === 'square' ? 22 : 28;

      const stats =
        subject === 'identity' && summary.identity
          ? [
              {
                label: t('replay.statListeningTime'),
                val: formatHoursMinutes(summary.totals.listenedMs, t),
              },
              {
                label: t('replay.statActiveDays'),
                val: t('replay.identityAvgDaily', {
                  min: summary.identity.avgDailyMinutes,
                }),
              },
              {
                label: t('replay.statPlays'),
                val: t('replay.identityRepeat', {
                  ratio: summary.identity.repeatRatio,
                }),
              },
              {
                label: t('replay.statStreak'),
                val: t('replay.daysUnit', { count: summary.totals.streakDays }),
              },
            ]
          : [
              {
                label: t('replay.statListeningTime'),
                val: formatHoursMinutes(summary.totals.listenedMs, t),
              },
              {
                label: t('replay.statPlays'),
                val: String(summary.totals.plays),
              },
              {
                label: t('replay.topArtistsTitle'),
                val: topArtist?.artistName || '—',
              },
              {
                label: t('replay.statStreak'),
                val: t('replay.daysUnit', { count: summary.totals.streakDays }),
              },
            ];

      stats.forEach((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = 80 + col * (cardW + gap);
        const cy = gridTop + row * (cardH + rowGap);

        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, cx, cy, cardW, cardH, 26);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cx, cy, cardW, cardH, 26);
        ctx.stroke();

        ctx.fillStyle = accentColor;
        ctx.font = '600 20px Inter, system-ui, sans-serif';
        ctx.fillText(
          truncateText(ctx, st.label.toUpperCase(), cardW - 52),
          cx + 26,
          cy + (format === 'square' ? 44 : 52)
        );

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${format === 'square' ? 32 : 38}px Inter, system-ui, sans-serif`;
        ctx.fillText(
          truncateText(ctx, st.val, cardW - 52),
          cx + 26,
          cy + (format === 'square' ? 96 : 112)
        );
      });

      // Story format top 3 tracks footer highlight
      if (format === 'story' && summary.topTracks.length > 0 && subject !== 'identity') {
        const extraY = gridTop + cardH * 2 + rowGap + 56;
        ctx.fillStyle = accentColor;
        ctx.font = '600 22px Inter, system-ui, sans-serif';
        ctx.fillText(t('replay.topTracksTitle').toUpperCase(), 80, extraY);
        summary.topTracks.slice(0, 3).forEach((tr, i) => {
          const rowY = extraY + 48 + i * 54;
          ctx.fillStyle = 'rgba(255,255,255,0.58)';
          ctx.font = '700 24px Inter, system-ui, sans-serif';
          ctx.fillText(`0${i + 1}`, 80, rowY);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 26px Inter, system-ui, sans-serif';
          ctx.fillText(
            truncateText(ctx, `${tr.title} · ${tr.artistName}`, W - 260),
            134,
            rowY
          );
          ctx.fillStyle = accentColor;
          ctx.textAlign = 'right';
          ctx.fillText(formatHoursMinutes(tr.listenedMs, t), W - 80, rowY);
          ctx.textAlign = 'left';
        });
      }

      // Embedded subtle identity crest on non-identity summary cards
      if (subject === 'summary' && summary.identity && format !== 'square') {
        drawIdentityEmblemOnCanvas(
          ctx,
          summary.identity.archetype,
          W - 118,
          H - 72,
          30,
          primaryColor,
          accentColor
        );
      }

      // Footer
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = '500 21px Inter, system-ui, sans-serif';
      ctx.fillText('VYBE · Personal Listening Insights', 80, H - 56);

      if (!cancelled) {
        setPreviewUrl(canvas.toDataURL('image/png'));
        setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, summary, theme, subject, format, rangeLabel, user?.displayName, themeTokens, t]);

  if (!open || !summary || typeof document === 'undefined') return null;

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `vybe-replay-${subject}-${format}-${range}.png`;
    link.click();
    setExported(true);
    showQueueNotice('success', t('replay.shareReady'));
  };

  const handleCopyTextSummary = async () => {
    const topArtist = summary.topArtists[0]?.artistName || '—';
    const topTrack = summary.topTracks[0]
      ? `${summary.topTracks[0].title} — ${summary.topTracks[0].artistName}`
      : '—';
    const identityLine = summary.identity
      ? ` · ${t(`replay.archetype.${summary.identity.archetype}`)}`
      : '';
    const text = `VYBE Replay (${rangeLabel})\n${t('replay.statListeningTime')}: ${formatHoursMinutes(
      summary.totals.listenedMs,
      t
    )} · ${summary.totals.plays} ${t('replay.statPlays').toLowerCase()}\n#1 ${t(
      'replay.topArtistsTitle'
    )}: ${topArtist}\n#1 ${t('replay.topTracksTitle')}: ${topTrack}${identityLine}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShare = async () => {
    if (!previewUrl) return;
    try {
      const blob = await (await fetch(previewUrl)).blob();
      const file = new File(
        [blob],
        `vybe-replay-${subject}-${format}-${range}.png`,
        { type: 'image/png' }
      );
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: t('replay.shareTitle'),
          files: [file],
        });
        setExported(true);
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: t('replay.shareTitle'),
          text: `${t('replay.title')} · ${formatHoursMinutes(
            summary.totals.listenedMs,
            t
          )}`,
        });
        setExported(true);
        return;
      }
      handleDownload();
    } catch {
      handleDownload();
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('replay.shareTitle')}
      className="fixed inset-0 z-[170] bg-black/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl vybe-glass-strong border border-white/16 p-5 sm:p-6 shadow-2xl space-y-3.5 max-h-[92dvh] overflow-y-auto vybe-scroll"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: themeTokens.accentHex }} />
            <h2 className="font-display text-base font-bold text-white">
              {t('replay.shareTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Subject Selector */}
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'summary', label: t('replay.shareSubjectSummary') },
              { id: 'artist', label: t('replay.shareSubjectArtist') },
              { id: 'track', label: t('replay.shareSubjectTrack') },
              { id: 'identity', label: t('replay.shareSubjectIdentity') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSubject(opt.id)}
              className={`min-h-[34px] px-2 rounded-xl text-[11px] font-medium transition-colors truncate ${
                subject === opt.id
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Theme Switcher */}
        <div className="grid grid-cols-5 gap-1.5">
          {(
            [
              { id: 'artwork', label: t('replay.shareThemeArtwork') },
              { id: 'obsidian', label: t('replay.shareThemeObsidian') },
              { id: 'aurora', label: t('replay.shareThemeAurora') },
              { id: 'nocturne', label: t('replay.shareThemeNocturne') },
              { id: 'monochrome', label: t('replay.shareThemeMonochrome') },
            ] as const
          ).map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                style={active ? themeTokens.activePillStyle : undefined}
                className={`min-h-[34px] px-1.5 rounded-xl text-[11px] font-medium transition-colors truncate ${
                  active
                    ? 'font-semibold'
                    : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Export Aspect Format Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'portrait', label: t('replay.shareFormatPortrait') },
              { id: 'square', label: t('replay.shareFormatSquare') },
              { id: 'story', label: t('replay.shareFormatStory') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFormat(opt.id)}
              className={`min-h-[32px] px-2 rounded-xl text-[11px] font-medium transition-colors truncate ${
                format === opt.id
                  ? 'bg-white/20 text-white border border-white/30 font-semibold'
                  : 'bg-white/[0.04] text-zinc-400 border border-white/[0.06] hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Card Preview */}
        <div
          className={`rounded-2xl overflow-hidden border border-white/12 bg-black/40 mx-auto flex items-center justify-center ${
            format === 'square'
              ? 'aspect-square max-h-[360px]'
              : format === 'story'
                ? 'aspect-[9/16] max-h-[410px]'
                : 'aspect-[4/5] max-h-[390px]'
          }`}
        >
          {rendering || !previewUrl ? (
            <span className="text-xs text-zinc-400">{t('common.loading')}</span>
          ) : (
            <img
              src={previewUrl}
              alt={t('replay.shareTitle')}
              className="w-full h-full object-contain"
            />
          )}
        </div>

        <p className="text-[11px] text-zinc-400 text-center leading-relaxed">
          {t('replay.sharePrivacyNote')}
        </p>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!previewUrl || rendering}
            onClick={handleDownload}
            className="min-h-[44px] rounded-xl bg-white/[0.09] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {exported ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span className="truncate">{t('replay.shareDownload')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyTextSummary()}
            className="min-h-[44px] rounded-xl bg-white/[0.09] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            {copiedText ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span className="truncate">
              {copiedText ? t('replay.shareCopiedText') : t('replay.shareCopyText')}
            </span>
          </button>

          <button
            type="button"
            disabled={!previewUrl || rendering}
            onClick={() => void handleShare()}
            style={themeTokens.activePillStyle}
            className="min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-transform active:scale-95 disabled:opacity-50"
          >
            <Share2 className="w-4 h-4" />
            <span className="truncate">{t('replay.shareNative')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
