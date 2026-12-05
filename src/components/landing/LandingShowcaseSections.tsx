import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Film,
  Heart,
  Layers,
  ListMusic,
  Monitor,
  Music2,
  Pause,
  Play,
  Sliders,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import albumChrome from '../../assets/images/album_chrome_horizon_1796294970730.jpg';
import albumEclipse from '../../assets/images/album_eclipse_violet_1796294971623.jpg';
import albumMoss from '../../assets/images/album_moss_nocturne_1796294969976.jpg';
import albumSolstice from '../../assets/images/album_solstice_amber_1796294968843.jpg';
import albumTidal from '../../assets/images/album_tidal_indigo_1796294969162.jpg';
import albumVermilion from '../../assets/images/album_vermilion_echo_1796294969331.jpg';
import {
  ClockFontStyle,
  LayoutPresetId,
  LyricStylePreset,
  VisualMode,
} from '../../types/music';
import { VybeLogo } from '../VybeLogo';
import { useSurfaceSpotlight } from './LandingCursorGlow';
import { ScrollReveal } from './ScrollReveal';

export interface DemoTrackItem {
  id: string;
  title: string;
  duration: string;
}

export interface DemoRelease {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  artwork: string;
  duration: string;
  glow: string;
  lyricsEn: string[];
  lyricsEs: string[];
  tracklist: DemoTrackItem[];
}

export const LANDING_DEMO_RELEASES: DemoRelease[] = [
  {
    id: 'eclipse',
    title: 'Midnight Horizon',
    artist: 'Velvet Meridian',
    album: 'Eclipse Violet',
    year: '2025',
    artwork: albumEclipse,
    duration: '03:42',
    glow: '121, 105, 245',
    lyricsEn: [
      'Static drifts across the violet glass',
      'Every pulse holds the midnight frame',
      'We trace the echoes until dawn arrives',
      'Turn the dial and let the room ignite',
    ],
    lyricsEs: [
      'La estática cruza el cristal violeta',
      'Cada pulso sostiene la escena nocturna',
      'Seguimos el eco hasta que llegue el alba',
      'Sube el brillo y deja arder la sala',
    ],
    tracklist: [
      { id: 'ec-1', title: 'Violet Prelude', duration: '02:14' },
      { id: 'ec-2', title: 'Midnight Horizon', duration: '03:42' },
      { id: 'ec-3', title: 'Glass Resonance', duration: '04:08' },
      { id: 'ec-4', title: 'Afterlight Fade', duration: '03:51' },
    ],
  },
  {
    id: 'chrome',
    title: 'Chrome Reflections',
    artist: 'Kaito & Solaris',
    album: 'Chrome Horizon',
    year: '2024',
    artwork: albumChrome,
    duration: '03:28',
    glow: '121, 105, 245',
    lyricsEn: [
      'Mirrors bend the skyline after rain',
      'Subtle rhythms lock into the pulse',
      'Nothing crowded, only light and space',
      'Carry every note into tomorrow',
    ],
    lyricsEs: [
      'Los reflejos doblan la ciudad tras llover',
      'El ritmo encaja limpio en cada pulso',
      'Sin ruido extra, solo luz y espacio',
      'Lleva cada nota hacia mañana',
    ],
    tracklist: [
      { id: 'ch-1', title: 'Chrome Reflections', duration: '03:28' },
      { id: 'ch-2', title: 'Neon Rainwalk', duration: '03:55' },
      { id: 'ch-3', title: 'Mirror Skyline', duration: '04:19' },
    ],
  },
  {
    id: 'solstice',
    title: 'Amber Afterglow',
    artist: 'Solstice Collective',
    album: 'Solstice Amber',
    year: '2025',
    artwork: albumSolstice,
    duration: '04:05',
    glow: '180, 118, 72',
    lyricsEn: [
      'Warm bronze fades behind obsidian walls',
      'Analog chords bloom in slow motion',
      'Time stretches cleanly across the stage',
      'Stay inside the amber resonance',
    ],
    lyricsEs: [
      'El bronce cálido se funde en obsidiana',
      'Acordes suaves florecen sin prisa',
      'El tiempo se estira limpio en el escenario',
      'Quédate dentro del eco ámbar',
    ],
    tracklist: [
      { id: 'so-1', title: 'First Dusk', duration: '03:11' },
      { id: 'so-2', title: 'Amber Afterglow', duration: '04:05' },
      { id: 'so-3', title: 'Obsidian Tape', duration: '03:44' },
    ],
  },
  {
    id: 'vermilion',
    title: 'Vermilion Echo',
    artist: 'Mireia Vance',
    album: 'Vermilion Echo',
    year: '2024',
    artwork: albumVermilion,
    duration: '03:19',
    glow: '186, 62, 112',
    lyricsEn: [
      'Crimson ripples cross the quiet floor',
      'Voices climb above the bassline glow',
      'Every frame stays centered in the dark',
      'Feel the cadence settle in your chest',
    ],
    lyricsEs: [
      'Ondas carmesí cruzan la sala en calma',
      'La voz asciende sobre el bajo vivo',
      'Cada plano sigue centrado en la noche',
      'Siente el pulso asentarse en el aire',
    ],
    tracklist: [
      { id: 've-1', title: 'Vermilion Echo', duration: '03:19' },
      { id: 've-2', title: 'Pulse Beneath', duration: '03:37' },
      { id: 've-3', title: 'Silent Cadence', duration: '04:10' },
    ],
  },
  {
    id: 'moss',
    title: 'Nocturne Canopy',
    artist: 'Elias Thorne',
    album: 'Moss Nocturne',
    year: '2025',
    artwork: albumMoss,
    duration: '04:12',
    glow: '94, 152, 134',
    lyricsEn: [
      'Soft velvet haze over midnight strings',
      'Quiet footsteps on the dark terrace',
      'Lyrics glide before the chorus lands',
      'Let the ambient light carry the song',
    ],
    lyricsEs: [
      'Bruma suave sobre cuerdas nocturnas',
      'Pasos lentos en la terraza oscura',
      'La letra fluye antes de entrar el coro',
      'Deja que la luz ambiental guíe la canción',
    ],
    tracklist: [
      { id: 'mo-1', title: 'Terrace Dew', duration: '02:58' },
      { id: 'mo-2', title: 'Nocturne Canopy', duration: '04:12' },
      { id: 'mo-3', title: 'Velvet Strings', duration: '03:49' },
    ],
  },
  {
    id: 'tidal',
    title: 'Deep Velvet Drift',
    artist: 'Nora Halcyon',
    album: 'Tidal Indigo',
    year: '2024',
    artwork: albumTidal,
    duration: '03:54',
    glow: '104, 88, 224',
    lyricsEn: [
      'Currents pull beneath the silver night',
      'Slowly floating through deep violet haze',
      'Every measure finds its quiet center',
      'Hold the stillness while the chords expand',
    ],
    lyricsEs: [
      'La corriente tira bajo la noche gris',
      'Flotando lento entre bruma violeta',
      'Cada compás encuentra su centro exacto',
      'Sostén la calma mientras abre el acorde',
    ],
    tracklist: [
      { id: 'ti-1', title: 'Silver Current', duration: '03:22' },
      { id: 'ti-2', title: 'Deep Velvet Drift', duration: '03:54' },
      { id: 'ti-3', title: 'Indigo Stillness', duration: '04:26' },
    ],
  },
];

const STAGE_THEME_PALETTES = [
  { id: 'violet', es: 'Violeta VYBE', en: 'VYBE Violet', hex: '#4A3BD1', rgb: '74, 59, 209' },
  { id: 'amethyst', es: 'Amatista', en: 'Amethyst', hex: '#7969F5', rgb: '121, 105, 245' },
  { id: 'rose', es: 'Carmesí', en: 'Crimson', hex: '#BA3E70', rgb: '186, 62, 112' },
  { id: 'amber', es: 'Ámbar', en: 'Amber Dusk', hex: '#B47648', rgb: '180, 118, 72' },
  { id: 'moss', es: 'Musgo', en: 'Nocturne Moss', hex: '#5E9886', rgb: '94, 152, 134' },
] as const;

const CLOCK_STYLE_CLASSES: Record<ClockFontStyle, string> = {
  'cinematic-thin': 'font-clock font-extralight tracking-[0.06em]',
  'crystal-glass': 'font-clock font-light tracking-[0.08em] text-[#F8F7FF]/85',
  'neon-glow': 'font-clock-neon font-normal tracking-[0.06em]',
  'digital-minimal': 'font-clock-mono font-normal tracking-[0.04em]',
  'bold-modern': 'font-display font-bold tracking-[-0.02em]',
  'classic-elegant': 'font-clock-serif font-medium tracking-[0.02em]',
};

const SHOWCASE_PRESETS: {
  id: LayoutPresetId;
  enName: string;
  esName: string;
  enTag: string;
  esTag: string;
  layoutKind: 'carousel' | 'centered' | 'nocturne' | 'orbit' | 'studio' | 'hub';
}[] = [
  {
    id: 'cinematic-minimal',
    enName: 'Cinematic Minimal',
    esName: 'Minimalista cinematográfico',
    enTag: 'Top-center clock, 3D coverflow carousel, floating left queue, and glass console bar.',
    esTag: 'Reloj superior centrado, carrusel 3D, cola izquierda flotante y barra consola.',
    layoutKind: 'carousel',
  },
  {
    id: 'ultra-minimal',
    enName: 'Ultra Minimal',
    esName: 'Ultra minimalista',
    enTag: 'Unboxed transparent transport floating directly over artwork and ambient light.',
    esTag: 'Controles transparentes sin marcos flotando sobre la carátula y la luz ambiental.',
    layoutKind: 'centered',
  },
  {
    id: 'aether',
    enName: 'Aether',
    esName: 'Éter',
    enTag: 'Gallery framing with centered square artwork and a slim Floating Pill bar.',
    esTag: 'Marco de galería con carátula cuadrada centrada y barra Floating Pill.',
    layoutKind: 'centered',
  },
  {
    id: 'nocturne',
    enName: 'Nocturne',
    esName: 'Nocturno',
    enTag: 'Architectural serif clock, right-docked queue, and wide Cinematic Dock bar.',
    esTag: 'Reloj serif arquitectónico, cola a la derecha y base Cinematic Dock amplia.',
    layoutKind: 'nocturne',
  },
  {
    id: 'orbit-player',
    enName: 'Orbit Player',
    esName: 'Reproductor orbital',
    enTag: 'Circular focal artwork with progress ring and synchronized orbiting releases.',
    esTag: 'Disco central circular con anillo de progreso y lanzamientos orbitales.',
    layoutKind: 'orbit',
  },
  {
    id: 'floating-studio',
    enName: 'Floating Studio',
    esName: 'Estudio flotante',
    enTag: 'Multi-panel console uniting 3D carousel, queue, now-playing card, and live lyrics.',
    esTag: 'Consola multipanel con carrusel 3D, cola, tarjeta activa y letras en vivo.',
    layoutKind: 'studio',
  },
  {
    id: 'music-hub',
    enName: 'Music Hub',
    esName: 'Centro musical',
    enTag: 'Discovery explorer with source filter, live search console, and queued tracks.',
    esTag: 'Explorador musical con selector de fuente, búsqueda en vivo y cola de reproducción.',
    layoutKind: 'hub',
  },
];

const LYRIC_STYLE_OPTIONS: {
  id: LyricStylePreset;
  en: string;
  es: string;
}[] = [
  { id: 'curved-carousel', en: 'Curved 3D', es: 'Cilindro 3D' },
  { id: 'cinematic-3d', en: 'Depth Zoom', es: 'Zoom Z' },
  { id: 'floating-depth', en: 'Floating Cards', es: 'Tarjetas' },
  { id: 'cinematic-reveal', en: 'Reveal Sweep', es: 'Barrido' },
  { id: 'smooth-flow', en: 'Continuous Flow', es: 'Flujo continuo' },
  { id: 'karaoke-glow', en: 'Karaoke Neon', es: 'Karaoke neón' },
];

export function InteractiveStageShowcase({
  isEs,
  clockLabel,
}: {
  isEs: boolean;
  clockLabel: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewMode, setPreviewMode] = useState<VisualMode>('normal');
  const [backdropKind, setBackdropKind] = useState<'canvas' | 'reactive'>('canvas');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [previewClockStyle, setPreviewClockStyle] =
    useState<ClockFontStyle>('cinematic-thin');
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [activeLyricIdx, setActiveLyricIdx] = useState(1);
  const [progressPct, setProgressPct] = useState(44);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const spotlight = useSurfaceSpotlight();

  useEffect(() => {
    if (!isPreviewPlaying) return;
    const id = window.setInterval(() => {
      setActiveLyricIdx((prev) => (prev + 1) % 4);
      setProgressPct((prev) => (prev >= 94 ? 14 : prev + 4));
    }, 2600);
    return () => window.clearInterval(id);
  }, [isPreviewPlaying]);

  const currentRelease = LANDING_DEMO_RELEASES[activeIndex];
  const currentLyrics = isEs ? currentRelease.lyricsEs : currentRelease.lyricsEn;
  const activePalette = STAGE_THEME_PALETTES[paletteIdx];
  const totalReleases = LANDING_DEMO_RELEASES.length;

  return (
    <section
      id="showcase"
      className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24"
    >
      <ScrollReveal>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8 sm:mb-10">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#B9AEFF]">
              {isEs
                ? 'Demo interactiva en vivo · Vista previa de ejemplo'
                : 'Live Interactive Demo · Preview Stage'}
            </p>
            <h2
              className="font-display font-semibold tracking-tight text-[#F8F7FF] text-balance"
              style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.75rem)' }}
            >
              {isEs
                ? 'Prueba el reproductor VYBE directamente en esta página.'
                : 'Experience how VYBE responds in every listening mode.'}
            </h2>
          </div>
          <p className="text-sm text-[#A7A2B8] max-w-md leading-relaxed">
            {isEs
              ? 'Demostración interactiva independiente del reproductor conectado a Spotify. Alterna modos visuales, paleta de color, fondo reactivo y reloj al instante.'
              : 'Self-contained preview stage separate from the connected Spotify player. Switch visual modes, backdrop style, color palette, and clock typography live.'}
          </p>
        </div>

        {/* 3D Perspective Stage Container */}
        <div
          {...spotlight}
          className="relative rounded-[28px] border border-[#B9AEFF]/15 bg-[#100D19]/90 overflow-hidden shadow-[0_36px_110px_rgba(0,0,0,0.85),0_0_70px_-24px_rgba(74,59,209,0.45)]"
          style={{
            backgroundImage:
              'radial-gradient(520px circle at var(--vybe-spot-x, 50%) var(--vybe-spot-y, 20%), rgba(121, 105, 245, 0.11), transparent 65%)',
          }}
        >
          {/* Interactive Controls Toolbar */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#08070D]/65">
            <div className="flex items-center gap-2.5 min-w-0">
              <VybeLogo size="xs" withWordmark />
              <span aria-hidden="true" className="text-[#A7A2B8]/40">
                ·
              </span>
              <span className="text-xs text-[#A7A2B8] truncate">
                {isEs ? 'Vista previa interactiva' : 'Interactive Preview'} ·{' '}
                {currentRelease.album}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {/* Visual Mode Selector */}
              <div
                role="group"
                aria-label={isEs ? 'Modo visual' : 'Preview visual mode'}
                className="flex items-center p-1 rounded-xl bg-[#08070D]/80 border border-white/[0.09] overflow-x-auto no-scrollbar max-w-full"
              >
                {(
                  [
                    { id: 'normal', en: 'Normal 3D', es: 'Normal 3D' },
                    {
                      id: 'canvas-lyrics',
                      en: 'Canvas + Lyrics',
                      es: 'Lienzo + Letras',
                    },
                    { id: 'lyrics-only', en: 'Lyrics Only', es: 'Solo letras' },
                  ] as { id: VisualMode; en: string; es: string }[]
                ).map((modeOpt) => (
                  <button
                    key={modeOpt.id}
                    type="button"
                    onClick={() => setPreviewMode(modeOpt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 whitespace-nowrap shrink-0 ${
                      previewMode === modeOpt.id
                        ? 'text-[#F8F7FF] shadow-lg'
                        : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                    }`}
                    style={
                      previewMode === modeOpt.id
                        ? { backgroundColor: activePalette.hex }
                        : undefined
                    }
                  >
                    {isEs ? modeOpt.es : modeOpt.en}
                  </button>
                ))}
              </div>

              {/* Backdrop Mode: Canvas Loop vs Reactive Visualizer */}
              <div
                role="group"
                aria-label={isEs ? 'Tipo de fondo' : 'Backdrop mode'}
                className="flex items-center p-1 rounded-xl bg-[#08070D]/80 border border-white/[0.09]"
              >
                <button
                  type="button"
                  onClick={() => setBackdropKind('canvas')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    backdropKind === 'canvas'
                      ? 'bg-[#21183D] text-[#B9AEFF] border border-[#7969F5]/40'
                      : 'text-[#A7A2B8] hover:text-[#F8F7FF] border border-transparent'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>{isEs ? 'Lienzo' : 'Canvas'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBackdropKind('reactive')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    backdropKind === 'reactive'
                      ? 'bg-[#21183D] text-[#B9AEFF] border border-[#7969F5]/40'
                      : 'text-[#A7A2B8] hover:text-[#F8F7FF] border border-transparent'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isEs ? 'Reactivo' : 'Reactive'}</span>
                </button>
              </div>

              {/* Clock Typography */}
              <div
                role="group"
                aria-label={isEs ? 'Tipografía de reloj' : 'Clock typography'}
                className="flex items-center p-1 rounded-xl bg-[#08070D]/80 border border-white/[0.09] overflow-x-auto no-scrollbar max-w-full"
              >
                {(
                  [
                    { id: 'cinematic-thin', label: 'Thin' },
                    { id: 'classic-elegant', label: 'Serif' },
                    { id: 'digital-minimal', label: 'Mono' },
                  ] as { id: ClockFontStyle; label: string }[]
                ).map((fontOpt) => (
                  <button
                    key={fontOpt.id}
                    type="button"
                    onClick={() => setPreviewClockStyle(fontOpt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 whitespace-nowrap shrink-0 ${
                      previewClockStyle === fontOpt.id
                        ? 'bg-[#21183D] text-[#B9AEFF] border border-[#7969F5]/40'
                        : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                    }`}
                  >
                    {fontOpt.label}
                  </button>
                ))}
              </div>

              {/* Theme Color Swatches */}
              <div
                role="group"
                aria-label={isEs ? 'Paleta de color' : 'Theme color palette'}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-[#08070D]/80 border border-white/[0.09]"
              >
                {STAGE_THEME_PALETTES.map((pal, idx) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => setPaletteIdx(idx)}
                    aria-label={isEs ? pal.es : pal.en}
                    title={isEs ? pal.es : pal.en}
                    className={`w-4 h-4 rounded-full transition-transform ${
                      paletteIdx === idx
                        ? 'scale-125 ring-2 ring-[#F8F7FF]'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: pal.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Stage Viewport */}
          <div
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                touchStartRef.current = { x: e.clientX, y: e.clientY };
              }
            }}
            onPointerUp={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              if (!start || e.pointerType !== 'touch') return;
              const dx = e.clientX - start.x;
              if (Math.abs(dx) > 40) {
                setActiveIndex(
                  (i) => (i + (dx < 0 ? 1 : -1) + totalReleases) % totalReleases
                );
              }
            }}
            className="relative min-h-[460px] sm:min-h-[540px] flex flex-col justify-between p-4 sm:p-8 overflow-hidden transition-all duration-700"
            style={{
              background:
                backdropKind === 'reactive'
                  ? `radial-gradient(circle at 50% 42%, rgba(${activePalette.rgb}, 0.34), rgba(${currentRelease.glow}, 0.18) 38%, #08070D 84%)`
                  : `radial-gradient(circle at 50% 42%, rgba(${currentRelease.glow}, 0.24), rgba(33, 24, 61, 0.36) 38%, #08070D 84%)`,
            }}
          >
            {/* Simulated Reactive Frequency Shader Bars in Backdrop */}
            {backdropKind === 'reactive' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-44 flex items-end justify-center gap-1.5 px-8 opacity-35"
              >
                {[38, 62, 84, 52, 92, 68, 76, 48, 88, 64, 54, 72, 42, 66].map(
                  (baseH, idx) => (
                    <div
                      key={idx}
                      className="flex-1 max-w-[26px] rounded-t-full transition-all duration-700"
                      style={{
                        height: `${isPreviewPlaying ? ((baseH + activeLyricIdx * 7 + idx * 3) % 75) + 22 : 28}%`,
                        background: `linear-gradient(180deg, rgba(${activePalette.rgb}, 0.9), transparent)`,
                      }}
                    />
                  )
                )}
              </div>
            )}

            {/* Top Center Clock */}
            <div className="relative z-10 flex flex-col items-center text-center pt-1">
              <time
                className={`text-5xl sm:text-7xl leading-none text-[#F8F7FF]/95 tabular-nums select-none pl-[0.06em] transition-all duration-300 ${CLOCK_STYLE_CLASSES[previewClockStyle]}`}
                style={{
                  textShadow: `0 0 36px rgba(${activePalette.rgb}, 0.65)`,
                }}
              >
                {clockLabel}
              </time>
              <p className="text-[11px] tracking-[0.22em] uppercase text-[#B9AEFF]/75 mt-2 pl-[0.22em]">
                {backdropKind === 'reactive'
                  ? isEs
                    ? 'Escenario VYBE · Fondo reactivo'
                    : 'VYBE Stage · Reactive Backdrop'
                  : isEs
                    ? 'Escenario VYBE · Vista previa sincronizada'
                    : 'VYBE Stage · Synchronized Preview'}
              </p>
            </div>

            {/* Center Stage Content per Mode */}
            <div className="relative z-10 my-auto py-6 flex items-center justify-center">
              {previewMode === 'normal' && (
                <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[205px_1fr_205px] items-center gap-6">
                  {/* Slim Floating Left Queue Preview */}
                  <div className="hidden lg:flex flex-col gap-2 rounded-2xl bg-[#100D19]/75 backdrop-blur-xl border border-[#B9AEFF]/12 p-3 text-left shadow-xl">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#B9AEFF]/80 px-1">
                      <span>{isEs ? 'Cola' : 'Queue'}</span>
                      <span className="tabular-nums text-[#A7A2B8]">3</span>
                    </div>
                    {LANDING_DEMO_RELEASES.slice(0, 3).map((item, qIdx) => {
                      const isCurr = qIdx === activeIndex % 3;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveIndex(qIdx)}
                          className={`flex items-center gap-2 p-1.5 rounded-xl text-left transition-colors ${
                            isCurr
                              ? 'border'
                              : 'hover:bg-white/[0.05] border border-transparent'
                          }`}
                          style={
                            isCurr
                              ? {
                                  backgroundColor: `rgba(${activePalette.rgb}, 0.28)`,
                                  borderColor: `rgba(${activePalette.rgb}, 0.6)`,
                                }
                              : undefined
                          }
                        >
                          <img
                            src={item.artwork}
                            alt={item.title}
                            className="w-7 h-7 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-[#F8F7FF] truncate">
                              {item.title}
                            </p>
                            <p className="text-[10px] text-[#A7A2B8] truncate">
                              {item.artist}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* True-Centered 3D Album Coverflow */}
                  <div className="flex items-center justify-center gap-3 sm:gap-5">
                    <button
                      type="button"
                      aria-label={isEs ? 'Álbum anterior' : 'Previous release'}
                      onClick={() =>
                        setActiveIndex((i) => (i - 1 + totalReleases) % totalReleases)
                      }
                      className="p-2.5 rounded-full bg-[#100D19]/80 hover:bg-[#21183D] border border-[#B9AEFF]/20 text-[#F8F7FF] transition-colors shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div
                      className="flex items-center justify-center gap-3 sm:gap-5"
                      style={{ perspective: '1000px' }}
                    >
                      {[-1, 0, 1].map((offset) => {
                        const idx = (activeIndex + offset + totalReleases) % totalReleases;
                        const item = LANDING_DEMO_RELEASES[idx];
                        const isCenter = offset === 0;
                        return (
                          <button
                            key={`${item.id}-${offset}`}
                            type="button"
                            onClick={() => setActiveIndex(idx)}
                            className={`relative rounded-2xl overflow-hidden transition-all duration-500 border ${
                              isCenter
                                ? 'w-40 h-40 sm:w-52 sm:h-52 opacity-100 border-[#B9AEFF]/40 z-20'
                                : 'hidden sm:block w-32 h-32 opacity-45 hover:opacity-75 border-white/10 z-10'
                            }`}
                            style={{
                              boxShadow: isCenter
                                ? `0 26px 70px rgba(0,0,0,0.85), 0 0 42px rgba(${activePalette.rgb}, 0.45)`
                                : undefined,
                              transform: isCenter
                                ? 'translate3d(0,0,0) rotateY(0deg)'
                                : offset < 0
                                  ? 'translate3d(10px, 0, -40px) rotateY(22deg) scale(0.92)'
                                  : 'translate3d(-10px, 0, -40px) rotateY(-22deg) scale(0.92)',
                            }}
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
                      aria-label={isEs ? 'Siguiente álbum' : 'Next release'}
                      onClick={() => setActiveIndex((i) => (i + 1) % totalReleases)}
                      className="p-2.5 rounded-full bg-[#100D19]/80 hover:bg-[#21183D] border border-[#B9AEFF]/20 text-[#F8F7FF] transition-colors shrink-0"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Now Playing Mini Card */}
                  <div className="hidden lg:flex flex-col gap-2.5 rounded-2xl bg-[#100D19]/75 backdrop-blur-xl border border-[#B9AEFF]/12 p-3.5 text-left shadow-xl">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#B9AEFF]/80">
                      <span>{isEs ? 'Sonando' : 'Now Playing'}</span>
                      <Heart
                        className="w-3.5 h-3.5"
                        style={{ color: activePalette.hex, fill: activePalette.hex }}
                      />
                    </div>
                    <p className="text-xs font-semibold text-[#F8F7FF] truncate">
                      {currentRelease.title}
                    </p>
                    <p className="text-[11px] text-[#A7A2B8] truncate">
                      {currentRelease.artist}
                    </p>
                    <div className="pt-1 border-t border-white/[0.08] text-[10px] text-[#B9AEFF] truncate">
                      “{currentLyrics[activeLyricIdx]}”
                    </div>
                  </div>
                </div>
              )}

              {previewMode === 'canvas-lyrics' && (
                <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-[210px_1fr] gap-7 items-center">
                  <div
                    className="mx-auto w-44 sm:w-52 aspect-[9/14] rounded-2xl overflow-hidden border border-[#B9AEFF]/25 relative"
                    style={{
                      boxShadow: `0 24px 70px rgba(0,0,0,0.85), 0 0 45px rgba(${activePalette.rgb}, 0.4)`,
                    }}
                  >
                    <img
                      src={currentRelease.artwork}
                      alt={currentRelease.album}
                      className={`w-full h-full object-cover transition-transform duration-[4500ms] ease-out ${
                        isPreviewPlaying ? 'scale-110' : 'scale-100'
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#08070D]/90 via-transparent to-transparent flex items-end p-3.5">
                      <div className="text-left min-w-0">
                        <p className="text-xs font-semibold text-[#F8F7FF] truncate">
                          {currentRelease.title}
                        </p>
                        <p className="text-[11px] text-[#B9AEFF] truncate">
                          {currentRelease.artist}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3.5 text-center md:text-left">
                    {currentLyrics.map((line, idx) => {
                      const isActive = idx === activeLyricIdx;
                      return (
                        <button
                          key={line}
                          type="button"
                          onClick={() => setActiveLyricIdx(idx)}
                          className={`block w-full text-center md:text-left transition-all duration-300 ${
                            isActive
                              ? 'text-xl sm:text-2xl font-display font-semibold text-[#F8F7FF] translate-x-0 md:translate-x-1'
                              : 'text-sm sm:text-base text-[#A7A2B8]/60 hover:text-[#B9AEFF]'
                          }`}
                          style={
                            isActive
                              ? { textShadow: `0 0 28px rgba(${activePalette.rgb}, 0.7)` }
                              : undefined
                          }
                        >
                          {line}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {previewMode === 'lyrics-only' && (
                <div className="w-full max-w-2xl text-center space-y-4">
                  {currentLyrics.map((line, idx) => {
                    const isActive = idx === activeLyricIdx;
                    return (
                      <button
                        key={line}
                        type="button"
                        onClick={() => setActiveLyricIdx(idx)}
                        className={`block w-full transition-all duration-300 ${
                          isActive
                            ? 'text-2xl sm:text-4xl font-display font-semibold text-[#F8F7FF] vybe-lyric-3d'
                            : 'text-base sm:text-lg text-[#A7A2B8]/50 hover:text-[#B9AEFF]'
                        }`}
                        style={
                          isActive
                            ? { textShadow: `0 0 32px rgba(${activePalette.rgb}, 0.65)` }
                            : undefined
                        }
                      >
                        {line}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Simulated Transport Capsule */}
            <div className="relative z-10 max-w-2xl mx-auto w-full space-y-2.5">
              <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${progressPct}%`,
                    background: `linear-gradient(90deg, ${activePalette.hex}, #B9AEFF)`,
                  }}
                />
              </div>

              <div className="rounded-2xl bg-[#100D19]/85 backdrop-blur-xl border border-[#B9AEFF]/15 px-4 py-3 flex items-center justify-between gap-4 shadow-xl">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={currentRelease.artwork}
                    alt={currentRelease.title}
                    className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
                  />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-[#F8F7FF] truncate">
                      {currentRelease.title}
                    </p>
                    <p className="text-[11px] text-[#A7A2B8] truncate">
                      {currentRelease.artist} · {currentRelease.album}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={isEs ? 'Anterior' : 'Previous'}
                    onClick={() =>
                      setActiveIndex((i) => (i - 1 + totalReleases) % totalReleases)
                    }
                    className="p-2 rounded-full text-[#A7A2B8] hover:text-[#F8F7FF] hover:bg-white/10 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      isPreviewPlaying
                        ? isEs
                          ? 'Pausar demostración'
                          : 'Pause preview'
                        : isEs
                          ? 'Reproducir demostración'
                          : 'Play preview'
                    }
                    onClick={() => setIsPreviewPlaying((p) => !p)}
                    className="w-9 h-9 rounded-full text-[#F8F7FF] flex items-center justify-center transition-colors"
                    style={{
                      backgroundColor: activePalette.hex,
                      boxShadow: `0 4px 20px rgba(${activePalette.rgb}, 0.65)`,
                    }}
                  >
                    {isPreviewPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={isEs ? 'Siguiente' : 'Next'}
                    onClick={() => setActiveIndex((i) => (i + 1) % totalReleases)}
                    className="p-2 rounded-full text-[#A7A2B8] hover:text-[#F8F7FF] hover:bg-white/10 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <span className="hidden sm:inline text-[11px] text-[#A7A2B8] tabular-nums shrink-0">
                  01:42 / {currentRelease.duration}
                </span>
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}

export function InteractiveFeatureSuite({
  isEs,
  clockLabel,
}: {
  isEs: boolean;
  clockLabel: string;
}) {
  // Panel A — Immersive Canvas
  const [canvasLayout, setCanvasLayout] = useState<
    'split' | 'overlay' | 'frame' | 'reactive'
  >('split');
  const [canvasShowClock, setCanvasShowClock] = useState(true);

  // Panel B — Customize Your VYBE
  const [selectedPresetIdx, setSelectedPresetIdx] = useState(0);
  const [selectedClockFont, setSelectedClockFont] =
    useState<ClockFontStyle>('cinematic-thin');
  const [clockFormat24, setClockFormat24] = useState(true);
  const [customColorIdx, setCustomColorIdx] = useState(0);
  const [interfaceAesthetic, setInterfaceAesthetic] = useState<
    'glass' | 'obsidian' | 'crisp'
  >('glass');
  const [glassIntensity, setGlassIntensity] = useState(72);

  // Panel C — Animated Lyrics
  const [lyricStyle, setLyricStyle] =
    useState<LyricStylePreset>('curved-carousel');
  const [lyricOffsetMs, setLyricOffsetMs] = useState(0);
  const [activeLyricLine, setActiveLyricLine] = useState(1);

  // Panel D — Interactive 3D Album Carousel + Tracklist
  const [carouselIdx, setCarouselIdx] = useState(0);
  const [selectedTrackIdx, setSelectedTrackIdx] = useState(1);
  const carouselTouchRef = useRef<{ x: number; y: number } | null>(null);

  // Panel E — Personal Music Space
  const [spaceTab, setSpaceTab] = useState<
    'playlists' | 'favorites' | 'albums' | 'artists' | 'preferences'
  >('playlists');
  const [activePlaylistIdx, setActivePlaylistIdx] = useState(0);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({
    eclipse: true,
    solstice: true,
    tidal: true,
  });

  // Reactive Visualizer Accent Panel
  const [vizIntensity, setVizIntensity] = useState<'subtle' | 'balanced' | 'high'>(
    'balanced'
  );

  const spotlight = useSurfaceSpotlight();
  const activePreset = SHOWCASE_PRESETS[selectedPresetIdx];
  const activeColor = STAGE_THEME_PALETTES[customColorIdx];
  const activeCarouselAlbum = LANDING_DEMO_RELEASES[carouselIdx];
  const displayClock = clockFormat24
    ? clockLabel
    : (() => {
        const [hRaw, mRaw] = clockLabel.split(':');
        const hNum = Number(hRaw || 21);
        const h12 = hNum % 12 || 12;
        return `${h12}:${mRaw || '48'}`;
      })();

  const lyricDemoLines = isEs
    ? [
        'Luces violetas dibujan el horizonte',
        'Cada línea respira exactamente a tiempo',
        'Ajusta el desfase al milisegundo real',
        'Seis estilos 3D para sentir la letra',
      ]
    : [
        'Violet light traces the quiet horizon',
        'Every phrase locks seamlessly on beat',
        'Calibrate timing down to the millisecond',
        'Six fluid lyric engines built for motion',
      ];

  const waveHeights =
    vizIntensity === 'subtle'
      ? [22, 34, 42, 28, 46, 32, 38, 26, 40, 30, 24, 36]
      : vizIntensity === 'balanced'
        ? [32, 58, 72, 46, 86, 64, 78, 52, 82, 60, 44, 68]
        : [46, 82, 96, 68, 100, 88, 94, 76, 98, 84, 64, 90];

  const demoPlaylists = isEs
    ? [
        {
          name: 'Sesión Nocturna',
          count: '18 canciones',
          img: albumEclipse,
          tracks: ['Midnight Horizon', 'Deep Velvet Drift', 'Violet Prelude'],
        },
        {
          name: 'Ecos Analógicos',
          count: '24 canciones',
          img: albumSolstice,
          tracks: ['Amber Afterglow', 'Vermilion Echo', 'Chrome Reflections'],
        },
      ]
    : [
        {
          name: 'Midnight Session',
          count: '18 tracks',
          img: albumEclipse,
          tracks: ['Midnight Horizon', 'Deep Velvet Drift', 'Violet Prelude'],
        },
        {
          name: 'Analog Echoes',
          count: '24 tracks',
          img: albumSolstice,
          tracks: ['Amber Afterglow', 'Vermilion Echo', 'Chrome Reflections'],
        },
      ];

  const toggleFavorite = (id: string) => {
    setLikedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      id="features"
      className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-20 sm:space-y-28"
    >
      {/* Section Header */}
      <ScrollReveal>
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#B9AEFF]">
            {isEs ? 'Módulos interactivos' : 'Inside VYBE'}
          </p>
          <h2
            className="font-display font-semibold tracking-tight text-[#F8F7FF] text-balance"
            style={{ fontSize: 'clamp(1.85rem, 3.4vw, 3rem)' }}
          >
            {isEs
              ? 'Explora cada módulo visual y personalizable.'
              : 'Every visual and personal space, ready to explore.'}
          </h2>
        </div>
      </ScrollReveal>

      {/* PANEL A — IMMERSIVE CANVAS */}
      <ScrollReveal>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div
            {...spotlight}
            className="lg:col-span-7 rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-5 sm:p-7 relative overflow-hidden"
            style={{
              backgroundImage:
                'radial-gradient(380px circle at var(--vybe-spot-x, 30%) var(--vybe-spot-y, 30%), rgba(74, 59, 209, 0.2), transparent 65%)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <span className="text-xs font-medium text-[#B9AEFF] tabular-nums">
                A · {isEs ? 'Lienzo inmersivo' : 'Immersive Canvas'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#08070D]/80 border border-white/10">
                  {(
                    [
                      { id: 'split', en: 'Split', es: 'Dividido' },
                      { id: 'overlay', en: 'Fullscreen', es: 'Completa' },
                      { id: 'frame', en: 'Framed', es: 'Marco' },
                      { id: 'reactive', en: 'Reactive', es: 'Reactivo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCanvasLayout(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                        canvasLayout === opt.id
                          ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                          : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                      }`}
                    >
                      {isEs ? opt.es : opt.en}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCanvasShowClock((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    canvasShowClock
                      ? 'bg-[#21183D] border-[#7969F5]/45 text-[#B9AEFF]'
                      : 'bg-[#08070D]/80 border-white/10 text-[#A7A2B8]'
                  }`}
                >
                  {isEs ? 'Reloj' : 'Clock'}
                </button>
              </div>
            </div>

            <div className="relative h-64 sm:h-72 rounded-2xl overflow-hidden border border-white/10 bg-[#08070D] flex flex-col items-center justify-center p-5">
              {/* Background Canvas Glow */}
              <img
                src={canvasLayout === 'reactive' ? albumTidal : albumEclipse}
                alt={isEs ? 'Fondo inmersivo del lienzo' : 'Immersive canvas backdrop'}
                className={`absolute inset-0 w-full h-full object-cover transition-all duration-700 ${
                  canvasLayout === 'overlay'
                    ? 'opacity-55 scale-105'
                    : canvasLayout === 'reactive'
                      ? 'opacity-30 blur-lg scale-110'
                      : 'opacity-20 blur-md scale-110'
                }`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#08070D] via-[#08070D]/45 to-[#21183D]/40" />

              {canvasShowClock && (
                <time className="relative z-10 font-clock text-2xl sm:text-3xl font-light tracking-widest text-[#F8F7FF]/90 tabular-nums mb-3">
                  {clockLabel}
                </time>
              )}

              {canvasLayout === 'split' && (
                <div className="relative z-10 w-full grid grid-cols-[100px_1fr] sm:grid-cols-[125px_1fr] gap-5 items-center">
                  <div className="aspect-[9/14] rounded-xl overflow-hidden border border-[#B9AEFF]/30 shadow-2xl">
                    <img
                      src={albumEclipse}
                      alt={isEs ? 'Bucle vertical de lienzo' : 'Vertical canvas loop'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1.5 text-left">
                    <p className="text-xs text-[#B9AEFF]">Midnight Horizon</p>
                    <p className="font-display text-lg sm:text-xl font-semibold text-[#F8F7FF]">
                      {isEs
                        ? 'Cada pulso sostiene la escena nocturna'
                        : 'Every pulse holds the midnight frame'}
                    </p>
                    <p className="text-xs text-[#A7A2B8]">
                      Velvet Meridian · Eclipse Violet
                    </p>
                  </div>
                </div>
              )}

              {canvasLayout === 'overlay' && (
                <div className="relative z-10 text-center space-y-2 max-w-md">
                  <p className="text-xs tracking-[0.18em] uppercase text-[#B9AEFF]">
                    {isEs ? 'Lienzo pantalla completa' : 'Canvas Fullscreen'}
                  </p>
                  <p className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7FF]">
                    {isEs
                      ? 'La estática cruza el cristal violeta'
                      : 'Static drifts across the violet glass'}
                  </p>
                </div>
              )}

              {canvasLayout === 'frame' && (
                <div className="relative z-10 flex items-center gap-4 rounded-2xl bg-[#100D19]/85 backdrop-blur-xl border border-[#7969F5]/35 p-3.5 shadow-2xl">
                  <img
                    src={albumChrome}
                    alt={isEs ? 'Vista enmarcada' : 'Framed canvas preview'}
                    className="w-16 h-24 rounded-xl object-cover shrink-0"
                  />
                  <div className="space-y-1 text-left">
                    <p className="text-sm font-semibold text-[#F8F7FF]">
                      Chrome Reflections
                    </p>
                    <p className="text-xs text-[#A7A2B8]">Kaito &amp; Solaris</p>
                    <p className="text-[11px] text-[#B9AEFF] pt-1">
                      {isEs ? 'Marco visual 9:16 en bucle' : '9:16 looping visual frame'}
                    </p>
                  </div>
                </div>
              )}

              {canvasLayout === 'reactive' && (
                <div className="relative z-10 w-full max-w-md flex flex-col items-center gap-3">
                  <div className="flex items-end justify-center gap-2 h-16 w-full">
                    {[42, 74, 58, 92, 66, 84, 54, 78, 46].map((bar, i) => (
                      <div
                        key={i}
                        className="w-3 rounded-t-full bg-gradient-to-t from-[#4A3BD1] to-[#B9AEFF]"
                        style={{ height: `${bar}%` }}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-[#B9AEFF]">
                    {isEs
                      ? 'Fondo reactivo sincronizado con la textura del álbum'
                      : 'Reactive backdrop tuned to artwork color'}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#7969F5]">
              <Layers className="w-4 h-4" />
              <span>{isEs ? 'Lienzo inmersivo' : 'Immersive Canvas'}</span>
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F7FF] tracking-tight text-balance">
              {isEs
                ? 'Transforma cada pista en un escenario visual completo.'
                : 'Turn every track into a full-screen visual canvas.'}
            </h3>
            <p className="text-sm sm:text-base text-[#A7A2B8] leading-relaxed">
              {isEs
                ? 'En Lienzo + Letras, alterna al instante entre vídeos en bucle, cinco encuadres de escritorio o un fondo WebGL reactivo detrás del reloj y la letra sincronizada.'
                : 'In Canvas + Lyrics mode, switch effortlessly between looping Canvas frames, five desktop layouts, or an animated reactive shader behind the clock and synced lyrics.'}
            </p>
            <div className="pt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#B9AEFF]/85">
              <span>{isEs ? '5 diseños de lienzo' : '5 dedicated canvas layouts'}</span>
              <span aria-hidden="true">·</span>
              <span>{isEs ? 'Fondo reactivo alternativo' : 'Reactive backdrop fallback'}</span>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* PANEL B — CUSTOMIZE YOUR VYBE */}
      <ScrollReveal>
        <div
          id="layouts"
          className="rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-[1.02fr_1.1fr] gap-8 items-center"
        >
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#7969F5]">
                <Sliders className="w-4 h-4" />
                <span>
                  B · {isEs ? 'Personaliza tu VYBE' : 'Customize Your VYBE'}
                </span>
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F7FF] tracking-tight">
                {isEs
                  ? 'Colores, estilo visual, reloj, 7 diseños e intensidad glass.'
                  : 'Theme colors, aesthetics, 7 layouts, clocks & glassmorphism.'}
              </h3>
              <p className="text-sm text-[#A7A2B8] leading-relaxed">
                {isEs
                  ? 'Ajusta cada detalle visual en directo: cambia el acento cromático, la estética del panel, la tipografía del reloj y el nivel de cristal esmerilado.'
                  : 'Fine-tune every surface live: pick your theme accent, interface aesthetic, layout preset, clock style, and frosted glassmorphism intensity.'}
              </p>
            </div>

            {/* Theme Color & Aesthetic Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#A7A2B8]">
                  {isEs ? 'Color:' : 'Color:'}
                </span>
                {STAGE_THEME_PALETTES.map((pal, idx) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => setCustomColorIdx(idx)}
                    aria-label={isEs ? pal.es : pal.en}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      customColorIdx === idx
                        ? 'scale-125 ring-2 ring-[#F8F7FF]'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: pal.hex }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#08070D]/80 border border-white/10">
                {(
                  [
                    { id: 'glass', en: 'Minimalist Glass', es: 'Cristal' },
                    { id: 'obsidian', en: 'Obsidian Matte', es: 'Obsidiana' },
                    { id: 'crisp', en: 'Crisp Frame', es: 'Marco' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setInterfaceAesthetic(mode.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                      interfaceAesthetic === mode.id
                        ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                        : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                    }`}
                  >
                    {isEs ? mode.es : mode.en}
                  </button>
                ))}
              </div>
            </div>

            {/* 7 Layout Presets */}
            <div className="flex flex-wrap gap-1.5">
              {SHOWCASE_PRESETS.map((preset, idx) => {
                const selected = idx === selectedPresetIdx;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedPresetIdx(idx)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                      selected
                        ? 'text-[#F8F7FF] shadow-lg'
                        : 'bg-[#08070D]/70 border-white/10 text-[#A7A2B8] hover:text-[#F8F7FF] hover:border-[#7969F5]/40'
                    }`}
                    style={
                      selected
                        ? {
                            backgroundColor: activeColor.hex,
                            borderColor: activeColor.hex,
                          }
                        : undefined
                    }
                  >
                    {isEs ? preset.esName : preset.enName}
                  </button>
                );
              })}
            </div>

            {/* Clock & Interactive Glassmorphism Intensity Slider */}
            <div className="rounded-2xl bg-[#08070D]/75 border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#F8F7FF]">
                  {isEs ? activePreset.esName : activePreset.enName}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setClockFormat24(true)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                      clockFormat24
                        ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                        : 'text-[#A7A2B8]'
                    }`}
                  >
                    24h
                  </button>
                  <button
                    type="button"
                    onClick={() => setClockFormat24(false)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                      !clockFormat24
                        ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                        : 'text-[#A7A2B8]'
                    }`}
                  >
                    12h
                  </button>
                </div>
              </div>
              <p className="text-xs text-[#A7A2B8] leading-relaxed">
                {isEs ? activePreset.esTag : activePreset.enTag}
              </p>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.08]">
                {(
                  [
                    { id: 'cinematic-thin', label: 'Thin' },
                    { id: 'crystal-glass', label: 'Glass' },
                    { id: 'neon-glow', label: 'Neon' },
                    { id: 'classic-elegant', label: 'Serif' },
                    { id: 'digital-minimal', label: 'Mono' },
                  ] as { id: ClockFontStyle; label: string }[]
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClockFont(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] transition-colors ${
                      selectedClockFont === c.id
                        ? 'bg-[#21183D] text-[#B9AEFF] border border-[#7969F5]/50'
                        : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Glassmorphism Intensity Slider */}
              <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="landing-glass-slider" className="text-[#A7A2B8]">
                    {isEs ? 'Intensidad glassmorphism' : 'Glassmorphism intensity'}
                  </label>
                  <span className="font-mono text-[#B9AEFF] tabular-nums">
                    {glassIntensity}%
                  </span>
                </div>
                <input
                  id="landing-glass-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={glassIntensity}
                  onChange={(e) => setGlassIntensity(Number(e.target.value))}
                  className="w-full accent-[#4A3BD1] cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Live Customizable Architectural Preview */}
          <div className="rounded-2xl border border-[#B9AEFF]/15 bg-[#08070D] p-5 sm:p-7 aspect-[16/10] flex flex-col justify-between relative overflow-hidden">
            <img
              src={
                activePreset.layoutKind === 'nocturne' ? albumSolstice : albumEclipse
              }
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-30 scale-110"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 transition-all duration-500"
              style={{
                background: `radial-gradient(circle at 50% 45%, rgba(${activeColor.rgb}, 0.36), rgba(8,7,13,0.88) 76%)`,
              }}
            />

            <div className="relative z-10 flex items-center justify-between text-[11px] text-[#A7A2B8]">
              <VybeLogo size="xs" withWordmark />
              <span className="text-[#B9AEFF]">
                {isEs ? activePreset.esName : activePreset.enName}
              </span>
            </div>

            <div className="relative z-10 flex-1 flex items-center justify-center py-3">
              <div
                className="w-full max-w-md rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center gap-3 transition-all duration-300"
                style={{
                  backdropFilter: `blur(${Math.round((glassIntensity / 100) * 24)}px)`,
                  backgroundColor:
                    interfaceAesthetic === 'obsidian'
                      ? `rgba(12, 10, 18, ${0.55 + (glassIntensity / 100) * 0.38})`
                      : `rgba(16, 13, 25, ${0.18 + (glassIntensity / 100) * 0.45})`,
                  border:
                    interfaceAesthetic === 'crisp'
                      ? `1.5px solid rgba(${activeColor.rgb}, 0.7)`
                      : `1px solid rgba(185, 174, 255, ${0.1 + (glassIntensity / 100) * 0.2})`,
                }}
              >
                {activePreset.layoutKind === 'orbit' ? (
                  <div
                    className="w-32 h-32 rounded-full border-2 flex items-center justify-center relative"
                    style={{
                      borderColor: activeColor.hex,
                      boxShadow: `0 0 38px rgba(${activeColor.rgb}, 0.45)`,
                    }}
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden border border-[#B9AEFF]/35">
                      <img
                        src={albumEclipse}
                        alt={isEs ? 'Vista previa orbital' : 'Orbit player layout preview'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : activePreset.layoutKind === 'studio' ||
                  activePreset.layoutKind === 'hub' ? (
                  <div className="w-full grid grid-cols-3 gap-2.5 items-center">
                    <div className="h-24 rounded-xl border border-white/12 bg-[#100D19]/85 p-2 flex flex-col justify-between">
                      <span className="text-[10px] text-[#B9AEFF]">
                        {activePreset.layoutKind === 'hub'
                          ? isEs
                            ? 'Fuentes'
                            : 'Sources'
                          : isEs
                            ? 'Cola'
                            : 'Queue'}
                      </span>
                      <div className="space-y-1.5">
                        <div className="h-1.5 w-4/5 rounded bg-white/20" />
                        <div className="h-1.5 w-3/5 rounded bg-white/10" />
                      </div>
                    </div>
                    <div className="h-28 rounded-xl overflow-hidden border border-[#B9AEFF]/30 shadow-xl">
                      <img
                        src={albumChrome}
                        alt={isEs ? 'Estudio central' : 'Studio center preview'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="h-24 rounded-xl border border-white/12 bg-[#100D19]/85 p-2 flex flex-col justify-center gap-1.5">
                      <div
                        className="h-2 w-full rounded"
                        style={{ backgroundColor: activeColor.hex }}
                      />
                      <div className="h-1.5 w-4/5 rounded bg-white/15" />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2.5">
                    <p
                      className={`text-3xl sm:text-4xl text-[#F8F7FF]/95 tabular-nums ${CLOCK_STYLE_CLASSES[selectedClockFont]}`}
                    >
                      {displayClock}
                    </p>
                    <div className="w-24 h-24 rounded-2xl overflow-hidden border border-[#B9AEFF]/30 shadow-2xl">
                      <img
                        src={
                          activePreset.layoutKind === 'nocturne'
                            ? albumSolstice
                            : albumEclipse
                        }
                        alt={isEs ? 'Carátula central' : 'Stage centerpiece preview'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="relative z-10 mx-auto w-3/4 h-7 rounded-xl border border-white/15 bg-[#100D19]/90 flex items-center justify-between px-3">
              <div className="w-12 h-1.5 rounded bg-white/25" />
              <div
                className="w-4 h-4 rounded-full"
                style={{ backgroundColor: activeColor.hex }}
              />
              <div className="w-10 h-1.5 rounded bg-white/20" />
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* PANEL C — ANIMATED LYRICS */}
      <ScrollReveal>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 space-y-4 order-2 lg:order-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#7969F5]">
              <Disc3 className="w-4 h-4" />
              <span>C · {isEs ? 'Letras animadas' : 'Animated Lyrics'}</span>
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F7FF] tracking-tight text-balance">
              {isEs
                ? 'Letras sincronizadas con seis motores visuales y ajuste fino.'
                : 'Time-synced lyrics with six fluid animation engines.'}
            </h3>
            <p className="text-sm sm:text-base text-[#A7A2B8] leading-relaxed">
              {isEs
                ? 'Impulsado por LRCLIB con buscador manual de versiones, corrección de metadatos y ajuste de desfase por milisegundos para encajar con cualquier edición.'
                : 'Powered by LRCLIB with manual version lookup, metadata editing, and millisecond timing offset calibration so vocals land cleanly on every release.'}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {LYRIC_STYLE_OPTIONS.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setLyricStyle(style.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    lyricStyle === style.id
                      ? 'bg-[#4A3BD1]/30 border-[#7969F5] text-[#F8F7FF]'
                      : 'bg-[#100D19] border-white/10 text-[#A7A2B8] hover:text-[#F8F7FF]'
                  }`}
                >
                  {isEs ? style.es : style.en}
                </button>
              ))}
            </div>
          </div>

          <div
            {...spotlight}
            className="lg:col-span-7 order-1 lg:order-2 rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-5 sm:p-7 space-y-5 relative overflow-hidden"
            style={{
              backgroundImage:
                'radial-gradient(380px circle at var(--vybe-spot-x, 70%) var(--vybe-spot-y, 35%), rgba(121, 105, 245, 0.16), transparent 65%)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
              <span className="text-xs font-medium text-[#B9AEFF] tabular-nums">
                C ·{' '}
                {LYRIC_STYLE_OPTIONS.find((s) => s.id === lyricStyle)?.[
                  isEs ? 'es' : 'en'
                ]}
              </span>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#A7A2B8]">
                  {isEs ? 'Ajuste:' : 'Offset:'}
                </span>
                <button
                  type="button"
                  onClick={() => setLyricOffsetMs((v) => v - 50)}
                  className="px-2 py-1 rounded-lg bg-[#08070D] border border-white/10 text-[#F8F7FF] hover:border-[#7969F5]/60 tabular-nums"
                >
                  -50ms
                </button>
                <span className="font-mono text-[#B9AEFF] tabular-nums min-w-[54px] text-center">
                  {lyricOffsetMs >= 0 ? `+${lyricOffsetMs}` : lyricOffsetMs}ms
                </span>
                <button
                  type="button"
                  onClick={() => setLyricOffsetMs((v) => v + 50)}
                  className="px-2 py-1 rounded-lg bg-[#08070D] border border-white/10 text-[#F8F7FF] hover:border-[#7969F5]/60 tabular-nums"
                >
                  +50ms
                </button>
              </div>
            </div>

            <div className="space-y-3 py-2">
              {lyricDemoLines.map((line, idx) => {
                const isActive = idx === activeLyricLine;
                const dist = Math.abs(idx - activeLyricLine);
                return (
                  <button
                    key={line}
                    type="button"
                    onClick={() => setActiveLyricLine(idx)}
                    className={`w-full text-left px-4 py-2.5 rounded-2xl transition-all duration-300 ${
                      lyricStyle === 'floating-depth' && isActive
                        ? 'bg-[#21183D]/80 border border-[#7969F5]/45 shadow-lg'
                        : isActive
                          ? 'bg-[#4A3BD1]/18 border border-[#4A3BD1]/40'
                          : 'border border-transparent hover:bg-white/[0.03]'
                    }`}
                    style={{
                      transform:
                        lyricStyle === 'cinematic-3d' && isActive
                          ? 'scale(1.02)'
                          : lyricStyle === 'curved-carousel'
                            ? `translateX(${isActive ? 8 : dist * 2}px)`
                            : undefined,
                    }}
                  >
                    <p
                      className={`font-display transition-all duration-300 ${
                        isActive
                          ? lyricStyle === 'karaoke-glow'
                            ? 'text-xl sm:text-2xl font-semibold text-[#B9AEFF]'
                            : 'text-xl sm:text-2xl font-semibold text-[#F8F7FF]'
                          : 'text-sm sm:text-base text-[#A7A2B8]/60'
                      }`}
                      style={
                        isActive && lyricStyle === 'karaoke-glow'
                          ? { textShadow: '0 0 24px rgba(121, 105, 245, 0.85)' }
                          : undefined
                      }
                    >
                      {line}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* PANEL D — INTERACTIVE 3D ALBUM CAROUSEL & EXAMPLE TRACKLIST */}
      <ScrollReveal>
        <div
          {...spotlight}
          className="rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 items-center"
          style={{
            backgroundImage:
              'radial-gradient(460px circle at var(--vybe-spot-x, 35%) var(--vybe-spot-y, 40%), rgba(74, 59, 209, 0.18), transparent 65%)',
          }}
        >
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#B9AEFF] tabular-nums">
                D · {isEs ? 'Carrusel 3D de álbumes' : '3D Album Carousel'}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F7FF] tracking-tight">
                {isEs
                  ? 'Navega portadas en perspectiva con pista y lista al instante.'
                  : 'Browse releases in 3D perspective with instant tracklist preview.'}
              </h3>
            </div>

            <div
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') {
                  carouselTouchRef.current = { x: e.clientX, y: e.clientY };
                }
              }}
              onPointerUp={(e) => {
                const start = carouselTouchRef.current;
                carouselTouchRef.current = null;
                if (!start || e.pointerType !== 'touch') return;
                const dx = e.clientX - start.x;
                if (Math.abs(dx) > 36) {
                  setCarouselIdx(
                    (i) =>
                      (i + (dx < 0 ? 1 : -1) + LANDING_DEMO_RELEASES.length) %
                      LANDING_DEMO_RELEASES.length
                  );
                  setSelectedTrackIdx(0);
                }
              }}
              className="relative h-56 rounded-2xl bg-[#08070D]/80 border border-white/[0.08] flex items-center justify-center gap-3 sm:gap-5 px-3 overflow-hidden"
              style={{ perspective: '950px', touchAction: 'pan-y' }}
            >
              <button
                type="button"
                aria-label={isEs ? 'Álbum anterior' : 'Previous album'}
                onClick={() => {
                  setCarouselIdx(
                    (i) =>
                      (i - 1 + LANDING_DEMO_RELEASES.length) %
                      LANDING_DEMO_RELEASES.length
                  );
                  setSelectedTrackIdx(0);
                }}
                className="p-2 rounded-full bg-[#100D19] border border-white/15 text-[#F8F7FF] hover:border-[#7969F5] transition-colors z-30 shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-center gap-2 sm:gap-4">
                {[-1, 0, 1].map((offset) => {
                  const idx =
                    (carouselIdx + offset + LANDING_DEMO_RELEASES.length) %
                    LANDING_DEMO_RELEASES.length;
                  const item = LANDING_DEMO_RELEASES[idx];
                  const isCenter = offset === 0;
                  return (
                    <button
                      key={`${item.id}-${offset}`}
                      type="button"
                      onClick={() => {
                        setCarouselIdx(idx);
                        setSelectedTrackIdx(0);
                      }}
                      className={`relative rounded-2xl overflow-hidden border transition-all duration-500 ${
                        isCenter
                          ? 'w-36 h-36 sm:w-44 sm:h-44 opacity-100 border-[#B9AEFF]/45 shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_32px_rgba(74,59,209,0.45)] z-20'
                          : 'hidden sm:block w-24 h-24 opacity-45 hover:opacity-75 border-white/10 z-10'
                      }`}
                      style={
                        isCenter
                          ? undefined
                          : {
                              transform:
                                offset < 0
                                  ? 'translate3d(12px, 0, -35px) rotateY(22deg) scale(0.9)'
                                  : 'translate3d(-12px, 0, -35px) rotateY(-22deg) scale(0.9)',
                            }
                      }
                    >
                      <img
                        src={item.artwork}
                        alt={item.album}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label={isEs ? 'Siguiente álbum' : 'Next album'}
                onClick={() => {
                  setCarouselIdx((i) => (i + 1) % LANDING_DEMO_RELEASES.length);
                  setSelectedTrackIdx(0);
                }}
                className="p-2 rounded-full bg-[#100D19] border border-white/15 text-[#F8F7FF] hover:border-[#7969F5] transition-colors z-30 shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Example Tracklist Preview for Selected Album */}
          <div className="rounded-2xl bg-[#08070D]/80 border border-white/[0.09] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
              <img
                src={activeCarouselAlbum.artwork}
                alt={activeCarouselAlbum.album}
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#B9AEFF]/25"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-[#F8F7FF] truncate">
                  {activeCarouselAlbum.album}
                </p>
                <p className="text-xs text-[#A7A2B8] truncate">
                  {activeCarouselAlbum.artist} · {activeCarouselAlbum.year}
                </p>
              </div>
            </div>

            <p className="text-[10px] uppercase tracking-wider text-[#B9AEFF]">
              {isEs ? 'Lista de ejemplo del álbum' : 'Example Album Tracklist'}
            </p>

            <div className="space-y-1.5">
              {activeCarouselAlbum.tracklist.map((tr, tIdx) => {
                const active = tIdx === selectedTrackIdx;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setSelectedTrackIdx(tIdx)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                      active
                        ? 'bg-[#4A3BD1]/30 border border-[#7969F5]/45 text-[#F8F7FF]'
                        : 'bg-[#100D19]/60 border border-transparent text-[#A7A2B8] hover:text-[#F8F7FF] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] tabular-nums w-4 text-[#B9AEFF]">
                        {tIdx + 1}
                      </span>
                      <span className="text-xs font-medium truncate">
                        {tr.title}
                      </span>
                    </div>
                    <span className="text-[11px] tabular-nums shrink-0">
                      {tr.duration}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* PANEL E — PERSONAL MUSIC SPACE DEMO + AVAILABLE EVERYWHERE */}
      <ScrollReveal>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* E. Personal Music Space */}
          <div
            {...spotlight}
            className="lg:col-span-6 rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-6 sm:p-8 flex flex-col justify-between gap-5"
            style={{
              backgroundImage:
                'radial-gradient(360px circle at var(--vybe-spot-x, 30%) var(--vybe-spot-y, 30%), rgba(74, 59, 209, 0.16), transparent 65%)',
            }}
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#7969F5]">
                <ListMusic className="w-4 h-4" />
                <span>
                  E · {isEs ? 'Tu espacio musical personal' : 'Personal Music Space'}
                </span>
              </span>

              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7FF]">
                {isEs
                  ? 'Playlists, favoritos, álbumes, artistas y preferencias.'
                  : 'Playlists, favorites, albums, artists, and saved preferences.'}
              </h3>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#08070D]/80 border border-white/10">
                {(
                  [
                    { id: 'playlists', en: 'Playlists', es: 'Listas' },
                    { id: 'favorites', en: 'Favorites', es: 'Favoritos' },
                    { id: 'albums', en: 'Albums', es: 'Álbumes' },
                    { id: 'artists', en: 'Artists', es: 'Artistas' },
                    { id: 'preferences', en: 'Saved', es: 'Ajustes' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSpaceTab(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                      spaceTab === tab.id
                        ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                        : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                    }`}
                  >
                    {isEs ? tab.es : tab.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-[#08070D]/80 border border-white/[0.09] p-4 space-y-2.5">
              {spaceTab === 'playlists' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    {demoPlaylists.map((pl, idx) => (
                      <button
                        key={pl.name}
                        type="button"
                        onClick={() => setActivePlaylistIdx(idx)}
                        className={`p-2.5 rounded-xl text-left transition-colors border space-y-2 ${
                          activePlaylistIdx === idx
                            ? 'bg-[#21183D]/70 border-[#7969F5]/55'
                            : 'bg-[#100D19] border-white/[0.07] hover:border-white/20'
                        }`}
                      >
                        <img
                          src={pl.img}
                          alt={pl.name}
                          className="w-full h-16 rounded-lg object-cover"
                        />
                        <p className="text-xs font-medium text-[#F8F7FF] truncate">
                          {pl.name}
                        </p>
                        <p className="text-[10px] text-[#A7A2B8]">{pl.count}</p>
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-[#B9AEFF] pt-1 border-t border-white/[0.07] truncate">
                    {demoPlaylists[activePlaylistIdx].tracks.join(' · ')}
                  </div>
                </div>
              )}

              {spaceTab === 'favorites' && (
                <div className="space-y-2">
                  {LANDING_DEMO_RELEASES.slice(0, 3).map((tr) => {
                    const liked = Boolean(likedIds[tr.id]);
                    return (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between gap-3 p-2 rounded-xl bg-[#100D19]/80 border border-white/[0.06]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={tr.artwork}
                            alt={tr.title}
                            className="w-8 h-8 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F8F7FF] truncate">
                              {tr.title}
                            </p>
                            <p className="text-[11px] text-[#A7A2B8] truncate">
                              {tr.artist}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(tr.id)}
                          aria-label={isEs ? 'Alternar favorito' : 'Toggle favorite'}
                          className="p-1.5 rounded-lg hover:bg-white/10 transition-colors shrink-0"
                        >
                          <Heart
                            className={`w-4 h-4 transition-colors ${
                              liked
                                ? 'text-[#7969F5] fill-[#7969F5]'
                                : 'text-[#A7A2B8]'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {spaceTab === 'albums' && (
                <div className="grid grid-cols-3 gap-2.5">
                  {LANDING_DEMO_RELEASES.slice(0, 3).map((alb) => (
                    <div
                      key={alb.id}
                      className="rounded-xl bg-[#100D19] border border-white/[0.07] p-2 space-y-1.5"
                    >
                      <img
                        src={alb.artwork}
                        alt={alb.album}
                        className="w-full aspect-square rounded-lg object-cover"
                      />
                      <p className="text-[11px] font-medium text-[#F8F7FF] truncate">
                        {alb.album}
                      </p>
                      <p className="text-[10px] text-[#A7A2B8] truncate">
                        {alb.artist}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {spaceTab === 'artists' && (
                <div className="space-y-2">
                  {LANDING_DEMO_RELEASES.slice(2, 5).map((art) => (
                    <div
                      key={art.id}
                      className="flex items-center gap-3 p-2 rounded-xl bg-[#100D19] border border-white/[0.07]"
                    >
                      <img
                        src={art.artwork}
                        alt={art.artist}
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#F8F7FF] truncate">
                          {art.artist}
                        </p>
                        <p className="text-[11px] text-[#A7A2B8] truncate">
                          {art.album}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {spaceTab === 'preferences' && (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between p-2 rounded-xl bg-[#100D19] border border-white/[0.07]">
                    <span className="text-[#A7A2B8]">
                      {isEs ? 'Diseño guardado' : 'Saved Layout'}
                    </span>
                    <span className="text-[#F8F7FF] font-medium">
                      {isEs ? activePreset.esName : activePreset.enName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-[#100D19] border border-white/[0.07]">
                    <span className="text-[#A7A2B8]">
                      {isEs ? 'Paleta activa' : 'Active Palette'}
                    </span>
                    <span className="text-[#B9AEFF] font-medium">
                      {isEs ? activeColor.es : activeColor.en}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-[#100D19] border border-white/[0.07]">
                    <span className="text-[#A7A2B8]">
                      {isEs ? 'Idioma de cuenta' : 'Account Language'}
                    </span>
                    <span className="text-[#F8F7FF] font-medium">
                      {isEs ? 'Español' : 'English'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Available Everywhere + Reactive Canvas Engine */}
          <div
            {...spotlight}
            className="lg:col-span-6 rounded-3xl border border-[#B9AEFF]/15 bg-[#100D19]/85 p-6 sm:p-8 flex flex-col justify-between gap-5"
            style={{
              backgroundImage:
                'radial-gradient(360px circle at var(--vybe-spot-x, 70%) var(--vybe-spot-y, 30%), rgba(121, 105, 245, 0.16), transparent 65%)',
            }}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#7969F5]">
                <span className="inline-flex items-center gap-2">
                  <Monitor className="w-3.5 h-3.5" />
                  <Tablet className="w-3.5 h-3.5" />
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>
                    {isEs ? 'En todas tus pantallas' : 'Available Everywhere'}
                  </span>
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#08070D]/80 border border-white/10">
                  {(
                    [
                      { id: 'subtle', en: 'Calm', es: 'Suave' },
                      { id: 'balanced', en: 'Balanced', es: 'Medio' },
                      { id: 'high', en: 'Vivid', es: 'Vivo' },
                    ] as const
                  ).map((level) => (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setVizIntensity(level.id)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
                        vizIntensity === level.id
                          ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                          : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                      }`}
                    >
                      {isEs ? level.es : level.en}
                    </button>
                  ))}
                </div>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7FF]">
                {isEs
                  ? 'Escritorio, tablet y móvil con visualización reactiva WebGL.'
                  : 'Desktop, tablet & phone with adaptive WebGL reactive canvas.'}
              </h3>
              <p className="text-sm text-[#A7A2B8] leading-relaxed">
                {isEs
                  ? 'Reproduce en el navegador o transfiere la sesión mediante Spotify Connect con gradientes adaptados al color del álbum.'
                  : 'Stream natively on desktop Web Playback or hand off via Spotify Connect with fluid shaders tuned to album color.'}
              </p>
            </div>

            {/* Layered Multi-Device + Reactive Bars Preview */}
            <div className="relative h-48 sm:h-52 rounded-2xl bg-[#08070D]/85 border border-white/[0.09] overflow-hidden p-4 flex items-end justify-center gap-3">
              {/* Subtle Reactive Spectrum in Background */}
              <div
                aria-hidden="true"
                className="absolute inset-x-4 bottom-0 h-28 flex items-end justify-between gap-1.5 opacity-25 pointer-events-none"
              >
                {waveHeights.map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t-full transition-all duration-500"
                    style={{
                      height: `${h}%`,
                      background:
                        'linear-gradient(180deg, #B9AEFF 0%, #4A3BD1 100%)',
                    }}
                  />
                ))}
              </div>

              {/* Desktop Screen Frame */}
              <div className="relative z-10 w-[58%] h-full rounded-xl border border-[#B9AEFF]/25 bg-[#100D19] p-2.5 flex flex-col justify-between shadow-2xl">
                <div className="flex items-center justify-between text-[9px] text-[#A7A2B8]">
                  <span>{isEs ? 'VYBE Escritorio' : 'VYBE Desktop'}</span>
                  <span>{displayClock}</span>
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <div className="w-8 h-8 rounded bg-white/10 overflow-hidden opacity-50">
                    <img
                      src={albumVermilion}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#7969F5]/50 shadow-lg">
                    <img
                      src={albumEclipse}
                      alt={isEs ? 'Escenario escritorio' : 'Desktop stage'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="w-8 h-8 rounded bg-white/10 overflow-hidden opacity-50">
                    <img
                      src={albumChrome}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="h-2 rounded-full bg-[#4A3BD1]/60 w-3/4 mx-auto" />
              </div>

              {/* Tablet Frame */}
              <div className="relative z-10 hidden sm:flex w-[24%] h-[84%] rounded-xl border border-[#B9AEFF]/20 bg-[#100D19] p-2 flex-col justify-between shadow-xl">
                <div className="w-8 h-1 rounded-full bg-white/15 mx-auto" />
                <div className="w-11 h-11 rounded-lg overflow-hidden mx-auto border border-white/15">
                  <img
                    src={albumSolstice}
                    alt={isEs ? 'Escenario tablet' : 'Tablet stage'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1">
                  <div className="h-1.5 rounded bg-white/20 w-full" />
                  <div className="h-1.5 rounded bg-[#4A3BD1]/70 w-2/3 mx-auto" />
                </div>
              </div>

              {/* Smartphone Frame */}
              <div className="relative z-10 w-[26%] sm:w-[17%] h-[76%] rounded-xl border border-[#7969F5]/45 bg-[#100D19] p-1.5 flex flex-col justify-between shadow-[0_12px_30px_rgba(74,59,209,0.3)]">
                <div className="w-6 h-1 rounded-full bg-white/20 mx-auto" />
                <div className="w-9 h-9 rounded-md overflow-hidden mx-auto flex items-center justify-center bg-[#08070D]">
                  <Music2 className="w-4 h-4 text-[#B9AEFF]" />
                </div>
                <div className="h-2.5 rounded-md bg-[#4A3BD1] w-full" />
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
