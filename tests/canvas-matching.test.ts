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
