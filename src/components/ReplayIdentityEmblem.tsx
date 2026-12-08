import { useId } from 'react';
import { ReplayMusicArchetype } from '../types/music';

interface ReplayIdentityEmblemProps {
  archetype: ReplayMusicArchetype;
  size?: number;
  primaryHex?: string;
  accentHex?: string;
  glowHex?: string;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Custom architectural vector emblem per Musical Identity archetype.
 * Distinct geometry & silhouette per listening profile; adaptive colors.
 */
export function ReplayIdentityEmblem({
  archetype,
  size = 96,
  primaryHex = '#5B8DEF',
  accentHex = '#C4D7FF',
  glowHex = '#8AB4FF',
  reducedMotion = false,
  className = '',
}: ReplayIdentityEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `vybe-id-grad-${uid}`;
  const ringId = `vybe-id-ring-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={archetype}
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="16" y1="14" x2="104" y2="106" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={accentHex} />
          <stop offset="55%" stopColor={primaryHex} />
          <stop offset="100%" stopColor={glowHex} />
        </linearGradient>
        <radialGradient id={ringId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={glowHex} stopOpacity="0.28" />
          <stop offset="70%" stopColor={primaryHex} stopOpacity="0.08" />
          <stop offset="100%" stopColor={primaryHex} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft ambient core halo */}
      <circle cx="60" cy="60" r="54" fill={`url(#${ringId})`} />
      <circle
        cx="60"
        cy="60"
        r="50"
        stroke={accentHex}
        strokeOpacity="0.22"
        strokeWidth="1.25"
        strokeDasharray="4 5"
      />
      <circle
        cx="60"
        cy="60"
        r="41"
        stroke={primaryHex}
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />

      {archetype === 'night_explorer' && (
        <g>
          {/* Tilted celestial crescent + orbiting star + frequency arc */}
          <path
            d="M67 28C51.5 29.8 40 43.2 41.2 59.1C42.4 75 56 87 72 86.2C61.2 82.8 54 72.1 54.4 59.8C54.8 46.8 61.5 35.8 72 30.8C70.4 29.6 68.7 28.6 67 28Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M80 35L82.4 41.2L88.6 43.6L82.4 46L80 52.2L77.6 46L71.4 43.6L77.6 41.2L80 35Z"
            fill={accentHex}
            className={reducedMotion ? '' : 'animate-pulse'}
          />
          <circle cx="84" cy="72" r="3.2" fill={glowHex} fillOpacity="0.85" />
          <circle cx="36" cy="40" r="2.2" fill={accentHex} fillOpacity="0.6" />
        </g>
      )}

      {archetype === 'morning_ritual' && (
        <g>
          {/* Rising horizon sun + crisp geometric rays */}
          <line x1="28" y1="73" x2="92" y2="73" stroke={accentHex} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="36" y1="82" x2="84" y2="82" stroke={primaryHex} strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M39 73C39 61.4 48.4 52 60 52C71.6 52 81 61.4 81 73H39Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M60 28V41M39 37L46 47M81 37L74 47M27 56L37 60M93 56L83 60"
            stroke={accentHex}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      )}

      {archetype === 'deep_loyalist' && (
        <g>
          {/* Interlocking faceted resonance diamond */}
          <polygon
            points="60,24 91,60 60,96 29,60"
            stroke={`url(#${gradId})`}
            strokeWidth="2.8"
            fill={primaryHex}
            fillOpacity="0.16"
          />
          <polygon
            points="60,36 79,60 60,84 41,60"
            fill={`url(#${gradId})`}
            fillOpacity="0.92"
          />
          <circle cx="60" cy="60" r="6.5" fill="#0B0D14" stroke={accentHex} strokeWidth="2" />
        </g>
      )}

      {archetype === 'marathon_listener' && (
        <g>
          {/* Continuous infinity sound-ribbon + pulse nodes */}
          <path
            d="M34 60C34 48.5 44.5 42.5 53.5 51.5L66.5 68.5C75.5 77.5 86 71.5 86 60C86 48.5 75.5 42.5 66.5 51.5L53.5 68.5C44.5 77.5 34 71.5 34 60Z"
            stroke={`url(#${gradId})`}
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="34" cy="60" r="4" fill={accentHex} />
          <circle cx="86" cy="60" r="4" fill={accentHex} />
          <circle cx="60" cy="60" r="3.4" fill="#FFFFFF" />
        </g>
      )}

      {archetype === 'genre_nomad' && (
        <g>
          {/* 4-point compass star + orbital trail */}
          <ellipse
            cx="60"
            cy="60"
            rx="34"
            ry="15"
            transform="rotate(-24 60 60)"
            stroke={accentHex}
            strokeOpacity="0.55"
            strokeWidth="1.6"
          />
          <path
            d="M60 25L67.5 52.5L95 60L67.5 67.5L60 95L52.5 67.5L25 60L52.5 52.5L60 25Z"
            fill={`url(#${gradId})`}
          />
          <circle cx="60" cy="60" r="5.5" fill="#090B12" stroke={accentHex} strokeWidth="1.8" />
        </g>
      )}

      {archetype === 'steady_curator' && (
        <g>
          {/* Precision vinyl & harmonic equalizer bars */}
          <circle cx="60" cy="60" r="29" stroke={`url(#${gradId})`} strokeWidth="2.6" fill={primaryHex} fillOpacity="0.14" />
          <rect x="42" y="54" width="5.5" height="18" rx="2.75" fill={accentHex} />
          <rect x="52" y="42" width="5.5" height="32" rx="2.75" fill={`url(#${gradId})`} />
          <rect x="62" y="47" width="5.5" height="27" rx="2.75" fill={accentHex} />
          <rect x="72" y="39" width="5.5" height="35" rx="2.75" fill={glowHex} />
        </g>
      )}
    </svg>
  );
}

/**
 * Renders a matching crisp vector emblem directly into a 2D Export Canvas
 * so PNG Share Cards feature the exact same custom Musical Identity mark.
 */
export function drawIdentityEmblemOnCanvas(
  ctx: CanvasRenderingContext2D,
  archetype: ReplayMusicArchetype,
  cx: number,
  cy: number,
  radius: number,
  primaryHex: string,
  accentHex: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const s = radius / 54;
  ctx.scale(s, s);

  // Outer dashed and inner ring
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 50, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.globalAlpha = 0.42;
  ctx.strokeStyle = primaryHex;
  ctx.beginPath();
  ctx.arc(0, 0, 41, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 1;
  const grad = ctx.createLinearGradient(-34, -34, 34, 34);
  grad.addColorStop(0, accentHex);
  grad.addColorStop(1, primaryHex);

  if (archetype === 'night_explorer') {
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0.55 * Math.PI, 1.65 * Math.PI, false);
    ctx.arc(10, -4, 21, 1.55 * Math.PI, 0.65 * Math.PI, true);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(20, -24);
    ctx.lineTo(22.5, -17.5);
    ctx.lineTo(29, -15);
    ctx.lineTo(22.5, -12.5);
    ctx.lineTo(20, -6);
    ctx.lineTo(17.5, -12.5);
    ctx.lineTo(11, -15);
    ctx.lineTo(17.5, -17.5);
    ctx.closePath();
    ctx.fill();
  } else if (archetype === 'morning_ritual') {
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 12, 20, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-30, 13);
    ctx.lineTo(30, 13);
    ctx.moveTo(0, -26);
    ctx.lineTo(0, -14);
    ctx.moveTo(-20, -18);
    ctx.lineTo(-13, -9);
    ctx.moveTo(20, -18);
    ctx.lineTo(13, -9);
    ctx.stroke();
  } else if (archetype === 'deep_loyalist') {
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(29, 0);
    ctx.lineTo(0, 32);
    ctx.lineTo(-29, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(17, 0);
    ctx.lineTo(0, 20);
    ctx.lineTo(-17, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0A0C12';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (archetype === 'marathon_listener') {
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.bezierCurveTo(-26, -15, -10, -15, 0, 0);
    ctx.bezierCurveTo(10, 15, 26, 15, 26, 0);
    ctx.bezierCurveTo(26, -15, 10, -15, 0, 0);
    ctx.bezierCurveTo(-10, 15, -26, 15, -26, 0);
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(-26, 0, 4, 0, Math.PI * 2);
    ctx.arc(26, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (archetype === 'genre_nomad') {
    ctx.save();
    ctx.rotate(-0.4);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 33, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(7, -7);
    ctx.lineTo(32, 0);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 32);
    ctx.lineTo(-7, 7);
    ctx.lineTo(-32, 0);
    ctx.lineTo(-7, -7);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();

    const bars = [
      { x: -17, y: -6, h: 20 },
      { x: -7, y: -16, h: 30 },
      { x: 3, y: -11, h: 25 },
      { x: 13, y: -19, h: 33 },
    ];
    for (const bar of bars) {
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.roundRect(bar.x, bar.y, 5.5, bar.h, 2.75);
      ctx.fill();
    }
  }

  ctx.restore();
}
