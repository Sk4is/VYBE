import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function main() {
  const landing = read('src/components/LandingPage.tsx');
  const navbar = read('src/components/landing/LandingNavbar.tsx');
  const visuals = read('src/components/landing/LandingVisuals.tsx');
  const reveal = read('src/components/landing/ScrollReveal.tsx');
  const css = read('src/index.css');
  const app = read('src/App.tsx');

  // 1. In-place refactor & auth boundary preserved
  assert(app.includes('<LandingPage />'), 'App.tsx must still mount LandingPage when unauthenticated');
  assert(landing.includes("setAuthModalOpen('signup')"), 'LandingPage must preserve signup CTA modal trigger');
  assert(landing.includes("setAuthModalOpen('login')"), 'LandingPage must preserve login CTA modal trigger');
  assert(landing.includes('<LegalModal'), 'LandingPage must preserve LegalModal');

  // 2. Electric Violet VYBE palette tokens
  for (const hex of ['#08070D', '#110E19', '#4800FF', '#7538FF', '#A66BFF', '#F7F4FF', '#AAA4B6']) {
    assert(
      landing.includes(hex) || navbar.includes(hex) || visuals.includes(hex),
      `Expected Electric Violet palette token ${hex} in landing components`
    );
  }

  // 3. V2 Hero Protagonist Branding
  assert(landing.includes('size="hero"'), 'Hero must use enlarged size="hero" VybeLogo');
  assert(landing.includes('md:w-32 md:h-32'), 'Hero logo must scale up visibly for prominence');
  assert(landing.includes('>VYBE<') || landing.includes('VYBE\n'), 'Hero must display prominent VYBE wordmark');

  // 4. V2 Translucent Glassmorphism Navbar
  assert(css.includes('.vybe-landing-glass-nav'), 'index.css must define .vybe-landing-glass-nav');
  assert(css.includes('rgba(20, 15, 35, 0.45)'), 'Glass navbar must use translucent violet glass fill');
  assert(css.includes('backdrop-filter: blur(22px)'), 'Glass navbar must apply real backdrop blur diffusion');
  assert(navbar.includes('vybe-landing-glass-nav'), 'LandingNavbar must apply glass navigation styling');
  assert(navbar.includes('vybe-landing-glass-nav--scrolled'), 'LandingNavbar must deepen glass readability on scroll');

  // 5. V2 Interactive Cursor Light, Film Grain & Living Atmosphere
  assert(visuals.includes('requestAnimationFrame'), 'Ambient cursor light must update smoothly via RAF');
  assert(visuals.includes('--vybe-cursor-x'), 'Ambient cursor light must update CSS custom properties without React rerenders');
  assert(visuals.includes('(hover: hover) and (pointer: fine)'), 'Cursor light must restrict pointer tracking to fine-pointer desktop');
  assert(visuals.includes('document.hidden'), 'Cursor light RAF loop must pause when document is hidden');
  assert(visuals.includes('vybe-landing-grain-layer'), 'Landing backdrop must render subtle film grain layer');
  assert(css.includes('.vybe-landing-grain-layer'), 'index.css must define subtle SVG grain overlay');
  assert(css.includes('vybe-landing-ambient-drift'), 'index.css must define calm ambient drift animation');
  assert(css.includes('vybe-landing-orbit-spin'), 'index.css must define slow orbital rotation');
  assert(css.includes('.vybe-landing-cta-primary'), 'index.css must define CTA hover light sheen');

  // 6. 5-section narrative structure & anti-slop checks
  for (const id of ['id="top"', 'id="experiencia"', 'id="inmersion"', 'id="funciones"', 'id="empezar"']) {
    assert(landing.includes(id), `LandingPage missing section anchor ${id}`);
  }
  assert(!landing.includes('border-l '), 'LandingPage must avoid left accent border bars');

  // 7. Preserved selectors
  assert(navbar.includes('rounded-full'), 'Navbar must render inside a floating pill container');
  for (const testId of [
    'data-testid="landing-lang-es"',
    'data-testid="landing-lang-en"',
    'data-testid="landing-login-btn"',
    'data-testid="landing-signup-btn"',
    'data-testid="landing-mobile-menu-toggle"',
    'data-testid="landing-mobile-drawer"',
  ]) {
    assert(navbar.includes(testId), `LandingNavbar missing ${testId}`);
  }
  assert(navbar.includes('PWAInstallTrigger'), 'Mobile drawer must preserve PWAInstallTrigger');

  // 8. Blur-to-sharp reveal system & accessibility guards
  assert(css.includes('.vybe-landing-reveal'), 'index.css must define scoped .vybe-landing-reveal');
  assert(css.includes('prefers-reduced-motion: reduce'), 'index.css must honor prefers-reduced-motion');
  assert(css.includes('cubic-bezier(0.16, 1, 0.3, 1)'), 'index.css must use cubic-bezier(0.16, 1, 0.3, 1) ease-out');
  assert(reveal.includes('IntersectionObserver'), 'ScrollReveal must use IntersectionObserver');
  assert(reveal.includes('prefers-reduced-motion: reduce'), 'ScrollReveal must honor prefers-reduced-motion');

  console.log('verify-landing-redesign: ALL V2 CHECKS PASSED');
}

main();
