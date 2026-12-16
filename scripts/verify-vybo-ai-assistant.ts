import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import type { SpotifyServerGateway } from '../server/spotifyGateway.ts';
import type { VyboInteractionsClient, VyboInteractionResponse } from '../server/vybo.ts';
import { tryDeterministicParse } from '../src/services/vyboDeterministicParser.ts';
import {
  executeVyboAssistantPayload,
  type VyboActionContext,
} from '../src/services/vyboActionExecutor.ts';
import type {
  Playlist,
  Track,
  VybeSettings,
  VyboAssistantResponsePayload,
  VyboRankingsTarget,
} from '../src/types/music.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-vybo-ai-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-ai-test.db');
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

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artistName: string }): Track {
  return {
    sourceType: 'spotify',
    artistId: overrides.artistId || `art-${overrides.artistName.toLowerCase().replace(/\s+/g, '-')}`,
    albumId: overrides.albumId || 'alb-default',
    albumTitle: overrides.albumTitle || 'Default Album',
    trackNumber: overrides.trackNumber ?? 1,
    duration: overrides.duration ?? 205,
    artwork: 'https://example.com/art.jpg',
    genre: overrides.genre || 'Melodic Rap',
    releaseDate: overrides.releaseDate || '2019-06-14',
    sourceLabel: 'Spotify',
    lyrics: null,
    isPlayable: overrides.isPlayable !== false,
    spotifyId: overrides.spotifyId || overrides.id.replace(/^sp-trk-/, ''),
    spotifyUri: `spotify:track:${overrides.spotifyId || overrides.id.replace(/^sp-trk-/, '')}`,
    popularity: overrides.popularity ?? 78,
    isrc: overrides.isrc,
    ...overrides,
  };
}

const CATALOG_TRACKS: Track[] = [
  makeTrack({
    id: 'sp-trk-mel17',
    title: 'Neon Nights',
    artistId: 'art-polo',
    artistName: 'Polo Dusk',
    albumId: 'sp-alb-aurora',
    albumTitle: 'Aurora Tape',
    releaseDate: '2017-11-03',
    genre: 'Melodic Rap',
    popularity: 85,
    isrc: 'USMEL1700001',
  }),
  makeTrack({
    id: 'sp-trk-mel19',
    title: 'Silver Rain',
    artistId: 'art-polo',
    artistName: 'Polo Dusk',
    albumId: 'sp-alb-aurora',
    albumTitle: 'Aurora Tape',
    releaseDate: '2019-05-10',
    genre: 'Melodic Rap',
    popularity: 90,
    isrc: 'USMEL1900002',
  }),
  makeTrack({
    id: 'sp-trk-mel20',
    title: 'Afterglow Drive',
    artistId: 'art-luna',
    artistName: 'Luna Wave',
    albumId: 'sp-alb-midnight',
    albumTitle: 'Midnight City',
    releaseDate: '2020-08-21',
    genre: 'Melodic Rap',
    popularity: 88,
    isrc: 'USMEL2000003',
  }),
  makeTrack({
    id: 'sp-trk-low19',
    title: 'Flatline Beat',
    artistId: 'art-polo',
    artistName: 'Polo Dusk',
    albumId: 'sp-alb-aurora',
    albumTitle: 'Aurora Tape',
    releaseDate: '2019-05-10',
    genre: 'Melodic Rap',
    popularity: 50,
    isrc: 'USLOW1900004',
  }),
  makeTrack({
    id: 'sp-trk-out23',
    title: 'Future Echo',
    artistId: 'art-luna',
    artistName: 'Luna Wave',
    albumId: 'sp-alb-future',
    albumTitle: 'Future Echoes',
    releaseDate: '2023-03-11',
    genre: 'Melodic Rap',
    popularity: 92,
    isrc: 'USOUT2300005',
  }),
  makeTrack({
    id: 'sp-trk-disc19',
    title: 'Skyline Drift',
    artistId: 'art-kairo',
    artistName: 'Kairo Skies',
    albumId: 'sp-alb-sky',
    albumTitle: 'Skyline LP',
    releaseDate: '2019-09-15',
    genre: 'Melodic Rap',
    popularity: 84,
    isrc: 'USDSC1900006',
  }),
  makeTrack({
    id: 'sp-trk-dup-silver',
    title: 'Silver Rain (Single)',
    artistId: 'art-polo',
    artistName: 'Polo Dusk',
    albumId: 'sp-alb-single',
    albumTitle: 'Silver Rain',
    releaseDate: '2019-05-10',
    genre: 'Melodic Rap',
    popularity: 79,
    isrc: 'USMEL1900002', // Exact same ISRC as sp-trk-mel19!
  }),
  makeTrack({
    id: 'sp-trk-discovery-fresh',
    title: 'Velvet Horizon',
    artistId: 'art-kairo',
    artistName: 'Kairo Skies',
    albumId: 'sp-alb-horizon',
    albumTitle: 'Horizon Nights',
    releaseDate: '2022-04-18',
    genre: 'Melodic Rap',
    popularity: 87,
    isrc: 'USVEL2200007',
  }),
];

async function run() {
  // 1. Parser boundary tests
  assert.equal(tryDeterministicParse('pausa', 'es')?.playbackCommand, 'pause');
  assert.equal(tryDeterministicParse('siguiente', 'es')?.playbackCommand, 'next');
  assert.equal(tryDeterministicParse('volumen al 40%', 'es')?.volumeValue, 40);
  assert.equal(
    tryDeterministicParse(
      'Pon 20 canciones de melodic rap entre 2017 y 2020 que tenga valoradas con al menos 8/10',
      'es'
    ),
    null,
    'Complex filter request must bypass deterministic parser'
  );
  assert.equal(
    tryDeterministicParse(
      'Play 20 melodic rap songs from 2017 to 2020 that I rated at least 8/10',
      'en'
    ),
    null
  );
  assert.equal(
    tryDeterministicParse(
      'Crea una playlist llamada Roadtrip con 5 canciones de 2019 y quita las duplicadas',
      'es'
    ),
    null
  );
  assert.equal(
    tryDeterministicParse(
      'Añade a mi playlist anterior 2 canciones de 2019 que no tenga guardadas',
      'es'
    ),
    null
  );
  assert.equal(
    tryDeterministicParse('¿Qué álbumes tengo en mi top 3 de rankings?', 'es'),
    null
  );

  // 2. Setup real Express + SQLite DB + mocked SpotifyServerGateway + scripted Interactions API
  process.env.GEMINI_API_KEY = 'test-ai-key-not-used-by-mock';

  const { ensureDatabaseReady, db, listeningEvents } = await import('../server/db.ts');
  await ensureDatabaseReady();

  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const { registerUserDataRoutes } = await import('../server/userData.ts');
  const { registerRankingsRoutes } = await import('../server/rankings.ts');
  const { registerVyboRoutes } = await import('../server/vybo.ts');

  const spotifyPlaylistsStore = new Map<
    string,
    { id: string; title: string; ownerName: string; tracks: Track[] }
  >();

  const mockSpotifyGateway: SpotifyServerGateway = {
    isConnected: async () => true,
    searchTracks: async (_req, opts) => {
      const q = (opts.query || '').toLowerCase();
      return CATALOG_TRACKS.filter((t) => {
        if (!q) return true;
        const yearMatch = q.match(/year:(\d{4})(?:-(\d{4}))?/);
        if (yearMatch) {
          const from = Number(yearMatch[1]);
          const to = Number(yearMatch[2] || yearMatch[1]);
          const y = Number((t.releaseDate || '').slice(0, 4));
          if (y < from || y > to) return false;
          const stripped = q.replace(/year:\d{4}(?:-\d{4})?/g, '').trim();
          if (!stripped || stripped.includes('melodic') || stripped.includes('rap')) {
            return true;
          }
          return `${t.title} ${t.artistName} ${t.albumTitle} ${t.genre}`.toLowerCase().includes(stripped);
        }
        if (q.includes('melodic') || q.includes('rap')) {
          return true;
        }
        return `${t.title} ${t.artistName} ${t.albumTitle} ${t.genre}`.toLowerCase().includes(q);
      }).slice(0, opts.limit || 20);
    },
    searchArtists: async (_req, query, limit = 10) => {
      const q = (query || '').toLowerCase();
      const all = [
        {
          id: 'art-polo',
          spotifyId: 'art-polo',
          name: 'Polo Dusk',
          artwork: 'https://example.com/polo.jpg',
          genres: ['Melodic Rap'],
          followers: 120000,
          externalUrl: null,
        },
        {
          id: 'art-luna',
          spotifyId: 'art-luna',
          name: 'Luna Wave',
          artwork: 'https://example.com/luna.jpg',
          genres: ['Melodic Rap'],
          followers: 95000,
          externalUrl: null,
        },
        {
          id: 'art-kairo',
          spotifyId: 'art-kairo',
          name: 'Kairo Skies',
          artwork: 'https://example.com/kairo.jpg',
          genres: ['Melodic Rap'],
          followers: 88000,
          externalUrl: null,
        },
      ];
      return all
        .filter((a) => !q || a.name.toLowerCase().includes(q) || a.genres.some((g) => g.toLowerCase().includes(q)))
        .slice(0, limit);
    },
    searchAlbums: async (_req, _query, limit = 10) =>
      [
        {
          id: 'sp-alb-aurora',
          spotifyId: 'sp-alb-aurora',
          title: 'Aurora Tape',
          artistId: 'art-polo',
          artistName: 'Polo Dusk',
          artists: [{ id: 'art-polo', spotifyId: 'art-polo', name: 'Polo Dusk' }],
          primaryType: 'Album' as const,
          releaseDate: '2019-05-10',
          artwork: 'https://example.com/alb.jpg',
          totalTracks: 4,
          externalUrl: null,
        },
      ].slice(0, limit),
    getArtistCatalogTracks: async (_req, artistId, opts) => {
      const tracks = CATALOG_TRACKS.filter((t) => t.artistId === artistId).slice(0, opts?.limit || 20);
      return {
        artist: {
          id: artistId,
          spotifyId: artistId,
          name: tracks[0]?.artistName || 'Artist',
          artwork: 'https://example.com/art.jpg',
          genres: ['Melodic Rap'],
          followers: 100000,
          externalUrl: null,
        },
        tracks,
        albums: [
          {
            id: 'sp-alb-aurora',
            spotifyId: 'sp-alb-aurora',
            title: 'Aurora Tape',
            artistId: 'art-polo',
            artistName: 'Polo Dusk',
            artists: [{ id: 'art-polo', spotifyId: 'art-polo', name: 'Polo Dusk' }],
            primaryType: 'Album',
            releaseDate: '2019-05-10',
            artwork: 'https://example.com/alb.jpg',
            totalTracks: 4,
            externalUrl: null,
          },
        ],
      };
    },
    getAlbumTracks: async (_req, albumId) => ({
      album: {
        id: albumId,
        spotifyId: albumId,
        title: 'Aurora Tape',
        artistId: 'art-polo',
        artistName: 'Polo Dusk',
        artists: [{ id: 'art-polo', spotifyId: 'art-polo', name: 'Polo Dusk' }],
        primaryType: 'Album',
        releaseDate: '2019-05-10',
        artwork: 'https://example.com/alb.jpg',
        totalTracks: 4,
        externalUrl: null,
      },
      tracks: CATALOG_TRACKS.filter((t) => t.albumId === albumId),
    }),
    getUserLibrary: async () => ({
      savedTracks: [CATALOG_TRACKS[0]],
      topTracks: [CATALOG_TRACKS[1], CATALOG_TRACKS[2]],
      topArtists: [
        {
          id: 'art-polo',
          spotifyId: 'art-polo',
          name: 'Polo Dusk',
          artwork: 'https://example.com/polo.jpg',
          genres: ['Melodic Rap'],
          followers: 120000,
          externalUrl: null,
        },
      ],
      recentlyPlayed: [CATALOG_TRACKS[0]],
      playlists: Array.from(spotifyPlaylistsStore.values()).map((p) => ({
        id: p.id,
        spotifyId: p.id,
        title: p.title,
        ownerName: p.ownerName,
        canEdit: true,
        description: '',
        artwork: '',
        trackCount: p.tracks.length,
        externalUrl: null,
      })),
    }),
    getPlaylist: async (_req, playlistId) => {
      const p = spotifyPlaylistsStore.get(playlistId);
      if (!p) return null;
      return {
        id: p.id,
        spotifyId: p.id,
        title: p.title,
        ownerName: p.ownerName,
        canEdit: true,
        artwork: '',
        totalTracks: p.tracks.length,
        tracks: p.tracks,
      };
    },
    createPlaylist: async (_req, name, description = '') => {
      const id = `sp-pl-${spotifyPlaylistsStore.size + 1}`;
      spotifyPlaylistsStore.set(id, {
        id,
        title: name,
        ownerName: 'Tester',
        tracks: [],
      });
      return {
        id,
        spotifyId: id,
        title: name,
        ownerName: 'Tester',
        canEdit: true,
        description,
        artwork: '',
        trackCount: 0,
        externalUrl: null,
      };
    },
    addTracksToPlaylist: async (_req, playlistId, uris) => {
      const pl = spotifyPlaylistsStore.get(playlistId);
      if (!pl) throw new Error(`Playlist ${playlistId} not found`);
      for (const uri of uris) {
        const spId = uri.replace('spotify:track:', '');
        const found = CATALOG_TRACKS.find((t) => t.spotifyId === spId);
        if (found) pl.tracks.push(found);
      }
      return { snapshotId: `snap-${Date.now()}` };
    },
    removeTracksFromPlaylist: async (_req, playlistId, uris) => {
      const pl = spotifyPlaylistsStore.get(playlistId);
      if (!pl) throw new Error(`Playlist ${playlistId} not found`);
      const drop = new Set(uris.map((u) => u.replace('spotify:track:', '')));
      pl.tracks = pl.tracks.filter((t) => !drop.has(t.spotifyId || ''));
      return { snapshotId: `snap-${Date.now()}` };
    },
    updatePlaylistDetails: async (_req, playlistId, patch) => {
      const pl = spotifyPlaylistsStore.get(playlistId);
      if (!pl) throw new Error(`Playlist ${playlistId} not found`);
      if (patch.name) pl.title = patch.name;
    },
  };

  // Multi-scenario Interactions driver that validates tool loop + previous_interaction_id
  let interactionCounter = 0;
  const seenPrevIds: Array<string | undefined> = [];
  const scriptedTurns = new Map<
    string,
    Array<(prevOutputs: VyboInteractionResponse['outputs'], toolResults: Array<Record<string, unknown>>) => VyboInteractionResponse>
  >();

  const mockInteractionsClient: VyboInteractionsClient = {
    create: async (params) => {
      const prevId = params.previous_interaction_id as string | undefined;
      seenPrevIds.push(prevId);
      const input = params.input;
      const curId = `int-${++interactionCounter}`;

      if (typeof input === 'string') {
        const entry = Array.from(scriptedTurns.entries()).find(([k]) =>
          input.includes(k)
        );
        const plan = entry?.[1];
        assert(plan, `No scripted interaction plan registered for prompt: "${input.slice(-140)}"`);
        (mockInteractionsClient as unknown as { activePlan?: typeof plan; step?: number }).activePlan = plan;
        (mockInteractionsClient as unknown as { step?: number }).step = 0;
        const firstRes = plan[0]([], []);
        return { ...firstRes, id: curId };
      }

      const state = mockInteractionsClient as unknown as {
        activePlan?: Array<(o: any, r: any) => VyboInteractionResponse>;
        step?: number;
      };
      const nextStep = (state.step ?? 0) + 1;
      state.step = nextStep;
      const fnResults = Array.isArray(input)
        ? input.map((item: { result?: unknown }) =>
            typeof item.result === 'string' ? JSON.parse(item.result) : item.result
          )
        : [];
      const res = state.activePlan![nextStep]([], fnResults);
      return { ...res, id: curId };
    },
  };

  const app = express();
  app.use((req, res, next) => {
    if (
      req.path === '/api/user/data' ||
      req.path === '/api/vybo/interpret' ||
      req.path.startsWith('/api/rankings')
    ) {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  const allowOrigin = (req: express.Request) => {
    const origin = String(req.headers.origin || '');
    return !origin || origin.startsWith('http://127.0.0.1');
  };

  registerAuthAndAccountRoutes(app, {
    assertAllowedPostOrigin: allowOrigin,
    clearSpotifyCachesForUser: () => {},
    clearLegacySpotifyCookie: () => {},
  });
  registerUserDataRoutes(app, allowOrigin);
  registerRankingsRoutes(app, allowOrigin);
  registerVyboRoutes(app, allowOrigin, {
    spotifyGateway: mockSpotifyGateway,
    createInteractionsClient: () => mockInteractionsClient,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Auth & Isolation setup: User A and User B
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'vybo_ai_a@vybe.test',
        displayName: 'User A',
        password: 'StrongPasswordA123!',
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = extractSessionCookie(regA.headers);
    const userAJson = (await regA.json()) as { user: { id: string } };

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'vybo_ai_b@vybe.test',
        displayName: 'User B',
        password: 'StrongPasswordB123!',
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = extractSessionCookie(regB.headers);

    // Unauthenticated & Forbidden Origin guards
    const unauth = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ utterance: '¿Qué álbumes tengo en mi top?', language: 'es' }),
    });
    assert.equal(unauth.status, 401);

    const badOrigin = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieA,
        Origin: 'https://attacker.invalid',
      },
      body: JSON.stringify({ utterance: '¿Qué álbumes tengo en mi top?', language: 'es' }),
    });
    assert.equal(badOrigin.status, 403);

    // Seed User A real ratings, album metadata (one eligible >=50%, one ineligible <50%), favorites, and listening events
    const putAlbAurora = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, Origin: baseUrl },
      body: JSON.stringify({
        albumId: 'sp-alb-aurora',
        spotifyAlbumId: 'aurora',
        title: 'Aurora Tape',
        artistId: 'art-polo',
        artistName: 'Polo Dusk',
        releaseDate: '2019-05-10',
        totalTracks: 4,
        trackKeys: ['sp-trk-mel17', 'sp-trk-mel19', 'sp-trk-low19', 'sp-trk-a4'],
      }),
    });
    assert.equal(putAlbAurora.status, 200);

    const putAlbMidnight = await fetch(`${baseUrl}/api/rankings/album-metadata`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, Origin: baseUrl },
      body: JSON.stringify({
        albumId: 'sp-alb-midnight',
        spotifyAlbumId: 'midnight',
        title: 'Midnight City',
        artistId: 'art-luna',
        artistName: 'Luna Wave',
        releaseDate: '2020-08-21',
        totalTracks: 10, // Only 1 rated -> 10% < 50% rule! Must NOT qualify in eligible album rankings
        trackKeys: ['sp-trk-mel20'],
      }),
    });
    assert.equal(putAlbMidnight.status, 200);

    const rateTrack = async (track: Track, score: number) => {
      const r = await fetch(`${baseUrl}/api/rankings/songs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA, Origin: baseUrl },
        body: JSON.stringify({
          score,
          track: {
            id: track.id,
            sourceType: 'spotify',
            spotifyId: track.spotifyId,
            isrc: track.isrc,
            title: track.title,
            artistId: track.artistId,
            artistName: track.artistName,
            albumId: track.albumId,
            albumTitle: track.albumTitle,
            artwork: track.artwork,
            releaseDate: track.releaseDate,
            trackNumber: track.trackNumber,
            duration: track.duration,
          },
          albumMetadata: {
            albumId: track.albumId,
            title: track.albumTitle,
            artistId: track.artistId,
            artistName: track.artistName,
            releaseDate: track.releaseDate,
            totalTracks: track.albumId === 'sp-alb-aurora' ? 4 : 10,
            trackKeys: [track.id],
          },
        }),
      });
      assert.equal(r.status, 200);
    };

    await rateTrack(CATALOG_TRACKS[0], 8.6); // mel17 (2017, >=8)
    await rateTrack(CATALOG_TRACKS[1], 9.4); // mel19 (2019, >=8)
    await rateTrack(CATALOG_TRACKS[2], 8.2); // mel20 (2020, >=8)
    await rateTrack(CATALOG_TRACKS[3], 5.5); // low19 (2019, <8 -> must be filtered out!)
    await rateTrack(CATALOG_TRACKS[4], 9.1); // out23 (2023, out of 2017-2020 -> must be filtered out!)

    // Save initial user_state (favorites + trackCache)
    await fetch(`${baseUrl}/api/user/data`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, Origin: baseUrl },
      body: JSON.stringify({
        favorites: ['sp-trk-mel17'],
        savedAlbums: ['sp-alb-aurora'],
        playlists: [],
        trackCache: {
          'sp-trk-mel17': CATALOG_TRACKS[0],
          'sp-trk-mel19': CATALOG_TRACKS[1],
          'sp-trk-mel20': CATALOG_TRACKS[2],
        },
      }),
    });

    // Insert old listening event for mel17 (>40 days ago) and recent for mel19
    const nowMs = Date.now();
    await db.insert(listeningEvents).values([
      {
        id: 'evt-old-1',
        userId: userAJson.user.id,
        trackId: 'sp-trk-mel17',
        trackTitle: 'Neon Nights',
        artistId: 'art-polo',
        artistName: 'Polo Dusk',
        albumId: 'sp-alb-aurora',
        albumTitle: 'Aurora Tape',
        sourceType: 'spotify',
        trackDurationMs: 205000,
        listenedMs: 180000,
        startedAt: nowMs - 45 * 24 * 3600 * 1000,
        endedAt: nowMs - 45 * 24 * 3600 * 1000,
        dayKey: '2026-01-01',
        hourOfDay: 14,
        sessionNonce: 'sess-e2e-1',
      },
      {
        id: 'evt-new-1',
        userId: userAJson.user.id,
        trackId: 'sp-trk-mel19',
        trackTitle: 'Silver Rain',
        artistId: 'art-polo',
        artistName: 'Polo Dusk',
        albumId: 'sp-alb-aurora',
        albumTitle: 'Aurora Tape',
        sourceType: 'spotify',
        trackDurationMs: 205000,
        listenedMs: 195000,
        startedAt: nowMs - 1 * 24 * 3600 * 1000,
        endedAt: nowMs - 1 * 24 * 3600 * 1000,
        dayKey: '2026-12-15',
        hourOfDay: 20,
        sessionNonce: 'sess-e2e-2',
      },
    ]);

    // Build mock client VyboActionContext for real frontend executeVyboAssistantPayload testing
    const makeFrontendHarness = () => {
      const trackReg = new Map<string, Track>();
      let playlistsState: Playlist[] = [];
      let manualQueueState: Array<{ uid: string; trackId: string }> = [];
      let queueState: string[] = [];
      let queueIndexState = -1;
      let playedTracks: Track[] = [];
      let lastPlaybackContext: string | null = null;
      let navHistory: Array<{ view: string; params?: any }> = [];
      let requestedRankings: VyboRankingsTarget | null = null;
      let queueDrawerOpen = false;
      let playbackFails = false;
      let syncedVersion = 0;

      const ctx: VyboActionContext = {
        language: 'es',
        userAuthenticated: true,
        spotifyStatus: {
          configured: true,
          authenticated: true,
          tier: 'premium',
          product: 'premium',
        } as any,
        currentTrack: null,
        isPlaying: false,
        duration: 0,
        getPlaybackTimingSnapshot: () => ({ currentTime: 0, duration: 0 }),
        get queue() {
          return queueState;
        },
        get queueIndex() {
          return queueIndexState;
        },
        get manualQueue() {
          return manualQueueState;
        },
        shuffle: false,
        repeat: 'off',
        isMuted: false,
        settings: {} as VybeSettings,
        activeView: 'home',
        activeRoomId: null,
        get playlists() {
          return playlistsState;
        },
        spotifyPlaylists: [],
        favorites: ['sp-trk-mel17'],
        localAudioTracks: [],
        getTrackById: (id) => trackReg.get(id),
        registerTracks: (trs) => {
          for (const t of trs) trackReg.set(t.id, t);
        },
        isFavoriteTrack: (id) => id === 'sp-trk-mel17',
        togglePlay: () => {},
        playTrack: () => {},
        playTrackList: (trs, _idx, _shuf, label) => {
          playedTracks = trs;
          lastPlaybackContext = label || null;
          queueState = trs.map((t) => t.id);
          queueIndexState = 0;
        },
        playPlaylist: () => {},
        nextTrack: () => {},
        prevTrack: () => {},
        seek: () => {},
        toggleShuffle: () => {},
        cycleRepeat: () => {},
        setVolume: () => {},
        toggleMute: () => {},
        playNext: async (id, obj) => {
          if (obj) trackReg.set(id, obj);
          manualQueueState.unshift({ uid: `mq-${Date.now()}-${Math.random()}`, trackId: id });
          return { ok: true };
        },
        addToQueue: async (id, obj) => {
          if (obj) trackReg.set(id, obj);
          manualQueueState.push({ uid: `mq-${Date.now()}-${Math.random()}`, trackId: id });
          return { ok: true };
        },
        addTracksToQueue: async (trs) => {
          for (const t of trs) {
            trackReg.set(t.id, t);
            manualQueueState.push({ uid: `mq-${Date.now()}-${Math.random()}`, trackId: t.id });
          }
          return { ok: true };
        },
        removeManualQueueItem: (uid) => {
          const before = manualQueueState.length;
          manualQueueState = manualQueueState.filter((m) => m.uid !== uid);
          return manualQueueState.length < before;
        },
        moveManualQueueItem: (fromIdx, toIdx) => {
          const [moved] = manualQueueState.splice(fromIdx, 1);
          if (moved) manualQueueState.splice(toIdx, 0, moved);
        },
        clearManualQueue: () => {
          manualQueueState = [];
        },
        removeFromQueue: (idx) => {
          queueState.splice(idx, 1);
        },
        moveQueueItem: (fromIdx, toIdx) => {
          const [moved] = queueState.splice(fromIdx, 1);
          if (moved) queueState.splice(toIdx, 0, moved);
        },
        clearUpcomingQueue: () => {
          queueState = queueIndexState >= 0 ? queueState.slice(0, queueIndexState + 1) : [];
        },
        shuffleQueueTracks: () => {
          if (manualQueueState.length > 1) manualQueueState.reverse();
        },
        applyServerPlaylistSync: (sync) => {
          playlistsState = sync.playlists;
          syncedVersion = Math.max(syncedVersion, sync.stateVersion || 0);
        },
        setRequestedRankingsTarget: (target) => {
          requestedRankings = target;
        },
        toggleFavoriteTrack: () => {},
        createPlaylist: (name) => ({ id: 'local', name, description: '', trackIds: [], createdAt: 1, updatedAt: 1 }),
        addTrackToPlaylist: () => {},
        navigateTo: (view, params) => {
          navHistory.push({ view, params });
        },
        setHomeSurfaceMode: () => {},
        setSearchQuery: () => {},
        setVisualMode: () => {},
        setLayoutPreset: () => {},
        setIsQueueOpen: (open) => {
          queueDrawerOpen = open;
        },
        updateSettings: () => {},
        setActiveRoomId: () => {},
        setRequestedReplayRange: () => {},
        awaitPlaybackOutcome: async () =>
          playbackFails
            ? { ok: false, error: 'Spotify Premium device unavailable' }
            : { ok: true },
      };

      return {
        ctx,
        setPlaybackFails: (v: boolean) => {
          playbackFails = v;
        },
        getState: () => ({
          playlistsState,
          manualQueueState,
          queueState,
          playedTracks,
          lastPlaybackContext,
          navHistory,
          requestedRankings,
          queueDrawerOpen,
          syncedVersion,
        }),
      };
    };

    const harness = makeFrontendHarness();

    const callInterpret = async (
      cookie: string,
      utterance: string,
      language: 'es' | 'en' = 'es'
    ) => {
      const res = await fetch(`${baseUrl}/api/vybo/interpret`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: baseUrl,
        },
        body: JSON.stringify({
          utterance,
          language,
          contextSummary: {
            language,
            activeView: 'home',
            spotifyAuthenticated: true,
            queueSnapshot: {
              currentTrackId: harness.getState().queueState[0] || null,
              manualQueue: harness.getState().manualQueueState.map((m) => ({
                uid: m.uid,
                trackId: m.trackId,
                title: harness.ctx.getTrackById(m.trackId)?.title || m.trackId,
                artistName: harness.ctx.getTrackById(m.trackId)?.artistName || '',
              })),
              upcomingQueue: harness.getState().queueState.slice(1).map((tid) => ({
                trackId: tid,
                title: harness.ctx.getTrackById(tid)?.title || tid,
                artistName: harness.ctx.getTrackById(tid)?.artistName || '',
              })),
              totalCount:
                harness.getState().manualQueueState.length +
                Math.max(0, harness.getState().queueState.length - 1),
            },
          },
        }),
      });
      assert.equal(res.status, 200);
      return (await res.json()) as {
        ok: boolean;
        source: string;
        assistantResult: VyboAssistantResponsePayload;
      };
    };

    // TEST 1: Complex combined playback filter (2017-2020, >= 8/10)
    const p1 = 'Pon canciones de melodic rap entre 2017 y 2020 que tenga valoradas con al menos 8/10';
    scriptedTurns.set(p1, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-1',
            name: 'search_tracks',
            arguments: {
              genre: 'melodic rap',
              yearFrom: 2017,
              yearTo: 2020,
              minRating: 8,
              onlyRated: true,
              limit: 20,
            },
          },
        ],
      }),
      (_o, results) => {
        const searchRes = results[0] as { ok: boolean; tracks: Array<{ id: string }> };
        assert.equal(searchRes.ok, true);
        const returnedIds = searchRes.tracks.map((t) => t.id).sort();
        assert.deepEqual(
          returnedIds,
          ['sp-trk-mel17', 'sp-trk-mel19', 'sp-trk-mel20'],
          'Must strictly return 2017-2020 tracks rated >= 8.0 and exclude low19 (5.5) and out23 (2023)'
        );
        return {
          outputs: [
            {
              type: 'function_call',
              id: 'fc-2',
              name: 'play_tracks',
              arguments: { useLastSearchResults: true, contextLabel: 'Melodic Rap 2017–2020 (8+)' },
            },
          ],
        };
      },
      () => ({
        outputs: [
          {
            type: 'text',
            text: JSON.stringify({
              replyText: 'Reproduciendo tus 3 canciones mejor valoradas (8+/10) entre 2017 y 2020.',
              expression: 'success',
              resultCardsMode: 'top_tracks',
            }),
          },
        ],
      }),
    ]);

    const res1 = await callInterpret(cookieA, p1);
    assert.equal(res1.source, 'gemini_agent');
    const exec1 = await executeVyboAssistantPayload(res1.assistantResult, harness.ctx);
    assert.equal(exec1.ok, true);
    assert.equal(harness.getState().playedTracks.length, 3);
    assert.equal(harness.getState().lastPlaybackContext, 'Melodic Rap 2017–2020 (8+)');

    // Verify device playback failure honesty
    harness.setPlaybackFails(true);
    const execFail = await executeVyboAssistantPayload(res1.assistantResult, harness.ctx);
    assert.equal(execFail.ok, false);
    assert.equal(execFail.expression, 'worried');
    harness.setPlaybackFails(false);

    // TEST 2: Ratings + Rankings (50% rule) + Artist Comparison + Rankings Deep-link Navigation
    const p2 = 'Compara a Polo Dusk con Luna Wave en mis rankings y abre Aurora Tape';
    scriptedTurns.set(p2, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-rank-1',
            name: 'get_album_rankings',
            arguments: { eligibleOnly: true, limit: 10 },
          },
          {
            type: 'function_call',
            id: 'fc-rank-2',
            name: 'get_artist_rankings',
            arguments: { artist: 'Polo Dusk', compareWithArtist: 'Luna Wave' },
          },
          {
            type: 'function_call',
            id: 'fc-rank-3',
            name: 'get_listening_statistics',
            arguments: { focus: 'not_listened_recently', notListenedSinceDays: 30 },
          },
        ],
      }),
      (_o, results) => {
        const albRes = results[0] as { albums: Array<{ title: string; canonicalAlbumKey: string }> };
        // Midnight City has 1/10 tracks (10% < 50%) so ONLY Aurora Tape (3/4 = 75%) is eligible!
        assert.equal(albRes.albums.length, 1);
        assert.equal(albRes.albums[0].title, 'Aurora Tape');

        const artRes = results[1] as {
          ok: boolean;
          comparison: {
            artistA: { artistName: string; averageScore: number | null };
            artistB: { artistName: string; averageScore: number | null };
          };
        };
        assert.equal(artRes.ok, true);
        assert.equal(artRes.comparison.artistA.artistName, 'Polo Dusk');
        assert.equal(artRes.comparison.artistB.artistName, 'Luna Wave');

        const negRes = results[2] as { neglectedTracks: Array<{ title: string }> };
        assert(
          negRes.neglectedTracks.some((t) => t.title === 'Neon Nights'),
          'Neon Nights played 45 days ago should appear in neglected high-rated tracks'
        );

        return {
          outputs: [
            {
              type: 'function_call',
              id: 'fc-open-rank',
              name: 'open_vybe_view',
              arguments: {
                view: 'rankings',
                rankingsTab: 'albums',
                rankingsSubmode: 'rankings',
                canonicalAlbumKey: albRes.albums[0].canonicalAlbumKey,
              },
            },
          ],
        };
      },
      () => ({
        outputs: [
          {
            type: 'text',
            text: JSON.stringify({
              replyText: 'Aurora Tape lidera tus álbumes elegibles; Luna Wave y Polo Dusk comparados.',
              expression: 'success',
            }),
          },
        ],
      }),
    ]);

    const res2 = await callInterpret(cookieA, p2);
    const exec2 = await executeVyboAssistantPayload(res2.assistantResult, harness.ctx);
    assert.equal(exec2.ok, true);
    assert.equal(harness.getState().navHistory.at(-1)?.view, 'rankings');
    assert.equal(
      harness.getState().requestedRankings?.canonicalAlbumKey,
      'local-alb-polo-dusk--aurora-tape'
    );
    assert(seenPrevIds.some((id) => typeof id === 'string' && id.startsWith('int-')), 'Must pass previous_interaction_id on follow-ups');

    // TEST 3: Playlist Creation + Canonical Deduplication + Multi-step Follow-up + Bulk Removal Guard + Rename + Merge + DB Persistence
    const p3 = 'Crea una playlist llamada Roadtrip con Neon Nights y Silver Rain';
    scriptedTurns.set(p3, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-pl-search',
            name: 'search_tracks',
            arguments: { query: 'Polo Dusk', includeSpotify: true, limit: 10 },
          },
        ],
      }),
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-pl-1',
            name: 'create_playlist',
            arguments: {
              name: 'Roadtrip',
              trackIds: ['sp-trk-mel17', 'sp-trk-mel19', 'sp-trk-dup-silver'],
            },
          },
        ],
      }),
      (_o, results) => {
        const created = results[0] as {
          ok: boolean;
          createdPlaylist: { id: string; trackCount: number };
        };
        assert.equal(created.ok, true);
        // sp-trk-dup-silver shares ISRC USMEL1900002 with sp-trk-mel19 -> canonical dedupe keeps 2 tracks!
        assert.equal(created.createdPlaylist.trackCount, 2);
        return {
          outputs: [
            {
              type: 'text',
              text: JSON.stringify({
                replyText: 'Creé «Roadtrip» con 2 canciones (deduplicadas).',
                expression: 'success',
              }),
            },
          ],
        };
      },
    ]);

    const res3 = await callInterpret(cookieA, p3);
    const exec3 = await executeVyboAssistantPayload(res3.assistantResult, harness.ctx);
    assert.equal(exec3.ok, true);
    assert.equal(harness.getState().playlistsState.length, 1);
    assert.equal(harness.getState().playlistsState[0].name, 'Roadtrip');
    assert.equal(harness.getState().playlistsState[0].trackIds.length, 2);

    // Follow-up referencing active playlist & removing saved songs (favorites) then searching & adding 3 tracks
    const p4 = 'Quita las que ya tengo guardadas de esta playlist y añade Skyline Drift y Afterglow Drive';
    scriptedTurns.set(p4, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-pl-2a',
            name: 'update_playlist_tracks',
            arguments: {
              operation: 'remove',
              removeSaved: true,
            },
          },
        ],
      }),
      (_o, r1) => {
        const rem = r1[0] as { ok: boolean; removedCount: number; totalTracksAfter: number };
        assert.equal(rem.ok, true);
        assert.equal(rem.removedCount, 1); // sp-trk-mel17 was in favorites!
        assert.equal(rem.totalTracksAfter, 1);
        return {
          outputs: [
            {
              type: 'function_call',
              id: 'fc-pl-2s',
              name: 'search_tracks',
              arguments: { query: 'Skyline Drift', includeSpotify: true, limit: 5 },
            },
          ],
        };
      },
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-pl-2b',
            name: 'update_playlist_tracks',
            arguments: {
              operation: 'add',
              trackIds: ['sp-trk-disc19', 'sp-trk-mel20', 'sp-trk-out23'],
            },
          },
        ],
      }),
      (_o, r2) => {
        const upd = r2[0] as { ok: boolean; totalTracksAfter: number; addedCount: number };
        assert.equal(upd.ok, true);
        assert.equal(upd.addedCount, 3);
        assert.equal(upd.totalTracksAfter, 4); // mel19 + disc19 + mel20 + out23
        return {
          outputs: [
            {
              type: 'text',
              text: JSON.stringify({
                replyText: 'Actualicé «Roadtrip»: ahora tiene 4 canciones.',
                expression: 'success',
              }),
            },
          ],
        };
      },
    ]);

    const res4 = await callInterpret(cookieA, p4);
    await executeVyboAssistantPayload(res4.assistantResult, harness.ctx);
    assert.equal(harness.getState().playlistsState[0].trackIds.length, 4);

    // Bulk removal (>3 tracks) without confirmation must return needsConfirmation & NOT mutate DB!
    const p5 = 'Quita todas estas 4 canciones de Roadtrip';
    scriptedTurns.set(p5, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-pl-bulk-1',
            name: 'update_playlist_tracks',
            arguments: {
              operation: 'remove',
              playlistName: 'Roadtrip',
              trackIds: ['sp-trk-mel19', 'sp-trk-disc19', 'sp-trk-mel20', 'sp-trk-out23'],
              confirmed: false,
            },
          },
        ],
      }),
      (_o, results) => {
        const bulk = results[0] as {
          ok: boolean;
          needsConfirmation: boolean;
          pendingRemoveCount: number;
        };
        assert.equal(bulk.needsConfirmation, true);
        assert.equal(bulk.pendingRemoveCount, 4);
        return {
          outputs: [
            {
              type: 'text',
              text: JSON.stringify({
                replyText: '¿Confirmas quitar esas 4 canciones de «Roadtrip»?',
                expression: 'confused',
              }),
            },
          ],
        };
      },
    ]);

    const res5 = await callInterpret(cookieA, p5);
    assert.equal(res5.assistantResult.pendingClarification?.kind, 'confirm_action');
    assert(
      res5.assistantResult.pendingClarification?.options[0].payload?.confirmUtterance?.includes('Roadtrip')
    );

    // Verify DB STILL has all 4 tracks for User A!
    const userDataCheck1 = (await (
      await fetch(`${baseUrl}/api/user/data`, { headers: { Cookie: cookieA } })
    ).json()) as { playlists: Playlist[] };
    assert.equal(userDataCheck1.playlists[0].trackIds.length, 4);

    // Verify Cross-User Isolation: User B cannot see User A's playlist or ratings!
    const userBData = (await (
      await fetch(`${baseUrl}/api/user/data`, { headers: { Cookie: cookieB } })
    ).json()) as { playlists: Playlist[] };
    assert.equal((userBData.playlists || []).length, 0, 'User B must have 0 playlists');

    const pUserB = 'Busca mis playlists';
    scriptedTurns.set(pUserB, [
      () => ({
        outputs: [{ type: 'function_call', id: 'fc-b-1', name: 'get_user_playlists', arguments: {} }],
      }),
      (_o, results) => {
        const plRes = results[0] as { vybePlaylists: Playlist[] };
        assert.equal(plRes.vybePlaylists.length, 0, 'User B must NOT see User A playlists in VYBO tools');
        return {
          outputs: [
            {
              type: 'text',
              text: JSON.stringify({
                replyText: 'No tienes playlists locales todavía.',
                expression: 'neutral',
              }),
            },
          ],
        };
      },
    ]);
    await callInterpret(cookieB, pUserB);

    // TEST 4: Queue manipulation (add, play_next, remove, shuffle)
    const p6 = 'Añade Skyline Drift a la cola, pon Neon Nights para sonar justo después y mezcla la cola';
    scriptedTurns.set(p6, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-q-1',
            name: 'queue_manage',
            arguments: { action: 'add', trackIds: ['sp-trk-disc19'] },
          },
          {
            type: 'function_call',
            id: 'fc-q-2',
            name: 'queue_manage',
            arguments: { action: 'play_next', trackIds: ['sp-trk-mel17'], openQueueDrawer: true },
          },
        ],
      }),
      () => ({
        outputs: [
          {
            type: 'text',
            text: JSON.stringify({
              replyText: 'Añadí Skyline Drift y dejé Neon Nights como siguiente en la cola.',
              expression: 'success',
            }),
          },
        ],
      }),
    ]);

    const res6 = await callInterpret(cookieA, p6);
    const exec6 = await executeVyboAssistantPayload(res6.assistantResult, harness.ctx);
    assert.equal(exec6.ok, true);
    assert.equal(harness.getState().queueDrawerOpen, true);
    assert.equal(harness.getState().manualQueueState[0].trackId, 'sp-trk-mel17');
    assert.equal(harness.getState().manualQueueState[1].trackId, 'sp-trk-disc19');

    // TEST 5: Personalized discovery excluding library
    const p7 = 'Descúbreme música nueva parecida a lo que escucho pero que no tenga guardada';
    scriptedTurns.set(p7, [
      () => ({
        outputs: [
          {
            type: 'function_call',
            id: 'fc-disc-1',
            name: 'discover_recommendations',
            arguments: { excludeLibrary: true, limit: 5 },
          },
        ],
      }),
      (_o, results) => {
        const discRes = results[0] as {
          ok: boolean;
          tracks: Array<{ id: string }>;
          tasteSignals: { topRatedArtists: string[] };
        };
        assert.equal(discRes.ok, true);
        assert(discRes.tasteSignals.topRatedArtists.includes('Polo Dusk'));
        assert(
          !discRes.tracks.some((t) => t.id === 'sp-trk-mel17'),
          'Excluded library tracks must not appear in discovery recommendations'
        );
        return {
          outputs: [
            {
              type: 'text',
              text: JSON.stringify({
                replyText: 'Encontré recomendaciones nuevas basadas en tus gustos.',
                expression: 'success',
              }),
            },
          ],
        };
      },
    ]);

    const res7 = await callInterpret(cookieA, p7);
    assert.equal(res7.ok, true);
    assert(res7.assistantResult.resultCards && res7.assistantResult.resultCards.length > 0);

    console.log('ALL VYBO AI ASSISTANT E2E CHECKS PASSED!');
  } finally {
    delete process.env.GEMINI_API_KEY;
    server.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('VYBO AI Assistant E2E test failed:', err);
  process.exit(1);
});
