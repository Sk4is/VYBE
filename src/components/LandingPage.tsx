import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  Pause,
  Play,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { LegalDocKind, LegalModal } from './LegalModal';
import { PWAInstallTrigger } from './PWAInstallControl';
import { VybeLogo } from './VybeLogo';
import {
  LandingCursorGlow,
  MagneticAction,
  useSurfaceSpotlight,
} from './landing/LandingCursorGlow';
import { LandingParticlesCanvas } from './landing/LandingParticlesCanvas';
import {
  InteractiveFeatureSuite,
  InteractiveStageShowcase,
  LANDING_DEMO_RELEASES,
} from './landing/LandingShowcaseSections';
import { ScrollReveal } from './landing/ScrollReveal';

export function LandingPage() {
  const { setAuthModalOpen, updateSettings } = useVybe();
  const { language } = useTranslation();
  const isEs = language === 'es';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);
  const [clockLabel, setClockLabel] = useState('21:48');
  const [heroMounted, setHeroMounted] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPlaying, setHeroPlaying] = useState(true);
  const [heroProgress, setHeroProgress] = useState(46);
  const spotlight = useSurfaceSpotlight();

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setHeroMounted(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!heroPlaying) return;
    const id = window.setInterval(() => {
      setHeroProgress((p) => (p >= 92 ? 18 : p + 3));
    }, 2400);
    return () => window.clearInterval(id);
  }, [heroPlaying]);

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
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const navLinks = [
    { id: 'showcase', label: isEs ? 'Demo en vivo' : 'Live Demo' },
    { id: 'features', label: isEs ? 'Funciones' : 'Features' },
    { id: 'layouts', label: isEs ? 'Diseños' : 'Layouts' },
    { id: 'how-it-works', label: isEs ? 'Cómo funciona' : 'How It Works' },
    { id: 'faq', label: isEs ? 'Preguntas' : 'FAQ' },
  ];

  const faqs = isEs
    ? [
        {
          q: '¿Necesito Spotify Premium para usar VYBE?',
          a: 'Puedes crear tu cuenta en VYBE, personalizar diseños, explorar catálogos, gestionar playlists y reproducir archivos locales gratuitamente. Para reproducir canciones completas en el navegador o mediante Spotify Connect, Spotify exige una suscripción activa de Spotify Premium.',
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
          a: 'Signing up for VYBE, customizing your visual stage, browsing search and artist discographies, organizing playlists, and playing local audio files work right away. Full streaming via Spotify Web Playback SDK and Spotify Connect requires an active Spotify Premium subscription per Spotify’s rules.',
        },
        {
          q: 'Do listeners need Spotify Developer credentials or API keys?',
          a: 'Never. Once signed into your VYBE account, click Connect Spotify and authorize with your standard Spotify login. Server OAuth handles everything securely.',
        },
        {
          q: 'Are Spotify accounts kept separate between VYBE users?',
          a: 'Yes. Each VYBE account stores its own encrypted session, personalized settings, playlists, favorites, and Spotify OAuth tokens independently. Logging out cleanly clears active playback caches.',
        },
        {
          q: 'How does password recovery and privacy control work?',
          a: 'When you sign up, VYBE generates a personal Backup Recovery Key so you can regain access immediately. Inside Account & Privacy you can also edit your profile, export your data as JSON, or permanently delete your account.',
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
          desc: 'Sign up in seconds and save your Backup Recovery Key to safeguard your layouts, playlists, and preferences.',
        },
        {
          step: '02',
          title: 'Link your Spotify account',
          desc: 'Authorize with standard Spotify login in one click—no developer setup needed. Spotify Premium unlocks full streaming.',
        },
        {
          step: '03',
          title: 'Shape your stage & press play',
          desc: 'Switch visual modes, calibrate synced lyrics, or drag floating modules—every choice auto-saves to your profile.',
        },
      ];

  const heroTotal = LANDING_DEMO_RELEASES.length;
  const heroRelease = LANDING_DEMO_RELEASES[heroIndex];
  const heroLyric = isEs ? heroRelease.lyricsEs[1] : heroRelease.lyricsEn[1];

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#08070D] text-[#F8F7FF] selection:bg-[#4A3BD1] selection:text-[#F8F7FF] overflow-x-hidden">
      {/* Subtle Dark-Purple Atmospheric Lighting */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      >
        <div
          className="absolute -top-[20%] left-1/2 -translate-x-1/2 w-[1120px] h-[640px] rounded-full opacity-40 blur-[140px]"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(74, 59, 209, 0.58), rgba(33, 24, 61, 0.45) 52%, transparent 78%)',
          }}
        />
        <div
          className="hidden sm:block absolute top-[46%] -left-[12%] w-[620px] h-[620px] rounded-full opacity-25 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(33, 24, 61, 0.85), rgba(74, 59, 209, 0.3) 50%, transparent 75%)',
          }}
        />
        <div
          className="hidden sm:block absolute bottom-[4%] -right-[10%] w-[680px] h-[580px] rounded-full opacity-25 blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(121, 105, 245, 0.3), rgba(33, 24, 61, 0.55) 52%, transparent 76%)',
          }}
        />
      </div>

      {/* Subtle Interactive Particle System & Desktop Cursor Aura */}
      <LandingParticlesCanvas />
      <LandingCursorGlow />

      {/* Strict 3-Zone Top Navigation Header */}
      <header className="sticky top-0 z-50 w-full backdrop-blur-xl bg-[#08070D]/80 border-b border-[#B9AEFF]/[0.08] pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:pl-[max(2rem,env(safe-area-inset-left,0px))] sm:pr-[max(2rem,env(safe-area-inset-right,0px))] h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Official Transparent VYBE Logo + Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('top');
            }}
            aria-label="VYBE"
            className="whitespace-nowrap shrink-0 flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7969F5]/60"
          >
            <VybeLogo size="sm" withWordmark />
          </a>

          {/* Zone 2: Concise Navigation Links (Desktop) */}
          <nav
            aria-label={isEs ? 'Navegación principal' : 'Landing navigation'}
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#A7A2B8]"
          >
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="relative py-1 hover:text-[#F8F7FF] transition-colors whitespace-nowrap shrink-0 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-full after:origin-left after:scale-x-0 hover:after:scale-x-100 after:bg-[#7969F5] after:transition-transform after:duration-200"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language Switcher + Auth Actions + Mobile Drawer Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div
              role="group"
              aria-label={isEs ? 'Idioma' : 'Language'}
              className="hidden sm:inline-flex items-center rounded-xl bg-[#100D19] border border-[#B9AEFF]/15 p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => updateSettings({ language: 'es' })}
                aria-pressed={language === 'es'}
                data-testid="landing-lang-es"
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'es'
                    ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                    : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                }`}
              >
                Español
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ language: 'en' })}
                aria-pressed={language === 'en'}
                data-testid="landing-lang-en"
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                    : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                }`}
              >
                English
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                updateSettings({ language: isEs ? 'en' : 'es' })
              }
              aria-label={isEs ? 'Cambiar idioma' : 'Toggle language'}
              className="sm:hidden text-xs font-semibold text-[#B9AEFF] hover:text-[#F8F7FF] px-2.5 py-2 rounded-xl bg-[#100D19] border border-[#B9AEFF]/15 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'ES' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              data-testid="landing-login-btn"
              className="hidden sm:inline-flex items-center text-sm font-medium text-[#F8F7FF]/90 hover:text-[#B9AEFF] px-3 py-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              data-testid="landing-signup-btn"
              className="px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] shadow-[0_6px_24px_rgba(74,59,209,0.5)] transition-all duration-200 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={isEs ? 'Abrir menú' : 'Toggle navigation menu'}
              className="lg:hidden p-2 rounded-xl text-[#F8F7FF] hover:bg-[#21183D]/70 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#B9AEFF]/12 bg-[#100D19]/95 backdrop-blur-2xl px-4 py-4 space-y-3 shadow-2xl">
            <nav
              aria-label={isEs ? 'Navegación móvil' : 'Mobile navigation'}
              className="flex flex-col space-y-1"
            >
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-[#F8F7FF]/90 hover:bg-[#21183D]/70 hover:text-[#B9AEFF] transition-colors"
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#08070D]/70 border border-white/10">
              <span className="text-xs font-medium text-[#A7A2B8]">
                {isEs ? 'Idioma' : 'Language'}
              </span>
              <div
                role="group"
                aria-label={isEs ? 'Idioma' : 'Language'}
                className="inline-flex rounded-lg bg-[#100D19] p-0.5 border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => updateSettings({ language: 'es' })}
                  aria-pressed={language === 'es'}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    language === 'es'
                      ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                      : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                  }`}
                >
                  Español
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ language: 'en' })}
                  aria-pressed={language === 'en'}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    language === 'en'
                      ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                      : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <PWAInstallTrigger
              variant="landing-drawer"
              onAction={() => setMobileMenuOpen(false)}
            />

            <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuthModalOpen('login');
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium bg-[#08070D] border border-[#B9AEFF]/20 text-[#F8F7FF]"
              >
                {isEs ? 'Iniciar sesión' : 'Log In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuthModalOpen('signup');
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold bg-[#4A3BD1] text-[#F8F7FF]"
              >
                {isEs ? 'Crear cuenta' : 'Sign Up'}
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="top" className="relative z-10">
        {/* Cinematic Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 sm:pt-14 lg:pt-16 pb-10 sm:pb-16 min-h-[calc(100dvh-64px)] flex flex-col justify-between">
          <div className="grid grid-cols-1 lg:grid-cols-[1.06fr_0.94fr] gap-10 lg:gap-12 items-center my-auto py-4">
            {/* Hero Typography, Floating Official Emblem & Actions */}
            <div className="space-y-6">
              <div
                className="flex items-center gap-4 transition-all duration-700"
                style={{
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,14px,0)',
                }}
              >
                <VybeLogo size="hero" floating glow />
                <div className="space-y-1">
                  <p className="font-display text-xs tracking-[0.26em] uppercase text-[#B9AEFF] font-semibold">
                    VYBE
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-[#A7A2B8]">
                    {isEs
                      ? 'Plataforma visual musical impulsada por Spotify'
                      : 'Spotify-Powered Spatial Music Experience'}
                  </p>
                </div>
              </div>

              <h1
                className="font-display font-semibold tracking-tight text-[#F8F7FF] leading-[1.04] text-balance transition-all duration-700 delay-75"
                style={{
                  fontSize: 'clamp(2.4rem, 5vw, 4.45rem)',
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,18px,0)',
                }}
              >
                {isEs ? (
                  <>
                    Tu música.{' '}
                    <span className="bg-gradient-to-r from-[#F8F7FF] via-[#B9AEFF] to-[#7969F5] bg-clip-text text-transparent">
                      Tu ambiente.
                    </span>{' '}
                    Tu VYBE.
                  </>
                ) : (
                  <>
                    Your Music.{' '}
                    <span className="bg-gradient-to-r from-[#F8F7FF] via-[#B9AEFF] to-[#7969F5] bg-clip-text text-transparent">
                      Your Atmosphere.
                    </span>{' '}
                    Your VYBE.
                  </>
                )}
              </h1>

              <p
                className="text-base sm:text-lg text-[#A7A2B8] leading-relaxed max-w-xl transition-all duration-700 delay-150"
                style={{
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,16px,0)',
                }}
              >
                {isEs
                  ? 'Carrusel de álbumes en 3D, letras sincronizadas con precisión de milisegundos, Lienzo dinámico, visualizador WebGL reactivo y diseños modulares guardados en tu propia cuenta.'
                  : 'An obsidian-and-violet listening stage pairing a true-centered 3D coverflow, synced lyrics, dynamic Canvas loops, reactive shaders, and customizable layouts saved to your account.'}
              </p>

              <div
                className="flex flex-wrap items-center gap-3.5 pt-1 transition-all duration-700 delay-200"
                style={{
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,14px,0)',
                }}
              >
                <MagneticAction strength={5}>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen('signup')}
                    className="group inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] shadow-[0_12px_36px_rgba(74,59,209,0.55)] transition-all duration-200 whitespace-nowrap"
                  >
                    <span>
                      {isEs ? 'Crear cuenta gratis' : 'Start Your Stage'}
                    </span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                </MagneticAction>

                <button
                  type="button"
                  onClick={() => scrollToSection('showcase')}
                  className="px-6 py-3.5 rounded-xl text-sm font-medium bg-[#100D19] hover:bg-[#21183D]/70 border border-[#B9AEFF]/20 hover:border-[#7969F5]/55 text-[#F8F7FF] transition-colors whitespace-nowrap"
                >
                  {isEs ? 'Probar demo interactiva' : 'Try Interactive Demo'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A7A2B8] pt-1">
                <span>
                  {isEs
                    ? 'Spotify Premium para streaming completo'
                    : 'Spotify Premium for full streaming'}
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

            {/* Interactive Hero Stage Demonstration */}
            <div
              className="relative transition-all duration-700 delay-150"
              style={{
                opacity: heroMounted ? 1 : 0,
                transform: heroMounted
                  ? 'translate3d(0,0,0) scale(1)'
                  : 'translate3d(0,22px,0) scale(0.97)',
              }}
            >
              <div
                aria-hidden="true"
                className="absolute -inset-6 rounded-full blur-3xl opacity-55 pointer-events-none transition-all duration-700"
                style={{
                  background: `radial-gradient(circle at 50% 50%, rgba(${heroRelease.glow}, 0.45), rgba(33, 24, 61, 0.35) 55%, transparent 75%)`,
                }}
              />

              <div
                {...spotlight}
                className="relative rounded-3xl border border-[#B9AEFF]/20 bg-[#100D19]/90 p-5 sm:p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85),0_0_60px_-20px_rgba(74,59,209,0.5)] overflow-hidden"
                style={{
                  backgroundImage:
                    'radial-gradient(360px circle at var(--vybe-spot-x, 50%) var(--vybe-spot-y, 30%), rgba(121, 105, 245, 0.18), transparent 65%)',
                }}
              >
                <div className="flex items-center justify-between text-[11px] text-[#A7A2B8] mb-3">
                  <VybeLogo size="xs" withWordmark />
                  <span className="tabular-nums font-clock text-sm text-[#F8F7FF]/85">
                    {clockLabel}
                  </span>
                </div>

                {/* Interactive Layered 3D Hero Coverflow Frame */}
                <div
                  className="relative flex items-center justify-center py-4 sm:py-5 gap-2 sm:gap-3"
                  style={{ perspective: '900px' }}
                >
                  <button
                    type="button"
                    aria-label={isEs ? 'Carátula anterior' : 'Previous cover'}
                    onClick={() =>
                      setHeroIndex((i) => (i - 1 + heroTotal) % heroTotal)
                    }
                    className="p-2 rounded-full bg-[#08070D]/75 border border-white/10 text-[#A7A2B8] hover:text-[#F8F7FF] hover:border-[#7969F5]/50 transition-colors shrink-0 z-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center justify-center">
                    {[-1, 0, 1].map((offset) => {
                      const idx = (heroIndex + offset + heroTotal) % heroTotal;
                      const item = LANDING_DEMO_RELEASES[idx];
                      const isCenter = offset === 0;
                      return (
                        <button
                          key={`${item.id}-${offset}`}
                          type="button"
                          onClick={() => setHeroIndex(idx)}
                          aria-label={item.album}
                          className={`relative overflow-hidden transition-all duration-500 border shrink-0 ${
                            isCenter
                              ? 'z-20 w-40 h-40 sm:w-48 sm:h-48 rounded-2xl border-[#B9AEFF]/40 shadow-[0_24px_65px_rgba(0,0,0,0.9),0_0_45px_rgba(74,59,209,0.45)]'
                              : 'hidden sm:block z-10 w-24 h-24 rounded-xl border-white/10 opacity-45 hover:opacity-75'
                          }`}
                          style={
                            isCenter
                              ? undefined
                              : {
                                  transform:
                                    offset < 0
                                      ? 'translate3d(14px, 0, -40px) rotateY(22deg) scale(0.92)'
                                      : 'translate3d(-14px, 0, -40px) rotateY(-22deg) scale(0.92)',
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
                    onClick={() => setHeroIndex((i) => (i + 1) % heroTotal)}
                    className="p-2 rounded-full bg-[#08070D]/75 border border-white/10 text-[#A7A2B8] hover:text-[#F8F7FF] hover:border-[#7969F5]/50 transition-colors shrink-0 z-30"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Synced Lyric Snippet + Mini Transport */}
                <div className="mt-3 rounded-2xl bg-[#08070D]/80 border border-white/[0.08] p-3.5 space-y-2.5">
                  <p className="text-center font-display text-sm sm:text-base font-medium text-[#F8F7FF]">
                    “{heroLyric}”
                  </p>
                  <div className="flex items-center justify-between gap-3 text-[11px] text-[#A7A2B8]">
                    <span className="truncate">
                      {heroRelease.title} · {heroRelease.artist}
                    </span>
                    <button
                      type="button"
                      onClick={() => setHeroPlaying((p) => !p)}
                      aria-label={
                        heroPlaying
                          ? isEs
                            ? 'Pausar vista previa'
                            : 'Pause preview'
                          : isEs
                            ? 'Reproducir vista previa'
                            : 'Play preview'
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#4A3BD1]/35 hover:bg-[#4A3BD1]/60 border border-[#7969F5]/40 text-[#F8F7FF] transition-colors shrink-0"
                    >
                      {heroPlaying ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      <span className="tabular-nums">01:42</span>
                    </button>
                  </div>
                  <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#4A3BD1] via-[#7969F5] to-[#B9AEFF] transition-all duration-700"
                      style={{ width: `${heroProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Subtle Animated Scroll Indicator */}
          <div className="pt-4 pb-2 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToSection('showcase')}
              aria-label={
                isEs
                  ? 'Desplazarse al escenario interactivo'
                  : 'Scroll to stage showcase'
              }
              className="group flex flex-col items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase text-[#A7A2B8] hover:text-[#B9AEFF] transition-colors"
            >
              <span>{isEs ? 'Explorar demo' : 'Explore Demo'}</span>
              <ChevronDown className="w-4 h-4 text-[#7969F5] animate-vybe-scroll-cue" />
            </button>
          </div>
        </section>

        {/* Delicate Separator */}
        <div
          aria-hidden="true"
          className="max-w-7xl mx-auto px-4 sm:px-8"
        >
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#4A3BD1]/45 to-transparent" />
        </div>

        {/* Live Interactive Product Showcase */}
        <InteractiveStageShowcase isEs={isEs} clockLabel={clockLabel} />

        {/* Interactive Feature Panels A–E + Responsive Multi-Device */}
        <InteractiveFeatureSuite isEs={isEs} clockLabel={clockLabel} />

        {/* How VYBE Works */}
        <section
          id="how-it-works"
          className="max-w-7xl mx-auto px-4 sm:px-8 py-14 sm:py-20 space-y-10"
        >
          <ScrollReveal>
            <div className="border-t border-[#B9AEFF]/12 pt-14 space-y-3 max-w-2xl">
              <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#B9AEFF]">
                {isEs ? 'En tres pasos' : 'Getting Started'}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#F8F7FF] tracking-tight">
                {isEs ? 'Cómo funciona VYBE' : 'How VYBE works'}
              </h2>
              <p className="text-sm sm:text-base text-[#A7A2B8] leading-relaxed">
                {isEs
                  ? 'Tres pasos sencillos desde el registro hasta un escenario totalmente tuyo.'
                  : 'Three clean steps from sign-up to a custom stage synced across your sessions.'}
              </p>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {stepItems.map((item, idx) => (
              <ScrollReveal key={item.step} delayMs={idx * 70}>
                <div className="h-full rounded-2xl border border-[#B9AEFF]/12 bg-[#100D19]/75 p-6 space-y-3 relative overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-[#4A3BD1]/80 via-[#7969F5]/60 to-transparent"
                  />
                  <p className="font-mono text-xs text-[#B9AEFF] tabular-nums">
                    {item.step}.
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#F8F7FF]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#A7A2B8] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* FAQ Accordion */}
        <section
          id="faq"
          className="max-w-4xl mx-auto px-4 sm:px-8 py-14 sm:py-20 space-y-8"
        >
          <ScrollReveal>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F7FF] text-center">
              {isEs ? 'Preguntas frecuentes' : 'Frequently Asked Questions'}
            </h2>
          </ScrollReveal>
          <div className="divide-y divide-[#B9AEFF]/12 border-y border-[#B9AEFF]/12">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left py-1 text-sm sm:text-base font-medium text-[#F8F7FF] hover:text-[#B9AEFF] transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#A7A2B8] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#7969F5]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-[#A7A2B8] leading-relaxed pr-6">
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
          <ScrollReveal>
            <div
              {...spotlight}
              className="rounded-3xl border border-[#4A3BD1]/50 p-8 sm:p-12 text-center space-y-5 relative overflow-hidden"
              style={{
                background:
                  'radial-gradient(circle at 50% 0%, rgba(74, 59, 209, 0.3), rgba(16, 13, 25, 0.94) 72%)',
              }}
            >
              <div className="flex justify-center">
                <VybeLogo size="lg" floating glow />
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#F8F7FF] text-balance">
                {isEs
                  ? 'Listo para transformar cómo escuchas Spotify.'
                  : 'Enter a listening stage built around your music.'}
              </h2>
              <p className="text-sm sm:text-base text-[#A7A2B8] max-w-xl mx-auto leading-relaxed">
                {isEs
                  ? 'Crea tu cuenta ahora para guardar tus propios diseños, playlists, letras y sesión aislada de Spotify.'
                  : 'Create your VYBE account to keep your own layouts, playlists, synced lyrics, and isolated Spotify connection.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
                <MagneticAction strength={5}>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen('signup')}
                    className="px-6 py-3 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-[#F8F7FF] shadow-[0_12px_36px_rgba(74,59,209,0.55)] transition-colors whitespace-nowrap"
                  >
                    {isEs ? 'Crear cuenta en VYBE' : 'Sign Up for VYBE'}
                  </button>
                </MagneticAction>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen('login')}
                  className="px-6 py-3 rounded-xl text-sm font-medium bg-[#08070D]/80 hover:bg-[#21183D]/70 border border-[#B9AEFF]/20 text-[#F8F7FF] transition-colors whitespace-nowrap"
                >
                  {isEs ? 'Iniciar sesión' : 'Log In'}
                </button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-[#B9AEFF]/10 pt-8 pb-[max(2rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:pl-[max(2rem,env(safe-area-inset-left,0px))] sm:pr-[max(2rem,env(safe-area-inset-right,0px))]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#A7A2B8]">
          <div className="flex items-center gap-3">
            <VybeLogo size="xs" withWordmark />
            <span aria-hidden="true">·</span>
            <span>
              {isEs
                ? 'Reproductor visual con integración oficial de Spotify'
                : 'Spatial Spotify Music Platform'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              className="hover:text-[#F8F7FF] transition-colors"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              className="hover:text-[#F8F7FF] transition-colors"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-[#F8F7FF] transition-colors"
            >
              {isEs ? 'Política de Privacidad' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-[#F8F7FF] transition-colors"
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
