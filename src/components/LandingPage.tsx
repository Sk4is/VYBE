import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Layers,
  ListMusic,
  MonitorSpeaker,
  Move,
  Music2,
  Pause,
  Play,
  Sliders,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import albumChrome from '../assets/images/album_chrome_horizon_1796294970730.jpg';
import albumEclipse from '../assets/images/album_eclipse_violet_1796294971623.jpg';
import albumMoss from '../assets/images/album_moss_nocturne_1796294969976.jpg';
import albumSolstice from '../assets/images/album_solstice_amber_1796294968843.jpg';
import albumTidal from '../assets/images/album_tidal_indigo_1796294969162.jpg';
import albumVermilion from '../assets/images/album_vermilion_echo_1796294969331.jpg';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ClockFontStyle, LayoutPresetId, VisualMode } from '../types/music';
import { LegalDocKind, LegalModal } from './LegalModal';

interface DemoRelease {
  id: string;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  glow: string;
  lyricsEn: string[];
  lyricsEs: string[];
}

const DEMO_RELEASES: DemoRelease[] = [
  {
    id: 'eclipse',
    title: 'Midnight Horizon',
    artist: 'Velvet Meridian',
    album: 'Eclipse Violet',
    artwork: albumEclipse,
    glow: '72, 0, 255',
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
  },
  {
    id: 'tidal',
    title: 'Deep Indigo Drift',
    artist: 'Nora Halcyon',
    album: 'Tidal Indigo',
    artwork: albumTidal,
    glow: '37, 99, 235',
    lyricsEn: [
      'Currents pull beneath the silver tide',
      'Slowly floating through electric blue',
      'Every measure finds its quiet center',
      'Hold the stillness while the chords expand',
    ],
    lyricsEs: [
      'La corriente tira bajo la marea gris',
      'Flotando lento entre azul eléctrico',
      'Cada compás encuentra su centro exacto',
      'Sostén la calma mientras abre el acorde',
    ],
  },
  {
    id: 'chrome',
    title: 'Chrome Reflections',
    artist: 'Kaito & Solaris',
    album: 'Chrome Horizon',
    artwork: albumChrome,
    glow: '99, 102, 241',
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
  },
  {
    id: 'solstice',
    title: 'Amber Afterglow',
    artist: 'Solstice Collective',
    album: 'Solstice Amber',
    artwork: albumSolstice,
    glow: '217, 119, 6',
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
  },
  {
    id: 'vermilion',
    title: 'Vermilion Echo',
    artist: 'Mireia Vance',
    album: 'Vermilion Echo',
    artwork: albumVermilion,
    glow: '225, 29, 72',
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
  },
  {
    id: 'moss',
    title: 'Nocturne Canopy',
    artist: 'Elias Thorne',
    album: 'Moss Nocturne',
    artwork: albumMoss,
    glow: '16, 185, 129',
    lyricsEn: [
      'Soft emerald haze over midnight strings',
      'Quiet footsteps on the glass terrace',
      'Lyrics glide before the chorus lands',
      'Let the ambient light carry the song',
    ],
    lyricsEs: [
      'Bruma esmeralda sobre cuerdas nocturnas',
      'Pasos suaves en la terraza de cristal',
      'La letra fluye antes de entrar el coro',
      'Deja que la luz ambiental guíe la canción',
    ],
  },
];

const CLOCK_STYLE_CLASSES: Record<ClockFontStyle, string> = {
  'cinematic-thin': 'font-clock font-extralight tracking-[0.06em]',
  'crystal-glass': 'font-clock font-light tracking-[0.08em] text-white/85',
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
  layoutKind: 'carousel' | 'centered' | 'orbit' | 'studio';
}[] = [
  {
    id: 'cinematic-minimal',
    enName: 'Cinematic Minimal',
    esName: 'Minimalista cinematográfico',
    enTag: 'Centered top clock, 3D coverflow carousel, and floating left queue.',
    esTag: 'Reloj superior centrado, carrusel 3D y cola lateral translúcida.',
    layoutKind: 'carousel',
  },
  {
    id: 'aether',
    enName: 'Aether',
    esName: 'Éter',
    enTag: 'Airy gallery framing with square focal artwork and compact capsule bar.',
    esTag: 'Marco aéreo de galería con carátula cuadrada y barra cápsula.',
    layoutKind: 'centered',
  },
  {
    id: 'nocturne',
    enName: 'Nocturne',
    esName: 'Nocturno',
    enTag: 'Architectural serif clock, right-docked queue, and wide cinema dock.',
    esTag: 'Reloj serif editorial, cola derecha y base cinematográfica amplia.',
    layoutKind: 'centered',
  },
  {
    id: 'orbit-player',
    enName: 'Orbit Player',
    esName: 'Reproductor orbital',
    enTag: 'Radial circular centerpiece with progress ring and orbiting releases.',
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
];

export function LandingPage() {
  const { setAuthModalOpen, settings, updateSettings } = useVybe();
  const { language } = useTranslation();
  const isEs = language === 'es';

  const [activeIndex, setActiveIndex] = useState(0);
  const [previewMode, setPreviewMode] = useState<VisualMode>('normal');
  const [previewClockStyle, setPreviewClockStyle] =
    useState<ClockFontStyle>('cinematic-thin');
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [activeLyricIdx, setActiveLyricIdx] = useState(1);
  const [selectedPresetIdx, setSelectedPresetIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);
  const [clockLabel, setClockLabel] = useState('21:48');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const h = now.getHours().toString().padStart(2, '0');
      const m = now.getMinutes().toString().padStart(2, '0');
      setClockLabel(`${h}:${m}`);
    };
    updateClock();
    const id = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isPreviewPlaying) return;
    const id = window.setInterval(() => {
      setActiveLyricIdx((prev) => (prev + 1) % 4);
    }, 2800);
    return () => window.clearInterval(id);
  }, [isPreviewPlaying]);

  const currentRelease = DEMO_RELEASES[activeIndex];
  const currentLyrics = isEs ? currentRelease.lyricsEs : currentRelease.lyricsEn;
  const activePreset = SHOWCASE_PRESETS[selectedPresetIdx];

  const capabilities = isEs
    ? [
        {
          num: '01',
          title: 'Reproducción Spotify Premium y Connect',
          body: 'Escucha música completa en tu navegador mediante Spotify Web Playback SDK o controla al instante tu móvil, ordenador y altavoces desde Spotify Connect.',
          icon: MonitorSpeaker,
        },
        {
          num: '02',
          title: 'Carrusel 3D centrado y modos visuales',
          body: 'Alterna entre modo Normal, Lienzo + Letras y Solo Letras sin saltos ni desalineaciones, siempre centrado respecto a la pantalla completa.',
          icon: Disc3,
        },
        {
          num: '03',
          title: 'Lienzo dinámico aislado en Lienzo + Letras',
          body: 'Disfruta del vídeo en bucle y sus 5 diseños dedicados únicamente dentro del modo Lienzo + Letras, manteniendo limpios el modo Normal y Ajustes.',
          icon: Layers,
        },
        {
          num: '04',
          title: 'Letras sincronizadas con ajuste de tiempo',
          body: 'Letras sincronizadas mediante LRCLIB con 6 estilos animados, buscador manual de versiones y ajuste fino de sincronización por milisegundos.',
          icon: Sparkles,
        },
        {
          num: '05',
          title: 'Escenario modular arrastrable y relojes',
          body: 'Elige entre 7 diseños preconfigurados, mueve o redimensiona paneles libremente y personaliza tipografías del reloj, barra inferior y visualizador WebGL.',
          icon: Move,
        },
        {
          num: '06',
          title: 'Cuentas independientes con sesión aislada',
          body: 'Cada usuario conserva sus playlists, favoritos, diseños y enlace individual con Spotify en su propia cuenta con recuperación mediante clave de respaldo.',
          icon: UserCheck,
        },
      ]
    : [
        {
          num: '01',
          title: 'Spotify Web Playback & Connect',
          body: 'Stream directly in-browser with the official Spotify Web Playback SDK or seamlessly control your phone, desktop, and speakers via Spotify Connect.',
          icon: MonitorSpeaker,
        },
        {
          num: '02',
          title: 'True-Centered 3D Carousel & Visual Modes',
          body: 'Switch effortlessly between Normal 3D Coverflow, Canvas + Lyrics, and Lyrics Only with true 50vw viewport centering across every screen size.',
          icon: Disc3,
        },
        {
          num: '03',
          title: 'Isolated Canvas + Lyrics Stage',
          body: 'Dynamic Spotify Canvas video loops and 5 dedicated Canvas layouts run exclusively in Canvas + Lyrics mode, keeping Normal mode crisp and uncluttered.',
          icon: Layers,
        },
        {
          num: '04',
          title: 'Synchronized Lyrics & Precision Timing',
          body: 'Time-synced LRCLIB lyrics with 6 fluid animation styles, manual version picking, metadata correction, and real-time sync offset calibration.',
          icon: Sparkles,
        },
        {
          num: '05',
          title: 'Modular Drag-and-Drop Stage & Shaders',
          body: 'Pick from 7 stage presets, rearrange or resize panels in Edit Layout, customize clock fonts and playback bars, or tune artwork-driven WebGL shaders.',
          icon: Sliders,
        },
        {
          num: '06',
          title: 'Multi-User Accounts & Isolated Libraries',
          body: 'Every listener gets persistent cloud-saved playlists, liked songs, custom layouts, local audio file playback, and a strictly isolated Spotify OAuth session.',
          icon: ListMusic,
        },
      ];

  const faqs = isEs
    ? [
        {
          q: '¿Necesito Spotify Premium para usar VYBE?',
          a: 'Puedes crear una cuenta en VYBE, personalizar diseños, explorar catálogos, gestionar playlists y usar archivos locales gratuitamente. Para reproducir canciones completas en el navegador o mediante Spotify Connect, Spotify exige una suscripción activa de Spotify Premium.',
        },
        {
          q: '¿Tengo que configurar claves de desarrollador de Spotify?',
          a: 'No. Solo crea tu cuenta en VYBE y conecta tu cuenta habitual de Spotify mediante inicio de sesión seguro. Nunca se te pedirán Client ID ni secretos de API.',
        },
        {
          q: '¿Qué ocurre si varias personas usan VYBE en el mismo ordenador?',
          a: 'Cada cuenta de VYBE guarda por separado sus ajustes visuales, diseños, playlists y tokens de Spotify. Al cerrar sesión o cambiar de cuenta se limpia la sesión activa sin mezclar historiales ni dispositivos.',
        },
        {
          q: '¿Puedo exportar o eliminar mis datos?',
          a: 'Sí. Desde Cuenta y Privacidad puedes descargar un archivo JSON completo con tu configuración y listas o eliminar tu cuenta y su sesión de Spotify de forma permanente en cualquier momento.',
        },
      ]
    : [
        {
          q: 'Do I need Spotify Premium to stream with VYBE?',
          a: 'Signing up for VYBE, customizing your visual stage, browsing search and artist discographies, organizing VYBE playlists, and playing local audio files work right away. Full streaming via Spotify Web Playback SDK and Spotify Connect requires an active Spotify Premium subscription per Spotify’s rules.',
        },
        {
          q: 'Do listeners need Spotify Developer credentials or API keys?',
          a: 'Never. Once signed into your VYBE account, simply click Connect Spotify and authorize with your normal Spotify login. Server OAuth handles everything behind the scenes.',
        },
        {
          q: 'Are Spotify accounts kept separate between VYBE users?',
          a: 'Yes. Each VYBE account stores its own encrypted session, personalized settings, playlists, favorites, and Spotify OAuth tokens independently. Logging out cleanly clears active playback caches.',
        },
        {
          q: 'How does password recovery and privacy control work?',
          a: 'When you sign up, VYBE generates a personal Backup Recovery Key so you can always regain access immediately. Inside Account & Privacy you can also edit your profile, export your data as JSON, or permanently delete your account.',
        },
      ];

  const stepItems = isEs
    ? [
        {
          step: '01',
          title: 'Crea tu cuenta de VYBE',
          desc: 'Regístrate en segundos y guarda tu clave de recuperación para proteger tus diseños, playlists y ajustes.',
        },
        {
          step: '02',
          title: 'Conecta tu cuenta de Spotify',
          desc: 'Vincula Spotify con un clic mediante OAuth estándar. Se requiere Spotify Premium para reproducción completa.',
        },
        {
          step: '03',
          title: 'Personaliza tu escenario y escucha',
          desc: 'Elige tu modo visual, sincroniza letras o arrastra paneles: cada cambio queda guardado automáticamente en tu cuenta.',
        },
      ]
    : [
        {
          step: '01',
          title: 'Create your VYBE account',
          desc: 'Sign up in seconds and save your Backup Recovery Key to safeguard your layouts, playlists, and visual preferences.',
        },
        {
          step: '02',
          title: 'Link your Spotify account',
          desc: 'Authorize with standard Spotify login in one click—no developer setup needed. Spotify Premium unlocks full streaming.',
        },
        {
          step: '03',
          title: 'Shape your stage & press play',
          desc: 'Switch modes, calibrate lyrics, or drag floating modules—every adjustment auto-saves to your profile.',
        },
      ];

  return (
    <div className="min-h-[100dvh] w-full bg-[#040509] text-zinc-100 selection:bg-[#4800FF] selection:text-white overflow-x-hidden">
      {/* Atmospheric Electric-Violet & Deep-Blue Background Aura */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      >
        <div
          className="absolute -top-[22%] left-1/2 -translate-x-1/2 w-[1100px] h-[680px] rounded-full opacity-45 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(72, 0, 255, 0.72), rgba(37, 99, 235, 0.32) 48%, transparent 76%)',
          }}
        />
        <div
          className="absolute top-[45%] -left-[12%] w-[640px] h-[640px] rounded-full opacity-25 blur-[120px]"
          style={{
            background:
              'radial-gradient(circle, rgba(72, 0, 255, 0.55), transparent 72%)',
          }}
        />
        <div
          className="absolute bottom-[5%] -right-[10%] w-[700px] h-[620px] rounded-full opacity-25 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(59, 130, 246, 0.45), rgba(72, 0, 255, 0.3) 50%, transparent 75%)',
          }}
        />
      </div>

      {/* Strict 3-Zone Top Header */}
      <header className="sticky top-0 z-50 w-full backdrop-blur-xl bg-[#040509]/80 border-b border-white/[0.08] pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#top"
            className="font-display text-base sm:text-lg font-semibold tracking-[0.2em] sm:tracking-[0.22em] text-white whitespace-nowrap shrink-0"
          >
            VYBE
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            aria-label="Landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-300"
          >
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline"
            >
              {isEs ? 'Funciones' : 'Features'}
            </a>
            <a
              href="#preview"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline"
            >
              {isEs ? 'Vista previa' : 'Preview'}
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline"
            >
              {isEs ? 'Cómo funciona' : 'How It Works'}
            </a>
            <a
              href="#faq"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline"
            >
              {isEs ? 'Preguntas' : 'FAQ'}
            </a>
          </nav>

          {/* Zone 3: Auth Actions + Language */}
          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                updateSettings({ language: settings.language === 'es' ? 'en' : 'es' })
              }
              aria-label="Toggle language"
              className="text-xs font-medium text-zinc-400 hover:text-white px-2 py-2 transition-colors whitespace-nowrap shrink-0 tabular-nums min-h-[38px]"
            >
              {isEs ? 'EN' : 'ES'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              data-testid="landing-login-btn"
              className="text-xs sm:text-sm font-medium text-zinc-200 hover:text-white px-2 sm:px-3 py-2 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              data-testid="landing-signup-btn"
              className="px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#4800FF] hover:bg-[#591aff] text-white shadow-[0_6px_24px_rgba(72,0,255,0.45)] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-10 sm:pt-24 pb-12 sm:pb-24">
          <div className="max-w-3xl space-y-6">
            <p className="text-xs sm:text-sm font-medium tracking-[0.06em] text-[#a78bfa]">
              {isEs
                ? 'Escenario musical impulsado por Spotify'
                : 'Spotify-Powered Visual Music Stage'}
            </p>
            <h1
              className="font-display font-semibold tracking-tight text-white leading-[1.06] text-balance"
              style={{ fontSize: 'clamp(2.35rem, 4.6vw, 4.1rem)' }}
            >
              {isEs
                ? 'Tu música de Spotify, esculpida en un escenario vivo.'
                : 'Your Spotify library, sculpted into a living visual stage.'}
            </h1>
            <p className="text-base sm:text-lg text-zinc-300/90 leading-relaxed max-w-2xl">
              {isEs
                ? 'Carrusel de álbumes en 3D, letras sincronizadas por tiempo, modo Lienzo + Letras, relojes personalizables y paneles modulares con tus playlists y diseños guardados en tu propia cuenta.'
                : 'An immersive 3D album coverflow, frame-accurate synced lyrics, isolated Canvas + Lyrics video mode, customizable clocks, and modular layouts—all synced to your personal account.'}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen('signup')}
                className="px-6 py-3 rounded-xl text-sm font-semibold bg-[#4800FF] hover:bg-[#591aff] text-white shadow-[0_10px_34px_rgba(72,0,255,0.5)] transition-colors whitespace-nowrap"
              >
                {isEs ? 'Crear cuenta gratis' : 'Create Free Account'}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen('login')}
                className="px-6 py-3 rounded-xl text-sm font-medium bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white transition-colors whitespace-nowrap"
              >
                {isEs ? 'Ya tengo cuenta' : 'Log In'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 pt-1">
              <span>
                {isEs
                  ? 'Requiere Spotify Premium para streaming completo'
                  : 'Spotify Premium required for full streaming'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEs
                  ? 'Sin claves de desarrollador'
                  : 'Zero developer API setup'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEs
                  ? 'Sesión aislada por usuario'
                  : 'Per-user isolated Spotify sessions'}
              </span>
            </div>
          </div>
        </section>

        {/* Live Interactive Product Preview */}
        <section
          id="preview"
          className="max-w-7xl mx-auto px-4 sm:px-8 pb-20 sm:pb-28"
        >
          <div className="rounded-3xl border border-white/12 bg-[#080a12]/90 overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.75)]">
            {/* Interactive Preview Toolbar */}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 sm:gap-4 bg-white/[0.02]">
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                  {isEs
                    ? 'Prueba el escenario interactivo de VYBE'
                    : 'Interactive Stage Preview'}
                </h2>
                <p className="text-xs text-zinc-400">
                  {isEs
                    ? 'Cambia de modo, tipografía de reloj o portada para ver cómo responde la escena.'
                    : 'Switch visual modes, clock typography, or album artwork to preview the workspace.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <div
                  role="group"
                  aria-label="Preview visual mode"
                  className="flex items-center p-1 rounded-xl bg-white/[0.05] border border-white/10 overflow-x-auto no-scrollbar max-w-full"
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
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        previewMode === modeOpt.id
                          ? 'bg-[#4800FF] text-white shadow'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {isEs ? modeOpt.es : modeOpt.en}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Clock typography"
                  className="flex items-center p-1 rounded-xl bg-white/[0.05] border border-white/10 overflow-x-auto no-scrollbar max-w-full"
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
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        previewClockStyle === fontOpt.id
                          ? 'bg-white text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {fontOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive Stage Surface */}
            <div
              className="relative min-h-[420px] sm:min-h-[520px] flex flex-col justify-between p-4 sm:p-8 overflow-hidden transition-colors duration-700"
              style={{
                background: `radial-gradient(circle at 50% 42%, rgba(${currentRelease.glow}, 0.34), rgba(10, 12, 22, 0.94) 62%, #05060b 100%)`,
              }}
            >
              {/* Centered Clock */}
              <div className="relative z-10 flex flex-col items-center text-center pt-1">
                <time
                  className={`text-5xl sm:text-7xl leading-none text-white/90 tabular-nums select-none pl-[0.06em] ${CLOCK_STYLE_CLASSES[previewClockStyle]}`}
                  style={{
                    textShadow: `0 0 32px rgba(${currentRelease.glow}, 0.55)`,
                  }}
                >
                  {clockLabel}
                </time>
                <p className="text-[11px] sm:text-xs tracking-[0.22em] uppercase text-zinc-300/70 mt-2 pl-[0.22em]">
                  {isEs ? 'Escenario VYBE en vivo' : 'VYBE Live Stage'}
                </p>
              </div>

              {/* Center Interactive Content per Mode */}
              <div className="relative z-10 my-auto py-6 flex items-center justify-center">
                {previewMode === 'normal' && (
                  <div className="w-full max-w-3xl flex items-center justify-center gap-3 sm:gap-6">
                    <button
                      type="button"
                      aria-label={isEs ? 'Álbum anterior' : 'Previous release'}
                      onClick={() =>
                        setActiveIndex(
                          (i) => (i - 1 + DEMO_RELEASES.length) % DEMO_RELEASES.length
                        )
                      }
                      className="p-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white transition-colors shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center justify-center gap-4 sm:gap-6 overflow-visible">
                      {[-1, 0, 1].map((offset) => {
                        const idx =
                          (activeIndex + offset + DEMO_RELEASES.length) %
                          DEMO_RELEASES.length;
                        const item = DEMO_RELEASES[idx];
                        const isCenter = offset === 0;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveIndex(idx)}
                            className={`relative rounded-2xl overflow-hidden transition-all duration-500 border ${
                              isCenter
                                ? 'w-36 h-36 sm:w-56 sm:h-56 scale-100 opacity-100 border-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.75)] z-20'
                                : 'hidden sm:block w-36 h-36 scale-90 opacity-45 hover:opacity-75 border-white/10 z-10'
                            }`}
                          >
                            <img
                              src={item.artwork}
                              alt={`${item.album} by ${item.artist}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      aria-label={isEs ? 'Siguiente álbum' : 'Next release'}
                      onClick={() =>
                        setActiveIndex((i) => (i + 1) % DEMO_RELEASES.length)
                      }
                      className="p-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white transition-colors shrink-0"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {previewMode === 'canvas-lyrics' && (
                  <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-center">
                    <div className="mx-auto w-44 sm:w-52 aspect-[9/14] rounded-2xl overflow-hidden border border-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.75)] relative">
                      <img
                        src={currentRelease.artwork}
                        alt={currentRelease.album}
                        className={`w-full h-full object-cover transition-transform duration-[4000ms] ${
                          isPreviewPlaying ? 'scale-110' : 'scale-100'
                        }`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex items-end p-3.5">
                        <div className="text-left">
                          <p className="text-xs font-semibold text-white">
                            {currentRelease.title}
                          </p>
                          <p className="text-[11px] text-zinc-300">
                            {currentRelease.artist}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 text-center md:text-left">
                      {currentLyrics.map((line, idx) => {
                        const isActive = idx === activeLyricIdx;
                        return (
                          <button
                            key={line}
                            type="button"
                            onClick={() => setActiveLyricIdx(idx)}
                            className={`block w-full text-center md:text-left transition-all duration-300 ${
                              isActive
                                ? 'text-xl sm:text-2xl font-display font-semibold text-white scale-[1.01]'
                                : 'text-sm sm:text-base text-zinc-400/75 hover:text-zinc-200'
                            }`}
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
                              ? 'text-2xl sm:text-4xl font-display font-semibold text-white vybe-lyric-3d'
                              : 'text-base sm:text-lg text-zinc-400/65 hover:text-zinc-200'
                          }`}
                        >
                          {line}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Simulated Centered Transport Capsule */}
              <div className="relative z-10 max-w-2xl mx-auto w-full rounded-2xl bg-black/55 backdrop-blur-xl border border-white/15 px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={currentRelease.artwork}
                    alt={currentRelease.title}
                    className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
                  />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-white truncate">
                      {currentRelease.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {currentRelease.artist} · {currentRelease.album}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={isEs ? 'Anterior' : 'Previous'}
                    onClick={() =>
                      setActiveIndex(
                        (i) => (i - 1 + DEMO_RELEASES.length) % DEMO_RELEASES.length
                      )
                    }
                    className="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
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
                    className="w-9 h-9 rounded-full bg-[#4800FF] hover:bg-[#591aff] text-white flex items-center justify-center transition-colors shadow-[0_4px_18px_rgba(72,0,255,0.55)]"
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
                    onClick={() =>
                      setActiveIndex((i) => (i + 1) % DEMO_RELEASES.length)
                    }
                    className="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <span className="hidden sm:inline text-[11px] text-zinc-400 tabular-nums shrink-0">
                  01:42 / 03:28
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Grid */}
        <section
          id="features"
          className="max-w-7xl mx-auto px-4 sm:px-8 pb-20 sm:pb-28 space-y-10"
        >
          <div className="max-w-2xl space-y-3">
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              {isEs
                ? 'Diseñado para escuchar sin distracciones ni límites.'
                : 'Built for deep listening across every mode.'}
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
              {isEs
                ? 'Cada vista, ajuste de reloj, playlist y cola de reproducción vive en equilibrio y se guarda en tu cuenta.'
                : 'Every visual stage, lyric offset, playlist, and queue tool stays fast, centered, and saved to your account.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
            {capabilities.map((cap, idx) => {
              const Icon = cap.icon;
              const spanClass =
                idx === 0 || idx === 3 || idx === 4
                  ? 'lg:col-span-7'
                  : 'lg:col-span-5';
              return (
                <div
                  key={cap.num}
                  className={`${spanClass} rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-7 flex flex-col justify-between gap-5`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-[#a78bfa] tabular-nums">
                      {cap.num}.
                    </span>
                    <Icon className="w-4 h-4 text-zinc-400" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-display text-lg font-semibold text-white">
                      {cap.title}
                    </h3>
                    <p className="text-sm text-zinc-400 leading-relaxed">
                      {cap.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* How VYBE Works */}
        <section
          id="how-it-works"
          className="max-w-7xl mx-auto px-4 sm:px-8 pb-20 sm:pb-28 space-y-10"
        >
          <div className="border-t border-white/10 pt-14 space-y-3 max-w-2xl">
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight">
              {isEs ? 'Cómo funciona VYBE' : 'How VYBE works'}
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
              {isEs
                ? 'Tres pasos sencillos desde el registro hasta un escenario totalmente tuyo.'
                : 'Three clean steps from sign-up to a custom stage synced across your sessions.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {stepItems.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 space-y-3"
              >
                <p className="font-mono text-xs text-[#a78bfa] tabular-nums">
                  {item.step}.
                </p>
                <h3 className="font-display text-lg font-semibold text-white">
                  {item.title}
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Stage Presets & Customization Showcase */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pb-20 sm:pb-28">
          <div className="rounded-3xl border border-white/12 bg-white/[0.03] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-8 items-center">
            <div className="space-y-5">
              <div className="space-y-2">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                  {isEs
                    ? 'Siete diseños espaciales, personalización total.'
                    : 'Seven stage presets, infinite tuning.'}
                </h2>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {isEs
                    ? 'Cambia entre diseños editoriales o arrastra y redimensiona cada panel en el editor integrado.'
                    : 'Switch between curated spatial presets or drag and resize every panel in the built-in Layout Editor.'}
                </p>
              </div>

              <div className="space-y-2">
                {SHOWCASE_PRESETS.map((preset, idx) => {
                  const selected = idx === selectedPresetIdx;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetIdx(idx)}
                      className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-[#4800FF]/20 border-[#4800FF] text-white'
                          : 'bg-white/[0.02] border-white/10 text-zinc-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <p className="text-sm font-semibold">
                        {isEs ? preset.esName : preset.enName}
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {isEs ? preset.esTag : preset.enTag}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean Architectural Wireframe Preview */}
            <div className="rounded-2xl border border-white/12 bg-[#05060d] p-4 sm:p-7 min-h-[210px] sm:min-h-0 aspect-[16/10] flex flex-col justify-between relative overflow-hidden">
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-40"
                style={{
                  background:
                    'radial-gradient(circle at 50% 45%, rgba(72, 0, 255, 0.35), transparent 65%)',
                }}
              />
              <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-display tracking-[0.18em] text-white/80">
                  VYBE
                </span>
                <span>{isEs ? activePreset.esName : activePreset.enName}</span>
              </div>

              <div className="relative z-10 flex-1 flex items-center justify-center">
                {activePreset.layoutKind === 'orbit' ? (
                  <div className="w-36 h-36 rounded-full border-2 border-[#4800FF]/70 flex items-center justify-center relative shadow-[0_0_40px_rgba(72,0,255,0.35)]">
                    <div className="w-20 h-20 rounded-full overflow-hidden border border-white/25">
                      <img
                        src={albumEclipse}
                        alt="Orbit showcase"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : activePreset.layoutKind === 'studio' ? (
                  <div className="w-full grid grid-cols-3 gap-3 items-center">
                    <div className="h-28 rounded-xl border border-white/12 bg-white/[0.04] p-2.5 flex flex-col justify-between">
                      <span className="text-[10px] text-zinc-400">Queue</span>
                      <div className="space-y-1.5">
                        <div className="h-2 w-4/5 rounded bg-white/15" />
                        <div className="h-2 w-3/5 rounded bg-white/10" />
                      </div>
                    </div>
                    <div className="h-32 rounded-xl overflow-hidden border border-white/25 shadow-xl">
                      <img
                        src={albumTidal}
                        alt="Studio center"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="h-28 rounded-xl border border-white/12 bg-white/[0.04] p-2.5 flex flex-col justify-center gap-1.5">
                      <div className="h-2 w-full rounded bg-[#4800FF]/70" />
                      <div className="h-2 w-4/5 rounded bg-white/15" />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <p className="font-clock text-3xl text-white/90 tabular-nums">
                      {clockLabel}
                    </p>
                    <div className="w-28 h-28 rounded-2xl overflow-hidden border border-white/25 shadow-2xl">
                      <img
                        src={albumChrome}
                        alt="Stage centerpiece"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 mx-auto w-3/4 h-7 rounded-xl border border-white/15 bg-white/[0.06] flex items-center justify-between px-3">
                <div className="w-12 h-1.5 rounded bg-white/25" />
                <div className="w-4 h-4 rounded-full bg-[#4800FF]" />
                <div className="w-10 h-1.5 rounded bg-white/20" />
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section
          id="faq"
          className="max-w-4xl mx-auto px-4 sm:px-8 pb-20 sm:pb-28 space-y-8"
        >
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white text-center">
            {isEs ? 'Preguntas frecuentes' : 'Frequently Asked Questions'}
          </h2>
          <div className="divide-y divide-white/10 border-y border-white/10">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left py-1 text-sm sm:text-base font-medium text-white hover:text-[#c4b5fd] transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-zinc-400 leading-relaxed pr-6">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Final Conversion CTA */}
        <section className="max-w-5xl mx-auto px-4 sm:px-8 pb-20">
          <div
            className="rounded-3xl border border-[#4800FF]/40 p-8 sm:p-12 text-center space-y-5"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(72, 0, 255, 0.28), rgba(10, 12, 22, 0.92) 70%)',
            }}
          >
            <Music2 className="w-6 h-6 text-[#a78bfa] mx-auto" />
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white text-balance">
              {isEs
                ? 'Listo para transformar cómo escuchas Spotify.'
                : 'Ready to enter your custom Spotify stage.'}
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-xl mx-auto leading-relaxed">
              {isEs
                ? 'Crea tu cuenta ahora para guardar tus propios diseños, playlists, letras y sesión aislada de Spotify.'
                : 'Create your VYBE account to keep your own layouts, playlists, synced lyrics, and isolated Spotify link.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen('signup')}
                className="px-6 py-3 rounded-xl text-sm font-semibold bg-[#4800FF] hover:bg-[#591aff] text-white shadow-[0_10px_34px_rgba(72,0,255,0.5)] transition-colors"
              >
                {isEs ? 'Crear cuenta en VYBE' : 'Sign Up for VYBE'}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen('login')}
                className="px-6 py-3 rounded-xl text-sm font-medium bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white transition-colors"
              >
                {isEs ? 'Iniciar sesión' : 'Log In'}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-white/10 pt-8 pb-[max(2rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))] px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold tracking-[0.2em] text-white">
              VYBE
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isEs
                ? 'Reproductor visual con integración oficial de Spotify'
                : 'Visual Spotify Music Stage'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              className="hover:text-white transition-colors"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              className="hover:text-white transition-colors"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-white transition-colors"
            >
              {isEs ? 'Política de Privacidad' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-white transition-colors"
            >
              {isEs ? 'Términos del Servicio' : 'Terms of Service'}
            </button>
          </div>
        </div>
      </footer>

      <LegalModal kind={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
}
