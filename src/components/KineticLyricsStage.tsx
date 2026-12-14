import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import {
  computeEditorialWordRoles,
  computeSafeLyricAnimationBudget,
  getActiveFontSupportsWeight,
  getInterpolatedSnapshotTimeSec,
  getLyricFontCssFamily,
  getSafeLyricLineHeight,
  getWordTimingsOrFallback,
  LyricAnimationTimingBudget,
  resolveLyricTextColor,
} from '../services/kineticLyricsPresets';
import {
  KineticLyricStylePreset,
  LyricLine,
  LyricStyleCustomization,
} from '../types/music';

export interface KineticLyricsStageProps {
  trackId: string;
  styleId: KineticLyricStylePreset;
  lines: LyricLine[];
  activeIndex: number;
  lyricsOffset: number;
  config: LyricStyleCustomization;
  reducedMotion: boolean;
  inactiveBaseOpacity?: number;
  compactStage?: boolean;
  isMobileViewport?: boolean;
  seek: (seconds: number) => void;
  previewMode?: boolean;
  previewElapsedRef?: React.MutableRefObject<number>; // 0..1 progress in preview mode
  paused?: boolean;
}

function computeAdaptiveFontPx(
  text: string,
  styleId: KineticLyricStylePreset,
  config: LyricStyleCustomization,
  compactStage: boolean,
  isMobileViewport: boolean,
  previewMode: boolean
): number {
  const len = text.trim().length;
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const scaleMult = Math.max(0.7, Math.min(1.7, config.fontSizeScale / 100));

  let basePx = previewMode
    ? compactStage
      ? 16
      : 23
    : isMobileViewport
      ? compactStage
        ? 23
        : 28
      : compactStage
        ? 33
        : 45;

  if (
    styleId === 'cinematic-kinetic' ||
    styleId === 'cinematic-impact' ||
    styleId === 'brutalist-type' ||
    styleId === 'kinetic-split'
  ) {
    basePx *= previewMode ? 1.12 : 1.16;
  } else if (styleId === 'typewriter-cinema') {
    basePx *= previewMode ? 0.84 : 0.78;
  } else if (styleId === 'vertical-flow') {
    basePx *= previewMode ? 0.9 : 0.92;
  }

  const lengthFactor =
    len > 115 || wordCount > 19
      ? 0.52
      : len > 82 || wordCount > 14
        ? 0.64
        : len > 54 || wordCount > 10
          ? 0.76
          : len > 34
            ? 0.88
            : 1.0;

  const computed = Math.round(basePx * scaleMult * lengthFactor);
  const minPx = previewMode ? 12 : isMobileViewport ? 16 : 20;
  const maxPx = previewMode
    ? compactStage
      ? 22
      : 34
    : isMobileViewport
      ? 46
      : 72;
  return Math.max(minPx, Math.min(maxPx, computed));
}

function getContrastBackingStyles(
  config: LyricStyleCustomization,
  isMobile: boolean
): {
  textShadow: string;
  containerClass: string;
} {
  const glowRatio = Math.max(0, Math.min(1, config.glowIntensity / 100));
  const glowSpread = Math.round((isMobile ? 16 : 26) * glowRatio);
  const glowAlpha = (0.52 * glowRatio).toFixed(2);
  const accentGlow =
    glowRatio > 0.05
      ? `, 0 0 ${glowSpread}px rgba(var(--vybe-glow), ${glowAlpha})`
      : '';

  if (config.contrastTreatment === 'none') {
    return {
      textShadow:
        glowRatio > 0.05
          ? `0 0 ${glowSpread}px rgba(var(--vybe-glow), ${glowAlpha})`
          : 'none',
      containerClass: '',
    };
  }
  if (config.contrastTreatment === 'scrim') {
    return {
      textShadow: `0 2px 10px rgba(0,0,0,0.88)${accentGlow}`,
      containerClass:
        'bg-black/38 backdrop-blur-md border border-white/10 rounded-2xl px-4 py-2.5 sm:px-6 sm:py-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)]',
    };
  }
  return {
    textShadow: `0 2px 10px rgba(0,0,0,0.86), 0 8px 24px rgba(0,0,0,0.66)${accentGlow}`,
    containerClass: '',
  };
}

function getTextAlignmentClasses(
  align: LyricStyleCustomization['textAlign'],
  lineIndex: number,
  allowAsymmetric: boolean
): {
  alignClass: string;
  justifyClass: string;
  textAlignCss: 'left' | 'center' | 'right';
} {
  const effectiveAlign =
    align === 'asymmetric' && allowAsymmetric
      ? lineIndex % 2 === 0
        ? 'left'
        : 'right'
      : align === 'asymmetric'
        ? 'center'
        : align;

  if (effectiveAlign === 'left') {
    return {
      alignClass: 'text-left items-start',
      justifyClass: 'justify-start',
      textAlignCss: 'left',
    };
  }
  if (effectiveAlign === 'right') {
    return {
      alignClass: 'text-right items-end',
      justifyClass: 'justify-end',
      textAlignCss: 'right',
    };
  }
  return {
    alignClass: 'text-center items-center',
    justifyClass: 'justify-center',
    textAlignCss: 'center',
  };
}

interface ActiveKineticLineProps {
  lineKey: string;
  styleId: KineticLyricStylePreset;
  line: LyricLine;
  nextLine: LyricLine | null;
  lineIndex: number;
  lyricsOffset: number;
  config: LyricStyleCustomization;
  reducedMotion: boolean;
  compactStage: boolean;
  isMobileViewport: boolean;
  previewMode: boolean;
  previewElapsedRef?: React.MutableRefObject<number>;
  paused: boolean;
  onActivate: () => void;
}

const ActiveKineticLine = memo(function ActiveKineticLine({
  lineKey,
  styleId,
  line,
  nextLine,
  lineIndex,
  lyricsOffset,
  config,
  reducedMotion,
  compactStage,
  isMobileViewport,
  previewMode,
  previewElapsedRef,
  paused,
  onActivate,
}: ActiveKineticLineProps) {
  const {
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    readAudioBands,
  } = useVybe();

  const wordsPlain = useMemo(
    () => line.text.trim().split(/\s+/).filter(Boolean),
    [line.text]
  );
  const wordTokens = useMemo(
    () => getWordTimingsOrFallback(line, nextLine?.time),
    [line, nextLine?.time]
  );
  const keyRoles = useMemo(
    () => computeEditorialWordRoles(wordsPlain),
    [wordsPlain]
  );

  // Deterministic timing budget computed once at line entry (and strictly bounded by remaining time)
  const budget: LyricAnimationTimingBudget = useMemo(() => {
    const snap = getPlaybackTimingSnapshot();
    const effTime = previewMode
      ? line.time
      : getInterpolatedSnapshotTimeSec(snap) - lyricsOffset;
    return computeSafeLyricAnimationBudget({
      lineTime: line.time,
      nextLineTime: nextLine?.time,
      effectivePlaybackTime: effTime,
      speedMultiplier: config.animationSpeed,
      wordCount: Math.max(1, wordsPlain.length),
      reducedMotion,
    });
  }, [
    lineKey,
    line.time,
    nextLine?.time,
    lyricsOffset,
    config.animationSpeed,
    wordsPlain.length,
    reducedMotion,
    previewMode,
    getPlaybackTimingSnapshot,
  ]);

  const stageLayerRef = useRef<HTMLDivElement | null>(null);
  const wordElsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const echoRefsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const splitSettleRef = useRef<HTMLSpanElement | null>(null);
  const splitFragmentsRef = useRef<HTMLDivElement | null>(null);
  const splitUpperRef = useRef<HTMLSpanElement | null>(null);
  const splitLowerRef = useRef<HTMLSpanElement | null>(null);
  const typewriterTextRef = useRef<HTMLSpanElement | null>(null);
  const spineFillRef = useRef<HTMLDivElement | null>(null);
  const tierElsRef = useRef<(HTMLSpanElement | null)[]>([]);

  const fontCss = getLyricFontCssFamily(config.fontFamily, styleId);
  const weight = getActiveFontSupportsWeight(
    config.fontFamily,
    styleId,
    config.fontWeight
  );
  const fontPx = computeAdaptiveFontPx(
    line.text,
    styleId,
    config,
    compactStage,
    isMobileViewport,
    previewMode
  );
  const textColor = resolveLyricTextColor(config, true);
  const { textShadow, containerClass } = getContrastBackingStyles(
    config,
    isMobileViewport || compactStage
  );

  const intensityMult =
    config.animationIntensity === 'low'
      ? 0.55
      : config.animationIntensity === 'high'
        ? 1.25
        : 1.0;
  const depthScale = Math.max(0, Math.min(1, config.perspectiveDepth / 100));

  const alignInfo = getTextAlignmentClasses(
    config.textAlign,
    lineIndex,
    styleId === 'cinematic-kinetic' ||
      styleId === 'editorial-motion' ||
      styleId === 'brutalist-type' ||
      styleId === 'cinematic-impact' ||
      styleId === 'kinetic-split'
  );

  const safeLineHeight = getSafeLyricLineHeight(
    config.fontFamily,
    styleId,
    config.lineSpacing
  );
  const activeWillChange = !reducedMotion && !paused;

  const commonTextStyle: React.CSSProperties = {
    fontFamily: fontCss,
    fontWeight: weight,
    fontSize: `${fontPx}px`,
    letterSpacing: `${config.letterSpacing}em`,
    lineHeight: safeLineHeight,
    color: textColor,
    textShadow,
  };

  // =========================================================================
  // ZERO-RENDER ISOLATED rAF CHOREOGRAPHY (stops cleanly on pause, snaps on seek)
  // =========================================================================
  useEffect(() => {
    const chars = Array.from(line.text);

    const applyFrame = (progress01: number, audioPulse: number) => {
      const p = Math.max(0, Math.min(1, progress01));
      const revealRatio = Math.max(
        0.2,
        Math.min(0.85, budget.revealDurationSec / Math.max(0.25, budget.totalDurationSec))
      );
      const revealP = Math.max(0, Math.min(1, p / revealRatio));

      if (styleId === 'cinematic-kinetic') {
        const el = stageLayerRef.current;
        if (el) {
          const pushScale = reducedMotion
            ? 1
            : 0.988 + p * 0.036 * intensityMult + audioPulse * 0.25;
          el.style.transform = `scale3d(${pushScale.toFixed(4)}, ${pushScale.toFixed(4)}, 1)`;
        }
        return;
      }

      if (styleId === 'spatial-typography') {
        const el = stageLayerRef.current;
        if (el && !reducedMotion) {
          const camYaw = Math.sin(p * Math.PI) * 2.2 * depthScale * intensityMult;
          const camScale = 0.99 + p * 0.025 + audioPulse * 0.22;
          el.style.transform = `rotateY(${camYaw.toFixed(2)}deg) scale3d(${camScale.toFixed(4)}, ${camScale.toFixed(4)}, 1)`;
        }
        wordElsRef.current.forEach((wEl, i) => {
          if (!wEl) return;
          if (reducedMotion) {
            wEl.style.transform = 'translate3d(0,0,0)';
            return;
          }
          const planeZ = ((i % 3) - 1) * 16 * depthScale;
          const breathY =
            Math.sin(p * Math.PI * 2 + i * 1.15) * 3.2 * intensityMult;
          const breathZ =
            planeZ + Math.cos(p * Math.PI * 1.5 + i * 0.9) * 6 * depthScale;
          wEl.style.transform = `translate3d(0, ${breathY.toFixed(2)}px, ${breathZ.toFixed(1)}px)`;
        });
        return;
      }

      if (styleId === 'dimension-echo') {
        const compactEcho = previewMode || compactStage;
        const stepY =
          (compactEcho ? 4.2 : isMobileViewport ? 6.0 : 8.5) *
          (0.45 + 0.55 * depthScale);
        const stepZ = (compactEcho ? 22 : 38) * (0.35 + 0.65 * depthScale);
        const scaleDrop = compactEcho ? 0.052 : 0.058;
        const baseOpacities = [0.64, 0.48, 0.34, 0.22];

        const el = stageLayerRef.current;
        if (el) {
          if (reducedMotion) {
            el.style.transform = 'scale3d(1, 1, 1)';
          } else {
            const camScale =
              0.985 + p * 0.042 * intensityMult + audioPulse * 0.22;
            const tiltX =
              Math.sin(p * Math.PI) * 3.4 * depthScale * intensityMult;
            const tiltY =
              Math.sin(p * Math.PI * 1.2 + lineIndex * 0.9) *
              2.4 *
              depthScale *
              intensityMult;
            el.style.transform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) scale3d(${camScale.toFixed(4)}, ${camScale.toFixed(4)}, 1)`;
          }
        }

        if (haloRef.current) {
          if (reducedMotion) {
            haloRef.current.style.opacity = '0.35';
            haloRef.current.style.transform = 'scale3d(1, 1, 1)';
          } else {
            const haloOp = Math.min(
              0.95,
              0.42 + Math.sin(p * Math.PI) * 0.22 + audioPulse * 2.2
            );
            const haloScale = 0.94 + p * 0.12 + audioPulse * 0.6;
            haloRef.current.style.opacity = haloOp.toFixed(3);
            haloRef.current.style.transform = `scale3d(${haloScale.toFixed(4)}, ${haloScale.toFixed(4)}, 1)`;
          }
        }

        const elapsedSec = p * budget.totalDurationSec;
        const emergeWindow = Math.min(
          0.55,
          Math.max(0.22, budget.totalDurationSec * 0.36)
        );
        for (let idx = 0; idx < 4; idx += 1) {
          const echoEl = echoRefsRef.current[idx];
          if (!echoEl) continue;
          const k = idx + 1;
          if (reducedMotion) {
            const yStatic = -(k * stepY);
            const zStatic = -(k * stepZ);
            const scStatic = 1 - k * scaleDrop;
            const opStatic = [0.52, 0.38, 0.25, 0.15][idx] ?? 0.15;
            echoEl.style.transform = `translate3d(0, ${yStatic.toFixed(2)}px, ${zStatic.toFixed(1)}px) scale3d(${scStatic.toFixed(4)}, ${scStatic.toFixed(4)}, 1)`;
            echoEl.style.opacity = opStatic.toFixed(3);
          } else {
            const stagger = idx * 0.14 * emergeWindow;
            const rawLocal = Math.max(
              0,
              Math.min(
                1,
                (elapsedSec - stagger) / Math.max(0.12, emergeWindow * 0.65)
              )
            );
            const emerge = 1 - Math.pow(1 - rawLocal, 3);
            const tunnelPush = p * 0.38 * intensityMult;
            const y = -(k * stepY) * emerge * (1 + tunnelPush * 0.25);
            const z =
              -(k * stepZ) * emerge * (1 + tunnelPush * 0.35 + audioPulse * 1.4);
            const sc = 1 - k * scaleDrop * emerge * (1 + tunnelPush * 0.15);
            const op =
              emerge *
              baseOpacities[idx] *
              (0.85 + 0.15 * Math.sin(p * Math.PI) + audioPulse * 1.1);
            echoEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, ${z.toFixed(1)}px) scale3d(${sc.toFixed(4)}, ${sc.toFixed(4)}, 1)`;
            echoEl.style.opacity = Math.min(0.85, op).toFixed(3);
          }
        }
        return;
      }

      if (styleId === 'holographic-3d') {
        const el = stageLayerRef.current;
        if (el) {
          if (reducedMotion || depthScale < 0.05) {
            el.style.transform = 'translate3d(0,0,0)';
          } else {
            const ry = Math.sin(p * Math.PI * 2) * 5.2 * depthScale * intensityMult;
            const rx = Math.cos(p * Math.PI) * 2.4 * depthScale * intensityMult;
            const sc = 1 + audioPulse * 0.28;
            el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale3d(${sc.toFixed(4)}, ${sc.toFixed(4)}, 1)`;
          }
        }
        return;
      }

      if (styleId === 'kinetic-split') {
        const el = stageLayerRef.current;
        const settleEl = splitSettleRef.current;
        const fragsEl = splitFragmentsRef.current;
        const upperEl = splitUpperRef.current;
        const lowerEl = splitLowerRef.current;

        const elapsedSec = p * budget.totalDurationSec;
        const entranceWindow = Math.max(0.08, budget.entranceSec);
        const assembled =
          reducedMotion ||
          budget.tier === 'very-short' ||
          elapsedSec >= entranceWindow * 0.98;

        if (settleEl && fragsEl) {
          if (assembled) {
            settleEl.style.opacity = '1';
            fragsEl.style.display = 'none';
            fragsEl.style.opacity = '0';
          } else {
            const dir = lineIndex % 2 === 0 ? 1 : -1;
            const spreadPx =
              (previewMode || compactStage ? 20 : 34) * intensityMult;
            const u = Math.max(0, Math.min(1, elapsedSec / entranceWindow));
            const eased = 1 - Math.pow(1 - u, 3);
            const offset = (1 - eased) * spreadPx * dir;
            const lift = (1 - eased) * 4 * intensityMult;
            const fragOp = (0.45 + 0.55 * eased).toFixed(3);

            settleEl.style.opacity = '0';
            fragsEl.style.display = 'block';
            fragsEl.style.opacity = '1';
            if (upperEl) {
              upperEl.style.transform = `translate3d(${(-offset).toFixed(2)}px, ${(-lift).toFixed(2)}px, 0)`;
              upperEl.style.opacity = fragOp;
            }
            if (lowerEl) {
              lowerEl.style.transform = `translate3d(${offset.toFixed(2)}px, ${lift.toFixed(2)}px, 0)`;
              lowerEl.style.opacity = fragOp;
            }
          }
        }

        if (el) {
          if (reducedMotion) {
            el.style.transform = 'scale3d(1, 1, 1)';
          } else {
            const lockScale =
              0.994 + p * 0.02 * intensityMult + audioPulse * 0.2;
            el.style.transform = `scale3d(${lockScale.toFixed(4)}, ${lockScale.toFixed(4)}, 1)`;
          }
        }
        return;
      }

      if (styleId === 'typewriter-cinema') {
        const txtEl = typewriterTextRef.current;
        const count = reducedMotion
          ? chars.length
          : Math.max(1, Math.min(chars.length, Math.ceil(chars.length * revealP)));
        if (txtEl) {
          txtEl.textContent = chars.slice(0, count).join('');
        }
        if (stageLayerRef.current) {
          if (!reducedMotion && config.typewriterJitter && revealP < 0.99) {
            const jx = Math.sin(count * 7.3) * 0.7;
            const jy = Math.cos(count * 5.1) * 0.6;
            stageLayerRef.current.style.transform = `translate3d(${jx.toFixed(2)}px, ${jy.toFixed(2)}px, 0)`;
          } else {
            stageLayerRef.current.style.transform = 'translate3d(0,0,0)';
          }
        }
        return;
      }

      if (styleId === 'retro-vhs') {
        const el = stageLayerRef.current;
        if (el && !reducedMotion) {
          const glide = Math.sin(p * Math.PI * 2) * 1.1 * intensityMult;
          el.style.transform = `translate3d(${glide.toFixed(2)}px, 0, 0)`;
        }
        return;
      }

      if (styleId === 'vertical-flow') {
        if (spineFillRef.current) {
          const pct = reducedMotion ? 100 : Math.max(18, Math.round(p * 100));
          spineFillRef.current.style.height = `${pct}%`;
        }
        const tierCount = Math.max(1, tierElsRef.current.filter(Boolean).length);
        tierElsRef.current.forEach((tEl, idx) => {
          if (!tEl) return;
          if (reducedMotion) {
            tEl.style.opacity = '1';
            return;
          }
          const threshold = (idx / tierCount) * 0.68;
          tEl.style.opacity = revealP >= threshold ? '1' : '0.52';
        });
      }
    };

    const previewStartPerf = typeof performance !== 'undefined' ? performance.now() : 0;
    const previewSpanMs = Math.round(
      2100 / Math.max(0.5, Math.min(1.8, config.animationSpeed))
    );

    const readProgressAndPulse = () => {
      if (previewMode) {
        const previewProgress = reducedMotion
          ? 1
          : paused
            ? 0.65
            : typeof performance !== 'undefined'
              ? Math.min(1, (performance.now() - previewStartPerf) / previewSpanMs)
              : previewElapsedRef?.current ?? 0.65;
        return {
          progress: previewProgress,
          audioPulse: 0,
        };
      }
      const snap = getPlaybackTimingSnapshot();
      const effTime = getInterpolatedSnapshotTimeSec(snap) - lyricsOffset;
      const elapsed = Math.max(0, effTime - line.time);
      const progress = elapsed / Math.max(0.25, budget.totalDurationSec);
      const bands = readAudioBands();
      const audioPulse = bands.live
        ? Math.min(0.1, bands.bass * 0.055 + bands.transient * 0.045)
        : 0;
      return { progress, audioPulse };
    };

    // Initial synchronous snap (critical for seek / paused resume / instant readability)
    const initSnap = readProgressAndPulse();
    applyFrame(initSnap.progress, initSnap.audioPulse);

    if (reducedMotion || paused) {
      return;
    }

    let rafId: number | null = null;
    const step = () => {
      const { progress, audioPulse } = readProgressAndPulse();
      applyFrame(progress, audioPulse);

      if (previewMode) {
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          rafId = null;
        }
        return;
      }
      const snap = getPlaybackTimingSnapshot();
      if (snap.isPlaying) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    const ensureLoopState = () => {
      const snap = getPlaybackTimingSnapshot();
      const shouldRun = previewMode ? !paused : snap.isPlaying;
      if (shouldRun && rafId === null) {
        rafId = requestAnimationFrame(step);
      } else if (!shouldRun && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      // Always snap cleanly to current snapshot on timing events (covers seek while paused!)
      const cur = readProgressAndPulse();
      applyFrame(cur.progress, cur.audioPulse);
    };

    const unsub = previewMode ? () => {} : subscribePlaybackTiming(ensureLoopState);
    ensureLoopState();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      unsub();
    };
  }, [
    lineKey,
    lineIndex,
    styleId,
    line.text,
    line.time,
    lyricsOffset,
    budget.totalDurationSec,
    budget.entranceSec,
    budget.revealDurationSec,
    budget.tier,
    reducedMotion,
    paused,
    previewMode,
    compactStage,
    isMobileViewport,
    previewElapsedRef,
    config.animationSpeed,
    intensityMult,
    depthScale,
    config.typewriterJitter,
    wordTokens.length,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    readAudioBands,
  ]);

  const quickExit =
    reducedMotion || budget.tier === 'very-short'
      ? {
          opacity: 0,
          position: 'absolute' as const,
          top: 0,
          left: 0,
          right: 0,
          pointerEvents: 'none' as const,
          transition: { duration: 0.03 },
        }
      : {
          opacity: 0,
          position: 'absolute' as const,
          top: 0,
          left: 0,
          right: 0,
          pointerEvents: 'none' as const,
          transition: { duration: budget.exitSec },
        };

  // =========================================================================
  // NEW STYLE 1: CINEMATIC KINETIC — Bold condensed hierarchy + camera push-in
  // =========================================================================
  if (styleId === 'cinematic-kinetic') {
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion
            ? false
            : { opacity: 0.2, y: 12 * intensityMult, scale: 0.96 }
        }
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 uppercase ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className={`flex flex-wrap items-baseline gap-x-[0.26em] gap-y-[0.12em] ${alignInfo.justifyClass}`}
          style={{
            ...commonTextStyle,
            transformOrigin: 'center center',
            willChange: activeWillChange ? 'transform' : undefined,
          }}
        >
          {wordTokens.map((tok, i) => (
            <motion.span
              key={`${lineKey}-ck-${i}`}
              initial={
                reducedMotion || budget.tier === 'very-short'
                  ? false
                  : { opacity: 0.15, y: 10 * intensityMult }
              }
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: budget.entranceSec,
                delay: i * budget.wordStaggerSec,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="inline-block px-[0.05em] py-[0.04em] break-words [overflow-wrap:anywhere]"
              style={{
                fontSize: tok.isKeyWord ? '1.16em' : '0.84em',
                color:
                  tok.isKeyWord && config.colorMode === 'adaptive'
                    ? 'rgb(var(--vybe-accent-text-rgb, var(--vybe-accent)))'
                    : undefined,
                opacity: tok.isKeyWord ? 1 : 0.9,
              }}
            >
              {tok.word}
            </motion.span>
          ))}
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // NEW STYLE 2: SPATIAL TYPOGRAPHY — Disciplined Z-depth planes + calm drift
  // =========================================================================
  if (styleId === 'spatial-typography') {
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion ? false : { opacity: 0.25, scale: 0.95 }
        }
        animate={{ opacity: 1, scale: 1 }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.22, 1, 0.36, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 text-center ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className="flex flex-wrap items-baseline justify-center gap-x-[0.34em] gap-y-[0.18em]"
          style={{
            ...commonTextStyle,
            perspective: `${Math.round(1150 - depthScale * 260)}px`,
            transformStyle: 'preserve-3d',
            willChange: activeWillChange ? 'transform' : undefined,
          }}
        >
          {wordTokens.map((tok, i) => {
            const isDeepPlane = !tok.isKeyWord && i % 3 === 1;
            return (
              <motion.span
                key={`${lineKey}-sp-${i}`}
                initial={
                  reducedMotion || budget.tier === 'very-short'
                    ? false
                    : { opacity: 0.2, y: 8 * intensityMult }
                }
                animate={{ opacity: isDeepPlane ? 0.84 : 1, y: 0 }}
                transition={{
                  duration: budget.entranceSec,
                  delay: i * budget.wordStaggerSec,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="inline-block break-words [overflow-wrap:anywhere]"
                style={{
                  fontSize: tok.isKeyWord ? '1.12em' : '0.94em',
                  color:
                    tok.isKeyWord && config.colorMode === 'adaptive'
                      ? 'rgb(var(--vybe-accent-text-rgb, var(--vybe-accent)))'
                      : undefined,
                }}
              >
                <span
                  ref={(el) => {
                    wordElsRef.current[i] = el;
                  }}
                  className="inline-block px-[0.04em] py-[0.04em]"
                  style={{ willChange: activeWillChange ? 'transform' : undefined }}
                >
                  {tok.word}
                </span>
              </motion.span>
            );
          })}
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 3. CINEMATIC IMPACT — Massive uppercase poster typography
  // =========================================================================
  if (styleId === 'cinematic-impact') {
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion
            ? false
            : { opacity: 0.22, scale: 1.12, y: 8 * intensityMult }
        }
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 uppercase ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <span
          className={`flex flex-wrap items-baseline gap-x-[0.26em] gap-y-[0.12em] ${alignInfo.justifyClass}`}
          style={commonTextStyle}
        >
          {wordTokens.map((tok, i) => (
            <motion.span
              key={`${lineKey}-ci-${i}`}
              initial={
                reducedMotion || budget.tier === 'very-short'
                  ? false
                  : { opacity: 0.2, y: 8 * intensityMult }
              }
              animate={{ opacity: tok.isKeyWord ? 1 : 0.9, y: 0 }}
              transition={{
                duration: budget.entranceSec,
                delay: i * budget.wordStaggerSec,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="inline-block px-[0.05em] py-[0.04em] break-words [overflow-wrap:anywhere]"
              style={{
                fontSize: tok.isKeyWord ? '1.14em' : '0.86em',
                color:
                  tok.isKeyWord && config.colorMode === 'adaptive'
                    ? 'rgb(var(--vybe-accent-text-rgb, var(--vybe-accent)))'
                    : undefined,
              }}
            >
              {tok.word}
            </motion.span>
          ))}
        </span>
      </motion.button>
    );
  }

  // =========================================================================
  // 4. DIMENSION ECHO — 4-plane 3D perspective tunnel + adaptive lighting
  // =========================================================================
  if (styleId === 'dimension-echo') {
    const echoPerspective = Math.round(980 - depthScale * 340);
    const strokePx = previewMode || compactStage ? 0.85 : 1.15;
    const echoLayers = [
      {
        idx: 3,
        color: 'transparent',
        stroke: `${strokePx}px rgba(var(--vybe-accent-text-rgb, var(--vybe-accent)), 0.28)`,
      },
      {
        idx: 2,
        color: 'rgba(var(--vybe-primary), 0.14)',
        stroke: `${strokePx}px rgba(255, 255, 255, 0.32)`,
      },
      {
        idx: 1,
        color: 'rgba(var(--vybe-accent-text-rgb, var(--vybe-accent)), 0.24)',
        stroke: `${strokePx}px rgba(var(--vybe-accent-text-rgb, var(--vybe-accent)), 0.50)`,
      },
      {
        idx: 0,
        color: 'rgba(var(--vybe-accent-text-rgb, var(--vybe-accent)), 0.40)',
        stroke: `${strokePx}px rgba(var(--vybe-accent-text-rgb, var(--vybe-accent)), 0.68)`,
      },
    ];

    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={reducedMotion ? false : { opacity: 0.72, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{
          opacity: 0,
          position: 'absolute' as const,
          top: 0,
          left: 0,
          right: 0,
          pointerEvents: 'none' as const,
          transition: { duration: Math.min(0.08, budget.exitSec || 0.06) },
        }}
        transition={{
          duration: Math.min(0.16, budget.entranceSec || 0.12),
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 pt-4 pb-2 sm:pt-6 sm:pb-3 cursor-pointer focus-visible:outline-none bg-transparent border-0 text-center ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className="relative inline-block max-w-full"
          style={{
            perspective: `${echoPerspective}px`,
            transformStyle: 'preserve-3d',
            transformOrigin: 'center center',
            willChange: activeWillChange ? 'transform' : undefined,
          }}
        >
          {/* Subtle atmospheric radial stage lighting behind the tunnel */}
          <div
            ref={haloRef}
            aria-hidden="true"
            className="pointer-events-none select-none absolute -inset-x-6 -inset-y-3 rounded-full"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(var(--vybe-glow), 0.26) 0%, rgba(var(--vybe-primary), 0.11) 46%, transparent 74%)',
              opacity: 0.42,
              willChange: activeWillChange ? 'transform, opacity' : undefined,
            }}
          />

          {/* 4 receding 3D perspective silhouette planes */}
          {echoLayers.map((layer) => (
            <span
              key={`${lineKey}-de-${layer.idx}`}
              aria-hidden="true"
              ref={(el) => {
                echoRefsRef.current[layer.idx] = el;
              }}
              className="pointer-events-none select-none absolute inset-0 px-4 py-2 block max-w-full break-words [overflow-wrap:anywhere]"
              style={{
                ...commonTextStyle,
                color: layer.color,
                WebkitTextStroke: layer.stroke,
                textShadow: 'none',
                opacity: 0,
                transformOrigin: 'center center',
                willChange: activeWillChange ? 'transform, opacity' : undefined,
              }}
            >
              {line.text}
            </span>
          ))}

          {/* Sharp foreground active lyric */}
          <span
            className="relative z-10 block max-w-full px-4 py-2 break-words [overflow-wrap:anywhere]"
            style={{
              ...commonTextStyle,
              transform: 'translate3d(0, 0, 26px)',
            }}
          >
            {line.text}
          </span>
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 5. EDITORIAL MOTION — High-contrast serif + italic contrast (GPU-composited)
  // =========================================================================
  if (styleId === 'editorial-motion') {
    const isRight = alignInfo.textAlignCss === 'right';
    const isLeft = alignInfo.textAlignCss === 'left';
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion || budget.tier === 'very-short'
            ? false
            : {
                opacity: 0.15,
                y: 12 * intensityMult,
                scale: 0.97,
              }
        }
        animate={{
          opacity: 1,
          y: 0,
          scale: 1,
        }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.22, 1, 0.36, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 flex flex-col ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          className={`flex items-stretch gap-3 sm:gap-4 max-w-full ${
            isRight ? 'flex-row-reverse' : 'flex-row'
          }`}
        >
          {(isLeft || isRight) && (
            <span
              aria-hidden="true"
              className="w-[2px] rounded-full shrink-0 my-1"
              style={{
                background:
                  'linear-gradient(180deg, rgba(var(--vybe-accent-text-rgb),0.95), rgba(255,255,255,0.18))',
              }}
            />
          )}
          <span
            className={`flex flex-wrap items-baseline gap-x-[0.28em] gap-y-[0.14em] ${alignInfo.justifyClass}`}
            style={commonTextStyle}
          >
            {wordsPlain.map((w, i) => {
              const isHero = keyRoles[i];
              return (
                <span
                  key={`${lineKey}-ed-${i}`}
                  className="inline-block px-[0.08em] py-[0.05em] break-words [overflow-wrap:anywhere]"
                  style={{
                    fontStyle: isHero ? 'italic' : 'normal',
                    fontWeight: isHero ? 700 : 500,
                    fontSize: isHero ? '1.18em' : '0.84em',
                    opacity: isHero ? 1 : 0.88,
                  }}
                >
                  {w}
                </span>
              );
            })}
          </span>
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 6. HOLOGRAPHIC 3D (FIXED) — Solid crisp readable foreground + prism rim + safe 2D fallback
  // =========================================================================
  if (styleId === 'holographic-3d') {
    const prismShadow =
      '-1.5px 0 0 rgba(56, 189, 248, 0.45), 1.5px 0 0 rgba(217, 70, 239, 0.42)';
    const combinedHoloShadow =
      textShadow && textShadow !== 'none'
        ? `${prismShadow}, ${textShadow}`
        : prismShadow;
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={reducedMotion ? false : { opacity: 0.3, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.22, 1, 0.36, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 text-center ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className="inline-block max-w-full px-3 py-2"
          style={{
            backfaceVisibility: 'visible',
            WebkitBackfaceVisibility: 'visible',
            transformOrigin: 'center center',
            willChange: activeWillChange ? 'transform' : undefined,
          }}
        >
          <span
            className="inline-block max-w-full break-words [overflow-wrap:anywhere]"
            style={{
              ...commonTextStyle,
              color: textColor,
              WebkitTextStroke: '0.6px rgba(255, 255, 255, 0.35)',
              textShadow: combinedHoloShadow,
            }}
          >
            {line.text}
          </span>
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 7. BRUTALIST TYPE — Stark asymmetric heavyweight blocks + fast snap cut
  // =========================================================================
  if (styleId === 'brutalist-type') {
    const isRight = alignInfo.textAlignCss === 'right';
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion || budget.tier === 'very-short'
            ? false
            : {
                opacity: 0.25,
                x: (isRight ? 18 : -18) * intensityMult,
              }
        }
        animate={{ opacity: 1, x: 0 }}
        exit={quickExit}
        transition={{
          duration: Math.min(0.18, budget.entranceSec),
          ease: [0.12, 0.95, 0.2, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 uppercase flex flex-col ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <span
          className={`flex flex-wrap items-baseline gap-x-[0.24em] gap-y-[0.14em] ${alignInfo.justifyClass}`}
          style={commonTextStyle}
        >
          {wordsPlain.map((w, i) => {
            const isBlock = keyRoles[i];
            return (
              <span
                key={`${lineKey}-br-${i}`}
                className={`inline-block px-[0.05em] py-[0.06em] break-words [overflow-wrap:anywhere] ${
                  isBlock
                    ? 'border-b-[3px] border-current pb-[0.04em]'
                    : 'opacity-88'
                }`}
                style={{
                  fontSize: isBlock ? '1.14em' : '0.82em',
                  fontWeight: isBlock ? 800 : 700,
                }}
              >
                {w}
              </span>
            );
          })}
        </span>
      </motion.button>
    );
  }

  // =========================================================================
  // 8. KINETIC SPLIT — Dual-phase split entrance settling to 1 sharp layer
  // =========================================================================
  if (styleId === 'kinetic-split') {
    const isShort = budget.tier === 'very-short';
    const instantSettle = reducedMotion || isShort;

    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={reducedMotion ? false : { opacity: 0.55 }}
        animate={{ opacity: 1 }}
        exit={{
          opacity: 0,
          position: 'absolute' as const,
          top: 0,
          left: 0,
          right: 0,
          pointerEvents: 'none' as const,
          transition: { duration: Math.min(0.08, budget.exitSec || 0.06) },
        }}
        transition={{ duration: Math.min(0.12, budget.entranceSec || 0.1) }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 uppercase flex flex-col ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className="relative inline-block max-w-full"
          style={{
            transformOrigin: 'center center',
            willChange: activeWillChange ? 'transform' : undefined,
          }}
        >
          {/* Single crisp settled text layer (always owns layout; visible the instant entrance completes) */}
          <span
            ref={splitSettleRef}
            className="relative block max-w-full px-4 py-2 break-words [overflow-wrap:anywhere]"
            style={{
              ...commonTextStyle,
              textAlign: alignInfo.textAlignCss,
              opacity: instantSettle ? 1 : 0,
            }}
          >
            {line.text}
          </span>

          {/* Transitional 2-half geometric split overlay (hidden via display:none immediately upon assembly) */}
          {!instantSettle && (
            <div
              ref={splitFragmentsRef}
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0"
              style={{ display: 'block', opacity: 0 }}
            >
              <div
                className="absolute inset-0"
                style={{ clipPath: 'inset(-30% -999px 50% -999px)' }}
              >
                <span
                  ref={splitUpperRef}
                  className="block max-w-full px-4 py-2 break-words [overflow-wrap:anywhere]"
                  style={{
                    ...commonTextStyle,
                    textAlign: alignInfo.textAlignCss,
                    willChange: activeWillChange ? 'transform, opacity' : undefined,
                  }}
                >
                  {line.text}
                </span>
              </div>
              <div
                className="absolute inset-0"
                style={{ clipPath: 'inset(50% -999px -30% -999px)' }}
              >
                <span
                  ref={splitLowerRef}
                  className="block max-w-full px-4 py-2 break-words [overflow-wrap:anywhere]"
                  style={{
                    ...commonTextStyle,
                    textAlign: alignInfo.textAlignCss,
                    willChange: activeWillChange ? 'transform, opacity' : undefined,
                  }}
                >
                  {line.text}
                </span>
              </div>
            </div>
          )}
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 9. RETRO VHS — Controlled RGB chromatic split + calm scanline glaze
  // =========================================================================
  if (styleId === 'retro-vhs') {
    const splitStrength = Math.max(
      0,
      Math.min(1, (config.chromaticSplit ?? 60) / 100)
    );
    const splitPx = reducedMotion
      ? 0
      : Number(
          ((previewMode || compactStage ? 1.5 : 2.3) * splitStrength).toFixed(2)
        );
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={
          reducedMotion || budget.tier === 'very-short'
            ? false
            : { opacity: 0.25, x: -8 * intensityMult }
        }
        animate={{ opacity: 1, x: 0 }}
        exit={quickExit}
        transition={{
          duration: budget.entranceSec,
          ease: [0.22, 1, 0.36, 1],
        }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 flex flex-col ${alignInfo.alignClass} ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className="relative inline-block max-w-full px-3 py-1.5"
          style={{ willChange: activeWillChange ? 'transform' : undefined }}
        >
          {splitPx > 0.1 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 px-3 py-1.5 block max-w-full break-words [overflow-wrap:anywhere]"
              style={{
                ...commonTextStyle,
                color: 'rgba(56, 189, 248, 0.42)',
                textShadow: 'none',
                transform: `translate3d(${-splitPx}px, 0, 0)`,
              }}
            >
              {line.text}
            </span>
          )}
          {splitPx > 0.1 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 px-3 py-1.5 block max-w-full break-words [overflow-wrap:anywhere]"
              style={{
                ...commonTextStyle,
                color: 'rgba(244, 63, 94, 0.38)',
                textShadow: 'none',
                transform: `translate3d(${splitPx}px, 0, 0)`,
              }}
            >
              {line.text}
            </span>
          )}
          <span
            className="relative block max-w-full break-words [overflow-wrap:anywhere]"
            style={commonTextStyle}
          >
            {line.text}
          </span>
          {!reducedMotion && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 vybe-vhs-scanlines opacity-30 mix-blend-overlay"
            />
          )}
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 10. TYPEWRITER CINEMA — Zero-render DOM typing synced to safe reveal window
  // =========================================================================
  if (styleId === 'typewriter-cinema') {
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={reducedMotion ? false : { opacity: 0.35 }}
        animate={{ opacity: 1 }}
        exit={quickExit}
        transition={{ duration: Math.min(0.16, budget.entranceSec) }}
        className={`relative w-full max-w-full px-2 sm:px-4 py-1.5 cursor-pointer focus-visible:outline-none border-0 flex flex-col ${alignInfo.alignClass}`}
        style={{ willChange: activeWillChange ? 'opacity' : undefined }}
      >
        <div
          ref={stageLayerRef}
          className={`relative max-w-full px-4 py-3 sm:px-6 sm:py-4 ${
            config.contrastTreatment === 'scrim'
              ? 'bg-black/42 backdrop-blur-md rounded-xl'
              : ''
          }`}
          style={{ willChange: activeWillChange ? 'transform' : undefined }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t border-l border-white/35"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b border-r border-white/35"
          />
          <span
            className="block max-w-full break-words [overflow-wrap:anywhere]"
            style={commonTextStyle}
          >
            <span ref={typewriterTextRef}>{line.text}</span>
            {!reducedMotion && (
              <span
                aria-hidden="true"
                className="inline-block w-[0.55ch] h-[0.92em] align-[-0.1em] ml-1 bg-current vybe-typewriter-caret"
              />
            )}
          </span>
        </div>
      </motion.button>
    );
  }

  // =========================================================================
  // 11. WORD EXPLOSION — Fast directional word assembly inside safe bounds
  // =========================================================================
  if (styleId === 'word-explosion') {
    const spreadPx = (previewMode || compactStage ? 26 : 48) * intensityMult;
    return (
      <motion.button
        type="button"
        onClick={onActivate}
        initial={reducedMotion ? false : { opacity: 0.25 }}
        animate={{ opacity: 1 }}
        exit={quickExit}
        transition={{ duration: budget.entranceSec }}
        className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 text-center ${containerClass}`}
        style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
      >
        <span
          className="flex flex-wrap items-center justify-center gap-x-[0.28em] gap-y-[0.16em]"
          style={commonTextStyle}
        >
          {wordTokens.map((tok, i) => {
            const angle = i * 2.39996 + (lineIndex % 5);
            const initX = Math.round(Math.cos(angle) * spreadPx);
            const initY = Math.round(Math.sin(angle) * (spreadPx * 0.6));
            const initRot = Math.round(Math.sin(angle) * 10 * intensityMult);
            return (
              <motion.span
                key={`${lineKey}-we-${i}`}
                initial={
                  reducedMotion || budget.tier === 'very-short'
                    ? false
                    : {
                        opacity: 0.15,
                        x: initX,
                        y: initY,
                        rotate: initRot,
                        scale: 0.82,
                      }
                }
                animate={{
                  opacity: 1,
                  x: 0,
                  y: 0,
                  rotate: 0,
                  scale: tok.isKeyWord ? 1.06 : 1,
                }}
                transition={{
                  duration: budget.entranceSec,
                  delay: i * budget.wordStaggerSec,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="inline-block px-[0.05em] py-[0.04em] break-words [overflow-wrap:anywhere]"
              >
                {tok.word}
              </motion.span>
            );
          })}
        </span>
      </motion.button>
    );
  }

  // =========================================================================
  // 12. VERTICAL FLOW — Vertical architectural word cascade along timeline spine
  // =========================================================================
  const verticalTiers: string[][] = [];
  const stepSize = wordsPlain.length > 6 ? 2 : 1;
  for (let i = 0; i < wordsPlain.length; i += stepSize) {
    verticalTiers.push(wordsPlain.slice(i, i + stepSize));
  }
  const verticalFontPx = Math.max(
    previewMode ? 12 : 17,
    Math.round(fontPx * (verticalTiers.length > 4 ? 0.78 : 0.9))
  );

  return (
    <motion.button
      type="button"
      onClick={onActivate}
      initial={
        reducedMotion || budget.tier === 'very-short'
          ? false
          : { opacity: 0.25, y: 12 * intensityMult }
      }
      animate={{ opacity: 1, y: 0 }}
      exit={quickExit}
      transition={{
        duration: budget.entranceSec,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`relative w-full max-w-full px-3 sm:px-5 py-2 cursor-pointer focus-visible:outline-none bg-transparent border-0 flex items-center justify-center ${containerClass}`}
      style={{ willChange: activeWillChange ? 'transform, opacity' : undefined }}
    >
      <div className="relative inline-flex items-stretch gap-3 sm:gap-4 max-w-full">
        <div
          aria-hidden="true"
          className="relative w-[2px] rounded-full bg-white/15 overflow-hidden shrink-0 my-1"
        >
          <div
            ref={spineFillRef}
            className="w-full rounded-full"
            style={{
              height: '24%',
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.95), rgb(var(--vybe-accent-text-rgb)))',
              boxShadow: '0 0 10px rgba(var(--vybe-glow), 0.7)',
            }}
          />
        </div>

        <div
          className="flex flex-col items-start gap-y-[0.16em] pr-3 py-1.5 text-left uppercase"
          style={{
            ...commonTextStyle,
            fontSize: `${verticalFontPx}px`,
            lineHeight: Math.max(1.18, safeLineHeight),
          }}
        >
          {verticalTiers.map((tierWords, tierIdx) => (
            <span
              key={`${lineKey}-vf-${tierIdx}`}
              ref={(el) => {
                tierElsRef.current[tierIdx] = el;
              }}
              className="block max-w-full break-words [overflow-wrap:anywhere] transition-opacity duration-150"
              style={{
                opacity: reducedMotion || tierIdx === 0 ? 1 : 0.58,
                transform: tierIdx % 2 === 1 ? 'translate3d(6px, 0, 0)' : undefined,
              }}
            >
              {tierWords.join(' ')}
            </span>
          ))}
        </div>
      </div>
    </motion.button>
  );
});

export const KineticLyricsStage = memo(function KineticLyricsStage({
  trackId,
  styleId,
  lines,
  activeIndex,
  lyricsOffset,
  config,
  reducedMotion,
  compactStage = false,
  isMobileViewport = false,
  seek,
  previewMode = false,
  previewElapsedRef,
  paused = false,
}: KineticLyricsStageProps) {
  if (!lines || lines.length === 0) return null;

  const anchor = activeIndex >= 0 ? activeIndex : 0;
  const activeLine = lines[anchor];
  const nextLine = anchor + 1 < lines.length ? lines[anchor + 1] : null;
  if (!activeLine) return null;

  const posClass =
    config.textPosition === 'upper'
      ? 'justify-start pt-[6%]'
      : config.textPosition === 'lower'
        ? 'justify-end pb-[8%]'
        : 'justify-center';

  const alignInfo = getTextAlignmentClasses(
    config.textAlign,
    anchor,
    styleId === 'cinematic-kinetic' ||
      styleId === 'editorial-motion' ||
      styleId === 'brutalist-type' ||
      styleId === 'cinematic-impact' ||
      styleId === 'kinetic-split'
  );

  const stagePerspective =
    config.perspectiveDepth > 0
      ? Math.round(1350 - config.perspectiveDepth * 4.2)
      : undefined;

  const lineKey = `${trackId}-${styleId}-${anchor}`;

  // SINGLE-LINE ONLY: No previous or next lines rendered or space reserved!
  // NO mode="wait": Incoming line mounts immediately, never blocked by outgoing exit!
  return (
    <div
      data-testid={`kinetic-lyrics-stage-${styleId}`}
      data-lyrics-style={styleId}
      data-single-line="true"
      className={`relative w-full h-full flex flex-col items-center ${posClass} select-none ${
        previewMode
          ? 'overflow-hidden px-3 py-2.5'
          : 'overflow-x-clip overflow-y-visible px-4 sm:px-8 py-2'
      }`}
      style={{
        perspective: stagePerspective ? `${stagePerspective}px` : undefined,
      }}
    >
      <div
        className={`relative w-full ${
          previewMode
            ? 'max-w-full'
            : compactStage
              ? 'max-w-xl'
              : 'max-w-[min(56rem,calc(100vw-44px))] min-[1200px]:max-w-[min(56rem,60vw)]'
        } flex flex-col ${alignInfo.alignClass}`}
      >
        <AnimatePresence initial={false}>
          <ActiveKineticLine
            key={lineKey}
            lineKey={lineKey}
            styleId={styleId}
            line={activeLine}
            nextLine={nextLine}
            lineIndex={anchor}
            lyricsOffset={lyricsOffset}
            config={config}
            reducedMotion={reducedMotion}
            compactStage={compactStage}
            isMobileViewport={isMobileViewport}
            previewMode={previewMode}
            previewElapsedRef={previewElapsedRef}
            paused={paused}
            onActivate={() => seek(Math.max(0, activeLine.time + lyricsOffset))}
          />
        </AnimatePresence>
      </div>
    </div>
  );
});

export function KineticStyleAnimatedPreview({
  styleId,
  config,
  sampleLinesText,
  reducedMotion,
  compact = false,
}: {
  styleId: KineticLyricStylePreset;
  config: LyricStyleCustomization;
  sampleLinesText: string[];
  reducedMotion: boolean;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [step, setStep] = useState(0);

  const sampleLines: LyricLine[] = useMemo(
    () =>
      sampleLinesText.map((text, idx) => ({
        time: idx * 2.1,
        text,
      })),
    [sampleLinesText]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '80px', threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || !isVisible) {
      return;
    }
    const lineMs = Math.round(
      2100 / Math.max(0.5, Math.min(1.8, config.animationSpeed))
    );
    const nextTimer = window.setTimeout(() => {
      setStep((s) => (s + 1) % sampleLines.length);
    }, lineMs);

    return () => {
      window.clearTimeout(nextTimer);
    };
  }, [step, reducedMotion, isVisible, config.animationSpeed, sampleLines.length]);

  return (
    <div
      ref={containerRef}
      data-testid={`lyric-preview-${styleId}`}
      className={`relative w-full overflow-hidden rounded-xl border border-white/10 flex items-center justify-center select-none ${
        compact ? 'min-h-[128px] h-32' : 'h-44 sm:h-48'
      }`}
      style={{
        background:
          'radial-gradient(circle at 30% 35%, rgba(var(--vybe-primary), 0.28) 0%, transparent 56%), radial-gradient(circle at 75% 75%, rgba(var(--vybe-glow), 0.22) 0%, transparent 60%), #090B14',
      }}
    >
      <KineticLyricsStage
        trackId={`preview-${styleId}`}
        styleId={styleId}
        lines={sampleLines}
        activeIndex={step}
        lyricsOffset={0}
        config={config}
        reducedMotion={reducedMotion}
        compactStage={compact}
        previewMode
        paused={!isVisible}
        seek={(sec) => {
          const idx = Math.round(sec / 2.1);
          if (idx >= 0 && idx < sampleLines.length) setStep(idx);
        }}
      />
    </div>
  );
}
