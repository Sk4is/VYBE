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
  evaluateMainPlaybackAutoRestore,
  formatPreviewCountdownSec,
  normalizeQuickPreviewStartMode,
  type MainPlaybackCurrentState,
  type MainPlaybackSnapshot,
  type QuickPreviewCapability,
} from '../src/utils/quickPreviewLogic.ts';
import {
  classifySpotifyLimitation,
  findOwnedLocalTrackCandidate,
  SECONDARY_PROVIDER_CAPABILITY_MATRIX,
  toLegacyQuickPreviewCapability,
} from '../src/utils/secondaryPlaybackAdapters.ts';
import type { Track } from '../src/types/music.ts';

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
  // 1-2. Default Full-Track (0s) duration & safe timed clamping bounds
  // ---------------------------------------------------------------------------
  assert.equal(DEFAULT_QUICK_PREVIEW_DURATION_SEC, 0);
  assert.equal(clampQuickPreviewDurationSec(undefined), 0);
  assert.equal(clampQuickPreviewDurationSec(null), 0);
  assert.equal(clampQuickPreviewDurationSec(Number.NaN), 0);
  assert.equal(clampQuickPreviewDurationSec(0), 0);
  assert.equal(clampQuickPreviewDurationSec(4), 10);
  assert.equal(clampQuickPreviewDurationSec(90), 30);
  assert.equal(clampQuickPreviewDurationSec(25), 25);

  // ---------------------------------------------------------------------------
  // 3. Start mode normalization (defaults to start at 0:00)
  // ---------------------------------------------------------------------------
  assert.equal(normalizeQuickPreviewStartMode('start'), 'start');
  assert.equal(
    normalizeQuickPreviewStartMode('highlight_or_midpoint'),
    'highlight_or_midpoint'
  );
  assert.equal(normalizeQuickPreviewStartMode('invalid'), 'start');

  // Full-track temporary mode starts at 0:00 with unlimited windowDurationSec=0
  const fullTrackDefaultPlan = computeQuickPreviewStart({
    durationSec: 220,
    previewDurationSec: 0,
    officialHighlightStartSec: 64,
    startMode: 'start',
    supportsFullSeek: true,
    isFixedExcerpt: false,
    hasAuthorizedSource: true,
  });
  assert.equal(fullTrackDefaultPlan.reason, 'full-track-start');
  assert.equal(fullTrackDefaultPlan.startSec, 0);
  assert.equal(fullTrackDefaultPlan.windowDurationSec, 0);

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
  assert.match(controlsSrc, /ArtworkImage/);
  assert.match(controlsSrc, /displayTrack\.title/);
  assert.match(controlsSrc, /displayTrack\.artistName/);
  assert.match(controlsSrc, /quick-preview-play-matched-local/);
  assert.match(controlsSrc, /touch-pan-y/);
  assert.match(controlsSrc, /canSeek/);
  assert.doesNotMatch(
    controlsSrc,
    /QuickPreviewYoutubeEmbed|youtubeIframeLoader/,
    'QuickPreviewControls must not embed YouTube for Rankings previews'
  );

  const adaptersSrc = readWorkspaceFile('src/utils/secondaryPlaybackAdapters.ts');
  assert.match(adaptersSrc, /new Audio\(\)/);
  assert.match(adaptersSrc, /SECONDARY_PROVIDER_CAPABILITY_MATRIX/);
  assert.match(adaptersSrc, /dispose\(\)/);

  const ctxSrc = readWorkspaceFile('src/context/QuickPreviewContext.tsx');
  assert.match(ctxSrc, /createSecondaryPlaybackAdapter/);
  assert.match(ctxSrc, /playMatchedLocalTrack/);
  assert.match(ctxSrc, /requestSeqRef/);
  assert.match(ctxSrc, /vybe:main-playback-started/);
  assert.match(ctxSrc, /elapsedMsRef\.current\s*=\s*0/);
  assert.match(ctxSrc, /spotifyOnly/);
  assert.match(ctxSrc, /previewSource\s*===\s*'spotify'/);
  assert.doesNotMatch(
    ctxSrc,
    /youtubeVideoId|reportYoutube|registerYoutubeActions/,
    'QuickPreviewContext must not contain YouTube preview fallback state'
  );
  assert.doesNotMatch(
    ctxSrc,
    /\/api\/replay|setCurrentTrack|setQueue\b/,
    'QuickPreviewContext must never touch Replay tracking, currentTrack, or main queue'
  );

  const vybeCtxSrc = readWorkspaceFile('src/context/VybeContext.tsx');
  assert.match(vybeCtxSrc, /quickPreviewDurationSec:\s*0/);
  assert.match(vybeCtxSrc, /quickPreviewStartMode:\s*'start'/);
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
  assert.match(serverSrc, /spotifyOnly/);
  assert.match(serverSrc, /previewSource/);

  // ---------------------------------------------------------------------------
  // 21-28. Isolation & Pause/Resume State-Machine Verification (Tests A - J)
  // ---------------------------------------------------------------------------
  // Test A: Main playing Song A at 1:35 -> paused for Preview B -> Song A stays eligible to resume at 95s
  const songASnap: MainPlaybackSnapshot = {
    trackId: 'song-A',
    wasPlaying: true,
    pausedForPreview: true,
    pauseConfirmed: true,
    positionSec: 95,
    providerKind: 'spotify-sdk',
    sessionIdentity: 'sp:device-main',
    capturedEpoch: 4,
    supportsResume: true,
  };
  const songAPausedCurrent: MainPlaybackCurrentState = {
    trackId: 'song-A',
    isPlaying: false,
    providerKind: 'spotify-sdk',
    sessionIdentity: 'sp:device-main',
    epoch: 4,
    supportsResume: true,
  };
  const testAResult = evaluateMainPlaybackAutoRestore(songASnap, songAPausedCurrent);
  assert.equal(testAResult.shouldResume, true);
  assert.equal(testAResult.reason, 'eligible');
  assert.equal(testAResult.targetPositionSec, 95);

  // Test B: Main already paused before Preview B -> stays paused after stop
  const testBSnap: MainPlaybackSnapshot = {
    ...songASnap,
    wasPlaying: false,
    pausedForPreview: false,
    pauseConfirmed: false,
  };
  const testBResult = evaluateMainPlaybackAutoRestore(testBSnap, songAPausedCurrent);
  assert.equal(testBResult.shouldResume, false);
  assert.equal(testBResult.reason, 'not-playing-before-preview');

  // Test D: Manual Song D playback or user interaction bumps epoch -> cancels Song A auto-resume
  const testDEpochBump = evaluateMainPlaybackAutoRestore(songASnap, {
    ...songAPausedCurrent,
    epoch: 5,
  });
  assert.equal(testDEpochBump.shouldResume, false);
  assert.equal(testDEpochBump.reason, 'user-changed-state');

  const testDTrackChanged = evaluateMainPlaybackAutoRestore(songASnap, {
    ...songAPausedCurrent,
    trackId: 'song-D',
  });
  assert.equal(testDTrackChanged.shouldResume, false);
  assert.equal(testDTrackChanged.reason, 'track-changed');

  // Session / provider mismatch (e.g., user changed device/account or ad unpausable)
  const testSessionMismatch = evaluateMainPlaybackAutoRestore(songASnap, {
    ...songAPausedCurrent,
    sessionIdentity: 'sp:other-device',
  });
  assert.equal(testSessionMismatch.shouldResume, false);
  assert.equal(testSessionMismatch.reason, 'session-mismatch');

  const testUnconfirmed = evaluateMainPlaybackAutoRestore(
    { ...songASnap, pauseConfirmed: false },
    songAPausedCurrent
  );
  assert.equal(testUnconfirmed.shouldResume, false);
  assert.equal(testUnconfirmed.reason, 'pause-unconfirmed');

  // Structural guarantee: QuickPreviewContext NEVER hijacks Spotify Web Playback SDK
  assert.doesNotMatch(
    ctxSrc,
    /startSpotifySdkPreview|releaseSpotifySdkPreview|isSpotifyPremiumSdkAvailable|spotifySdkRef/,
    'QuickPreviewContext must never take over the shared Spotify SDK'
  );
  assert.match(ctxSrc, /mainSessionSnapshotRef/);
  assert.match(ctxSrc, /cleanupScope/);
  // Navigation effect restores main playback (closePreview(true)), logout does not (closePreview(false))
  assert.match(ctxSrc, /closePreview\(true\)/);
  assert.match(ctxSrc, /closePreview\(false\)/);

  // Structural guarantee: VybeContext notifies main playback interruption & isolates Replay tracking
  assert.match(vybeCtxSrc, /notifyManualMainPlaybackStarted/);
  assert.match(vybeCtxSrc, /evaluateMainPlaybackAutoRestore/);
  assert.match(vybeCtxSrc, /isPreviewControllingMainRef/);
  assert.doesNotMatch(
    vybeCtxSrc,
    /quickPreviewOwnsSdkRef|startSpotifySdkPreview|releaseSpotifySdkPreview/,
    'VybeContext must not expose shared SDK takeover to quick previews'
  );

  // Structural guarantee: scoped Rankings containers clean up active previews on close/unmount
  for (const scopedRel of [
    'src/components/views/RankingsView.tsx',
    'src/components/rankings/RankingsAlbumDetailView.tsx',
    'src/components/rankings/ArtistRankingsModal.tsx',
  ]) {
    assert.match(
      readWorkspaceFile(scopedRel),
      /cleanupScope/,
      `${scopedRel} must clean up scoped previews on leave/close/unmount`
    );
  }

  // ---------------------------------------------------------------------------
  // 29-31. Secondary Playback Provider Capability Matrix & Explicit Owned MP3 Matching
  // ---------------------------------------------------------------------------
  const localCaps = SECONDARY_PROVIDER_CAPABILITY_MATRIX['local-audio'];
  assert.equal(localCaps.supportsFullTrack, true);
  assert.equal(localCaps.canCreateIndependentSession, true);
  assert.equal(localCaps.supportsSeek, true);
  assert.equal(localCaps.supportsFullSeek, true);
  assert.equal(localCaps.supportsPauseMainWithoutReplace, true);
  assert.equal(localCaps.supportsIndependentStop, true);

  const spClipCaps = SECONDARY_PROVIDER_CAPABILITY_MATRIX['spotify-preview'];
  assert.equal(spClipCaps.supportsFullTrack, false);
  assert.equal(spClipCaps.canCreateIndependentSession, true);
  assert.equal(spClipCaps.isFixedExcerpt, true);
  assert.equal(spClipCaps.supportsSeek, true);
  assert.equal(spClipCaps.supportsFullSeek, false);

  for (const blockedProvider of [
    'spotify-premium',
    'spotify-free',
    'youtube-music',
    'apple-music',
    'amazon-music',
    'soundcloud',
    'windows-external',
  ] as const) {
    const cap = SECONDARY_PROVIDER_CAPABILITY_MATRIX[blockedProvider];
    assert.equal(
      cap.canCreateIndependentSession,
      false,
      `${blockedProvider} must honestly report independent session unavailability`
    );
    assert.equal(cap.supportsFullTrack, false);
  }

  assert.equal(classifySpotifyLimitation('free'), 'spotify-free-tier');
  assert.equal(classifySpotifyLimitation('premium'), 'spotify-single-session');

  const legacyLocal = toLegacyQuickPreviewCapability(localCaps);
  assert.equal(legacyLocal.sourceKind, 'local-audio');
  assert.equal(legacyLocal.supportsFullSeek, true);

  const catalogSpotifyTrack: Track = {
    id: 'sp-track-99',
    sourceType: 'spotify',
    spotifyId: '99sp',
    isrc: 'USRC17607839',
    title: 'Midnight Echo (Remastered)',
    artistId: 'art-1',
    artistName: 'Echo Band',
    albumId: 'alb-1',
    albumTitle: 'Nightscapes',
    trackNumber: 1,
    duration: 215,
    artwork: '',
    genre: 'Electronic',
    sourceLabel: 'Spotify',
    lyrics: null,
  };
  const uploadedLocalMatch: Track = {
    ...catalogSpotifyTrack,
    id: 'local-100',
    sourceType: 'local',
    spotifyId: undefined,
    sourceLabel: 'Local Library',
    audioUrl: '/api/local-tracks/local-100/stream',
    mediaAvailable: true,
  };
  const unmatchedLocal: Track = {
    ...uploadedLocalMatch,
    id: 'local-200',
    isrc: 'OTHER999',
    title: 'Completely Different Song',
    artistName: 'Someone Else',
  };

  const foundCandidate = findOwnedLocalTrackCandidate(catalogSpotifyTrack, [
    unmatchedLocal,
    uploadedLocalMatch,
  ]);
  assert.equal(foundCandidate?.id, 'local-100');

  const noCandidate = findOwnedLocalTrackCandidate(catalogSpotifyTrack, [
    unmatchedLocal,
  ]);
  assert.equal(noCandidate, null);

  console.log('✓ All Smart Quick Preview & Independent Secondary Player checks passed cleanly!');
}

run().catch((err) => {
  console.error('✗ Quick Preview verification failed:', err);
  process.exit(1);
});
