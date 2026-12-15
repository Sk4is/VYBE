import { ArrowRight, ChevronDown } from 'lucide-react';
import { PointerEvent, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { LegalDocKind, LegalModal } from './LegalModal';
import { VybeLogo } from './VybeLogo';
import { LandingNavbar, LandingNavLink } from './landing/LandingNavbar';
import {
  ExperienceSpatialComposition,
  HeroAtmosphericBackdrop,
  HeroOrbitalHorizon,
  ImmersionHarmonicComposition,
} from './landing/LandingVisuals';
import { ScrollReveal } from './landing/ScrollReveal';

function updateCtaSpotlight(e: PointerEvent<HTMLButtonElement>) {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--cta-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--cta-y', `${e.clientY - rect.top}px`);
}

export function LandingPage() {
  const { setAuthModalOpen, updateSettings } = useVybe();
  const { language } = useTranslation();
  const isEs = language === 'es';

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  const handleContainerScroll = () => {
    const top = scrollContainerRef.current?.scrollTop ?? 0;
    const isNowScrolled = top > 28;
    setScrolled((prev) => (prev !== isNowScrolled ? isNowScrolled : prev));
  };

  const scrollToSection = (sectionId: string) => {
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

  const navLinks: LandingNavLink[] = [
    { id: 'top', label: isEs ? 'Inicio' : 'Home' },
    { id: 'experiencia', label: isEs ? 'Experiencia' : 'Experience' },
    { id: 'funciones', label: isEs ? 'Funciones' : 'Features' },
  ];

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleContainerScroll}
      className="vybe-landing-root relative h-full min-h-full w-full bg-[#08070D] text-[#F7F4FF] selection:bg-[#7538FF]/35 selection:text-[#F7F4FF] overflow-y-auto overflow-x-hidden"
    >
      <HeroAtmosphericBackdrop />

      <LandingNavbar
        isEs={isEs}
        language={language}
        scrolled={scrolled}
        navLinks={navLinks}
        onScrollToSection={scrollToSection}
        onChangeLanguage={(lang) => updateSettings({ language: lang })}
        onOpenAuth={(mode) => setAuthModalOpen(mode)}
      />

      <main className="relative z-10">
        {/* SECTION A — HERO: VYBE AS THE VISUAL PROTAGONIST */}
        <section
          id="top"
          className="relative scroll-mt-24 min-h-[calc(100dvh-76px)] max-w-6xl mx-auto px-5 sm:px-8 pt-4 sm:pt-8 pb-8 flex flex-col justify-between items-center text-center overflow-hidden"
        >
          <HeroOrbitalHorizon />

          <div className="relative z-10 my-auto py-4 sm:py-6 max-w-4xl mx-auto flex flex-col items-center">
            {/* Large Enlarged VYBE Logo with Breathing Violet Glow */}
            <ScrollReveal immediate delayMs={95} yOffset={22} blurPx={12} scaleFrom={0.96}>
              <div className="relative flex items-center justify-center mb-3 sm:mb-4">
                <div
                  aria-hidden="true"
                  className="absolute w-36 h-36 sm:w-48 sm:h-48 rounded-full blur-[46px] vybe-landing-halo-breathe pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(166, 107, 255, 0.42) 0%, rgba(72, 0, 255, 0.28) 52%, transparent 78%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute w-28 h-28 sm:w-36 sm:h-36 rounded-full border border-[#A66BFF]/20 pointer-events-none"
                />
                <VybeLogo
                  size="hero"
                  glow={false}
                  imgClassName="relative z-10 w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 drop-shadow-[0_0_30px_rgba(117,56,255,0.62)]"
                />
              </div>
            </ScrollReveal>

            {/* Prominent VYBE Brand Wordmark */}
            <ScrollReveal immediate delayMs={160} yOffset={20} blurPx={10} scaleFrom={0.98}>
              <p className="font-display font-semibold text-2xl sm:text-3xl md:text-[2.35rem] tracking-[0.34em] pl-[0.34em] bg-gradient-to-b from-[#F7F4FF] via-[#E5D7FF] to-[#A66BFF] bg-clip-text text-transparent drop-shadow-[0_0_24px_rgba(117,56,255,0.45)] mb-4 sm:mb-5">
                VYBE
              </p>
            </ScrollReveal>

            {/* Main Hero Headline */}
            <h1
              className="font-display font-semibold tracking-[-0.035em] leading-[1.03] text-balance"
              style={{ fontSize: 'clamp(2.5rem, 5.5vw, 4.75rem)' }}
            >
              <ScrollReveal
                immediate
                delayMs={225}
                yOffset={24}
                blurPx={12}
                scaleFrom={0.985}
              >
                <span className="block text-[#F7F4FF]">
                  {isEs ? 'Tu música.' : 'Your music.'}
                </span>
              </ScrollReveal>

              <ScrollReveal
                immediate
                delayMs={295}
                yOffset={24}
                blurPx={12}
                scaleFrom={0.985}
              >
                <span className="block bg-gradient-to-r from-[#7538FF] via-[#A66BFF] to-[#EFE6FF] bg-clip-text text-transparent">
                  {isEs ? 'Tu universo.' : 'Your universe.'}
                </span>
              </ScrollReveal>
            </h1>

            <ScrollReveal immediate delayMs={360} yOffset={18} blurPx={10}>
              <p className="mt-4 sm:mt-5 text-base sm:text-xl text-[#AAA4B6] max-w-xl mx-auto leading-relaxed">
                {isEs
                  ? 'Escucha, personaliza y vive la música a tu manera.'
                  : 'Listen, customize, and live your music your way.'}
              </p>
            </ScrollReveal>

            <ScrollReveal immediate delayMs={425} yOffset={16} blurPx={8}>
              <div className="mt-7 sm:mt-8 flex flex-wrap items-center justify-center gap-3.5 sm:gap-4">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen('signup')}
                  onPointerMove={updateCtaSpotlight}
                  className="vybe-landing-cta-primary group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full text-sm sm:text-[15px] font-semibold text-[#F7F4FF] border border-[#A66BFF]/35 hover:border-[#A66BFF]/65 transition-all duration-200 whitespace-nowrap"
                >
                  <span className="relative z-10">
                    {isEs ? 'Empezar con VYBE' : 'Get Started with VYBE'}
                  </span>
                  <ArrowRight className="relative z-10 w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('experiencia')}
                  className="px-5 py-3.5 rounded-full text-sm font-medium text-[#AAA4B6] hover:text-[#F7F4FF] hover:bg-[#110E19]/75 border border-transparent hover:border-[#B491FF]/20 transition-all duration-200 whitespace-nowrap"
                >
                  {isEs ? 'Explorar la experiencia' : 'Explore the experience'}
                </button>
              </div>
            </ScrollReveal>
          </div>

          <ScrollReveal immediate delayMs={490} yOffset={10} blurPx={4}>
            <div className="relative z-10 pt-3">
              <button
                type="button"
                onClick={() => scrollToSection('experiencia')}
                aria-label={isEs ? 'Desplazarse hacia abajo' : 'Scroll down'}
                className="group inline-flex flex-col items-center gap-1.5 text-[11px] tracking-[0.2em] uppercase text-[#AAA4B6]/70 hover:text-[#F7F4FF] transition-colors"
              >
                <span>{isEs ? 'Descubrir' : 'Discover'}</span>
                <ChevronDown className="w-4 h-4 text-[#A66BFF] animate-vybe-scroll-cue" />
              </button>
            </div>
          </ScrollReveal>
        </section>

        {/* SECTION B — PERSONAL EXPERIENCE */}
        <section
          id="experiencia"
          className="scroll-mt-24 max-w-6xl mx-auto px-5 sm:px-8 py-24 sm:py-32"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-12 lg:gap-16 items-center">
            <div className="space-y-6">
              <ScrollReveal delayMs={0}>
                <p className="text-xs tracking-[0.22em] uppercase text-[#A66BFF] font-medium">
                  {isEs ? 'Experiencia personal' : 'Personal experience'}
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={85}>
                <h2
                  className="font-display font-semibold tracking-[-0.03em] leading-[1.08] text-[#F7F4FF] text-balance"
                  style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
                >
                  {isEs ? 'La música, a tu manera.' : 'Music, your way.'}
                </h2>
              </ScrollReveal>

              <ScrollReveal delayMs={165}>
                <p className="text-base sm:text-lg text-[#AAA4B6] leading-relaxed max-w-xl">
                  {isEs
                    ? 'Personaliza el diseño del reproductor, adapta la atmósfera visual a cada portada y guarda tus ajustes para que cada sesión se sienta verdaderamente tuya.'
                    : 'Tailor your player layout, adapt the visual atmosphere to every cover, and save your preferences so each listening session feels genuinely yours.'}
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={245}>
                <div className="pt-2 divide-y divide-[#F7F4FF]/[0.08] border-t border-b border-[#F7F4FF]/[0.08] max-w-lg">
                  <div className="py-3.5 flex items-baseline justify-between gap-4 text-sm">
                    <span className="text-[#F7F4FF] font-medium">
                      {isEs
                        ? 'Diseños y vistas configurables'
                        : 'Configurable layouts & stages'}
                    </span>
                    <span className="text-xs text-[#AAA4B6] shrink-0">
                      {isEs ? 'A tu medida' : 'Tailored'}
                    </span>
                  </div>
                  <div className="py-3.5 flex items-baseline justify-between gap-4 text-sm">
                    <span className="text-[#F7F4FF] font-medium">
                      {isEs
                        ? 'Atmósfera cromática adaptativa'
                        : 'Adaptive color atmosphere'}
                    </span>
                    <span className="text-xs text-[#AAA4B6] shrink-0">
                      {isEs ? 'Dinámica' : 'Dynamic'}
                    </span>
                  </div>
                  <div className="py-3.5 flex items-baseline justify-between gap-4 text-sm">
                    <span className="text-[#F7F4FF] font-medium">
                      {isEs
                        ? 'Preferencias guardadas en tu cuenta'
                        : 'Preferences saved to your account'}
                    </span>
                    <span className="text-xs text-[#AAA4B6] shrink-0">
                      {isEs ? 'Sincronizado' : 'Synced'}
                    </span>
                  </div>
                </div>
              </ScrollReveal>
            </div>

            <ScrollReveal delayMs={140} yOffset={24} scaleFrom={0.975}>
              <ExperienceSpatialComposition isEs={isEs} />
            </ScrollReveal>
          </div>
        </section>

        {/* Hairline Divider */}
        <div aria-hidden="true" className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#F7F4FF]/[0.1] to-transparent" />
        </div>

        {/* SECTION C — MUSIC THAT FEELS ALIVE */}
        <section
          id="inmersion"
          className="scroll-mt-24 max-w-6xl mx-auto px-5 sm:px-8 py-24 sm:py-32"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-12 lg:gap-16 items-center">
            <ScrollReveal
              delayMs={120}
              yOffset={24}
              scaleFrom={0.975}
              className="order-2 lg:order-1"
            >
              <ImmersionHarmonicComposition isEs={isEs} />
            </ScrollReveal>

            <div className="order-1 lg:order-2 space-y-6">
              <ScrollReveal delayMs={0}>
                <p className="text-xs tracking-[0.22em] uppercase text-[#A66BFF] font-medium">
                  {isEs ? 'Inmersión visual' : 'Visual immersion'}
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={85}>
                <h2
                  className="font-display font-semibold tracking-[-0.03em] leading-[1.08] text-[#F7F4FF] text-balance"
                  style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
                >
                  {isEs
                    ? 'No solo la escuches. Siéntela.'
                    : 'Don’t just listen. Feel it.'}
                </h2>
              </ScrollReveal>

              <ScrollReveal delayMs={165}>
                <p className="text-base sm:text-lg text-[#AAA4B6] leading-relaxed max-w-xl">
                  {isEs
                    ? 'Sigue cada verso con letras sincronizadas por LRCLIB, fondos Canvas y modos visuales envolventes pensados para disfrutar cada canción sin ruido visual.'
                    : 'Follow every line with LRCLIB synchronized lyrics, Canvas motion, and calm immersive viewing modes designed around the music itself.'}
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={245}>
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-lg">
                  <div className="border-t border-[#7538FF]/45 pt-4 space-y-1.5">
                    <p className="text-sm font-medium text-[#F7F4FF]">
                      {isEs ? 'Letras sincronizadas' : 'Synced lyrics'}
                    </p>
                    <p className="text-xs text-[#AAA4B6] leading-relaxed">
                      {isEs
                        ? 'Estilos tipográficos limpios sincronizados verso a verso.'
                        : 'Clean typographic lyric presets timed line by line.'}
                    </p>
                  </div>
                  <div className="border-t border-[#A66BFF]/35 pt-4 space-y-1.5">
                    <p className="text-sm font-medium text-[#F7F4FF]">
                      {isEs ? 'Canvas y Liquid Glass' : 'Canvas & Liquid Glass'}
                    </p>
                    <p className="text-xs text-[#AAA4B6] leading-relaxed">
                      {isEs
                        ? 'Encuadres sutiles en escritorio y estética móvil inmersiva.'
                        : 'Refined desktop framing and immersive mobile glass UI.'}
                    </p>
                  </div>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* Hairline Divider */}
        <div aria-hidden="true" className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#F7F4FF]/[0.1] to-transparent" />
        </div>

        {/* SECTION D — YOUR MUSIC UNIVERSE */}
        <section
          id="funciones"
          className="scroll-mt-24 max-w-6xl mx-auto px-5 sm:px-8 py-24 sm:py-32 space-y-14"
        >
          <div className="max-w-2xl space-y-4">
            <ScrollReveal delayMs={0}>
              <p className="text-xs tracking-[0.22em] uppercase text-[#A66BFF] font-medium">
                {isEs ? 'Ecosistema VYBE' : 'VYBE ecosystem'}
              </p>
            </ScrollReveal>

            <ScrollReveal delayMs={85}>
              <h2
                className="font-display font-semibold tracking-[-0.03em] leading-[1.08] text-[#F7F4FF] text-balance"
                style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
              >
                {isEs
                  ? 'Todo tu universo musical, en un lugar.'
                  : 'Your entire music universe, in one place.'}
              </h2>
            </ScrollReveal>
          </div>

          {/* Asymmetric 2-panel editorial feature showcase */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <ScrollReveal delayMs={70} className="lg:col-span-7 flex">
              <div className="w-full rounded-[28px] bg-gradient-to-br from-[#161126]/86 to-[#110E19]/84 backdrop-blur-xl border border-[#F7F4FF]/[0.1] hover:border-[#A66BFF]/35 transition-colors duration-300 p-8 sm:p-10 flex flex-col justify-between gap-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(3,2,10,0.55)]">
                <div className="space-y-4">
                  <p className="text-xs tracking-[0.18em] uppercase text-[#A66BFF] font-medium">
                    {isEs
                      ? 'Música · Audio local · Podcasts'
                      : 'Music · Local Audio · Podcasts'}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F7F4FF] tracking-[-0.02em] leading-snug">
                    {isEs
                      ? 'Tus fuentes favoritas, bajo un mismo ritmo.'
                      : 'Your audio sources, unified in one space.'}
                  </h3>
                  <p className="text-sm sm:text-base text-[#AAA4B6] leading-relaxed max-w-xl">
                    {isEs
                      ? 'Conecta tu cuenta de Spotify, reproduce tus archivos locales o explora podcasts en audio y vídeo con progreso guardado automáticamente.'
                      : 'Connect your Spotify account, play local audio files, or explore audio and video podcasts with progress automatically saved.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#F7F4FF]/80 border-t border-[#F7F4FF]/[0.08] pt-5">
                  <span>Spotify Connect</span>
                  <span aria-hidden="true" className="text-[#AAA4B6]/40">
                    ·
                  </span>
                  <span>{isEs ? 'Biblioteca local' : 'Local media'}</span>
                  <span aria-hidden="true" className="text-[#AAA4B6]/40">
                    ·
                  </span>
                  <span>
                    {isEs ? 'Podcasts con progreso' : 'Resume-ready podcasts'}
                  </span>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={150} className="lg:col-span-5 flex">
              <div className="w-full rounded-[28px] bg-gradient-to-b from-[#1A1230]/85 to-[#0E0B16]/90 backdrop-blur-xl border border-[#7538FF]/30 hover:border-[#A66BFF]/45 transition-colors duration-300 p-8 sm:p-10 flex flex-col justify-between gap-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(3,2,10,0.55)]">
                <div className="space-y-4">
                  <p className="text-xs tracking-[0.18em] uppercase text-[#A66BFF] font-medium">
                    {isEs
                      ? 'Rankings · Replay · Listas'
                      : 'Rankings · Replay · Playlists'}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F7F4FF] tracking-[-0.02em] leading-snug">
                    {isEs
                      ? 'Descubre, puntúa y revive lo que escuchas.'
                      : 'Discover, rate, and revisit what moves you.'}
                  </h3>
                  <p className="text-sm sm:text-base text-[#AAA4B6] leading-relaxed">
                    {isEs
                      ? 'Organiza playlists, valora álbumes y canciones con vistas previas rápidas de 20 segundos y consulta tu Replay personal en cualquier momento.'
                      : 'Curate playlists, score albums and tracks with crisp 20-second quick previews, and revisit your personal Replay highlights anytime.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#F7F4FF]/80 border-t border-[#F7F4FF]/[0.08] pt-5">
                  <span>{isEs ? 'Vistas previas de 20s' : '20s quick preview'}</span>
                  <span aria-hidden="true" className="text-[#AAA4B6]/40">
                    ·
                  </span>
                  <span>Replay</span>
                </div>
              </div>
            </ScrollReveal>
          </div>

          {/* Minimal Editorial Capability Index */}
          <ScrollReveal delayMs={120}>
            <div className="border-t border-[#F7F4FF]/[0.08] pt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#A66BFF] tracking-[0.16em] tabular-nums">
                  01
                </p>
                <h4 className="font-display text-base font-semibold text-[#F7F4FF]">
                  {isEs ? 'VYBO por voz y texto' : 'VYBO voice & command'}
                </h4>
                <p className="text-sm text-[#AAA4B6] leading-relaxed">
                  {isEs
                    ? 'Pide canciones, abre vistas o cambia de modo con lenguaje natural.'
                    : 'Search songs, switch screens, or control playback naturally.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#A66BFF] tracking-[0.16em] tabular-nums">
                  02
                </p>
                <h4 className="font-display text-base font-semibold text-[#F7F4FF]">
                  {isEs ? 'Salas compartidas' : 'Synchronized rooms'}
                </h4>
                <p className="text-sm text-[#AAA4B6] leading-relaxed">
                  {isEs
                    ? 'Escucha música en compañía con reproducción y cola sincronizadas.'
                    : 'Listen together with friends through shared, synced queues.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#A66BFF] tracking-[0.16em] tabular-nums">
                  03
                </p>
                <h4 className="font-display text-base font-semibold text-[#F7F4FF]">
                  {isEs ? 'Experiencia PWA' : 'Desktop & mobile PWA'}
                </h4>
                <p className="text-sm text-[#AAA4B6] leading-relaxed">
                  {isEs
                    ? 'Instálala como aplicación en tu móvil o escritorio y llévala contigo.'
                    : 'Install directly on desktop or mobile for an app-like experience.'}
                </p>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* SECTION E — FINAL CONVERSION CTA */}
        <section
          id="empezar"
          className="scroll-mt-24 relative max-w-4xl mx-auto px-5 sm:px-8 pt-12 pb-28 sm:pb-36 text-center"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-[560px] max-w-[90vw] h-[300px] rounded-full blur-[120px] opacity-55 vybe-landing-halo-breathe"
            style={{
              background:
                'radial-gradient(circle, rgba(72, 0, 255, 0.38), rgba(117, 56, 255, 0.16) 55%, transparent 78%)',
            }}
          />

          <div className="relative z-10 space-y-6 flex flex-col items-center">
            <ScrollReveal delayMs={0}>
              <VybeLogo
                size="lg"
                glow={false}
                imgClassName="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-[0_0_24px_rgba(117,56,255,0.55)]"
              />
            </ScrollReveal>

            <ScrollReveal delayMs={80}>
              <h2
                className="font-display font-semibold tracking-[-0.03em] leading-[1.08] text-[#F7F4FF] text-balance max-w-2xl"
                style={{ fontSize: 'clamp(2.1rem, 4.4vw, 3.5rem)' }}
              >
                {isEs
                  ? 'Tu próxima experiencia musical empieza aquí.'
                  : 'Your next music experience starts here.'}
              </h2>
            </ScrollReveal>

            <ScrollReveal delayMs={160}>
              <p className="text-sm sm:text-base text-[#AAA4B6] max-w-lg mx-auto leading-relaxed">
                {isEs
                  ? 'Crea tu cuenta gratuita y lleva tu estilo, tus listas, tus rankings y podcasts a cada sesión.'
                  : 'Create your free account to keep your visual styles, playlists, rankings, and podcasts in a space crafted around the music.'}
              </p>
            </ScrollReveal>

            <ScrollReveal delayMs={240}>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen('signup')}
                  onPointerMove={updateCtaSpotlight}
                  className="vybe-landing-cta-primary group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full text-sm sm:text-[15px] font-semibold text-[#F7F4FF] border border-[#A66BFF]/35 hover:border-[#A66BFF]/65 transition-all duration-200 whitespace-nowrap"
                >
                  <span className="relative z-10">
                    {isEs ? 'Empezar con VYBE' : 'Get Started with VYBE'}
                  </span>
                  <ArrowRight className="relative z-10 w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen('login')}
                  className="px-6 py-3.5 rounded-full text-sm font-medium text-[#F7F4FF]/85 hover:text-[#F7F4FF] bg-[#140F23]/65 hover:bg-[#1A1330]/85 border border-[#B491FF]/[0.16] hover:border-[#A66BFF]/40 backdrop-blur-md transition-all duration-200 whitespace-nowrap"
                >
                  {isEs ? 'Iniciar sesión' : 'Log In'}
                </button>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="relative z-10 border-t border-[#F7F4FF]/[0.08] pt-8 pb-[max(2rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#AAA4B6]/80">
          <div className="flex items-center gap-3">
            <VybeLogo size="xs" withWordmark glow={false} />
            <span aria-hidden="true" className="text-[#AAA4B6]/40">
              ·
            </span>
            <span>
              {isEs ? 'Tu música. Tu universo.' : 'Your music. Your universe.'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => setAuthModalOpen('signup')}
              className="hover:text-[#F7F4FF] transition-colors"
            >
              {isEs ? 'Crear cuenta' : 'Sign Up'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen('login')}
              className="hover:text-[#F7F4FF] transition-colors"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-[#F7F4FF] transition-colors"
            >
              {isEs ? 'Privacidad' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-[#F7F4FF] transition-colors"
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
