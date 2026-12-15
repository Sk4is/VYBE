import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AudioBandLevels, Track } from '../src/types/music';
import {
  buildMediaArtworkList,
  buildMediaMetadataPayload,
  computeValidPositionState,
  getMediaSessionCapabilities,
} from '../src/services/mediaSessionService';
import {
  computeAmbientVisualDrive,
  computeVisualShaderTargets,
  createAudioTrackerState,
  resetAudioTrackerState,
  resolveAudioReactivityMode,
} from '../src/services/audioReactivityController';

function makeTrack(id: string, overrides: Partial<Track> = {}): Track {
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

function emptyBands(): AudioBandLevels {
  return {
    bass: 0,
    mid: 0,
    treble: 0,
    overall: 0,
    transient: 0,
    spectrum: new Array(24).fill(0),
    live: false,
  };
}

function testSpotifyMediaSessionMetadataAndFallbackArtwork() {
  const spotifyTrack = makeTrack('sp-trk-alpha', {
    title: 'Instant Crush',
    artistName: 'Daft Punk',
    featuredArtists: ['Julian Casablancas'],
    albumTitle: 'Random Access Memories',
    artwork: '',
    officialArtwork: null,
  });

  // Fallback to album artwork when track artwork is temporarily absent
  const payloadWithFallback = buildMediaMetadataPayload(
    spotifyTrack,
    'https://vybe.app',
    'https://i.scdn.co/image/ab67616d00001e02deadbeef0011223344556677'
  );
  assert.ok(payloadWithFallback);
  assert.equal(payloadWithFallback.title, 'Instant Crush');
  assert.equal(payloadWithFallback.artist, 'Daft Punk ft. Julian Casablancas');
  assert.equal(payloadWithFallback.album, 'Random Access Memories');
  assert.ok(
    payloadWithFallback.artwork.some(
      (a) =>
        a.sizes === '640x640' &&
        a.type === 'image/jpeg' &&
        a.src.includes('ab67616d0000b273deadbeef')
    ),
    'Fallback Spotify album artwork must expand cleanly to 640x640 JPEG'
  );

  // Non-ab67616d Spotify CDN hosts keep explicit JPEG type hint
  const cdnTrack = makeTrack('sp-trk-cdn', {
    artwork: 'https://image-cdn-ak.spotifycdn.com/image/ab67706c0000da8411223344',
  });
  const cdnArt = buildMediaArtworkList(cdnTrack, 'https://vybe.app');
  assert.equal(cdnArt[0]?.type, 'image/jpeg');

  // Generic site branding / logos are never accepted as song cover art
  const brandedTrack = makeTrack('sp-trk-bad-art', {
    artwork: '/vybe-logo.png',
    officialArtwork: '/favicon.ico',
  });
  assert.equal(
    buildMediaArtworkList(brandedTrack, 'https://vybe.app', '/pwa-512x512.png').length,
    0
  );
}

function testSpotifyMediaSessionCapabilitiesAndTransitions() {
  const spTrack = makeTrack('sp-trk-cap', { duration: 242, isPlayable: true });

  // 1. During async Spotify startup ('none'), play/pause and prev/next handlers MUST stay alive
  const transitionCaps = getMediaSessionCapabilities({
    track: spTrack,
    playbackMode: 'none',
    duration: 242,
  });
  assert.equal(transitionCaps.supportsPlayPause, true);
  assert.equal(transitionCaps.supportsPrevNext, true);
  assert.equal(transitionCaps.supportsPlay, true);
  assert.equal(transitionCaps.supportsPause, true);
  assert.equal(transitionCaps.canSeek, false);
  assert.equal(transitionCaps.effectiveDuration, 242);

  // 2. Unplayable Spotify track during 'none' disables play/pause
  const unplayableCaps = getMediaSessionCapabilities({
    track: makeTrack('sp-trk-locked', { isPlayable: false }),
    playbackMode: 'none',
    duration: 180,
  });
  assert.equal(unplayableCaps.supportsPlayPause, false);

  // 3. SDK / Connect disallows gate individual Media Session actions cleanly
  const restrictedCaps = getMediaSessionCapabilities({
    track: spTrack,
    playbackMode: 'connect',
    duration: 242,
    spotifyDisallows: {
      pausing: false,
      resuming: false,
      seeking: true,
      skippingNext: true,
      skippingPrev: false,
    },
  });
  assert.equal(restrictedCaps.canSeek, false);
  assert.equal(restrictedCaps.supportsNext, false);
  assert.equal(restrictedCaps.supportsPrev, true);
  assert.equal(restrictedCaps.supportsPrevNext, true);

  // 4. 30-second Preview holds back catalog duration until real preview length resolves
  const previewPending = getMediaSessionCapabilities({
    track: spTrack,
    playbackMode: 'preview',
    duration: 242,
  });
  assert.equal(previewPending.effectiveDuration, 0);
  assert.equal(previewPending.canSeek, false);

  const previewReady = getMediaSessionCapabilities({
    track: spTrack,
    playbackMode: 'preview',
    duration: 29.8,
  });
  assert.equal(previewReady.effectiveDuration, 29.8);
  assert.equal(previewReady.canSeek, true);

  // 5. Local MP3 remains completely preserved
  const localTrack = makeTrack('local-1', {
    sourceType: 'local',
    audioUrl: '/api/local-audio/file/demo.mp3',
    duration: 195,
  });
  const localCaps = getMediaSessionCapabilities({
    track: localTrack,
    playbackMode: 'local',
    duration: 195,
  });
  assert.equal(localCaps.supportsPlayPause, true);
  assert.equal(localCaps.supportsPrevNext, true);
  assert.equal(localCaps.canSeek, true);
  assert.equal(localCaps.effectiveDuration, 195);

  const pos = computeValidPositionState({
    duration: localCaps.effectiveDuration,
    currentTime: 42.5,
    isPlaying: true,
  });
  assert.deepEqual(pos, { duration: 195, playbackRate: 1, position: 42.5 });
}

function testProviderAwareVisualReactivityController() {
  // 1. Mode resolution cleanly separates local real-audio, verified-rhythmic, and ambient-fallback
  assert.equal(
    resolveAudioReactivityMode({
      sourceType: 'local',
      bands: { live: true },
    }),
    'real-audio'
  );
  assert.equal(
    resolveAudioReactivityMode({
      sourceType: 'spotify',
      bands: { live: false },
    }),
    'ambient-fallback'
  );
  assert.equal(
    resolveAudioReactivityMode({
      sourceType: 'spotify',
      bands: { live: false },
      verifiedRhythmic: {
        verified: true,
        sourceLabel: 'authorized-test',
        energy: 0.65,
        pulseEnvelope: 0.72,
        beatConfidence: 0.9,
      },
    }),
    'verified-rhythmic'
  );

  // 2. Spotify playback uses Mode C ('ambient-fallback'): NEVER fakes bass/mid/treble
  const t1 = computeVisualShaderTargets({
    sourceType: 'spotify',
    bands: emptyBands(),
    posSec: 4.2,
    seedNorm: 0.37,
    isPlaying: true,
    motionEnabled: true,
    isLyricsOnly: false,
  });
  const t2 = computeVisualShaderTargets({
    sourceType: 'spotify',
    bands: emptyBands(),
    posSec: 8.6,
    seedNorm: 0.37,
    isPlaying: true,
    motionEnabled: true,
    isLyricsOnly: false,
  });
  const tPaused = computeVisualShaderTargets({
    sourceType: 'spotify',
    bands: emptyBands(),
    posSec: 8.6,
    seedNorm: 0.37,
    isPlaying: false,
    motionEnabled: true,
    isLyricsOnly: false,
  });

  assert.equal(t1.mode, 'ambient-fallback');
  assert.equal(t1.targetBass, 0);
  assert.equal(t1.targetMid, 0);
  assert.equal(t1.targetTreble, 0);
  assert.ok(t1.targetAmbientWave > 0 && t1.targetAmbientDepth > 0 && t1.targetAmbientEdge > 0);
  assert.notEqual(
    t1.targetAmbientWave,
    t2.targetAmbientWave,
    'Ambient wave modulation must evolve continuously across Spotify playback time'
  );
  assert.ok(t1.targetEnergy > tPaused.targetEnergy);
  assert.equal(tPaused.targetAmbientWave, 0);
  assert.equal(tPaused.targetAmbientEdge, 0);

  // 3. Reduced motion cleanly suppresses ambient motion
  const driveReduced = computeAmbientVisualDrive({
    posSec: 12,
    seedNorm: 0.5,
    isPlaying: true,
    motionEnabled: false,
  });
  assert.equal(driveReduced.activePlayback, false);
  assert.equal(driveReduced.waveUndulation, 0);

  // 4. Local MP3 with live Web Audio AnalyserNode passes genuine bass/mid/treble through Mode A
  const liveLocalTargets = computeVisualShaderTargets({
    sourceType: 'local',
    bands: {
      bass: 0.8,
      mid: 0.5,
      treble: 0.4,
      overall: 0.65,
      transient: 0.35,
      spectrum: new Array(24).fill(0.5),
      live: true,
    },
    posSec: 12,
    seedNorm: 0.2,
    isPlaying: true,
    motionEnabled: true,
  });
  assert.equal(liveLocalTargets.mode, 'real-audio');
  assert.ok(liveLocalTargets.targetBass > 0.7);
  assert.equal(liveLocalTargets.targetMid, 0.5);
  assert.equal(liveLocalTargets.targetTreble, 0.4);
}

function testAudioTrackerResetAcrossSourceSwitching() {
  const tr = createAudioTrackerState();
  tr.lastTrackId = 'local-track-a';
  tr.peakBass = 0.92;
  tr.peakMid = 0.85;
  tr.peakTreble = 0.77;
  tr.movingEnergy = 0.68;
  tr.transient = 0.44;
  tr.lastReadPerfMs = 12345;
  tr.spectrum[0] = 0.8;
  tr.spectrum[12] = 0.6;

  // Simulate switching from Local MP3 -> Spotify -> back to same Local MP3
  resetAudioTrackerState(tr, '');
  assert.equal(tr.lastTrackId, '');
  assert.equal(tr.transient, 0);
  assert.equal(tr.lastReadPerfMs, 0);
  assert.ok(tr.spectrum.every((v) => v === 0));
  assert.equal(tr.peakBass, 0.2);

  resetAudioTrackerState(tr, 'local-track-a');
  assert.equal(tr.lastTrackId, 'local-track-a');
  assert.equal(tr.peakBass, 0.2);
}

function testSourceWiringAndNoUnsupportedSpotifyEndpoints() {
  const root = process.cwd();
  const spotifyProviderSrc = fs.readFileSync(
    path.join(root, 'src/services/spotifyProvider.ts'),
    'utf8'
  );
  const serverSrc = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
  for (const [name, content] of [
    ['spotifyProvider.ts', spotifyProviderSrc],
    ['server.ts', serverSrc],
  ]) {
    assert.equal(
      /\/v1\/audio-analysis|\/v1\/audio-features/i.test(content),
      false,
      `${name} must NOT call deprecated/403 Spotify audio-analysis or audio-features endpoints`
    );
  }

  const hookSrc = fs.readFileSync(
    path.join(root, 'src/hooks/useMobileMediaSession.ts'),
    'utf8'
  );
  assert.ok(
    hookSrc.includes('sdk\\.scdn\\.co') && hookSrc.includes('MutationObserver'),
    'useMobileMediaSession must observe late Spotify SDK cross-origin iframe insertion cleanly'
  );
  assert.equal(
    /new Audio\(|createElement\(['"]audio['"]\)/i.test(hookSrc),
    false,
    'useMobileMediaSession must NOT inject fake silent looping <audio> streams'
  );

  const ctxSrc = fs.readFileSync(path.join(root, 'src/context/VybeContext.tsx'), 'utf8');
  assert.ok(
    ctxSrc.includes('connectedMediaElementsRef') &&
      ctxSrc.includes('resetAudioTrackerState') &&
      ctxSrc.includes('fallbackArtwork: currentAlbum?.artwork || null') &&
      ctxSrc.includes('spotifyDisallows:'),
    'VybeContext must wire WeakSet audio element guard, tracker reset, fallbackArtwork, and spotifyDisallows'
  );

  const canvasSrc = fs.readFileSync(
    path.join(root, 'src/components/ImmersiveMusicCanvas.tsx'),
    'utf8'
  );
  assert.ok(
    canvasSrc.includes('computeVisualShaderTargets') &&
      canvasSrc.includes('u_ambientWave') &&
      canvasSrc.includes('u_ambientDepth') &&
      canvasSrc.includes('u_ambientEdge') &&
      canvasSrc.includes('isMobileNowPlayingOpen'),
    'ImmersiveMusicCanvas must drive ambient fallback uniforms and pause underlying loop when MobileNowPlaying covers stage'
  );

  const mobileNpSrc = fs.readFileSync(
    path.join(root, 'src/components/MobileNowPlaying.tsx'),
    'utf8'
  );
  assert.ok(
    mobileNpSrc.includes('<ImmersiveMusicCanvas') &&
      mobileNpSrc.includes('embedded'),
    'MobileNowPlaying must mount embedded ImmersiveMusicCanvas so Android phones/tablets react dynamically'
  );
}

function runAll() {
  testSpotifyMediaSessionMetadataAndFallbackArtwork();
  testSpotifyMediaSessionCapabilitiesAndTransitions();
  testProviderAwareVisualReactivityController();
  testAudioTrackerResetAcrossSourceSwitching();
  testSourceWiringAndNoUnsupportedSpotifyEndpoints();
  console.log('ALL SPOTIFY ANDROID MEDIA SESSION & PROVIDER-AWARE REACTIVITY CHECKS PASSED');
}

runAll();
