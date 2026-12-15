import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { LegalDocKind, LegalModal } from './LegalModal';
import { PWAInstallTrigger } from './PWAInstallControl';
import { VybeLogo } from './VybeLogo';
import { CanvasLyricsShowcase } from './landing/CanvasLyricsShowcase';
import { HeroDesktopStagePreview } from './landing/HeroDesktopStagePreview';
import { InteractiveStageShowcase } from './landing/InteractiveStageShowcase';
import { LandingCursorGlow, MagneticAction } from './landing/LandingCursorGlow';
import { LandingParticlesCanvas } from './landing/LandingParticlesCanvas';
import { MobileExperienceShowcase } from './landing/MobileExperienceShowcase';
import { PersonalizationAndLibrarySections } from './landing/PersonalizationAndLibrarySections';
import { ScrollReveal } from './landing/ScrollReveal';

export function LandingPage() {
  const { setAuthModalOpen, updateSettings } = useVybe();
  const { language } = useTranslation();
  const isEs = language === 'es';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);
  const [clockLabel, setClockLabel] = useState('21:48');
  const [heroMounted, setHeroMounted] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setHeroMounted(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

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
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    el.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const navLinks = [
    { id: 'showcase', label: isEs ? 'Reproductor' : 'Player' },
    { id: 'canvas-lyrics', label: isEs ? 'Canvas y letras' : 'Canvas & Lyrics' },
    { id: 'mobile', label: isEs ? 'Móvil' : 'Mobile' },
    {
      id: 'personalization',
      label: isEs ? 'Personalización' : 'Personalization',
    },
    { id: 'library', label: isEs ? 'Biblioteca' : 'Library' },
  ];

  return (
    <div className="relative h-full min-h-full w-full bg-[#06070A] text-[#F8FAFC] selection:bg-white/25 selection:text-white overflow-y-auto overflow-x-hidden">
      {/* Subtle Obsidian & Neutral Glass Atmospheric Lighting */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      >
        <div
          className="absolute -top-[22%] left-1/2 -translate-x-1/2 w-[1080px] h-[580px] rounded-full opacity-35 blur-[150px]"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(148, 163, 184, 0.22), rgba(100, 116, 139, 0.14) 48%, transparent 78%)',
          }}
        />
        <div
          className="hidden sm:block absolute bottom-[6%] -right-[10%] w-[620px] h-[540px] rounded-full opacity-20 blur-[140px]"
          style={{
            background:
              'radial-gradient(circle, rgba(148, 163, 184, 0.18), rgba(30, 41, 59, 0.25) 55%, transparent 78%)',
          }}
        />
      </div>

      {/* Subtle Obsidian Particle Drift & Desktop Glass Cursor Sheen */}
      <LandingParticlesCanvas />
      <LandingCursorGlow />

      {/* Clean 3-Zone Top Navigation Header */}
      <header className="sticky top-0 z-50 w-full backdrop-blur-xl bg-[#06070A]/75 max-md:bg-[#06070A]/45 border-b border-white/[0.08] pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:pl-[max(2rem,env(safe-area-inset-left,0px))] sm:pr-[max(2rem,env(safe-area-inset-right,0px))] h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: VYBE Logo */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('top');
            }}
            aria-label="VYBE"
            className="whitespace-nowrap shrink-0 flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <VybeLogo size="sm" withWordmark />
          </a>

          {/* Zone 2: Single-line Navigation Links */}
          <nav
            aria-label={isEs ? 'Navegación principal' : 'Main navigation'}
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-white/65"
          >
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="relative py-1 hover:text-white transition-colors whitespace-nowrap shrink-0 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-full after:origin-left after:scale-x-0 hover:after:scale-x-100 after:bg-white/75 after:transition-transform after:duration-200"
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
              className="hidden sm:inline-flex items-center rounded-xl bg-white/[0.04] border border-white/[0.1] p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => updateSettings({ language: 'es' })}
                aria-pressed={language === 'es'}
                data-testid="landing-lang-es"
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'es'
                    ? 'bg-white/[0.14] text-white'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ language: 'en' })}
                aria-pressed={language === 'en'}
                data-testid="landing-lang-en"
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white/[0.14] text-white'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                updateSettings({ language: isEs ? 'en' : 'es' })
              }
              aria-label={isEs ? 'Cambiar idioma' : 'Toggle language'}
              className="sm:hidden text-xs font-semibold text-white/80 hover:text-white px-2.5 py-2 rounded-xl bg-white/[0.05] border border-white/[0.12] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'ES' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              data-testid="landing-login-btn"
              className="hidden sm:inline-flex items-center text-sm font-medium text-white/80 hover:text-white px-3 py-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              data-testid="landing-signup-btn"
              className="px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_6px_24px_rgba(255,255,255,0.2)] transition-all duration-200 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={isEs ? 'Abrir menú' : 'Toggle navigation menu'}
              className="lg:hidden p-2 rounded-xl text-white hover:bg-white/[0.08] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Liquid Glass Mobile Navigation Sheet */}
        {mobileMenuOpen && (
          <div className="lg:hidden px-3 pb-3 pt-2">
            <div className="vybe-liquid-glass rounded-2xl p-4 space-y-3">
              <nav
                aria-label={isEs ? 'Navegación móvil' : 'Mobile navigation'}
                className="flex flex-col space-y-1"
              >
                {navLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToSection(link.id)}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-white/90 hover:bg-white/[0.08] transition-colors"
                  >
                    {link.label}
                  </button>
                ))}
              </nav>

              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                <span className="text-xs font-medium text-white/60">
                  {isEs ? 'Idioma' : 'Language'}
                </span>
                <div
                  role="group"
                  aria-label={isEs ? 'Idioma' : 'Language'}
                  className="inline-flex rounded-lg bg-black/40 p-0.5 border border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => updateSettings({ language: 'es' })}
                    aria-pressed={language === 'es'}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      language === 'es'
                        ? 'bg-white/[0.15] text-white'
                        : 'text-white/55 hover:text-white'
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
                        ? 'bg-white/[0.15] text-white'
                        : 'text-white/55 hover:text-white'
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
                  className="min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium bg-white/[0.06] border border-white/15 text-white"
                >
                  {isEs ? 'Iniciar sesión' : 'Log In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen('signup');
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950"
                >
                  {isEs ? 'Crear cuenta' : 'Sign Up'}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="top" className="relative z-10">
        {/* SECTION 1: CINEMATIC HERO */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 sm:pt-14 lg:pt-16 pb-10 sm:pb-16 min-h-[calc(100dvh-64px)] flex flex-col justify-between">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.04fr] gap-10 lg:gap-12 items-center my-auto py-4">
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
                <div className="space-y-0.5">
                  <p className="font-display text-xs tracking-[0.26em] uppercase text-white/75 font-semibold">
                    VYBE
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-[#A1A6B5]">
                    {isEs
                      ? 'Reproductor visual conectado a Spotify'
                      : 'Spatial Visual Player Connected to Spotify'}
                  </p>
                </div>
              </div>

              <h1
                className="font-display font-semibold tracking-tight text-white leading-[1.04] text-balance transition-all duration-700 delay-75"
                style={{
                  fontSize: 'clamp(2.45rem, 5.1vw, 4.5rem)',
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,18px,0)',
                }}
              >
                {isEs ? (
                  <>
                    Tu música.{' '}
                    <span className="bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                      Tu universo.
                    </span>
                  </>
                ) : (
                  <>
                    Your music.{' '}
                    <span className="bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                      Your universe.
                    </span>
                  </>
                )}
              </h1>

              <p
                className="text-base sm:text-lg text-[#A1A6B5] leading-relaxed max-w-xl transition-all duration-700 delay-150"
                style={{
                  opacity: heroMounted ? 1 : 0,
                  transform: heroMounted
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(0,16px,0)',
                }}
              >
                {isEs
                  ? 'Carrusel 3D de álbumes, Spotify Canvas, letras sincronizadas con LRCLIB, estética Liquid Glass móvil y diseños personalizables guardados en tu cuenta.'
                  : 'A 3D album stage pairing Spotify Canvas, LRCLIB synced lyrics, adaptive Liquid Glass on mobile, and customizable layouts saved to your account.'}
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
                    className="group inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_12px_36px_rgba(255,255,255,0.2)] transition-all duration-200 whitespace-nowrap"
                  >
                    <span>
                      {isEs ? 'Crear cuenta gratis' : 'Create Free Account'}
                    </span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                </MagneticAction>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen('login')}
                  className="px-6 py-3.5 rounded-xl text-sm font-medium vybe-liquid-glass-pill text-white hover:bg-white/[0.1] transition-colors whitespace-nowrap"
                >
                  {isEs ? 'Iniciar sesión' : 'Log In'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/50 pt-1">
                <span>
                  {isEs
                    ? 'Spotify Premium para streaming completo'
                    : 'Spotify Premium for full streaming'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isEs
                    ? 'Sin claves de desarrollador'
                    : 'No developer setup'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isEs
                    ? 'Audio local y Spotify Connect'
                    : 'Local media & Spotify Connect'}
                </span>
              </div>
            </div>

            {/* Authentic Desktop Stage Preview */}
            <div
              className="transition-all duration-700 delay-150"
              style={{
                opacity: heroMounted ? 1 : 0,
                transform: heroMounted
                  ? 'translate3d(0,0,0) scale(1)'
                  : 'translate3d(0,22px,0) scale(0.97)',
              }}
            >
              <HeroDesktopStagePreview isEs={isEs} clockLabel={clockLabel} />
            </div>
          </div>

          {/* Scroll Indicator */}
          <div className="pt-4 pb-2 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToSection('showcase')}
              aria-label={isEs ? 'Explorar VYBE' : 'Explore VYBE'}
              className="group flex flex-col items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase text-white/50 hover:text-white transition-colors"
            >
              <span>{isEs ? 'Explorar VYBE' : 'Explore VYBE'}</span>
              <ChevronDown className="w-4 h-4 text-white/60 animate-vybe-scroll-cue" />
            </button>
          </div>
        </section>

        {/* Subtle Separator */}
        <div aria-hidden="true" className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
        </div>

        {/* SECTION 2: AUTHENTIC INTERACTIVE PLAYER PREVIEW */}
        <InteractiveStageShowcase isEs={isEs} clockLabel={clockLabel} />

        {/* Subtle Separator */}
        <div aria-hidden="true" className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
        </div>

        {/* SECTION 3: CANVAS & SYNCED LYRICS SHOWCASE */}
        <CanvasLyricsShowcase isEs={isEs} clockLabel={clockLabel} />

        {/* Subtle Separator */}
        <div aria-hidden="true" className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
        </div>

        {/* SECTION 4: REAL MOBILE LIQUID GLASS PLAYER & COLLECTIBLE SHARING */}
        <MobileExperienceShowcase isEs={isEs} />

        {/* Subtle Separator */}
        <div aria-hidden="true" className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
        </div>

        {/* SECTIONS 5 & 6: ACTUAL PERSONALIZATION + LIBRARY & DISCOVERY */}
        <PersonalizationAndLibrarySections isEs={isEs} />

        {/* SECTION 7: FINAL CONVERSION CTA */}
        <section className="max-w-5xl mx-auto px-4 sm:px-8 pb-20 pt-6">
          <ScrollReveal>
            <div className="vybe-liquid-glass rounded-[30px] p-8 sm:p-14 text-center space-y-5 relative overflow-hidden">
              <div className="flex justify-center">
                <VybeLogo size="lg" floating glow />
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white text-balance">
                {isEs
                  ? 'Tu música merece algo más que darle al play.'
                  : 'Your music deserves more than just pressing play.'}
              </h2>
              <p className="text-sm sm:text-base text-[#A1A6B5] max-w-xl mx-auto leading-relaxed">
                {isEs
                  ? 'Crea tu cuenta gratuita para guardar tus diseños, listas y preferencias, y conecta tu cuenta habitual de Spotify cuando quieras.'
                  : 'Create your free VYBE account to keep your layouts, playlists, and preferences synced—and link your Spotify account whenever you’re ready.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
                <MagneticAction strength={5}>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen('signup')}
                    className="px-6 py-3.5 rounded-xl text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_12px_36px_rgba(255,255,255,0.2)] transition-colors whitespace-nowrap"
                  >
                    {isEs ? 'Empieza con VYBE' : 'Get Started with VYBE'}
                  </button>
                </MagneticAction>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen('login')}
                  className="px-6 py-3.5 rounded-xl text-sm font-medium vybe-liquid-glass-pill text-white hover:bg-white/[0.1] transition-colors whitespace-nowrap"
                >
                  {isEs ? 'Ya tengo una cuenta' : 'I Already Have an Account'}
                </button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] pt-8 pb-[max(2rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:pl-[max(2rem,env(safe-area-inset-left,0px))] sm:pr-[max(2rem,env(safe-area-inset-right,0px))]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/50">
          <div className="flex items-center gap-3">
            <VybeLogo size="xs" withWordmark />
            <span aria-hidden="true">·</span>
            <span>
              {isEs
                ? 'Reproductor visual conectado a Spotify'
                : 'Spatial Visual Player Connected to Spotify'}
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
              {isEs ? 'Privacidad' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-white transition-colors"
            >
              {isEs ? 'Términos' : 'Terms'}
            </button>
          </div>
        </div>
      </footer>

      <LegalModal kind={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
}
