import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pause, Play, SkipForward } from 'lucide-react';
import {
  LyricLine,
  MobileCanvasLyricsConfig,
  MobileLyricsAnimationStyle,
  MobileLyricsEmphasis,
  MobileLyricsPosition,
  MobileLyricsSpacing,
  MobileLyricsSpeed,
} from '../types/music';
import {
  DEFAULT_MOBILE_CANVAS_LYRICS,
  normalizeMobileCanvasLyricsConfig,
  useVybe,
} from '../context/VybeContext';
import {
  getInterpolatedSnapshotTimeSec,
  isKineticLyricStyle,
  resolveLyricStyleConfig,
} from '../services/kineticLyricsPresets';
import { KineticLyricsStage } from './KineticLyricsStage';

export interface MobileLyricsLineMetrics {
  scale: number;
  opacity: number;
  translateX: number;
  yOffsetAdjust: number;
  entryOffsetY: number;
  exitOffsetY: number;
  entryScaleFactor: number;
  exitScaleFactor: number;
  glowStrength: number;
  ambientFloatPx: number;
}

const BASELINE_SHADOW =
  '0 2px 10px rgba(0, 0, 0, 0.92), 0 6px 24px rgba(0, 0, 0, 0.75)';

export function getMobileLyricsDurationSec(
  speed: MobileLyricsSpeed,
  style: MobileLyricsAnimationStyle,
  isDistantSeek: boolean,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 0;
  if (isDistantSeek) return 0.22;

  const baseBySpeed: Record<MobileLyricsSpeed, number> = {
    slow: 0.54,
    normal: 0.41,
    fast: 0.29,
  };
  const styleFactor: Record<MobileLyricsAnimationStyle, number> = {
    'smooth-flow': 1.0,
    'soft-fade': 1.06,
    floating: 1.12,
    focus: 0.88,
    minimal: 0.78,
  };
  return Number((baseBySpeed[speed] * styleFactor[style]).toFixed(3));
}

export function getMobileLyricsEase(
  style: MobileLyricsAnimationStyle
): [number, number, number, number] {
  switch (style) {
    case 'soft-fade':
      return [0.25, 0.88, 0.35, 1];
    case 'floating':
      return [0.16, 1, 0.3, 1];
    case 'focus':
      return [0.18, 1, 0.26, 1];
    case 'minimal':
      return [0.3, 0.9, 0.35, 1];
    case 'smooth-flow':
    default:
      return [0.22, 1, 0.36, 1];
  }
}

export function getMobileLyricsGapPx(
  spacing: MobileLyricsSpacing,
  fontScalePct: number,
  compactMode = false
): { primary: number; outer: number } {
  const scaleFactor = Math.max(0.88, Math.min(1.3, fontScalePct / 112));
  const baseBySpacing: Record<MobileLyricsSpacing, number> = {
    compact: compactMode ? 8 : 11,
    normal: compactMode ? 12 : 17,
    spacious: compactMode ? 17 : 25,
  };
  const primary = Math.round(baseBySpacing[spacing] * scaleFactor);
  const outer = Math.max(6, Math.round(primary * 0.78));
  return { primary, outer };
}

export function getMobileLyricsLineMetrics(
  offset: number,
  hasActive: boolean,
  config: MobileCanvasLyricsConfig
): MobileLyricsLineMetrics {
  const absOff = Math.abs(offset);
  const isCenter = offset === 0 && hasActive;

  const emphasisMult: Record<
    MobileLyricsEmphasis,
    { activeBoost: number; nearOpacity: number; farOpacity: number; glow: number }
  > = {
    subtle: {
      activeBoost: 0.98,
      nearOpacity: 0.66,
      farOpacity: 0.34,
      glow: 0.22,
    },
    balanced: {
      activeBoost: 1.03,
      nearOpacity: 0.56,
      farOpacity: 0.26,
      glow: 0.42,
    },
    strong: {
      activeBoost: 1.08,
      nearOpacity: 0.42,
      farOpacity: 0.16,
      glow: 0.64,
    },
  };

  const emp = emphasisMult[config.emphasis];

  switch (config.animationStyle) {
    case 'soft-fade':
      return {
        scale: isCenter
          ? Math.min(1.06, 1.0 * emp.activeBoost)
          : absOff === 1
            ? 0.8
            : 0.68,
        opacity: isCenter ? 1 : absOff === 1 ? emp.nearOpacity * 0.92 : emp.farOpacity * 0.85,
        translateX: 0,
        yOffsetAdjust: 0,
        entryOffsetY: offset >= 0 ? 12 : -12,
        exitOffsetY: offset <= 0 ? -12 : 12,
        entryScaleFactor: 0.97,
        exitScaleFactor: 0.96,
        glowStrength: isCenter ? emp.glow * 0.75 : 0,
        ambientFloatPx: 0,
      };

    case 'floating':
      return {
        scale: isCenter
          ? Math.min(1.1, 1.03 * emp.activeBoost)
          : absOff === 1
            ? 0.78
            : 0.64,
        opacity: isCenter ? 1 : absOff === 1 ? emp.nearOpacity * 1.05 : emp.farOpacity,
        translateX: isCenter ? 0 : offset % 2 === 0 ? offset * 4 : -offset * 6,
        yOffsetAdjust: isCenter ? -3 : 0,
        entryOffsetY: offset >= 0 ? 28 : -28,
        exitOffsetY: offset <= 0 ? -24 : 24,
        entryScaleFactor: 0.9,
        exitScaleFactor: 0.88,
        glowStrength: isCenter ? emp.glow * 1.15 : 0,
        ambientFloatPx: isCenter ? 2.5 : 0,
      };

    case 'focus':
      return {
        scale: isCenter
          ? Math.min(1.14, 1.06 * emp.activeBoost)
          : absOff === 1
            ? 0.68
            : 0.54,
        opacity: isCenter
          ? 1
          : absOff === 1
            ? emp.nearOpacity * 0.78
            : emp.farOpacity * 0.65,
        translateX: 0,
        yOffsetAdjust: 0,
        entryOffsetY: offset >= 0 ? 22 : -22,
        exitOffsetY: offset <= 0 ? -22 : 22,
        entryScaleFactor: 0.86,
        exitScaleFactor: 0.84,
        glowStrength: isCenter ? emp.glow * 1.35 : 0,
        ambientFloatPx: 0,
      };

    case 'minimal':
      return {
        scale: isCenter ? 1.0 : absOff === 1 ? 0.82 : 0.72,
        opacity: isCenter ? 1 : absOff === 1 ? emp.nearOpacity * 0.9 : emp.farOpacity * 0.75,
        translateX: 0,
        yOffsetAdjust: 0,
        entryOffsetY: offset >= 0 ? 8 : -8,
        exitOffsetY: offset <= 0 ? -8 : 8,
        entryScaleFactor: 0.98,
        exitScaleFactor: 0.98,
        glowStrength: isCenter ? emp.glow * 0.25 : 0,
        ambientFloatPx: 0,
      };

    case 'smooth-flow':
    default:
      return {
        scale: isCenter
          ? Math.min(1.1, 1.02 * emp.activeBoost)
          : absOff === 1
            ? 0.76
            : 0.62,
        opacity: isCenter ? 1 : absOff === 1 ? emp.nearOpacity : emp.farOpacity,
        translateX: 0,
        yOffsetAdjust: 0,
        entryOffsetY: offset >= 0 ? 24 : -24,
        exitOffsetY: offset <= 0 ? -24 : 24,
        entryScaleFactor: 0.92,
        exitScaleFactor: 0.9,
        glowStrength: isCenter ? emp.glow : 0,
        ambientFloatPx: 0,
      };
  }
}

export function computeMobileLyricFontPx(
  text: string,
  config: MobileCanvasLyricsConfig,
  viewport: { width: number; height: number },
  compactPreview = false
): number {
  const scaleMult = config.fontSizeScale / 100;
  const len = text.trim().length;
  const lengthFactor =
    len > 105 ? 0.64 : len > 74 ? 0.75 : len > 46 ? 0.88 : 1;

  if (compactPreview) {
    const base = 18.5;
    return Math.max(13, Math.min(28, Math.round(base * scaleMult * lengthFactor)));
  }

  const isNarrow = viewport.width < 365;
  const isShort = viewport.height > 0 && viewport.height < 280;
  const basePx = isShort ? 21 : isNarrow ? 23 : 26;
  const computed = Math.round(basePx * scaleMult * lengthFactor);
  return Math.max(18, Math.min(44, computed));
}

export function getMobileAnchorOffsetPx(
  position: MobileLyricsPosition,
  stageHeight: number
): number {
  if (stageHeight <= 0 || position === 'center') return 0;
  const shift = Math.round(Math.min(34, Math.max(12, stageHeight * 0.085)));
  return position === 'above-center' ? -shift : shift;
}

function computeActiveIndex(
  lines: LyricLine[] | null,
  effectiveTime: number
): number {
  if (!lines || lines.length === 0) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= effectiveTime + 0.06) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function MobileCanvasKaraokeLine({
  line,
  lyricsOffset,
  glowStrength,
}: {
  line: LyricLine;
  lyricsOffset: number;
  glowStrength: number;
}) {
  const { getPlaybackTimingSnapshot, subscribePlaybackTiming } = useVybe();
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const words = line.words || [];

  useEffect(() => {
    if (words.length === 0) return;

    const litShadow =
      glowStrength > 0.05
        ? `${BASELINE_SHADOW}, 0 0 18px rgba(var(--music-accent-rgb), ${Math.min(0.85, glowStrength + 0.25).toFixed(2)})`
        : BASELINE_SHADOW;

    const applyFrame = () => {
      const snap = getPlaybackTimingSnapshot();
      const effTime = getInterpolatedSnapshotTimeSec(snap) - lyricsOffset;
      for (let i = 0; i < words.length; i++) {
        const el = wordRefs.current[i];
        if (!el) continue;
        const w = words[i];
        const nextWordTime =
          w.endTime ?? (i + 1 < words.length ? words[i + 1].time : w.time + 0.55);
        const isLit = effTime >= w.time;
        const isCurrentWord = effTime >= w.time && effTime < nextWordTime;
        el.style.opacity = isLit ? '1' : '0.48';
        el.style.transform = isCurrentWord
          ? 'translate3d(0, -1px, 0)'
          : 'translate3d(0, 0, 0)';
        el.style.textShadow = isCurrentWord ? litShadow : BASELINE_SHADOW;
      }
    };

    applyFrame();

    let rafId: number | null = null;
    const step = () => {
      applyFrame();
      if (getPlaybackTimingSnapshot().isPlaying) {
        rafId = window.requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    const syncLoop = () => {
      applyFrame();
      const playing = getPlaybackTimingSnapshot().isPlaying;
      if (playing && rafId === null) {
        rafId = window.requestAnimationFrame(step);
      } else if (!playing && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    syncLoop();
    const unsub = subscribePlaybackTiming(syncLoop);
    return () => {
      unsub();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [
    words,
    lyricsOffset,
    glowStrength,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
  ]);

  if (words.length === 0) return <>{line.text}</>;

  return (
    <>
      {words.map((w, idx) => (
        <span key={idx}>
          <span
            ref={(el) => {
              wordRefs.current[idx] = el;
            }}
            className="inline-block py-[0.04em] transition-[opacity,transform] duration-150 ease-out"
            style={{
              opacity: 0.48,
              textShadow: BASELINE_SHADOW,
            }}
          >
            {w.text}
          </span>{' '}
        </span>
      ))}
    </>
  );
}

interface MobileCanvasLyricsStageProps {
  trackId: string;
  lines: LyricLine[] | null;
  plainLyrics?: string | null;
  lyricsOffset: number;
  reducedMotion: boolean;
  config?: Partial<MobileCanvasLyricsConfig> | null;
  seek?: (seconds: number) => void;
  /** When true, keeps lyrics strictly centered and lets taps pass through to restore controls */
  immersiveHidden?: boolean;
  /** Controlled index override used by Settings Live Preview */
  controlledActiveIndex?: number;
  compactPreview?: boolean;
  externalTimeSec?: number;
}

export const MobileCanvasLyricsStage = memo(function MobileCanvasLyricsStage({
  trackId,
  lines,
  plainLyrics,
  lyricsOffset,
  reducedMotion,
  config: rawConfig,
  seek,
  immersiveHidden = false,
  controlledActiveIndex,
  compactPreview = false,
}: MobileCanvasLyricsStageProps) {
  const vybe = useVybe();
  const isControlled = typeof controlledActiveIndex === 'number';
  const config = useMemo(
    () =>
      normalizeMobileCanvasLyricsConfig(
        rawConfig ?? vybe.settings.mobileCanvasLyrics ?? DEFAULT_MOBILE_CANVAS_LYRICS
      ),
    [rawConfig, vybe.settings.mobileCanvasLyrics]
  );

  const [syncedIndex, setSyncedIndex] = useState<number>(() =>
    isControlled
      ? controlledActiveIndex!
      : computeActiveIndex(
          lines,
          vybe.getPlaybackTimingSnapshot().currentTime - lyricsOffset
        )
  );
  const [isDistantSeek, setIsDistantSeek] = useState(false);
  const prevIndexRef = useRef<number>(syncedIndex);
  const seekFlagTimerRef = useRef<number | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: compactPreview
      ? 320
      : typeof window !== 'undefined'
        ? Math.min(440, window.innerWidth)
        : 390,
    height: compactPreview ? 236 : 420,
  }));

  // Cached natural line heights per (lineIndex) reset when layout width or fontSizeScale changes
  const heightsMapRef = useRef<Map<number, number>>(new Map());
  const observersMapRef = useRef<Map<number, ResizeObserver>>(new Map());
  const [heightsVersion, setHeightsVersion] = useState(0);

  const isLowEndDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    return cores <= 4 || mem <= 2;
  }, []);

  // Measure container size with ResizeObserver (never per-tick layout query)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setStageSize((prev) =>
        Math.abs(prev.width - w) < 2 && Math.abs(prev.height - h) < 2
          ? prev
          : { width: w, height: h }
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Clear cached line heights when track, font scale, or stage width bucket changes
  const widthBucket = Math.round(stageSize.width / 16) * 16;
  useEffect(() => {
    heightsMapRef.current.clear();
    setHeightsVersion((v) => v + 1);
  }, [trackId, config.fontSizeScale, widthBucket]);

  useEffect(() => {
    return () => {
      observersMapRef.current.forEach((ro) => ro.disconnect());
      observersMapRef.current.clear();
      if (seekFlagTimerRef.current !== null) {
        window.clearTimeout(seekFlagTimerRef.current);
      }
    };
  }, []);

  // Subscribe to playback timing when uncontrolled
  useEffect(() => {
    if (isControlled) {
      setSyncedIndex(controlledActiveIndex!);
      return;
    }
    const sync = () => {
      const snap = vybe.getPlaybackTimingSnapshot();
      const next = computeActiveIndex(lines, snap.currentTime - lyricsOffset);
      setSyncedIndex((prev) => (prev === next ? prev : next));
    };
    sync();
    return vybe.subscribePlaybackTiming(sync);
  }, [
    isControlled,
    controlledActiveIndex,
    lines,
    lyricsOffset,
    vybe.getPlaybackTimingSnapshot,
    vybe.subscribePlaybackTiming,
  ]);

  const activeIndex = isControlled ? controlledActiveIndex! : syncedIndex;

  // Detect distant seeks so user scrub jumps feel immediate rather than lagging
  useEffect(() => {
    const delta = Math.abs(activeIndex - prevIndexRef.current);
    prevIndexRef.current = activeIndex;
    if (delta > 2) {
      setIsDistantSeek(true);
      if (seekFlagTimerRef.current !== null) {
        window.clearTimeout(seekFlagTimerRef.current);
      }
      seekFlagTimerRef.current = window.setTimeout(() => {
        setIsDistantSeek(false);
        seekFlagTimerRef.current = null;
      }, 260);
    }
  }, [activeIndex]);

  const getLineRef = useCallback(
    (lineIndex: number) => (el: HTMLButtonElement | null) => {
      const existing = observersMapRef.current.get(lineIndex);
      if (!el) {
        if (existing) {
          existing.disconnect();
          observersMapRef.current.delete(lineIndex);
        }
        return;
      }
      const record = () => {
        const h = Math.ceil(el.offsetHeight);
        if (h > 0) {
          const prev = heightsMapRef.current.get(lineIndex);
          if (prev === undefined || Math.abs(prev - h) > 3) {
            heightsMapRef.current.set(lineIndex, h);
            setHeightsVersion((v) => v + 1);
          }
        }
      };
      record();
      if (!existing && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(record);
        ro.observe(el);
        observersMapRef.current.set(lineIndex, ro);
      }
    },
    []
  );

  // Synced lines rendering (primary Canvas + Lyrics experience)
  if (lines && lines.length > 0) {
    const activeDesktopStyle = vybe.settings.lyricsStyle;
    if (!compactPreview && isKineticLyricStyle(activeDesktopStyle)) {
      const resolvedKinetic = resolveLyricStyleConfig(
        activeDesktopStyle,
        vybe.settings
      );
      const mobilePosMap =
        config.position === 'above-center'
          ? 'upper'
          : config.position === 'below-center'
            ? 'lower'
            : resolvedKinetic.textPosition;
      const mergedKineticCfg = {
        ...resolvedKinetic,
        textPosition: immersiveHidden ? 'center' : mobilePosMap,
      };
      return (
        <div
          ref={stageRef}
          data-testid="mobile-canvas-lyrics-overlay"
          className={`relative w-full h-full flex items-center justify-center overflow-x-clip overflow-y-visible ${
            immersiveHidden ? 'pointer-events-none' : ''
          }`}
        >
          <KineticLyricsStage
            trackId={trackId}
            styleId={activeDesktopStyle}
            lines={lines}
            activeIndex={activeIndex}
            lyricsOffset={lyricsOffset}
            config={mergedKineticCfg}
            reducedMotion={reducedMotion}
            inactiveBaseOpacity={0.42}
            isMobileViewport
            seek={seek ?? vybe.seek}
          />
        </div>
      );
    }

    const hasActive = activeIndex >= 0;
    const baseAnchor = hasActive ? activeIndex : 0;
    const isShortStage = stageSize.height > 0 && stageSize.height < 270;
    const visibleOffsets =
      compactPreview || isShortStage ? [-1, 0, 1] : [-2, -1, 0, 1, 2];

    const estimateNaturalHeight = (text: string) => {
      const fontPx = computeMobileLyricFontPx(
        text,
        config,
        stageSize,
        compactPreview
      );
      const effectiveWidth = Math.max(180, stageSize.width - 40);
      const avgCharW = fontPx * 0.56;
      const charsPerLine = Math.max(12, Math.floor(effectiveWidth / avgCharW));
      const wrappedRows = Math.max(1, Math.ceil(text.length / charsPerLine));
      return Math.ceil(wrappedRows * fontPx * 1.24 + 8);
    };

    const getVisualHeight = (offset: number) => {
      const idx = baseAnchor + offset;
      if (idx < 0 || idx >= lines.length) return 0;
      const cached =
        heightsVersion >= 0 ? heightsMapRef.current.get(idx) : undefined;
      const naturalH = cached || estimateNaturalHeight(lines[idx].text);
      const m = getMobileLyricsLineMetrics(offset, hasActive, config);
      return naturalH * m.scale;
    };

    const gaps = getMobileLyricsGapPx(
      config.lineSpacing,
      config.fontSizeScale,
      compactPreview
    );

    const h0 = getVisualHeight(0);
    const yPositions: Record<number, number> = { 0: 0 };
    let posCursor = h0 / 2;
    let negCursor = h0 / 2;
    const maxStep = visibleOffsets.includes(2) ? 2 : 1;

    for (let step = 1; step <= maxStep; step++) {
      const gap = step === 1 ? gaps.primary : gaps.outer;
      const hDown = getVisualHeight(step);
      const hUp = getVisualHeight(-step);
      yPositions[step] = posCursor + gap + hDown / 2;
      yPositions[-step] = -(negCursor + gap + hUp / 2);
      posCursor = yPositions[step] + hDown / 2;
      negCursor = Math.abs(yPositions[-step]) + hUp / 2;
    }

    const rawAnchorOffsetPx =
      compactPreview || immersiveHidden
        ? 0
        : getMobileAnchorOffsetPx(config.position, stageSize.height);
    const safeAnchorRoom = Math.max(0, Math.round(stageSize.height * 0.44 - h0 / 2));
    const anchorOffsetPx =
      rawAnchorOffsetPx > 0
        ? Math.min(rawAnchorOffsetPx, safeAnchorRoom)
        : Math.max(rawAnchorOffsetPx, -safeAnchorRoom);
    const maxHalfSpan = Math.max(
      115,
      stageSize.height * 0.48 - Math.abs(anchorOffsetPx)
    );

    const durationSec = getMobileLyricsDurationSec(
      config.animationSpeed,
      config.animationStyle,
      isDistantSeek,
      reducedMotion
    );
    const ease = getMobileLyricsEase(config.animationStyle);

    return (
      <div
        ref={stageRef}
        data-testid={
          compactPreview
            ? 'mobile-canvas-lyrics-preview-stage'
            : 'mobile-canvas-lyrics-overlay'
        }
        data-animation-style={config.animationStyle}
        data-lyrics-position={immersiveHidden ? 'center' : config.position}
        className={`relative w-full h-full flex items-center justify-center overflow-x-clip overflow-y-hidden py-2 select-none ${
          immersiveHidden ? 'pointer-events-none' : ''
        } ${compactPreview ? 'px-3' : 'px-4 min-[390px]:px-6'}`}
      >
        <div
          className="relative w-full max-w-lg h-full flex items-center justify-center"
          style={{
            transform:
              anchorOffsetPx !== 0
                ? `translate3d(0, ${anchorOffsetPx}px, 0)`
                : undefined,
            transition: reducedMotion
              ? undefined
              : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <AnimatePresence initial={false}>
            {visibleOffsets.map((offset) => {
              const lineIndex = baseAnchor + offset;
              if (lineIndex < 0 || lineIndex >= lines.length) return null;

              const line = lines[lineIndex];
              const isCenter = offset === 0 && hasActive;
              const absOff = Math.abs(offset);
              const metrics = getMobileLyricsLineMetrics(
                offset,
                hasActive,
                config
              );
              const targetY = yPositions[offset] + metrics.yOffsetAdjust;
              const halfH = getVisualHeight(offset) / 2;

              if (absOff >= 2 && Math.abs(targetY) + halfH > maxHalfSpan) {
                return null;
              }

              const edgeFade =
                absOff === 1 && Math.abs(targetY) + halfH > maxHalfSpan
                  ? 0.7
                  : 1;

              const fontPx = computeMobileLyricFontPx(
                line.text,
                config,
                stageSize,
                compactPreview
              );

              const textShadow =
                isCenter && metrics.glowStrength > 0.04
                  ? `${BASELINE_SHADOW}, 0 0 ${Math.round(
                      18 + metrics.glowStrength * 20
                    )}px rgba(var(--music-accent-rgb), ${metrics.glowStrength.toFixed(
                      2
                    )})`
                  : BASELINE_SHADOW;

              const canAmbientFloat =
                isCenter &&
                metrics.ambientFloatPx > 0 &&
                !reducedMotion &&
                !isLowEndDevice;

              const hasWords = Boolean(
                isCenter && line.words && line.words.length > 0 && !isControlled
              );

              return (
                <motion.div
                  key={`${trackId}-mline-${lineIndex}`}
                  data-lyric-offset={offset}
                  initial={
                    reducedMotion
                      ? false
                      : {
                          opacity: 0,
                          x: metrics.translateX,
                          y: targetY + metrics.entryOffsetY,
                          scale: metrics.scale * metrics.entryScaleFactor,
                        }
                  }
                  animate={{
                    opacity: metrics.opacity * edgeFade,
                    x: metrics.translateX,
                    y: targetY,
                    scale: metrics.scale,
                  }}
                  exit={
                    reducedMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          x: metrics.translateX,
                          y: targetY + metrics.exitOffsetY,
                          scale: metrics.scale * metrics.exitScaleFactor,
                        }
                  }
                  transition={{
                    duration: durationSec,
                    ease,
                  }}
                  style={{
                    willChange: !reducedMotion ? 'transform, opacity' : undefined,
                    zIndex: 30 - absOff * 6,
                  }}
                  className="absolute inset-x-0 flex justify-center pointer-events-none"
                >
                  <motion.div
                    className="w-full flex justify-center"
                    animate={
                      canAmbientFloat
                        ? { y: [0, -metrics.ambientFloatPx, 0] }
                        : { y: 0 }
                    }
                    transition={
                      canAmbientFloat
                        ? {
                            duration: 2.8,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          }
                        : { duration: 0.2 }
                    }
                  >
                    <button
                      ref={getLineRef(lineIndex)}
                      type="button"
                      data-no-immersive={immersiveHidden ? undefined : 'true'}
                      tabIndex={immersiveHidden ? -1 : 0}
                      onClick={(e) => {
                        if (immersiveHidden) return;
                        e.stopPropagation();
                        seek?.(Math.max(0, line.time + lyricsOffset));
                      }}
                      className={`bg-transparent border-0 py-1.5 px-3 text-center focus-visible:outline-none w-fit max-w-[88%] ${
                        immersiveHidden
                          ? 'pointer-events-none'
                          : 'pointer-events-auto cursor-pointer'
                      }`}
                    >
                      <span
                        className={`block px-1 py-[0.04em] tracking-tight text-balance break-words [overflow-wrap:anywhere] leading-[1.3] ${
                          config.animationStyle === 'minimal'
                            ? isCenter
                              ? 'font-semibold text-white'
                              : 'font-medium text-white/90'
                            : isCenter
                              ? 'font-display font-bold text-white'
                              : 'font-display font-semibold text-white/90'
                        }`}
                        style={{
                          fontSize: `${fontPx}px`,
                          textShadow,
                        }}
                      >
                        {hasWords ? (
                          <MobileCanvasKaraokeLine
                            line={line}
                            lyricsOffset={lyricsOffset}
                            glowStrength={metrics.glowStrength}
                          />
                        ) : (
                          line.text
                        )}
                      </span>
                    </button>
                  </motion.div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  // Plain Lyrics Fallback over Canvas
  if (plainLyrics) {
    const rows = plainLyrics.split(/\r?\n/).filter(Boolean);
    const plainPx = computeMobileLyricFontPx(
      'Sample mobile line',
      config,
      stageSize,
      compactPreview
    );
    return (
      <div
        data-testid="mobile-canvas-plain-lyrics-overlay"
        data-no-immersive={immersiveHidden ? undefined : 'true'}
        className={`w-full max-w-md max-h-[46dvh] lyrics-scroll-container px-5 py-3 text-center space-y-2.5 ${
          immersiveHidden
            ? 'overflow-hidden pointer-events-none'
            : 'overflow-y-auto'
        }`}
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
        }}
      >
        {rows.map((row, idx) => (
          <p
            key={idx}
            style={{
              fontSize: `${Math.max(15, Math.round(plainPx * 0.68))}px`,
              textShadow: BASELINE_SHADOW,
            }}
            className="font-display font-medium text-[#F8F7FF]/92 leading-relaxed break-words [overflow-wrap:anywhere]"
          >
            {row}
          </p>
        ))}
      </div>
    );
  }

  return null;
});

// Interactive Live Preview for Appearance & Customization -> Mobile Canvas Lyrics
export function MobileCanvasLyricsPreview({
  config,
  reducedMotion,
  linesText,
  previewLabel,
  playLabel,
  pauseLabel,
  nextLineLabel,
}: {
  config: MobileCanvasLyricsConfig;
  reducedMotion: boolean;
  linesText: string[];
  previewLabel: string;
  playLabel: string;
  pauseLabel: string;
  nextLineLabel: string;
}) {
  const [playing, setPlaying] = useState(true);
  const [previewIdx, setPreviewIdx] = useState(1);

  const sampleLines: LyricLine[] = useMemo(
    () =>
      linesText.map((text, idx) => ({
        time: idx * 2.5,
        text,
      })),
    [linesText]
  );

  useEffect(() => {
    if (!playing) return;
    const intervalMs =
      config.animationSpeed === 'fast'
        ? 1750
        : config.animationSpeed === 'slow'
          ? 2700
          : 2200;
    const id = window.setInterval(() => {
      setPreviewIdx((prev) => (prev + 1) % sampleLines.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, config.animationSpeed, sampleLines.length]);

  return (
    <div
      data-testid="mobile-canvas-lyrics-live-preview"
      className="relative rounded-2xl border border-white/15 overflow-hidden bg-[#08070D]"
      style={{
        background:
          'radial-gradient(circle at 26% 24%, rgba(var(--music-accent-rgb), 0.34) 0%, transparent 56%), radial-gradient(circle at 78% 72%, rgba(var(--vybe-primary), 0.28) 0%, transparent 58%), linear-gradient(180deg, rgba(16,18,28,0.96) 0%, rgba(8,10,16,0.98) 100%)',
      }}
    >
      {/* Top Preview Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/10 bg-black/25">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-300">
          {previewLabel} · {config.fontSizeScale}%
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? pauseLabel : playLabel}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-white transition-colors"
          >
            {playing ? (
              <>
                <Pause className="w-3 h-3" />
                <span>{pauseLabel}</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" />
                <span>{playLabel}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setPreviewIdx((prev) => (prev + 1) % sampleLines.length)
            }
            aria-label={nextLineLabel}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-zinc-200 transition-colors"
          >
            <SkipForward className="w-3 h-3" />
            <span>{nextLineLabel}</span>
          </button>
        </div>
      </div>

      {/* Simulated Mobile Canvas Stage */}
      <div className="relative h-[236px] w-full overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(8,7,13,0.45) 0%, transparent 25%, transparent 75%, rgba(8,7,13,0.6) 100%)',
          }}
        />
        <MobileCanvasLyricsStage
          trackId="settings-mobile-preview"
          lines={sampleLines}
          lyricsOffset={0}
          reducedMotion={reducedMotion}
          config={config}
          controlledActiveIndex={previewIdx}
          compactPreview
          seek={(seconds) => {
            const idx = Math.round(seconds / 2.5);
            if (idx >= 0 && idx < sampleLines.length) {
              setPreviewIdx(idx);
            }
          }}
        />
      </div>
    </div>
  );
}
