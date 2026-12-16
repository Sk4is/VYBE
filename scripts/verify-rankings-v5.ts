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

console.log('verify-rankings-v5: ALL ASSERTIONS PASSED');
