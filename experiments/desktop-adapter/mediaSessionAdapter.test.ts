import assert from 'node:assert/strict';
import test from 'node:test';
import { isSpotifySession, normalizeMediaSnapshot } from './mediaSessionAdapter.ts';

test('recognizes Spotify desktop app IDs, not browser IDs', () => {
  assert.equal(isSpotifySession('Spotify.exe'), true);
  assert.equal(isSpotifySession('SpotifyAB.SpotifyMusic_zpdnekdrzrea0'), true);
  assert.equal(isSpotifySession('Chrome'), false);
  assert.equal(isSpotifySession('com.example.spotifyclone'), false);
});

test('rejects other applications', () => {
  assert.equal(normalizeMediaSnapshot({ sourceAppId: 'chrome.exe', title: 'Song' }), null);
});

test('normalizes missing data without inventing Spotify identifiers', () => {
  const snapshot = normalizeMediaSnapshot({
    sourceAppId: 'Spotify.exe', title: ' Example ', artist: ' Artist ',
    playback: 'playing', durationMs: 200000, positionMs: 250000,
  }, 1000);
  assert.ok(snapshot);
  assert.equal(snapshot.title, 'Example');
  assert.equal(snapshot.artist, 'Artist');
  assert.equal(snapshot.positionMs, 200000);
  assert.equal(snapshot.observedAt, 1000);
});

test('rejects invalid time values and unknown playback states', () => {
  const snapshot = normalizeMediaSnapshot({
    sourceAppId: 'Spotify.exe', durationMs: -1, positionMs: Number.NaN,
    playback: 'unknown',
  });
  assert.ok(snapshot);
  assert.equal(snapshot.durationMs, null);
  assert.equal(snapshot.positionMs, null);
  assert.equal(snapshot.playback, 'unknown');
});
