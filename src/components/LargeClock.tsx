import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ClockConfig, ClockFontStyle } from '../types/music';

interface LargeClockProps {
  embedded?: boolean;
  compact?: boolean;
  configOverride?: ClockConfig;
  previewMode?: boolean;
}

function getClockFontClass(style: ClockFontStyle): string {
  switch (style) {
    case 'crystal-glass':
      return 'font-display font-light';
    case 'neon-glow':
      return 'font-clock-neon font-bold';
    case 'digital-minimal':
      return 'font-clock-mono font-light tabular-nums';
    case 'bold-modern':
      return 'font-display font-extrabold';
    case 'classic-elegant':
      return 'font-clock-serif font-normal';
    case 'cinematic-thin':
    default:
      return 'font-clock font-extralight';
  }
}

export function LargeClock({
  embedded = false,
  compact = false,
  configOverride,
  previewMode = false,
}: LargeClockProps) {
  const { activeClockConfig, activePalette, settings } = useVybe();
  const { locale, language } = useTranslation();
  const [now, setNow] = useState<Date>(() => new Date());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const cfg = configOverride ?? activeClockConfig;

  useEffect(() => {
    if (!cfg.visible && !previewMode) return;
    setNow(new Date());
    const intervalMs = cfg.showSeconds ? 1000 : 5000;
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [cfg.visible, cfg.showSeconds, previewMode]);

  useEffect(() => {
    const el = containerRef.current;
    if ((!embedded && !previewMode) || !el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedded, previewMode, cfg.visible]);

  if (!cfg.visible && !previewMode) {
    return null;
  }

  const dateLabel = now.toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const hours24 = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const seconds = now.getSeconds().toString().padStart(2, '0');
  const displayHour =
    cfg.format === '24h'
      ? hours24.toString().padStart(2, '0')
      : String(hours24 % 12 || 12);

  const timeString = cfg.showSeconds
    ? `${displayHour}:${minutes}:${seconds}`
    : `${displayHour}:${minutes}`;

  const opacityValue = Math.max(0.2, Math.min(1, cfg.opacity / 100));

  // Color derivation (never captures cross-origin video pixels)
  const paletteColor = `rgb(${activePalette.accent.join(', ')})`;
  const paletteSecondary = `rgb(${activePalette.primary.join(', ')})`;
  const baseColor =
    cfg.colorSource === 'custom'
      ? cfg.customColor
      : cfg.colorSource === 'artwork'
        ? paletteColor
        : 'rgb(var(--vybe-accent))';

  // Soft text-local glow and subtle readability shadow without hard bands or rectangular artifacts
  const shadows: string[] = [];
  if (cfg.shadowDepth > 0 || (!cfg.glassPanel && cfg.backdropContrast > 0)) {
    const contrastBoost = !cfg.glassPanel ? (cfg.backdropContrast / 100) * 0.25 : 0;
    const sAlpha = Math.min(0.48, (cfg.shadowDepth / 100) * 0.36 + contrastBoost);
    const sBlur = 20 + cfg.shadowDepth * 0.32 + (!cfg.glassPanel ? cfg.backdropContrast * 0.16 : 0);
    if (sAlpha > 0.02) {
      shadows.push(`0 4px ${Math.round(sBlur)}px rgba(0, 0, 0, ${sAlpha.toFixed(2)})`);
    }
  }
  if (cfg.extrusion > 0) {
    const steps = Math.max(2, Math.round((cfg.extrusion / 100) * 5));
    for (let i = 1; i <= steps; i++) {
      const a = Math.max(0.06, 0.26 - i * 0.04);
      shadows.push(`0 ${i * 1.4}px 0 rgba(0, 0, 0, ${a.toFixed(2)})`);
    }
  }
  if (cfg.glowIntensity > 0 || cfg.fontStyle === 'neon-glow') {
    const gScale =
      cfg.fontStyle === 'neon-glow'
        ? Math.max(0.55, cfg.glowIntensity / 100)
        : cfg.glowIntensity / 100;
    const gColor =
      cfg.colorSource === 'custom'
        ? cfg.customColor
        : `rgba(var(--vybe-glow), ${(0.45 * gScale).toFixed(2)})`;
    shadows.push(`0 0 ${Math.round(24 * gScale)}px ${gColor}`);
    if (gScale > 0.35) {
      shadows.push(
        `0 0 ${Math.round(54 * gScale)}px rgba(var(--vybe-primary), ${(0.26 * gScale).toFixed(2)})`
      );
    }
  }

  let effectivePx = compact ? Math.min(cfg.fontSizePx, 72) : cfg.fontSizePx;

  if ((embedded || previewMode) && containerSize) {
    const availW = Math.max(100, containerSize.width - (cfg.glassPanel ? 52 : 24));
    const availH = Math.max(
      48,
      containerSize.height - (cfg.showDate ? cfg.dateSize + 18 : 12)
    );
    const charEm = cfg.showSeconds ? 4.9 : 3.2;
    const letterEmExtra =
      Math.max(0, cfg.letterSpacingEm) * (cfg.showSeconds ? 7 : 4);
    const maxPxByW =
      availW / ((charEm + letterEmExtra) * Math.max(0.75, cfg.scaleX));
    const maxPxByH =
      availH /
      (Math.max(0.84, cfg.lineHeight) *
        Math.max(0.75, cfg.scaleY) *
        (cfg.reflectionIntensity > 0 ? 1.24 : 1.0));
    const safeContainerPx = Math.max(
      26,
      Math.min(196, Math.floor(Math.min(maxPxByW, maxPxByH)))
    );
    effectivePx = Math.max(26, Math.min(effectivePx, safeContainerPx));
  }

  const fontSizeCss =
    (embedded || previewMode) && containerSize
      ? `${effectivePx}px`
      : `clamp(26px, min(${(effectivePx * 0.072).toFixed(2)}vw, ${(effectivePx * 0.088).toFixed(2)}dvh), ${effectivePx}px)`;

  const glassAlpha = cfg.glassPanel
    ? Math.max(0.03, ((100 - cfg.glassTransparency) / 100) * 0.24)
    : 0;

  const fontClass = getClockFontClass(cfg.fontStyle);
  const trailingSpaceOffset =
    cfg.letterSpacingEm > 0 ? `${cfg.letterSpacingEm}em` : undefined;

  const digitStyle: React.CSSProperties = {
    fontSize: fontSizeCss,
    lineHeight: Math.max(0.95, cfg.lineHeight),
    letterSpacing: `${cfg.letterSpacingEm}em`,
    paddingLeft: trailingSpaceOffset,
    transform:
      cfg.scaleX === 1 && cfg.scaleY === 1
        ? undefined
        : `scale(${cfg.scaleX}, ${cfg.scaleY})`,
    transformOrigin: 'center center',
    textShadow: cfg.gradientText
      ? undefined
      : shadows.length > 0
        ? shadows.join(', ')
        : undefined,
    filter:
      cfg.gradientText && cfg.shadowDepth > 0
        ? `drop-shadow(0 4px 14px rgba(0, 0, 0, ${((cfg.shadowDepth / 100) * 0.42).toFixed(2)}))`
        : undefined,
    WebkitTextStroke:
      cfg.fontStyle === 'crystal-glass'
        ? '1px rgba(255, 255, 255, 0.36)'
        : undefined,
    ...(cfg.gradientText
      ? {
          backgroundImage:
            cfg.colorSource === 'custom'
              ? `linear-gradient(135deg, ${cfg.customColor} 0%, #ffffff 48%, ${paletteSecondary} 100%)`
              : `linear-gradient(135deg, ${paletteColor} 0%, #ffffff 52%, ${paletteSecondary} 100%)`,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          color: 'transparent',
        }
      : {
          color:
            cfg.fontStyle === 'crystal-glass'
              ? 'rgba(255, 255, 255, 0.78)'
              : baseColor,
        }),
  };

  // Reflection must never copy dark textShadow/drop-shadow, which flips upward as a dark band
  const reflectionStyle: React.CSSProperties = {
    ...digitStyle,
    textShadow: 'none',
    filter: 'blur(0.75px)',
    WebkitTextStroke: undefined,
    opacity: (cfg.reflectionIntensity / 100) * 0.28,
    transform: `scale(${cfg.scaleX}, ${-cfg.scaleY * 0.68})`,
    maskImage: 'linear-gradient(to bottom, rgba(255,255,255,0.65) 0%, transparent 92%)',
    WebkitMaskImage:
      'linear-gradient(to bottom, rgba(255,255,255,0.65) 0%, transparent 92%)',
  };

  return (
    <div
      ref={containerRef}
      data-testid={previewMode ? 'vybe-clock-preview' : 'vybe-clock'}
      className={`select-none flex flex-col items-center justify-center text-center transition-opacity duration-500 overflow-visible ${
        embedded || previewMode ? 'w-full h-full px-3 py-2' : 'pointer-events-none'
      }`}
      style={{
        opacity: cfg.visible ? opacityValue : 0.25,
        background: 'transparent',
        boxShadow: 'none',
        border: 'none',
        backdropFilter: 'none',
      }}
      aria-label={
        language === 'es'
          ? `Hora actual ${timeString}`
          : `Current time ${timeString}`
      }
    >
      <div
        className={`relative inline-flex flex-col items-center justify-center transition-all duration-500 overflow-visible ${
          cfg.glassPanel ? 'rounded-3xl px-4 sm:px-6 py-2 sm:py-3 backdrop-blur-xl' : 'px-2 sm:px-3 py-1'
        }`}
        style={
          cfg.glassPanel
            ? {
                background: `linear-gradient(150deg, rgba(255,255,255,${(glassAlpha * 0.75).toFixed(3)}) 0%, rgba(12,15,24,${glassAlpha.toFixed(3)}) 100%)`,
                boxShadow:
                  '0 20px 50px -15px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.22)',
                border: '1px solid rgba(255,255,255,0.14)',
              }
            : {
                background: 'transparent',
                boxShadow: 'none',
                border: 'none',
                backdropFilter: 'none',
              }
        }
      >
        {cfg.showDate && (
          <span
            className="font-medium tracking-wider pl-[0.05em] uppercase text-zinc-200/85 mb-0.5"
            style={{
              fontSize: `clamp(10px, 2.8vw, ${cfg.dateSize}px)`,
              textShadow: '0 2px 10px rgba(0, 0, 0, 0.35)',
            }}
          >
            {dateLabel}
          </span>
        )}

        <time className={`inline-flex items-baseline justify-center overflow-visible ${fontClass}`}>
          {settings.reducedMotion ? (
            <span style={digitStyle}>{timeString}</span>
          ) : (
            <motion.span
              key={timeString}
              initial={{ opacity: 0.78 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              style={digitStyle}
            >
              {timeString}
            </motion.span>
          )}
        </time>

        {cfg.reflectionIntensity > 0 && (
          <span
            aria-hidden="true"
            className={`pointer-events-none select-none overflow-visible h-5 mt-1 ${fontClass}`}
            style={reflectionStyle}
          >
            {timeString}
          </span>
        )}
      </div>
    </div>
  );
}
