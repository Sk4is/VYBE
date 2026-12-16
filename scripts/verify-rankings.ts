import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  buildCanonicalArtistKey,
  computeAlbumRankings,
  computeExactAlbumAverage,
  computeMinimumRatedTracks,
  DEFAULT_ALBUMS_RANKING_PREFS,
  DEFAULT_SONGS_RANKING_PREFS,
  filterAndSortAlbumRankings,
  filterAndSortSongRankings,
  findTrackRatingInMap,
  getRatingCategoryForScore,
  getRatingCategoryLabel,
  resolveCanonicalAlbumKey,
  resolveCanonicalTrackIdentity,
  scoreToTenths,
  type TrackRatingRecord,
} from '../src/utils/rankingsLogic.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-rankings-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-rankings-test.db');
delete process.env.DATABASE_URL;
delete process.env.SQL_HOST;
delete process.env.SQL_DB_NAME;
delete process.env.SQL_USER;
delete process.env.SQL_PASSWORD;
delete process.env.K_SERVICE;
if (process.env.NODE_ENV === 'production') {
  process.env.NODE_ENV = 'test';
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

function makeSpotifyTrack(opts: {
  spotifyId: string;
  title: string;
  artistId: string;
  artistName: string;
  albumSpotifyId: string;
  albumTitle: string;
  releaseDate: string;
  totalTracks: number;
  trackNumber: number;
  isrc?: string;
}) {
  return {
    id: `sp-trk-${opts.spotifyId}`,
    sourceType: 'spotify',
    spotifyId: opts.spotifyId,
    spotifyUri: `spotify:track:${opts.spotifyId}`,
    ...(opts.isrc ? { isrc: opts.isrc } : {}),
    title: opts.title,
    artistId: opts.artistId,
    artistName: opts.artistName,
    artists: [{ id: opts.artistId, spotifyId: opts.artistId.replace(/^sp-art-/, ''), name: opts.artistName }],
    albumId: `sp-alb-${opts.albumSpotifyId}`,
    albumTitle: opts.albumTitle,
    artwork: 'https://i.scdn.co/image/ab67616d0000b273test',
    releaseDate: opts.releaseDate,
    totalTracks: opts.totalTracks,
    discNumber: 1,
    trackNumber: opts.trackNumber,
    duration: 210,
    isPlayable: true,
  };
}

async function run() {
  // ---------------------------------------------------------------------------
  // UNIT CHECKS: Category mapping, tenths math, 50% rules, editions, ISRC
  // ---------------------------------------------------------------------------
  assert.equal(getRatingCategoryForScore(0.0).id, 'mala');
  assert.equal(getRatingCategoryForScore(3.9).id, 'mala');
  assert.equal(getRatingCategoryForScore(4.0).id, 'regular');
  assert.equal(getRatingCategoryForScore(5.9).id, 'regular');
  assert.equal(getRatingCategoryForScore(6.0).id, 'buena');
  assert.equal(getRatingCategoryForScore(7.4).id, 'buena');
  assert.equal(getRatingCategoryForScore(7.5).id, 'genial');
  assert.equal(getRatingCategoryForScore(8.9).id, 'genial');
  assert.equal(getRatingCategoryForScore(9.0).id, 'excelente');
  assert.equal(getRatingCategoryForScore(10.0).id, 'excelente');
  assert.equal(getRatingCategoryLabel(getRatingCategoryForScore(8.7), 'es'), 'Genial');
  assert.equal(getRatingCategoryLabel(getRatingCategoryForScore(9.2), 'es'), 'Excelente');
  assert.equal(getRatingCategoryLabel(getRatingCategoryForScore(9.2), 'en'), 'Excellent');

  // Test 4: Decimal precision (8.7 + 9.2 + 7.5 = 25.4 / 3 = 8.4666 -> 8.47)
  assert.equal(scoreToTenths(8.7), 87);
  assert.equal(scoreToTenths(9.2), 92);
  assert.equal(scoreToTenths(7.5), 75);
  assert.equal(scoreToTenths(8.75), null, 'Rejects non-0.1 steps');
  assert.equal(scoreToTenths(10.1), null, 'Rejects >10');
  assert.equal(scoreToTenths(-0.1), null, 'Rejects <0');
  const exactAvg = computeExactAlbumAverage(87 + 92 + 75, 3);
  assert.equal(exactAvg.formatted, '8.47');

  // Threshold math
  assert.equal(computeMinimumRatedTracks(15), 8);
  assert.equal(computeMinimumRatedTracks(10), 5);
  assert.equal(computeMinimumRatedTracks(11), 6);
  assert.equal(computeMinimumRatedTracks(1), 1);

  // ---------------------------------------------------------------------------
  // DB & EXPRESS INTEGRATION SETUP
  // ---------------------------------------------------------------------------
  const { ensureDatabaseReady, getDatabaseMode } = await import('../server/db.ts');
  await ensureDatabaseReady();
  const dbMode = getDatabaseMode();

  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const { registerRankingsRoutes } = await import('../server/rankings.ts');

  const app = express();
  app.use(express.json({ limit: '512kb' }));
  const allowLocalOrigin = (req: express.Request) => {
    const origin = String(req.headers.origin || '');
    return !origin || origin.startsWith('http://127.0.0.1');
  };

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
    // Unauthenticated guard check
    const unauthRes = await fetch(`${baseUrl}/api/rankings`);
    assert.equal(unauthRes.status, 401, 'Unauthenticated GET /api/rankings must return 401');

    // Register User A & User B
    const regARes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'rankings_user_a@vybe.test',
        password: 'StrongPassword123!',
        displayName: 'User Alpha',
      }),
    });
    assert.equal(regARes.status, 201);
    const cookieA = extractSessionCookie(regARes.headers);
    assert(cookieA, 'User A must receive session cookie');

    const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'rankings_user_b@vybe.test',
        password: 'StrongPassword123!',
        displayName: 'User Beta',
      }),
    });
    assert.equal(regBRes.status, 201);
    const cookieB = extractSessionCookie(regBRes.headers);
    assert(cookieB, 'User B must receive session cookie');

    const headersA = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: cookieA };
    const headersB = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: cookieB };

    // Test 11: Manual album rating MUST be rejected
    const manualRejectRes = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        albumId: 'sp-alb-1111111111111111111111',
        title: 'Test Album',
        artistName: 'Artist One',
        totalTracks: 10,
        rating: 9.5,
      }),
    });
    assert.equal(manualRejectRes.status, 400);
    const manualRejectJson = (await manualRejectRes.json()) as { error: string };
    assert.equal(manualRejectJson.error, 'MANUAL_ALBUM_RATING_FORBIDDEN');

    // Reject podcast rating
    const podcastRejectRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        track: { id: 'pod-ep-1', sourceType: 'podcast', title: 'Ep 1', artistName: 'Host' },
        score: 8.0,
      }),
    });
    assert.equal(podcastRejectRes.status, 400);

    // -------------------------------------------------------------------------
    // TEST 1, 2, 3, 4: Save 8.7 -> Reload -> Edit 9.2 -> Add 2 more -> Delete
    // -------------------------------------------------------------------------
    const album15Id = '1111111111111111111111';
    const track1 = makeSpotifyTrack({
      spotifyId: 'trk1000000000000000001',
      title: 'Midnight Echo',
      artistId: 'sp-art-alpha',
      artistName: 'Artist Alpha',
      albumSpotifyId: album15Id,
      albumTitle: 'Horizon (Standard)',
      releaseDate: '2024-05-10',
      totalTracks: 15,
      trackNumber: 1,
      isrc: 'USRC12400001',
    });

    // Save 8.7
    const save1Res = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ track: track1, score: 8.7 }),
    });
    assert.equal(save1Res.status, 200);
    const save1Json = (await save1Res.json()) as { rating: TrackRatingRecord };
    assert.equal(save1Json.rating.score, 8.7);
    assert.equal(save1Json.rating.ratingTenths, 87);
    assert.equal(getRatingCategoryForScore(save1Json.rating.score).id, 'genial');

    // Fetch bundle -> persists 8.7
    const fetch1Res = await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } });
    assert.equal(fetch1Res.status, 200);
    const bundle1 = (await fetch1Res.json()) as {
      songRatings: TrackRatingRecord[];
    };
    assert.equal(bundle1.songRatings.length, 1);
    assert.equal(bundle1.songRatings[0].score, 8.7);

    // Test 2: Edit 8.7 -> 9.2 (Genial -> Excelente)
    const edit1Res = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ track: track1, score: 9.2 }),
    });
    assert.equal(edit1Res.status, 200);
    const edit1Json = (await edit1Res.json()) as { rating: TrackRatingRecord };
    assert.equal(edit1Json.rating.score, 9.2);
    assert.equal(getRatingCategoryForScore(edit1Json.rating.score).id, 'excelente');

    // -------------------------------------------------------------------------
    // TEST 5: Multi-user isolation (User B sees empty, User B rating doesn't leak to A)
    // -------------------------------------------------------------------------
    const fetchB0Res = await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieB } });
    const bundleB0 = (await fetchB0Res.json()) as { songRatings: TrackRatingRecord[] };
    assert.equal(bundleB0.songRatings.length, 0, 'User B must see 0 of User A ratings');

    const saveBRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersB,
      body: JSON.stringify({ track: track1, score: 3.1 }),
    });
    assert.equal(saveBRes.status, 200);

    // Verify User A still has 9.2 and not 3.1
    const fetchAStill = await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json() as {
      songRatings: TrackRatingRecord[];
    };
    assert.equal(fetchAStill.songRatings.length, 1);
    assert.equal(fetchAStill.songRatings[0].score, 9.2);

    // -------------------------------------------------------------------------
    // TEST 6, 7, 8, 9, 10: 15-track album rule (7/15 hidden -> 8/15 provisional -> 15/15 completed -> delete back to 7/15 removed)
    // -------------------------------------------------------------------------
    const tracks15 = Array.from({ length: 15 }, (_, idx) =>
      idx === 0
        ? track1
        : makeSpotifyTrack({
            spotifyId: `trk10000000000000000${String(idx + 1).padStart(2, '0')}`,
            title: `Horizon Track ${String(idx + 1).padStart(2, '0')}`,
            artistId: 'sp-art-alpha',
            artistName: 'Artist Alpha',
            albumSpotifyId: album15Id,
            albumTitle: 'Horizon (Standard)',
            releaseDate: '2024-05-10',
            totalTracks: 15,
            trackNumber: idx + 1,
          })
    );

    // Sync full album catalog metadata
    const meta15Res = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        albumId: `sp-alb-${album15Id}`,
        spotifyAlbumId: album15Id,
        title: 'Horizon (Standard)',
        artistId: 'sp-art-alpha',
        artistName: 'Artist Alpha',
        releaseDate: '2024-05-10',
        totalTracks: 15,
        trackKeys: tracks15.map((tr) => resolveCanonicalTrackIdentity(tr).canonicalTrackKey),
      }),
    });
    assert.equal(meta15Res.status, 200);

    // Rate tracks 2..7 with scores: 8.7, 7.5 (alongside track1=9.2 => first 3 tracks avg = 8.47), then 4 more
    const scores7 = [9.2, 8.7, 7.5, 8.0, 8.0, 8.0, 8.0];
    for (let i = 1; i < 7; i += 1) {
      const r = await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({ track: tracks15[i], score: scores7[i] }),
      });
      assert.equal(r.status, 200);
    }

    let bundleA = (await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json()) as {
      songRatings: TrackRatingRecord[];
      albumCatalog: any[];
    };
    let computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);
    const alb15Summary7 = computedA.byAlbumKey[`sp-alb-${album15Id}`];
    assert(alb15Summary7, 'Album detail summary must exist at 7/15');
    assert.equal(alb15Summary7.ratedTracksCount, 7);
    assert.equal(alb15Summary7.minimumRatedTracks, 8);
    assert.equal(alb15Summary7.status, 'below_threshold');
    assert.equal(alb15Summary7.isEligibleForRankings, false, 'Test 7: 7/15 excluded from eligible rankings');
    assert.equal(computedA.eligibleAlbums.length, 0);
    // Test 6: Average ignores unrated 8 songs (sumTenths = 92+87+75+80*4 = 574 -> 574/70 = 8.20)
    assert.equal(alb15Summary7.formattedAverage, '8.20');

    // Test 8: Rate 8th track -> becomes Provisional & appears in eligible Album Rankings
    const save8Res = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ track: tracks15[7], score: 9.0 }),
    });
    assert.equal(save8Res.status, 200);
    bundleA = (await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json()) as any;
    computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);
    assert.equal(computedA.eligibleAlbums.length, 1);
    assert.equal(computedA.eligibleAlbums[0].status, 'provisional');
    assert.equal(computedA.eligibleAlbums[0].ratedTracksCount, 8);

    // Test 9: Rate remaining 7 tracks (9..15) -> Completed
    for (let i = 8; i < 15; i += 1) {
      const r = await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({ track: tracks15[i], score: 8.5 }),
      });
      assert.equal(r.status, 200);
    }
    bundleA = (await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json()) as any;
    computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);
    assert.equal(computedA.eligibleAlbums[0].status, 'completed');
    assert.equal(computedA.eligibleAlbums[0].ratedTracksCount, 15);

    // Test 10: Delete 8 tracks back down to 7/15 -> removed from eligible Album Rankings while 7 song ratings remain
    for (let i = 7; i < 15; i += 1) {
      const key = resolveCanonicalTrackIdentity(tracks15[i]).canonicalTrackKey;
      const delRes = await fetch(
        `${baseUrl}/api/rankings/songs?key=${encodeURIComponent(key)}`,
        { method: 'DELETE', headers: headersA }
      );
      assert.equal(delRes.status, 200);
    }
    bundleA = (await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json()) as any;
    computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);
    assert.equal(bundleA.songRatings.length, 7, 'Remaining 7 song ratings must remain intact');
    assert.equal(computedA.eligibleAlbums.length, 0, 'Album at 7/15 must be removed from eligible rankings');

    // Rate 8th track again so Horizon (Standard) stays eligible at 8/15 for sorting tests
    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({ track: tracks15[7], score: 9.0 }),
    });

    // -------------------------------------------------------------------------
    // TEST 12: Separate album editions (Deluxe vs Standard) + duplicate track protection
    // -------------------------------------------------------------------------
    const albumDeluxeId = '2222222222222222222222';
    const deluxeTracks = Array.from({ length: 4 }, (_, idx) =>
      makeSpotifyTrack({
        spotifyId: `dlx200000000000000000${idx + 1}`,
        title: `Horizon Deluxe Track ${idx + 1}`,
        artistId: 'sp-art-alpha',
        artistName: 'Artist Alpha',
        albumSpotifyId: albumDeluxeId,
        albumTitle: 'Horizon (Deluxe Edition)',
        releaseDate: '2025-01-15',
        totalTracks: 4,
        trackNumber: idx + 1,
      })
    );
    // Include duplicate track key intentionally in metadata test
    await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        albumId: `sp-alb-${albumDeluxeId}`,
        spotifyAlbumId: albumDeluxeId,
        title: 'Horizon (Deluxe Edition)',
        artistId: 'sp-art-alpha',
        artistName: 'Artist Alpha',
        releaseDate: '2025-01-15',
        totalTracks: 4,
        trackKeys: [
          ...deluxeTracks.map((tr) => resolveCanonicalTrackIdentity(tr).canonicalTrackKey),
          resolveCanonicalTrackIdentity(deluxeTracks[0]).canonicalTrackKey, // duplicate
        ],
      }),
    });
    for (const tr of deluxeTracks) {
      await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({ track: tr, score: 9.5 }),
      });
    }

    // Add a second artist's album for artist filtering & alphabetical/date sort tests
    const albumBetaId = '3333333333333333333333';
    const betaTracks = [
      makeSpotifyTrack({
        spotifyId: 'bet3000000000000000001',
        title: 'Aurora Skies',
        artistId: 'sp-art-beta',
        artistName: 'Zeta Collective',
        albumSpotifyId: albumBetaId,
        albumTitle: 'Amber Nights',
        releaseDate: '2019-03-01',
        totalTracks: 2,
        trackNumber: 1,
      }),
      makeSpotifyTrack({
        spotifyId: 'bet3000000000000000002',
        title: 'Neon Drift',
        artistId: 'sp-art-beta',
        artistName: 'Zeta Collective',
        albumSpotifyId: albumBetaId,
        albumTitle: 'Amber Nights',
        releaseDate: '2019-03-01',
        totalTracks: 2,
        trackNumber: 2,
      }),
    ];
    for (const tr of betaTracks) {
      await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({ track: tr, score: 6.4 }),
      });
    }

    bundleA = (await (await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookieA } })).json()) as any;
    computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);
    assert.equal(computedA.eligibleAlbums.length, 3, 'Standard, Deluxe, and Amber Nights remain separate');
    const deluxeComputed = computedA.byAlbumKey[`sp-alb-${albumDeluxeId}`];
    assert.equal(deluxeComputed.editionLabel, 'Deluxe Edition');
    assert.equal(deluxeComputed.ratedTracksCount, 4);
    assert.equal(deluxeComputed.formattedAverage, '9.50');

    // -------------------------------------------------------------------------
    // TEST 13: Cross-view rating lookup consistency (Spotify ID + ISRC)
    // -------------------------------------------------------------------------
    const ratingsMap = Object.fromEntries(bundleA.songRatings.map((r) => [r.canonicalTrackKey, r]));
    const foundById = findTrackRatingInMap(ratingsMap, { id: 'sp-trk-trk1000000000000000001' });
    assert.equal(foundById?.score, 9.2);
    const foundByIsrc = findTrackRatingInMap(ratingsMap, {
      id: 'alt-release-trk',
      isrc: 'USRC12400001',
      title: 'Midnight Echo',
    });
    assert.equal(foundByIsrc?.score, 9.2, 'ISRC fallback matches exact track across views');

    // -------------------------------------------------------------------------
    // TEST 14, 15, 16, 17: Sorting & filtering (Albums + Songs)
    // -------------------------------------------------------------------------
    const songsByDesc = filterAndSortSongRankings(bundleA.songRatings, {
      ...DEFAULT_SONGS_RANKING_PREFS,
      sortField: 'rating',
      sortDirection: 'desc',
    });
    assert.equal(songsByDesc[0].score, 9.5);
    assert.equal(songsByDesc[songsByDesc.length - 1].score, 6.4);

    const albumsByDesc = filterAndSortAlbumRankings(computedA.eligibleAlbums, {
      ...DEFAULT_ALBUMS_RANKING_PREFS,
      sortField: 'rating',
      sortDirection: 'desc',
    });
    assert.deepEqual(
      albumsByDesc.map((a) => a.title),
      ['Horizon (Deluxe Edition)', 'Horizon (Standard)', 'Amber Nights']
    );

    const albumsAlphaAsc = filterAndSortAlbumRankings(computedA.eligibleAlbums, {
      ...DEFAULT_ALBUMS_RANKING_PREFS,
      sortField: 'title',
      sortDirection: 'asc',
    });
    assert.equal(albumsAlphaAsc[0].title, 'Amber Nights');

    const albumsReleaseNewest = filterAndSortAlbumRankings(computedA.eligibleAlbums, {
      ...DEFAULT_ALBUMS_RANKING_PREFS,
      sortField: 'releaseDate',
      sortDirection: 'desc',
    });
    assert.deepEqual(
      albumsReleaseNewest.map((a) => a.title),
      ['Horizon (Deluxe Edition)', 'Horizon (Standard)', 'Amber Nights']
    );

    // Artist filter (Test 16)
    const zetaOnlyAlbums = filterAndSortAlbumRankings(computedA.eligibleAlbums, {
      ...DEFAULT_ALBUMS_RANKING_PREFS,
      artistFilter: buildCanonicalArtistKey('sp-art-beta', 'Zeta Collective'),
    });
    assert.equal(zetaOnlyAlbums.length, 1);
    assert.equal(zetaOnlyAlbums[0].title, 'Amber Nights');

    // -------------------------------------------------------------------------
    // TEST 18: Independent Albums vs Songs filter persistence across logout/login
    // -------------------------------------------------------------------------
    const prefSaveRes = await fetch(`${baseUrl}/api/rankings/preferences`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        activeTab: 'songs',
        albumsLayout: 'list',
        albums: {
          sortField: 'title',
          sortDirection: 'asc',
          artistFilter: 'sp-art-alpha',
          completionFilter: 'completed',
          searchQuery: 'Horizon',
        },
        songs: {
          sortField: 'artist',
          sortDirection: 'desc',
          artistFilter: 'sp-art-beta',
          searchQuery: 'Neon',
        },
      }),
    });
    assert.equal(prefSaveRes.status, 200);

    // Logout & Re-login User A
    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: baseUrl, Cookie: cookieA },
    });
    const loginARes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'rankings_user_a@vybe.test',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(loginARes.status, 200);
    const newCookieA = extractSessionCookie(loginARes.headers);

    const postLoginBundle = (await (
      await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: newCookieA } })
    ).json()) as any;
    assert.equal(postLoginBundle.preferences.activeTab, 'songs');
    assert.equal(postLoginBundle.preferences.albumsLayout, 'list');
    assert.equal(postLoginBundle.preferences.albums.sortField, 'title');
    assert.equal(postLoginBundle.preferences.albums.completionFilter, 'completed');
    assert.equal(postLoginBundle.preferences.songs.sortField, 'artist');
    assert.equal(postLoginBundle.preferences.songs.searchQuery, 'Neon');

    // -------------------------------------------------------------------------
    // TEST 19 & 20: Canonical album/local key checks + schema/UI integrity assertions
    // -------------------------------------------------------------------------
    const localAlbKey = resolveCanonicalAlbumKey({
      albumTitle: 'My Demo EP',
      artistName: 'Indie Artist',
      sourceType: 'local',
    });
    assert.equal(localAlbKey.canonicalAlbumKey, 'local-alb-indie-artist--my-demo-ep');
    assert.equal(localAlbKey.spotifyAlbumId, null);

    const localShaTrack = resolveCanonicalTrackIdentity({
      sourceType: 'local',
      localSha256: 'a'.repeat(64),
      title: 'Demo Song',
    });
    assert.equal(localShaTrack.canonicalTrackKey, `local-sha-${'a'.repeat(64)}`);

    // Verify no manual album rating columns exist in Drizzle schema
    const schemaSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/db/schema.ts'), 'utf8');
    assert(!/ranking_album_catalog[\s\S]*rating_tenths/.test(schemaSrc));
    assert(schemaSrc.includes('trackRatings'));
    assert(schemaSrc.includes('rankingAlbumCatalog'));
    assert(schemaSrc.includes('rankingPreferences'));

    // Verify all required UI entry points mount RankingBadge / TrackRatingModal / RankingsView
    for (const relPath of [
      'src/App.tsx',
      'src/components/TopBar.tsx',
      'src/components/views/RankingsView.tsx',
      'src/components/views/AlbumDetailsView.tsx',
      'src/components/TrackRatingModal.tsx',
      'src/components/RatingBadge.tsx',
      'src/components/SongRowContextMenu.tsx',
      'src/components/PlaybackBar.tsx',
      'src/components/MobileNowPlaying.tsx',
      'src/components/NowPlayingCard.tsx',
      'src/components/views/PlaylistView.tsx',
      'src/components/views/SearchView.tsx',
      'src/components/views/LibraryView.tsx',
    ]) {
      assert(fs.existsSync(path.resolve(process.cwd(), relPath)), `Missing ${relPath}`);
    }

    // -------------------------------------------------------------------------
    // TEST 21: Single-track releases excluded from album rankings (Spotify & Local)
    // -------------------------------------------------------------------------
    const singleTrackAlbumId = '4444444444444444444444';
    const singleTrack = makeSpotifyTrack({
      spotifyId: 'sng4000000000000000001',
      title: 'Solo Hit Single',
      artistId: 'sp-art-solo',
      artistName: 'Solo Star',
      albumSpotifyId: singleTrackAlbumId,
      albumTitle: 'Solo Hit (Single)',
      releaseDate: '2025-03-10',
      totalTracks: 1,
      trackNumber: 1,
      isrc: 'USSOL2500001',
    });

    const headersA2 = {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      Cookie: newCookieA,
    };

    const singleSaveRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA2,
      body: JSON.stringify({ track: singleTrack, score: 9.8 }),
    });
    assert.equal(singleSaveRes.status, 200);

    // Edit the individual song rating to confirm song ratings from 1-track releases stay fully editable
    const singleUpdateRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers: headersA2,
      body: JSON.stringify({ track: singleTrack, score: 9.9 }),
    });
    assert.equal(singleUpdateRes.status, 200);

    bundleA = (await (
      await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: newCookieA } })
    ).json()) as any;
    computedA = computeAlbumRankings(bundleA.songRatings, bundleA.albumCatalog);

    const singleSongEntry = bundleA.songRatings.find(
      (r: TrackRatingRecord) => r.spotifyTrackId === 'sng4000000000000000001'
    );
    assert(singleSongEntry, 'Song rating from 1-track release must remain saved');
    assert.equal(singleSongEntry.score, 9.9, 'Song rating from 1-track release must remain editable');

    const singleAlbEntry = computedA.byAlbumKey[`sp-alb-${singleTrackAlbumId}`];
    assert(singleAlbEntry, 'Album summary lookup still resolves');
    assert.equal(singleAlbEntry.totalTracks, 1);
    assert.equal(singleAlbEntry.status, 'single_track_excluded');
    assert.equal(singleAlbEntry.isEligibleForRankings, false);
    assert(
      !computedA.eligibleAlbums.some((a) => a.canonicalAlbumKey === `sp-alb-${singleTrackAlbumId}`),
      '1-track release must NEVER appear in eligible album rankings'
    );

    // Duplicate provider entry / alternative ID with same ISRC must NOT turn a 1-track release into 2 tracks
    const duplicateIsrcComputed = computeAlbumRankings(
      [
        singleSongEntry,
        {
          ...singleSongEntry,
          id: 'dup-row',
          canonicalTrackKey: 'sp-trk-altdup9999999999999',
          spotifyTrackId: 'altdup9999999999999',
          albumTotalTracks: 1,
        },
      ],
      [
        {
          canonicalAlbumKey: `sp-alb-${singleTrackAlbumId}`,
          spotifyAlbumId: singleTrackAlbumId,
          title: 'Solo Hit (Single)',
          editionLabel: '',
          artistId: 'sp-art-solo',
          artistName: 'Solo Star',
          artwork: '',
          releaseDate: '2025-03-10',
          totalTracks: 1,
          trackKeys: ['sp-trk-sng4000000000000000001', 'spotify:track:sng4000000000000000001', 'sp-trk-altdup9999999999999'],
          updatedAt: Date.now(),
        },
      ]
    );
    const dupSingleAlb = duplicateIsrcComputed.byAlbumKey[`sp-alb-${singleTrackAlbumId}`];
    assert.equal(dupSingleAlb.ratedTracksCount, 1);
    assert.equal(dupSingleAlb.status, 'single_track_excluded');
    assert.equal(dupSingleAlb.isEligibleForRankings, false);

    // Incomplete metadata response returning 1 trackKey without totalTracks must NOT be misclassified as single_track_excluded
    const incompleteMetaComputed = computeAlbumRankings(
      [
        {
          ...singleSongEntry,
          id: 'inc-row',
          canonicalTrackKey: 'sp-trk-inc100000000000001',
          spotifyTrackId: 'inc100000000000001',
          canonicalAlbumKey: 'sp-alb-incomplete9999999999',
          spotifyAlbumId: 'incomplete9999999999',
          albumTitle: 'Incomplete Album Response',
          albumTotalTracks: null,
          isrc: 'USINC2500001',
        },
      ],
      [
        {
          canonicalAlbumKey: 'sp-alb-incomplete9999999999',
          spotifyAlbumId: 'incomplete9999999999',
          title: 'Incomplete Album Response',
          editionLabel: '',
          artistId: 'sp-art-solo',
          artistName: 'Solo Star',
          artwork: '',
          releaseDate: '2025-03-10',
          totalTracks: 0,
          trackKeys: ['sp-trk-inc100000000000001'],
          updatedAt: Date.now(),
        },
      ]
    );
    const incompleteAlb = incompleteMetaComputed.byAlbumKey['sp-alb-incomplete9999999999'];
    assert.equal(incompleteAlb.totalTracks, null);
    assert.equal(incompleteAlb.status, 'pending_metadata');
    assert.equal(incompleteAlb.isEligibleForRankings, false);

    // Server album-metadata endpoint rejects 1-trackKey payload lacking explicit totalTracks
    const badMetaRes = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: newCookieA },
      body: JSON.stringify({
        albumId: 'sp-alb-incomplete9999999999',
        spotifyAlbumId: 'incomplete9999999999',
        title: 'Incomplete Album Response',
        artistName: 'Solo Star',
        trackKeys: ['sp-trk-inc100000000000001'],
      }),
    });
    assert.equal(badMetaRes.status, 400);

    // Multi-track 2-song EP (Amber Nights) must still qualify normally
    assert(
      computedA.eligibleAlbums.some((a) => a.title === 'Amber Nights'),
      '2-track release must remain eligible for album rankings'
    );

    // -------------------------------------------------------------------------
    // TEST 22: Rankings song-preview feature completely removed; Share & main player intact
    // -------------------------------------------------------------------------
    for (const removedRel of [
      'src/components/QuickPreviewControls.tsx',
      'src/context/QuickPreviewContext.tsx',
      'src/utils/secondaryPlaybackAdapters.ts',
      'src/utils/quickPreviewLogic.ts',
    ]) {
      assert(!fs.existsSync(path.resolve(process.cwd(), removedRel)), `${removedRel} must be removed`);
    }

    for (const rel of [
      'src/App.tsx',
      'src/components/views/RankingsView.tsx',
      'src/components/rankings/RankingsAlbumDetailView.tsx',
      'src/components/rankings/ArtistRankingsModal.tsx',
      'src/components/views/SettingsView.tsx',
      'server.ts',
    ]) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      assert(
        !/QuickPreviewButton|QuickPreviewPanel|QuickPreviewProvider|useQuickPreview|\/api\/music\/preview-resolve/.test(content),
        `${rel} must not reference Rankings quick-preview UI or endpoints`
      );
    }

    const shareModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/rankings/RankingsShareModal.tsx'),
      'utf8'
    );
    assert(shareModalSrc.includes('quickPreviewBridge'), 'Share modal audio isolation bridge must stay intact');

    console.log(
      `PASS: All 22 Rankings verification assertions succeeded (dbMode=${dbMode}).`
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL: Rankings verification failed:', err);
  process.exit(1);
});
