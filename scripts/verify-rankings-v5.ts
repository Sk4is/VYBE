import assert from 'node:assert/strict';
import type { Track } from '../src/types/music';
import type { ShowcaseTrackItem } from '../src/utils/rankingsExtendedLogic';
import {
  computeAudioExcerptWindow,
  evaluateCinematicVideoTimeline,
  findEligibleAlbumTracksForVideo,
  resolveVideoExportAudioEligibility,
  selectHighestRatedTrackForExport,
  summarizeFrameTimingIntervals,
  VIDEO_EXPORT_DURATION_MS,
  VIDEO_EXPORT_TOTAL_FRAMES,
} from '../src/utils/rankingsVideoExport';
import { computeAlbumVideoDimensions } from '../src/utils/rankingsVideoRenderer';
import { computeRatingScaleMarkerPosition } from '../src/components/rankings/RatingVisuals';

function makeItem(
  idx: number,
  title: string,
  ratingTenths: number | null,
  extra?: Partial<ShowcaseTrackItem>
): ShowcaseTrackItem {
  return {
    index: idx,
    canonicalTrackKey: `local-tr-${idx}`,
    discNumber: 1,
    trackNumber: idx + 1,
    title,
    artistName: 'Test Artist',
    durationSec: 210,
    rated: ratingTenths !== null,
    ratingTenths,
    score: ratingTenths !== null ? ratingTenths / 10 : null,
    category: null,
    trackSnapshot: null,
    ...extra,
  };
}

// 1. Highest-rated track selection strictly ignores play counts & ties break randomly
{
  const items: ShowcaseTrackItem[] = [
    makeItem(0, 'Most Played Song', 78, {
      trackSnapshot: { streamCount: 9999, sourceType: 'local', audioUrl: '/api/local-tracks/0/stream' },
    }),
    makeItem(1, 'Unrated Track', null),
    makeItem(2, 'Clear Highest Track', 94, {
      trackSnapshot: { streamCount: 1, sourceType: 'local', audioUrl: '/api/local-tracks/2/stream' },
    }),
    makeItem(3, 'Good Track', 86),
  ];

  const picked = selectHighestRatedTrackForExport(items);
  assert.equal(picked.track?.title, 'Clear Highest Track');
  assert.equal(picked.maxRatingTenths, 94);
  assert.equal(picked.wasTieBrokenRandomly, false);
  assert.equal(picked.tiedTracks.length, 1);

  const tiedItems: ShowcaseTrackItem[] = [
    makeItem(0, 'Lower Track', 75),
    makeItem(1, 'Tie Winner A', 92),
    makeItem(2, 'Tie Winner B', 92),
    makeItem(3, 'Tie Winner C', 92),
  ];

  const pickFirst = selectHighestRatedTrackForExport(tiedItems, () => 0.05);
  const pickMiddle = selectHighestRatedTrackForExport(tiedItems, () => 0.5);
  const pickLast = selectHighestRatedTrackForExport(tiedItems, () => 0.95);
  assert.equal(pickFirst.track?.title, 'Tie Winner A');
  assert.equal(pickMiddle.track?.title, 'Tie Winner B');
  assert.equal(pickLast.track?.title, 'Tie Winner C');
  assert.equal(pickMiddle.wasTieBrokenRandomly, true);
  assert.equal(pickMiddle.tiedTracks.length, 3);

  const emptyPick = selectHighestRatedTrackForExport([makeItem(0, 'Unrated', null)]);
  assert.equal(emptyPick.track, null);
}

// 2. Strict authorized audio eligibility: Local owned allowed, Spotify / External strictly denied
{
  const localSnapTrack = makeItem(0, 'Owned Demo', 95, {
    canonicalTrackKey: 'local-tr-abc',
    trackSnapshot: {
      id: 'loc-1',
      localTrackId: 'loc-1',
      sourceType: 'local',
      audioUrl: '/api/local-tracks/loc-1/stream?mt=tok123',
      highlightStartSec: 42,
    },
  });
  const localRes = resolveVideoExportAudioEligibility(localSnapTrack, []);
  assert.equal(localRes.eligible, true);
  assert.equal(localRes.sourceKind, 'local-owned');
  assert.equal(localRes.audioUrl, '/api/local-tracks/loc-1/stream?mt=tok123');
  assert.equal(localRes.highlightStartSec, 42);

  // Store resolution when snapshot didn't include audioUrl yet
  const localStoreTrack: Track = {
    id: 'loc-store-9',
    sourceType: 'local',
    title: 'Vault Cut',
    artistId: 'art-1',
    artistName: 'Test Artist',
    albumId: 'alb-1',
    albumTitle: 'Album One',
    trackNumber: 2,
    duration: 195,
    artwork: '',
    genre: 'Electronic',
    sourceLabel: 'Local',
    lyrics: null,
    audioUrl: '/api/local-tracks/loc-store-9/stream?mt=fresh',
    highlightStartSec: 30,
  };
  const matchedByStore = resolveVideoExportAudioEligibility(
    makeItem(1, 'Vault Cut', 90, { canonicalTrackKey: 'local-tr-vault' }),
    [localStoreTrack]
  );
  assert.equal(matchedByStore.eligible, true);
  assert.equal(matchedByStore.audioUrl, '/api/local-tracks/loc-store-9/stream?mt=fresh');

  // Spotify track must NEVER be audio-captured into exported video even with previewUrl
  const spotifyTrack = makeItem(2, 'Spotify Track', 98, {
    canonicalTrackKey: 'sp-tr-12345',
    trackSnapshot: {
      id: 'sp-12345',
      spotifyId: '12345',
      sourceType: 'spotify',
      previewUrl: 'https://p.scdn.co/mp3-preview/sample',
    },
  });
  const spRes = resolveVideoExportAudioEligibility(spotifyTrack, [localStoreTrack]);
  assert.equal(spRes.eligible, false);
  assert.equal(spRes.audioUrl, null);
  assert.equal(spRes.sourceKind, 'spotify-restricted');
  assert.equal(spRes.reasonCode, 'spotify-stream-restricted');

  // External YouTube / remote stream rejected cleanly
  const ytTrack = makeItem(3, 'External Track', 85, {
    canonicalTrackKey: 'ext-tr-1',
    trackSnapshot: {
      sourceType: 'external',
      youtubeVideoId: 'dQw4w9WgXcQ',
    },
  });
  const ytRes = resolveVideoExportAudioEligibility(ytTrack, []);
  assert.equal(ytRes.eligible, false);
  assert.equal(ytRes.audioUrl, null);
  assert.equal(ytRes.reasonCode, 'external-stream-restricted');

  // Mixed album fallback finder exposes alternate local tracks
  const alternatives = findEligibleAlbumTracksForVideo(
    [spotifyTrack, localSnapTrack, ytTrack],
    []
  );
  assert.equal(alternatives.length, 1);
  assert.equal(alternatives[0].track.title, 'Owned Demo');
}

// 3. 15s Excerpt window & bounds
{
  const withHighlight = computeAudioExcerptWindow(200, 64, 15);
  assert.equal(withHighlight.startSec, 64);
  assert.equal(withHighlight.playDurationSec, 15);

  const nearEndHighlight = computeAudioExcerptWindow(120, 114, 15);
  assert.equal(nearEndHighlight.startSec, 105);
  assert.equal(nearEndHighlight.playDurationSec, 15);

  const shortTrack = computeAudioExcerptWindow(9.4, null, 15);
  assert.equal(shortTrack.startSec, 0);
  assert.equal(shortTrack.playDurationSec, 9.4);
}

// 4. Unified 15s 4-stage timeline & honest speaker gating
{
  assert.equal(VIDEO_EXPORT_DURATION_MS, 15_000);
  assert.equal(VIDEO_EXPORT_TOTAL_FRAMES, 450);

  const albumSample = { averageScore: 8.62, formattedAverage: '8.62' };

  const tIntro = evaluateCinematicVideoTimeline(900, albumSample, {
    hasAudibleAudio: true,
  });
  assert.equal(tIntro.stage, 'intro');
  assert.ok(tIntro.backdropAlpha > 0.8);
  assert.equal(tIntro.speakerWavesActive, true);

  const tRevealMid = evaluateCinematicVideoTimeline(3300, albumSample, {
    hasAudibleAudio: false,
  });
  assert.equal(tRevealMid.stage, 'reveal');
  assert.ok(tRevealMid.scoreProgress > 0 && tRevealMid.scoreProgress < 1);
  assert.equal(tRevealMid.speakerWavesActive, false); // Honest: muted when silent

  const tPres = evaluateCinematicVideoTimeline(8500, albumSample, {
    hasAudibleAudio: true,
  });
  assert.equal(tPres.stage, 'presentation');
  assert.equal(tPres.counterText, '8.62');
  assert.equal(tPres.tracklistAlpha, 1);
  assert.equal(tPres.speakerWavesActive, true);

  // Floored scale category accuracy preserved inside animated video timeline
  const scalePos = computeRatingScaleMarkerPosition(tPres.animatedScore ?? 0);
  assert.equal(scalePos.activeCategory, 8);

  const tSettle = evaluateCinematicVideoTimeline(14_800, albumSample, {
    hasAudibleAudio: false,
  });
  assert.equal(tSettle.stage, 'settle');
  assert.ok(tSettle.settleEmphasis > 0.9);
  assert.equal(tSettle.counterText, '8.62');
  assert.equal(tSettle.speakerWavesActive, false);
}

// 5. Video aspect ratio dimensions + timing summary
{
  const sq = computeAlbumVideoDimensions('square', 12, true);
  assert.deepEqual(sq, { w: 720, h: 720 });
  const pt = computeAlbumVideoDimensions('portrait', 12, true);
  assert.deepEqual(pt, { w: 720, h: 1280 });
  const ls = computeAlbumVideoDimensions('landscape', 12, true);
  assert.deepEqual(ls, { w: 1280, h: 720 });
  const cpSmall = computeAlbumVideoDimensions('compact', 4, false);
  const cpLarge = computeAlbumVideoDimensions('compact', 18, true);
  assert.equal(cpSmall.w, 720);
  assert.equal(cpLarge.w, 720);
  assert.ok(cpLarge.h > cpSmall.h);
  assert.equal(cpSmall.h % 2, 0);
  assert.equal(cpLarge.h % 2, 0);

  const summary = summarizeFrameTimingIntervals([33.1, 33.4, 33.2, 34.0, 33.3]);
  assert.ok(summary.avgFrameIntervalMs >= 33 && summary.avgFrameIntervalMs <= 34);
  assert.equal(summary.maxFrameIntervalMs, 34);
}

// 6. Exported Card Typography, Track Row Alignment, Badge Sizing & 14-Track Multi-Ratio Layout
import fs from 'node:fs';
import path from 'node:path';
import {
  buildTrackBadgeFont,
  buildTrackNumFont,
  buildTrackTitleFont,
  computeTracklistGridLayout,
  computeTrackRowLayout,
  type ShareLayoutRatio,
} from '../src/utils/shareTrackRowLayout';

{
  // Build a realistic >=14-track album dataset with 2-digit numbers, long titles, and scores including 7.5, 8.2, 9.4, 10.0
  const fourteenTrackScores = [
    9.4, 8.2, 7.5, 10.0, 8.7, 9.1, 6.8,
    7.9, 8.5, 9.6, 7.2, 8.0, 9.0, 10.0,
  ];
  const longTitle = 'Welcome to the Rodeo — Extended Deluxe Edition (Live From Arena)';

  const containerConfigs: Record<
    ShareLayoutRatio,
    { containerW: number; availH: number; expectedTwoCols: boolean }
  > = {
    compact: { containerW: 1080 - 104 - 44, availH: 4000, expectedTwoCols: true },
    square: { containerW: 1080 - 104 - 44, availH: 390, expectedTwoCols: true },
    portrait: { containerW: 1080 - 128 - 48, availH: 752, expectedTwoCols: true },
    landscape: { containerW: 1920 - 136 - 580 - 32 - 56, availH: 722, expectedTwoCols: true },
  };

  for (const ratio of ['compact', 'square', 'portrait', 'landscape'] as ShareLayoutRatio[]) {
    const cfg = containerConfigs[ratio];
    const grid = computeTracklistGridLayout({
      ratio,
      trackCount: fourteenTrackScores.length,
      containerW: cfg.containerW,
      availH: cfg.availH,
      scale: 1,
    });

    assert.equal(
      grid.useTwoCols,
      cfg.expectedTwoCols,
      `${ratio}: 14 tracks should lay out cleanly in two columns`
    );
    assert.ok(grid.maxPerCol >= 7, `${ratio}: all 14 tracks (7 per col) must fit without clipping`);
    assert.ok(grid.rowH >= 44 && grid.rowH <= 64, `${ratio}: comfortable row height (${grid.rowH})`);
    assert.ok(grid.rowGap >= 8 && grid.rowGap <= 16, `${ratio}: clear gap between rows (${grid.rowGap})`);

    // Verify all rows in a column share identical numColX, titleX, badgeX, badgeW, badgeH
    const col0X = 52;
    const rowsInCol0 = [];
    for (let i = 0; i < 7; i += 1) {
      const m = computeTrackRowLayout({
        colX: col0X,
        rowY: 400 + grid.verticalOffsetY + i * (grid.rowH + grid.rowGap),
        colW: grid.colW,
        rowH: grid.rowH,
        scale: 1,
      });
      rowsInCol0.push(m);
    }

    const firstRow = rowsInCol0[0];
    assert.ok(
      firstRow.numToTitleGap >= 10 && firstRow.numToTitleGap <= 14,
      `${ratio}: numToTitleGap must be 10–14px (got ${firstRow.numToTitleGap})`
    );
    assert.ok(
      firstRow.titleToBadgeGap >= 12 && firstRow.titleToBadgeGap <= 16,
      `${ratio}: titleToBadgeGap must be 12–16px (got ${firstRow.titleToBadgeGap})`
    );
    assert.ok(firstRow.numColW >= 28, `${ratio}: fixed-width num column >= 28px`);
    assert.ok(firstRow.badgeW >= 62, `${ratio}: rating badge width >= 62px to fit 10.0 comfortably`);
    assert.ok(firstRow.badgeH >= 26, `${ratio}: rating badge height >= 26px`);
    assert.equal(
      firstRow.badgeX + firstRow.badgeW,
      col0X + grid.colW - firstRow.padX,
      `${ratio}: rating badge must align cleanly to the inner right edge`
    );
    assert.ok(
      firstRow.titleMaxW >= 220,
      `${ratio}: adequate space for song title before truncation (${firstRow.titleMaxW}px, sample="${longTitle.slice(0, 20)}")`
    );

    for (const r of rowsInCol0) {
      assert.equal(r.numColX, firstRow.numColX, `${ratio}: aligned track number column`);
      assert.equal(r.titleX, firstRow.titleX, `${ratio}: aligned song title start X`);
      assert.equal(r.badgeX, firstRow.badgeX, `${ratio}: aligned rating badge X`);
      assert.equal(r.badgeW, firstRow.badgeW, `${ratio}: uniform rating badge width`);
      assert.equal(r.badgeH, firstRow.badgeH, `${ratio}: uniform rating badge height`);
      assert.equal(
        r.titleX + r.titleMaxW + r.titleToBadgeGap,
        r.badgeX,
        `${ratio}: title truncation boundary never collides with badge`
      );
    }
  }

  // Verify 720p video renderer scale matches proportional separation with zero collisions
  const videoRow = computeTrackRowLayout({
    colX: 48,
    rowY: 320,
    colW: 300,
    rowH: 32,
    scale: 720 / 1080,
  });
  assert.ok(videoRow.numToTitleGap >= 8);
  assert.ok(videoRow.titleToBadgeGap >= 9);
  assert.ok(videoRow.titleMaxW > 120);
  assert.ok(buildTrackNumFont(videoRow.numFontSize).includes('Outfit'));
  assert.ok(buildTrackTitleFont(videoRow.titleFontSize).includes('Plus Jakarta Sans'));
  assert.ok(buildTrackBadgeFont(videoRow.badgeFontSize).includes('Outfit'));

  // Verify RankingsShareModal awaits document.fonts.ready and uses identical canvas output for preview & download
  const shareModalSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/rankings/RankingsShareModal.tsx'),
    'utf8'
  );
  assert.ok(
    shareModalSource.includes('document.fonts?.ready'),
    'RankingsShareModal must wait for web fonts before measuring & drawing Canvas track rows'
  );
  assert.ok(
    shareModalSource.includes('computeTrackRowLayout') &&
      shareModalSource.includes('computeTracklistGridLayout') &&
      shareModalSource.includes('measureRowWidthsForTracklist'),
    'RankingsShareModal must compute track rows via unified shareTrackRowLayout helpers'
  );
  assert.ok(
    shareModalSource.includes('src={previewUrl}') &&
      shareModalSource.includes('link.href = previewUrl'),
    'Preview <img> and PNG download must use the exact same rendered Canvas PNG data URL'
  );

  const videoRendererSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/rankingsVideoRenderer.ts'),
    'utf8'
  );
  assert.ok(
    videoRendererSource.includes('computeTrackRowLayout') &&
      videoRendererSource.includes('computeTracklistGridLayout'),
    'rankingsVideoRenderer must share the same track row typography & grid alignment layout'
  );
}

console.log('verify-rankings-v5: ALL ASSERTIONS PASSED');

