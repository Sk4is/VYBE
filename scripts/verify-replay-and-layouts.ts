import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CANVAS_LYRICS_QUEUE_BOUNDS,
  computeCanvasLyricsQueueGeometry,
  computeCanvasLyricsStageInset,
} from '../src/utils/canvasLyricsLayout';
import {
  DEFAULT_LAYOUT_GEOMETRIES,
  LAYOUT_PRESETS,
} from '../src/data/layoutPresets';
import {
  isAllowedImageHost,
  isDisallowedIp,
  validateSafeImageUrl,
} from '../server/imageProxy';
import {
  aggregateRankingsWindow,
  determineMusicalIdentity,
} from '../server/replay';
import { resolveReplayThemeTokens } from '../src/utils/replayTheme';
import { LayoutPresetId, ThemePalette } from '../src/types/music';
import type { DbListeningEventRow } from '../server/db';

function makeEventRow(
  overrides: Partial<DbListeningEventRow>
): DbListeningEventRow {
  return {
    id: overrides.id ?? 'ev-1',
    userId: overrides.userId ?? 'user-1',
    sessionNonce: overrides.sessionNonce ?? 'nonce-12345678',
    spotifyUserId: overrides.spotifyUserId ?? 'sp-u-1',
    trackId: overrides.trackId ?? 'sp-trk-1',
    trackTitle: overrides.trackTitle ?? 'Song One',
    artistId: overrides.artistId ?? 'sp-art-1',
    artistName: overrides.artistName ?? 'Artist One',
    albumId: overrides.albumId ?? 'sp-alb-1',
    albumTitle: overrides.albumTitle ?? 'Album One',
    artwork: overrides.artwork ?? 'https://i.scdn.co/image/test',
    genresJson: overrides.genresJson ?? '["electronic"]',
    sourceType: overrides.sourceType ?? 'spotify',
    listenedMs: overrides.listenedMs ?? 60_000,
    trackDurationMs: overrides.trackDurationMs ?? 200_000,
    startedAt: overrides.startedAt ?? 1_700_000_000_000,
    endedAt: overrides.endedAt ?? 1_700_000_060_000,
    dayKey: overrides.dayKey ?? '2026-12-07',
    hourOfDay: overrides.hourOfDay ?? 14,
    roomId: overrides.roomId ?? null,
    isNewPlay: overrides.isNewPlay ?? 1,
  };
}

function testCanvasLyricsLeftQueueAndRightStageAllPresets() {
  const presets = LAYOUT_PRESETS.map((p) => p.id) as LayoutPresetId[];
  assert.equal(presets.length, 7);

  for (const presetId of presets) {
    const baseQueue = DEFAULT_LAYOUT_GEOMETRIES[presetId].queue;
    assert.ok(baseQueue, `Missing queue default geometry for ${presetId}`);
    const savedCopy = { ...baseQueue };

    const computed = computeCanvasLyricsQueueGeometry(baseQueue);
    const wPct = computed.wPct ?? 21;
    const hPct = computed.hPct ?? 52;
    const leftEdge = computed.xPct - wPct / 2;
    const rightEdge = computed.xPct + wPct / 2;
    const topEdge = computed.yPct - hPct / 2;
    const bottomEdge = computed.yPct + hPct / 2;

    assert.ok(
      leftEdge >= CANVAS_LYRICS_QUEUE_BOUNDS.minLeftPct - 0.05,
      `${presetId} left edge out of bounds: ${leftEdge}`
    );
    assert.ok(
      rightEdge <= CANVAS_LYRICS_QUEUE_BOUNDS.maxRightPct + 0.05,
      `${presetId} queue crosses into right canvas/lyrics region (${rightEdge}%)`
    );
    assert.ok(
      topEdge >= CANVAS_LYRICS_QUEUE_BOUNDS.minTopPct - 0.05 &&
        bottomEdge <= CANVAS_LYRICS_QUEUE_BOUNDS.maxBottomPct + 0.05,
      `${presetId} vertical queue bounds violated: ${topEdge}..${bottomEdge}`
    );

    const inset = computeCanvasLyricsStageInset({
      isDesktopQueueVisible: true,
      isCollapsed: false,
      queueGeom: computed,
    });
    assert.ok(
      inset.leftReservePct > rightEdge,
      `${presetId} right stage inset (${inset.leftReservePct}%) must clear left queue right edge (${rightEdge}%)`
    );

    // Ensure base saved geometry object was NOT mutated (preserving Normal mode)
    assert.deepEqual(baseQueue, savedCopy);
  }

  // Collapsed queue leaves compact dock reserve
  const collapsedInset = computeCanvasLyricsStageInset({
    isDesktopQueueVisible: true,
    isCollapsed: true,
    queueGeom: { xPct: 12, yPct: 45, wPct: 21, hPct: 50, visible: true },
  });
  assert.equal(collapsedInset.leftReservePct, 5);
}

function testDuplicateProgressBarAndScopeDropdownRemoved() {
  const playbackBarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PlaybackBar.tsx'),
    'utf8'
  );
  assert.equal(
    playbackBarSrc.includes('IntegratedProgressStrip'),
    false,
    'IntegratedProgressStrip duplicate bar must remain removed from PlaybackBar.tsx'
  );

  const replayViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/views/ReplayView.tsx'),
    'utf8'
  );
  assert.equal(
    replayViewSrc.includes('availableScopes'),
    false,
    'Account scope filter dropdown must not appear in ReplayView.tsx'
  );
  assert.equal(
    replayViewSrc.includes('<select'),
    false,
    '<select> account scope dropdown must remain removed'
  );
  assert.equal(
    replayViewSrc.includes('#4A3BD1') || replayViewSrc.includes('#7969F5'),
    false,
    'ReplayView.tsx must use adaptive activePalette tokens rather than hardcoded purple hexes'
  );

  const serverSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server.ts'),
    'utf8'
  );
  assert.ok(
    serverSrc.includes("'/api/artwork'") &&
      serverSrc.includes('Access-Control-Allow-Origin'),
    'server.ts must expose CORS-safe /api/artwork route'
  );
}

function testImageProxySsrfValidation() {
  assert.equal(isAllowedImageHost('i.scdn.co'), true);
  assert.equal(isAllowedImageHost('image-cdn-ak.spotifycdn.com'), true);
  assert.equal(isAllowedImageHost('evil.internal.example'), false);

  assert.equal(isDisallowedIp('127.0.0.1'), true);
  assert.equal(isDisallowedIp('169.254.169.254'), true);
  assert.equal(isDisallowedIp('10.20.30.40'), true);
  assert.equal(isDisallowedIp('192.168.1.10'), true);
  assert.equal(isDisallowedIp('::1'), true);
  assert.equal(isDisallowedIp('::ffff:127.0.0.1'), true);
  assert.equal(isDisallowedIp('23.45.67.89'), false);

  assert.equal(
    validateSafeImageUrl('https://i.scdn.co/image/ab67616d0000b273abc').ok,
    true
  );
  assert.equal(
    validateSafeImageUrl('http://i.scdn.co/image/ab67616d0000b273abc').ok,
    false
  );
  assert.equal(
    validateSafeImageUrl('https://169.254.169.254/latest/meta-data').ok,
    false
  );
  assert.equal(
    validateSafeImageUrl('https://user:pass@i.scdn.co/image/abc').ok,
    false
  );
}

function testReplayRankingsAndIdentity() {
  const curRows: DbListeningEventRow[] = [
    makeEventRow({
      id: '1',
      trackId: 't1',
      trackTitle: 'Track Alpha',
      artistId: 'a1',
      artistName: 'Artist Alpha',
      listenedMs: 240_000,
      isNewPlay: 1,
    }),
    makeEventRow({
      id: '2',
      trackId: 't2',
      trackTitle: 'Track Beta',
      artistId: 'a2',
      artistName: 'Artist Beta',
      listenedMs: 120_000,
      isNewPlay: 1,
    }),
  ];
  const prevRows: DbListeningEventRow[] = [
    makeEventRow({
      id: '0',
      trackId: 't1',
      trackTitle: 'Track Alpha',
      artistId: 'a1',
      artistName: 'Artist Alpha',
      listenedMs: 120_000,
      isNewPlay: 1,
    }),
  ];

  const rankedWithPrev = aggregateRankingsWindow(curRows, prevRows);
  assert.equal(rankedWithPrev.hasPreviousData, true);
  assert.equal(rankedWithPrev.artists[0].artistName, 'Artist Alpha');
  assert.equal(rankedWithPrev.artists[0].deltaPct, 100);
  assert.equal(rankedWithPrev.artists[1].deltaPct, null);
  assert.equal(rankedWithPrev.tracks[0].sharePct, 67);
  assert.ok(rankedWithPrev.artistTopTracks['a1']?.length === 1);

  const rankedWithoutPrev = aggregateRankingsWindow(curRows, []);
  assert.equal(rankedWithoutPrev.hasPreviousData, false);
  assert.equal(rankedWithoutPrev.artists[0].deltaPct, null);

  // Deterministic identity criteria checks
  const nocturnal = determineMusicalIdentity({
    totalListenedMs: 360_000,
    totalPlays: 5,
    uniqueTracks: 3,
    uniqueArtists: 2,
    activeDays: 2,
    streakDays: 2,
    topArtistName: 'Artist Alpha',
    topArtistSharePct: 50,
    dominantGenre: 'electronic',
    peakPeriod: 'night',
    periodTotals: { morning: 20_000, afternoon: 40_000, evening: 50_000, night: 250_000 },
    weekdayMs: [0, 0, 0, 0, 100_000, 160_000, 100_000],
  });
  assert.ok(nocturnal);
  assert.equal(nocturnal.archetype, 'night_explorer');
  assert.equal(nocturnal.criteriaKey, 'night_share');
  assert.ok((nocturnal.metrics?.nightSharePct ?? 0) >= 65);
}

function testAdaptiveThemeContrast() {
  const palettes: ThemePalette[] = [
    // Deep Obsidian dark palette
    {
      primary: [24, 34, 60],
      secondary: [14, 18, 30],
      accent: [30, 40, 75],
      glow: [50, 80, 140],
      deep: [10, 12, 18],
    },
    // Bright gold/warm palette
    {
      primary: [215, 165, 55],
      secondary: [90, 60, 20],
      accent: [250, 210, 110],
      glow: [245, 190, 80],
      deep: [18, 14, 8],
    },
  ];

  for (const pal of palettes) {
    const tokens = resolveReplayThemeTokens(pal);
    const [r, g, b] = tokens.accentRgb;
    const toLin = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const accentLum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
    const bgLum = 0.2126 * toLin(14) + 0.7152 * toLin(16) + 0.0722 * toLin(24);
    const ratio = (accentLum + 0.05) / (bgLum + 0.05);
    assert.ok(
      ratio >= 4.5,
      `Adaptive Replay accent must sustain >= 4.5:1 contrast, got ${ratio.toFixed(2)}`
    );
  }
}

testCanvasLyricsLeftQueueAndRightStageAllPresets();
testDuplicateProgressBarAndScopeDropdownRemoved();
testImageProxySsrfValidation();
testReplayRankingsAndIdentity();
testAdaptiveThemeContrast();

console.log('ALL REPLAY 2.0, PROXY SSRF, THEME CONTRAST & CANVAS+LYRICS TESTS PASSED');
