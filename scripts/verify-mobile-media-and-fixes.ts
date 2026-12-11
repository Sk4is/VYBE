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
  isMobileDeviceContext,
} from '../src/services/mediaSessionService';
import {
  buildBlockedVoiceError,
  getVoiceEnvironmentDiagnostics,
} from '../src/services/vyboVoice';
import { formatCompactCount } from '../src/utils/musicHubData';
import { translate } from '../src/i18n/translations';
import { extractPaletteFromRgbaPixels } from '../src/services/colorEngine';
import {
  fetchProxiedImage,
  sniffImageMimeFromMagicBytes,
} from '../server/imageProxy';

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

function testArtistFollowersOnlyAndLanguageFormatting() {
  // 1. Spanish & English compact follower formatting matches requested locale conventions
  const esFormatted = translate('es', 'common.followersCount', {
    count: formatCompactCount(5_400_000, 'es-ES'),
  }).replace(/\u00a0/g, ' ');
  assert.equal(esFormatted, '5,4 M seguidores');

  const enFormatted = translate('en', 'common.followersCount', {
    count: formatCompactCount(5_400_000, 'en-US'),
  });
  assert.equal(enFormatted, '5.4M followers');

  // 2. Legacy monthly-listeners service module must be removed
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'server/monthlyListeners.ts')),
    false,
    'server/monthlyListeners.ts should be removed'
  );

  // 3. Artist profile & hub & mobile views + server must not reference monthlyListeners
  for (const rel of [
    'server.ts',
    'src/types/music.ts',
    'src/i18n/translations.ts',
    'src/components/views/ArtistProfileView.tsx',
    'src/components/MusicHubPanels.tsx',
    'src/components/MobileNowPlaying.tsx',
  ]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      content.includes('monthlyListeners'),
      false,
      `${rel} must not contain monthlyListeners references`
    );
    assert.equal(
      content.toLowerCase().includes('oyentes mensuales'),
      false,
      `${rel} must not contain "Oyentes mensuales" copy`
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

function testPodcastAndMobileMediaSessionExpansion() {
  // 1. Audio podcast metadata upgrades http artwork on HTTPS origin and uses podcastTitle as album
  const audioPodcast = makeTrack('pod-ep-1', {
    sourceType: 'podcast',
    title: 'La Historia Secreta #42',
    artistName: '',
    podcastTitle: 'Black Mango Podcast',
    albumTitle: '',
    duration: 3600,
    artwork: 'http://cdn.podcast.example.com/show-cover.jpg',
  });

  const audioMeta = buildMediaMetadataPayload(
    audioPodcast,
    'https://vybe-music-player.ai.studio'
  );
  assert.ok(audioMeta);
  assert.equal(audioMeta.title, 'La Historia Secreta #42');
  assert.equal(audioMeta.artist, 'Black Mango Podcast');
  assert.equal(audioMeta.album, 'Black Mango Podcast');
  assert.equal(
    audioMeta.artwork[0]?.src,
    'https://cdn.podcast.example.com/show-cover.jpg',
    'HTTP podcast artwork should upgrade cleanly to HTTPS on secure origins'
  );

  // 2. Podcast capabilities for audio, RSS video, and YouTube iframe modes use 15s/30s jumps
  for (const mode of ['podcast-audio', 'podcast-video', 'podcast-youtube'] as const) {
    const caps = getMediaSessionCapabilities({
      track: audioPodcast,
      playbackMode: mode,
      duration: 3600,
    });
    assert.equal(caps.supportsPlayPause, true);
    assert.equal(caps.supportsPrevNext, true);
    assert.equal(caps.canSeek, true);
    assert.equal(caps.seekBackwardSec, 15);
    assert.equal(caps.seekForwardSec, 30);
    assert.equal(caps.effectiveDuration, 3600);
  }

  // 3. Local track missing file disables play/pause & seeking cleanly
  const brokenLocal = makeTrack('local-broken', {
    sourceType: 'local',
    audioUrl: undefined,
    videoUrl: undefined,
    isPlayable: false,
    mediaAvailable: false,
  });
  const brokenCaps = getMediaSessionCapabilities({
    track: brokenLocal,
    playbackMode: 'local',
    duration: 180,
  });
  assert.equal(brokenCaps.supportsPlayPause, false);
  assert.equal(brokenCaps.canSeek, false);

  // 4. Playback speed propagates cleanly into Media Session position state
  const podPos = computeValidPositionState({
    duration: 3600,
    currentTime: 912.5,
    isPlaying: true,
    playbackRate: 1.5,
  });
  assert.deepEqual(podPos, {
    duration: 3600,
    playbackRate: 1.5,
    position: 912.5,
  });

  // 5. Desktop non-touch context returns false from isMobileDeviceContext when viewport=false
  assert.equal(isMobileDeviceContext(false), false);
  assert.equal(isMobileDeviceContext(true), true);

  // 6. Hook and VybeContext wiring assertions
  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useMobileMediaSession.ts'),
    'utf8'
  );
  assert.ok(
    hookSrc.includes('syncActionHandlersNow();') &&
      hookSrc.includes('syncMetadataNow(true);\n        syncActionHandlersNow();'),
    'useMobileMediaSession must re-assert BOTH metadata and action handlers on delayed checkpoints to survive SDK/YouTube hijacks'
  );
  assert.ok(
    hookSrc.includes('playbackRate'),
    'useMobileMediaSession must accept and apply playbackRate'
  );

  const ctxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/VybeContext.tsx'),
    'utf8'
  );
  assert.ok(
    ctxSrc.includes("'podcast-youtube'") &&
      ctxSrc.includes("'podcast-video'") &&
      ctxSrc.includes("'podcast-audio'"),
    'VybeContext must distinguish podcast-audio, podcast-video, and podcast-youtube playback modes'
  );
  assert.ok(
    ctxSrc.includes("playbackRate: currentTrack?.sourceType === 'podcast' ? podcastPlaybackSpeed : 1"),
    'VybeContext must forward podcastPlaybackSpeed to useMobileMediaSession'
  );
}

function testMobileVoiceDiagnosticsAndPermissionsPolicy() {
  // 1. Safe Node fallback for environment diagnostics & actionable localized errors
  const nodeDiag = getVoiceEnvironmentDiagnostics();
  assert.equal(nodeDiag.blockingReason, 'unsupported');
  const blockedEs = buildBlockedVoiceError(
    {
      ...nodeDiag,
      isSecureContext: true,
      isEmbeddedIframe: true,
      microphonePolicyAllowed: false,
      blockingReason: 'iframe_policy_blocked',
    },
    'es'
  );
  assert.ok(blockedEs);
  assert.equal(blockedEs.code, 'MIC_POLICY_BLOCKED');
  assert.equal(blockedEs.state, 'unavailable');
  assert.ok(blockedEs.message.includes('vista integrada'));

  const blockedEn = buildBlockedVoiceError(
    {
      ...nodeDiag,
      isSecureContext: false,
      blockingReason: 'insecure_context',
    },
    'en'
  );
  assert.ok(blockedEn);
  assert.equal(blockedEn.code, 'MIC_POLICY_BLOCKED');
  assert.equal(blockedEn.state, 'unavailable');
  assert.ok(blockedEn.message.includes('HTTPS'));

  // 2. Server sets Permissions-Policy allowing self microphone & autoplay
  const serverSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server.ts'),
    'utf8'
  );
  assert.ok(
    serverSrc.includes("'Permissions-Policy'") &&
      serverSrc.includes('microphone=(self), autoplay=(self)'),
    'server.ts must emit Permissions-Policy microphone=(self), autoplay=(self)'
  );

  // 3. vyboVoice uses synchronous gesture-safe SpeechRecognition without fake amplitude pulses
  const voiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/vyboVoice.ts'),
    'utf8'
  );
  assert.ok(
    voiceSrc.includes('startBrowserSpeechRecognition();') &&
      voiceSrc.includes('attachDesktopPassiveRmsIfGranted();'),
    'vyboVoice must invoke SpeechRecognition.start() synchronously inside user gesture and only attach passive RMS on desktop'
  );
  assert.equal(
    voiceSrc.includes('callbacks.onAmplitude(0.55)') ||
      voiceSrc.includes('callbacks.onAmplitude(0.68)'),
    false,
    'vyboVoice must not emit fabricated 0.55/0.68 mobile amplitudes'
  );
  assert.ok(
    voiceSrc.includes('sr.continuous = !diag.isAndroid && !diag.isMobile && Boolean(handsFreeMode);'),
    'vyboVoice must disable unreliable continuous=true SpeechRecognition on Android/mobile'
  );
  assert.ok(
    voiceSrc.includes("'X-Requested-With': 'XMLHttpRequest'"),
    'vyboVoice API POSTs must include X-Requested-With for CSRF protection'
  );

  // 4. VyboCompanion & VyboOverlay expose real states, race guards, Retry button, and background cleanup
  const companionSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/vybo/VyboCompanion.tsx'),
    'utf8'
  );
  assert.ok(
    companionSrc.includes('listeningAttemptSeqRef') &&
      companionSrc.includes('endedDuringStartup') &&
      companionSrc.includes('updateSettingsRef'),
    'VyboCompanion must guard async voice startup races and avoid unstable vybe object deps in hands-free effect'
  );
  assert.ok(
    companionSrc.includes('visibilitychange') && companionSrc.includes('pagehide'),
    'VyboCompanion must stop active mic capture when tab/PWA enters background'
  );
  assert.ok(
    companionSrc.includes("setVoiceState('requesting_permission')"),
    'VyboCompanion must display requesting_permission instead of faking listening before mic startup'
  );

  const overlaySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/vybo/VyboOverlay.tsx'),
    'utf8'
  );
  assert.ok(
    overlaySrc.includes('data-testid="vybo-mic-retry-btn"') &&
      overlaySrc.includes('min-h-[44px]'),
    'VyboOverlay must render an explicit 44px touch-safe Retry control for recoverable mobile mic errors'
  );
}

function testLibraryDefaultOpensPlaylists() {
  const ctxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/VybeContext.tsx'),
    'utf8'
  );
  assert.ok(
    ctxSrc.includes("const [libraryTab, setLibraryTab] = useState<LibraryTabId>('playlists');"),
    'VybeContext must initialize libraryTab to playlists'
  );
  assert.ok(
    ctxSrc.includes("if (view === 'library') {") &&
      ctxSrc.includes("else if (activeView !== 'library') {\n            setLibraryTab('playlists');"),
    'Navigating to library from another main section must default libraryTab to playlists without resetting manual in-library tab switches'
  );

  const topBarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TopBar.tsx'),
    'utf8'
  );
  assert.equal(
    topBarSrc.includes("libraryTab: 'albums'"),
    false,
    'TopBar must not override Library navigation to albums'
  );

  const homeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/views/SpotifyHomeView.tsx'),
    'utf8'
  );
  assert.ok(
    homeSrc.includes("navigateTo('library', { libraryTab: 'history' })"),
    'SpotifyHomeView full history shortcut must preserve explicit history tab deep link'
  );
}

async function testAndroidTabletAndDeXMediaSessionNonGated() {
  // 1. Third-party podcast artwork includes same-origin /api/thumbnail fallback for Android SystemUI fetch resilience
  const podTrack = makeTrack('pod-ext-1', {
    sourceType: 'podcast',
    title: 'Tablet Episode',
    podcastTitle: 'Daily Tech Show',
    artwork: 'https://cdn.podcast-example.org/cover.jpg',
  });
  const podArtwork = buildMediaArtworkList(podTrack, 'https://vybe.example.app');
  assert.equal(podArtwork[0]?.src, 'https://cdn.podcast-example.org/cover.jpg');
  assert.equal(
    podArtwork.some((a) =>
      a.src.startsWith('https://vybe.example.app/api/thumbnail?url=https%3A%2F%2Fcdn.podcast-example.org')
    ),
    true,
    'External podcast artwork should expose same-origin /api/thumbnail fallback entry'
  );

  // 2. Hybrid pointer/touch tablets & DeX helper supports any-pointer: coarse
  const mediaSvcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/mediaSessionService.ts'),
    'utf8'
  );
  assert.ok(
    mediaSvcSrc.includes('(any-pointer: coarse)'),
    'isMobileDeviceContext should support (any-pointer: coarse) for tablets/DeX'
  );

  // 3. Hook no longer disables MediaSession on landscape tablets / Chrome Desktop site / DeX and never clears handlers mid-session
  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useMobileMediaSession.ts'),
    'utf8'
  );
  assert.ok(
    hookSrc.includes('const active = Boolean(enabled);'),
    'useMobileMediaSession must not gate metadata/handlers behind mobile-only viewport detection'
  );
  assert.equal(
    hookSrc.includes('const active = Boolean(enabled && isMobile'),
    false,
    'useMobileMediaSession must not gate activation on isMobile'
  );
  assert.ok(
    hookSrc.includes('// Clear handlers and metadata only when the hook unmounts completely') &&
      hookSrc.includes('navigator.mediaSession.metadata = null;') &&
      hookSrc.includes('}, []);'),
    'useMobileMediaSession must clear Media Session only on final unmount'
  );
  assert.ok(
    hookSrc.includes("document.addEventListener('playing', handleMediaElementFocus, true)"),
    'useMobileMediaSession must re-assert metadata immediately when an <audio>/<video> element begins playing'
  );
}

function makeSolidAndBadgeRgba(
  bg: [number, number, number],
  badge: [number, number, number] | null,
  badgeFraction = 0.1
): Uint8ClampedArray {
  const totalPixels = 64 * 64;
  const badgeCount = badge ? Math.round(totalPixels * badgeFraction) : 0;
  const buf = new Uint8ClampedArray(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const [r, g, b] = i < badgeCount && badge ? badge : bg;
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function rgbSat([r, g, b]: [number, number, number]): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

async function testPodcastColorExtractionAndImageProxySniffing() {
  // 1. Solid vivid yellow podcast cover -> bright warm yellow/amber palette, never gray obsidian
  const yellowPalette = extractPaletteFromRgbaPixels(
    makeSolidAndBadgeRgba([244, 200, 32], null)
  );
  assert.ok(yellowPalette);
  assert.ok(
    rgbSat(yellowPalette.primary) >= 0.45 && yellowPalette.primary[0] > yellowPalette.primary[2] + 60,
    `Expected vibrant warm yellow primary, got ${JSON.stringify(yellowPalette.primary)}`
  );

  // 2. White studio cover with 10% bright yellow badge -> MUST extract vivid yellow instead of obsidian
  const whiteWithYellowBadge = extractPaletteFromRgbaPixels(
    makeSolidAndBadgeRgba([248, 248, 246], [245, 198, 28], 0.1)
  );
  assert.ok(whiteWithYellowBadge);
  assert.ok(
    rgbSat(whiteWithYellowBadge.primary) >= 0.45 &&
      whiteWithYellowBadge.primary[0] > whiteWithYellowBadge.primary[2] + 60,
    `Expected white+yellow-badge podcast cover to preserve yellow theme, got ${JSON.stringify(
      whiteWithYellowBadge.primary
    )}`
  );

  // 3. Dark cover with 10% vivid red logo -> MUST extract rich red instead of neutral slate
  const darkWithRedBadge = extractPaletteFromRgbaPixels(
    makeSolidAndBadgeRgba([18, 18, 20], [228, 38, 42], 0.1)
  );
  assert.ok(darkWithRedBadge);
  assert.ok(
    rgbSat(darkWithRedBadge.primary) >= 0.45 &&
      darkWithRedBadge.primary[0] > darkWithRedBadge.primary[2] + 60,
    `Expected dark+red-badge podcast cover to preserve red theme, got ${JSON.stringify(
      darkWithRedBadge.primary
    )}`
  );

  // 4. Genuine monochrome black/gray/white cover stays neutral slate
  const monoPalette = extractPaletteFromRgbaPixels(
    makeSolidAndBadgeRgba([38, 40, 42], [220, 222, 224], 0.2)
  );
  assert.ok(monoPalette);
  assert.ok(
    rgbSat(monoPalette.primary) <= 0.15,
    `Expected true monochrome cover to stay neutral, got sat=${rgbSat(monoPalette.primary).toFixed(3)}`
  );

  // 5. Image proxy magic-byte MIME sniffer recognizes binary raster images and rejects SVG/HTML
  assert.equal(
    sniffImageMimeFromMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])),
    'image/jpeg'
  );
  assert.equal(
    sniffImageMimeFromMagicBytes(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ),
    'image/png'
  );
  assert.equal(
    sniffImageMimeFromMagicBytes(Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary')),
    'image/webp'
  );
  assert.equal(sniffImageMimeFromMagicBytes(Buffer.from('GIF89a\x01\x00')), 'image/gif');
  assert.equal(
    sniffImageMimeFromMagicBytes(Buffer.from('\x00\x00\x00\x1cftypavif', 'binary')),
    'image/avif'
  );
  assert.equal(
    sniffImageMimeFromMagicBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
    null
  );

  // 6. Security: image proxy continues rejecting private/HTTP URLs even with allowPublicHttps
  const ssrfRes = await fetchProxiedImage('http://127.0.0.1/secret.jpg', {
    allowPublicHttps: true,
  });
  assert.equal(ssrfRes.ok, false);

  // 7. VybeContext resolves podcast fallback covers from podcast library + video cache
  const ctxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/VybeContext.tsx'),
    'utf8'
  );
  assert.ok(
    ctxSrc.includes('podcastLibrary.followed.find') &&
      ctxSrc.includes('podcastVideoCache[currentTrack.id]?.sources'),
    'VybeContext must resolve fallback podcast show/video artwork for theme extraction'
  );
}

async function runAll() {
  testPlaylistSelectionWithEarlierUnplayableTracks();
  testDuplicateTrackOccurrencesInPlaylist();
  testSortedPlaylistSelectionAlignment();
  testContextMenuAndMobileDragGuardsInSource();
  testArtistFollowersOnlyAndLanguageFormatting();
  testMobileDrawerDarkerGlassScopedOnlyToMobileSidebar();
  testMediaSessionMetadataCapabilitiesAndArtworkSafety();
  testPodcastAndMobileMediaSessionExpansion();
  testMobileVoiceDiagnosticsAndPermissionsPolicy();
  testLibraryDefaultOpensPlaylists();
  await testAndroidTabletAndDeXMediaSessionNonGated();
  await testPodcastColorExtractionAndImageProxySniffing();
  console.log('ALL MOBILE TRACK SELECTION, LIBRARY DEFAULT, VOICE MIC, TABLET MEDIA SESSION & PODCAST THEME CHECKS PASSED');
}

void runAll();
