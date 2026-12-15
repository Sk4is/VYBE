import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  advancePreviewPlaybackTimer,
  buildQuickPreviewKey,
  clampPreviewSeekTarget,
  clampQuickPreviewDurationSec,
  computeQuickPreviewStart,
  DEFAULT_QUICK_PREVIEW_DURATION_SEC,
  formatPreviewCountdownSec,
  normalizeQuickPreviewStartMode,
  type QuickPreviewCapability,
} from '../src/utils/quickPreviewLogic.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-qp-verify-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-qp-test.db');
delete process.env.DATABASE_URL;
delete process.env.SQL_HOST;
delete process.env.SQL_DB_NAME;
delete process.env.SQL_USER;
delete process.env.SQL_PASSWORD;
delete process.env.K_SERVICE;
if (process.env.NODE_ENV === 'production') {
  process.env.NODE_ENV = 'test';
}

function readWorkspaceFile(rel: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
}

function extractSessionCookie(headers: Headers): string {
  const getSetCookie = (
    headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  const rawList =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(headers)
      : [headers.get('set-cookie') || ''];
  return rawList
    .filter(Boolean)
    .map((entry) => entry.split(';')[0].trim())
    .join('; ');
}

async function run() {
  // ---------------------------------------------------------------------------
  // 1-2. Default 20s duration & safe clamping bounds
  // ---------------------------------------------------------------------------
  assert.equal(DEFAULT_QUICK_PREVIEW_DURATION_SEC, 20);
  assert.equal(clampQuickPreviewDurationSec(undefined), 20);
  assert.equal(clampQuickPreviewDurationSec(null), 20);
  assert.equal(clampQuickPreviewDurationSec(Number.NaN), 20);
  assert.equal(clampQuickPreviewDurationSec(4), 10);
  assert.equal(clampQuickPreviewDurationSec(90), 30);
  assert.equal(clampQuickPreviewDurationSec(25), 25);

  // ---------------------------------------------------------------------------
  // 3. Start mode normalization
  // ---------------------------------------------------------------------------
  assert.equal(normalizeQuickPreviewStartMode('start'), 'start');
  assert.equal(
    normalizeQuickPreviewStartMode('highlight_or_midpoint'),
    'highlight_or_midpoint'
  );
  assert.equal(
    normalizeQuickPreviewStartMode('invalid'),
    'highlight_or_midpoint'
  );

  // ---------------------------------------------------------------------------
  // 4. Priority 1: Verified official highlight timestamp (never invented)
  // ---------------------------------------------------------------------------
  const highlightPlan = computeQuickPreviewStart({
    durationSec: 220,
    previewDurationSec: 20,
    officialHighlightStartSec: 64,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(highlightPlan.reason, 'official-highlight');
  assert.equal(highlightPlan.startSec, 64);
  assert.equal(highlightPlan.windowDurationSec, 20);

  // Highlight near track EOF gets clamped safely so 20s fits before track ends
  const nearEndHighlight = computeQuickPreviewStart({
    durationSec: 220,
    previewDurationSec: 20,
    officialHighlightStartSec: 215,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(nearEndHighlight.reason, 'official-highlight');
  assert.equal(nearEndHighlight.startSec, 200);

  // ---------------------------------------------------------------------------
  // 5-6. Priority 2: Midpoint calculation & end-clamping
  // ---------------------------------------------------------------------------
  const midpoint200 = computeQuickPreviewStart({
    durationSec: 200,
    previewDurationSec: 20,
    officialHighlightStartSec: null,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(midpoint200.reason, 'midpoint');
  assert.equal(midpoint200.startSec, 100);
  assert.equal(midpoint200.windowDurationSec, 20);

  // Medium-short 26s track: midpoint 13 clamped safely so 20s fits before EOF
  const midpointClamped = computeQuickPreviewStart({
    durationSec: 26,
    previewDurationSec: 20,
    officialHighlightStartSec: null,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(midpointClamped.reason, 'midpoint');
  assert.equal(midpointClamped.startSec, 6);
  assert.equal(midpointClamped.windowDurationSec, 20);

  // ---------------------------------------------------------------------------
  // 7-8. Short track (<= 22s) & user 'start' preference
  // ---------------------------------------------------------------------------
  const shortTrack = computeQuickPreviewStart({
    durationSec: 18,
    previewDurationSec: 20,
    officialHighlightStartSec: null,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(shortTrack.reason, 'short-track-start');
  assert.equal(shortTrack.startSec, 0);
  assert.equal(shortTrack.windowDurationSec, 18);

  const userStartPref = computeQuickPreviewStart({
    durationSec: 210,
    previewDurationSec: 20,
    officialHighlightStartSec: null,
    startMode: 'start',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(userStartPref.reason, 'user-start');
  assert.equal(userStartPref.startSec, 0);
  assert.equal(userStartPref.windowDurationSec, 20);

  // ---------------------------------------------------------------------------
  // 9-10. Priority 3 (fixed preview) & Priority 4 (unavailable)
  // ---------------------------------------------------------------------------
  const fixedPreview = computeQuickPreviewStart({
    durationSec: 210,
    previewDurationSec: 20,
    officialHighlightStartSec: 80,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: false,
    isFixedExcerpt: true,
    hasAuthorizedSource: true,
  });
  assert.equal(fixedPreview.reason, 'fixed-preview');
  assert.equal(fixedPreview.startSec, 0);
  assert.equal(fixedPreview.windowDurationSec, 20);

  const unavailablePlan = computeQuickPreviewStart({
    durationSec: 210,
    previewDurationSec: 20,
    officialHighlightStartSec: null,
    startMode: 'highlight_or_midpoint',
    supportsFullSeek: false,
    isFixedExcerpt: false,
    hasAuthorizedSource: false,
  });
  assert.equal(unavailablePlan.reason, 'unavailable');

  // ---------------------------------------------------------------------------
  // 11-13. Real playback timer (pauses cleanly when paused/buffering/seeking)
  // ---------------------------------------------------------------------------
  let elapsed = 0;
  for (let i = 0; i < 8; i++) {
    const step = advancePreviewPlaybackTimer({
      status: 'playing',
      elapsedMs: elapsed,
      deltaMs: 1000,
      maxDurationMs: 20_000,
    });
    elapsed = step.elapsedMs;
    assert.equal(step.completed, false);
  }
  assert.equal(elapsed, 8_000);

  for (const nonPlayingStatus of ['paused', 'seeking', 'loading', 'idle'] as const) {
    const frozen = advancePreviewPlaybackTimer({
      status: nonPlayingStatus,
      elapsedMs: elapsed,
      deltaMs: 1000,
      maxDurationMs: 20_000,
    });
    assert.equal(frozen.elapsedMs, 8_000);
    assert.equal(frozen.completed, false);
  }

  const clampedStep = advancePreviewPlaybackTimer({
    status: 'playing',
    elapsedMs: elapsed,
    deltaMs: 45_000,
    maxDurationMs: 20_000,
  });
  assert.equal(clampedStep.elapsedMs, 9_000);
  assert.equal(clampedStep.completed, false);

  elapsed = clampedStep.elapsedMs;
  for (let i = 0; i < 10; i++) {
    const s = advancePreviewPlaybackTimer({
      status: 'playing',
      elapsedMs: elapsed,
      deltaMs: 1000,
      maxDurationMs: 20_000,
    });
    elapsed = s.elapsedMs;
    assert.equal(s.completed, false);
  }
  const doneStep = advancePreviewPlaybackTimer({
    status: 'playing',
    elapsedMs: elapsed,
    deltaMs: 1000,
    maxDurationMs: 20_000,
  });
  assert.equal(doneStep.elapsedMs, 20_000);
  assert.equal(doneStep.completed, true);

  // ---------------------------------------------------------------------------
  // 14. Source-aware seek clamping
  // ---------------------------------------------------------------------------
  const fullSeekCap: QuickPreviewCapability = {
    sourceKind: 'local-audio',
    supportsFullSeek: true,
    supportsSeekInClip: true,
    isIsolated: true,
    isFixedExcerpt: false,
    trackDurationSec: 200,
    clipDurationSec: 200,
  };
  assert.equal(clampPreviewSeekTarget(-5, fullSeekCap), 0);
  assert.equal(clampPreviewSeekTarget(120, fullSeekCap), 120);
  assert.equal(clampPreviewSeekTarget(250, fullSeekCap), 199.75);

  const fixedClipCap: QuickPreviewCapability = {
    sourceKind: 'spotify-preview',
    supportsFullSeek: false,
    supportsSeekInClip: true,
    isIsolated: true,
    isFixedExcerpt: true,
    trackDurationSec: 210,
    clipDurationSec: 30,
  };
  assert.equal(clampPreviewSeekTarget(45, fixedClipCap), 29.75);
  assert.equal(clampPreviewSeekTarget(12, fixedClipCap), 12);

  const noneCap: QuickPreviewCapability = {
    sourceKind: 'none',
    supportsFullSeek: false,
    supportsSeekInClip: false,
    isIsolated: true,
    isFixedExcerpt: false,
    trackDurationSec: 200,
    clipDurationSec: 0,
  };
  assert.equal(clampPreviewSeekTarget(10, noneCap), null);

  // ---------------------------------------------------------------------------
  // 15-16. Countdown formatting & scoped preview keys
  // ---------------------------------------------------------------------------
  assert.equal(formatPreviewCountdownSec(20_000), '0:20');
  assert.equal(formatPreviewCountdownSec(9_100), '0:10');
  assert.equal(formatPreviewCountdownSec(0), '0:00');

  const sampleTrack = {
    id: 'sp-trk-abc',
    sourceType: 'spotify' as const,
    spotifyId: 'abc',
    title: 'Sample Song',
    artistName: 'Sample Artist',
    albumId: 'sp-alb-1',
    albumTitle: 'Sample Album',
    duration: 200,
    discNumber: 1,
    trackNumber: 1,
  };
  assert.notEqual(
    buildQuickPreviewKey(sampleTrack, 'rankings-songs'),
    buildQuickPreviewKey(sampleTrack, 'album-details')
  );

  // ---------------------------------------------------------------------------
  // 17. Rankings server snapshot preserves local stream audioUrl & strips unsafe URLs
  // ---------------------------------------------------------------------------
  const { ensureDatabaseReady } = await import('../server/db.ts');
  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const { registerRankingsRoutes } = await import('../server/rankings.ts');

  await ensureDatabaseReady();
  const app = express();
  app.use(express.json());
  const allowLocalOrigin = () => true;
  registerAuthAndAccountRoutes(app, {
    assertAllowedPostOrigin: allowLocalOrigin,
    clearSpotifyCachesForUser: () => {},
    clearLegacySpotifyCookie: () => {},
  });
  registerRankingsRoutes(app, allowLocalOrigin);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'qp_local_test@vybe.test',
        password: 'StrongPassword123!',
        displayName: 'QP Tester',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractSessionCookie(regRes.headers);
    assert(cookie);

    const saveLocalRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: cookie,
      },
      body: JSON.stringify({
        score: 9.2,
        track: {
          id: 'local-trk-99',
          sourceType: 'local',
          title: 'Local Test Track',
          artistName: 'Test Artist',
          albumTitle: 'Test Album',
          duration: 210,
          audioUrl: '/api/local-tracks/loc-99/stream',
          localTrackId: 'loc-99',
          sha256: 'abc123',
          artwork: '',
        },
      }),
    });
    assert.equal(saveLocalRes.status, 200);

    const saveUnsafeRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: cookie,
      },
      body: JSON.stringify({
        score: 8.5,
        track: {
          id: 'local-trk-unsafe',
          sourceType: 'local',
          title: 'Unsafe Local Track',
          artistName: 'Test Artist',
          albumTitle: 'Test Album',
          duration: 180,
          audioUrl: 'https://evil.example/payload.mp3',
          artwork: '',
        },
      }),
    });
    assert.equal(saveUnsafeRes.status, 200);

    const listRes = await fetch(`${baseUrl}/api/rankings`, {
      headers: { Cookie: cookie },
    });
    assert.equal(listRes.status, 200);
    const bundle = (await listRes.json()) as {
      songRatings: Array<{ trackTitle: string; trackSnapshot?: Record<string, unknown> }>;
    };
    const safeRec = bundle.songRatings.find((r) => r.trackTitle === 'Local Test Track');
    assert(safeRec?.trackSnapshot);
    assert.equal(
      safeRec.trackSnapshot.audioUrl,
      '/api/local-tracks/loc-99/stream'
    );
    assert.equal(safeRec.trackSnapshot.localTrackId, 'loc-99');
    assert.equal(safeRec.trackSnapshot.sha256, 'abc123');

    const unsafeRec = bundle.songRatings.find(
      (r) => r.trackTitle === 'Unsafe Local Track'
    );
    assert(unsafeRec?.trackSnapshot);
    assert.equal(unsafeRec.trackSnapshot.audioUrl, undefined);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  // ---------------------------------------------------------------------------
  // 18-20. Structural integrity assertions across UI, Controller, Settings, Server
  // ---------------------------------------------------------------------------
  const controlsSrc = readWorkspaceFile('src/components/QuickPreviewControls.tsx');
  assert.match(controlsSrc, /if\s*\(!expanded\)\s*return\s*null;/);
  assert.match(controlsSrc, /quick-preview-panel/);
  assert.match(controlsSrc, /quick-preview-seek/);
  assert.match(controlsSrc, /quick-preview-countdown/);
  assert.match(controlsSrc, /quick-preview-close/);

  const ctxSrc = readWorkspaceFile('src/context/QuickPreviewContext.tsx');
  assert.match(ctxSrc, /new Audio\(\)/);
  assert.match(ctxSrc, /requestSeqRef/);
  assert.match(ctxSrc, /vybe:main-playback-started/);
  assert.match(ctxSrc, /elapsedMsRef\.current\s*=\s*0/);

  const vybeCtxSrc = readWorkspaceFile('src/context/VybeContext.tsx');
  assert.match(vybeCtxSrc, /quickPreviewDurationSec:\s*20/);
  assert.match(
    vybeCtxSrc,
    /quickPreviewStartMode:\s*'highlight_or_midpoint'/
  );
  assert.match(vybeCtxSrc, /quickPreviewBridge/);

  for (const viewRel of [
    'src/components/views/RankingsView.tsx',
    'src/components/rankings/RankingsAlbumDetailView.tsx',
    'src/components/rankings/ArtistRankingsModal.tsx',
  ]) {
    const src = readWorkspaceFile(viewRel);
    assert.match(
      src,
      /QuickPreviewButton/,
      `${viewRel} should mount QuickPreviewButton`
    );
    assert.match(
      src,
      /QuickPreviewPanel/,
      `${viewRel} should mount QuickPreviewPanel`
    );
  }

  for (const nonRankingsRel of [
    'src/components/views/AlbumDetailsView.tsx',
    'src/components/views/SearchView.tsx',
    'src/components/views/ArtistProfileView.tsx',
    'src/components/views/PlaylistView.tsx',
    'src/components/views/LibraryView.tsx',
  ]) {
    const src = readWorkspaceFile(nonRankingsRel);
    assert.doesNotMatch(
      src,
      /QuickPreviewButton|QuickPreviewPanel/,
      `${nonRankingsRel} must NOT expose Quick Preview outside Rankings`
    );
  }

  const settingsSrc = readWorkspaceFile('src/components/views/SettingsView.tsx');
  assert.match(settingsSrc, /quickPreviewDurationSec/);
  assert.match(settingsSrc, /quickPreviewStartMode/);

  const serverSrc = readWorkspaceFile('server.ts');
  assert.match(serverSrc, /\/api\/music\/preview-resolve/);
  assert.match(serverSrc, /AUTH_REQUIRED/);

  console.log('✓ All Smart Quick Preview verification checks passed cleanly!');
}

run().catch((err) => {
  console.error('✗ Quick Preview verification failed:', err);
  process.exit(1);
});
