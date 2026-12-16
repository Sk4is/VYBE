import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Track } from '../src/types/music';
import {
  DEFAULT_VYBE_PAGE_TITLE,
  MEDIA_SESSION_ARTWORK_SIZES,
  buildMediaArtworkList,
  buildMediaMetadataPayload,
  buildNormalizedPlaybackMetadata,
  computeValidPositionState,
  formatDocumentTitle,
  getMediaSessionCapabilities,
  mergeGeneratedArtworkEntries,
  shouldPreferGeneratedArtworkFirst,
} from '../src/services/mediaSessionService';

function makeTrack(id: string, overrides: Partial<Track> = {}): Track {
  return {
    id,
    sourceType: overrides.sourceType ?? 'spotify',
    spotifyId: overrides.spotifyId ?? id.replace(/^sp-trk-/, ''),
    spotifyUri:
      overrides.spotifyUri ?? `spotify:track:${id.replace(/^sp-trk-/, '')}`,
    isPlayable: overrides.isPlayable ?? true,
    title: overrides.title ?? `Track ${id}`,
    artistId: overrides.artistId ?? 'art-1',
    artistName: overrides.artistName ?? 'Artist',
    albumId: overrides.albumId ?? 'alb-1',
    albumTitle: overrides.albumTitle ?? '',
    trackNumber: overrides.trackNumber ?? 1,
    duration: overrides.duration ?? 200,
    artwork: overrides.artwork ?? '',
    officialArtwork: overrides.officialArtwork ?? null,
    genre: overrides.genre ?? 'Pop',
    sourceLabel: overrides.sourceLabel ?? 'Spotify',
    lyrics: overrides.lyrics ?? null,
    ...overrides,
  };
}

// 1. Primary Acceptance Criteria: "I'm Gonna Be" — Post Malone — Hollywood's Bleeding
{
  const postMaloneTrack = makeTrack('sp-trk-1ckLp8lCl8LipXI0ypX72m', {
    title: "I'm Gonna Be",
    artistName: 'Post Malone',
    artists: [{ id: 'sp-art-post', spotifyId: '246dkjvS1zLTtiykXe5h60', name: 'Post Malone' }],
    albumTitle: "Hollywood's Bleeding",
    duration: 200,
    artwork: 'https://i.scdn.co/image/ab67616d00001e029478c87599550dd73bfa7e02',
  });

  const docTitle = formatDocumentTitle({
    enabled: true,
    track: postMaloneTrack,
  });
  assert.equal(docTitle, "I'm Gonna Be — Post Malone | VYBE");

  const meta = buildMediaMetadataPayload(postMaloneTrack, 'https://vybe.app');
  assert.ok(meta);
  assert.equal(meta.title, "I'm Gonna Be");
  assert.equal(meta.artist, 'Post Malone');
  assert.equal(meta.album, "Hollywood's Bleeding");
  assert.ok(meta.artwork.length >= 3);
  assert.equal(meta.artwork[0]?.sizes, '640x640');
  assert.equal(meta.artwork[0]?.type, 'image/jpeg');

  const normalizedPlaying = buildNormalizedPlaybackMetadata({
    enabled: true,
    track: postMaloneTrack,
    playbackMode: 'sdk',
    isPlaying: true,
    duration: 200,
    origin: 'https://vybe.app',
  });
  assert.equal(normalizedPlaying.title, "I'm Gonna Be");
  assert.equal(normalizedPlaying.artist, 'Post Malone');
  assert.equal(normalizedPlaying.album, "Hollywood's Bleeding");
  assert.equal(normalizedPlaying.provider, 'spotify');
  assert.equal(normalizedPlaying.playbackStatus, 'playing');
  assert.equal(normalizedPlaying.duration, 200);

  // When paused, song metadata & document.title remain intact while status switches to paused
  const normalizedPaused = buildNormalizedPlaybackMetadata({
    enabled: true,
    track: postMaloneTrack,
    playbackMode: 'sdk',
    isPlaying: false,
    duration: 200,
    origin: 'https://vybe.app',
  });
  assert.equal(normalizedPaused.title, "I'm Gonna Be");
  assert.equal(normalizedPaused.playbackStatus, 'paused');
  assert.equal(
    formatDocumentTitle({ enabled: true, track: postMaloneTrack }),
    "I'm Gonna Be — Post Malone | VYBE"
  );
}

// 2. Switching tracks / automatic playlist progression updates immediately without stale values
{
  const nextTrack = makeTrack('sp-trk-next', {
    title: 'Blinding Lights',
    artistName: 'The Weeknd',
    albumTitle: 'After Hours',
    duration: 200,
    artwork: 'https://i.scdn.co/image/ab67616d00001e028863bc11d2aa12b54f5aeb36',
  });
  assert.equal(
    formatDocumentTitle({ enabled: true, track: nextTrack }),
    'Blinding Lights — The Weeknd | VYBE'
  );
  const meta = buildMediaMetadataPayload(nextTrack, 'https://vybe.app');
  assert.equal(meta?.title, 'Blinding Lights');
  assert.equal(meta?.artist, 'The Weeknd');
  assert.equal(meta?.album, 'After Hours');
}

// 3. Clearing track / signed-out state restores default static page title
{
  assert.equal(
    formatDocumentTitle({ enabled: true, track: null }),
    DEFAULT_VYBE_PAGE_TITLE
  );
  assert.equal(
    formatDocumentTitle({
      enabled: false,
      track: makeTrack('sp-1', { title: 'Song', artistName: 'Artist Name' }),
    }),
    DEFAULT_VYBE_PAGE_TITLE
  );

  // Unavailable fallback track never leaks "Spotify Track — Unavailable | VYBE"
  const placeholderTrack = makeTrack('sp-trk-missing', {
    isPlayable: false,
    title: 'Spotify Track',
    artistName: 'Unavailable',
    albumTitle: '',
    duration: 0,
    artwork: '',
  });
  assert.equal(buildMediaMetadataPayload(placeholderTrack), null);
  assert.equal(
    formatDocumentTitle({ enabled: true, track: placeholderTrack }),
    DEFAULT_VYBE_PAGE_TITLE
  );
}

// 4. Local MP3s, embedded data URLs, and accurate artwork MIME detection (never assuming JPEG)
{
  const localPngTrack = makeTrack('local-trk-png', {
    sourceType: 'local',
    title: 'Midnight Tape',
    artistName: 'Neon Archive',
    albumTitle: 'B2 Vault',
    audioUrl: '/api/local-tracks/local-trk-png/stream',
    artwork: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    duration: 184,
  });
  const localArt = buildMediaArtworkList(localPngTrack, 'https://vybe.app');
  assert.equal(localArt.length, 1);
  assert.equal(localArt[0]?.type, 'image/png');
  assert.equal(localArt[0]?.sizes, undefined);

  const localExtensionlessArtTrack = makeTrack('local-trk-b2', {
    sourceType: 'local',
    title: 'B2 Stream Track',
    artistName: 'Studio Author',
    audioUrl: '/api/local-tracks/local-trk-b2/stream',
    artwork: '/api/local-tracks/local-trk-b2/artwork',
    duration: 215,
  });
  const b2Art = buildMediaArtworkList(
    localExtensionlessArtTrack,
    'https://vybe.app'
  );
  assert.equal(
    b2Art[0]?.src,
    'https://vybe.app/api/local-tracks/local-trk-b2/artwork'
  );
  assert.equal(
    b2Art[0]?.type,
    undefined,
    'Extensionless local artwork URL must not assume image/jpeg'
  );
  assert.equal(
    b2Art[0]?.sizes,
    undefined,
    'Extensionless local artwork URL must not fabricate 512x512 resolution'
  );
  assert.equal(
    formatDocumentTitle({ enabled: true, track: localExtensionlessArtTrack }),
    'B2 Stream Track — Studio Author | VYBE'
  );
}

// 5. Podcast Audio, Podcast Video, and Podcast YouTube normalized providers & manual edits
{
  const ytPodcast = makeTrack('pod-yt-1', {
    sourceType: 'podcast',
    mediaKind: 'podcast',
    title: 'Episode 100',
    artistName: '',
    podcastTitle: 'Tech Horizon',
    artwork: 'https://cdn.example.org/cover.webp',
    duration: 2400,
  });
  const normYt = buildNormalizedPlaybackMetadata({
    enabled: true,
    track: ytPodcast,
    playbackMode: 'podcast-youtube',
    isPlaying: true,
    duration: 2400,
    origin: 'https://vybe.app',
  });
  assert.equal(normYt.provider, 'youtube');
  assert.equal(normYt.artist, 'Tech Horizon');
  assert.equal(normYt.album, 'Tech Horizon');
  assert.equal(normYt.artwork[0]?.type, 'image/webp');
  assert.equal(
    formatDocumentTitle({ enabled: true, track: ytPodcast }),
    'Episode 100 — Tech Horizon | VYBE'
  );

  // Manual metadata override takes precedence over stale artists array
  const manuallyEdited = makeTrack('sp-trk-edit', {
    title: 'Edited Song Title',
    artistName: 'Corrected Artist',
    artists: [
      { id: '1', spotifyId: '1', name: 'Old Artist One' },
      { id: '2', spotifyId: '2', name: 'Old Artist Two' },
    ],
    metadataStatus: 'manual',
    albumTitle: 'Corrected Album',
  });
  const editedMeta = buildMediaMetadataPayload(manuallyEdited);
  assert.equal(editedMeta?.artist, 'Corrected Artist');
  assert.equal(
    formatDocumentTitle({ enabled: true, track: manuallyEdited }),
    'Edited Song Title — Corrected Artist | VYBE'
  );
}

// 6. Position validation strictly prevents invalid / negative / overflowing values
{
  assert.equal(computeValidPositionState({ duration: 0, currentTime: 10 }), null);
  assert.equal(computeValidPositionState({ duration: -5, currentTime: 1 }), null);
  assert.equal(
    computeValidPositionState({ duration: Number.POSITIVE_INFINITY, currentTime: 1 }),
    null
  );
  assert.deepEqual(
    computeValidPositionState({ duration: 120, currentTime: -10, playbackRate: 1 }),
    { duration: 120, playbackRate: 1, position: 0 }
  );
  assert.deepEqual(
    computeValidPositionState({ duration: 120, currentTime: 180, playbackRate: 1.5 }),
    { duration: 120, playbackRate: 1.5, position: 120 }
  );

  const previewUnloaded = getMediaSessionCapabilities({
    track: makeTrack('sp-prev', { duration: 210 }),
    playbackMode: 'preview',
    duration: 210,
  });
  assert.equal(previewUnloaded.effectiveDuration, 0);
  assert.equal(previewUnloaded.canSeek, false);
}

// 7. Single authoritative document.title manager & clean hook/context wiring
{
  const root = process.cwd();
  const hookSrc = fs.readFileSync(
    path.join(root, 'src/hooks/useMobileMediaSession.ts'),
    'utf8'
  );
  assert.ok(hookSrc.includes('formatDocumentTitle'));
  assert.ok(hookSrc.includes('document.title = nextTitle'));
  assert.ok(hookSrc.includes('document.title = DEFAULT_VYBE_PAGE_TITLE'));
  assert.ok(hookSrc.includes('lastActionSignatureRef'));
  assert.equal(
    /new Audio\(|createElement\(['"]audio['"]\)/i.test(hookSrc),
    false
  );

  const ctxSrc = fs.readFileSync(
    path.join(root, 'src/context/VybeContext.tsx'),
    'utf8'
  );
  assert.equal(
    ctxSrc.includes('document.title'),
    false,
    'VybeContext must not compete directly with useMobileMediaSession for document.title'
  );
}

// 8. Multi-resolution artwork support (96x96 .. 512x512), accurate dimensions, and zero logo fallback
{
  assert.deepEqual([...MEDIA_SESSION_ARTWORK_SIZES], [96, 128, 192, 256, 512]);

  const generatedVariants = [512, 256, 192, 128, 96].map((size) => ({
    src: `data:image/jpeg;base64,MOCK_${size}`,
    sizes: `${size}x${size}`,
    type: 'image/jpeg',
  }));

  // Spotify CDN keeps 640x640 direct entry first and appends generated 512..96 variants
  const spotifyTrack = makeTrack('sp-art-test', {
    title: 'Circles',
    artistName: 'Post Malone',
    albumTitle: "Hollywood's Bleeding",
    artwork: 'https://i.scdn.co/image/ab67616d00001e029478c87599550dd73bfa7e02',
  });
  const spotifyBase = buildMediaArtworkList(spotifyTrack, 'https://vybe.app');
  assert.equal(shouldPreferGeneratedArtworkFirst(spotifyBase, 'https://vybe.app'), false);
  const spotifyMerged = mergeGeneratedArtworkEntries(
    spotifyBase,
    [...generatedVariants, { src: spotifyBase[0]!.src, sizes: '640x640', type: 'image/jpeg' }],
    false
  );
  assert.equal(spotifyMerged[0]?.sizes, '640x640');
  for (const s of MEDIA_SESSION_ARTWORK_SIZES) {
    assert.ok(
      spotifyMerged.some((e) => e.sizes === `${s}x${s}` && e.type === 'image/jpeg'),
      `Missing ${s}x${s} variant in merged Spotify artwork`
    );
  }
  assert.equal(
    new Set(spotifyMerged.map((e) => e.src)).size,
    spotifyMerged.length,
    'Merged artwork entries must deduplicate by src'
  );

  // Authenticated private local artwork prefers self-contained generated variants first
  const localTrack = makeTrack('local-art-test', {
    sourceType: 'local',
    title: 'Private Demo',
    artistName: 'User',
    artwork: '/api/local-tracks/local-art-test/artwork',
  });
  const localBase = buildMediaArtworkList(localTrack, 'https://vybe.app');
  assert.equal(shouldPreferGeneratedArtworkFirst(localBase, 'https://vybe.app'), true);
  const localMerged = mergeGeneratedArtworkEntries(localBase, generatedVariants, true);
  assert.equal(localMerged[0]?.sizes, '512x512');
  assert.equal(localMerged[0]?.type, 'image/jpeg');
  assert.ok(localMerged[0]?.src.startsWith('data:image/jpeg'));

  // Podcast thumbnail proxy fallback does NOT misdeclare sizes, and prefers generated variants first
  const podcastTrack = makeTrack('pod-art-test', {
    sourceType: 'podcast',
    mediaKind: 'podcast',
    title: 'Ep 1',
    podcastTitle: 'Show',
    artwork: 'https://feeds.podcast.example/cover-image',
  });
  const podBase = buildMediaArtworkList(podcastTrack, 'https://vybe.app');
  const proxyEntry = podBase.find((e) => e.src.includes('/api/thumbnail?url='));
  assert.ok(proxyEntry);
  assert.equal(
    proxyEntry.sizes,
    undefined,
    'Podcast /api/thumbnail proxy entry must not hardcode unverified 512x512 sizes'
  );
  assert.equal(shouldPreferGeneratedArtworkFirst(podBase, 'https://vybe.app'), true);

  // Site logos, favicons, PWA icons, and missing artwork never enter MediaMetadata.artwork
  for (const iconPath of [
    '',
    '/vybe-logo.png',
    'https://vybe.app/favicon.ico',
    '/pwa-512x512.png',
    '/apple-touch-icon.png',
  ]) {
    const t = makeTrack('no-logo-art', {
      title: 'Valid Song',
      artistName: 'Valid Artist',
      artwork: iconPath,
    });
    assert.deepEqual(
      buildMediaArtworkList(t, 'https://vybe.app', iconPath),
      [],
      `Generic site icon or empty string (${iconPath}) must never become track artwork`
    );
  }

  // Hook wires async variant resolution with stale-track cancellation and synchronous reset
  const hookSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/hooks/useMobileMediaSession.ts'),
    'utf8'
  );
  assert.ok(hookSrc.includes('generateSizedArtworkVariants'));
  assert.ok(hookSrc.includes('mergeGeneratedArtworkEntries'));
  assert.ok(hookSrc.includes('shouldPreferGeneratedArtworkFirst'));
  assert.ok(hookSrc.includes('resolvedArtworkRef'));
  assert.ok(hookSrc.includes('artworkRequestSeqRef'));
  assert.ok(hookSrc.includes('new AbortController()'));
  assert.ok(hookSrc.includes('controller.abort()'));
}

console.log('verify-dynamic-media-metadata: ALL CHECKS PASSED');
