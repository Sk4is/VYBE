import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Eye,
  EyeOff,
  Film,
  ListMusic,
  Mic2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CanvasBackgroundMode,
  CarouselContentType,
  VisualMode,
} from '../../types/music';
import { VybeLogo } from '../VybeLogo';
import { LANDING_DEMO_RELEASES } from './landingData';
import { ScrollReveal } from './ScrollReveal';

interface InteractiveStageShowcaseProps {
  isEs: boolean;
  clockLabel: string;
}

function formatClockSec(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function InteractiveStageShowcase({
  isEs,
  clockLabel,
}: InteractiveStageShowcaseProps) {
  const [selectedIdx, setSelectedIdx] = useState(1); // Start on Solstice Amber for rich warm contrast
  const [visualMode, setVisualMode] = useState<VisualMode>('normal');
  const [carouselContentType, setCarouselContentType] =
    useState<CarouselContentType>('albums');
  const [canvasBgMode, setCanvasBgMode] =
    useState<CanvasBackgroundMode>('spotify-canvas');
  const [showQueue, setShowQueue] = useState(true);
  const [lyricsHiddenInLyricsMode, setLyricsHiddenInLyricsMode] =
    useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(74);

  const total = LANDING_DEMO_RELEASES.length;
  const release = LANDING_DEMO_RELEASES[selectedIdx];
  const paletteGlow = release.palette.glow.join(', ');
  const palettePrimary = release.palette.primary.join(', ');
  const paletteDeep = (release.palette.deep ?? [10, 12, 18]).join(', ');

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) =>
        prev >= release.durationSec - 8 ? 44 : prev + 1.5
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, release.durationSec]);

  let activeLyricIdx = 0;
  for (let i = 0; i < release.lyrics.length; i++) {
    if (elapsedSec >= release.lyrics[i].timeSec) {
      activeLyricIdx = i;
    }
  }

  const progressPct = Math.min(
    100,
    Math.max(4, (elapsedSec / release.durationSec) * 100)
  );

  const selectTrack = (idx: number) => {
    setSelectedIdx(idx);
    setElapsedSec(LANDING_DEMO_RELEASES[idx].lyrics[1]?.timeSec ?? 62);
  };

  return (
    <section
      id="showcase"
      className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-8"
    >
      <ScrollReveal>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-white/55">
              {isEs ? 'Reproductor de escritorio' : 'Desktop Stage'}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              {isEs
                ? 'Tres modos visuales. Un mismo escenario.'
                : 'Three real visual modes. One continuous stage.'}
            </h2>
            <p className="text-sm sm:text-base text-[#A1A6B5] leading-relaxed">
              {isEs
                ? 'Cambia al instante entre el carrusel 3D, Canvas + Letras o el modo Solo letras. Toda la interfaz adapta su iluminación a la carátula que estás escuchando.'
                : 'Switch seamlessly between the 3D carousel, Canvas + Lyrics, and Lyrics Only. The entire atmosphere adapts its lighting to the active cover art.'}
            </p>
          </div>

          {/* 3 Real Visual Modes Switcher */}
          <div
            role="tablist"
            aria-label={isEs ? 'Modos visuales' : 'Visual modes'}
            className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl vybe-liquid-glass-card p-1.5 self-start"
          >
            {(
              [
                {
                  id: 'normal' as VisualMode,
                  label: isEs ? 'Normal (3D)' : 'Normal (3D)',
                  icon: Disc3,
                },
                {
                  id: 'canvas-lyrics' as VisualMode,
                  label: isEs ? 'Canvas + Letras' : 'Canvas + Lyrics',
                  icon: Film,
                },
                {
                  id: 'lyrics-only' as VisualMode,
                  label: isEs ? 'Solo letras' : 'Lyrics Only',
                  icon: Mic2,
                },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = visualMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setVisualMode(mode.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all min-h-[40px] whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.14] text-white border border-white/25 shadow-sm'
                      : 'text-white/65 hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </ScrollReveal>

      <ScrollReveal delayMs={60}>
        <div
          className="relative rounded-[30px] border border-white/[0.12] overflow-hidden shadow-[0_36px_110px_rgba(0,0,0,0.85)] transition-all duration-700"
          style={{
            background: `linear-gradient(165deg, rgba(${paletteDeep}, 0.96) 0%, #06070A 100%)`,
          }}
        >
          {/* Ambient Reactive Backdrop */}
          <img
            src={release.artwork}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-all duration-700 ${
              visualMode === 'canvas-lyrics'
                ? 'opacity-35 blur-2xl scale-110'
                : 'opacity-20 blur-3xl scale-105'
            }`}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none transition-all duration-700"
            style={{
              background: `radial-gradient(circle at 50% 35%, rgba(${paletteGlow}, 0.24), transparent 60%), linear-gradient(180deg, rgba(6,7,10,0.4) 0%, rgba(6,7,10,0.86) 100%)`,
            }}
          />

          <div className="relative z-10 p-4 sm:p-7 space-y-5">
            {/* Real TopBar Chrome inside Stage */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <VybeLogo size="xs" withWordmark />
                <span className="hidden sm:inline text-[11px] text-white/45">
                  {isEs ? 'Inicio · Escenario' : 'Home · Stage'}
                </span>
              </div>

              {/* Real Mode-Specific Secondary Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {visualMode === 'normal' && (
                  <>
                    <div className="inline-flex rounded-xl bg-black/35 border border-white/10 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCarouselContentType('albums')}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          carouselContentType === 'albums'
                            ? 'bg-white/15 text-white font-medium'
                            : 'text-white/55 hover:text-white'
                        }`}
                      >
                        {isEs ? 'Álbumes' : 'Albums'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCarouselContentType('songs')}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          carouselContentType === 'songs'
                            ? 'bg-white/15 text-white font-medium'
                            : 'text-white/55 hover:text-white'
                        }`}
                      >
                        {isEs ? 'Canciones' : 'Songs'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowQueue((q) => !q)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] border transition-colors ${
                        showQueue
                          ? 'bg-white/12 border-white/25 text-white'
                          : 'bg-black/30 border-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      <ListMusic className="w-3.5 h-3.5" />
                      <span>{isEs ? 'Cola' : 'Queue'}</span>
                    </button>
                  </>
                )}

                {visualMode === 'canvas-lyrics' && (
                  <div className="inline-flex rounded-xl bg-black/35 border border-white/10 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCanvasBgMode('spotify-canvas')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors ${
                        canvasBgMode === 'spotify-canvas'
                          ? 'bg-white/15 text-white font-medium'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      <Film className="w-3 h-3" />
                      <span>Spotify Canvas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasBgMode('reactive')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors ${
                        canvasBgMode === 'reactive'
                          ? 'bg-white/15 text-white font-medium'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{isEs ? 'Fondo reactivo' : 'Reactive'}</span>
                    </button>
                  </div>
                )}

                {visualMode === 'lyrics-only' && (
                  <button
                    type="button"
                    onClick={() => setLyricsHiddenInLyricsMode((h) => !h)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] bg-white/10 hover:bg-white/15 border border-white/20 text-white transition-colors"
                  >
                    {lyricsHiddenInLyricsMode ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {isEs ? 'Mostrar letras' : 'Show Lyrics'}
                        </span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{isEs ? 'Ocultar letras' : 'Hide Lyrics'}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Stage Viewport Body */}
            <div className="min-h-[340px] sm:min-h-[390px] flex flex-col justify-center">
              {visualMode === 'normal' && (
                <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-center">
                  {/* Floating Queue */}
                  {showQueue ? (
                    <div className="order-2 lg:order-1 rounded-2xl vybe-liquid-glass-card p-3.5 space-y-2.5 backdrop-blur-xl">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">
                          {isEs ? 'Cola de reproducción' : 'Up Next'}
                        </span>
                        <span className="text-[11px] text-white/50 tabular-nums">
                          {total}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {LANDING_DEMO_RELEASES.slice(0, 4).map((item, idx) => {
                          const active = idx === selectedIdx;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectTrack(idx)}
                              className={`w-full flex items-center gap-2.5 p-1.5 rounded-xl text-left transition-colors ${
                                active
                                  ? 'bg-white/[0.12] border border-white/20'
                                  : 'hover:bg-white/[0.06] border border-transparent'
                              }`}
                            >
                              <img
                                src={item.artwork}
                                alt={item.album}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-white truncate">
                                  {carouselContentType === 'albums'
                                    ? item.album
                                    : item.title}
                                </p>
                                <p className="text-[11px] text-white/55 truncate">
                                  {item.artist}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="hidden lg:block" />
                  )}

                  {/* Center Clock + 3D Coverflow */}
                  <div className="order-1 lg:order-2 flex flex-col items-center justify-center space-y-5">
                    <p className="font-clock text-5xl sm:text-6xl font-light tracking-wider text-white/90 tabular-nums">
                      {clockLabel}
                    </p>

                    <div
                      className="flex items-center justify-center gap-2 sm:gap-4"
                      style={{ perspective: '1050px' }}
                    >
                      <button
                        type="button"
                        aria-label={isEs ? 'Anterior' : 'Previous'}
                        onClick={() =>
                          selectTrack((selectedIdx - 1 + total) % total)
                        }
                        className="p-2 rounded-full bg-black/45 border border-white/15 text-white/75 hover:text-white transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      <div className="flex items-center justify-center">
                        {[-1, 0, 1].map((offset) => {
                          const idx = (selectedIdx + offset + total) % total;
                          const item = LANDING_DEMO_RELEASES[idx];
                          const isCenter = offset === 0;
                          return (
                            <button
                              key={`${item.id}-${offset}`}
                              type="button"
                              onClick={() => selectTrack(idx)}
                              aria-label={
                                carouselContentType === 'albums'
                                  ? item.album
                                  : item.title
                              }
                              className={`relative overflow-hidden transition-all duration-500 border shrink-0 ${
                                isCenter
                                  ? 'z-20 w-44 h-44 sm:w-56 sm:h-56 rounded-2xl border-white/30'
                                  : 'hidden sm:block z-10 w-28 h-28 rounded-xl border-white/10 opacity-45 hover:opacity-80'
                              }`}
                              style={
                                isCenter
                                  ? {
                                      boxShadow: `0 24px 64px rgba(0,0,0,0.85), 0 0 48px rgba(${paletteGlow}, 0.35)`,
                                    }
                                  : {
                                      transform:
                                        offset < 0
                                          ? 'translate3d(16px, 0, -50px) rotateY(24deg) scale(0.9)'
                                          : 'translate3d(-16px, 0, -50px) rotateY(-24deg) scale(0.9)',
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
                        aria-label={isEs ? 'Siguiente' : 'Next'}
                        onClick={() => selectTrack((selectedIdx + 1) % total)}
                        className="p-2 rounded-full bg-black/45 border border-white/15 text-white/75 hover:text-white transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-center">
                      <p className="font-display text-base font-semibold text-white">
                        {carouselContentType === 'albums'
                          ? release.album
                          : release.title}
                      </p>
                      <p className="text-xs text-white/60">
                        {release.artist} · {release.year}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {visualMode === 'canvas-lyrics' && (
                <div className="relative grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6 items-center py-2">
                  {/* Vertical 9:16 Canvas Frame or Reactive Shader Frame */}
                  <div className="mx-auto w-44 sm:w-52 aspect-[9/16] rounded-2xl overflow-hidden border border-white/20 relative shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
                    <img
                      src={release.artwork}
                      alt={release.album}
                      className={`w-full h-full object-cover transition-transform duration-[6000ms] ${
                        canvasBgMode === 'spotify-canvas'
                          ? 'scale-110 animate-vybe-ken-burns'
                          : 'blur-2xl scale-125 opacity-80'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          canvasBgMode === 'reactive'
                            ? `radial-gradient(circle at 50% 45%, rgba(${paletteGlow}, 0.45), rgba(${palettePrimary}, 0.25) 55%, rgba(6,7,10,0.75))`
                            : 'linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.55) 100%)',
                      }}
                    />
                    <div className="absolute bottom-3 left-3 right-3 text-left">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-white/70">
                        {canvasBgMode === 'spotify-canvas'
                          ? 'Spotify Canvas'
                          : isEs
                            ? 'Fondo Reactivo WebGL'
                            : 'Reactive WebGL Backdrop'}
                      </p>
                      <p className="text-xs font-semibold text-white truncate">
                        {release.title}
                      </p>
                    </div>
                  </div>

                  {/* Large Clock + Dimensional Synced Lyrics */}
                  <div className="space-y-6 text-center md:text-left px-2">
                    <p className="font-clock text-4xl sm:text-5xl font-light tracking-wider text-white/85 tabular-nums">
                      {clockLabel}
                    </p>
                    <div className="space-y-3">
                      {release.lyrics.map((line, idx) => {
                        const active = idx === activeLyricIdx;
                        return (
                          <button
                            key={line.timeLabel}
                            type="button"
                            onClick={() => setElapsedSec(line.timeSec)}
                            className={`block w-full text-center md:text-left font-display transition-all duration-300 ${
                              active
                                ? 'text-xl sm:text-3xl font-semibold text-white scale-[1.01]'
                                : 'text-sm sm:text-base text-white/35 hover:text-white/65'
                            }`}
                            style={
                              active
                                ? {
                                    textShadow: `0 4px 24px rgba(${paletteGlow}, 0.45)`,
                                  }
                                : undefined
                            }
                          >
                            {isEs ? line.es : line.en}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {visualMode === 'lyrics-only' && (
                <div
                  className={`grid gap-8 items-center transition-all duration-500 ${
                    lyricsHiddenInLyricsMode
                      ? 'grid-cols-1 justify-items-center'
                      : 'grid-cols-1 md:grid-cols-[0.85fr_1.15fr]'
                  }`}
                >
                  {/* Square Artwork (automatically centers when lyrics are hidden) */}
                  <div className="flex flex-col items-center text-center space-y-3">
                    <div
                      className={`rounded-2xl overflow-hidden border border-white/25 transition-all duration-500 ${
                        lyricsHiddenInLyricsMode
                          ? 'w-56 h-56 sm:w-64 sm:h-64'
                          : 'w-44 h-44 sm:w-52 sm:h-52'
                      }`}
                      style={{
                        boxShadow: `0 24px 64px rgba(0,0,0,0.8), 0 0 42px rgba(${paletteGlow}, 0.3)`,
                      }}
                    >
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <p className="font-display text-lg font-semibold text-white">
                        {release.title}
                      </p>
                      <p
                        className="text-xs font-medium"
                        style={{ color: release.musicTheme.textSecondary }}
                      >
                        {release.artist} · {release.album}
                      </p>
                    </div>
                  </div>

                  {/* Scrolling Synced Lyrics Column */}
                  {!lyricsHiddenInLyricsMode && (
                    <div className="space-y-3.5 px-2 sm:px-4">
                      {release.lyrics.map((line, idx) => {
                        const active = idx === activeLyricIdx;
                        return (
                          <button
                            key={line.timeLabel}
                            type="button"
                            onClick={() => setElapsedSec(line.timeSec)}
                            className={`w-full flex items-baseline gap-3 text-left transition-all duration-300 ${
                              active
                                ? 'text-white opacity-100'
                                : 'text-white/40 hover:text-white/75'
                            }`}
                          >
                            <span className="font-mono text-[11px] tabular-nums shrink-0 opacity-60">
                              {line.timeLabel}
                            </span>
                            <span
                              className={`font-display leading-snug ${
                                active
                                  ? 'text-lg sm:text-2xl font-semibold'
                                  : 'text-sm sm:text-base'
                              }`}
                            >
                              {isEs ? line.es : line.en}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Cover Selector Row + Bottom Liquid Glass Playback Capsule */}
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar pb-1">
                <span className="text-[11px] text-white/50 whitespace-nowrap shrink-0 mr-2">
                  {isEs ? 'Carátulas demo:' : 'Demo covers:'}
                </span>
                <div className="flex items-center gap-2">
                  {LANDING_DEMO_RELEASES.map((item, idx) => {
                    const active = idx === selectedIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTrack(idx)}
                        className={`inline-flex items-center gap-2 pr-3 pl-1.5 py-1 rounded-full border text-left transition-all shrink-0 ${
                          active
                            ? 'bg-white/[0.12] border-white/30 text-white'
                            : 'bg-black/25 border-white/10 text-white/60 hover:text-white'
                        }`}
                      >
                        <img
                          src={item.artwork}
                          alt={item.album}
                          className="w-5 h-5 rounded-full object-cover"
                        />
                        <span className="text-[11px] font-medium whitespace-nowrap">
                          {item.album}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Liquid Glass Bottom Capsule */}
              <div className="vybe-liquid-glass rounded-2xl px-4 py-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-mono tabular-nums text-white/55">
                    {formatClockSec(elapsedSec)}
                  </span>
                  <div className="relative flex-1 h-1.5 rounded-full bg-white/[0.12] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${progressPct}%`,
                        backgroundColor: release.musicTheme.progressActive,
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-white/55">
                    {release.durationLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={release.artwork}
                      alt={release.title}
                      className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {release.title}
                      </p>
                      <p
                        className="text-[11px] truncate"
                        style={{ color: release.musicTheme.textSecondary }}
                      >
                        {release.artist} · {release.album}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label={isEs ? 'Anterior' : 'Previous'}
                      onClick={() => selectTrack((selectedIdx - 1 + total) % total)}
                      className="p-2 rounded-full text-white/70 hover:text-white transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      aria-label={
                        isPlaying
                          ? isEs
                            ? 'Pausar demo'
                            : 'Pause demo'
                          : isEs
                            ? 'Reproducir demo'
                            : 'Play demo'
                      }
                      className="w-9 h-9 rounded-full flex items-center justify-center transition-all duration-500 shadow-lg"
                      style={{
                        backgroundColor: release.musicTheme.accent,
                        color: release.musicTheme.accentContrast,
                      }}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={isEs ? 'Siguiente' : 'Next'}
                      onClick={() => selectTrack((selectedIdx + 1) % total)}
                      className="p-2 rounded-full text-white/70 hover:text-white transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>

      <p className="text-center text-xs text-white/45">
        {isEs
          ? 'Demostración visual interactiva sin reproducción de audio · La reproducción real se conecta a tu cuenta de Spotify.'
          : 'Interactive visual demonstration with no audio playback · Real streaming connects through your Spotify account.'}
      </p>
    </section>
  );
}
