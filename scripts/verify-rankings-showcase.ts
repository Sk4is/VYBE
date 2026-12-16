import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  computeAlbumRankings,
  DEFAULT_ALBUMS_RANKING_PREFS,
  DEFAULT_SONGS_RANKING_PREFS,
  DEFAULT_TIER_THRESHOLDS,
  resolveCanonicalTrackIdentity,
  sanitizeRankingsPreferences,
  type RankingReviewRecord,
  type TrackRatingHistoryEntry,
  type TrackRatingRecord,
} from '../src/utils/rankingsLogic.ts';
import {
  assignAlbumToTier,
  buildAlbumTierBoard,
  buildShowcaseAlbumFromSources,
  buildShowcaseTimeline,
  buildTopNCountdown,
  computeAlbumAverageEvolution,
  computeAlbumComparison,
  computeArtistRankings,
  computeRankingsStatistics,
  evaluateShowcaseTimeline,
  evaluateUnifiedShowcaseReveal,
  getPendingAlbums,
  getShowcaseAlbumHighlights,
  remapElapsedMsForSpeedChange,
  UNIFIED_SHOWCASE_DURATION_MS,
} from '../src/utils/rankingsExtendedLogic.ts';
import { getRatingColorSpec } from '../src/utils/ratingColors.ts';
import { computeRatingScaleMarkerPosition } from '../src/components/rankings/RatingVisuals.tsx';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-showcase-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-showcase-test.db');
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
  discNumber?: number;
}) {
  return {
    id: `sp-trk-${opts.spotifyId}`,
    sourceType: 'spotify',
    spotifyId: opts.spotifyId,
    spotifyUri: `spotify:track:${opts.spotifyId}`,
    title: opts.title,
    artistId: opts.artistId,
    artistName: opts.artistName,
    artists: [
      {
        id: opts.artistId,
        spotifyId: opts.artistId.replace(/^sp-art-/, ''),
        name: opts.artistName,
      },
    ],
    albumId: `sp-alb-${opts.albumSpotifyId}`,
    albumTitle: opts.albumTitle,
    artwork: 'https://i.scdn.co/image/ab67616d0000b273showcase',
    releaseDate: opts.releaseDate,
    totalTracks: opts.totalTracks,
    discNumber: opts.discNumber ?? 1,
    trackNumber: opts.trackNumber,
    duration: 205,
    isPlayable: true,
  };
}

async function run() {
  // ---------------------------------------------------------------------------
  // 1. SHOWCASE CANONICAL TRACKLIST ORDER & UNRATED HANDLING
  // ---------------------------------------------------------------------------
  const albumAId = 'aaaa111111111111111111';
  const fullTracksA = [
    makeSpotifyTrack({
      spotifyId: 'trka000000000000000003',
      title: 'Track Three (Highest)',
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      albumSpotifyId: albumAId,
      albumTitle: 'Orbitals',
      releaseDate: '2024-06-01',
      totalTracks: 4,
      trackNumber: 3,
      discNumber: 1,
    }),
    makeSpotifyTrack({
      spotifyId: 'trka000000000000000001',
      title: 'Track One (Unrated)',
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      albumSpotifyId: albumAId,
      albumTitle: 'Orbitals',
      releaseDate: '2024-06-01',
      totalTracks: 4,
      trackNumber: 1,
      discNumber: 1,
    }),
    makeSpotifyTrack({
      spotifyId: 'trka000000000000000004',
      title: 'Track Four (Tied High)',
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      albumSpotifyId: albumAId,
      albumTitle: 'Orbitals',
      releaseDate: '2024-06-01',
      totalTracks: 4,
      trackNumber: 4,
      discNumber: 1,
    }),
    makeSpotifyTrack({
      spotifyId: 'trka000000000000000002',
      title: 'Track Two (Mid)',
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      albumSpotifyId: albumAId,
      albumTitle: 'Orbitals',
      releaseDate: '2024-06-01',
      totalTracks: 4,
      trackNumber: 2,
      discNumber: 1,
    }),
  ];

  // ---------------------------------------------------------------------------
  // 2. DB & EXPRESS INTEGRATION SETUP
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
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'showcase_user@vybe.test',
        password: 'StrongPassword123!',
        displayName: 'Showcase Tester',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractSessionCookie(regRes.headers);
    assert(cookie);
    const headers = {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      Cookie: cookie,
    };

    // Sync Orbitals catalog metadata (4 tracks)
    const metaRes = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        albumId: `sp-alb-${albumAId}`,
        spotifyAlbumId: albumAId,
        title: 'Orbitals',
        artistId: 'sp-art-one',
        artistName: 'Solaris',
        releaseDate: '2024-06-01',
        totalTracks: 4,
        trackKeys: fullTracksA.map((tr) => resolveCanonicalTrackIdentity(tr).canonicalTrackKey),
      }),
    });
    assert.equal(metaRes.status, 200);

    // Rate Track 2 (7.4), Track 3 (9.4), Track 4 (9.4). Leave Track 1 unrated -> 3/4 provisional!
    const t2 = fullTracksA.find((t) => t.trackNumber === 2)!;
    const t3 = fullTracksA.find((t) => t.trackNumber === 3)!;
    const t4 = fullTracksA.find((t) => t.trackNumber === 4)!;

    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: t2, score: 7.4 }),
    });
    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: t3, score: 8.8 }),
    });
    // Edit Track 3 from 8.8 -> 9.4 (creates real update history entry!)
    const editRes = await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: t3, score: 9.4 }),
    });
    assert.equal(editRes.status, 200);
    // Re-save exact same score 9.4 -> must NOT emit duplicate noisy history event
    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: t3, score: 9.4 }),
    });
    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: t4, score: 9.4 }),
    });

    // Add a second completed album (2/2 tracks rated at 9.10 avg -> S tier)
    const albumBId = 'bbbb222222222222222222';
    const tracksB = [
      makeSpotifyTrack({
        spotifyId: 'trkb000000000000000001',
        title: 'Nebula Dawn',
        artistId: 'sp-art-two',
        artistName: 'Lyra',
        albumSpotifyId: albumBId,
        albumTitle: 'Starlight',
        releaseDate: '2022-09-12',
        totalTracks: 2,
        trackNumber: 1,
      }),
      makeSpotifyTrack({
        spotifyId: 'trkb000000000000000002',
        title: 'Pulse Zenith',
        artistId: 'sp-art-two',
        artistName: 'Lyra',
        albumSpotifyId: albumBId,
        albumTitle: 'Starlight',
        releaseDate: '2022-09-12',
        totalTracks: 2,
        trackNumber: 2,
      }),
    ];
    for (const tr of tracksB) {
      await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ track: tr, score: 9.1 }),
      });
    }

    // Add a pending below-50% album (1/6 tracks rated)
    const albumCId = 'cccc333333333333333333';
    const pendingTrack = makeSpotifyTrack({
      spotifyId: 'trkc000000000000000001',
      title: 'Opening Spark',
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      albumSpotifyId: albumCId,
      albumTitle: 'Unfinished Echoes',
      releaseDate: '2020-02-02',
      totalTracks: 6,
      trackNumber: 1,
    });
    await fetch(`${baseUrl}/api/rankings/songs`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ track: pendingTrack, score: 6.5 }),
    });

    // Fetch bundle from backend
    const bundleRes = await fetch(`${baseUrl}/api/rankings`, {
      headers: { Cookie: cookie },
    });
    assert.equal(bundleRes.status, 200);
    const bundle = (await bundleRes.json()) as {
      songRatings: TrackRatingRecord[];
      albumCatalog: any[];
      ratingHistory: TrackRatingHistoryEntry[];
      reviews: RankingReviewRecord[];
      preferences: any;
    };

    const computed = computeAlbumRankings(bundle.songRatings, bundle.albumCatalog);
    const orbitals = computed.byAlbumKey[`sp-alb-${albumAId}`];
    const starlight = computed.byAlbumKey[`sp-alb-${albumBId}`];
    assert(orbitals && starlight);
    assert.equal(orbitals.status, 'provisional');
    assert.equal(starlight.status, 'completed');

    // Showcase album construction: preserves canonical track order (1..4), never sorted by score
    const ratingsByKey = Object.fromEntries(
      bundle.songRatings.map((r) => [r.canonicalTrackKey, r])
    );
    const showcaseOrbitals = buildShowcaseAlbumFromSources({
      computedAlbum: orbitals,
      fullAlbumTracks: fullTracksA,
      ratingsByKey,
    });
    assert.deepEqual(
      showcaseOrbitals.tracks.map((t) => t.trackNumber),
      [1, 2, 3, 4],
      'Showcase must preserve canonical track order 1..4'
    );
    assert.equal(showcaseOrbitals.tracks[0].rated, false);
    assert.equal(
      showcaseOrbitals.tracks[0].score,
      null,
      'Unrated track must remain null, never coerced to 0.0'
    );
    assert.equal(showcaseOrbitals.tracks[1].score, 7.4);
    assert.equal(showcaseOrbitals.tracks[2].score, 9.4);

    // Highlights tie preservation
    const highlights = getShowcaseAlbumHighlights(showcaseOrbitals.tracks);
    assert.equal(highlights.bestTracks.length, 2, 'Both tied 9.4 tracks preserved in finale');
    assert.equal(highlights.lowestTracks[0].score, 7.4);

    // Timeline determinism & proportional speed remapping
    const normalTimeline = buildShowcaseTimeline(showcaseOrbitals.tracks, 'normal');
    const fastTimeline = buildShowcaseTimeline(showcaseOrbitals.tracks, 'fast');
    assert(fastTimeline.totalDurationMs < normalTimeline.totalDurationMs);

    const introMidSnap = evaluateShowcaseTimeline(
      showcaseOrbitals,
      normalTimeline,
      normalTimeline.introEndMs * 0.4
    );
    assert.equal(introMidSnap.phase, 'intro');
    assert.notEqual(introMidSnap.introCounterValue, orbitals.formattedAverage);

    const introEndSnap = evaluateShowcaseTimeline(
      showcaseOrbitals,
      normalTimeline,
      normalTimeline.introEndMs * 0.9
    );
    assert.equal(introEndSnap.introCounterValue, orbitals.formattedAverage);

    const track2MidMs =
      (normalTimeline.segments[1].startMs + normalTimeline.segments[1].endMs) / 2;
    const remappedToFast = remapElapsedMsForSpeedChange(
      normalTimeline,
      fastTimeline,
      track2MidMs
    );
    const fastSnap = evaluateShowcaseTimeline(
      showcaseOrbitals,
      fastTimeline,
      remappedToFast
    );
    assert.equal(fastSnap.activeTrackIndex, 1, 'Speed remap preserves exact active track');

    const finaleSnap = evaluateShowcaseTimeline(
      showcaseOrbitals,
      normalTimeline,
      normalTimeline.finaleStartMs + 500
    );
    assert.equal(finaleSnap.phase, 'finale');
    assert.equal(finaleSnap.revealedTrackCount, 4);

    // Unified fast reveal (~1.95s) + 0-10 color spectrum
    assert(UNIFIED_SHOWCASE_DURATION_MS <= 2200, 'Unified showcase stays fast (~1.95s)');
    const unifiedMid = evaluateUnifiedShowcaseReveal(
      showcaseOrbitals,
      UNIFIED_SHOWCASE_DURATION_MS * 0.45,
      false
    );
    assert.equal(unifiedMid.isSettled, false);
    assert(unifiedMid.scoreProgress > 0 && unifiedMid.scoreProgress < 1);
    const unifiedEnd = evaluateUnifiedShowcaseReveal(
      showcaseOrbitals,
      UNIFIED_SHOWCASE_DURATION_MS,
      false
    );
    assert.equal(unifiedEnd.isSettled, true);
    assert.equal(unifiedEnd.counterValue, orbitals.formattedAverage);
    assert(unifiedEnd.trackReveals.every((v) => v === 1));
    const unifiedReduced = evaluateUnifiedShowcaseReveal(showcaseOrbitals, 0, true);
    assert.equal(unifiedReduced.isSettled, true);
    assert.equal(unifiedReduced.counterValue, orbitals.formattedAverage);

    // ---------------------------------------------------------------------------
    // 2B. FLOORED-CATEGORY 0–10 SCALE MARKER GEOMETRY & 4-STAGE SHOWCASE REVEAL
    // ---------------------------------------------------------------------------
    const testScores = [0.0, 0.1, 1.0, 4.5, 7.9, 8.0, 8.5, 8.62, 8.99, 9.0, 9.5, 10.0];
    const gapPx = 4;
    for (const gridWidth of [300, 540, 920]) {
      const colWidth = (gridWidth - 10 * gapPx) / 11;
      const evalPx = (score: number) => {
        const g = computeRatingScaleMarkerPosition(score, gapPx);
        return (g.gridPct / 100) * gridWidth + g.gapOffsetPx;
      };
      const blockStart = (i: number) => i * (colWidth + gapPx);
      const blockEnd = (i: number) => blockStart(i) + colWidth;
      const blockCenter = (i: number) => blockStart(i) + colWidth / 2;

      assert.equal(computeRatingScaleMarkerPosition(8.0, gapPx).activeCategory, 8);
      assert.equal(computeRatingScaleMarkerPosition(8.62, gapPx).activeCategory, 8);
      assert.equal(computeRatingScaleMarkerPosition(8.99, gapPx).activeCategory, 8);
      assert.equal(computeRatingScaleMarkerPosition(9.0, gapPx).activeCategory, 9);
      assert.equal(computeRatingScaleMarkerPosition(10.0, gapPx).activeCategory, 10);

      for (const sc of [8.0, 8.5, 8.62, 8.99]) {
        const px = evalPx(sc);
        assert(
          px > blockStart(8) && px < blockEnd(8),
          `Score ${sc} must sit strictly inside block 8 [${blockStart(8)}, ${blockEnd(8)}] (got ${px}) at width=${gridWidth}`
        );
      }

      const px90 = evalPx(9.0);
      assert(
        px90 > blockStart(9) && px90 < blockCenter(9),
        `Score 9.0 must sit near start inside block 9 at width=${gridWidth}`
      );
      assert(
        Math.abs(evalPx(10.0) - blockCenter(10)) < 1e-6,
        `Score 10.0 must sit centered inside block 10 at width=${gridWidth}`
      );

      let prevPx = -Infinity;
      for (const sc of testScores) {
        const px = evalPx(sc);
        const cat = computeRatingScaleMarkerPosition(sc, gapPx).activeCategory;
        assert(px > prevPx, `Marker position must increase monotonically at score=${sc}`);
        assert(
          px >= blockStart(cat) - 1e-6 && px <= blockEnd(cat) + 1e-6,
          `Marker position for ${sc} must remain strictly inside active block ${cat}`
        );
        prevPx = px;
      }
    }

    // Verify 4-stage progression (backdrop -> blur-to-sharp composition -> score sweep -> settle)
    const stageStart = evaluateUnifiedShowcaseReveal(showcaseOrbitals, 0, false);
    const stage1 = evaluateUnifiedShowcaseReveal(showcaseOrbitals, 250, false);
    const stage3 = evaluateUnifiedShowcaseReveal(showcaseOrbitals, 945, false);
    const stage4 = evaluateUnifiedShowcaseReveal(
      showcaseOrbitals,
      UNIFIED_SHOWCASE_DURATION_MS,
      false
    );
    assert.equal(stageStart.backdropProgress, 0);
    assert(stage1.backdropProgress > 0 && stage1.backdropProgress <= 1);
    assert(stage1.compositionBlurPx > 0);
    assert(stage3.compositionProgress > stage1.compositionProgress);
    assert(stage3.scoreProgress > 0 && stage3.scoreProgress < 1);
    assert.equal(stage4.compositionBlurPx, 0);
    assert.equal(stage4.settleProgress, 1);
    assert.equal(unifiedReduced.compositionBlurPx, 0);
    assert.equal(unifiedReduced.settleProgress, 1);

    assert.equal(getRatingColorSpec(0).hex, '#680018');
    assert.equal(getRatingColorSpec(6).hex, '#39B8D7');
    assert.equal(getRatingColorSpec(10).hex, '#ED3CA8');
    assert.equal(getRatingColorSpec(10).isPerfect, true);

    // ---------------------------------------------------------------------------
    // 3. TIER LIST & THRESHOLD SANITIZATION
    // ---------------------------------------------------------------------------
    assert.equal(assignAlbumToTier(9.1, DEFAULT_TIER_THRESHOLDS), 'S');
    assert.equal(assignAlbumToTier(8.73, DEFAULT_TIER_THRESHOLDS), 'A');
    assert.equal(assignAlbumToTier(3.99, DEFAULT_TIER_THRESHOLDS), 'D');

    const tierBoard = buildAlbumTierBoard(computed.eligibleAlbums, DEFAULT_TIER_THRESHOLDS, true);
    assert.equal(tierBoard.S.length, 1);
    assert.equal(tierBoard.S[0].title, 'Starlight');
    assert.equal(tierBoard.A.length, 1);
    assert.equal(tierBoard.A[0].title, 'Orbitals');

    // Non-monotonic thresholds get sanitized so S > A > B > C strictly
    const sanitizedPrefs = sanitizeRankingsPreferences({
      extended: {
        showcaseSpeed: 'cinematic',
        showcaseSoundEnabled: false,
        tierListSortByRating: false,
        tierThresholds: { S: 8.0, A: 8.5, B: 8.5, C: 2.0 },
      },
    });
    assert(
      sanitizedPrefs.extended.tierThresholds.S >
        sanitizedPrefs.extended.tierThresholds.A &&
        sanitizedPrefs.extended.tierThresholds.A >
          sanitizedPrefs.extended.tierThresholds.B &&
        sanitizedPrefs.extended.tierThresholds.B >
          sanitizedPrefs.extended.tierThresholds.C,
      'Tier thresholds must enforce strict descending monotonicity'
    );

    // ---------------------------------------------------------------------------
    // 4. ALBUM COMPARISON & PROVISIONAL CERTAINTY NOTICE
    // ---------------------------------------------------------------------------
    const comparison = computeAlbumComparison(orbitals, starlight);
    assert.equal(comparison.winner, 'right');
    assert.equal(comparison.hasProvisionalCertaintyGap, true);
    const selfTie = computeAlbumComparison(starlight, starlight);
    assert.equal(selfTie.winner, 'tie');
    assert.equal(selfTie.hasProvisionalCertaintyGap, false);

    // ---------------------------------------------------------------------------
    // 5. STATS, ARTIST RANKINGS DEDUPLICATION & LOW-SAMPLE WARNING, PENDING ALBUMS
    // ---------------------------------------------------------------------------
    const stats = computeRankingsStatistics(bundle.songRatings, computed);
    assert.equal(stats.totalRatedSongs, 6);
    assert.equal(stats.eligibleAlbumsCount, 2);
    assert.equal(stats.completedAlbumsCount, 1);
    assert.equal(stats.provisionalAlbumsCount, 1);
    assert.equal(stats.pendingAlbumsCount, 1);

    const solarisArtist = computeArtistRankings({
      artistId: 'sp-art-one',
      artistName: 'Solaris',
      songRatings: bundle.songRatings,
      eligibleAlbums: computed.eligibleAlbums,
    });
    assert.equal(solarisArtist.ratedSongsCount, 4);
    assert.equal(solarisArtist.isLowSample, false);

    const lyraArtist = computeArtistRankings({
      artistId: 'sp-art-two',
      artistName: 'Lyra',
      songRatings: bundle.songRatings,
      eligibleAlbums: computed.eligibleAlbums,
    });
    assert.equal(lyraArtist.ratedSongsCount, 2);
    assert.equal(lyraArtist.isLowSample, true, 'Lyra with <3 tracks flags low sample');

    const pending = getPendingAlbums(computed.allAlbums);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].title, 'Unfinished Echoes');
    assert.equal(pending[0].remainingToEligibility, 2); // ceil(6*0.5)=3, 3-1=2
    assert.equal(pending[0].remainingToComplete, 5); // 6-1=5

    // ---------------------------------------------------------------------------
    // 6. CONFIRMED RATING HISTORY & EVOLUTION CHART + NO FABRICATED PRE-HISTORY
    // ---------------------------------------------------------------------------
    assert.equal(bundle.ratingHistory.length, 7, '6 creates + 1 update; no duplicate when unchanged');
    const orbitalsEvolution = computeAlbumAverageEvolution(
      orbitals.canonicalAlbumKey,
      bundle.ratingHistory
    );
    assert.equal(orbitalsEvolution.length, 4);
    // Unfinished Echoes only has 1 real history event -> evolution returns [] (needs >=2)
    assert.equal(
      computeAlbumAverageEvolution(`sp-alb-${albumCId}`, bundle.ratingHistory).length,
      0
    );

    // ---------------------------------------------------------------------------
    // 7. PERSONAL REVIEWS API PERSISTENCE + MANUAL RATING GUARD
    // ---------------------------------------------------------------------------
    const rejectReviewOverride = await fetch(`${baseUrl}/api/rankings/reviews`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        entityType: 'album',
        canonicalEntityKey: orbitals.canonicalAlbumKey,
        shortReview: 'Trying to inject manual rating',
        rating: 10,
      }),
    });
    assert.equal(rejectReviewOverride.status, 400);
    const rejectJson = (await rejectReviewOverride.json()) as { error: string };
    assert.equal(rejectJson.error, 'MANUAL_ALBUM_RATING_FORBIDDEN');

    const saveAlbumReview = await fetch(`${baseUrl}/api/rankings/reviews`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        entityType: 'album',
        canonicalEntityKey: orbitals.canonicalAlbumKey,
        title: 'Orbitals',
        artistName: 'Solaris',
        shortReview: 'Lush synth textures and dynamic pacing.',
        favoriteMoments: 'Track 3 bridge into the final chorus.',
        longNotes: 'Standout production across the entire second half.',
      }),
    });
    assert.equal(saveAlbumReview.status, 200);

    const saveSongReview = await fetch(`${baseUrl}/api/rankings/reviews`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        entityType: 'song',
        canonicalEntityKey: resolveCanonicalTrackIdentity(t3).canonicalTrackKey,
        title: t3.title,
        artistName: 'Solaris',
        shortReview: 'Peak chorus drop.',
      }),
    });
    assert.equal(saveSongReview.status, 200);

    // Save extended preferences (Tier thresholds + showcase speed)
    const saveExtPref = await fetch(`${baseUrl}/api/rankings/preferences`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        extended: {
          showcaseSpeed: 'cinematic',
          showcaseSoundEnabled: false,
          tierListSortByRating: false,
          tierThresholds: { S: 9.2, A: 8.0, B: 6.5, C: 4.5 },
        },
      }),
    });
    assert.equal(saveExtPref.status, 200);

    // Reload bundle & confirm reviews + extended preferences persist
    const reloaded = (await (
      await fetch(`${baseUrl}/api/rankings`, { headers: { Cookie: cookie } })
    ).json()) as {
      reviews: RankingReviewRecord[];
      preferences: any;
    };
    assert.equal(reloaded.reviews.length, 2);
    assert.equal(reloaded.preferences.extended.showcaseSpeed, 'cinematic');
    assert.equal(reloaded.preferences.extended.showcaseSoundEnabled, false);
    assert.equal(reloaded.preferences.extended.tierThresholds.S, 9.2);

    // Delete song review
    const delReviewRes = await fetch(
      `${baseUrl}/api/rankings/reviews?entityType=song&key=${encodeURIComponent(
        resolveCanonicalTrackIdentity(t3).canonicalTrackKey
      )}`,
      { method: 'DELETE', headers }
    );
    assert.equal(delReviewRes.status, 200);

    // ---------------------------------------------------------------------------
    // 8. TOP N COUNTDOWN ORDERING (#N -> #1)
    // ---------------------------------------------------------------------------
    const countdownAlbums = buildTopNCountdown({
      targetType: 'albums',
      limit: 5,
      eligibleAlbums: computed.eligibleAlbums,
      songRatings: bundle.songRatings,
      albumsPrefs: DEFAULT_ALBUMS_RANKING_PREFS,
      songsPrefs: DEFAULT_SONGS_RANKING_PREFS,
    });
    assert.deepEqual(
      countdownAlbums.map((e) => e.rank),
      [2, 1],
      'Countdown orders entries from #N down to #1'
    );
    assert.equal(countdownAlbums[countdownAlbums.length - 1].title, 'Starlight');

    // Verify all Phase 2 & Redesign UI/util files exist
    for (const relPath of [
      'src/utils/rankingsExtendedLogic.ts',
      'src/utils/ratingColors.ts',
      'src/utils/showcasePalette.ts',
      'src/utils/showcaseAudio.ts',
      'src/components/rankings/VybeShowcaseModal.tsx',
      'src/components/rankings/RankingsAlbumDetailView.tsx',
      'src/components/rankings/RatingVisuals.tsx',
      'src/components/rankings/RankingsTierListSection.tsx',
      'src/components/rankings/RankingsCompareSection.tsx',
      'src/components/rankings/RankingsStatsSection.tsx',
      'src/components/rankings/ArtistRankingsModal.tsx',
      'src/components/rankings/RankingsPendingAlbumsSection.tsx',
      'src/components/rankings/RankingsHistorySection.tsx',
      'src/components/rankings/RankingsCountdownModal.tsx',
      'src/components/rankings/RankingsShareModal.tsx',
    ]) {
      assert(fs.existsSync(path.resolve(process.cwd(), relPath)), `Missing ${relPath}`);
    }

    // Verify V3 UI source invariants
    const ratingVisualsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/rankings/RatingVisuals.tsx'),
      'utf8'
    );
    assert(
      !ratingVisualsSrc.includes('Math.round'),
      'RatingVisuals must never snap the scale marker with Math.round'
    );
    assert(
      ratingVisualsSrc.includes('computeRatingScaleMarkerPosition'),
      'RatingVisuals must position marker using computeRatingScaleMarkerPosition'
    );

    const showcaseModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/rankings/VybeShowcaseModal.tsx'),
      'utf8'
    );
    const atmosphereSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/rankings/AlbumArtAtmosphere.tsx'),
      'utf8'
    );
    const shareModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/rankings/RankingsShareModal.tsx'),
      'utf8'
    );
    assert(
      showcaseModalSrc.includes('<AlbumArtAtmosphere') &&
        showcaseModalSrc.includes('backdrop-blur-[20px]') &&
        showcaseModalSrc.includes('md:grid-cols-2') &&
        atmosphereSrc.includes('vybe-showcase-artwork-bg') &&
        atmosphereSrc.includes('vybe-landing-grain-layer'),
      'VybeShowcaseModal must render AlbumArtAtmosphere, frosted glass card, and 2-col desktop tracklist'
    );
    assert(
      shareModalSrc.includes('drawCanvasAlbumArtAtmosphere') &&
        shareModalSrc.includes('computeRatingScaleMarkerPosition') &&
        shareModalSrc.includes("'compact'") &&
        shareModalSrc.includes("'square'"),
      'RankingsShareModal must render blurred album-art atmosphere, floored scale bar, and adaptive compact/square ratios'
    );

    const rankingsViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/views/RankingsView.tsx'),
      'utf8'
    );
    assert(
      rankingsViewSrc.includes('data-testid={`ranking-card-actions-${alb.canonicalAlbumKey}`}') &&
        rankingsViewSrc.includes('grid-cols-1 md:grid-cols-2 xl:grid-cols-3') &&
        !rankingsViewSrc.includes('flex-wrap items-center justify-between gap-2 pt-2.5'),
      'RankingsView must place card actions in a single unified horizontal footer bar'
    );

    console.log(
      `PASS: All VYBE Showcase & Rankings Phase 2 verification assertions succeeded (dbMode=${dbMode}).`
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL: VYBE Showcase verification failed:', err);
  process.exit(1);
});
