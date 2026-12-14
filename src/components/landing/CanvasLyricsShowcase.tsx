import { Film, Mic2, MicOff, Minus, Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  CanvasBackgroundMode,
  CanvasLayout,
  LyricStylePreset,
} from '../../types/music';
import {
  LANDING_CANVAS_LAYOUTS,
  LANDING_DEMO_RELEASES,
  LANDING_LYRIC_STYLES,
} from './landingData';
import { ScrollReveal } from './ScrollReveal';

interface CanvasLyricsShowcaseProps {
  isEs: boolean;
  clockLabel: string;
}

export function CanvasLyricsShowcase({
  isEs,
  clockLabel,
}: CanvasLyricsShowcaseProps) {
  const [releaseIdx, setReleaseIdx] = useState(4); // Tidal Indigo
  const [canvasLayout, setCanvasLayout] = useState<CanvasLayout>('original');
  const [canvasBgMode, setCanvasBgMode] =
    useState<CanvasBackgroundMode>('spotify-canvas');
  const [lyricStyle, setLyricStyle] =
    useState<LyricStylePreset>('cinematic-3d');
  const [showOverlayLyrics, setShowOverlayLyrics] = useState(true);
  const [offsetMs, setOffsetMs] = useState(0);
  const [activeLyricLine, setActiveLyricLine] = useState(1);

  const release = LANDING_DEMO_RELEASES[releaseIdx];
  const paletteGlow = release.palette.glow.join(', ');
  const palettePrimary = release.palette.primary.join(', ');
  const paletteDeep = (release.palette.deep ?? [10, 12, 18]).join(', ');

  const currentLayoutMeta =
    LANDING_CANVAS_LAYOUTS.find((l) => l.id === canvasLayout) ??
    LANDING_CANVAS_LAYOUTS[0];
  const currentLyricMeta =
    LANDING_LYRIC_STYLES.find((s) => s.id === lyricStyle) ??
    LANDING_LYRIC_STYLES[1];

  return (
    <section
      id="canvas-lyrics"
      className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-10"
    >
      <ScrollReveal>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-white/55">
              {isEs ? 'Canvas y letras' : 'Canvas & Lyrics'}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              {isEs
                ? 'Spotify Canvas y letras sincronizadas por LRCLIB.'
                : 'Spotify Canvas loops and LRCLIB synced lyrics.'}
            </h2>
            <p className="text-sm sm:text-base text-[#A1A6B5] leading-relaxed">
              {isEs
                ? 'Cinco encuadres reales de escritorio para Canvas, respaldo automático con fondo reactivo a la carátula y seis estilos tipográficos calibrables con precisión de 50 ms.'
                : 'Five real desktop Canvas layouts, automatic reactive artwork fallback, and six lyric animation styles with 50 ms offset calibration.'}
            </p>
          </div>

          {/* Album tint selector */}
          <div className="flex flex-wrap items-center gap-2">
            {LANDING_DEMO_RELEASES.slice(0, 5).map((item, idx) => {
              const active = idx === releaseIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setReleaseIdx(idx)}
                  aria-label={item.album}
                  className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full border text-[11px] transition-all ${
                    active
                      ? 'bg-white/[0.12] border-white/30 text-white'
                      : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  <img
                    src={item.artwork}
                    alt={item.album}
                    loading="lazy"
                    decoding="async"
                    className="w-4 h-4 rounded-full object-cover"
                  />
                  <span>{item.album}</span>
                </button>
              );
            })}
          </div>
        </div>
      </ScrollReveal>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel 1: Spotify Canvas + 5 Real Layouts + Reactive Fallback */}
        <ScrollReveal delayMs={40}>
          <div className="h-full rounded-[26px] border border-white/[0.1] bg-[#0B0D12]/90 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    {isEs
                      ? '5 diseños de Spotify Canvas'
                      : '5 Real Canvas Layouts'}
                  </h3>
                  <p className="text-xs text-white/55">
                    {isEs ? currentLayoutMeta.descEs : currentLayoutMeta.descEn}
                  </p>
                </div>

                {/* Background Type Toggle */}
                <div className="inline-flex rounded-xl bg-black/50 border border-white/10 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCanvasBgMode('spotify-canvas')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                      canvasBgMode === 'spotify-canvas'
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <Film className="w-3 h-3" />
                    <span>Canvas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasBgMode('reactive')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                      canvasBgMode === 'reactive'
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isEs ? 'Reactivo' : 'Reactive'}</span>
                  </button>
                </div>
              </div>

              {/* 5 Real CanvasLayout Selectors */}
              <div className="flex flex-wrap gap-1.5">
                {LANDING_CANVAS_LAYOUTS.map((layout) => {
                  const active = canvasLayout === layout.id;
                  return (
                    <button
                      key={layout.id}
                      type="button"
                      onClick={() => setCanvasLayout(layout.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors min-h-[36px] ${
                        active
                          ? 'bg-white/[0.14] border-white/30 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-white/60 hover:text-white'
                      }`}
                    >
                      {isEs ? layout.nameEs : layout.nameEn}
                    </button>
                  );
                })}
              </div>

              {/* Live Spatial Canvas Stage Preview */}
              <div
                className="relative h-64 sm:h-72 rounded-2xl overflow-hidden border border-white/[0.12] flex items-center justify-center transition-all duration-500"
                style={{
                  background: `linear-gradient(155deg, rgba(${paletteDeep}, 0.98) 0%, #06070A 100%)`,
                }}
              >
                {/* Ambient Background Layer */}
                <img
                  src={release.artwork}
                  alt=""
                  aria-hidden="true"
                  className={`absolute inset-0 w-full h-full object-cover transition-all duration-700 ${
                    canvasBgMode === 'reactive'
                      ? 'opacity-50 blur-3xl scale-125'
                      : canvasLayout === 'fullscreen'
                        ? 'opacity-65 scale-105 animate-vybe-ken-burns'
                        : canvasLayout === 'diffuse'
                          ? 'opacity-55 blur-xl scale-115'
                          : 'opacity-30 blur-2xl scale-110'
                  }`}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      canvasBgMode === 'reactive'
                        ? `radial-gradient(circle at 38% 42%, rgba(${paletteGlow}, 0.42), rgba(${palettePrimary}, 0.18) 55%, rgba(6,7,10,0.82))`
                        : 'linear-gradient(180deg, rgba(6,7,10,0.28) 0%, rgba(6,7,10,0.75) 100%)',
                  }}
                />

                {/* Layout-Accurate Composition */}
                {canvasBgMode === 'reactive' ? (
                  <div className="relative z-10 text-center px-6 space-y-2">
                    <p className="font-clock text-3xl text-white/80 tabular-nums">
                      {clockLabel}
                    </p>
                    <p className="font-display text-lg sm:text-xl font-semibold text-white">
                      “{isEs ? release.lyrics[1].es : release.lyrics[1].en}”
                    </p>
                    <p className="text-[11px] text-white/55">
                      {isEs
                        ? 'Shader WebGL reactivo adaptado a la carátula'
                        : 'Artwork-adaptive WebGL reactive backdrop'}
                    </p>
                  </div>
                ) : canvasLayout === 'original' ? (
                  <div className="relative z-10 flex items-center justify-center w-full h-full p-4">
                    <div className="h-full aspect-[9/16] rounded-xl overflow-hidden border border-white/25 shadow-2xl relative">
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-full h-full object-cover animate-vybe-ken-burns"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/80 to-transparent text-center">
                        <p className="text-[11px] font-semibold text-white truncate">
                          {release.title}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : canvasLayout === 'lateral' ? (
                  <div className="relative z-10 grid grid-cols-[100px_1fr] sm:grid-cols-[118px_1fr] items-center gap-4 w-full h-full px-5 py-4">
                    <div className="h-full max-h-[210px] aspect-[9/16] rounded-xl overflow-hidden border border-white/25 shadow-xl mx-auto">
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-full h-full object-cover animate-vybe-ken-burns"
                      />
                    </div>
                    <div className="space-y-2 text-left">
                      <p className="font-clock text-2xl text-white/80 tabular-nums">
                        {clockLabel}
                      </p>
                      <p className="font-display text-base sm:text-lg font-semibold text-white leading-snug">
                        “{isEs ? release.lyrics[1].es : release.lyrics[1].en}”
                      </p>
                      <p className="text-[11px] text-white/60">
                        {release.artist} · {release.album}
                      </p>
                    </div>
                  </div>
                ) : canvasLayout === 'diffuse' ? (
                  <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 space-y-2.5">
                    <div
                      className="w-28 h-28 rounded-full overflow-hidden opacity-75 blur-[1px] border border-white/20"
                      style={{
                        boxShadow: `0 0 60px rgba(${paletteGlow}, 0.55)`,
                      }}
                    >
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="font-display text-lg sm:text-xl font-semibold text-white">
                      “{isEs ? release.lyrics[1].es : release.lyrics[1].en}”
                    </p>
                  </div>
                ) : canvasLayout === 'stage' ? (
                  <div className="relative z-10 w-full h-full flex flex-col items-center justify-between py-4 px-5">
                    <p className="font-clock text-3xl text-white/85 tabular-nums">
                      {clockLabel}
                    </p>
                    <div className="w-full max-w-[260px] h-28 rounded-xl overflow-hidden border border-white/20 shadow-2xl relative">
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-full h-full object-cover animate-vybe-ken-burns"
                      />
                      <div className="absolute inset-0 bg-black/30 flex items-center justify-center px-3 text-center">
                        <p className="font-display text-sm font-semibold text-white">
                          {isEs ? release.lyrics[1].es : release.lyrics[1].en}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-white/55">
                      {release.title} · {release.artist}
                    </p>
                  </div>
                ) : (
                  <div className="relative z-10 text-center px-6 space-y-2">
                    <p className="font-display text-xl sm:text-2xl font-bold text-white drop-shadow">
                      {isEs ? release.lyrics[1].es : release.lyrics[1].en}
                    </p>
                    <p className="text-xs text-white/70">
                      {release.title} · {release.artist}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] text-white/50 leading-relaxed">
              {isEs
                ? 'Nota real: Spotify Canvas se muestra cuando el tema dispone de vídeo Canvas autorizado; si no existe o prefieres calma visual, VYBE cambia automáticamente al fondo reactivo.'
                : 'Real behavior: Spotify Canvas plays when an authorized Canvas loop is available for the track; otherwise VYBE switches cleanly to the artwork-reactive backdrop.'}
            </p>
          </div>
        </ScrollReveal>

        {/* Panel 2: LRCLIB Synced Lyrics Engine + 6 Styles + 50ms Calibration */}
        <ScrollReveal delayMs={100}>
          <div className="h-full rounded-[26px] border border-white/[0.1] bg-[#0B0D12]/90 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    {isEs
                      ? 'Motor de letras LRCLIB'
                      : 'LRCLIB Synced Lyrics Engine'}
                  </h3>
                  <p className="text-xs text-white/55">
                    {isEs ? currentLyricMeta.descEs : currentLyricMeta.descEn}
                  </p>
                </div>

                {/* Quick Mic Toggle + 50ms Offset Calibration */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowOverlayLyrics((v) => !v)}
                    aria-label={
                      isEs
                        ? 'Alternar letras sobre Canvas'
                        : 'Toggle Canvas lyric overlay'
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] border transition-colors ${
                      showOverlayLyrics
                        ? 'bg-white/15 border-white/25 text-white'
                        : 'bg-black/40 border-white/10 text-white/55 hover:text-white'
                    }`}
                  >
                    {showOverlayLyrics ? (
                      <Mic2 className="w-3.5 h-3.5" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5" />
                    )}
                    <span>{showOverlayLyrics ? 'On' : 'Off'}</span>
                  </button>

                  <div className="inline-flex items-center rounded-xl bg-black/45 border border-white/10 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOffsetMs((m) => m - 50)}
                      aria-label="-50ms"
                      className="p-1.5 text-white/65 hover:text-white transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-1.5 font-mono tabular-nums text-white/85">
                      {offsetMs >= 0 ? `+${offsetMs}` : offsetMs}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => setOffsetMs((m) => m + 50)}
                      aria-label="+50ms"
                      className="p-1.5 text-white/65 hover:text-white transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              {/* 6 Real Lyric Animation Presets */}
              <div className="flex flex-wrap gap-1.5">
                {LANDING_LYRIC_STYLES.map((styleItem) => {
                  const active = lyricStyle === styleItem.id;
                  return (
                    <button
                      key={styleItem.id}
                      type="button"
                      onClick={() => setLyricStyle(styleItem.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors min-h-[36px] ${
                        active
                          ? 'bg-white/[0.14] border-white/30 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-white/60 hover:text-white'
                      }`}
                    >
                      {isEs ? styleItem.nameEs : styleItem.nameEn}
                    </button>
                  );
                })}
              </div>

              {/* Interactive Lyrics Preview Stage */}
              <div
                className="relative h-64 sm:h-72 rounded-2xl overflow-hidden border border-white/[0.12] px-5 py-6 flex flex-col justify-center gap-3 transition-all duration-500"
                style={{
                  background: `radial-gradient(circle at 50% 45%, rgba(${paletteGlow}, 0.16), rgba(6,7,10,0.96) 72%)`,
                }}
              >
                {!showOverlayLyrics ? (
                  <div className="text-center space-y-2">
                    <MicOff className="w-6 h-6 text-white/40 mx-auto" />
                    <p className="text-sm font-medium text-white/75">
                      {isEs
                        ? 'Letras ocultas temporalmente'
                        : 'Lyrics overlay hidden'}
                    </p>
                    <p className="text-xs text-white/45">
                      {isEs
                        ? 'El botón de micrófono te deja ver el Canvas limpio cuando una canción no tiene letra o prefieres solo vídeo.'
                        : 'Use the quick Mic toggle whenever you want an unobstructed Canvas.'}
                    </p>
                  </div>
                ) : (
                  <div
                    className="space-y-2.5"
                    style={{ perspective: '760px' }}
                  >
                    {release.lyrics.map((line, idx) => {
                      const isActive = idx === activeLyricLine;
                      const distance = idx - activeLyricLine;

                      const baseScale =
                        lyricStyle === 'curved-carousel'
                          ? isActive
                            ? 1.04
                            : 0.9
                          : lyricStyle === 'cinematic-3d'
                            ? isActive
                              ? 1.06
                              : 0.89
                            : isActive
                              ? 1.06
                              : 0.88;

                      const transformStyle =
                        lyricStyle === 'curved-carousel'
                          ? `rotateX(${distance * -11}deg) translateZ(${isActive ? 18 : -16}px) scale(${baseScale})`
                          : lyricStyle === 'cinematic-3d'
                            ? `translateZ(${isActive ? 24 : -20}px) scale(${baseScale})`
                            : `scale(${baseScale})`;

                      return (
                        <button
                          key={line.timeLabel}
                          type="button"
                          onClick={() => setActiveLyricLine(idx)}
                          className={`w-full text-center transition-[transform,opacity] duration-300 px-4 py-1.5 rounded-xl ${
                            lyricStyle === 'floating-depth' && isActive
                              ? 'vybe-liquid-glass-card border-white/25'
                              : ''
                          }`}
                          style={{
                            transform: transformStyle,
                            opacity: isActive ? 1 : 0.4,
                          }}
                        >
                          <span
                            className={`block font-display text-base sm:text-lg leading-[1.32] px-1 py-[0.04em] transition-colors duration-300 ${
                              isActive ? 'font-bold' : 'font-medium'
                            }`}
                            style={{
                              color:
                                isActive && lyricStyle === 'karaoke-glow'
                                  ? release.musicTheme.accent
                                  : '#FFFFFF',
                              textShadow:
                                isActive && lyricStyle === 'karaoke-glow'
                                  ? `0 0 22px rgba(${paletteGlow}, 0.72)`
                                  : isActive &&
                                      lyricStyle === 'cinematic-reveal'
                                    ? `0 4px 20px rgba(${paletteGlow}, 0.4)`
                                    : undefined,
                            }}
                          >
                            {isEs ? line.es : line.en}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] text-white/50 leading-relaxed">
              {isEs
                ? 'Haz clic en cualquier verso para saltar en la línea temporal · También incluye selector manual de versiones LRCLIB guardado por canción.'
                : 'Tap any lyric line to jump · Also includes manual LRCLIB candidate selection and per-track saved timing offsets.'}
            </p>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
