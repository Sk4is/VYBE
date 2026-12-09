import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { VyboExpression } from '../../types/music';

interface VyboEyesPairProps {
  expression: VyboExpression;
  micLevel?: number;
  isSpeaking?: boolean;
  speakingPulse?: number;
  reducedMotion?: boolean;
  compact?: boolean;
}

export function VyboEyesPair({
  expression,
  micLevel = 0,
  isSpeaking = false,
  speakingPulse = 0,
  reducedMotion = false,
  compact = false,
}: VyboEyesPairProps) {
  const [blinking, setBlinking] = useState(false);

  // Natural periodic blink only in calm / attentive / confused states
  useEffect(() => {
    if (reducedMotion || expression === 'success' || expression === 'processing') {
      setBlinking(false);
      return;
    }

    let timeoutId: number | null = null;
    let unblinkId: number | null = null;

    const scheduleBlink = () => {
      const delay = 2800 + Math.random() * 2600;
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

  const activeBoost =
    expression === 'listening'
      ? micLevel * 0.45
      : isSpeaking
        ? speakingPulse * 0.35
        : 0;

  const eyeTintRgb =
    expression === 'worried'
      ? '245, 198, 128'
      : expression === 'success'
        ? '167, 243, 208'
        : 'var(--vybe-accent-text-rgb, 214, 226, 255)';

  const glowSpread = compact
    ? 8 + activeBoost * 8
    : 14 + activeBoost * 14;

  const dropFilter = `drop-shadow(0 0 ${glowSpread.toFixed(1)}px rgba(${eyeTintRgb}, ${
    expression === 'listening' || expression === 'success' ? 0.85 : 0.65
  }))`;

  // Render Happy Crescent Eyes for verified success
  if (expression === 'success' && !compact) {
    return (
      <svg
        viewBox="0 0 120 48"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <g
          style={{ filter: dropFilter }}
          stroke={`rgb(${eyeTintRgb})`}
          strokeWidth="6.5"
          strokeLinecap="round"
          fill="none"
        >
          <motion.path
            d="M 18 30 Q 32 10 46 30"
            initial={reducedMotion ? false : { pathLength: 0.4, opacity: 0.6 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
          />
          <motion.path
            d="M 74 30 Q 88 10 102 30"
            initial={reducedMotion ? false : { pathLength: 0.4, opacity: 0.6 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.28, ease: 'easeOut', delay: 0.04 }}
          />
        </g>
        {/* Subtle inner phosphor core lines */}
        <g
          stroke="#ffffff"
          strokeWidth="2.1"
          strokeLinecap="round"
          fill="none"
          opacity={0.82}
        >
          <path d="M 20 29 Q 32 12.5 44 29" />
          <path d="M 76 29 Q 88 12.5 100 29" />
        </g>
      </svg>
    );
  }

  // Left and right eye geometry per expression
  const blinkScaleY = blinking ? 0.09 : 1;

  const leftTransform =
    expression === 'listening'
      ? { scaleX: 1.06 + activeBoost * 0.14, scaleY: (1.1 + activeBoost * 0.18) * blinkScaleY, y: 0 }
      : expression === 'worried'
        ? { scaleX: 0.96, scaleY: 0.86 * blinkScaleY, y: 2 }
        : expression === 'confused'
          ? { scaleX: 0.94, scaleY: 0.66 * blinkScaleY, y: 2.5 }
          : expression === 'processing'
            ? { scaleX: 1.0, scaleY: 0.88 * blinkScaleY, y: 0 }
            : { scaleX: 1, scaleY: (1 + activeBoost * 0.16) * blinkScaleY, y: 0 };

  const rightTransform =
    expression === 'listening'
      ? { scaleX: 1.06 + activeBoost * 0.14, scaleY: (1.1 + activeBoost * 0.18) * blinkScaleY, y: 0 }
      : expression === 'worried'
        ? { scaleX: 0.96, scaleY: 0.86 * blinkScaleY, y: 2 }
        : expression === 'confused'
          ? { scaleX: 1.08, scaleY: 1.12 * blinkScaleY, y: -2 }
          : expression === 'processing'
            ? { scaleX: 1.0, scaleY: 0.88 * blinkScaleY, y: 0 }
            : { scaleX: 1, scaleY: (1 + activeBoost * 0.16) * blinkScaleY, y: 0 };

  return (
    <svg
      viewBox="0 0 120 48"
      className="w-full h-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="vyboEyeGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="55%" stopColor={`rgb(${eyeTintRgb})`} stopOpacity="0.96" />
          <stop offset="100%" stopColor={`rgb(${eyeTintRgb})`} stopOpacity="0.82" />
        </linearGradient>

        {/* Worried eyelid clip: inner top slopes upward */}
        <clipPath id="vyboWorriedLeftClip">
          <polygon points="0,12 58,0 58,48 0,48" />
        </clipPath>
        <clipPath id="vyboWorriedRightClip">
          <polygon points="62,0 120,12 120,48 62,48" />
        </clipPath>
      </defs>

      {/* Raised Asymmetric Eyebrow for Confused expression */}
      {expression === 'confused' && !compact && (
        <motion.path
          d="M 75 5 Q 89 -2 103 4"
          stroke={`rgb(${eyeTintRgb})`}
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
          style={{ filter: dropFilter }}
          initial={reducedMotion ? false : { opacity: 0, y: 3 }}
          animate={{ opacity: 0.95, y: 0 }}
          transition={{ duration: 0.2 }}
        />
      )}

      {/* Worried subtle brow highlights */}
      {expression === 'worried' && !compact && (
        <g
          stroke={`rgb(${eyeTintRgb})`}
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.85"
          style={{ filter: dropFilter }}
        >
          <path d="M 19 11 L 43 4" />
          <path d="M 101 11 L 77 4" />
        </g>
      )}

      {/* Left Digital Eye */}
      <g
        clipPath={
          expression === 'worried' && !compact
            ? 'url(#vyboWorriedLeftClip)'
            : undefined
        }
      >
        <motion.g
          style={{ transformOrigin: '32px 24px', filter: dropFilter }}
          animate={leftTransform}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 440, damping: 28, mass: 0.7 }
          }
        >
          <rect
            x="20"
            y="8"
            width="24"
            height="32"
            rx="11"
            fill="url(#vyboEyeGrad)"
          />
          {!compact && (
            <rect
              x="25"
              y="12"
              width="7"
              height="10"
              rx="3.5"
              fill="#ffffff"
              opacity={0.58 + activeBoost * 0.35}
            />
          )}
        </motion.g>
      </g>

      {/* Right Digital Eye */}
      <g
        clipPath={
          expression === 'worried' && !compact
            ? 'url(#vyboWorriedRightClip)'
            : undefined
        }
      >
        <motion.g
          style={{ transformOrigin: '88px 24px', filter: dropFilter }}
          animate={rightTransform}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 440, damping: 28, mass: 0.7 }
          }
        >
          <rect
            x="76"
            y="8"
            width="24"
            height="32"
            rx="11"
            fill="url(#vyboEyeGrad)"
          />
          {!compact && (
            <rect
              x="81"
              y="12"
              width="7"
              height="10"
              rx="3.5"
              fill="#ffffff"
              opacity={0.58 + activeBoost * 0.35}
            />
          )}
        </motion.g>
      </g>

      {/* Processing CRT subtle horizontal scan pulse */}
      {expression === 'processing' && !reducedMotion && !compact && (
        <motion.rect
          x="14"
          width="92"
          height="3.5"
          rx="2"
          fill="#ffffff"
          opacity={0.35}
          animate={{ y: [9, 36, 9] }}
          transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
    </svg>
  );
}

interface VyboCharacterProps {
  expression: VyboExpression;
  micLevel: number;
  isSpeaking: boolean;
  speakingPulse: number;
  reducedMotion: boolean;
  shellVisible: boolean;
  eyesOffset?: { x: number; y: number; scale: number } | null;
}

export function VyboCharacter({
  expression,
  micLevel,
  isSpeaking,
  speakingPulse,
  reducedMotion,
  shellVisible,
  eyesOffset,
}: VyboCharacterProps) {
  const [transitionPulseKey, setTransitionPulseKey] = useState(0);

  useEffect(() => {
    if (reducedMotion || !shellVisible) return;
    setTransitionPulseKey((k) => k + 1);
  }, [expression, reducedMotion, shellVisible]);

  const headPose =
    expression === 'listening'
      ? { rotate: -1.5, y: -3, scale: 1.03 }
      : expression === 'worried'
        ? { rotate: 0, y: 4, scale: 0.98 }
        : expression === 'confused'
          ? { rotate: -7, y: -1, scale: 1.0 }
          : expression === 'success'
            ? { rotate: 2, y: -5, scale: 1.04 }
            : expression === 'processing'
              ? { rotate: 1.5, y: -2, scale: 1.0 }
              : { rotate: 0, y: 0, scale: 1.0 };

  const sideEnergy =
    expression === 'listening'
      ? Math.max(0.25, micLevel)
      : isSpeaking
        ? Math.max(0.3, speakingPulse)
        : expression === 'processing'
          ? 0.45
          : 0.16;

  return (
    <motion.div
      animate={
        reducedMotion
          ? { rotate: 0, y: 0, scale: 1 }
          : shellVisible
            ? headPose
            : { rotate: 0, y: 0, scale: 0.94 }
      }
      transition={
        reducedMotion
          ? { duration: 0.01 }
          : { type: 'spring', stiffness: 260, damping: 22 }
      }
      className="relative flex flex-col items-center select-none"
    >
      {/* Gentle ambient float wrapper when shell is materialized */}
      <motion.div
        animate={
          reducedMotion || !shellVisible
            ? { y: 0 }
            : { y: [0, -4, 0] }
        }
        transition={
          reducedMotion || !shellVisible
            ? { duration: 0.01 }
            : { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
        }
        className="relative w-[178px] h-[132px] sm:w-[208px] sm:h-[152px] flex items-center justify-center"
      >
        {/* Robotic Head Outer Chassis & Ear Pods (Materializes around the eyes) */}
        <motion.div
          initial={false}
          animate={{
            opacity: shellVisible ? 1 : 0,
            scale: shellVisible ? 1 : 0.78,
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
            className="absolute -left-2.5 sm:-left-3 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-14 sm:h-16 rounded-l-xl rounded-r-sm border border-white/15 bg-gradient-to-b from-[#252a38] via-[#131720] to-[#0a0c12] shadow-lg flex flex-col items-center justify-center gap-1"
            style={{
              boxShadow: `0 0 16px rgba(var(--vybe-glow), ${(sideEnergy * 0.45).toFixed(2)})`,
            }}
          >
            <span
              className="w-1 rounded-full transition-all duration-75"
              style={{
                height: `${Math.round(12 + sideEnergy * 24)}px`,
                backgroundColor: `rgba(var(--vybe-accent-text-rgb), ${(0.45 + sideEnergy * 0.55).toFixed(2)})`,
                boxShadow: `0 0 8px rgba(var(--vybe-accent-text-rgb), 0.65)`,
              }}
            />
          </div>

          {/* Right Acoustic Ear Module */}
          <div
            className="absolute -right-2.5 sm:-right-3 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-14 sm:h-16 rounded-r-xl rounded-l-sm border border-white/15 bg-gradient-to-b from-[#252a38] via-[#131720] to-[#0a0c12] shadow-lg flex flex-col items-center justify-center gap-1"
            style={{
              boxShadow: `0 0 16px rgba(var(--vybe-glow), ${(sideEnergy * 0.45).toFixed(2)})`,
            }}
          >
            <span
              className="w-1 rounded-full transition-all duration-75"
              style={{
                height: `${Math.round(12 + sideEnergy * 24)}px`,
                backgroundColor: `rgba(var(--vybe-accent-text-rgb), ${(0.45 + sideEnergy * 0.55).toFixed(2)})`,
                boxShadow: `0 0 8px rgba(var(--vybe-accent-text-rgb), 0.65)`,
              }}
            />
          </div>

          {/* Top Mechanical Brow Crest */}
          <div
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-16 sm:w-20 h-2 rounded-t-lg border-t border-x border-white/20 bg-gradient-to-r from-[#1a1e28] via-[#2d3344] to-[#1a1e28]"
            style={{
              boxShadow: '0 -2px 10px rgba(var(--vybe-primary), 0.25)',
            }}
          />

          {/* Metallic Chassis Shell */}
          <div
            className="w-full h-full rounded-[34px] sm:rounded-[38px] p-[9px] sm:p-[11px] border border-white/20"
            style={{
              background:
                'linear-gradient(155deg, rgba(46, 52, 68, 0.96) 0%, rgba(21, 24, 34, 0.98) 48%, rgba(10, 12, 18, 0.99) 100%)',
              boxShadow: `
                inset 0 1.5px 0 rgba(255, 255, 255, 0.28),
                inset 0 -2px 6px rgba(0, 0, 0, 0.85),
                0 22px 46px -10px rgba(0, 0, 0, 0.85),
                0 0 36px -8px rgba(var(--vybe-glow), ${(0.22 + sideEnergy * 0.35).toFixed(2)})
              `,
            }}
          >
            {/* Dark Curved CRT Facial Visor */}
            <div className="vybo-crt-screen vybo-crt-flicker w-full h-full rounded-[24px] sm:rounded-[28px] relative">
              <div className="vybo-crt-scanlines z-10" />
              <div className="vybo-crt-shimmer z-10" />
              {!reducedMotion && transitionPulseKey > 0 && (
                <div
                  key={transitionPulseKey}
                  className="vybo-crt-transition-pulse z-[15]"
                />
              )}
              <div className="vybo-crt-vignette absolute inset-0 z-20" />
            </div>
          </div>

          {/* Subtle Under-Head Hover Shadow */}
          <div
            className="absolute -bottom-5 left-1/2 -translate-x-1/2 w-28 sm:w-32 h-3 rounded-full blur-md opacity-60"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(var(--vybe-primary), 0.35) 0%, rgba(0,0,0,0.85) 70%)',
            }}
          />
        </motion.div>

        {/* Continuous Shared-Element Eyes Layer (flies cleanly from/to launcher rect) */}
        <motion.div
          initial={false}
          animate={
            eyesOffset && !reducedMotion
              ? {
                  x: eyesOffset.x,
                  y: eyesOffset.y,
                  scale: eyesOffset.scale,
                }
              : { x: 0, y: 0, scale: 1 }
          }
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 275, damping: 24, mass: 0.85 }
          }
          className="relative z-30 w-[108px] h-[44px] sm:w-[126px] sm:h-[50px] pointer-events-none"
        >
          <VyboEyesPair
            expression={expression}
            micLevel={micLevel}
            isSpeaking={isSpeaking}
            speakingPulse={speakingPulse}
            reducedMotion={reducedMotion}
          />
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
