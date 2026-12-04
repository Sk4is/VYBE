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
