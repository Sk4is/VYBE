import { RGBTuple, VyboExpression } from '../types/music';
import { relativeLuminanceRgb } from './colorEngine';

/**
 * Assigned emotional display RGB palette (high readability on obsidian CRT).
 */
export const VYBO_EMOTION_COLORS: Record<
  Exclude<VyboExpression, 'idle' | 'processing'>,
  RGBTuple
> = {
  listening: [64, 221, 242], // Electric Cyan (#40DDF2)
  worried: [255, 184, 92], // Warm Amber (#FFB85C)
  confused: [194, 138, 255], // Soft Electric Violet (#C28AFF)
  success: [102, 229, 160], // Soft Neon Green (#66E5A0)
};

export interface GazeTarget {
  eyeOffsetX: number;
  eyeOffsetY: number;
  pupilOffsetX: number;
  pupilOffsetY: number;
  headTiltDeg: number;
  headPitchY: number;
}

export interface SearchingKinematics {
  leftEyeOffsetX: number;
  rightEyeOffsetX: number;
  focusY: number;
  narrowScaleY: number;
  headTiltDeg: number;
  brightnessGain: number;
  scanBeamProgress: number; // 0..1 across facial visor
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function interpolateRgbColor(
  from: RGBTuple,
  to: RGBTuple,
  progress: number
): RGBTuple {
  const t = clampNumber(progress, 0, 1);
  return [
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t),
  ];
}

export function easeInOutCubic(t: number): number {
  const clamped = clampNumber(t, 0, 1);
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Guarantees sufficient contrast against VYBO's dark CRT visor background
 * while preserving the hue from the active album artwork.
 */
export function ensureCrtContrastRgb(rgb: RGBTuple): RGBTuple {
  const crtDarkFloor: RGBTuple = [8, 10, 15];
  let current: RGBTuple = [
    clampNumber(Math.round(rgb[0]), 0, 255),
    clampNumber(Math.round(rgb[1]), 0, 255),
    clampNumber(Math.round(rgb[2]), 0, 255),
  ];

  // Ensure minimum perceived luminance on obsidian glass (~5.2:1 contrast ratio)
  const darkLum = relativeLuminanceRgb(crtDarkFloor);
  for (let i = 0; i < 12; i++) {
    const lum = relativeLuminanceRgb(current);
    const ratio = (Math.max(lum, darkLum) + 0.05) / (Math.min(lum, darkLum) + 0.05);
    if (ratio >= 5.2) break;
    current = [
      clampNumber(Math.round(current[0] + (255 - current[0]) * 0.22), 0, 255),
      clampNumber(Math.round(current[1] + (255 - current[1]) * 0.22), 0, 255),
      clampNumber(Math.round(current[2] + (255 - current[2]) * 0.22), 0, 255),
    ];
  }
  return current;
}

/**
 * Resolves the target RGB eye/eyebrow color for each expression.
 * Processing is strictly an operational variation of the dynamic idle color
 * (never an unrelated sixth emotional hue).
 */
export function resolveTargetEmotionRgb(
  expression: VyboExpression,
  dynamicIdleRgb: RGBTuple
): RGBTuple {
  const safeIdle = ensureCrtContrastRgb(dynamicIdleRgb);

  switch (expression) {
    case 'listening':
      return VYBO_EMOTION_COLORS.listening;
    case 'worried':
      return VYBO_EMOTION_COLORS.worried;
    case 'confused':
      return VYBO_EMOTION_COLORS.confused;
    case 'success':
      return VYBO_EMOTION_COLORS.success;
    case 'processing': {
      // Subtle luminous harmonic lift around the dynamic artwork hue
      return [
        clampNumber(Math.round(safeIdle[0] + (255 - safeIdle[0]) * 0.14), 0, 255),
        clampNumber(Math.round(safeIdle[1] + (255 - safeIdle[1]) * 0.14), 0, 255),
        clampNumber(Math.round(safeIdle[2] + (255 - safeIdle[2]) * 0.14), 0, 255),
      ];
    }
    case 'idle':
    default:
      return safeIdle;
  }
}

/**
 * Maps cursor position relative to VYBO's face center into realistic, bounded,
 * parallel eye + pupil + subtle head-tilt targets.
 * Zero cross-eyed divergence: both eyes track the identical parallel target.
 */
export function computeMouseGazeTarget(
  cursorX: number,
  cursorY: number,
  faceCenterX: number,
  faceCenterY: number
): GazeTarget {
  const dx = cursorX - faceCenterX;
  const dy = cursorY - faceCenterY;

  const normX = Math.tanh(dx / 340);
  const normY = Math.tanh(dy / 240);

  return {
    eyeOffsetX: clampNumber(normX * 5.0, -5.0, 5.0),
    eyeOffsetY: clampNumber(normY * 2.9, -2.9, 2.9),
    pupilOffsetX: clampNumber(normX * 2.1, -2.1, 2.1),
    pupilOffsetY: clampNumber(normY * 1.35, -1.35, 1.35),
    headTiltDeg: clampNumber(normX * 2.2, -2.2, 2.2),
    headPitchY: clampNumber(normY * 1.6, -1.6, 1.6),
  };
}

export const NEUTRAL_GAZE_TARGET: GazeTarget = {
  eyeOffsetX: 0,
  eyeOffsetY: 0,
  pupilOffsetX: 0,
  pupilOffsetY: 0,
  headTiltDeg: 0,
  headPitchY: 0,
};

/**
 * Generates organic, inquisitive searching kinematics for `processing` state:
 * subtle side-to-side gaze drift with slight asynchronous eye lead, occasional
 * focus narrowing, gentle head tilt, and soft CRT scan reflection sweep.
 */
export function computeSearchingKinematics(
  elapsedSec: number
): SearchingKinematics {
  const glance = (t: number) =>
    Math.sin(t * 1.55) * 3.4 +
    Math.sin(t * 0.68 + 0.7) * 1.65 +
    Math.sin(t * 2.45) * 0.45;

  const leftEyeOffsetX = clampNumber(glance(elapsedSec), -5.0, 5.0);
  // Subtle organic micro-lead (~65ms phase offset, kept < 0.7px divergence)
  const rightEyeOffsetX = clampNumber(glance(elapsedSec - 0.065), -5.0, 5.0);

  const focusY = clampNumber(
    Math.sin(elapsedSec * 1.12 + 0.9) * 1.25 - 0.4,
    -2.2,
    2.2
  );

  // Occasional slight narrowing as if concentrating on tracks
  const focusSquintCycle = Math.max(0, Math.sin(elapsedSec * 1.35 - 0.4));
  const narrowScaleY = clampNumber(
    0.94 - Math.pow(focusSquintCycle, 2.4) * 0.14,
    0.78,
    0.96
  );

  const headTiltDeg = clampNumber(
    Math.sin(elapsedSec * 0.85) * 2.1 + Math.cos(elapsedSec * 0.42) * 0.7,
    -2.8,
    2.8
  );

  const brightnessGain = clampNumber(
    0.9 + 0.12 * (0.5 + 0.5 * Math.sin(elapsedSec * 2.8)),
    0.84,
    1.04
  );

  // Smooth ping-pong horizontal scanning shimmer across visor
  const scanBeamProgress = 0.5 + 0.5 * Math.sin(elapsedSec * 2.15 - Math.PI / 2);

  return {
    leftEyeOffsetX,
    rightEyeOffsetX,
    focusY,
    narrowScaleY,
    headTiltDeg,
    brightnessGain,
    scanBeamProgress,
  };
}
