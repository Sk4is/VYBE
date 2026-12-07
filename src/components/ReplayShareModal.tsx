import { Check, Copy, Download, Share2, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ReplayRange, ReplaySummaryResponse } from '../types/music';

type ShareTheme = 'violet' | 'artwork' | 'obsidian' | 'aurora' | 'monochrome';
type ShareSubject = 'summary' | 'artist' | 'track' | 'identity';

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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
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

async function loadImageViaProxy(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const src = url.startsWith('http')
    ? `/api/artwork?url=${encodeURIComponent(url)}`
    : url;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = src;
  });
}

function sampleDominantRgb(img: HTMLImageElement | null): [number, number, number] {
  if (!img) return [109, 86, 232];
  try {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const g = c.getContext('2d');
    if (!g) return [109, 86, 232];
    g.drawImage(img, 0, 0, 16, 16);
    const data = g.getImageData(0, 0, 16, 16).data;
    let r = 0;
    let gr = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      gr += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (!count) return [109, 86, 232];
    return [
      Math.max(40, Math.round(r / count)),
      Math.max(35, Math.round(gr / count)),
      Math.max(55, Math.round(b / count)),
    ];
  } catch {
    return [109, 86, 232];
  }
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
  const { user, showQueueNotice } = useVybe();
  const { t } = useTranslation();
  const [theme, setTheme] = useState<ShareTheme>('violet');
  const [subject, setSubject] = useState<ShareSubject>('summary');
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
      const W = 1080;
      const H = 1350;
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

      const img = await loadImageViaProxy(heroArt);
      if (cancelled) return;
      const [ar, ag, ab] = sampleDominantRgb(img);

      // Background gradient per selected theme
      const bg = ctx.createLinearGradient(0, 0, W, H);
      if (theme === 'artwork') {
        bg.addColorStop(
          0,
          `rgb(${Math.round(ar * 0.48)}, ${Math.round(ag * 0.42)}, ${Math.round(ab * 0.56)})`
        );
        bg.addColorStop(
          0.55,
          `rgb(${Math.round(ar * 0.2)}, ${Math.round(ag * 0.18)}, ${Math.round(ab * 0.26)})`
        );
        bg.addColorStop(1, '#07070C');
      } else if (theme === 'violet') {
        bg.addColorStop(0, '#1B133D');
        bg.addColorStop(0.55, '#0F0D1D');
        bg.addColorStop(1, '#07070C');
      } else if (theme === 'aurora') {
        bg.addColorStop(0, '#0F2537');
        bg.addColorStop(0.5, '#1B143D');
        bg.addColorStop(1, '#08090F');
      } else if (theme === 'monochrome') {
        bg.addColorStop(0, '#18181D');
        bg.addColorStop(1, '#08080B');
      } else {
        bg.addColorStop(0, '#13131A');
        bg.addColorStop(1, '#060609');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Soft radial ambient glow
      const glow = ctx.createRadialGradient(540, 390, 40, 540, 390, 520);
      glow.addColorStop(
        0,
        theme === 'artwork'
          ? `rgba(${ar}, ${ag}, ${ab}, 0.42)`
          : theme === 'aurora'
            ? 'rgba(56, 189, 248, 0.28)'
            : theme === 'monochrome'
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(121, 105, 245, 0.34)'
      );
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Header branding (strictly public nickname + stats — never email/PII)
      ctx.fillStyle = '#B9AEFF';
      ctx.font = '700 28px Inter, system-ui, sans-serif';
      ctx.fillText('VYBE REPLAY', 80, 106);

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      const rightTxt = rangeLabel.toUpperCase();
      const rightW = ctx.measureText(rightTxt).width;
      ctx.fillText(rightTxt, W - 80 - rightW, 106);

      const safeName = user?.displayName || 'VYBE Listener';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 44px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, safeName, W - 160), 80, 170);

      // Hero Artwork
      const artSize = 420;
      const artX = (W - artSize) / 2;
      const artY = 230;
      ctx.save();
      drawRoundedRect(ctx, artX, artY, artSize, artSize, subject === 'artist' ? 210 : 42);
      ctx.clip();
      if (img) {
        ctx.drawImage(img, artX, artY, artSize, artSize);
      } else {
        const fb = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
        fb.addColorStop(0, '#4A3BD1');
        fb.addColorStop(1, '#1A1633');
        ctx.fillStyle = fb;
        ctx.fillRect(artX, artY, artSize, artSize);
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, artX, artY, artSize, artSize, subject === 'artist' ? 210 : 42);
      ctx.stroke();

      // Subject Title & Subtitle
      let headline = topTrack?.title || topArtist?.artistName || 'VYBE';
      let subline = topTrack?.artistName || t('replay.badge');
      if (subject === 'artist' && topArtist) {
        headline = topArtist.artistName;
        subline = `${formatHoursMinutes(topArtist.listenedMs, t)} · ${t('replay.artistShare', {
          pct: topArtist.sharePct,
        })}`;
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

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 40px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, headline, W - 180), W / 2, 728);

      ctx.fillStyle = '#B9AEFF';
      ctx.font = '500 28px Inter, system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, subline, W - 200), W / 2, 776);
      ctx.textAlign = 'left';

      // Stats Grid (2x2 cards)
      const stats = [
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

      const cardW = 440;
      const cardH = 158;
      const gap = 40;
      stats.forEach((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = 80 + col * (cardW + gap);
        const cy = 845 + row * (cardH + 28);

        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, cx, cy, cardW, cardH, 28);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cx, cy, cardW, cardH, 28);
        ctx.stroke();

        ctx.fillStyle = 'rgba(185,174,255,0.8)';
        ctx.font = '600 22px Inter, system-ui, sans-serif';
        ctx.fillText(truncateText(ctx, st.label.toUpperCase(), cardW - 56), cx + 28, cy + 52);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 40px Inter, system-ui, sans-serif';
        ctx.fillText(truncateText(ctx, st.val, cardW - 56), cx + 28, cy + 114);
      });

      // Footer
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = '500 22px Inter, system-ui, sans-serif';
      ctx.fillText('VYBE · Personal Listening Insights', 80, H - 56);

      if (!cancelled) {
        setPreviewUrl(canvas.toDataURL('image/png'));
        setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, summary, theme, subject, rangeLabel, user?.displayName, t]);

  if (!open || !summary || typeof document === 'undefined') return null;

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `vybe-replay-${subject}-${range}.png`;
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
      const file = new File([blob], `vybe-replay-${subject}-${range}.png`, {
        type: 'image/png',
      });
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
        className="w-full max-w-lg rounded-3xl vybe-glass-strong border border-white/16 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto vybe-scroll"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#B9AEFF]" />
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
              { id: 'violet', label: t('replay.shareThemeViolet') },
              { id: 'artwork', label: t('replay.shareThemeArtwork') },
              { id: 'obsidian', label: t('replay.shareThemeObsidian') },
              { id: 'aurora', label: t('replay.shareThemeAurora') },
              { id: 'monochrome', label: t('replay.shareThemeMonochrome') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              className={`min-h-[36px] px-1.5 rounded-xl text-[11px] font-medium transition-colors truncate ${
                theme === opt.id
                  ? 'bg-[#4A3BD1] text-white'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Card Preview */}
        <div className="rounded-2xl overflow-hidden border border-white/12 bg-black/40 aspect-[4/5] max-h-[400px] mx-auto flex items-center justify-center">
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
            className="min-h-[44px] rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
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
