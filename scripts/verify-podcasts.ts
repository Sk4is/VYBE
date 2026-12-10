import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-podcasts-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-podcasts-test.db');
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

function buildLargePodcastRssFixture(count = 230): string {
  const items: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const pubDate = new Date(Date.UTC(2026, 0, 1) + (count - i) * 86_400_000).toUTCString();
    const videoPart =
      i === 1
        ? `<enclosure url="https://cdn.example.org/pod/ep-${i}.mp3" length="123456" type="audio/mpeg"/>
           <enclosure url="https://cdn.example.org/pod/ep-${i}.mp4" length="987654" type="video/mp4"/>
           <enclosure url="https://cdn.example.org/pod/ep-${i}.m3u8" length="0" type="application/vnd.apple.mpegurl"/>
           <description><![CDATA[<p>Episode <strong>${i}</strong> intro &amp; summary</p><script>alert(1)</script><br/>Watch at https://youtu.be/dQw4w9WgXcQ]]></description>`
        : `<enclosure url="https://cdn.example.org/pod/ep-${i}.mp3" length="123456" type="audio/mpeg"/>
           <description><![CDATA[<p>Clean description for episode ${i}</p><style>body{}</style>]]></description>`;
    items.push(`
      <item>
        <title>Episode ${i}: Science &amp; Sound</title>
        <guid>guid-ep-${i}</guid>
        <pubDate>${pubDate}</pubDate>
        <itunes:duration>00:${String((i % 45) + 10).padStart(2, '0')}:15</itunes:duration>
        <itunes:episode>${count - i + 1}</itunes:episode>
        ${videoPart}
      </item>
    `);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
    <channel>
      <title>VYBE Test Science Show</title>
      <itunes:author>Studio Lab</itunes:author>
      <itunes:summary><![CDATA[<p>Deep science &amp; audio storytelling.</p>]]></itunes:summary>
      <itunes:image href="https://cdn.example.org/pod/cover.jpg"/>
      <itunes:category text="Science"/>
      <language>en-us</language>
      ${items.join('\n')}
    </channel>
  </rss>`;
}

async function run() {
  const { ensureDatabaseReady } = await import('../server/db.ts');
  await ensureDatabaseReady();

  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const {
    buildPodcastVideoCacheKey,
    buildYoutubeSearchQueries,
    getCachedPodcastVideo,
    parsePodcastRssXml,
    registerPodcastRoutes,
    saveCachedPodcastVideo,
    scoreYoutubeEpisodeMatch,
    validateSafePublicFeedUrl,
  } = await import('../server/podcasts.ts');
  const { validateSafeImageUrl } = await import('../server/imageProxy.ts');
  const { registerReplayRoutes } = await import('../server/replay.ts');

  // 1. RSS Parser Unit Checks (>200 episodes, video enclosure, YouTube ID, HTML sanitization)
  const rssXml = buildLargePodcastRssFixture(230);
  const parsed = parsePodcastRssXml(rssXml, {
    feedUrl: 'https://feeds.example.org/science.xml',
    podcastId: 'rss-test-science',
  });
  assert.equal(parsed.show.title, 'VYBE Test Science Show');
  assert.equal(parsed.show.publisher, 'Studio Lab');
  assert.equal(parsed.episodes.length, 230, 'Must parse >200 episodes completely');

  const ep1 = parsed.episodes[0];
  assert.equal(ep1.hasVideo, true);
  assert.equal(ep1.videoUrl, 'https://cdn.example.org/pod/ep-1.mp4');
  assert.equal(ep1.videoType, 'video/mp4');
  assert.equal(ep1.youtubeVideoId, 'dQw4w9WgXcQ');
  assert.equal(ep1.description.includes('<script>'), false);
  assert.equal(ep1.description.includes('<p>'), false);
  assert(ep1.description.includes('Episode 1 intro & summary'));

  // 2. SSRF URL Validation Checks
  for (const dangerousUrl of [
    'http://127.0.0.1/feed.xml',
    'http://localhost:3000/feed.xml',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.1/internal.xml',
    'ftp://example.org/feed.xml',
    'https://user:pass@example.org/feed.xml',
  ]) {
    const check = validateSafePublicFeedUrl(dangerousUrl);
    assert.equal(check.ok, false, `Expected SSRF rejection for ${dangerousUrl}`);
  }
  assert.equal(
    validateSafePublicFeedUrl('https://feeds.example.org/podcast.xml').ok,
    true
  );

  // 3. Spin up local Express app for API integration tests (Progress, Library, Heartbeat, Replay)
  const app = express();
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/podcasts')) {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  const allowLocalOrigin = (req: express.Request) => {
    const origin = String(req.headers.origin || '');
    return !origin || origin.startsWith('http://127.0.0.1');
  };

  registerAuthAndAccountRoutes(app, {
    assertAllowedPostOrigin: allowLocalOrigin,
    clearSpotifyCachesForUser: () => {},
    clearLegacySpotifyCookie: () => {},
  });
  registerPodcastRoutes(app, allowLocalOrigin);
  registerReplayRoutes(app, allowLocalOrigin);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Register & verify auth cookie
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'podcast_tester@vybe.test',
        displayName: 'Podcast Tester',
        password: 'PodcastSecurePassword123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractSessionCookie(regRes.headers);
    assert(cookie.includes('vybe_sid='));

    // Unauthenticated guard check
    const unauthLib = await fetch(`${baseUrl}/api/podcasts/library`);
    assert.equal(unauthLib.status, 401);

    // Search validation check
    const emptySearch = await fetch(`${baseUrl}/api/podcasts/search`, {
      headers: { Cookie: cookie },
    });
    assert.equal(emptySearch.status, 400);

    // Follow & Saved Episode persistence
    const followRes = await fetch(`${baseUrl}/api/podcasts/follow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        podcastId: parsed.show.id,
        feedUrl: parsed.show.feedUrl,
        title: parsed.show.title,
        publisher: parsed.show.publisher,
        artwork: parsed.show.artwork,
        description: parsed.show.description,
        categories: ['Science'],
        episodeCount: 230,
      }),
    });
    assert.equal(followRes.status, 200);

    const saveEpRes = await fetch(`${baseUrl}/api/podcasts/saved-episodes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        publisher: ep1.publisher,
        feedUrl: ep1.feedUrl,
        title: ep1.title,
        description: ep1.description,
        artwork: ep1.artwork,
        enclosureUrl: ep1.enclosureUrl,
        durationSec: ep1.durationSec,
      }),
    });
    assert.equal(saveEpRes.status, 200);

    // Progress persistence + monotonic stale guard + transient zero-reset guard + forceRestart
    const tNewer = Date.now();
    const tOlder = tNewer - 20_000;

    const progSave1 = await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeTitle: ep1.title,
        artwork: ep1.artwork,
        enclosureUrl: ep1.enclosureUrl,
        feedUrl: ep1.feedUrl,
        positionSec: 320,
        durationSec: 1800,
        clientUpdatedAt: tNewer,
      }),
    });
    assert.equal(progSave1.status, 200);
    const progJson1 = (await progSave1.json()) as {
      ok: boolean;
      progress: { positionSec: number; completed: boolean };
    };
    assert.equal(progJson1.progress.positionSec, 320);
    assert.equal(progJson1.progress.completed, false);

    // Out-of-order stale write MUST be ignored
    const staleRes = await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeTitle: ep1.title,
        positionSec: 45,
        durationSec: 1800,
        clientUpdatedAt: tOlder,
      }),
    });
    assert.equal(staleRes.status, 200);
    const staleJson = (await staleRes.json()) as {
      ignoredStale?: boolean;
      progress: { positionSec: number };
    };
    assert.equal(staleJson.ignoredStale, true);
    assert.equal(staleJson.progress.positionSec, 320);

    // Transient 0-second reset when duration=0 MUST be ignored
    const zeroResetRes = await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeTitle: ep1.title,
        positionSec: 0,
        durationSec: 0,
        clientUpdatedAt: tNewer + 500,
      }),
    });
    assert.equal(zeroResetRes.status, 200);
    const zeroJson = (await zeroResetRes.json()) as {
      ignoredZeroReset?: boolean;
      progress: { positionSec: number };
    };
    assert.equal(zeroJson.ignoredZeroReset, true);
    assert.equal(zeroJson.progress.positionSec, 320);

    // Explicit forceRestart MUST allow resetting to 0
    const restartRes = await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeTitle: ep1.title,
        positionSec: 0,
        durationSec: 1800,
        forceRestart: true,
        clientUpdatedAt: tNewer + 1000,
      }),
    });
    assert.equal(restartRes.status, 200);
    const restartJson = (await restartRes.json()) as {
      progress: { positionSec: number };
    };
    assert.equal(restartJson.progress.positionSec, 0);

    // Update second episode progress so it appears in continueListening & completed count
    const ep2 = parsed.episodes[1];
    await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep2.id,
        podcastId: ep2.podcastId,
        podcastTitle: ep2.podcastTitle,
        episodeTitle: ep2.title,
        enclosureUrl: ep2.enclosureUrl,
        feedUrl: ep2.feedUrl,
        positionSec: 1750,
        durationSec: 1800,
      }),
    });

    // Update ep1 to 180s for continueListening verification
    await fetch(`${baseUrl}/api/podcasts/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        episodeId: ep1.id,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeTitle: ep1.title,
        enclosureUrl: ep1.enclosureUrl,
        feedUrl: ep1.feedUrl,
        positionSec: 180,
        durationSec: 1800,
        clientUpdatedAt: Date.now() + 2000,
      }),
    });

    const libRes = await fetch(`${baseUrl}/api/podcasts/library`, {
      headers: { Cookie: cookie },
    });
    assert.equal(libRes.status, 200);
    const libJson = (await libRes.json()) as {
      followed: Array<{ podcastId: string }>;
      savedEpisodes: Array<{ episodeId: string }>;
      continueListening: Array<{ episodeId: string; positionSec: number }>;
    };
    assert.equal(libJson.followed[0]?.podcastId, parsed.show.id);
    assert.equal(libJson.savedEpisodes[0]?.episodeId, ep1.id);
    assert.equal(libJson.continueListening.length, 1);
    assert.equal(libJson.continueListening[0]?.episodeId, ep1.id);
    assert.equal(libJson.continueListening[0]?.positionSec, 180);

    // Podcast listening heartbeat & Replay isolation (music totals stay 0!)
    const now = Date.now();
    const hbNonce = 'pod-nonce-12345678';
    const hbRes = await fetch(`${baseUrl}/api/podcasts/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        sessionNonce: hbNonce,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        publisher: ep1.publisher,
        episodeId: ep1.id,
        episodeTitle: ep1.title,
        listenedMs: 45_000,
        episodeDurationMs: 1_800_000,
        startedAt: now - 45_000,
        endedAt: now,
        isNewPlay: true,
      }),
    });
    assert.equal(hbRes.status, 200);
    const hbJson = (await hbRes.json()) as { recorded: boolean; listenedMs: number };
    assert.equal(hbJson.recorded, true);
    assert.equal(hbJson.listenedMs, 45_000);

    // Duplicate nonce MUST deduplicate
    const dupHbRes = await fetch(`${baseUrl}/api/podcasts/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        sessionNonce: hbNonce,
        podcastId: ep1.podcastId,
        podcastTitle: ep1.podcastTitle,
        episodeId: ep1.id,
        episodeTitle: ep1.title,
        listenedMs: 45_000,
      }),
    });
    const dupHbJson = (await dupHbRes.json()) as {
      recorded: boolean;
      deduplicated?: boolean;
    };
    assert.equal(dupHbJson.recorded, false);
    assert.equal(dupHbJson.deduplicated, true);

    // Replay summary aggregates podcastStats separately from music totals
    const replayRes = await fetch(`${baseUrl}/api/replay/summary?range=all`, {
      headers: { Cookie: cookie },
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as {
      totals: { listenedMs: number; plays: number };
      podcastStats: {
        totalListenedMs: number;
        weeklyListenedMs: number;
        monthlyListenedMs: number;
        totalPlays: number;
        completedEpisodes: number;
        uniquePodcasts: number;
        dailySeries: Array<{ dayKey: string; listenedMs: number }>;
        topPodcasts: Array<{ podcastId: string; listenedMs: number }>;
        topEpisodes: Array<{ episodeId: string; listenedMs: number }>;
      };
    };
    assert.equal(replayJson.totals.listenedMs, 0, 'Podcasts must not pollute music Replay totals');
    assert.equal(replayJson.totals.plays, 0);
    assert.equal(replayJson.podcastStats.totalListenedMs, 45_000);
    assert.equal(replayJson.podcastStats.weeklyListenedMs, 45_000);
    assert.equal(replayJson.podcastStats.monthlyListenedMs, 45_000);
    assert.equal(replayJson.podcastStats.totalPlays, 1);
    assert.equal(replayJson.podcastStats.completedEpisodes, 1);
    assert.equal(replayJson.podcastStats.uniquePodcasts, 1);
    assert.equal(replayJson.podcastStats.dailySeries.length, 1);
    assert.equal(replayJson.podcastStats.topPodcasts[0]?.podcastId, ep1.podcastId);
    assert.equal(replayJson.podcastStats.topEpisodes[0]?.episodeId, ep1.id);

    // 4. Video resolution endpoint (/api/podcasts/resolve-video)
    const prevYtKey = process.env.YOUTUBE_API_KEY;
    delete process.env.YOUTUBE_API_KEY;
    try {
      const badOriginResolve = await fetch(`${baseUrl}/api/podcasts/resolve-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
        body: JSON.stringify({ episodeId: 'ep-x', episodeTitle: 'Test' }),
      });
      assert.equal(badOriginResolve.status, 403);

      const badPayloadResolve = await fetch(`${baseUrl}/api/podcasts/resolve-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
        body: JSON.stringify({ episodeId: 'ep-x' }),
      });
      assert.equal(badPayloadResolve.status, 400);

      // Direct HLS + YouTube + Spotify URI -> Spotify audio-only URI must NEVER produce fake spotify-embed video
      const multiResolveRes = await fetch(`${baseUrl}/api/podcasts/resolve-video`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: baseUrl,
        },
        body: JSON.stringify({
          episodeId: 'ep-multi-hls-1',
          podcastId: 'show-1',
          podcastTitle: 'Tech Talks',
          episodeTitle: 'Episode HLS',
          videoUrl: 'https://cdn.example.org/live/ep1.m3u8',
          videoType: 'application/vnd.apple.mpegurl',
          youtubeVideoId: 'dQw4w9WgXcQ',
          spotifyEpisodeUri: 'spotify:episode:512ojhOuo1ktJprKbVcKyQ',
        }),
      });
      assert.equal(multiResolveRes.status, 200);
      const multiJson = (await multiResolveRes.json()) as {
        hasPlayableVideo: boolean;
        recommendedSourceId: string | null;
        spotifyStatus: string;
        sources: Array<{
          id: string;
          type: string;
          videoId?: string;
        }>;
      };
      assert.equal(multiJson.hasPlayableVideo, true);
      assert.equal(multiJson.sources.some((s) => s.type === 'rss-hls'), true);
      assert.equal(multiJson.sources.some((s) => s.type === 'youtube' && s.videoId === 'dQw4w9WgXcQ'), true);
      assert.equal(
        multiJson.sources.some((s) => s.type === 'spotify-embed'),
        false,
        'Audio-only Spotify embed must never be returned as a playable video source'
      );
      assert.equal(multiJson.spotifyStatus, 'audio-only');
      assert.equal(multiJson.sources[0]?.type, 'rss-hls');

      // Audio-only episode even WITH a Spotify URI -> honest unavailable response & zero black-screen sources
      const noVidRes = await fetch(`${baseUrl}/api/podcasts/resolve-video`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: baseUrl,
        },
        body: JSON.stringify({
          episodeId: 'ep-audio-only-1',
          podcastId: 'show-audio',
          podcastTitle: 'Audio Only Unrelated Show',
          episodeTitle: 'Zzzyxx Audio Only Ep 999 Unlisted',
          durationSec: 2400,
          spotifyEpisodeUri: 'spotify:episode:512ojhOuo1ktJprKbVcKyQ',
        }),
      });
      assert.equal(noVidRes.status, 200);
      const noVidJson = (await noVidRes.json()) as {
        hasPlayableVideo: boolean;
        spotifyStatus: string;
        sources: Array<unknown>;
        notice: string | null;
      };
      assert.equal(noVidJson.hasPlayableVideo, false);
      assert.equal(noVidJson.spotifyStatus, 'audio-only');
      assert.equal(noVidJson.sources.length, 0);
      assert.equal(
        noVidJson.notice,
        'Este episodio no tiene una versión en vídeo disponible.'
      );

      // 5. YouTube matching precision checks (official full episode vs short clip vs wrong episode #)
      const exactMatchScore = scoreYoutubeEpisodeMatch(
        {
          episodeTitle:
            'Black Mango #63 — LA TERRIBLE CUBA | Fidel Castro | EL horror de nacer y morir en una CÁRCEL',
          podcastTitle: 'Black Mango Podcast',
          publisher: 'Black Mango',
          durationSec: 8452,
          episodeNumber: 63,
          officialChannelId: 'UCL1ITQtr7ogwPN-5w96kG7Q',
        },
        {
          videoTitle:
            'Black Mango #63 - LA TERRIBLE CUBA | Fidel Castro | EL horror de nacer y morir en una CÁRCEL',
          channelTitle: 'Black Mango',
          channelId: 'UCL1ITQtr7ogwPN-5w96kG7Q',
          durationSec: 8453,
          embeddable: true,
        }
      );
      assert(
        exactMatchScore >= 0.85,
        `Expected high score for exact official match, got ${exactMatchScore}`
      );

      const shortClipScore = scoreYoutubeEpisodeMatch(
        {
          episodeTitle:
            'Black Mango #63 — LA TERRIBLE CUBA | Fidel Castro | EL horror de nacer y morir en una CÁRCEL',
          podcastTitle: 'Black Mango Podcast',
          publisher: 'Black Mango',
          durationSec: 8452,
          episodeNumber: 63,
          officialChannelId: 'UCL1ITQtr7ogwPN-5w96kG7Q',
        },
        {
          videoTitle: 'La terrible Cuba de Fidel Castro (Clip)',
          channelTitle: 'Random Clips',
          channelId: 'UCotherChannel123',
          durationSec: 185,
          embeddable: true,
        }
      );
      assert(
        shortClipScore < 0.56,
        `Expected short clip rejection (< 0.56), got ${shortClipScore}`
      );

      const wrongEpScore = scoreYoutubeEpisodeMatch(
        {
          episodeTitle:
            'Black Mango #63 — LA TERRIBLE CUBA | Fidel Castro | EL horror de nacer y morir en una CÁRCEL',
          podcastTitle: 'Black Mango Podcast',
          publisher: 'Black Mango',
          durationSec: 8452,
          episodeNumber: 63,
          officialChannelId: 'UCL1ITQtr7ogwPN-5w96kG7Q',
        },
        {
          videoTitle: 'Black Mango #64 — Otra Historia Completa',
          channelTitle: 'Black Mango',
          channelId: 'UCL1ITQtr7ogwPN-5w96kG7Q',
          durationSec: 8200,
          embeddable: true,
        }
      );
      assert(
        wrongEpScore < 0.56,
        `Expected wrong episode #64 rejection (< 0.56), got ${wrongEpScore}`
      );

      // 6. Multi-query YouTube discovery, persistent DB cache & SSRF-safe podcast image proxy
      const wildQueries = buildYoutubeSearchQueries({
        podcastTitle: 'The Wild Project',
        episodeTitle: 'The Wild Project #395 - Bruno Sol & Marc Vidal hablan sobre el futuro',
        publisher: 'Jordi Wild',
        episodeNumber: 395,
      });
      assert(
        wildQueries.generalQueries.some((q) => /The Wild Project\s+395\b/i.test(q)),
        `Expected show + number query variant, got ${JSON.stringify(wildQueries)}`
      );
      assert(
        wildQueries.generalQueries.some((q) => /Bruno Sol/i.test(q)),
        `Expected guest query variant for Bruno Sol, got ${JSON.stringify(wildQueries)}`
      );
      assert(
        wildQueries.channelQueries.some((q) => /^395\b/.test(q)),
        `Expected channel query starting with episode number 395, got ${JSON.stringify(wildQueries)}`
      );

      const wildMatchScore = scoreYoutubeEpisodeMatch(
        {
          episodeTitle: 'The Wild Project #395 - Bruno Sol & Marc Vidal hablan sobre el futuro',
          podcastTitle: 'The Wild Project',
          publisher: 'Jordi Wild',
          durationSec: 9600,
          episodeNumber: 395,
        },
        {
          videoTitle: 'The Wild Project #395 - Bruno Sol & Marc Vidal (Episodio Completo)',
          channelTitle: 'The Wild Project',
          durationSec: 9580,
          embeddable: true,
        }
      );
      assert(
        wildMatchScore >= 0.72,
        `Expected strong score for Wild Project #395 match, got ${wildMatchScore}`
      );

      // Persistent DB cache checks: never cache api_key_missing or error, DO cache matched/no-match
      const transientKey = buildPodcastVideoCacheKey({
        episodeId: 'ep-cache-transient',
        podcastTitle: 'Test Show',
        episodeTitle: 'Transient Error Ep',
      });
      const savedApiMissing = await saveCachedPodcastVideo({
        cacheKey: transientKey,
        episodeId: 'ep-cache-transient',
        podcastTitle: 'Test Show',
        episodeTitle: 'Transient Error Ep',
        payload: {
          episodeId: 'ep-cache-transient',
          hasPlayableVideo: false,
          recommendedSourceId: null,
          selectionRequired: false,
          spotifyStatus: 'no-match',
          youtubeStatus: 'api_key_missing',
          sources: [],
          youtubeCandidates: [],
          notice: 'No API key',
        },
      });
      assert.equal(savedApiMissing, false, 'Must never persist api_key_missing to cache');
      assert.equal(await getCachedPodcastVideo(transientKey), null);

      const confirmedKey = buildPodcastVideoCacheKey({
        episodeId: 'ep-cache-confirmed',
        podcastTitle: 'The Wild Project',
        episodeTitle: 'The Wild Project #395 - Bruno Sol',
      });
      const savedMatch = await saveCachedPodcastVideo({
        cacheKey: confirmedKey,
        episodeId: 'ep-cache-confirmed',
        podcastId: 'show-twp',
        podcastTitle: 'The Wild Project',
        episodeTitle: 'The Wild Project #395 - Bruno Sol',
        payload: {
          episodeId: 'ep-cache-confirmed',
          hasPlayableVideo: true,
          recommendedSourceId: 'yt-abc123def45',
          selectionRequired: false,
          spotifyStatus: 'no-match',
          youtubeStatus: 'matched',
          sources: [
            {
              id: 'yt-abc123def45',
              type: 'youtube',
              url: 'https://www.youtube.com/watch?v=abc123def45',
              label: 'YouTube',
              providerName: 'YouTube',
              videoId: 'abc123def45',
              verified: true,
              confidence: 0.94,
            },
          ],
          youtubeCandidates: [],
          notice: null,
        },
      });
      assert.equal(savedMatch, true);
      const cachedRead = await getCachedPodcastVideo(confirmedKey);
      assert.equal(cachedRead?.hasPlayableVideo, true);
      assert.equal(cachedRead?.sources[0]?.videoId, 'abc123def45');

      // /api/podcasts/resolve-video serves DB cache when present and bypasses on forceRefresh
      const cachedEndpointRes = await fetch(`${baseUrl}/api/podcasts/resolve-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
        body: JSON.stringify({
          episodeId: 'ep-cache-confirmed',
          podcastId: 'show-twp',
          podcastTitle: 'The Wild Project',
          episodeTitle: 'The Wild Project #395 - Bruno Sol',
        }),
      });
      assert.equal(cachedEndpointRes.status, 200);
      const cachedEndpointJson = (await cachedEndpointRes.json()) as {
        hasPlayableVideo: boolean;
        sources: Array<{ videoId?: string }>;
      };
      assert.equal(cachedEndpointJson.hasPlayableVideo, true);
      assert.equal(cachedEndpointJson.sources[0]?.videoId, 'abc123def45');

      // Image proxy allowPublicHttps vs strict SSRF protections
      assert.equal(
        validateSafeImageUrl('https://cdn.podcast-host.example.com/art.jpg').ok,
        false,
        'Default allowlist must still reject non-allowlisted host'
      );
      assert.equal(
        validateSafeImageUrl('https://cdn.podcast-host.example.com/art.jpg', {
          allowPublicHttps: true,
        }).ok,
        true,
        'allowPublicHttps must allow verified public podcast CDN URLs'
      );
      for (const unsafeImg of [
        'http://cdn.podcast-host.example.com/art.jpg',
        'https://localhost/art.jpg',
        'https://metadata.internal/art.jpg',
        'https://127.0.0.1/art.jpg',
        'https://169.254.169.254/latest/meta-data',
      ]) {
        assert.equal(
          validateSafeImageUrl(unsafeImg, { allowPublicHttps: true }).ok,
          false,
          `allowPublicHttps must still reject SSRF target ${unsafeImg}`
        );
      }
    } finally {
      if (prevYtKey !== undefined) {
        process.env.YOUTUBE_API_KEY = prevYtKey;
      }
    }

    console.log('ALL PODCAST VERIFICATION CHECKS PASSED!');
  } finally {
    server.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('Podcast verification failed:', err);
  process.exit(1);
});
