import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computePlaybackCapsuleLayoutPlan } from '../src/utils/playbackBarLayout';
import {
  normalizePlaylistSearchText,
  matchesPlaylistTrackSearch,
  sortPlaylistEntries,
} from '../src/utils/playlistSort';
import { Track } from '../src/types/music';

function testResponsivePlaybackBar() {
  const baseInput = {
    language: 'en' as const,
    spacing: 'balanced' as const,
    density: 'expanded' as const,
    hasCurrentTrack: true,
    spotifyAuthenticated: true,
    previewMode: false,
    hasActiveConnectDeviceBadge: false,
  };

  // Portrait desktop monitors (1080px, 900px, 768px) & narrow windows >= 540px keep Shuffle & Repeat directly visible
  for (const capsuleWidth of [1080, 900, 768, 600, 540]) {
    const plan = computePlaybackCapsuleLayoutPlan({
      ...baseInput,
      capsuleWidth,
    });
    assert.equal(
      plan.showFullTransport,
      true,
      `Expected Shuffle & Repeat directly visible at capsuleWidth=${capsuleWidth}, got mode=${plan.mode}`
    );
  }
  // Compact density keeps Shuffle & Repeat directly visible down to 520px
  assert.equal(
    computePlaybackCapsuleLayoutPlan({
      ...baseInput,
      density: 'compact',
      capsuleWidth: 520,
    }).showFullTransport,
    true
  );

  // Ultra-narrow window (400px) moves Shuffle/Repeat cleanly to overflow while preserving center transport
  const ultraNarrow = computePlaybackCapsuleLayoutPlan({
    ...baseInput,
    capsuleWidth: 400,
  });
  assert.equal(ultraNarrow.mode, 'compact');
  assert.equal(ultraNarrow.showFullTransport, false);

  // Wide desktop monitor (1440px+) preserves 3-zone wide-centered layout
  const wide = computePlaybackCapsuleLayoutPlan({
    ...baseInput,
    capsuleWidth: 1440,
  });
  assert.equal(wide.mode, 'wide-centered');
  assert.equal(wide.showFullTransport, true);
  assert.equal(wide.showInlineModes, true);
}

function makeTrack(
  overrides: Partial<Track> & Pick<Track, 'id' | 'title' | 'artistName' | 'albumTitle' | 'duration'>
): Track {
  return {
    sourceType: 'spotify',
    artistId: `artist-${overrides.id}`,
    albumId: `album-${overrides.id}`,
    trackNumber: 1,
    artwork: '',
    genre: 'Rock',
    sourceLabel: 'Spotify',
    lyrics: null,
    ...overrides,
  };
}

function testPlaylistSearchAndSorting() {
  const tracks: Track[] = [
    makeTrack({
      id: 't1',
      title: 'Canción Nocturna',
      artistName: 'Café Tacvba',
      albumTitle: 'Ré',
      duration: 215,
      addedAt: '2026-01-05T10:00:00Z',
      releaseDate: '1994-07-22',
    }),
    makeTrack({
      id: 't2',
      title: 'Aurora Boreal',
      artistName: 'Árbol',
      albumTitle: 'Guau!',
      duration: 180,
      addedAt: '2026-03-01T10:00:00Z',
      releaseDate: '2004-10-01',
    }),
    makeTrack({
      id: 't3',
      title: 'Zafiro',
      artistName: 'Babasónicos',
      albumTitle: 'Jessico',
      duration: 260,
      addedAt: '2025-12-10T10:00:00Z',
      releaseDate: '2001-07-25',
    }),
  ];
  const originalSnapshot = tracks.map((t) => t.id);

  // Accent- and case-insensitive search across title, artist, album
  assert.equal(normalizePlaylistSearchText('  CAFÉ  '), 'cafe');
  assert.equal(matchesPlaylistTrackSearch(tracks[0], normalizePlaylistSearchText('cancion')), true);
  assert.equal(matchesPlaylistTrackSearch(tracks[0], normalizePlaylistSearchText('tacvba')), true);
  assert.equal(matchesPlaylistTrackSearch(tracks[0], normalizePlaylistSearchText('re')), true);
  assert.equal(matchesPlaylistTrackSearch(tracks[1], normalizePlaylistSearchText('arbol')), true);
  assert.equal(matchesPlaylistTrackSearch(tracks[2], normalizePlaylistSearchText('nonexistent')), false);

  // Sorting modes without mutating input array
  const byArtistAsc = sortPlaylistEntries(tracks, { field: 'artist', direction: 'asc' });
  assert.deepEqual(
    byArtistAsc.map((e) => e.track.id),
    ['t2', 't3', 't1']
  );

  const byArtistDesc = sortPlaylistEntries(tracks, { field: 'artist', direction: 'desc' });
  assert.deepEqual(
    byArtistDesc.map((e) => e.track.id),
    ['t1', 't3', 't2']
  );

  const byTitleAsc = sortPlaylistEntries(tracks, { field: 'title', direction: 'asc' });
  assert.deepEqual(
    byTitleAsc.map((e) => e.track.id),
    ['t2', 't1', 't3']
  );

  const byTitleDesc = sortPlaylistEntries(tracks, { field: 'title', direction: 'desc' });
  assert.deepEqual(
    byTitleDesc.map((e) => e.track.id),
    ['t3', 't1', 't2']
  );

  const byAlbumAsc = sortPlaylistEntries(tracks, { field: 'album', direction: 'asc' });
  assert.deepEqual(
    byAlbumAsc.map((e) => e.track.id),
    ['t2', 't3', 't1']
  );

  const byAddedRecent = sortPlaylistEntries(tracks, { field: 'addedAt', direction: 'desc' });
  assert.deepEqual(
    byAddedRecent.map((e) => e.track.id),
    ['t2', 't1', 't3']
  );

  const byAddedOldest = sortPlaylistEntries(tracks, { field: 'addedAt', direction: 'asc' });
  assert.deepEqual(
    byAddedOldest.map((e) => e.track.id),
    ['t3', 't1', 't2']
  );

  const byDurationAsc = sortPlaylistEntries(tracks, { field: 'duration', direction: 'asc' });
  assert.deepEqual(
    byDurationAsc.map((e) => e.track.id),
    ['t2', 't1', 't3']
  );

  const byReleaseDesc = sortPlaylistEntries(tracks, { field: 'releaseDate', direction: 'desc' });
  assert.deepEqual(
    byReleaseDesc.map((e) => e.track.id),
    ['t2', 't3', 't1']
  );

  // Confirm input array was never mutated
  assert.deepEqual(
    tracks.map((t) => t.id),
    originalSnapshot
  );
}

function testStructuralContracts() {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  const replayView = read('src/components/views/ReplayView.tsx');
  assert.equal(
    replayView.includes('topGenresTitle'),
    false,
    'ReplayView must not render the deleted Top Genres card'
  );
  assert.equal(
    replayView.includes('overflow-x-auto'),
    false,
    'ReplayView heatmap must not introduce a horizontal scrollbar'
  );
  assert.ok(
    replayView.includes('items-start'),
    'ReplayView weekday/heatmap grid must align cards with items-start'
  );

  const appTsx = read('src/App.tsx');
  assert.ok(
    appTsx.includes('<MobileShareSheet'),
    'App.tsx must mount the responsive global MobileShareSheet modal'
  );

  const serverTs = read('server.ts');
  assert.ok(
    serverTs.includes('attachPlaybackSyncWebSocketServer'),
    'server.ts must attach the /ws/playback synchronization server'
  );

  const userDataTs = read('server/userData.ts');
  assert.ok(
    userDataTs.includes('/api/user/playback-state'),
    'server/userData.ts must expose lightweight PUT /api/user/playback-state'
  );
  assert.ok(
    userDataTs.includes('playlistSortPrefs'),
    'server/userData.ts must persist per-playlist sorting preferences'
  );

  const playbackBar = read('src/components/PlaybackBar.tsx');
  assert.ok(
    playbackBar.includes('data-testid="playback-shuffle-btn"') &&
      playbackBar.includes('data-testid="playback-repeat-btn"'),
    'PlaybackBar must keep Shuffle and Repeat transport buttons accessible with test IDs'
  );
}

testResponsivePlaybackBar();
testPlaylistSearchAndSorting();
testStructuralContracts();
console.log('ALL SYNC, PLAYLIST SEARCH/SORT, REPLAY POLISH, AND SHARE CHECKS PASSED');
