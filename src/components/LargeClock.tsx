import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';

export function LargeClock() {
  const { settings } = useVybe();
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!settings.showClock) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(id);
  }, [settings.showClock]);

  if (!settings.showClock) {
    return null;
  }

  const dateLabel = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const hours24 = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const displayHour =
    settings.clockFormat === '24h'
      ? hours24.toString().padStart(2, '0')
      : String(hours24 % 12 || 12);

  const timeString = `${displayHour}:${minutes}`;
  const opacityValue = Math.max(0.2, Math.min(1, settings.clockOpacity / 100));

  return (
    <div
      className="pointer-events-none select-none flex flex-col items-center justify-center text-center transition-opacity duration-500"
      style={{ opacity: opacityValue }}
      aria-label={`Current time ${timeString}`}
    >
      <span className="text-[11px] sm:text-xs font-medium tracking-wide text-zinc-200/80 drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
        {dateLabel}
      </span>
      <time
        className="font-clock font-extralight text-[64px] sm:text-[84px] xl:text-[104px] leading-[0.86] tracking-[0.02em] mt-0.5"
        style={{
          color: 'rgba(var(--vybe-accent), 0.84)',
          WebkitTextStroke: '1px rgba(255, 255, 255, 0.24)',
          textShadow:
            '0 8px 36px rgba(0, 0, 0, 0.45), 0 0 34px rgba(var(--vybe-glow), 0.42), 0 0 72px rgba(var(--vybe-primary), 0.26)',
        }}
      >
        {timeString}
      </time>
    </div>
  );
}
