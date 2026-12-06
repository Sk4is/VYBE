import {
  ChevronLeft,
  ChevronRight,
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { VybeLogo } from '../VybeLogo';
import { LANDING_DEMO_RELEASES } from './landingData';

interface HeroDesktopStagePreviewProps {
  isEs: boolean;
  clockLabel: string;
}

export function HeroDesktopStagePreview({
  isEs,
  clockLabel,
}: HeroDesktopStagePreviewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progressPct, setProgressPct] = useState(42);

  const total = LANDING_DEMO_RELEASES.length;
  const release = LANDING_DEMO_RELEASES[activeIndex];
  const nextRelease = LANDING_DEMO_RELEASES[(activeIndex + 1) % total];
  const thirdRelease = LANDING_DEMO_RELEASES[(activeIndex + 2) % total];

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setProgressPct((prev) => (prev >= 92 ? 14 : prev + 2.5));
    }, 1800);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const activeLyricIndex = Math.min(
    release.lyrics.length - 1,
    Math.floor((progressPct / 100) * release.lyrics.length)
  );
  const activeLyric = isEs
    ? release.lyrics[activeLyricIndex].es
    : release.lyrics[activeLyricIndex].en;

  const paletteGlow = release.palette.glow.join(', ');
  const palettePrimary = release.palette.primary.join(', ');
  const paletteDeep = (release.palette.deep ?? [10, 12, 18]).join(', ');

  return (
    <div className="relative">
      {/* Subtle Album-Adaptive Ambient Halo (switches strictly with selected cover) */}
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-full blur-3xl opacity-55 pointer-events-none transition-all duration-700"
        style={{
          background: `radial-gradient(circle at 50% 48%, rgba(${paletteGlow}, 0.34), rgba(${palettePrimary}, 0.16) 52%, transparent 76%)`,
        }}
      />

      {/* Desktop Player Frame */}
      <div
        className="relative rounded-[28px] border border-white/[0.12] overflow-hidden shadow-[0_32px_96px_rgba(0,0,0,0.88)] transition-all duration-700"
        style={{
          background: `linear-gradient(170deg, rgba(${paletteDeep}, 0.96) 0%, #06070A 100%)`,
        }}
      >
        {/* Soft blurred artwork wash inside the stage */}
        <img
          src={release.artwork}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110 pointer-events-none transition-all duration-700"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#06070A]/45 via-[#06070A]/35 to-[#06070A]/85 pointer-events-none"
        />

        <div className="relative z-10 p-4 sm:p-5 flex flex-col gap-3.5">
          {/* Miniature Top Bar */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-white/70">
            <div className="flex items-center gap-2 min-w-0">
              <VybeLogo size="xs" withWordmark />
            </div>

            <div className="hidden sm:flex items-center gap-1 rounded-full px-2.5 py-1 vybe-liquid-glass-pill text-[10px] text-white/75">
              <span
                className="w-1.5 h-1.5 rounded-full transition-colors duration-500"
                style={{ backgroundColor: release.musicTheme.accent }}
              />
              <span>Normal · 3D</span>
            </div>

            <span className="text-[10px] tracking-[0.14em] uppercase text-white/50">
              {isEs ? 'Vista previa' : 'Preview'}
            </span>
          </div>

          {/* Large Architectural Clock (Cinematic Minimal) */}
          <div className="text-center pt-1">
            <p
              className="font-clock font-light tracking-wider leading-none text-white/90 tabular-nums select-none transition-colors duration-500"
              style={{
                fontSize: 'clamp(2.25rem, 4.4vw, 3.35rem)',
                textShadow: `0 6px 28px rgba(${paletteGlow}, 0.28)`,
              }}
            >
              {clockLabel}
            </p>
          </div>

          {/* Main Spatial Stage: Floating Queue Peek + Centered 3D Coverflow */}
          <div className="relative flex items-center justify-center py-2 sm:py-3">
            {/* Compact Translucent Queue Panel (Desktop/Tablet inside mockup) */}
            <div className="hidden sm:flex flex-col gap-2 w-36 rounded-2xl vybe-liquid-glass-card p-2.5 mr-3 shrink-0 backdrop-blur-xl">
              <div className="flex items-center justify-between text-[10px] text-white/55">
                <span className="inline-flex items-center gap-1 font-medium text-white/80">
                  <ListMusic className="w-3 h-3" />
                  {isEs ? 'Cola' : 'Queue'}
                </span>
                <span className="tabular-nums">03</span>
              </div>
              {[release, nextRelease, thirdRelease].map((item, idx) => {
                const isNow = idx === 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setActiveIndex((activeIndex + idx) % total)
                    }
                    className={`flex items-center gap-2 rounded-lg p-1 text-left transition-colors ${
                      isNow
                        ? 'bg-white/[0.09]'
                        : 'hover:bg-white/[0.05] opacity-75'
                    }`}
                  >
                    <img
                      src={item.artwork}
                      alt={item.album}
                      className="w-6 h-6 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium text-white truncate">
                        {item.title}
                      </p>
                      <p className="text-[9px] text-white/55 truncate">
                        {item.artist}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* True-Centered 3D Coverflow */}
            <div
              className="flex items-center justify-center gap-1.5 sm:gap-2 flex-1"
              style={{ perspective: '920px' }}
            >
              <button
                type="button"
                aria-label={isEs ? 'Carátula anterior' : 'Previous cover'}
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + total) % total)
                }
                className="p-1.5 rounded-full bg-black/45 border border-white/15 text-white/75 hover:text-white hover:bg-black/70 transition-colors shrink-0 z-30"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center justify-center">
                {[-1, 0, 1].map((offset) => {
                  const idx = (activeIndex + offset + total) % total;
                  const item = LANDING_DEMO_RELEASES[idx];
                  const isCenter = offset === 0;
                  return (
                    <button
                      key={`${item.id}-${offset}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`${item.album} — ${item.artist}`}
                      className={`relative overflow-hidden transition-all duration-500 border shrink-0 ${
                        isCenter
                          ? 'z-20 w-36 h-36 sm:w-44 sm:h-44 rounded-2xl border-white/30'
                          : 'hidden min-[420px]:block z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-xl border-white/10 opacity-45 hover:opacity-80'
                      }`}
                      style={
                        isCenter
                          ? {
                              boxShadow: `0 22px 54px rgba(0, 0, 0, 0.85), 0 0 42px rgba(${paletteGlow}, 0.34)`,
                            }
                          : {
                              transform:
                                offset < 0
                                  ? 'translate3d(12px, 0, -42px) rotateY(24deg) scale(0.92)'
                                  : 'translate3d(-12px, 0, -42px) rotateY(-24deg) scale(0.92)',
                            }
                      }
                    >
                      <img
                        src={item.artwork}
                        alt={`${item.album} — ${item.artist}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label={isEs ? 'Siguiente carátula' : 'Next cover'}
                onClick={() => setActiveIndex((prev) => (prev + 1) % total)}
                className="p-1.5 rounded-full bg-black/45 border border-white/15 text-white/75 hover:text-white hover:bg-black/70 transition-colors shrink-0 z-30"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Floating Synced Lyric Line */}
          <p className="text-center text-xs sm:text-sm font-medium text-white/85 px-3 truncate">
            “{activeLyric}”
          </p>

          {/* Bottom Sculpted Liquid Glass Playback Bar (adaptive --music-* tokens) */}
          <div className="vybe-liquid-glass rounded-2xl px-3.5 py-2.5 space-y-2">
            {/* Progress Track */}
            <div className="h-1 w-full rounded-full bg-white/[0.12] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: release.musicTheme.progressActive,
                  boxShadow: `0 0 12px rgba(${paletteGlow}, 0.55)`,
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={release.artwork}
                  alt={release.title}
                  className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {release.title}
                  </p>
                  <p
                    className="text-[11px] truncate transition-colors duration-500"
                    style={{ color: release.musicTheme.textSecondary }}
                  >
                    {release.artist} · {release.album}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={isEs ? 'Anterior' : 'Previous'}
                  onClick={() =>
                    setActiveIndex((prev) => (prev - 1 + total) % total)
                  }
                  className="p-1.5 rounded-full text-white/70 hover:text-white transition-colors"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={
                    isPlaying
                      ? isEs
                        ? 'Pausar vista previa'
                        : 'Pause preview'
                      : isEs
                        ? 'Reproducir vista previa'
                        : 'Play preview'
                  }
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-all duration-500 shadow-lg"
                  style={{
                    backgroundColor: release.musicTheme.accent,
                    color: release.musicTheme.accentContrast,
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={isEs ? 'Siguiente' : 'Next'}
                  onClick={() => setActiveIndex((prev) => (prev + 1) % total)}
                  className="p-1.5 rounded-full text-white/70 hover:text-white transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <p className="text-center text-[10px] text-white/45">
            {isEs
              ? 'Demostración visual · Toca una carátula para ver los colores adaptativos'
              : 'Visual preview · Select a cover to see adaptive album colors'}
          </p>
        </div>
      </div>
    </div>
  );
}
