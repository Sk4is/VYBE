import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreCanvasCandidate, safeCanvasVideoUrl } from '../src/services/authorizedCanvasProvider';

const song = {
  trackId: '0123456789ABCDEFGHIJKL',
  isrc: 'USABC1234567',
  title: 'Red Roses',
  artist: 'Lil Skies',
  album: 'Life of a Dark Rose',
  durationMs: 242000,
};

test('exact ID matches the correct song', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    trackId: song.trackId, title: song.title, artist: song.artist }, song), 100);
});

test('ISRC matches the correct recording', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    isrc: song.isrc.toLowerCase(), title: song.title, artist: song.artist }, song), 95);
});

test('title and artist match case and punctuation insensitively', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    title: 'RED ROSES', artist: 'Lil-Skies', album: song.album }, song), 90);
});

test('rejects another artist and mismatched album', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    title: song.title, artist: 'Another Artist' }, song), -1);
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    title: song.title, artist: song.artist, album: 'Different Album' }, song), -1);
});

test('rejects a substantially different recording duration', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    title: song.title, artist: song.artist, durationMs: 210000 }, song), -1);
});

test('rejects contradictory metadata despite matching ID', () => {
  assert.equal(scoreCanvasCandidate({ videoUrl: 'https://example.com/a.mp4',
    trackId: song.trackId, title: 'Wrong Song', artist: song.artist }, song), -1);
});

test('rejects unsafe video URL schemes and invalid URLs', () => {
  assert.equal(safeCanvasVideoUrl('javascript:alert(1)'), null);
  assert.equal(safeCanvasVideoUrl('http://example.com/clip.mp4'), null);
  assert.equal(safeCanvasVideoUrl('data:video/mp4;base64,abc'), null);
  assert.equal(safeCanvasVideoUrl('not-a-url'), null);
  assert.equal(safeCanvasVideoUrl('https://cdn.example.com/clip.mp4'), 'https://cdn.example.com/clip.mp4');
});

import { parseAppleMusicVideoMatches } from '../src/services/appleMusicVideoDiscovery';

test('Apple Music discovery accepts only the requested ISRC and never exposes preview URLs', () => {
  const result = parseAppleMusicVideoMatches({ data: [
    { id: '123', attributes: { name: 'Song', artistName: 'Artist', isrc: 'USAAA1234567', url: 'https://music.apple.com/test', previews: [{ url: 'https://video.example/clip.m4v' }] } },
    { id: '456', attributes: { name: 'Other', artistName: 'Artist', isrc: 'USBBB1234567', previews: [] } },
  ] }, 'USAAA1234567');
  assert.equal(result.length, 1);
  assert.equal(result[0].hasPreview, true);
  assert.equal('videoUrl' in result[0], false);
});

test('exact Spotify ID or ISRC cannot override conflicting duration', () => {
  const query = { trackId: '0123456789012345678901', isrc: 'USAAA1234567', title: 'Song', artist: 'Artist', durationMs: 180000 };
  const candidate = { videoUrl: 'https://cdn.example.com/clip.mp4', trackId: query.trackId, isrc: query.isrc, title: query.title, artist: query.artist, durationMs: 240000 };
  assert.equal(scoreCanvasCandidate(candidate, query), -1);
});

import { extractCanvasUrls, lookupCanvasDownloader } from '../src/services/canvasDownloaderResearch';

test('Canvas Downloader parser accepts escaped and ordinary CDN links and deduplicates', () => {
  const url = 'https://canvaz.scdn.co/upload/artist/test/video/example.cnvs.mp4';
  const escaped = url.replaceAll('/', '\\/');
  assert.deepEqual(extractCanvasUrls('<video src="' + url + '"></video>' +
    '<script>"' + escaped + '"</script>'), [url]);
});

test('Canvas Downloader parser rejects unrelated or insecure MP4 links', () => {
  assert.deepEqual(extractCanvasUrls(
    'https://other.example.com/video.mp4 http://canvaz.scdn.co/video.mp4'), []);
});

test('Canvas Downloader lookup rejects invalid Spotify track IDs before network access', async () => {
  assert.equal(await lookupCanvasDownloader('sp-track-not-a-spotify-id'), null);
});

test('Canvas lookup sends the exact Spotify track ID and returns its unique MP4', async () => {
  const trackId = '6hxWB5a6jxTmi9etW4Iw62';
  const mp4 = 'https://canvaz.scdn.co/upload/licensor/test/video/girls.cnvs.mp4';
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    const request = new URL(String(input));
    assert.equal(request.hostname, 'www.canvasdownloader.com');
    assert.equal(request.pathname, '/canvas');
    assert.equal(request.searchParams.get('link'), 'https://open.spotify.com/track/' + trackId);
    assert.equal(init?.redirect, 'error');
    return new Response('<video src="' + mp4 + '"></video>', {
      status: 200, headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  };
  try {
    assert.equal(await lookupCanvasDownloader(trackId), mp4);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('Canvas lookup returns no video when source responds with two different MP4s', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    'https://canvaz.scdn.co/a.mp4 https://canvaz.scdn.co/b.mp4',
    { status: 200, headers: { 'content-type': 'text/html' } },
  );
  try {
    assert.equal(await lookupCanvasDownloader('4jJmDzh97ZHvZErGJHmQ6D'), null);
  } finally { globalThis.fetch = originalFetch; }
});

test('Canvas lookup falls back when the upstream response is unavailable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('Unavailable', { status: 503 });
  try {
    assert.equal(await lookupCanvasDownloader('4jJmDzh97ZHvZErGJHmQ6D'), null);
  } finally { globalThis.fetch = originalFetch; }
});

import { extractSpotifyTrackId } from '../src/services/authorizedCanvasProvider';

test('Spotify track identity accepts IDs, URIs and localized public URLs', () => {
  const id = '6hxWB5a6jxTmi9etW4Iw62';
  assert.equal(extractSpotifyTrackId(id), id);
  assert.equal(extractSpotifyTrackId('spotify:track:' + id), id);
  assert.equal(extractSpotifyTrackId('https://open.spotify.com/intl-es/track/' + id + '?si=test'), id);
  assert.equal(extractSpotifyTrackId('https://open.spotify.com/track/' + id), id);
});

test('Spotify track identity rejects internal IDs, album IDs and unrelated hosts', () => {
  const id = '6hxWB5a6jxTmi9etW4Iw62';
  assert.equal(extractSpotifyTrackId('sp-track-' + id), null);
  assert.equal(extractSpotifyTrackId('spotify:album:' + id), null);
  assert.equal(extractSpotifyTrackId('https://example.com/track/' + id), null);
  assert.equal(extractSpotifyTrackId('https://open.spotify.com/album/' + id), null);
});

test('rejects a different Spotify track ID even when song title and artist match', () => {
  const otherId = '1234567890123456789012';
  assert.equal(scoreCanvasCandidate({
    videoUrl: 'https://canvaz.scdn.co/other.mp4',
    trackId: otherId, title: song.title, artist: song.artist,
  }, song), -1);
});

test('rejects conflicting Spotify IDs even when ISRC matches', () => {
  assert.equal(scoreCanvasCandidate({
    videoUrl: 'https://canvaz.scdn.co/other.mp4',
    trackId: '1234567890123456789012', isrc: song.isrc,
    title: song.title, artist: song.artist,
  }, song), -1);
});

test('aborted Canvas lookup never returns a cached video', async () => {
  const { lookupAuthorizedCanvas } = await import('../src/services/authorizedCanvasProvider');
  const controller = new AbortController();
  controller.abort();
  const result = await lookupAuthorizedCanvas({
    trackId: '6hxWB5a6jxTmi9etW4Iw62',
    title: 'girls', artist: 'Lil Peep',
  }, controller.signal);
  assert.equal(result, null);
});

import { canvasBelongsToCurrentTrack } from '../src/services/authorizedCanvasProvider';

test('late Canvas response for previous song is rejected after a rapid track change', () => {
  const sober = '4jJmDzh97ZHvZErGJHmQ6D';
  const girls = '6hxWB5a6jxTmi9etW4Iw62';
  assert.equal(canvasBelongsToCurrentTrack(sober, girls), false);
  assert.equal(canvasBelongsToCurrentTrack(girls, girls), true);
  assert.equal(canvasBelongsToCurrentTrack(girls, null), false);
});

test('Canvas response identity normalizes Spotify URI and localized URL', () => {
  const girls = '6hxWB5a6jxTmi9etW4Iw62';
  assert.equal(canvasBelongsToCurrentTrack('spotify:track:' + girls,
    'https://open.spotify.com/intl-es/track/' + girls + '?si=test'), true);
  assert.equal(canvasBelongsToCurrentTrack('sp-track-' + girls, girls), false);
});
