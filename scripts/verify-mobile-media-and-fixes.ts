import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Track } from '../src/types/music';
import {
  computeDualQueueNextStep,
  resolveCurrentQueueIndex,
  resolvePlayTrackListSelection,
} from '../src/utils/queueLogic';
import { sortPlaylistEntries } from '../src/utils/playlistSort';
import {
  buildMediaArtworkList,
  buildMediaMetadataPayload,
  computeValidPositionState,
  getMediaSessionCapabilities,
} from '../src/services/mediaSessionService';
import {
  lookupVerifiedSpotifyMonthlyListeners,
  parsePositiveIntCount,
  resetMonthlyListenersCacheForTests,
} from '../server/monthlyListeners';

function makeTrack(
  id: string,
  overrides: Partial<Track> = {}
): Track {
  return {
    ...overrides,
    id,
    sourceType: overrides.sourceType ?? 'spotify',
    spotifyId: overrides.spotifyId ?? id.replace(/^sp-trk-/, ''),
    spotifyUri: overrides.spotifyUri ?? `spotify:track:${id.replace(/^sp-trk-/, '')}`,
    isPlayable: overrides.isPlayable ?? true,
    title: overrides.title ?? `Track ${id}`,
    artistId: overrides.artistId ?? 'sp-art-1',
    artistName: overrides.artistName ?? 'Artist One',
    albumId: overrides.albumId ?? 'sp-alb-1',
    albumTitle: overrides.albumTitle ?? 'Album One',
    trackNumber: overrides.trackNumber ?? 1,
    duration: overrides.duration ?? 210,
    artwork:
      overrides.artwork ??
      'https://i.scdn.co/image/ab67616d00001e02aabbccdd1122334455667788',
    officialArtwork: overrides.officialArtwork ?? null,
    genre: overrides.genre ?? 'Electronic',
    sourceLabel: overrides.sourceLabel ?? 'Spotify',
    isOfficialHint: overrides.isOfficialHint ?? true,
    resolutionStatus: overrides.resolutionStatus ?? 'resolved',
    metadataStatus: overrides.metadataStatus ?? 'verified',
    lyrics: overrides.lyrics ?? null,
  };
}

function testPlaylistSelectionWithEarlierUnplayableTracks() {
  // Simulate playlist where track #2 (index 1) is unplayable (region lock or expired blob URL)
  // Tapping track #4 (index 3) MUST play track #4, NEVER track #5 (index 4).
  const tracks = [
    makeTrack('t1', { title: 'Song 1', isPlayable: true }),
    makeTrack('t2', { title: 'Song 2 (Unavailable)', isPlayable: false }),
    makeTrack('t3', { title: 'Song 3', isPlayable: true }),
    makeTrack('t4', { title: 'Song 4', isPlayable: true }),
    makeTrack('t5', { title: 'Song 5', isPlayable: true }),
  ];

  const tapRow4 = resolvePlayTrackListSelection(tracks, 3);
  assert.ok(tapRow4, 'Expected valid resolution when tapping track 4');
  assert.equal(tapRow4.targetTrack.id, 't4', 'Tapping track 4 must select t4, not t5');
  assert.equal(tapRow4.resolvedIndex, 2, 'Resolved playable queue index for t4 should be 2');
  assert.deepEqual(tapRow4.orderedIds, ['t1', 't3', 't4', 't5']);

  // Verify subsequent Next step after t4 plays t5
  const nextAfterTap = computeDualQueueNextStep({
    manualQueue: [],
    contextQueue: tapRow4.orderedIds,
    contextIndex: tapRow4.resolvedIndex,
    currentTrackId: tapRow4.targetTrack.id,
    shuffle: false,
    repeat: 'off',
  });
  assert.equal(nextAfterTap.action, 'play-context');
  assert.equal(nextAfterTap.nextTrackId, 't5');
}

function testDuplicateTrackOccurrencesInPlaylist() {
  // Simulate playlist where 'dup' appears at row 1 (idx 0) and row 4 (idx 3)
  const tracks = [
    makeTrack('dup', { title: 'Repeated Hit' }),
    makeTrack('b', { title: 'Other Song B' }),
    makeTrack('c', { title: 'Other Song C' }),
    makeTrack('dup', { title: 'Repeated Hit' }),
    makeTrack('d', { title: 'Song After Second Dup' }),
  ];

  const tapSecondOccurrence = resolvePlayTrackListSelection(tracks, 3);
  assert.ok(tapSecondOccurrence);
  assert.equal(tapSecondOccurrence.targetTrack.id, 'dup');
  assert.equal(
    tapSecondOccurrence.resolvedIndex,
    3,
    'Must preserve occurrence index 3 instead of jumping to index 0'
  );
  assert.equal(
    resolveCurrentQueueIndex(
      tapSecondOccurrence.orderedIds,
      tapSecondOccurrence.resolvedIndex,
      'dup'
    ),
    3
  );

  // Next track after second 'dup' (idx 3) must be 'd', NOT 'b'
  const nextStep = computeDualQueueNextStep({
    manualQueue: [],
    contextQueue: tapSecondOccurrence.orderedIds,
    contextIndex: tapSecondOccurrence.resolvedIndex,
    currentTrackId: 'dup',
    shuffle: false,
    repeat: 'off',
  });
  assert.equal(nextStep.nextTrackId, 'd');
}

function testSortedPlaylistSelectionAlignment() {
  const raw = [
    makeTrack('z', { title: 'Zebra', trackNumber: 1 }),
    makeTrack('u', { title: 'Unplayable Middle', isPlayable: false, trackNumber: 2 }),
    makeTrack('a', { title: 'Alpha', trackNumber: 3 }),
    makeTrack('m', { title: 'Middle', trackNumber: 4 }),
  ];

  const sorted = sortPlaylistEntries(raw, { field: 'title', direction: 'asc' });
  const displayed = sorted.map((s) => s.track);
  // Alphabetical order: Alpha (0), Middle (1), Unplayable Middle (2), Zebra (3)
  const tapZebra = resolvePlayTrackListSelection(displayed, 3);
  assert.ok(tapZebra);
  assert.equal(tapZebra.targetTrack.id, 'z');
  assert.equal(tapZebra.resolvedIndex, 2);
}

function testContextMenuAndMobileDragGuardsInSource() {
  const menuSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SongRowContextMenu.tsx'),
    'utf8'
  );
  assert.ok(
    !menuSrc.includes("window.addEventListener('touchstart'"),
    'SongRowContextMenu must not unmount on touchstart before backdrop click absorbs the tap'
  );

  const playlistSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/views/PlaylistView.tsx'),
    'utf8'
  );
  assert.ok(
    playlistSrc.includes('canReorderSpotify && !isMobileViewport') &&
      playlistSrc.includes('canReorderLocal && !isMobileViewport'),
    'HTML5 row drag must stay disabled on mobile viewports so touch taps and scroll never misfire'
  );
  assert.ok(
    playlistSrc.includes('touch-manipulation'),
    'Playlist rows should declare touch-manipulation for immediate tap commit'
  );
}

async function testMonthlyListenersResolutionAndHonestFallback() {
  resetMonthlyListenersCacheForTests();
  assert.equal(parsePositiveIntCount('14,250,000'), 14250000);
  assert.equal(parsePositiveIntCount(0), null);
  assert.equal(parsePositiveIntCount(-5), null);

  // 1. Without configured credentials -> must return null (NEVER fabricate or substitute followers)
  const unconfigured = await lookupVerifiedSpotifyMonthlyListeners('1234567890abcd', {
    env: {},
    bypassCache: true,
  });
  assert.equal(unconfigured.monthlyListeners, null);
  assert.equal(unconfigured.source, null);

  // 2. With valid custom/provider endpoint -> caches verified positive integer
  let callCount = 0;
  const mockFetch = (async () => {
    callCount += 1;
    return new Response(JSON.stringify({ monthlyListeners: 18420911 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const first = await lookupVerifiedSpotifyMonthlyListeners('4NHQUGzhtTLFvgF5SZesLK', {
    env: { VYBE_MONTHLY_LISTENERS_LOOKUP_URL: 'https://stats.example.com/artist' },
    fetchImpl: mockFetch,
  });
  assert.equal(first.monthlyListeners, 18420911);
  assert.equal(first.source, 'custom');

  // Cached hit should avoid extra network request
  const second = await lookupVerifiedSpotifyMonthlyListeners('4NHQUGzhtTLFvgF5SZesLK', {
    env: { VYBE_MONTHLY_LISTENERS_LOOKUP_URL: 'https://stats.example.com/artist' },
    fetchImpl: mockFetch,
  });
  assert.equal(second.monthlyListeners, 18420911);
  assert.equal(callCount, 1);

  // 3. Rate limit 429 cooldown returns null gracefully without throwing
  resetMonthlyListenersCacheForTests();
  let limitedCalls = 0;
  const rateLimitedFetch = (async () => {
    limitedCalls += 1;
    return new Response('Too Many Requests', { status: 429 });
  }) as unknown as typeof fetch;

  const limited = await lookupVerifiedSpotifyMonthlyListeners('3TVXtAsR1Inumwj472S9r4', {
    env: { SONGSTATS_API_KEY: 'test-key' },
    fetchImpl: rateLimitedFetch,
  });
  assert.equal(limited.monthlyListeners, null);
  assert.equal(limitedCalls, 1);

  // UI check: ArtistProfileView & MusicHubPanels & MobileNowPlaying reference monthlyListenersUnavailable
  for (const rel of [
    'src/components/views/ArtistProfileView.tsx',
    'src/components/MusicHubPanels.tsx',
    'src/components/MobileNowPlaying.tsx',
  ]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.ok(
      content.includes('monthlyListenersUnavailable'),
      `${rel} must render honest fallback key when monthlyListeners is unavailable`
    );
  }
}

function testMobileDrawerDarkerGlassScopedOnlyToMobileSidebar() {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.ok(
    css.includes('.vybe-liquid-glass-drawer'),
    'Missing scoped .vybe-liquid-glass-drawer rule'
  );
  // Original .vybe-liquid-glass stops must remain untouched for QueuePanel / cards
  assert.ok(
    css.includes('rgba(16, 18, 25, 0.46)') && css.includes('rgba(9, 11, 16, 0.64)'),
    'Shared .vybe-liquid-glass opacity should remain untouched for non-sidebar panels'
  );
  // Mobile drawer stops should be ~13% darker while remaining translucent (< 0.85 alpha)
  assert.ok(
    css.includes('rgba(13, 15, 22, 0.59)') && css.includes('rgba(8, 10, 15, 0.77)'),
    '.vybe-liquid-glass-drawer should darken backdrop opacity ~13% while staying translucent'
  );

  const topBar = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TopBar.tsx'), 'utf8');
  assert.ok(
    topBar.includes('vybe-liquid-glass-drawer'),
    'Mobile drawer in TopBar.tsx must apply vybe-liquid-glass-drawer'
  );
}

function testMediaSessionMetadataCapabilitiesAndArtworkSafety() {
  // Never emit site favicon/PWA icon or site title for track metadata
  const spotifyTrack = makeTrack('sp-trk-999', {
    title: 'Midnight Telemetry',
    artistName: 'Daft Punk',
    featuredArtists: ['Julian Casablancas'],
    albumTitle: 'Random Access Memories',
    duration: 274,
    artwork: 'https://i.scdn.co/image/ab67616d00001e021234567890abcdef12345678',
  });

  const payload = buildMediaMetadataPayload(spotifyTrack, 'https://vybe-music-player.ai.studio');
  assert.ok(payload);
  assert.equal(payload.title, 'Midnight Telemetry');
  assert.equal(payload.artist, 'Daft Punk ft. Julian Casablancas');
  assert.equal(payload.album, 'Random Access Memories');
  assert.ok(payload.artwork.length >= 3);
  assert.ok(payload.artwork.some((a) => a.sizes === '640x640' && a.src.includes('ab67616d0000b273')));

  const siteIconTrack = makeTrack('local-1', {
    sourceType: 'local',
    title: 'Local Demo',
    artwork: '/pwa-512x512.png',
    officialArtwork: '/vybe-logo.png',
  });
  assert.equal(
    buildMediaArtworkList(siteIconTrack, 'https://vybe-music-player.ai.studio').length,
    0,
    'Generic VYBE logos/favicons must never be promoted as song cover art'
  );

  // Relative image-proxy URLs resolve to origin
  const proxiedTrack = makeTrack('local-2', {
    sourceType: 'local',
    artwork: '/api/image-proxy?url=https%3A%2F%2Fexample.com%2Fcover.jpg',
  });
  const proxiedArtwork = buildMediaArtworkList(
    proxiedTrack,
    'https://vybe-music-player.ai.studio'
  );
  assert.equal(
    proxiedArtwork[0]?.src,
    'https://vybe-music-player.ai.studio/api/image-proxy?url=https%3A%2F%2Fexample.com%2Fcover.jpg'
  );

  // Preview capabilities must NOT expose full 274s catalog duration while preview length isn't loaded
  const previewPendingCaps = getMediaSessionCapabilities({
    track: spotifyTrack,
    playbackMode: 'preview',
    duration: 274,
  });
  assert.equal(previewPendingCaps.canSeek, false);
  assert.equal(previewPendingCaps.effectiveDuration, 0);

  const previewLoadedCaps = getMediaSessionCapabilities({
    track: spotifyTrack,
    playbackMode: 'preview',
    duration: 29.97,
  });
  assert.equal(previewLoadedCaps.canSeek, true);
  assert.equal(previewLoadedCaps.effectiveDuration, 29.97);

  // SDK mode exposes full duration and seeking
  const sdkCaps = getMediaSessionCapabilities({
    track: spotifyTrack,
    playbackMode: 'sdk',
    duration: 274,
  });
  assert.equal(sdkCaps.canSeek, true);
  assert.equal(sdkCaps.effectiveDuration, 274);

  const posState = computeValidPositionState({
    duration: sdkCaps.effectiveDuration,
    currentTime: 95.4,
    isPlaying: true,
  });
  assert.deepEqual(posState, {
    duration: 274,
    playbackRate: 1,
    position: 95.4,
  });
  assert.equal(
    computeValidPositionState({ duration: 0, currentTime: 10 }),
    null
  );
}

async function runAll() {
  testPlaylistSelectionWithEarlierUnplayableTracks();
  testDuplicateTrackOccurrencesInPlaylist();
  testSortedPlaylistSelectionAlignment();
  testContextMenuAndMobileDragGuardsInSource();
  await testMonthlyListenersResolutionAndHonestFallback();
  testMobileDrawerDarkerGlassScopedOnlyToMobileSidebar();
  testMediaSessionMetadataCapabilitiesAndArtworkSafety();
  console.log('ALL MOBILE TRACK SELECTION, MONTHLY LISTENERS, DRAWER & MEDIA SESSION CHECKS PASSED');
}

void runAll();
