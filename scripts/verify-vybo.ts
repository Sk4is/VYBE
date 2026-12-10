import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  executeVyboIntent,
  VyboActionContext,
} from '../src/services/vyboActionExecutor.ts';
import {
  classifyMatchConfidence,
  scoreTrackFuzzy,
} from '../src/services/vyboFuzzySearch.ts';
import {
  computeMouseGazeTarget,
  computeSearchingKinematics,
  interpolateRgbColor,
  resolveTargetEmotionRgb,
  VYBO_EMOTION_COLORS,
} from '../src/services/vyboExpressionEngine.ts';
import {
  Playlist,
  Track,
  VybeSettings,
  VyboPendingClarification,
} from '../src/types/music.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-vybo-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-test.db');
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

function makeDummyTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id || 'local-file-test-1',
    sourceType: overrides.sourceType || 'local',
    title: overrides.title || 'Midnight Circuit',
    artistId: 'art-1',
    artistName: overrides.artistName || 'Klangwerk',
    albumId: 'alb-1',
    albumTitle: 'Neon Signals',
    trackNumber: 1,
    duration: 215,
    artwork: '',
    genre: 'Electronic',
    sourceLabel: 'Local',
    lyrics: null,
    isPlayable: overrides.isPlayable !== false,
    audioUrl: '/api/local-tracks/local-file-test-1/stream',
    ...overrides,
  };
}

async function run() {
  // Ensure deterministic test of missing GEMINI_API_KEY behavior
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const { ensureDatabaseReady } = await import('../server/db.ts');
  await ensureDatabaseReady();

  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const { registerRoomRoutes } = await import('../server/rooms.ts');
  const { registerUserDataRoutes } = await import('../server/userData.ts');
  const { registerVyboRoutes, tryDeterministicParse } = await import(
    '../server/vybo.ts'
  );

  const app = express();
  app.use((req, res, next) => {
    if (
      req.path === '/api/user/data' ||
      req.path === '/api/vybo/interpret' ||
      req.path === '/api/vybo/transcribe' ||
      req.path === '/api/vybo/speak'
    ) {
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
  registerUserDataRoutes(app, allowLocalOrigin);
  registerRoomRoutes(app, allowLocalOrigin);
  registerVyboRoutes(app, allowLocalOrigin);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Auth guard on VYBO endpoints
    const unauthRes = await fetch(`${baseUrl}/api/vybo/status`);
    assert.equal(unauthRes.status, 401);

    // 2. Register user & obtain session cookie
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        email: 'vybo_tester@vybe.test',
        displayName: 'VYBO Tester',
        password: 'VyboSecurePassword123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractSessionCookie(regRes.headers);
    assert(cookie.includes('vybe_sid='), 'Expected session cookie');

    // 3. Origin guard on POST /api/vybo/interpret
    const badOriginRes = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ utterance: 'pausa', language: 'es' }),
    });
    assert.equal(badOriginRes.status, 403);

    // 4. Status capability check (no secret values leaked)
    const statusRes = await fetch(`${baseUrl}/api/vybo/status`, {
      headers: { Cookie: cookie },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      ok: boolean;
      geminiConfigured: boolean;
    };
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.geminiConfigured, false);

    // 5. Deterministic bilingual NLU fast-path tests
    const pauseEs = tryDeterministicParse('pausa', 'es');
    assert.equal(pauseEs?.action, 'playback_control');
    assert.equal(pauseEs?.playbackCommand, 'pause');

    const nextEn = tryDeterministicParse('skip track', 'en');
    assert.equal(nextEn?.action, 'playback_control');
    assert.equal(nextEn?.playbackCommand, 'next');

    const volEs = tryDeterministicParse('volumen al 45%', 'es');
    assert.equal(volEs?.action, 'set_volume');
    assert.equal(volEs?.volumeValue, 45);

    const cinemaEn = tryDeterministicParse('enter cinema mode', 'en');
    assert.equal(cinemaEn?.action, 'set_visual_mode');
    assert.equal(cinemaEn?.visualMode, 'cinema');

    const playEs = tryDeterministicParse('pon Midnight Circuit', 'es');
    assert.equal(playEs?.action, 'play_music');
    assert.equal(playEs?.query, 'Midnight Circuit');

    const clarifyTest = tryDeterministicParse('pon algo', 'es');
    assert.equal(clarifyTest?.action, 'clarify');

    const clarifyPick = tryDeterministicParse('2', 'es', {
      kind: 'play_candidate',
      prompt: 'test',
      options: [
        { id: '1', label: 'First' },
        { id: '2', label: 'Second' },
      ],
    });
    assert.equal(clarifyPick?.action, 'clarify');
    assert.equal(clarifyPick?.clarificationChoiceIndex, 1);

    // 5b. Full suite of required Spanish & English deterministic commands
    const starboyBare = tryDeterministicParse('Starboy Theweeknd', 'es');
    assert.equal(starboyBare?.action, 'play_music');
    assert.equal(starboyBare?.trackQuery, 'Starboy');
    assert.equal(starboyBare?.artistQuery, 'The Weeknd');
    assert.equal(starboyBare?.query, 'Starboy The Weeknd');

    const starboyEs = tryDeterministicParse('Pon Starboy de The Weeknd', 'es');
    assert.equal(starboyEs?.action, 'play_music');
    assert.equal(starboyEs?.trackQuery, 'Starboy');
    assert.equal(starboyEs?.artistQuery, 'The Weeknd');

    const starboyEn = tryDeterministicParse('Play Starboy by The Weeknd', 'en');
    assert.equal(starboyEn?.action, 'play_music');
    assert.equal(starboyEn?.trackQuery, 'Starboy');
    assert.equal(starboyEn?.artistQuery, 'The Weeknd');

    const ponStarboy = tryDeterministicParse('Pon Starboy', 'es');
    assert.equal(ponStarboy?.action, 'play_music');
    assert.equal(ponStarboy?.query, 'Starboy');

    const buscaStarboy = tryDeterministicParse('Busca Starboy', 'es');
    assert.equal(buscaStarboy?.action, 'navigate');
    assert.equal(buscaStarboy?.view, 'search');
    assert.equal(buscaStarboy?.query, 'Starboy');

    const artistWeeknd = tryDeterministicParse('Pon música de The Weeknd', 'es');
    assert.equal(artistWeeknd?.action, 'play_music');
    assert.equal(artistWeeknd?.itemType, 'artist');
    assert.equal(artistWeeknd?.query, 'The Weeknd');

    const continuaEs = tryDeterministicParse('Continúa', 'es');
    assert.equal(continuaEs?.action, 'playback_control');
    assert.equal(continuaEs?.playbackCommand, 'resume');

    const siguienteEs = tryDeterministicParse('Siguiente canción', 'es');
    assert.equal(siguienteEs?.action, 'playback_control');
    assert.equal(siguienteEs?.playbackCommand, 'next');

    const reiniciaEs = tryDeterministicParse('Reinicia la canción', 'es');
    assert.equal(reiniciaEs?.action, 'playback_control');
    assert.equal(reiniciaEs?.playbackCommand, 'restart');

    const vol50Es = tryDeterministicParse('Pon el volumen al 50%', 'es');
    assert.equal(vol50Es?.action, 'set_volume');
    assert.equal(vol50Es?.volumeValue, 50);

    const cinemaEs = tryDeterministicParse('Activa modo cine', 'es');
    assert.equal(cinemaEs?.action, 'set_visual_mode');
    assert.equal(cinemaEs?.visualMode, 'cinema');

    const lyricsOnlyEs = tryDeterministicParse('Pon solo las letras', 'es');
    assert.equal(lyricsOnlyEs?.action, 'set_visual_mode');
    assert.equal(lyricsOnlyEs?.visualMode, 'lyrics-only');

    // Visual mode edge cases + explicit song guard
    for (const phrase of [
      'Pon las letras.',
      'Quiero ver la letra.',
      'Solo letras.',
      'Activa Lyrics Only.',
      'Muéstrame las letras de esta canción.',
      'Show lyrics only',
    ]) {
      const r = tryDeterministicParse(phrase, phrase.includes('Show') ? 'en' : 'es');
      assert.equal(r?.action, 'set_visual_mode', `Expected visual mode for "${phrase}"`);
      assert.equal(r?.visualMode, 'lyrics-only', `Expected lyrics-only for "${phrase}"`);
    }

    for (const phrase of [
      'Pon Canvas.',
      'Activa el Canvas.',
      'Quiero ver el Canvas.',
      'Solo Canvas.',
      'Cambia a modo Canvas.',
      'Switch to Canvas mode',
    ]) {
      const r = tryDeterministicParse(phrase, phrase.includes('Switch') ? 'en' : 'es');
      assert.equal(r?.action, 'set_visual_mode', `Expected visual mode for "${phrase}"`);
      assert.equal(r?.visualMode, 'cinema', `Expected cinema (pure Canvas) for "${phrase}"`);
    }

    for (const phrase of [
      'Pon Canvas con letras.',
      'Activa Canvas + Lyrics.',
      'Quiero ver Canvas y letras a la vez.',
      'Pon modo Canvas con letras.',
      'Enable Canvas with lyrics',
    ]) {
      const r = tryDeterministicParse(phrase, phrase.includes('Enable') ? 'en' : 'es');
      assert.equal(r?.action, 'set_visual_mode', `Expected visual mode for "${phrase}"`);
      assert.equal(r?.visualMode, 'canvas-lyrics', `Expected canvas-lyrics for "${phrase}"`);
    }

    const canvasSongGuard = tryDeterministicParse('Pon la canción Canvas', 'es');
    assert.equal(canvasSongGuard?.action, 'play_music', 'Song named Canvas must trigger play_music');
    assert.match(String(canvasSongGuard?.query || ''), /canvas/i);

    const libraryEs = tryDeterministicParse('Abre mi biblioteca', 'es');
    assert.equal(libraryEs?.action, 'navigate');
    assert.equal(libraryEs?.view, 'library');

    const favEs = tryDeterministicParse('Añade esta canción a favoritos', 'es');
    assert.equal(favEs?.action, 'toggle_favorite');
    assert.equal(favEs?.favoriteAction, 'like');

    // 5c. VYBO Intelligence Overhaul: Intent-Before-Search & Natural Language NLU
    const navReplay = tryDeterministicParse('Abre el Replay', 'es');
    assert.equal(navReplay?.action, 'navigate');
    assert.equal(navReplay?.view, 'replay');

    for (const replayPhrase of [
      'Enséñame mi Replay',
      'Quiero ver mis estadísticas',
      'Muéstrame lo que más he escuchado',
      'Vamos a mis estadísticas musicales',
    ]) {
      const r = tryDeterministicParse(replayPhrase, 'es');
      assert.ok(
        r?.action === 'navigate' || r?.action === 'replay_query',
        `Expected Replay intent for "${replayPhrase}", got ${r?.action}`
      );
    }

    const navFavorites = tryDeterministicParse('Enséñame mis favoritos', 'es');
    assert.equal(navFavorites?.action, 'navigate');
    assert.equal(navFavorites?.view, 'library');
    assert.equal(navFavorites?.libraryTab, 'favorites');

    const navPlaylists = tryDeterministicParse('Abre mis playlists', 'es');
    assert.equal(navPlaylists?.action, 'navigate');
    assert.equal(navPlaylists?.view, 'library');
    assert.equal(navPlaylists?.libraryTab, 'playlists');

    const navRooms = tryDeterministicParse('Abre mis salas', 'es');
    assert.equal(navRooms?.action, 'room_action');
    assert.equal(navRooms?.roomAction, 'open_lobby');

    const repeatAmbiguous = tryDeterministicParse('Repetición activada', 'es');
    assert.equal(repeatAmbiguous?.action, 'set_repeat');
    assert.equal(repeatAmbiguous?.needsConfirmation, true);

    const otherPostMalone = tryDeterministicParse('Pon otra canción de Post Malone', 'es');
    assert.equal(otherPostMalone?.action, 'play_music');
    assert.equal(otherPostMalone?.itemType, 'artist');
    assert.equal(otherPostMalone?.excludeCurrentTrack, true);
    assert.equal(otherPostMalone?.selectionStrategy, 'artist_other');
    assert.match(String(otherPostMalone?.artistQuery || ''), /Post Malone/i);
    assert.notEqual(
      (otherPostMalone?.trackQuery || '').toLowerCase(),
      'otra canción'
    );

    const sameArtistOther = tryDeterministicParse('Pon otra del mismo artista', 'es');
    assert.equal(sameArtistOther?.action, 'play_music');
    assert.equal(sameArtistOther?.referenceLastArtist, true);
    assert.equal(sameArtistOther?.excludeCurrentTrack, true);

    const topTrackQuery = tryDeterministicParse('¿Cuál es mi canción más escuchada?', 'es');
    assert.equal(topTrackQuery?.action, 'replay_query');
    assert.equal(topTrackQuery?.replayFocus, 'top_track');

    const topArtistsQuery = tryDeterministicParse('Muéstrame mis artistas más escuchados', 'es');
    assert.equal(topArtistsQuery?.action, 'replay_query');
    assert.equal(topArtistsQuery?.replayFocus, 'top_artists');

    const playFavoritesCmd = tryDeterministicParse('Reproduce mi lista de favoritos', 'es');
    assert.equal(playFavoritesCmd?.action, 'playlist_action');
    assert.equal(playFavoritesCmd?.playlistAction, 'play_favorites');

    const searchInPlCmd = tryDeterministicParse('Busca starboy en mis playlists', 'es');
    assert.equal(searchInPlCmd?.action, 'playlist_action');
    assert.equal(searchInPlCmd?.playlistAction, 'search_in_playlists');

    const roomQueueCmd = tryDeterministicParse('Muéstrame la cola compartida', 'es');
    assert.equal(roomQueueCmd?.action, 'room_action');
    assert.equal(roomQueueCmd?.roomAction, 'show_queue');

    const roomParticipantsCmd = tryDeterministicParse('¿Quién está en la sala?', 'es');
    assert.equal(roomParticipantsCmd?.action, 'room_action');
    assert.equal(roomParticipantsCmd?.roomAction, 'list_participants');

    const roomVoteCmd = tryDeterministicParse('Vota esta canción', 'es');
    assert.equal(roomVoteCmd?.action, 'room_action');
    assert.equal(roomVoteCmd?.roomAction, 'vote_current');

    const joinRoomCmd = tryDeterministicParse('Entra en la sala Chill', 'es');
    assert.equal(joinRoomCmd?.action, 'room_action');
    assert.equal(joinRoomCmd?.roomAction, 'join');

    // Clarification replies ("La segunda", "La de Lil Skies", "Ninguna, busca otra")
    const pendingCandidateClarification: VyboPendingClarification = {
      kind: 'play_candidate',
      prompt: 'Choose a track',
      options: [
        { id: 'c1', label: 'Forever', subtitle: 'Drake, Kanye West', payload: { trackId: 't1' } },
        { id: 'c2', label: 'Forever', subtitle: 'Chris Brown', payload: { trackId: 't2' } },
        { id: 'c3', label: 'Signs of Jealousy', subtitle: 'Lil Skies', payload: { trackId: 't3' } },
      ],
    };
    const pickOrdinal = tryDeterministicParse('La segunda', 'es', pendingCandidateClarification);
    assert.equal(pickOrdinal?.action, 'clarify');
    assert.equal(pickOrdinal?.clarificationChoiceIndex, 1);

    const pickByArtist = tryDeterministicParse('La de Lil Skies', 'es', pendingCandidateClarification);
    assert.equal(pickByArtist?.action, 'clarify');
    assert.equal(pickByArtist?.clarificationChoiceIndex, 2);

    const pickReject = tryDeterministicParse('Ninguna, busca otra', 'es', pendingCandidateClarification);
    assert.equal(pickReject?.action, 'clarify');
    assert.equal(pickReject?.clarificationRejection, 'none_retry');

    const confirmPending: VyboPendingClarification = {
      kind: 'confirm_track',
      prompt: '¿Te refieres a «Signs of Jealousy», de Lil Skies?',
      options: [
        { id: 'yes', label: 'Sí, reproducir', payload: { trackId: 't-signs' } },
        { id: 'no', label: 'No, buscar otra' },
      ],
    };
    const confirmYes = tryDeterministicParse('sí', 'es', confirmPending);
    assert.equal(confirmYes?.action, 'clarify');
    assert.equal(confirmYes?.clarificationChoiceIndex, 0);

    // 5d. Fuzzy & Phonetic Music Search ("Saints of jealousy little skies" -> "Signs of Jealousy" by Lil Skies)
    const signsTrack = makeDummyTrack({
      id: 'sp-signs',
      sourceType: 'spotify',
      title: 'Signs of Jealousy',
      artistName: 'Lil Skies',
      albumTitle: 'Life of a Dark Rose',
      popularity: 76,
    });
    const wrongTrack = makeDummyTrack({
      id: 'sp-jealousy-other',
      sourceType: 'spotify',
      title: 'Jealousy',
      artistName: 'Offset',
      popularity: 68,
    });
    const fuzzyScored = [signsTrack, wrongTrack]
      .map((t) => scoreTrackFuzzy(t, { fullQuery: 'Saints of jealousy little skies' }))
      .sort((a, b) => b.score - a.score);
    assert.equal(fuzzyScored[0].track.id, 'sp-signs');
    assert.equal(fuzzyScored[0].usedCorrection, true);
    const fuzzyTier = classifyMatchConfidence(fuzzyScored, {
      hasExplicitArtist: false,
      queryText: 'Saints of jealousy little skies',
    });
    assert.equal(fuzzyTier.tier, 'medium');
    assert.equal(fuzzyTier.topMatch?.track.id, 'sp-signs');

    // Short ambiguous query ("Pon Forever") with multiple distinct close hits -> 'ambiguous'
    const foreverCandidates = [
      makeDummyTrack({ id: 'f1', sourceType: 'spotify', title: 'Forever', artistName: 'Drake', popularity: 82 }),
      makeDummyTrack({ id: 'f2', sourceType: 'spotify', title: 'Forever', artistName: 'Chris Brown', popularity: 79 }),
      makeDummyTrack({ id: 'f3', sourceType: 'spotify', title: 'Forever', artistName: 'Labrinth', popularity: 77 }),
    ];
    const foreverScored = foreverCandidates
      .map((t) => scoreTrackFuzzy(t, { fullQuery: 'Forever' }))
      .sort((a, b) => b.score - a.score);
    const foreverTier = classifyMatchConfidence(foreverScored, {
      hasExplicitArtist: false,
      queryText: 'Forever',
    });
    assert.equal(foreverTier.tier, 'ambiguous');
    assert(foreverTier.candidates.length >= 2 && foreverTier.candidates.length <= 5);

    // 6. Server /api/vybo/interpret deterministic & honest unconfigured Gemini behavior
    const detRes = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ utterance: 'abre replay', language: 'es' }),
    });
    assert.equal(detRes.status, 200);
    const detData = (await detRes.json()) as {
      ok: boolean;
      source: string;
      intent: { action: string; view?: string };
    };
    assert.equal(detData.ok, true);
    assert.equal(detData.source, 'deterministic');
    assert.equal(detData.intent.action, 'navigate');
    assert.equal(detData.intent.view, 'replay');

    const starboyHttpRes = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ utterance: 'Starboy Theweeknd', language: 'es' }),
    });
    assert.equal(starboyHttpRes.status, 200);
    const starboyHttpData = (await starboyHttpRes.json()) as {
      ok: boolean;
      source: string;
      intent: { action: string; trackQuery?: string; artistQuery?: string; query?: string };
    };
    assert.equal(starboyHttpData.ok, true);
    assert.equal(starboyHttpData.source, 'deterministic');
    assert.equal(starboyHttpData.intent.action, 'play_music');
    assert.equal(starboyHttpData.intent.trackQuery, 'Starboy');
    assert.equal(starboyHttpData.intent.artistQuery, 'The Weeknd');

    const complexRes = await fetch(`${baseUrl}/api/vybo/interpret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        utterance: 'create a late night synthwave playlist for driving',
        language: 'en',
      }),
    });
    assert.equal(complexRes.status, 503);
    const complexJson = (await complexRes.json()) as { error: string };
    assert.equal(complexJson.error, 'GEMINI_NOT_CONFIGURED');

    const transcribeNoKey = await fetch(`${baseUrl}/api/vybo/transcribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        audioBase64: Buffer.from('test').toString('base64'),
        mimeType: 'audio/webm',
        language: 'es',
      }),
    });
    assert.equal(transcribeNoKey.status, 503);

    // 7. Real ActionExecutor guarantees (success -> autoClose: true, worried -> autoClose: false, confused -> autoClose: false)
    const calls: string[] = [];
    const createdPlaylists: Playlist[] = [];
    const localTrack = makeDummyTrack();
    const extraTrackSameArtist = makeDummyTrack({
      id: 'local-file-test-2',
      title: 'Solar Echo',
      artistName: 'Klangwerk',
    });
    const trackRegistry = new Map<string, Track>([
      [localTrack.id, localTrack],
      [extraTrackSameArtist.id, extraTrackSameArtist],
    ]);
    const ctx: VyboActionContext = {
      language: 'es',
      userAuthenticated: true,
      spotifyStatus: null,
      currentTrack: localTrack,
      isPlaying: true,
      duration: 215,
      getPlaybackTimingSnapshot: () => ({ currentTime: 42, duration: 215 }),
      queue: [localTrack.id, extraTrackSameArtist.id],
      manualQueue: [],
      shuffle: false,
      repeat: 'off',
      isMuted: false,
      settings: { volume: 0.7 } as VybeSettings,
      activeView: 'home',
      activeRoomId: null,
      playlists: createdPlaylists,
      spotifyPlaylists: [],
      favorites: [localTrack.id, extraTrackSameArtist.id],
      localAudioTracks: [localTrack, extraTrackSameArtist],
      getTrackById: (id) => trackRegistry.get(id),
      registerTracks: (tracks) => {
        for (const t of tracks) trackRegistry.set(t.id, t);
      },
      isFavoriteTrack: () => false,
      togglePlay: () => calls.push('togglePlay'),
      playTrack: (id) => calls.push(`playTrack:${id}`),
      playTrackList: (tracks) =>
        calls.push(`playTrackList:${tracks.map((t) => t.id).join(',')}`),
      playPlaylist: (id) => calls.push(`playPlaylist:${id}`),
      nextTrack: () => calls.push('nextTrack'),
      prevTrack: () => calls.push('prevTrack'),
      seek: (s) => calls.push(`seek:${s}`),
      toggleShuffle: () => calls.push('toggleShuffle'),
      cycleRepeat: () => calls.push('cycleRepeat'),
      setVolume: (v) => calls.push(`setVolume:${v}`),
      toggleMute: () => calls.push('toggleMute'),
      playNext: async (id) => {
        calls.push(`playNext:${id}`);
        return { ok: true };
      },
      addToQueue: async (id) => {
        calls.push(`addToQueue:${id}`);
        return { ok: true };
      },
      toggleFavoriteTrack: (id) => calls.push(`toggleFavorite:${id}`),
      createPlaylist: (name) => {
        const pl: Playlist = {
          id: `pl-${createdPlaylists.length + 1}`,
          name,
          description: '',
          trackIds: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        createdPlaylists.push(pl);
        calls.push(`createPlaylist:${name}`);
        return pl;
      },
      addTrackToPlaylist: (plId, trId) =>
        calls.push(`addTrackToPlaylist:${plId}:${trId}`),
      navigateTo: (view, params) =>
        calls.push(
          `navigateTo:${view}${params?.libraryTab ? `:${params.libraryTab}` : ''}`
        ),
      setHomeSurfaceMode: (m) => calls.push(`homeSurface:${m}`),
      setSearchQuery: (q) => calls.push(`search:${q}`),
      setVisualMode: (m) => calls.push(`visualMode:${m}`),
      setLayoutPreset: (p) => calls.push(`layoutPreset:${p}`),
      setIsQueueOpen: (o) => calls.push(`queueOpen:${o}`),
      updateSettings: () => calls.push('updateSettings'),
      setActiveRoomId: (id) => calls.push(`room:${id}`),
      setRequestedReplayRange: (r) => calls.push(`replayRange:${r}`),
      conversationContext: {
        lastArtist: 'Klangwerk',
        lastTrackId: localTrack.id,
        lastTrackTitle: localTrack.title,
      },
    };

    // Play local match -> success + persistent open (autoClose: false)
    const playOk = await executeVyboIntent(
      {
        action: 'play_music',
        language: 'es',
        confidence: 0.95,
        query: 'Midnight Circuit',
      },
      ctx
    );
    assert.equal(playOk.ok, true);
    assert.equal(playOk.expression, 'success');
    assert.equal(playOk.autoClose, false);
    assert(calls.includes(`playTrackList:${localTrack.id}`));

    // Not found -> worried + autoClose MUST be false
    const missingRes = await executeVyboIntent(
      {
        action: 'play_music',
        language: 'es',
        confidence: 0.9,
        query: 'Cancion Inexistente 999999',
      },
      ctx
    );
    assert.equal(missingRes.ok, false);
    assert.equal(missingRes.expression, 'worried');
    assert.equal(missingRes.autoClose, false);

    // Ambiguous / unclear -> confused + autoClose MUST be false
    const confusedRes = await executeVyboIntent(
      {
        action: 'not_understood',
        language: 'en',
        confidence: 0.3,
      },
      ctx
    );
    assert.equal(confusedRes.ok, false);
    assert.equal(confusedRes.expression, 'confused');
    assert.equal(confusedRes.autoClose, false);

    // Room action without active room -> worried + autoClose false
    const roomMissing = await executeVyboIntent(
      {
        action: 'room_action',
        language: 'en',
        confidence: 0.95,
        roomAction: 'add_current_track',
      },
      ctx
    );
    assert.equal(roomMissing.ok, false);
    assert.equal(roomMissing.expression, 'worried');
    assert.equal(roomMissing.autoClose, false);

    // Playlist create + add current -> success + persistent open (autoClose false)
    const createPlRes = await executeVyboIntent(
      {
        action: 'playlist_action',
        language: 'en',
        confidence: 0.95,
        playlistAction: 'create',
        playlistName: 'Night Focus',
      },
      ctx
    );
    assert.equal(createPlRes.ok, true);
    assert.equal(createPlRes.expression, 'success');
    assert.equal(createPlRes.autoClose, false);

    const addPlRes = await executeVyboIntent(
      {
        action: 'playlist_action',
        language: 'en',
        confidence: 0.95,
        playlistAction: 'add_current',
        playlistName: 'Night Focus',
      },
      ctx
    );
    assert.equal(addPlRes.ok, true);
    assert.equal(addPlRes.expression, 'success');
    assert.equal(addPlRes.autoClose, false);
    assert(calls.includes(`addTrackToPlaylist:pl-1:${localTrack.id}`));

    // Replay navigation -> updates requestedReplayRange and keeps VYBO open
    const replayNavRes = await executeVyboIntent(
      {
        action: 'navigate',
        language: 'es',
        confidence: 0.96,
        view: 'replay',
        replayRange: '7d',
      },
      ctx
    );
    assert.equal(replayNavRes.ok, true);
    assert.equal(replayNavRes.expression, 'success');
    assert.equal(replayNavRes.autoClose, false);
    assert(calls.includes('replayRange:7d'));
    assert(calls.includes('navigateTo:replay'));

    // 7b. Verify all remaining core command executors execute real handlers
    const pauseExec = await executeVyboIntent(pauseEs!, ctx);
    assert.equal(pauseExec.ok, true);
    assert(calls.includes('togglePlay'));

    ctx.isPlaying = false;
    const resumeExec = await executeVyboIntent(continuaEs!, ctx);
    assert.equal(resumeExec.ok, true);

    const nextExec = await executeVyboIntent(siguienteEs!, ctx);
    assert.equal(nextExec.ok, true);
    assert(calls.includes('nextTrack'));

    const restartExec = await executeVyboIntent(reiniciaEs!, ctx);
    assert.equal(restartExec.ok, true);
    assert(calls.includes('seek:0'));

    const volExec = await executeVyboIntent(vol50Es!, ctx);
    assert.equal(volExec.ok, true);
    assert(calls.includes('setVolume:0.5'));

    const cinemaExec = await executeVyboIntent(cinemaEs!, ctx);
    assert.equal(cinemaExec.ok, true);
    assert(calls.includes('visualMode:cinema'));

    const lyricsOnlyExec = await executeVyboIntent(lyricsOnlyEs!, ctx);
    assert.equal(lyricsOnlyExec.ok, true);
    assert(calls.includes('visualMode:lyrics-only'));

    // Visual mode live state verification + dirty-settings guard + mobile cinema close
    let liveActiveView: 'home' | 'settings' = 'settings';
    let liveVisualMode: 'normal' | 'cinema' | 'lyrics-only' | 'canvas-lyrics' = 'normal';
    let mobileNpClosed = false;
    const verifiedVisualCtx: VyboActionContext = {
      ...ctx,
      activeView: 'settings',
      isMobileViewport: true,
      closeMobileNowPlaying: () => {
        mobileNpClosed = true;
      },
      setVisualMode: (mode) => {
        liveVisualMode = mode;
        if (mode !== 'normal') {
          liveActiveView = 'home';
        }
      },
      getVisualStateSnapshot: () => ({
        activeView: liveActiveView,
        visualMode: liveVisualMode,
        cinemaSubMode: 'canvas',
        cinemaShowLyrics: liveVisualMode === 'canvas-lyrics',
        lyricsHiddenInLyricsMode: false,
        mobileNowPlayingMode: liveVisualMode === 'lyrics-only' ? 'lyrics-only' : 'canvas',
        mobileLyricsOverlay: liveVisualMode === 'canvas-lyrics',
        isMobileNowPlayingOpen: false,
        isMobileViewport: true,
      }),
    };
    const verifiedLyricsExec = await executeVyboIntent(
      { action: 'set_visual_mode', language: 'es', confidence: 0.96, visualMode: 'lyrics-only' },
      verifiedVisualCtx
    );
    assert.equal(verifiedLyricsExec.ok, true);
    assert.equal(verifiedLyricsExec.expression, 'success');
    assert.equal(verifiedLyricsExec.autoClose, false);
    assert.equal(liveActiveView, 'home');
    assert.equal(liveVisualMode, 'lyrics-only');

    const verifiedCinemaExec = await executeVyboIntent(
      { action: 'set_visual_mode', language: 'es', confidence: 0.96, visualMode: 'cinema' },
      verifiedVisualCtx
    );
    assert.equal(verifiedCinemaExec.ok, true);
    assert.equal(mobileNpClosed, true, 'Cinema mode on mobile must close Now Playing overlay');

    const blockedVisualCtx: VyboActionContext = {
      ...ctx,
      activeView: 'settings',
      isSettingsDirty: true,
      setVisualMode: () => {
        // Blocked by unsaved settings navigation guard in VybeContext
      },
      getVisualStateSnapshot: () => ({
        activeView: 'settings',
        visualMode: 'normal',
        cinemaSubMode: 'canvas',
        cinemaShowLyrics: false,
        lyricsHiddenInLyricsMode: false,
        mobileNowPlayingMode: 'canvas',
        mobileLyricsOverlay: false,
        isMobileNowPlayingOpen: false,
        isMobileViewport: false,
      }),
    };
    const blockedVisualExec = await executeVyboIntent(
      { action: 'set_visual_mode', language: 'es', confidence: 0.96, visualMode: 'canvas-lyrics' },
      blockedVisualCtx
    );
    assert.equal(blockedVisualExec.ok, false);
    assert.equal(blockedVisualExec.expression, 'worried');
    assert.equal(blockedVisualExec.autoClose, false);

    const libExec = await executeVyboIntent(libraryEs!, ctx);
    assert.equal(libExec.ok, true);
    assert(calls.includes('navigateTo:library'));

    const favExec = await executeVyboIntent(favEs!, ctx);
    assert.equal(favExec.ok, true);
    assert(calls.includes(`toggleFavorite:${localTrack.id}`));

    // 7c. Verify Overhaul Executor scenarios: Favorites tab, Playlists tab, Repeat confirmation, Same-artist different track
    const openFavExec = await executeVyboIntent(navFavorites!, ctx);
    assert.equal(openFavExec.ok, true);
    assert.equal(openFavExec.autoClose, false);
    assert(calls.includes('navigateTo:library:favorites'));

    const openPlExec = await executeVyboIntent(navPlaylists!, ctx);
    assert.equal(openPlExec.ok, true);
    assert.equal(openPlExec.autoClose, false);
    assert(calls.includes('navigateTo:library:playlists'));

    const repeatConfirmExec = await executeVyboIntent(repeatAmbiguous!, ctx);
    assert.equal(repeatConfirmExec.expression, 'confused');
    assert.equal(repeatConfirmExec.autoClose, false);
    assert.equal(repeatConfirmExec.pendingClarification?.kind, 'confirm_repeat');
    assert(
      (repeatConfirmExec.pendingClarification?.options.length || 0) >= 2,
      'Expected confirm_repeat options'
    );

    const sameArtistExec = await executeVyboIntent(sameArtistOther!, ctx);
    assert.equal(sameArtistExec.ok, true);
    assert.equal(sameArtistExec.expression, 'success');
    assert.equal(sameArtistExec.autoClose, false);
    assert(
      calls.includes('playTrackList:local-file-test-2'),
      'Expected different track by Klangwerk (not current local-file-test-1)'
    );

    const playFavExec = await executeVyboIntent(playFavoritesCmd!, ctx);
    assert.equal(playFavExec.ok, true);
    assert.equal(playFavExec.autoClose, false);

    // Source invariant: VYBO never auto-closes on command completion
    const executorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/vyboActionExecutor.ts'),
      'utf8'
    );
    assert.equal(
      executorSrc.includes('autoClose: true'),
      false,
      'vyboActionExecutor.ts must never set autoClose: true'
    );

    // Explicit dismiss_vybo phrases -> dismiss: true, autoClose: false
    const byeEs = tryDeterministicParse('adiós', 'es');
    assert.equal(byeEs?.action, 'dismiss_vybo');
    const closeEn = tryDeterministicParse('close vybo', 'en');
    assert.equal(closeEn?.action, 'dismiss_vybo');
    const byeExec = await executeVyboIntent(byeEs!, ctx);
    assert.equal(byeExec.ok, true);
    assert.equal(byeExec.dismiss, true);
    assert.equal(byeExec.autoClose, false);

    // 7d. Bilingual Podcast Voice Control: deterministic parse + executor integration
    const speedIntent = tryDeterministicParse('Pon la velocidad a 1,5x', 'es');
    assert.equal(speedIntent?.action, 'podcast_action');
    assert.equal(speedIntent?.podcastAction, 'set_speed');
    assert.equal(speedIntent?.playbackSpeed, 1.5);

    const posIntent = tryDeterministicParse('¿Por qué minuto iba?', 'es');
    assert.equal(posIntent?.action, 'podcast_action');
    assert.equal(posIntent?.podcastAction, 'current_position');

    const remIntent = tryDeterministicParse('¿Cuánto falta para que termine?', 'es');
    assert.equal(remIntent?.action, 'podcast_action');
    assert.equal(remIntent?.podcastAction, 'remaining_time');

    const videoIntent = tryDeterministicParse('Pon el vídeo de este episodio', 'es');
    assert.equal(videoIntent?.action, 'podcast_action');
    assert.equal(videoIntent?.podcastAction, 'play_video');

    const followingIntent = tryDeterministicParse('Enséñame los podcasts que sigo', 'es');
    assert.equal(followingIntent?.action, 'podcast_action');
    assert.equal(followingIntent?.podcastAction, 'open_following');

    const podReplayIntent = tryDeterministicParse('Muéstrame mis estadísticas de podcasts', 'es');
    assert.equal(podReplayIntent?.action, 'podcast_action');
    assert.equal(podReplayIntent?.podcastAction, 'open_replay');

    const saveEpIntent = tryDeterministicParse('Guarda este episodio', 'es');
    assert.equal(saveEpIntent?.action, 'podcast_action');
    assert.equal(saveEpIntent?.podcastAction, 'save_episode');

    const followPodIntent = tryDeterministicParse('Sigue este podcast', 'es');
    assert.equal(followPodIntent?.action, 'podcast_action');
    assert.equal(followPodIntent?.podcastAction, 'follow');
    assert.equal(followPodIntent?.podcastQuery, undefined);

    const anotherEpIntent = tryDeterministicParse('Pon otro episodio de ese podcast', 'es');
    assert.equal(anotherEpIntent?.action, 'podcast_action');
    assert.equal(anotherEpIntent?.podcastAction, 'play_another');
    assert.equal(anotherEpIntent?.podcastQuery, undefined);

    const searchPodIntent = tryDeterministicParse('Busca episodios de historia', 'es');
    assert.equal(searchPodIntent?.action, 'podcast_action');
    assert.equal(searchPodIntent?.podcastAction, 'search');
    assert.match(String(searchPodIntent?.podcastQuery || ''), /historia/i);

    const podTrack = makeDummyTrack({
      id: 'pod-ep-test-1',
      sourceType: 'podcast',
      mediaKind: 'podcast',
      title: 'Deep History Episode 42',
      artistName: 'History Studio',
      albumTitle: 'History Vault',
      duration: 1800,
      podcastId: 'apple-999001',
      podcastTitle: 'History Vault',
      feedUrl: 'https://feeds.example.org/history.xml',
      videoUrl: 'https://cdn.example.org/history-42.mp4',
      hasVideo: true,
    });
    const podCalls: string[] = [];
    const podCtx: VyboActionContext = {
      ...ctx,
      currentTrack: podTrack,
      duration: 1800,
      getPlaybackTimingSnapshot: () => ({ currentTime: 625, duration: 1800 }),
      podcastPlaybackSpeed: 1,
      podcastMediaMode: 'audio',
      podcastLibrary: {
        followed: [
          {
            podcastId: 'apple-999001',
            feedUrl: 'https://feeds.example.org/history.xml',
            title: 'History Vault',
            publisher: 'History Studio',
            artwork: '',
            description: 'Weekly deep dives.',
            categories: ['History'],
            episodeCount: 42,
            followedAt: Date.now() - 1000,
          },
        ],
        savedEpisodes: [],
        continueListening: [],
        history: [],
      },
      setPodcastPlaybackSpeed: (sp) => podCalls.push(`podSpeed:${sp}`),
      setPodcastMediaMode: (m) => podCalls.push(`podMedia:${m}`),
      setRequestedPodcastSection: (s) => podCalls.push(`podSection:${s}`),
      setRequestedReplayCategory: (c) => podCalls.push(`replayCategory:${c}`),
      setPodcastSearchQuery: (q) => podCalls.push(`podSearch:${q}`),
      followPodcastShow: async (show) => {
        podCalls.push(`followShow:${show.id}`);
        return true;
      },
      savePodcastEpisodeAction: async (ep) => {
        podCalls.push(`saveEp:${ep.id}`);
        return true;
      },
      conversationContext: {
        ...ctx.conversationContext,
        lastPodcastId: 'apple-999001',
        lastPodcastTitle: 'History Vault',
        lastEpisodeId: podTrack.id,
      },
    };

    const speedExec = await executeVyboIntent(speedIntent!, podCtx);
    assert.equal(speedExec.ok, true);
    assert.equal(speedExec.autoClose, false);
    assert(podCalls.includes('podSpeed:1.5'));

    const posExec = await executeVyboIntent(posIntent!, podCtx);
    assert.equal(posExec.ok, true);
    assert.equal(posExec.autoClose, false);
    assert(posExec.message.includes('10:25'));

    const remExec = await executeVyboIntent(remIntent!, podCtx);
    assert.equal(remExec.ok, true);
    assert.equal(remExec.autoClose, false);
    assert(remExec.message.includes('19:35'));

    const videoExec = await executeVyboIntent(videoIntent!, podCtx);
    assert.equal(videoExec.ok, true);
    assert.equal(videoExec.autoClose, false);
    assert(podCalls.includes('podMedia:video'));

    const followingExec = await executeVyboIntent(followingIntent!, podCtx);
    assert.equal(followingExec.ok, true);
    assert(podCalls.includes('podSection:following'));
    assert.equal(followingExec.resultCards?.[0]?.kind, 'podcast');

    const podReplayExec = await executeVyboIntent(podReplayIntent!, podCtx);
    assert.equal(podReplayExec.ok, true);
    assert(podCalls.includes('replayCategory:podcasts'));

    const saveEpExec = await executeVyboIntent(saveEpIntent!, podCtx);
    assert.equal(saveEpExec.ok, true);
    assert(podCalls.includes('saveEp:pod-ep-test-1'));

    const followPodExec = await executeVyboIntent(followPodIntent!, podCtx);
    assert.equal(followPodExec.ok, true);
    assert(podCalls.includes('followShow:apple-999001'));

    // 7e. Podcast video resolution, candidate disambiguation & new video intents
    const findVidIntent = tryDeterministicParse('Busca la versión en vídeo de este episodio', 'es');
    assert.equal(findVidIntent?.action, 'podcast_action');
    assert.equal(findVidIntent?.podcastAction, 'find_video');

    const latestVidIntent = tryDeterministicParse('Pon el último episodio de History Vault en vídeo', 'es');
    assert.equal(latestVidIntent?.action, 'podcast_action');
    assert.equal(latestVidIntent?.podcastAction, 'play_latest_video');

    const resumeVidIntent = tryDeterministicParse('Resume this podcast in video', 'en');
    assert.equal(resumeVidIntent?.action, 'podcast_action');
    assert.equal(resumeVidIntent?.podcastAction, 'resume_video');

    let selectedSourceId = '';
    const disambigCtx: VyboActionContext = {
      ...podCtx,
      selectPodcastVideoSource: (id) => {
        selectedSourceId = id;
      },
      resolveVideoForCurrentPodcast: async () => ({
        episodeId: podTrack.id,
        hasPlayableVideo: true,
        recommendedSourceId: 'yt-cand-1',
        selectionRequired: true,
        spotifyStatus: 'no-match',
        youtubeStatus: 'candidates',
        notice: null,
        sources: [
          {
            id: 'yt-cand-1',
            type: 'youtube',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            label: 'YouTube',
            providerName: 'YouTube',
            videoId: 'dQw4w9WgXcQ',
            title: 'History Vault Ep 42 (Video)',
            channelTitle: 'History Studio',
            verified: true,
            confidence: 0.9,
            durationSec: 1800,
          },
          {
            id: 'yt-cand-2',
            type: 'youtube',
            url: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
            label: 'YouTube',
            providerName: 'YouTube',
            videoId: '9bZkp7q19f0',
            title: 'History Vault Ep 42 Clips',
            channelTitle: 'Clips Channel',
            verified: true,
            confidence: 0.85,
            durationSec: 1790,
          },
        ],
        youtubeCandidates: [
          {
            id: 'yt-cand-1',
            type: 'youtube',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            label: 'YouTube',
            providerName: 'YouTube',
            videoId: 'dQw4w9WgXcQ',
            title: 'History Vault Ep 42 (Video)',
            channelTitle: 'History Studio',
            verified: true,
            confidence: 0.9,
            durationSec: 1800,
          },
          {
            id: 'yt-cand-2',
            type: 'youtube',
            url: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
            label: 'YouTube',
            providerName: 'YouTube',
            videoId: '9bZkp7q19f0',
            title: 'History Vault Ep 42 Clips',
            channelTitle: 'Clips Channel',
            verified: true,
            confidence: 0.85,
            durationSec: 1790,
          },
        ],
      }),
    };
    const disambigExec = await executeVyboIntent(videoIntent!, disambigCtx);
    assert.equal(disambigExec.ok, true);
    assert.equal(disambigExec.autoClose, false);
    assert.equal(disambigExec.resultCards?.length, 2);
    assert.equal(disambigExec.resultCards?.[0]?.kind, 'video_source');
    assert.equal(disambigExec.pendingClarification?.kind, 'podcast_choice');

    const pickVideoCandidate = await executeVyboIntent(
      { action: 'clarify', language: 'es', confidence: 1, clarificationChoiceIndex: 1 },
      disambigCtx,
      disambigExec.pendingClarification
    );
    assert.equal(pickVideoCandidate.ok, true);
    assert.equal(selectedSourceId, 'yt-cand-2');

    const unavailableVidCtx: VyboActionContext = {
      ...podCtx,
      resolveVideoForCurrentPodcast: async () => ({
        episodeId: podTrack.id,
        hasPlayableVideo: false,
        recommendedSourceId: null,
        selectionRequired: false,
        spotifyStatus: 'no-match',
        youtubeStatus: 'no-match',
        notice: 'No playable official video stream found for this episode.',
        sources: [],
        youtubeCandidates: [],
      }),
    };
    const unavailableVidExec = await executeVyboIntent(videoIntent!, unavailableVidCtx);
    assert.equal(unavailableVidExec.ok, false);
    assert.equal(unavailableVidExec.expression, 'worried');
    assert.equal(unavailableVidExec.autoClose, false);

    // 7f. New VYBO podcast/video/dock intents: YouTube search, video check, compact/expand dock, audio switch, resume-where-left-off
    const ytLookupIntent = tryDeterministicParse('Busca este podcast en YouTube.', 'es');
    assert.equal(ytLookupIntent?.action, 'podcast_action');
    assert.equal(ytLookupIntent?.podcastAction, 'find_video');
    assert.equal(ytLookupIntent?.podcastQuery, undefined);

    const checkVideoIntent = tryDeterministicParse('¿Este episodio tiene vídeo?', 'es');
    assert.equal(checkVideoIntent?.action, 'podcast_action');
    assert.equal(checkVideoIntent?.podcastAction, 'check_video');

    const switchAudioIntent = tryDeterministicParse('Cambia a audio.', 'es');
    assert.equal(switchAudioIntent?.action, 'podcast_action');
    assert.equal(switchAudioIntent?.podcastAction, 'play_video');
    assert.equal(switchAudioIntent?.podcastQuery, 'audio');

    const minimizeVidIntent = tryDeterministicParse('Pon el vídeo en pequeño.', 'es');
    assert.equal(minimizeVidIntent?.action, 'podcast_action');
    assert.equal(minimizeVidIntent?.podcastAction, 'minimize_video');

    const expandVidIntent = tryDeterministicParse('Amplía el vídeo.', 'es');
    assert.equal(expandVidIntent?.action, 'podcast_action');
    assert.equal(expandVidIntent?.podcastAction, 'expand_video');

    const resumeWhereLeftIntent = tryDeterministicParse('Continúa el podcast donde lo dejé.', 'es');
    assert.equal(resumeWhereLeftIntent?.action, 'podcast_action');
    assert.equal(resumeWhereLeftIntent?.podcastAction, 'continue_listening');

    const compactStates: boolean[] = [];
    const dockCtx: VyboActionContext = {
      ...disambigCtx,
      setPodcastVideoCompact: (c) => compactStates.push(c),
    };
    const minExec = await executeVyboIntent(minimizeVidIntent!, dockCtx);
    assert.equal(minExec.ok, true);
    assert.equal(minExec.autoClose, false);
    const expExec = await executeVyboIntent(expandVidIntent!, dockCtx);
    assert.equal(expExec.ok, true);
    assert.equal(expExec.autoClose, false);
    assert.deepEqual(compactStates, [true, false]);

    const checkYesExec = await executeVyboIntent(checkVideoIntent!, disambigCtx);
    assert.equal(checkYesExec.ok, true);
    assert.equal(checkYesExec.autoClose, false);
    assert((checkYesExec.resultCards?.length || 0) >= 1);

    const checkNoExec = await executeVyboIntent(checkVideoIntent!, unavailableVidCtx);
    assert.equal(checkNoExec.ok, true);
    assert.equal(checkNoExec.autoClose, false);
    assert.match(checkNoExec.message, /no playable official video|no tiene/i);

    const stageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PodcastVideoStage.tsx'),
      'utf8'
    );
    assert.equal(
      stageSrc.includes('handleFullscreen'),
      false,
      'Buggy custom fullscreen button handler must remain removed from PodcastVideoStage.tsx'
    );

    // Playback confirmation failure -> MUST NOT report green success or autoClose!
    const failingPlaybackCtx: VyboActionContext = {
      ...ctx,
      awaitPlaybackOutcome: async () => ({
        ok: false,
        error: 'Spotify Premium required for Web Playback SDK',
      }),
    };
    const restrictedRes = await executeVyboIntent(
      {
        action: 'play_music',
        language: 'es',
        confidence: 0.95,
        query: 'Midnight Circuit',
      },
      failingPlaybackCtx
    );
    assert.equal(restrictedRes.ok, false);
    assert.equal(restrictedRes.expression, 'worried');
    assert.equal(restrictedRes.autoClose, false);
    assert(restrictedRes.message.includes('Spotify Premium'));

    // 8. Verify VYBO TTS, SFX, Tutorial & Mic preferences persist through /api/user/data
    const putDataRes = await fetch(`${baseUrl}/api/user/data`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        settings: {
          language: 'en',
          vyboVoiceAutoSpeak: true,
          vyboVoiceLang: 'en',
          vyboVoiceName: 'Kore',
          vyboVoiceVolume: 0.75,
          vyboSfxEnabled: false,
          vyboSfxVolume: 0.35,
          vyboTutorialCompleted: true,
          vyboMicDeviceId: 'usb-studio-mic-01',
          vyboHandsFreeEnabled: true,
          vyboHandsFreeConsentGranted: true,
          vyboMicMuted: false,
          vyboSilenceTimeoutMs: 1850,
        },
        playlists: [],
        favorites: [],
        savedAlbums: [],
      }),
    });
    assert.equal(putDataRes.status, 200);

    const getDataRes = await fetch(`${baseUrl}/api/user/data`, {
      headers: { Cookie: cookie },
    });
    assert.equal(getDataRes.status, 200);
    const savedUserData = (await getDataRes.json()) as {
      settings: Record<string, unknown>;
    };
    assert.equal(savedUserData.settings.vyboVoiceAutoSpeak, true);
    assert.equal(savedUserData.settings.vyboVoiceLang, 'en');
    assert.equal(savedUserData.settings.vyboVoiceName, 'Kore');
    assert.equal(savedUserData.settings.vyboVoiceVolume, 0.75);
    assert.equal(savedUserData.settings.vyboSfxEnabled, false);
    assert.equal(savedUserData.settings.vyboSfxVolume, 0.35);
    assert.equal(savedUserData.settings.vyboTutorialCompleted, true);
    assert.equal(savedUserData.settings.vyboMicDeviceId, 'usb-studio-mic-01');
    assert.equal(savedUserData.settings.vyboHandsFreeEnabled, true);
    assert.equal(savedUserData.settings.vyboHandsFreeConsentGranted, true);
    assert.equal(savedUserData.settings.vyboMicMuted, false);
    assert.equal(savedUserData.settings.vyboSilenceTimeoutMs, 1850);

    // 9. Verify Emotional Color System, Smooth Interpolation, Gaze Bounds & Searching Kinematics
    assert.deepEqual(
      resolveTargetEmotionRgb('listening', [240, 120, 90]),
      VYBO_EMOTION_COLORS.listening
    );
    assert.deepEqual(
      resolveTargetEmotionRgb('worried', [240, 120, 90]),
      VYBO_EMOTION_COLORS.worried
    );
    assert.deepEqual(
      resolveTargetEmotionRgb('confused', [240, 120, 90]),
      VYBO_EMOTION_COLORS.confused
    );
    assert.deepEqual(
      resolveTargetEmotionRgb('success', [240, 120, 90]),
      VYBO_EMOTION_COLORS.success
    );
    const dynamicCoral = resolveTargetEmotionRgb('idle', [235, 118, 92]);
    assert(dynamicCoral[0] > dynamicCoral[2], 'Idle must preserve artwork hue');
    const processingFromCoral = resolveTargetEmotionRgb('processing', [235, 118, 92]);
    assert(
      processingFromCoral[0] >= dynamicCoral[0] &&
        processingFromCoral[0] > processingFromCoral[2],
      'Processing uses dynamic artwork family rather than a sixth unrelated hue'
    );

    const midRgb = interpolateRgbColor([64, 221, 242], [255, 184, 92], 0.5);
    assert(midRgb[0] > 140 && midRgb[0] < 180);

    // Parallel non-cross-eyed mouse gaze target stays strictly inside CRT bounds
    const farRightGaze = computeMouseGazeTarget(2400, -1200, 640, 320);
    assert(farRightGaze.eyeOffsetX > 0 && farRightGaze.eyeOffsetX <= 5.0);
    assert(farRightGaze.eyeOffsetY < 0 && farRightGaze.eyeOffsetY >= -2.9);
    assert(Math.abs(farRightGaze.headTiltDeg) <= 2.2);

    for (let t = 0; t < 12; t += 0.25) {
      const k = computeSearchingKinematics(t);
      assert(Math.abs(k.leftEyeOffsetX) <= 5.0);
      assert(Math.abs(k.rightEyeOffsetX) <= 5.0);
      assert(Math.abs(k.leftEyeOffsetX - k.rightEyeOffsetX) < 1.0);
      assert(k.narrowScaleY >= 0.78 && k.narrowScaleY <= 0.96);
    }

    console.log('ALL VYBO VERIFICATION CHECKS PASSED!');
  } finally {
    if (prevGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    }
    server.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('VYBO verification failed:', err);
  process.exit(1);
});
