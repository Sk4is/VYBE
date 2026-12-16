import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildStageTransitionKey,
  computeNextNavbarScrolled,
  TOPBAR_SCROLL_ENTER_PX,
  TOPBAR_SCROLL_EXIT_PX,
} from '../src/utils/scrollNavbarLogic';

function read(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

// 1. Verify single CircularAlbumScore rendering (no sm:hidden / hidden sm:inline-flex duplicate pattern)
const albumDetailSrc = read('src/components/rankings/RankingsAlbumDetailView.tsx');
const detailOccurrences = albumDetailSrc.match(/<CircularAlbumScore\b/g) ?? [];
assert.equal(
  detailOccurrences.length,
  1,
  `Expected strictly 1 <CircularAlbumScore> in RankingsAlbumDetailView.tsx, found ${detailOccurrences.length}`
);
assert.ok(
  albumDetailSrc.includes('responsiveMobileCompact'),
  'RankingsAlbumDetailView.tsx should pass responsiveMobileCompact to single CircularAlbumScore'
);

const showcaseSrc = read('src/components/rankings/VybeShowcaseModal.tsx');
const showcaseOccurrences = showcaseSrc.match(/<CircularAlbumScore\b/g) ?? [];
assert.equal(
  showcaseOccurrences.length,
  1,
  `Expected strictly 1 <CircularAlbumScore> in VybeShowcaseModal.tsx, found ${showcaseOccurrences.length}`
);
assert.ok(
  showcaseSrc.includes('responsiveMobileCompact'),
  'VybeShowcaseModal.tsx should pass responsiveMobileCompact to single CircularAlbumScore'
);

const visualsSrc = read('src/components/rankings/RatingVisuals.tsx');
assert.ok(
  visualsSrc.includes("w-[96px] h-[96px] sm:w-[120px] sm:h-[120px]") &&
    visualsSrc.includes("w-[96px] h-[96px] sm:w-[140px] sm:h-[140px]"),
  'RatingVisuals.tsx must define responsive mobile/desktop box classes for lg and xl CircularAlbumScore'
);

// 2. Verify scroll-aware hysteresis logic
assert.equal(computeNextNavbarScrolled(false, 0), false);
assert.equal(computeNextNavbarScrolled(false, TOPBAR_SCROLL_ENTER_PX - 1), false);
assert.equal(computeNextNavbarScrolled(false, TOPBAR_SCROLL_ENTER_PX), true);
assert.equal(computeNextNavbarScrolled(false, 120), true);
// Hysteresis band: stays scrolled between exit and enter thresholds
assert.equal(computeNextNavbarScrolled(true, TOPBAR_SCROLL_ENTER_PX - 1), true);
assert.equal(computeNextNavbarScrolled(true, TOPBAR_SCROLL_EXIT_PX + 1), true);
assert.equal(computeNextNavbarScrolled(true, TOPBAR_SCROLL_EXIT_PX), false);
assert.equal(computeNextNavbarScrolled(true, 0), false);
// Negative or NaN scroll offsets stay safe
assert.equal(computeNextNavbarScrolled(false, -10), false);
assert.equal(computeNextNavbarScrolled(true, Number.NaN), false);

// 3. Verify stage transition key generation matches all modes/views
assert.equal(
  buildStageTransitionKey({
    visualMode: 'canvas-lyrics',
    activeView: 'home',
    homeSurfaceMode: 'stage',
  }),
  'mode-canvas-lyrics'
);
assert.equal(
  buildStageTransitionKey({
    visualMode: 'normal',
    activeView: 'home',
    homeSurfaceMode: 'stage',
  }),
  'home-modular'
);
assert.equal(
  buildStageTransitionKey({
    visualMode: 'normal',
    activeView: 'home',
    homeSurfaceMode: 'feed',
  }),
  'home-feed'
);
assert.equal(
  buildStageTransitionKey({
    visualMode: 'normal',
    activeView: 'rankings',
    homeSurfaceMode: 'stage',
  }),
  'view-rankings'
);

// 4. Verify CSS invisible-at-top navbar + ::before glass overlay and TopBar/App wiring
assert.equal(TOPBAR_SCROLL_ENTER_PX, 30, 'TOPBAR_SCROLL_ENTER_PX should be 30px');
assert.equal(TOPBAR_SCROLL_EXIT_PX, 12, 'TOPBAR_SCROLL_EXIT_PX should be 12px');

const cssSrc = read('src/index.css');
assert.ok(cssSrc.includes('.vybe-topbar {'), 'Missing .vybe-topbar CSS block');
assert.ok(cssSrc.includes('background: transparent;'), 'Navbar must be 100% transparent at top of page');
assert.ok(cssSrc.includes('backdrop-filter: none;'), 'Navbar must have zero backdrop blur at top of page');
assert.ok(!cssSrc.includes('.vybe-topbar--stage'), 'Stage darkening override must be removed');
assert.ok(!cssSrc.includes('.vybe-topbar--ultra-minimal'), 'Ultra-minimal darkening override must be removed');
assert.ok(cssSrc.includes('.vybe-topbar::before {'), 'Missing preconfigured .vybe-topbar::before glass overlay');
assert.ok(
  cssSrc.includes('opacity: 0;\n  visibility: hidden;\n  background-color: rgba(10, 12, 20, 0.55);\n  backdrop-filter: blur(16px) saturate(145%);'),
  'Missing preconfigured .vybe-topbar::before glassmorphism values'
);
assert.ok(
  cssSrc.includes('.vybe-topbar--scrolled::before {'),
  'Missing .vybe-topbar--scrolled::before active rule'
);

const appSrc = read('src/App.tsx');
assert.ok(appSrc.includes('data-vybe-main-stage="true"'), 'Missing main stage marker in App.tsx');
assert.ok(appSrc.includes('data-vybe-stage-key={stageTransitionKey}'), 'Missing stage key marker in App.tsx');
assert.ok(
  appSrc.includes("'opacity-100 pointer-events-auto'") &&
    !appSrc.includes("'opacity-100 translate-y-0 pointer-events-auto'"),
  'Fixed TopBar wrapper must not apply translate-y-0 at rest (breaks backdrop-filter)'
);

const topBarSrc = read('src/components/TopBar.tsx');
assert.ok(
  topBarSrc.includes("document.addEventListener('scroll', handleScroll, {\n      passive: true,\n      capture: true,\n    });"),
  'Missing passive capture scroll listener in TopBar.tsx'
);
assert.ok(topBarSrc.includes("data-scrolled={isScrolled ? 'true' : 'false'}"), 'Missing data-scrolled attribute on TopBar header');
assert.ok(topBarSrc.includes('target === pendingScrollEl'), 'Missing shrink-to-top reset when tracked scroller becomes unscrollable');
assert.ok(topBarSrc.includes('selectedAlbumId') && topBarSrc.includes('selectedArtistId'), 'Missing sub-route scroll sync dependencies');
assert.ok(!topBarSrc.includes('vybe-topbar--stage') && !topBarSrc.includes('vybe-topbar--ultra-minimal'), 'TopBar should not apply dark stage classes at scroll 0');

console.log('verify-score-and-navbar.ts: ALL CHECKS PASSED');
