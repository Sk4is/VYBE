import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ALBUMS_RANKING_PREFS,
  DEFAULT_SONGS_RANKING_PREFS,
  RATING_CATEGORIES,
  buildCanonicalArtistKey,
  filterAndSortAlbumRankings,
  filterAndSortSongRankings,
  type ComputedAlbumRanking,
  type TrackRatingRecord,
} from '../src/utils/rankingsLogic';
import {
  computeGlassSelectLayout,
  stepOptionHighlightIndex,
} from '../src/utils/glassSelectPosition';
import {
  classifyAuthSessionResponse,
  getStartupPhaseTranslationKey,
  type StartupPhase,
} from '../src/utils/startupLifecycle';
import { TRANSLATIONS } from '../src/i18n/translations';

function makeAlbum(params: {
  key: string;
  title: string;
  artistName: string;
  averageScore: number;
  releaseDate: string;
  latestRatedAt: number;
}): ComputedAlbumRanking {
  return {
    canonicalAlbumKey: params.key,
    spotifyAlbumId: null,
    navigableAlbumId: null,
    title: params.title,
    editionLabel: '',
    artistId: params.artistName.toLowerCase().replace(/\s+/g, '-'),
    artistName: params.artistName,
    canonicalArtistKey: buildCanonicalArtistKey('', params.artistName),
    artwork: '',
    releaseDate: params.releaseDate,
    releaseYear: Number(params.releaseDate.slice(0, 4)) || null,
    totalTracks: 10,
    minimumRatedTracks: 5,
    ratedTracksCount: 10,
    remainingToEligibility: 0,
    completionRatio: 1,
    sumTenths: Math.round(params.averageScore * 100),
    averageScore: params.averageScore,
    formattedAverage: params.averageScore.toFixed(1),
    category: RATING_CATEGORIES.genial,
    status: 'completed',
    isEligibleForRankings: true,
    latestRatedAt: params.latestRatedAt,
    firstRatedAt: params.latestRatedAt - 1000,
    ratedTrackKeys: [],
    ratings: [],
  };
}

function makeSong(params: {
  key: string;
  title: string;
  artistName: string;
  ratingTenths: number;
  releaseDate: string;
  updatedAt: number;
}): TrackRatingRecord {
  const artistId = params.artistName.toLowerCase().replace(/\s+/g, '-');
  return {
    id: `rat-${params.key}`,
    canonicalTrackKey: params.key,
    providerSource: 'local',
    spotifyTrackId: null,
    isrc: null,
    trackTitle: params.title,
    artistId,
    artistName: params.artistName,
    artists: [{ id: artistId, name: params.artistName }],
    canonicalAlbumKey: `alb-${params.key}`,
    spotifyAlbumId: null,
    albumTitle: 'Sample Album',
    albumArtwork: '',
    albumReleaseDate: params.releaseDate,
    albumTotalTracks: 10,
    discNumber: 1,
    trackNumber: 1,
    durationSec: 200,
    ratingTenths: params.ratingTenths,
    score: params.ratingTenths / 10,
    createdAt: params.updatedAt - 500,
    updatedAt: params.updatedAt,
  };
}

// 1. All 10 album & song sorting comparators + artist filtering
{
  const albums = [
    makeAlbum({
      key: 'a1',
      title: 'Beta Waves',
      artistName: 'Zara Lin',
      averageScore: 8.4,
      releaseDate: '2021-03-10',
      latestRatedAt: 3000,
    }),
    makeAlbum({
      key: 'a2',
      title: 'Alpha Echoes',
      artistName: 'Aria Nova',
      averageScore: 9.6,
      releaseDate: '2018-11-01',
      latestRatedAt: 1000,
    }),
    makeAlbum({
      key: 'a3',
      title: 'Gamma Night',
      artistName: 'Milo Vance',
      averageScore: 7.2,
      releaseDate: '2024-07-19',
      latestRatedAt: 2000,
    }),
  ];

  const sortCases: Array<{
    sortField: typeof DEFAULT_ALBUMS_RANKING_PREFS.sortField;
    sortDirection: 'asc' | 'desc';
    expectedOrder: string[];
  }> = [
    { sortField: 'rating', sortDirection: 'desc', expectedOrder: ['a2', 'a1', 'a3'] },
    { sortField: 'rating', sortDirection: 'asc', expectedOrder: ['a3', 'a1', 'a2'] },
    { sortField: 'title', sortDirection: 'asc', expectedOrder: ['a2', 'a1', 'a3'] },
    { sortField: 'title', sortDirection: 'desc', expectedOrder: ['a3', 'a1', 'a2'] },
    { sortField: 'artist', sortDirection: 'asc', expectedOrder: ['a2', 'a3', 'a1'] },
    { sortField: 'artist', sortDirection: 'desc', expectedOrder: ['a1', 'a3', 'a2'] },
    { sortField: 'releaseDate', sortDirection: 'desc', expectedOrder: ['a3', 'a1', 'a2'] },
    { sortField: 'releaseDate', sortDirection: 'asc', expectedOrder: ['a2', 'a1', 'a3'] },
    { sortField: 'ratingDate', sortDirection: 'desc', expectedOrder: ['a1', 'a3', 'a2'] },
    { sortField: 'ratingDate', sortDirection: 'asc', expectedOrder: ['a2', 'a3', 'a1'] },
  ];

  for (const c of sortCases) {
    const res = filterAndSortAlbumRankings(albums, {
      ...DEFAULT_ALBUMS_RANKING_PREFS,
      sortField: c.sortField,
      sortDirection: c.sortDirection,
    });
    assert.deepEqual(
      res.map((a) => a.canonicalAlbumKey),
      c.expectedOrder,
      `Album sort ${c.sortField}:${c.sortDirection} mismatch`
    );
  }

  // Artist filtering + clear back to all artists (null)
  const ariaKey = buildCanonicalArtistKey('', 'Aria Nova');
  const filteredByArtist = filterAndSortAlbumRankings(albums, {
    ...DEFAULT_ALBUMS_RANKING_PREFS,
    artistFilter: ariaKey,
  });
  assert.deepEqual(
    filteredByArtist.map((a) => a.canonicalAlbumKey),
    ['a2']
  );

  const resetAll = filterAndSortAlbumRankings(albums, {
    ...DEFAULT_ALBUMS_RANKING_PREFS,
    artistFilter: null,
  });
  assert.equal(resetAll.length, 3);

  const songs = [
    makeSong({
      key: 's1',
      title: 'Beta Song',
      artistName: 'Zara Lin',
      ratingTenths: 84,
      releaseDate: '2021-03-10',
      updatedAt: 3000,
    }),
    makeSong({
      key: 's2',
      title: 'Alpha Song',
      artistName: 'Aria Nova',
      ratingTenths: 96,
      releaseDate: '2018-11-01',
      updatedAt: 1000,
    }),
    makeSong({
      key: 's3',
      title: 'Gamma Song',
      artistName: 'Milo Vance',
      ratingTenths: 72,
      releaseDate: '2024-07-19',
      updatedAt: 2000,
    }),
  ];

  for (const c of sortCases) {
    const res = filterAndSortSongRankings(songs, {
      ...DEFAULT_SONGS_RANKING_PREFS,
      sortField: c.sortField,
      sortDirection: c.sortDirection,
    });
    assert.deepEqual(
      res.map((s) => s.canonicalTrackKey),
      c.expectedOrder.map((k) => k.replace('a', 's')),
      `Song sort ${c.sortField}:${c.sortDirection} mismatch`
    );
  }
}

// 2. Glass Select layout & keyboard highlight navigation
{
  // Desktop normal downward open
  const desktopDown = computeGlassSelectLayout({
    triggerRect: { top: 180, bottom: 222, left: 80, right: 300, width: 220, height: 42 },
    viewport: { width: 1280, height: 800 },
  });
  assert.equal(desktopDown.mode, 'popover');
  assert.equal(desktopDown.placement, 'bottom');
  assert.ok(desktopDown.top >= 222);
  assert.ok(desktopDown.left >= 12);
  assert.ok(desktopDown.left + desktopDown.width <= 1280 - 12);

  // Desktop flips upward when bottom space is tight
  const desktopUp = computeGlassSelectLayout({
    triggerRect: { top: 680, bottom: 722, left: 980, right: 1260, width: 280, height: 42 },
    viewport: { width: 1280, height: 800 },
  });
  assert.equal(desktopUp.mode, 'popover');
  assert.equal(desktopUp.placement, 'top');
  assert.ok(desktopUp.left + desktopUp.width <= 1280 - 12);

  // Mobile (< 640px) opens bottom sheet cleanly inside viewport
  const mobileSheet = computeGlassSelectLayout({
    triggerRect: { top: 200, bottom: 242, left: 16, right: 359, width: 343, height: 42 },
    viewport: { width: 375, height: 760 },
  });
  assert.equal(mobileSheet.mode, 'bottom-sheet');
  assert.equal(mobileSheet.width, 375);
  assert.ok(mobileSheet.maxHeight <= 480);

  // Constrained vertical viewport falls back to bottom-sheet mode
  const crampedDesktop = computeGlassSelectLayout({
    triggerRect: { top: 150, bottom: 192, left: 200, right: 420, width: 220, height: 42 },
    viewport: { width: 900, height: 340 },
  });
  assert.equal(crampedDesktop.mode, 'bottom-sheet');

  // Keyboard highlight stepping
  assert.equal(stepOptionHighlightIndex(0, 'next', 4), 1);
  assert.equal(stepOptionHighlightIndex(3, 'next', 4), 0);
  assert.equal(stepOptionHighlightIndex(0, 'prev', 4), 3);
  assert.equal(stepOptionHighlightIndex(2, 'first', 4), 0);
  assert.equal(stepOptionHighlightIndex(2, 'last', 4), 3);
  assert.equal(stepOptionHighlightIndex(0, 'next', 0), -1);
}

// 3. Startup phases, translations, and transient auth classification
{
  const phases: StartupPhase[] = [
    'initializing',
    'restoring_session',
    'syncing_library',
    'preparing_experience',
    'error',
  ];

  const enDict = TRANSLATIONS.en as Record<string, string>;
  const esDict = TRANSLATIONS.es as Record<string, string>;

  for (const phase of phases) {
    const key = getStartupPhaseTranslationKey(phase);
    assert.ok(enDict[key], `Missing EN translation for ${key}`);
    assert.ok(esDict[key], `Missing ES translation for ${key}`);
  }

  assert.equal(
    classifyAuthSessionResponse({
      ok: true,
      status: 200,
      authenticated: true,
      hasUser: true,
    }),
    'authenticated'
  );
  assert.equal(
    classifyAuthSessionResponse({
      ok: false,
      status: 401,
    }),
    'unauthenticated'
  );
  assert.equal(
    classifyAuthSessionResponse({
      ok: true,
      status: 200,
      authenticated: false,
      hasUser: false,
    }),
    'unauthenticated'
  );
  assert.equal(
    classifyAuthSessionResponse({
      ok: false,
      status: 503,
    }),
    'transient-error'
  );
  assert.equal(
    classifyAuthSessionResponse({
      ok: false,
      status: 0,
    }),
    'transient-error'
  );
}

// 4. Component & wiring invariants (no native <select> in RankingsView, clean startup mount)
{
  const root = process.cwd();
  const rankingsViewSrc = fs.readFileSync(
    path.join(root, 'src/components/views/RankingsView.tsx'),
    'utf8'
  );
  assert.equal(
    /<select[\s>]/i.test(rankingsViewSrc),
    false,
    'RankingsView.tsx must not render native <select> elements'
  );
  for (const testId of [
    'rankings-albums-sort-select',
    'rankings-albums-artist-select',
    'rankings-songs-sort-select',
    'rankings-songs-artist-select',
  ]) {
    assert.ok(
      rankingsViewSrc.includes(testId),
      `Missing RankingsGlassSelect testId: ${testId}`
    );
  }

  const glassSelectSrc = fs.readFileSync(
    path.join(root, 'src/components/rankings/RankingsGlassSelect.tsx'),
    'utf8'
  );
  assert.ok(glassSelectSrc.includes('role="listbox"'));
  assert.ok(glassSelectSrc.includes('role="option"'));
  assert.ok(glassSelectSrc.includes('aria-haspopup="listbox"'));
  assert.ok(glassSelectSrc.includes('createPortal'));

  const startupScreenSrc = fs.readFileSync(
    path.join(root, 'src/components/VybeStartupScreen.tsx'),
    'utf8'
  );
  assert.ok(startupScreenSrc.includes('aria-hidden={!visible}'));
  assert.ok(startupScreenSrc.includes('onExitComplete'));
  assert.ok(startupScreenSrc.includes('vybe-startup-retry-btn'));
  assert.ok(startupScreenSrc.includes('vybe-startup-guest-btn'));

  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('VybeStartupScreen'));
  assert.ok(appSrc.includes('{!authLoading && !user && ('));
  assert.ok(appSrc.includes('{!authLoading && user && ('));

  const contextSrc = fs.readFileSync(
    path.join(root, 'src/context/VybeContext.tsx'),
    'utf8'
  );
  assert.ok(contextSrc.includes('startupCompletedRef'));
  assert.ok(contextSrc.includes('classifyAuthSessionResponse'));
  assert.ok(contextSrc.includes('dismissStartupErrorToGuest'));

  const cssSrc = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
  assert.ok(cssSrc.includes('.vybe-glass-violet-menu'));
  assert.ok(cssSrc.includes('vybe-startup-logo-in'));
  assert.ok(cssSrc.includes('vybe-startup-line-sweep'));
}

console.log('verify-filters-and-startup: ALL CHECKS PASSED');
