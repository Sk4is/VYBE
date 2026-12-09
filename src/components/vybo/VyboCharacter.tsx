import { motion } from 'motion/react';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  clampNumber,
  computeMouseGazeTarget,
  computeSearchingKinematics,
  easeInOutCubic,
  GazeTarget,
  interpolateRgbColor,
  NEUTRAL_GAZE_TARGET,
  resolveTargetEmotionRgb,
} from '../../services/vyboExpressionEngine';
import { RGBTuple, VyboExpression } from '../../types/music';

const DEFAULT_EYE_RGB: RGBTuple = [214, 226, 255];

/**
 * Generates an identical-topology 4-cubic-bezier closed contour (M C C C C Z)
 * so Framer Motion morphs eye silhouettes fluidly without clip-path boxes.
 */
function buildDigitalEyePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  opts?: {
    outerTopDroop?: number;
    innerTopLift?: number;
    isLeft?: boolean;
  }
): string {
  const kx = rx * 0.78;
  const ky = ry * 0.72;
  const droop = opts?.outerTopDroop ?? 0;
  const lift = opts?.innerTopLift ?? 0;
  const isLeft = opts?.isLeft ?? true;

  // Outer vs inner horizontal sides relative to nose bridge (center of SVG)
  const leftSideDrop = isLeft ? droop : -lift;
  const rightSideDrop = isLeft ? -lift : droop;

  const topX = cx + (isLeft ? 1.2 : -1.2) * (droop > 0 ? 0.65 : 0);
  const topY = cy - ry + (droop - lift) * 0.35;

  const rightX = cx + rx;
  const rightY = cy + rightSideDrop * 0.45;

  const botX = cx;
  const botY = cy + ry;

  const leftX = cx - rx;
  const leftY = cy + leftSideDrop * 0.45;

  const f = (n: number) => n.toFixed(2);

  return [
    `M ${f(topX)} ${f(topY)}`,
    `C ${f(topX + kx)} ${f(topY + rightSideDrop * 0.3)}, ${f(rightX)} ${f(rightY - ky + rightSideDrop * 0.3)}, ${f(rightX)} ${f(rightY)}`,
    `C ${f(rightX)} ${f(rightY + ky)}, ${f(botX + kx)} ${f(botY)}, ${f(botX)} ${f(botY)}`,
    `C ${f(botX - kx)} ${f(botY)}, ${f(leftX)} ${f(leftY + ky)}, ${f(leftX)} ${f(leftY)}`,
    `C ${f(leftX)} ${f(leftY - ky + leftSideDrop * 0.3)}, ${f(topX - kx)} ${f(topY + leftSideDrop * 0.3)}, ${f(topX)} ${f(topY)}`,
    'Z',
  ].join(' ');
}

function getEyeContoursForExpression(expression: VyboExpression): {
  left: string;
  right: string;
} {
  switch (expression) {
    case 'listening':
      return {
        left: buildDigitalEyePath(32, 24, 13.0, 17.4),
        right: buildDigitalEyePath(88, 24, 13.0, 17.4),
      };
    case 'worried':
      return {
        left: buildDigitalEyePath(32, 25.5, 11.8, 13.8, {
          outerTopDroop: 4.8,
          innerTopLift: 1.4,
          isLeft: true,
        }),
        right: buildDigitalEyePath(88, 25.5, 11.8, 13.8, {
          outerTopDroop: 4.8,
          innerTopLift: 1.4,
          isLeft: false,
        }),
      };
    case 'confused':
      return {
        left: buildDigitalEyePath(32, 26, 11.4, 10.8),
        right: buildDigitalEyePath(88, 22.8, 12.8, 17.2),
      };
    case 'processing':
      return {
        left: buildDigitalEyePath(32, 24, 12.0, 14.8),
        right: buildDigitalEyePath(88, 24, 12.0, 14.8),
      };
    case 'idle':
    default:
      return {
        left: buildDigitalEyePath(32, 24, 12.0, 16.0),
        right: buildDigitalEyePath(88, 24, 12.0, 16.0),
      };
  }
}

/**
 * Smoothly interpolates RGB emotional colors over ~420ms via rAF so states never flash.
 */
function useSmoothEmotionColor(
  expression: VyboExpression,
  idleColorRgb: RGBTuple,
  reducedMotion: boolean
): RGBTuple {
  const targetRgb = useMemo(
    () => resolveTargetEmotionRgb(expression, idleColorRgb),
    [expression, idleColorRgb]
  );

  const [displayRgb, setDisplayRgb] = useState<RGBTuple>(targetRgb);
  const currentRef = useRef<RGBTuple>(targetRgb);

  useEffect(() => {
    const start = currentRef.current;
    if (
      start[0] === targetRgb[0] &&
      start[1] === targetRgb[1] &&
      start[2] === targetRgb[2]
    ) {
      return;
    }

    if (reducedMotion) {
      currentRef.current = targetRgb;
      setDisplayRgb(targetRgb);
      return;
    }

    let rafId: number | null = null;
    const durationMs = 420;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = easeInOutCubic(progress);
      const next = interpolateRgbColor(start, targetRgb, eased);
      currentRef.current = next;
      setDisplayRgb(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [targetRgb[0], targetRgb[1], targetRgb[2], reducedMotion]);

  return displayRgb;
}

interface VyboEyesPairProps {
  expression: VyboExpression;
  idleColorRgb?: RGBTuple;
  micLevel?: number;
  isSpeaking?: boolean;
  speakingPulse?: number;
  reducedMotion?: boolean;
  compact?: boolean;
  mouseTrackingEnabled?: boolean;
  faceAnchorRef?: React.RefObject<HTMLDivElement | null>;
  onGazeFrame?: (headTiltDeg: number, headPitchY: number) => void;
}

export function VyboEyesPair({
  expression,
  idleColorRgb = DEFAULT_EYE_RGB,
  micLevel = 0,
  isSpeaking = false,
  speakingPulse = 0,
  reducedMotion = false,
  compact = false,
  mouseTrackingEnabled = false,
  faceAnchorRef,
  onGazeFrame,
}: VyboEyesPairProps) {
  const uid = useId().replace(/:/g, '');
  const glowFilterId = `vybo-glow-${uid}`;
  const eyeGradId = `vybo-grad-${uid}`;
  const haloGradId = `vybo-halo-${uid}`;

  const [blinking, setBlinking] = useState(false);

  const smoothRgb = useSmoothEmotionColor(
    expression,
    idleColorRgb,
    reducedMotion
  );
  const rgbStr = `${smoothRgb[0]}, ${smoothRgb[1]}, ${smoothRgb[2]}`;

  // Refs for direct 60fps SVG rAF gaze & searching updates (zero React re-renders)
  const leftGazeGroupRef = useRef<SVGGElement | null>(null);
  const rightGazeGroupRef = useRef<SVGGElement | null>(null);
  const leftPupilGroupRef = useRef<SVGGElement | null>(null);
  const rightPupilGroupRef = useRef<SVGGElement | null>(null);
  const leftHaloGroupRef = useRef<SVGGElement | null>(null);
  const rightHaloGroupRef = useRef<SVGGElement | null>(null);
  const searchBeamRef = useRef<SVGGElement | null>(null);
  const targetGazeRef = useRef<GazeTarget>(NEUTRAL_GAZE_TARGET);
  const onGazeFrameRef = useRef(onGazeFrame);
  onGazeFrameRef.current = onGazeFrame;

  // Natural periodic blink in non-crescent states without blocking tracking
  useEffect(() => {
    if (reducedMotion || expression === 'success') {
      setBlinking(false);
      return;
    }

    let timeoutId: number | null = null;
    let unblinkId: number | null = null;

    const scheduleBlink = () => {
      const base = expression === 'processing' ? 3600 : 2800;
      const delay = base + Math.random() * 2600;
      timeoutId = window.setTimeout(() => {
        setBlinking(true);
        unblinkId = window.setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 125);
      }, delay);
    };

    scheduleBlink();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (unblinkId !== null) window.clearTimeout(unblinkId);
    };
  }, [expression, reducedMotion]);

  // Unified gaze tracking (idle desktop mouse + touch autonomous wander + searching scan)
  useEffect(() => {
    if (compact) return;

    const resetDomGazeImmediate = () => {
      const resetAttr = (el: SVGGElement | null) => {
        if (el) el.setAttribute('transform', 'translate(0 0)');
      };
      resetAttr(leftGazeGroupRef.current);
      resetAttr(rightGazeGroupRef.current);
      resetAttr(leftPupilGroupRef.current);
      resetAttr(rightPupilGroupRef.current);
      resetAttr(leftHaloGroupRef.current);
      resetAttr(rightHaloGroupRef.current);
      if (searchBeamRef.current) searchBeamRef.current.setAttribute('opacity', '0');
      onGazeFrameRef.current?.(0, 0);
    };

    if (reducedMotion) {
      targetGazeRef.current = NEUTRAL_GAZE_TARGET;
      resetDomGazeImmediate();
      return;
    }

    const isCoarsePointer =
      typeof window !== 'undefined' &&
      Boolean(
        window.matchMedia?.('(hover: none), (pointer: coarse)').matches
      );

    let lastMouseMovedAt = 0;

    const handlePointerMove = (ev: PointerEvent) => {
      if (
        !mouseTrackingEnabled ||
        expression !== 'idle' ||
        ev.pointerType === 'touch'
      ) {
        return;
      }
      const rect = faceAnchorRef?.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;

      lastMouseMovedAt = performance.now();
      const faceCx = rect.left + rect.width / 2;
      const faceCy = rect.top + rect.height / 2;
      targetGazeRef.current = computeMouseGazeTarget(
        ev.clientX,
        ev.clientY,
        faceCx,
        faceCy
      );
    };

    const handlePointerLeave = () => {
      targetGazeRef.current = NEUTRAL_GAZE_TARGET;
    };

    if (mouseTrackingEnabled && expression === 'idle') {
      window.addEventListener('pointermove', handlePointerMove, {
        passive: true,
      });
      document.documentElement.addEventListener(
        'pointerleave',
        handlePointerLeave,
        { passive: true }
      );
      window.addEventListener('blur', handlePointerLeave);
    } else {
      targetGazeRef.current = NEUTRAL_GAZE_TARGET;
    }

    // Touch-device subtle autonomous curiosity glances (idle only)
    let mobileTimer: number | null = null;
    const scheduleAutonomousGlance = () => {
      const delay = 2600 + Math.random() * 2400;
      mobileTimer = window.setTimeout(() => {
        if (
          mouseTrackingEnabled &&
          expression === 'idle' &&
          (isCoarsePointer || performance.now() - lastMouseMovedAt > 9000)
        ) {
          const returnCenter = Math.random() < 0.38;
          if (returnCenter) {
            targetGazeRef.current = NEUTRAL_GAZE_TARGET;
          } else {
            const gx = (Math.random() - 0.5) * 4.4;
            const gy = (Math.random() - 0.5) * 2.4;
            targetGazeRef.current = {
              eyeOffsetX: clampNumber(gx, -2.5, 2.5),
              eyeOffsetY: clampNumber(gy, -1.5, 1.5),
              pupilOffsetX: clampNumber(gx * 0.45, -1.2, 1.2),
              pupilOffsetY: clampNumber(gy * 0.45, -0.8, 0.8),
              headTiltDeg: clampNumber(gx * 0.45, -1.2, 1.2),
              headPitchY: clampNumber(gy * 0.35, -0.9, 0.9),
            };
          }
        }
        scheduleAutonomousGlance();
      }, delay);
    };

    if (mouseTrackingEnabled && expression === 'idle') {
      scheduleAutonomousGlance();
    }

    // Spring-interpolated state across frames
    const cur = {
      lx: 0,
      rx: 0,
      ly: 0,
      px: 0,
      py: 0,
      sy: 1,
      tilt: 0,
      pitchY: 0,
    };
    const vel = { lx: 0, rx: 0, ly: 0, px: 0, py: 0, tilt: 0, pitchY: 0 };

    let rafId: number | null = null;
    let prevTime = performance.now();
    const searchStart = prevTime;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - prevTime) / 1000));
      prevTime = now;

      let goalLx = 0;
      let goalRx = 0;
      let goalLy = 0;
      let goalPx = 0;
      let goalPy = 0;
      let goalSy = 1;
      let goalTilt = 0;
      let goalPitchY = 0;

      if (expression === 'processing') {
        const k = computeSearchingKinematics((now - searchStart) / 1000);
        goalLx = k.leftEyeOffsetX;
        goalRx = k.rightEyeOffsetX;
        goalLy = k.focusY;
        goalPx = clampNumber(k.leftEyeOffsetX * 0.36, -1.8, 1.8);
        goalPy = clampNumber(k.focusY * 0.35, -0.9, 0.9);
        goalSy = k.narrowScaleY;
        goalTilt = k.headTiltDeg;
        goalPitchY = -1.2;

        if (searchBeamRef.current) {
          const beamX = -18 + k.scanBeamProgress * 156;
          searchBeamRef.current.setAttribute(
            'transform',
            `translate(${beamX.toFixed(2)} 0)`
          );
          searchBeamRef.current.setAttribute(
            'opacity',
            (0.28 * k.brightnessGain).toFixed(3)
          );
        }
      } else {
        if (searchBeamRef.current) {
          searchBeamRef.current.setAttribute('opacity', '0');
        }
        const g =
          mouseTrackingEnabled && expression === 'idle'
            ? targetGazeRef.current
            : NEUTRAL_GAZE_TARGET;
        goalLx = g.eyeOffsetX;
        goalRx = g.eyeOffsetX;
        goalLy = g.eyeOffsetY;
        goalPx = g.pupilOffsetX;
        goalPy = g.pupilOffsetY;
        goalSy = 1;
        goalTilt = g.headTiltDeg;
        goalPitchY = g.headPitchY;
      }

      // Critically damped spring step
      const stiffness = expression === 'processing' ? 68 : 82;
      const damping = expression === 'processing' ? 14 : 15.5;
      const stepSpring = (
        key: keyof typeof vel,
        currentVal: number,
        targetVal: number
      ): number => {
        const accel = (targetVal - currentVal) * stiffness - vel[key] * damping;
        vel[key] += accel * dt;
        return currentVal + vel[key] * dt;
      };

      cur.lx = stepSpring('lx', cur.lx, goalLx);
      cur.rx = stepSpring('rx', cur.rx, goalRx);
      cur.ly = stepSpring('ly', cur.ly, goalLy);
      cur.px = stepSpring('px', cur.px, goalPx);
      cur.py = stepSpring('py', cur.py, goalPy);
      cur.tilt = stepSpring('tilt', cur.tilt, goalTilt);
      cur.pitchY = stepSpring('pitchY', cur.pitchY, goalPitchY);
      cur.sy += (goalSy - cur.sy) * Math.min(1, dt * 8);

      // Keep eye centers cleanly inside CRT screen limits
      const safeLx = clampNumber(cur.lx, -5.2, 5.2);
      const safeRx = clampNumber(cur.rx, -5.2, 5.2);
      const safeLy = clampNumber(cur.ly, -3.2, 3.2);

      if (leftGazeGroupRef.current) {
        leftGazeGroupRef.current.setAttribute(
          'transform',
          `translate(${safeLx.toFixed(2)} ${safeLy.toFixed(2)})`
        );
      }
      if (rightGazeGroupRef.current) {
        rightGazeGroupRef.current.setAttribute(
          'transform',
          `translate(${safeRx.toFixed(2)} ${safeLy.toFixed(2)})`
        );
      }
      if (leftPupilGroupRef.current) {
        leftPupilGroupRef.current.setAttribute(
          'transform',
          `translate(${cur.px.toFixed(2)} ${cur.py.toFixed(2)})`
        );
      }
      if (rightPupilGroupRef.current) {
        rightPupilGroupRef.current.setAttribute(
          'transform',
          `translate(${cur.px.toFixed(2)} ${cur.py.toFixed(2)})`
        );
      }
      if (leftHaloGroupRef.current) {
        leftHaloGroupRef.current.setAttribute(
          'transform',
          `translate(${(safeLx * 0.85).toFixed(2)} ${(safeLy * 0.85).toFixed(2)})`
        );
      }
      if (rightHaloGroupRef.current) {
        rightHaloGroupRef.current.setAttribute(
          'transform',
          `translate(${(safeRx * 0.85).toFixed(2)} ${(safeLy * 0.85).toFixed(2)})`
        );
      }

      onGazeFrameRef.current?.(cur.tilt, cur.pitchY);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (mobileTimer !== null) window.clearTimeout(mobileTimer);
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener(
        'pointerleave',
        handlePointerLeave
      );
      window.removeEventListener('blur', handlePointerLeave);
    };
  }, [compact, expression, faceAnchorRef, mouseTrackingEnabled, reducedMotion]);

  const activeBoost =
    expression === 'listening'
      ? micLevel * 0.45
      : isSpeaking
        ? speakingPulse * 0.35
        : 0;

  const contours = useMemo(
    () => getEyeContoursForExpression(expression),
    [expression]
  );

  const blinkScaleY = blinking ? 0.08 : 1;
  const scaleMod =
    expression === 'listening'
      ? { sx: 1.03 + activeBoost * 0.12, sy: (1.05 + activeBoost * 0.16) * blinkScaleY }
      : expression === 'processing'
        ? { sx: 1, sy: 0.94 * blinkScaleY }
        : { sx: 1, sy: (1 + activeBoost * 0.14) * blinkScaleY };

  const isSuccessCrescent = expression === 'success' && !compact;

  const browTransition = reducedMotion
    ? { duration: 0.01 }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };

  const shapeTransition = reducedMotion
    ? { duration: 0.01 }
    : { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <svg
      viewBox="0 0 120 48"
      className="w-full h-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        {/* Full-canvas filterUnits="userSpaceOnUse" prevents ANY rectangular eye clipping */}
        <filter
          id={glowFilterId}
          filterUnits="userSpaceOnUse"
          x="-54"
          y="-46"
          width="228"
          height="140"
        >
          <feGaussianBlur in="SourceGraphic" stdDeviation={compact ? 1.8 : 3.8} result="softGlow" />
          <feMerge>
            <feMergeNode in="softGlow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Smooth feathered ambient radial aura behind each eye (zero hard borders) */}
        <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={`rgb(${rgbStr})`} stopOpacity={compact ? 0.22 : 0.28} />
          <stop offset="52%" stopColor={`rgb(${rgbStr})`} stopOpacity={0.1} />
          <stop offset="100%" stopColor={`rgb(${rgbStr})`} stopOpacity={0} />
        </radialGradient>

        <linearGradient id={eyeGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
          <stop offset="38%" stopColor={`rgb(${rgbStr})`} stopOpacity="0.98" />
          <stop offset="100%" stopColor={`rgb(${rgbStr})`} stopOpacity="0.86" />
        </linearGradient>

        <linearGradient id={`${eyeGradId}-beam`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={`rgb(${rgbStr})`} stopOpacity="0" />
          <stop offset="50%" stopColor={`rgb(${rgbStr})`} stopOpacity="0.55" />
          <stop offset="100%" stopColor={`rgb(${rgbStr})`} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft circular/elliptical feathered ambient blooms (NO dark rectangles!) */}
      {!compact && (
        <g pointerEvents="none">
          <g ref={leftHaloGroupRef}>
            <ellipse
              cx="32"
              cy="24"
              rx="28"
              ry="24"
              fill={`url(#${haloGradId})`}
            />
          </g>
          <g ref={rightHaloGroupRef}>
            <ellipse
              cx="88"
              cy="24"
              rx="28"
              ry="24"
              fill={`url(#${haloGradId})`}
            />
          </g>
        </g>
      )}

      {/* Subtle feathered horizontal scanning beam strictly in processing state */}
      {!compact && (
        <g ref={searchBeamRef} opacity="0" pointerEvents="none">
          <rect
            x="-12"
            y="-4"
            width="24"
            height="56"
            rx="12"
            fill={`url(#${eyeGradId}-beam)`}
          />
        </g>
      )}

      {/* Unified glow layer covering eyes + integrated eyebrows simultaneously */}
      <g filter={`url(#${glowFilterId})`}>
        {/* Digital Oval / Morphing Eyes Layer */}
        <g
          style={{
            opacity: isSuccessCrescent ? 0 : 1,
            transition: reducedMotion ? 'none' : 'opacity 180ms ease',
          }}
        >
          {/* Left Eye */}
          <g ref={leftGazeGroupRef}>
            <motion.g
              style={{ transformOrigin: '32px 24px' }}
              animate={{
                scaleX: scaleMod.sx,
                scaleY: scaleMod.sy,
              }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 460, damping: 28, mass: 0.68 }
              }
            >
              <motion.path
                animate={{ d: contours.left }}
                transition={shapeTransition}
                fill={`url(#${eyeGradId})`}
              />
              {!compact && (
                <g ref={leftPupilGroupRef}>
                  <rect
                    x="25.5"
                    y="12.5"
                    width="6.5"
                    height="9.5"
                    rx="3.25"
                    fill="#ffffff"
                    opacity={0.62 + activeBoost * 0.3}
                  />
                </g>
              )}
            </motion.g>
          </g>

          {/* Right Eye */}
          <g ref={rightGazeGroupRef}>
            <motion.g
              style={{ transformOrigin: '88px 24px' }}
              animate={{
                scaleX: scaleMod.sx,
                scaleY: scaleMod.sy,
              }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 460, damping: 28, mass: 0.68 }
              }
            >
              <motion.path
                animate={{ d: contours.right }}
                transition={shapeTransition}
                fill={`url(#${eyeGradId})`}
              />
              {!compact && (
                <g ref={rightPupilGroupRef}>
                  <rect
                    x="81.5"
                    y="12.5"
                    width="6.5"
                    height="9.5"
                    rx="3.25"
                    fill="#ffffff"
                    opacity={0.62 + activeBoost * 0.3}
                  />
                </g>
              )}
            </motion.g>
          </g>
        </g>

        {/* Happy Crescent Eyes (Success State - Soft Neon Green) */}
        {!compact && (
          <g
            style={{
              opacity: isSuccessCrescent ? 1 : 0,
              transition: reducedMotion ? 'none' : 'opacity 200ms ease',
            }}
            pointerEvents="none"
          >
            <g
              stroke={`rgb(${rgbStr})`}
              strokeWidth="6.2"
              strokeLinecap="round"
              fill="none"
            >
              <motion.path
                d="M 18 30 Q 32 10 46 30"
                initial={false}
                animate={{
                  pathLength: isSuccessCrescent ? 1 : 0.35,
                  opacity: isSuccessCrescent ? 1 : 0,
                }}
                transition={{ duration: reducedMotion ? 0.01 : 0.3, ease: 'easeOut' }}
              />
              <motion.path
                d="M 74 30 Q 88 10 102 30"
                initial={false}
                animate={{
                  pathLength: isSuccessCrescent ? 1 : 0.35,
                  opacity: isSuccessCrescent ? 1 : 0,
                }}
                transition={{
                  duration: reducedMotion ? 0.01 : 0.3,
                  ease: 'easeOut',
                  delay: isSuccessCrescent && !reducedMotion ? 0.04 : 0,
                }}
              />
            </g>
            <g
              stroke="#ffffff"
              strokeWidth="2.0"
              strokeLinecap="round"
              fill="none"
              opacity={isSuccessCrescent ? 0.8 : 0}
            >
              <path d="M 20 29 Q 32 12.5 44 29" />
              <path d="M 76 29 Q 88 12.5 100 29" />
            </g>
          </g>
        )}

        {/* Integrated Digital CRT Eyebrows (appear smoothly ONLY in relevant expressions) */}
        {!compact && (
          <g fill="none" strokeLinecap="round" pointerEvents="none">
            {/* Worried concerned brows (Warm Amber matching eyes & glow) */}
            <motion.g
              initial={false}
              animate={{
                opacity: expression === 'worried' ? 1 : 0,
                y: expression === 'worried' ? 0 : 2.5,
              }}
              transition={browTransition}
            >
              <path
                d="M 19 11 Q 31 8.5 43 4"
                stroke={`rgb(${rgbStr})`}
                strokeWidth="3.4"
              />
              <path
                d="M 19.5 10.7 Q 31 8.4 42.5 4.2"
                stroke="#ffffff"
                strokeWidth="1.15"
                opacity="0.58"
              />
              <path
                d="M 101 11 Q 89 8.5 77 4"
                stroke={`rgb(${rgbStr})`}
                strokeWidth="3.4"
              />
              <path
                d="M 100.5 10.7 Q 89 8.4 77.5 4.2"
                stroke="#ffffff"
                strokeWidth="1.15"
                opacity="0.58"
              />
            </motion.g>

            {/* Confused asymmetric raised brow (Soft Electric Violet matching eyes & glow) */}
            <motion.g
              initial={false}
              animate={{
                opacity: expression === 'confused' ? 1 : 0,
                y: expression === 'confused' ? 0 : 2.5,
              }}
              transition={browTransition}
            >
              <path
                d="M 74 4.5 Q 89 -2 103 4"
                stroke={`rgb(${rgbStr})`}
                strokeWidth="3.6"
              />
              <path
                d="M 74.8 4.2 Q 89 -1.9 102.2 3.8"
                stroke="#ffffff"
                strokeWidth="1.2"
                opacity="0.62"
              />
            </motion.g>
          </g>
        )}
      </g>
    </svg>
  );
}

interface VyboCharacterProps {
  expression: VyboExpression;
  idleColorRgb: RGBTuple;
  micLevel: number;
  isSpeaking: boolean;
  speakingPulse: number;
  reducedMotion: boolean;
  shellVisible: boolean;
  transitionPhase: 'entering' | 'open' | 'closing';
  eyesOffset?: { x: number; y: number; scale: number } | null;
  mouseTrackingEnabled?: boolean;
  faceAnchorRef?: React.RefObject<HTMLDivElement | null>;
}

export function VyboCharacter({
  expression,
  idleColorRgb,
  micLevel,
  isSpeaking,
  speakingPulse,
  reducedMotion,
  shellVisible,
  transitionPhase,
  eyesOffset,
  mouseTrackingEnabled = false,
  faceAnchorRef,
}: VyboCharacterProps) {
  const [transitionPulseKey, setTransitionPulseKey] = useState(0);
  const gazeChassisRef = useRef<HTMLDivElement | null>(null);

  const smoothRgb = useSmoothEmotionColor(
    expression,
    idleColorRgb,
    reducedMotion
  );
  const rgbCss = `${smoothRgb[0]}, ${smoothRgb[1]}, ${smoothRgb[2]}`;

  useEffect(() => {
    if (reducedMotion || !shellVisible) return;
    setTransitionPulseKey((k) => k + 1);
  }, [expression, reducedMotion, shellVisible]);

  const handleGazeFrame = (tiltDeg: number, pitchY: number) => {
    const el = gazeChassisRef.current;
    if (!el) return;
    if (reducedMotion || !shellVisible || transitionPhase !== 'open') {
      el.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
      return;
    }
    el.style.transform = `translate3d(0, ${pitchY.toFixed(2)}px, 0) rotate(${tiltDeg.toFixed(2)}deg)`;
  };

  const headPose =
    expression === 'listening'
      ? { rotate: -1.4, y: -3, scale: 1.03 }
      : expression === 'worried'
        ? { rotate: 0, y: 3.5, scale: 0.98 }
        : expression === 'confused'
          ? { rotate: -6.2, y: -1, scale: 1.0 }
          : expression === 'success'
            ? { rotate: 1.8, y: -4.5, scale: 1.04 }
            : expression === 'processing'
              ? { rotate: 0, y: -1.5, scale: 1.01 }
              : { rotate: 0, y: 0, scale: 1.0 };

  const sideEnergy =
    expression === 'listening'
      ? Math.max(0.28, micLevel)
      : isSpeaking
        ? Math.max(0.32, speakingPulse)
        : expression === 'processing'
          ? 0.48
          : expression === 'success'
            ? 0.42
            : 0.18;

  // Shared-element flight transform applies cleanly to BOTH inner CRT visor + eyes together
  const flightTransform =
    eyesOffset && !reducedMotion
      ? {
          x: eyesOffset.x,
          y: eyesOffset.y,
          scale: eyesOffset.scale,
        }
      : { x: 0, y: 0, scale: 1 };

  const flightTransition = reducedMotion
    ? { duration: 0.01 }
    : transitionPhase === 'closing'
      ? { duration: 0.34, ease: [0.32, 0, 0.24, 1] as const }
      : { type: 'spring' as const, stiffness: 255, damping: 23, mass: 0.82 };

  return (
    <motion.div
      animate={
        reducedMotion
          ? { rotate: 0, y: 0, scale: 1 }
          : shellVisible
            ? headPose
            : { rotate: 0, y: 0, scale: 0.96 }
      }
      transition={
        reducedMotion
          ? { duration: 0.01 }
          : { type: 'spring', stiffness: 250, damping: 22 }
      }
      className="relative flex flex-col items-center select-none"
      style={{ '--vybo-eye-rgb': rgbCss } as React.CSSProperties}
    >
      {/* Micro-gaze head tilt & subtle vertical float wrapper */}
      <div
        ref={gazeChassisRef}
        className="will-change-transform"
        style={{ transform: 'translate3d(0, 0, 0) rotate(0deg)' }}
      >
        <motion.div
          animate={
            reducedMotion || !shellVisible
              ? { y: 0 }
              : { y: [0, -3.5, 0] }
          }
          transition={
            reducedMotion || !shellVisible
              ? { duration: 0.01 }
              : { duration: 4.4, repeat: Infinity, ease: 'easeInOut' }
          }
          className="relative w-[178px] h-[130px] sm:w-[208px] sm:h-[150px] flex items-center justify-center"
        >
          {/* Outer Metallic Chassis + Acoustic Ear Modules (expand progressively around shared CRT screen) */}
          <motion.div
            initial={false}
            animate={{
              opacity: shellVisible ? 1 : 0,
              scale: shellVisible ? 1 : 0.62,
            }}
            transition={
              reducedMotion
                ? { duration: 0.01 }
                : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
            }
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            {/* Left Acoustic Ear Module */}
            <div
              className="absolute -left-2.5 sm:-left-3 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-14 sm:h-16 rounded-l-xl rounded-r-sm border border-white/15 bg-gradient-to-b from-[#252a38] via-[#131720] to-[#0a0c12] shadow-lg flex flex-col items-center justify-center gap-1 transition-shadow duration-300"
              style={{
                boxShadow: `0 0 18px rgba(${rgbCss}, ${(sideEnergy * 0.42).toFixed(2)})`,
              }}
            >
              <span
                className="w-1 rounded-full transition-all duration-150"
                style={{
                  height: `${Math.round(12 + sideEnergy * 24)}px`,
                  backgroundColor: `rgba(${rgbCss}, ${(0.48 + sideEnergy * 0.52).toFixed(2)})`,
                  boxShadow: `0 0 8px rgba(${rgbCss}, 0.65)`,
                }}
              />
            </div>

            {/* Right Acoustic Ear Module */}
            <div
              className="absolute -right-2.5 sm:-right-3 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-14 sm:h-16 rounded-r-xl rounded-l-sm border border-white/15 bg-gradient-to-b from-[#252a38] via-[#131720] to-[#0a0c12] shadow-lg flex flex-col items-center justify-center gap-1 transition-shadow duration-300"
              style={{
                boxShadow: `0 0 18px rgba(${rgbCss}, ${(sideEnergy * 0.42).toFixed(2)})`,
              }}
            >
              <span
                className="w-1 rounded-full transition-all duration-150"
                style={{
                  height: `${Math.round(12 + sideEnergy * 24)}px`,
                  backgroundColor: `rgba(${rgbCss}, ${(0.48 + sideEnergy * 0.52).toFixed(2)})`,
                  boxShadow: `0 0 8px rgba(${rgbCss}, 0.65)`,
                }}
              />
            </div>

            {/* Top Mechanical Brow Crest */}
            <div
              className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-16 sm:w-20 h-2 rounded-t-lg border-t border-x border-white/20 bg-gradient-to-r from-[#1a1e28] via-[#2d3344] to-[#1a1e28] transition-shadow duration-300"
              style={{
                boxShadow: `0 -2px 10px rgba(${rgbCss}, 0.22)`,
              }}
            />

            {/* Outer Metallic Housing Shell */}
            <div
              className="w-full h-full rounded-[34px] sm:rounded-[38px] border border-white/20 transition-shadow duration-300"
              style={{
                background:
                  'linear-gradient(155deg, rgba(46, 52, 68, 0.96) 0%, rgba(21, 24, 34, 0.98) 48%, rgba(10, 12, 18, 0.99) 100%)',
                boxShadow: `
                  inset 0 1.5px 0 rgba(255, 255, 255, 0.28),
                  inset 0 -2px 6px rgba(0, 0, 0, 0.85),
                  0 22px 46px -10px rgba(0, 0, 0, 0.85),
                  0 0 38px -10px rgba(${rgbCss}, ${(0.18 + sideEnergy * 0.3).toFixed(2)})
                `,
              }}
            />

            {/* Subtle Under-Head Hover Shadow */}
            <div
              className="absolute -bottom-5 left-1/2 -translate-x-1/2 w-28 sm:w-32 h-3 rounded-full blur-md opacity-60 transition-colors duration-300"
              style={{
                background: `radial-gradient(ellipse at center, rgba(${rgbCss}, 0.32) 0%, rgba(0,0,0,0.85) 70%)`,
              }}
            />
          </motion.div>

          {/* Unified Shared-Element Layer: Curved CRT Visor + Digital Eyes fly cleanly from/to TopBar Launcher */}
          <motion.div
            initial={false}
            animate={flightTransform}
            transition={flightTransition}
            className="relative z-30 w-[158px] h-[110px] sm:w-[186px] sm:h-[128px] pointer-events-none flex items-center justify-center"
          >
            <div
              className="vybo-crt-screen vybo-crt-flicker w-full h-full relative flex items-center justify-center"
              style={{
                borderRadius: shellVisible ? '26px' : '42px',
                transition: reducedMotion ? 'none' : 'border-radius 280ms ease',
              }}
            >
              <div className="vybo-crt-scanlines z-10" />
              <div className="vybo-crt-shimmer z-10" />
              {!reducedMotion && transitionPulseKey > 0 && (
                <div
                  key={transitionPulseKey}
                  className="vybo-crt-transition-pulse z-[15]"
                />
              )}
              <div className="vybo-crt-vignette absolute inset-0 z-20" />

              <div className="relative z-30 w-[108px] h-[44px] sm:w-[126px] sm:h-[50px]">
                <VyboEyesPair
                  expression={expression}
                  idleColorRgb={idleColorRgb}
                  micLevel={micLevel}
                  isSpeaking={isSpeaking}
                  speakingPulse={speakingPulse}
                  reducedMotion={reducedMotion}
                  mouseTrackingEnabled={mouseTrackingEnabled}
                  faceAnchorRef={faceAnchorRef}
                  onGazeFrame={handleGazeFrame}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </motion.div>
  );
}
