import { Menu, X } from 'lucide-react';
import { PointerEvent, useEffect, useState } from 'react';
import { PWAInstallTrigger } from '../PWAInstallControl';
import { VybeLogo } from '../VybeLogo';
import { ScrollReveal } from './ScrollReveal';

export interface LandingNavLink {
  id: string;
  label: string;
}

interface LandingNavbarProps {
  isEs: boolean;
  language: 'es' | 'en';
  scrolled: boolean;
  navLinks: LandingNavLink[];
  onScrollToSection: (sectionId: string) => void;
  onChangeLanguage: (lang: 'es' | 'en') => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

function updateHoverSpotlight(e: PointerEvent<HTMLButtonElement>) {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--cta-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--cta-y', `${e.clientY - rect.top}px`);
}

export function LandingNavbar({
  isEs,
  language,
  scrolled,
  navLinks,
  onScrollToSection,
  onChangeLanguage,
  onOpenAuth,
}: LandingNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleNavigate = (sectionId: string) => {
    setMobileMenuOpen(false);
    onScrollToSection(sectionId);
  };

  return (
    <div className="sticky top-0 z-50 w-full pointer-events-none pt-[max(0.85rem,env(safe-area-inset-top,0px))] pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-6">
      <ScrollReveal immediate delayMs={45} yOffset={-12} blurPx={8} scaleFrom={0.992}>
        <header
          className={`pointer-events-auto mx-auto rounded-full transition-[max-width,height,padding,background-color,border-color,box-shadow] duration-300 ease-out flex items-center justify-between gap-3 sm:gap-6 md:gap-8 ${
            scrolled
              ? 'vybe-landing-glass-nav vybe-landing-glass-nav--scrolled max-w-[58rem] h-[52px] px-4 sm:px-5'
              : 'vybe-landing-glass-nav max-w-5xl h-14 px-4 sm:px-6'
          }`}
        >
          {/* Zone 1: Brand Identity */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('top');
            }}
            aria-label="VYBE"
            className="whitespace-nowrap shrink-0 flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A66BFF]/70 pl-0.5"
          >
            <VybeLogo size="xs" withWordmark glow />
          </a>

          {/* Zone 2: Minimal Navigation Links with Animated Underline Accent */}
          <nav
            aria-label={isEs ? 'Navegación principal' : 'Main navigation'}
            className="hidden md:flex items-center gap-7 lg:gap-8 text-[13px] font-medium text-[#AAA4B6]"
          >
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => handleNavigate(link.id)}
                className="relative py-1.5 hover:text-[#F7F4FF] transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#F7F4FF] after:content-[''] after:absolute after:left-0 after:bottom-0.5 after:h-[1.5px] after:w-full after:origin-left after:scale-x-0 hover:after:scale-x-100 after:bg-gradient-to-r after:from-[#7538FF] after:to-[#A66BFF] after:transition-transform after:duration-200"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language Toggle + Auth Actions + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div
              role="group"
              aria-label={isEs ? 'Idioma' : 'Language'}
              className="hidden sm:inline-flex items-center rounded-full bg-[#08070D]/45 border border-[#B491FF]/[0.14] p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => onChangeLanguage('es')}
                aria-pressed={language === 'es'}
                data-testid="landing-lang-es"
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap ${
                  language === 'es'
                    ? 'bg-[#7538FF]/35 text-[#F7F4FF]'
                    : 'text-[#AAA4B6] hover:text-[#F7F4FF]'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                aria-pressed={language === 'en'}
                data-testid="landing-lang-en"
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-[#7538FF]/35 text-[#F7F4FF]'
                    : 'text-[#AAA4B6] hover:text-[#F7F4FF]'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => onChangeLanguage(isEs ? 'en' : 'es')}
              aria-label={isEs ? 'Cambiar idioma' : 'Toggle language'}
              className="sm:hidden text-[11px] font-semibold text-[#AAA4B6] hover:text-[#F7F4FF] px-2.5 h-9 rounded-full bg-[#08070D]/45 border border-[#B491FF]/[0.16] transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'ES' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              data-testid="landing-login-btn"
              className="hidden sm:inline-flex items-center text-[13px] font-medium text-[#F7F4FF]/80 hover:text-[#F7F4FF] px-3 h-9 rounded-full hover:bg-[#F7F4FF]/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'Iniciar sesión' : 'Log In'}
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              onPointerMove={updateHoverSpotlight}
              data-testid="landing-signup-btn"
              className="vybe-landing-cta-primary h-9 px-3.5 sm:px-4 rounded-full text-xs sm:text-[13px] font-semibold text-[#F7F4FF] border border-[#A66BFF]/35 hover:border-[#A66BFF]/60 transition-all duration-200 whitespace-nowrap shrink-0"
            >
              <span className="relative z-10 sm:hidden">
                {isEs ? 'Empezar' : 'Start'}
              </span>
              <span className="relative z-10 hidden sm:inline">
                {isEs ? 'Empezar con VYBE' : 'Get Started'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={isEs ? 'Abrir menú' : 'Toggle navigation menu'}
              data-testid="landing-mobile-menu-toggle"
              className="md:hidden w-9 h-9 rounded-full text-[#F7F4FF] hover:bg-[#F7F4FF]/[0.08] transition-colors flex items-center justify-center shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>
      </ScrollReveal>

      {/* Accessible Translucent Glass Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden pointer-events-auto max-w-md mx-auto mt-2.5">
          <div
            data-testid="landing-mobile-drawer"
            className="rounded-3xl bg-[#140F23]/88 backdrop-blur-2xl border border-[#B491FF]/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_24px_64px_rgba(4,2,12,0.85)] p-4 space-y-3.5"
          >
            <nav
              aria-label={isEs ? 'Navegación móvil' : 'Mobile navigation'}
              className="flex flex-col space-y-1"
            >
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavigate(link.id)}
                  className="w-full text-left px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#F7F4FF]/90 hover:bg-[#7538FF]/18 transition-colors"
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-[#08070D]/55 border border-[#B491FF]/[0.12]">
              <span className="text-xs font-medium text-[#AAA4B6]">
                {isEs ? 'Idioma' : 'Language'}
              </span>
              <div
                role="group"
                aria-label={isEs ? 'Idioma' : 'Language'}
                className="inline-flex rounded-full bg-[#110E19] p-0.5 border border-[#F7F4FF]/10"
              >
                <button
                  type="button"
                  onClick={() => onChangeLanguage('es')}
                  aria-pressed={language === 'es'}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                    language === 'es'
                      ? 'bg-[#7538FF]/35 text-[#F7F4FF]'
                      : 'text-[#AAA4B6] hover:text-[#F7F4FF]'
                  }`}
                >
                  Español
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('en')}
                  aria-pressed={language === 'en'}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                    language === 'en'
                      ? 'bg-[#7538FF]/35 text-[#F7F4FF]'
                      : 'text-[#AAA4B6] hover:text-[#F7F4FF]'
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

            <div className="pt-2 border-t border-[#F7F4FF]/10 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="min-h-[44px] px-3 py-2 rounded-2xl text-sm font-medium bg-[#08070D]/65 border border-[#F7F4FF]/15 text-[#F7F4FF]"
              >
                {isEs ? 'Iniciar sesión' : 'Log In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('signup');
                }}
                className="vybe-landing-cta-primary min-h-[44px] px-3 py-2 rounded-2xl text-sm font-semibold text-[#F7F4FF] border border-[#A66BFF]/35"
              >
                {isEs ? 'Crear cuenta' : 'Sign Up'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
