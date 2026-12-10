import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import {
  detectLanguageHint,
  normalizeUtterance,
  tryDeterministicParse,
  type VyboLanguage,
} from '../src/services/vyboDeterministicParser.ts';

export type { VyboLanguage };
export { tryDeterministicParse };

export type VyboIntentAction =
  | 'play_music'
  | 'queue_track'
  | 'playback_control'
  | 'set_volume'
  | 'toggle_shuffle'
  | 'set_repeat'
  | 'toggle_favorite'
  | 'playlist_action'
  | 'podcast_action'
  | 'navigate'
  | 'set_visual_mode'
  | 'room_action'
  | 'replay_query'
  | 'answer_now_playing'
  | 'dismiss_vybo'
  | 'clarify'
  | 'not_understood'
  | 'unsupported';

export interface VyboStructuredIntent {
  action: VyboIntentAction;
  language: VyboLanguage;
  confidence: number;
  replyText?: string;
  // play_music / queue_track / search
  query?: string;
  artistQuery?: string;
  trackQuery?: string;
  itemType?: 'track' | 'artist' | 'album' | 'playlist' | 'podcast' | 'episode' | 'any';
  source?: 'any' | 'spotify' | 'local';
  shuffle?: boolean;
  excludeCurrentTrack?: boolean;
  referenceLastArtist?: boolean;
  selectionStrategy?: 'exact' | 'another' | 'artist_other';
  needsConfirmation?: boolean;
  queueMode?: 'next' | 'end';
  queueTarget?: 'personal' | 'room';
  // playback_control
  playbackCommand?:
    | 'pause'
    | 'resume'
    | 'toggle'
    | 'next'
    | 'previous'
    | 'restart'
    | 'seek_relative'
    | 'seek_to';
  seekSeconds?: number;
  // volume & repeat & shuffle
  volumeMode?: 'set' | 'up' | 'down' | 'mute' | 'unmute';
  volumeValue?: number;
  shuffleEnabled?: boolean;
  repeatMode?: 'off' | 'all' | 'one' | 'cycle';
  // favorite
  favoriteAction?: 'like' | 'unlike' | 'toggle';
  // playlist
  playlistAction?:
    | 'create'
    | 'add_current'
    | 'add_query'
    | 'open'
    | 'play'
    | 'play_favorites'
    | 'search_in_playlists';
  playlistName?: string;
  // podcast
  podcastAction?:
    | 'search'
    | 'play_latest'
    | 'play_another'
    | 'continue_listening'
    | 'open_library'
    | 'open_following'
    | 'open_saved'
    | 'open_detail'
    | 'follow'
    | 'unfollow'
    | 'save_episode'
    | 'unsave_episode'
    | 'set_speed'
    | 'remaining_time'
    | 'current_position'
    | 'play_video'
    | 'play_latest_video'
    | 'find_video'
    | 'resume_video'
    | 'open_replay';
  podcastQuery?: string;
  playbackSpeed?: number;
  // navigate
  view?:
    | 'home'
    | 'discover'
    | 'search'
    | 'library'
    | 'podcasts'
    | 'podcast'
    | 'replay'
    | 'rooms'
    | 'settings';
  homeSurface?: 'stage' | 'feed';
  libraryTab?:
    | 'favorites'
    | 'playlists'
    | 'albums'
    | 'history'
    | 'local'
    | 'podcasts';
  replayRange?: 'today' | '7d' | '30d' | 'year' | 'all';
  // visual mode & layout
  visualMode?: 'normal' | 'canvas-lyrics' | 'lyrics-only' | 'cinema';
  cinemaSubMode?: 'canvas' | 'ambient' | 'lyrics';
  layoutPreset?: string;
  toggleQueue?: boolean;
  showLyrics?: boolean;
  // rooms
  roomAction?:
    | 'open_lobby'
    | 'open_mine'
    | 'create'
    | 'join'
    | 'leave'
    | 'add_current_track'
    | 'show_queue'
    | 'list_participants'
    | 'vote_current';
  roomTitle?: string;
  inviteCode?: string;
  voteValue?: 'up' | 'down';
  // replay
  replayFocus?:
    | 'summary'
    | 'top_artist'
    | 'top_track'
    | 'top_tracks'
    | 'top_artists'
    | 'top_favorites'
    | 'streak';
  // clarification selection
  clarificationChoiceIndex?: number;
  clarificationRejection?: 'none_retry' | 'cancel';
  clarificationMatchedValue?: string;
}

export interface VyboContextSummary {
  language?: VyboLanguage;
  activeView?: string;
  visualMode?: string;
  layoutPreset?: string;
  isPlaying?: boolean;
  volumePct?: number;
  isMuted?: boolean;
  shuffle?: boolean;
  repeat?: string;
  podcastPlaybackSpeed?: number;
  spotifyAuthenticated?: boolean;
  activeRoomId?: string | null;
  currentTrack?: {
    id: string;
    title: string;
    artist: string;
    album: string;
    sourceType?: string;
    podcastTitle?: string;
    positionSec?: number;
    durationSec?: number;
  } | null;
  playlistNames?: string[];
  localTrackCount?: number;
  conversationContext?: {
    lastIntent?: string;
    lastQuery?: string;
    lastArtist?: string;
    lastTrackId?: string;
    lastTrackTitle?: string;
    lastPlaylistName?: string;
    lastPodcastId?: string;
    lastPodcastTitle?: string;
    lastEpisodeId?: string;
    lastEpisodeTitle?: string;
    lastRoomTitle?: string;
    awaitingField?: string;
  } | null;
}

export interface VyboPendingClarification {
  kind:
    | 'play_candidate'
    | 'confirm_track'
    | 'artist_followup'
    | 'playlist_choice'
    | 'podcast_choice'
    | 'room_choice'
    | 'confirm_repeat'
    | 'generic';
  prompt: string;
  originalQuery?: string;
  options: Array<{
    id: string;
    label: string;
    subtitle?: string;
    itemType?:
      | 'track'
      | 'artist'
      | 'album'
      | 'playlist'
      | 'podcast'
      | 'episode'
      | 'room'
      | 'action';
  }>;
}

const VYBO_NLU_MODEL = 'gemini-4-hydrogen';
const VYBO_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const VYBO_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const rateBuckets = new Map<string, number[]>();

function checkVyboRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = rateBuckets.get(bucketKey) || [];
  const valid = existing.filter((ts) => ts > cutoff);
  if (valid.length >= maxRequests) {
    rateBuckets.set(bucketKey, valid);
    return false;
  }
  valid.push(now);
  rateBuckets.set(bucketKey, valid);
  if (rateBuckets.size > 2000) {
    const firstKey = rateBuckets.keys().next().value;
    if (firstKey) rateBuckets.delete(firstKey);
  }
  return true;
}

function cleanEnvSecret(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getVyboServerStatus() {
  const geminiConfigured = Boolean(cleanEnvSecret(process.env.GEMINI_API_KEY));
  return {
    geminiConfigured,
    nluModel: VYBO_NLU_MODEL,
    transcribeModel: VYBO_TRANSCRIBE_MODEL,
    ttsModel: VYBO_TTS_MODEL,
    features: {
      aiNlu: geminiConfigured,
      serverTranscription: geminiConfigured,
      geminiTts: geminiConfigured,
    },
  };
}

function createGeminiClient(apiVersion?: 'v1beta') {
  const apiKey = cleanEnvSecret(process.env.GEMINI_API_KEY);
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Deterministic command parsing is shared via ../src/services/vyboDeterministicParser.ts
// so client and server interpret direct bilingual commands identically without AI dependency.
void detectLanguageHint;
void normalizeUtterance;

const VYBO_INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    action: {
      type: Type.STRING,
      description:
        'Exactly one supported VYBE action: play_music, queue_track, playback_control, set_volume, toggle_shuffle, set_repeat, toggle_favorite, playlist_action, podcast_action, navigate, set_visual_mode, room_action, replay_query, answer_now_playing, dismiss_vybo, clarify, not_understood, unsupported.',
    },
    language: {
      type: Type.STRING,
      description: 'Response language: es or en matching the user utterance.',
    },
    confidence: {
      type: Type.NUMBER,
      description: 'Confidence score from 0.0 to 1.0.',
    },
    replyText: {
      type: Type.STRING,
      description:
        'Brief, natural, friendly response (max 18 words) in the user language. For clarify/not_understood/unsupported, state clearly what is needed or unsupported.',
    },
    query: {
      type: Type.STRING,
      description: 'Search query for song, artist, album, playlist, or mood.',
    },
    artistQuery: { type: Type.STRING },
    trackQuery: { type: Type.STRING },
    itemType: {
      type: Type.STRING,
      description: 'track | artist | album | playlist | podcast | episode | any',
    },
    source: {
      type: Type.STRING,
      description: 'any | spotify | local',
    },
    shuffle: { type: Type.BOOLEAN },
    excludeCurrentTrack: { type: Type.BOOLEAN },
    referenceLastArtist: { type: Type.BOOLEAN },
    selectionStrategy: {
      type: Type.STRING,
      description: 'exact | another | artist_other',
    },
    needsConfirmation: { type: Type.BOOLEAN },
    queueMode: {
      type: Type.STRING,
      description: 'next | end',
    },
    queueTarget: {
      type: Type.STRING,
      description: 'personal | room',
    },
    playbackCommand: {
      type: Type.STRING,
      description:
        'pause | resume | toggle | next | previous | restart | seek_relative | seek_to',
    },
    seekSeconds: { type: Type.NUMBER },
    volumeMode: {
      type: Type.STRING,
      description: 'set | up | down | mute | unmute',
    },
    volumeValue: { type: Type.NUMBER },
    shuffleEnabled: { type: Type.BOOLEAN },
    repeatMode: {
      type: Type.STRING,
      description: 'off | all | one | cycle',
    },
    favoriteAction: {
      type: Type.STRING,
      description: 'like | unlike | toggle',
    },
    playlistAction: {
      type: Type.STRING,
      description:
        'create | add_current | add_query | open | play | play_favorites | search_in_playlists',
    },
    playlistName: { type: Type.STRING },
    podcastAction: {
      type: Type.STRING,
      description:
        'search | play_latest | play_another | continue_listening | open_library | open_following | open_saved | open_detail | follow | unfollow | save_episode | unsave_episode | set_speed | remaining_time | current_position | play_video | play_latest_video | find_video | resume_video | minimize_video | expand_video | check_video | open_replay',
    },
    podcastQuery: { type: Type.STRING },
    playbackSpeed: { type: Type.NUMBER },
    view: {
      type: Type.STRING,
      description:
        'home | discover | search | library | podcasts | podcast | replay | rooms | settings',
    },
    homeSurface: {
      type: Type.STRING,
      description: 'stage | feed',
    },
    libraryTab: {
      type: Type.STRING,
      description: 'favorites | playlists | albums | history | local | podcasts',
    },
    replayRange: {
      type: Type.STRING,
      description: 'today | 7d | 30d | year | all',
    },
    visualMode: {
      type: Type.STRING,
      description: 'normal | canvas-lyrics | lyrics-only | cinema',
    },
    cinemaSubMode: {
      type: Type.STRING,
      description: 'canvas | ambient | lyrics',
    },
    layoutPreset: {
      type: Type.STRING,
      description:
        'cinematic-minimal | ultra-minimal | aether | nocturne | orbit-player | floating-studio | music-hub',
    },
    toggleQueue: { type: Type.BOOLEAN },
    showLyrics: { type: Type.BOOLEAN },
    roomAction: {
      type: Type.STRING,
      description:
        'open_lobby | open_mine | create | join | leave | add_current_track | show_queue | list_participants | vote_current',
    },
    roomTitle: { type: Type.STRING },
    inviteCode: { type: Type.STRING },
    voteValue: {
      type: Type.STRING,
      description: 'up | down',
    },
    replayFocus: {
      type: Type.STRING,
      description:
        'summary | top_artist | top_track | top_tracks | top_artists | top_favorites | streak',
    },
    clarificationChoiceIndex: { type: Type.NUMBER },
    clarificationRejection: {
      type: Type.STRING,
      description: 'none_retry | cancel',
    },
    clarificationMatchedValue: { type: Type.STRING },
  },
  required: ['action', 'language', 'confidence'],
};

const ALLOWED_VYBO_ACTIONS = new Set<VyboIntentAction>([
  'play_music',
  'queue_track',
  'playback_control',
  'set_volume',
  'toggle_shuffle',
  'set_repeat',
  'toggle_favorite',
  'playlist_action',
  'podcast_action',
  'navigate',
  'set_visual_mode',
  'room_action',
  'replay_query',
  'answer_now_playing',
  'dismiss_vybo',
  'clarify',
  'not_understood',
  'unsupported',
]);

function classifyGeminiError(
  err: unknown,
  lang: VyboLanguage
): { errorCode: string; httpStatus: number; message: string; diagnostic: string } {
  const rawMsg = err instanceof Error ? err.message : String(err || 'Gemini request failed');
  const lower = rawMsg.toLowerCase();
  const statusFromErr =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    statusFromErr === 401 ||
    /\bapi_key_invalid\b|invalid api key|unauthorized|unauthenticated/.test(lower)
  ) {
    return {
      errorCode: 'GEMINI_API_KEY_INVALID',
      httpStatus: 502,
      diagnostic: `auth/key failure (${statusFromErr ?? 'unknown'})`,
      message:
        lang === 'es'
          ? 'La clave de Gemini AI en el servidor no es válida o fue rechazada.'
          : 'The configured Gemini AI server key was rejected.',
    };
  }
  if (statusFromErr === 403 || /\bpermission_denied\b|forbidden/.test(lower)) {
    return {
      errorCode: 'GEMINI_PERMISSION_DENIED',
      httpStatus: 502,
      diagnostic: `permission denied (${statusFromErr ?? 403})`,
      message:
        lang === 'es'
          ? 'El proveedor de IA rechazó el permiso de esta solicitud compleja.'
          : 'The AI provider denied permission for this complex request.',
    };
  }
  if (statusFromErr === 429 || /\bresource_exhausted\b|rate limit|quota/.test(lower)) {
    return {
      errorCode: 'GEMINI_RATE_LIMITED',
      httpStatus: 429,
      diagnostic: 'rate limit / quota exhausted',
      message:
        lang === 'es'
          ? 'El servicio opcional de IA alcanzó su límite temporal. Comandos directos siguen funcionando.'
          : 'Optional AI service hit its temporary rate limit. Direct commands still work.',
    };
  }
  if (statusFromErr === 404 || /\bnot_found\b|model.*not found/.test(lower)) {
    return {
      errorCode: 'GEMINI_MODEL_UNAVAILABLE',
      httpStatus: 502,
      diagnostic: `model unavailable: ${VYBO_NLU_MODEL}`,
      message:
        lang === 'es'
          ? 'El modelo opcional de IA no está disponible ahora mismo.'
          : 'The optional AI model is currently unavailable.',
    };
  }
  return {
    errorCode: 'GEMINI_REQUEST_FAILED',
    httpStatus: 502,
    diagnostic: rawMsg.slice(0, 180),
    message:
      lang === 'es'
        ? 'El intérprete opcional de IA falló con esa petición compleja. Prueba un comando directo de canción o control.'
        : 'Optional AI interpretation failed for that complex request. Try a direct song or control command.',
  };
}

async function interpretWithGemini(params: {
  utterance: string;
  language: VyboLanguage;
  contextSummary?: VyboContextSummary;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  pendingClarification?: VyboPendingClarification | null;
}): Promise<
  | { ok: true; intent: VyboStructuredIntent; source: 'gemini' }
  | { ok: false; errorCode: string; httpStatus: number; message: string; diagnostic: string }
> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      ok: false,
      errorCode: 'GEMINI_NOT_CONFIGURED',
      httpStatus: 503,
      diagnostic: 'GEMINI_API_KEY not configured',
      message:
        params.language === 'es'
          ? 'La API opcional de Gemini no está configurada en el servidor (falta GEMINI_API_KEY) para peticiones complejas. Los comandos directos y búsquedas funcionan sin IA.'
          : 'Optional Gemini AI is not configured on the server (missing GEMINI_API_KEY) for complex requests. Direct commands and music searches still work without AI.',
    };
  }

  const ctx = params.contextSummary || {};
  const historyLines = (params.conversationHistory || [])
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'User' : 'VYBO'}: ${h.text.slice(0, 180)}`)
    .join('\n');

  const clarificationText = params.pendingClarification
    ? `Active clarification prompt: "${params.pendingClarification.prompt}". Options: ${params.pendingClarification.options
        .map((o, idx) => `${idx + 1}) ${o.label}${o.subtitle ? ` (${o.subtitle})` : ''}`)
        .join('; ')}.`
    : 'None.';

  const systemInstruction = `You are VYBO's structured command interpreter for VYBE (an interactive music and podcast player).
Map the user's natural-language voice or text utterance to ONE real, supported VYBE action.

CRITICAL RULES:
1. CLASSIFY APP INTENT BEFORE MUSIC SEARCH! NEVER treat app navigation, podcast commands, controls, stats, rooms, or playlist commands ("abre el replay", "enséñame mis favoritos", "repetición activada", "abre mis salas", "busca podcasts de historia") as music song queries.
2. NEVER invent tracks, artists, podcasts, episodes, playlists, statistics, or unsupported capabilities.
3. "otra canción de <artist>" / "algo más de <artist>" / "another song by <artist>" is an INSTRUCTION meaning: play a DIFFERENT track by <artist> (action="play_music", itemType="artist", artistQuery="<artist>", excludeCurrentTrack=true, selectionStrategy="artist_other"). NEVER extract "Otra Canción" as trackQuery!
4. "otra del mismo artista" / "otra canción suya" means referenceLastArtist=true, excludeCurrentTrack=true, itemType="artist", selectionStrategy="artist_other".
5. Detect the user's language (Spanish "es" or English "en"; default to "${params.language}") and reply concisely (max 18 words) in that same language.
6. If the utterance is gibberish, incomplete, noisy transcript fragments, or ambiguous (e.g. "play that song", "pon algo"), use action="not_understood" or action="clarify" with a short helpful prompt.
7. If there is an active clarification with numbered options and the user picks by number/ordinal/artist/name, emit action="clarify" with clarificationChoiceIndex (0-based). If they reject ("ninguna", "busca otra"), emit action="clarify" with clarificationRejection="none_retry". If they cancel, emit clarificationRejection="cancel".
8. Use action="dismiss_vybo" ONLY when the user explicitly dismisses VYBO or says farewell to VYBO alone ("adiós", "hasta luego", "nos vemos", "vete", "cierra vybo", "bye", "goodbye", "see you", "close vybo"). NEVER emit dismiss_vybo when the user is asking for a song or podcast containing those words (e.g. "Pon Adiós de Gustavo Cerati" or "Play Goodbye by Billie Eilish" MUST be play_music!).
9. Supported VYBE features ONLY:
   - play_music: play a track, artist, album, or playlist (from Spotify or local files). Set itemType accurately when the user says "artist", "album", "playlist", or "song/track". Set source="local" if user mentions local files / mp3 / uploaded files.
   - queue_track: add a song next ("pon después / play next" -> queueMode="next") or to the end of queue ("agrega a la cola / add to queue" -> queueMode="end"); set queueTarget="room" if they say "to the room / a la sala".
   - playback_control: pause, resume, toggle, next, previous, restart, seek_relative (seekSeconds + or -), seek_to (seekSeconds).
   - set_volume: set (0..100), up, down, mute, unmute.
   - toggle_shuffle / set_repeat: shuffleEnabled true/false (or omit to toggle), repeatMode off|all|one|cycle. Set needsConfirmation=true for status-like phrases such as "repetición activada".
   - toggle_favorite: like, unlike, or toggle current track.
   - playlist_action: create (playlistName), add_current (add current song to playlistName), add_query (add trackQuery to playlistName), open (playlistName), play (playlistName), play_favorites, search_in_playlists (query).
   - podcast_action: search (podcastQuery for podcasts/topics/creators/categories), play_latest (podcastQuery show name), play_another (podcastQuery or current/last show), continue_listening (resume unfinished podcast episode), open_library (Podcasts Hub), open_following (followed podcasts), open_saved (saved episodes), open_detail (podcastQuery), follow, unfollow, save_episode, unsave_episode, set_speed (playbackSpeed 0.75..2.0), remaining_time, current_position (what minute am I on), play_video (switch current podcast to video or podcastQuery="audio" to switch back to audio), play_latest_video (latest episode in video mode), find_video (search/resolve YouTube or video sources for current or named episode), resume_video (continue unfinished podcast episode directly in video mode), minimize_video (dock/shrink podcast video player), expand_video (enlarge podcast video player), check_video (check whether current episode has playable video), open_replay (podcast listening statistics in Replay).
   - navigate: home (stage or feed), discover, search (set query if searching visually), library (libraryTab: favorites|playlists|albums|history|local|podcasts), podcasts, podcast, replay (with optional replayRange: today|7d|30d|year|all), rooms, settings.
   - set_visual_mode:
     * Lyrics Only ("pon las letras", "quiero ver la letra", "solo letras", "activa lyrics only", "muéstrame las letras de esta canción"): visualMode="lyrics-only", showLyrics=true.
     * Pure Canvas / animated background ("pon canvas", "activa el canvas", "quiero ver el fondo animado", "pon el modo canvas"): visualMode="cinema", cinemaSubMode="canvas", showLyrics=false. NEVER classify these as play_music unless user explicitly asks for a song ("pon la canción Canvas" / "Canvas de <artist>")!
     * Canvas + Lyrics ("pon canvas y letras", "quiero ver las letras con el canvas", "activa canvas + lyrics", "pon el fondo animado con las letras"): visualMode="canvas-lyrics", showLyrics=true.
     * Cinema ("modo cine", "cinema mode"): visualMode="cinema".
     * Normal ("vuelve al modo normal", "modo normal", "salir de canvas"): visualMode="normal".
     * Also supports layoutPreset, toggleQueue, showLyrics.
   - room_action: open_lobby, open_mine, create (roomTitle), join (inviteCode or roomTitle), leave, add_current_track, show_queue, list_participants, vote_current (voteValue: up|down).
   - replay_query: user asks about their listening stats (summary, top_artist, top_track, top_tracks, top_artists, top_favorites, streak) for replayRange (today|7d|30d|year|all) and replayFocus.
   - answer_now_playing: user asks what song/podcast/artist is currently playing.
   - dismiss_vybo: explicit user request to close/dismiss VYBO only.
   - unsupported: user requests something outside VYBE (e.g. weather, alarms, buying tickets, external apps).`;

  const userPrompt = `Current VYBE state:
- Active view: ${ctx.activeView || 'home'}, Visual mode: ${ctx.visualMode || 'normal'}, Layout preset: ${ctx.layoutPreset || 'cinematic-minimal'}
- Playing: ${ctx.isPlaying ? 'yes' : 'no'}, Volume: ${ctx.volumePct ?? 75}%, Muted: ${ctx.isMuted ? 'yes' : 'no'}, Shuffle: ${ctx.shuffle ? 'on' : 'off'}, Repeat: ${ctx.repeat || 'off'}, Podcast speed: ${ctx.podcastPlaybackSpeed ?? 1}x
- Spotify connected: ${ctx.spotifyAuthenticated ? 'yes' : 'no'}, Local tracks count: ${ctx.localTrackCount ?? 0}
- Active listening room: ${ctx.activeRoomId || 'none'}
- Current item: ${
    ctx.currentTrack
      ? ctx.currentTrack.sourceType === 'podcast'
        ? `Podcast episode "${ctx.currentTrack.title}" from "${ctx.currentTrack.podcastTitle || ctx.currentTrack.artist}" (${ctx.currentTrack.positionSec ?? 0}s / ${ctx.currentTrack.durationSec ?? 0}s)`
        : `"${ctx.currentTrack.title}" by ${ctx.currentTrack.artist} (${ctx.currentTrack.album})`
      : 'none'
  }
- User playlists: ${(ctx.playlistNames || []).slice(0, 20).join(', ') || 'none'}
- Conversational memory: ${ctx.conversationContext ? JSON.stringify(ctx.conversationContext) : 'none'}
- Pending clarification: ${clarificationText}
${historyLines ? `Recent turns:\n${historyLines}\n` : ''}
User utterance: "${params.utterance}"`;

  try {
    const response = await ai.models.generateContent({
      model: VYBO_NLU_MODEL,
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: VYBO_INTENT_SCHEMA,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return {
        ok: false,
        errorCode: 'EMPTY_AI_RESPONSE',
        httpStatus: 502,
        diagnostic: 'empty response.text',
        message:
          params.language === 'es'
            ? 'El proveedor de IA devolvió una respuesta vacía.'
            : 'The AI provider returned an empty interpretation.',
      };
    }

    let parsed: VyboStructuredIntent;
    try {
      parsed = JSON.parse(rawText) as VyboStructuredIntent;
    } catch {
      return {
        ok: false,
        errorCode: 'INVALID_AI_RESPONSE',
        httpStatus: 502,
        diagnostic: 'non-JSON response from Gemini',
        message:
          params.language === 'es'
            ? 'La respuesta del intérprete de IA no tuvo un formato válido.'
            : 'The AI interpreter returned an invalid response format.',
      };
    }

    if (!parsed || !ALLOWED_VYBO_ACTIONS.has(parsed.action)) {
      return {
        ok: false,
        errorCode: 'INVALID_AI_RESPONSE',
        httpStatus: 502,
        diagnostic: `unsupported action returned: ${String(parsed?.action)}`,
        message:
          params.language === 'es'
            ? 'El intérprete de IA devolvió una acción no reconocida.'
            : 'The AI interpreter returned an unrecognized action.',
      };
    }

    const validLang: VyboLanguage = parsed.language === 'en' ? 'en' : 'es';
    return {
      ok: true,
      source: 'gemini',
      intent: {
        ...parsed,
        language: validLang,
        confidence:
          typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
            ? Math.max(0, Math.min(1, parsed.confidence))
            : 0.8,
      },
    };
  } catch (err) {
    const classified = classifyGeminiError(err, params.language);
    console.error(`[VYBO NLU] ${classified.errorCode}:`, classified.diagnostic);
    return {
      ok: false,
      errorCode: classified.errorCode,
      httpStatus: classified.httpStatus,
      diagnostic: classified.diagnostic,
      message: classified.message,
    };
  }
}

function pcmToWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

export function registerVyboRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  const interpretJsonParser = express.json({ limit: '128kb' });
  const transcribeJsonParser = express.json({ limit: '10mb' });
  const speakJsonParser = express.json({ limit: '32kb' });

  app.get('/api/vybo/status', requireAuth, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ...getVyboServerStatus(),
    });
  });

  app.post(
    '/api/vybo/interpret',
    interpretJsonParser,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      if (!checkVyboRateLimit(`vybo-interpret:${authUser.id}`, 45, 60_000)) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'Too many VYBO requests. Please wait a moment.',
        });
        return;
      }

      const body = (req.body || {}) as {
        utterance?: unknown;
        language?: unknown;
        contextSummary?: VyboContextSummary;
        conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
        pendingClarification?: VyboPendingClarification | null;
      };

      const utterance =
        typeof body.utterance === 'string' ? body.utterance.trim().slice(0, 500) : '';
      const language: VyboLanguage =
        body.language === 'en' || body.contextSummary?.language === 'en'
          ? 'en'
          : 'es';

      if (!utterance) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message:
            language === 'es'
              ? 'Escribe o di un comando para VYBO.'
              : 'Type or speak a command for VYBO.',
        });
        return;
      }

      // Deterministic fast-path first for instant unambiguous controls and music commands
      const fastIntent = tryDeterministicParse(
        utterance,
        language,
        body.pendingClarification as any,
        body.contextSummary?.conversationContext as any
      );
      if (fastIntent) {
        res.json({
          ok: true,
          source: 'deterministic',
          geminiConfigured: getVyboServerStatus().geminiConfigured,
          intent: fastIntent,
        });
        return;
      }

      // Semantic / conversational / complex music commands via optional Gemini NLU
      const aiResult = await interpretWithGemini({
        utterance,
        language,
        contextSummary: body.contextSummary,
        conversationHistory: Array.isArray(body.conversationHistory)
          ? body.conversationHistory
          : [],
        pendingClarification: body.pendingClarification || null,
      });

      if (!aiResult.ok) {
        console.warn(
          `[VYBO Interpret] user=${authUser.id} route=/api/vybo/interpret fallback_miss error=${aiResult.errorCode} status=${aiResult.httpStatus}`
        );
        res.status(aiResult.httpStatus).json({
          ok: false,
          error: aiResult.errorCode,
          geminiConfigured: getVyboServerStatus().geminiConfigured,
          message: aiResult.message,
        });
        return;
      }

      res.json({
        ok: true,
        source: aiResult.source,
        geminiConfigured: true,
        intent: aiResult.intent,
      });
    }
  );

  app.post(
    '/api/vybo/transcribe',
    transcribeJsonParser,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      if (!checkVyboRateLimit(`vybo-transcribe:${authUser.id}`, 20, 60_000)) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'Too many voice transcription requests.',
        });
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_NOT_CONFIGURED',
          geminiConfigured: false,
          message: 'Server voice transcription requires GEMINI_API_KEY.',
        });
        return;
      }

      const body = (req.body || {}) as {
        audioBase64?: unknown;
        mimeType?: unknown;
        language?: unknown;
      };
      const rawAudio = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
      const langHint: VyboLanguage = body.language === 'en' ? 'en' : 'es';

      const allowedMimes = new Set([
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
        'audio/wav',
        'audio/mpeg',
        'audio/mp3',
        'audio/aac',
      ]);

      if (!rawAudio || !allowedMimes.has(rawMime)) {
        res.status(400).json({
          error: 'INVALID_AUDIO',
          message: 'Valid base64 audio and mimeType are required.',
        });
        return;
      }

      const decodedSize = Math.floor((rawAudio.length * 3) / 4);
      if (decodedSize > 7 * 1024 * 1024) {
        res.status(413).json({
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Audio clip is too long.',
        });
        return;
      }

      try {
        const result = await ai.models.generateContent({
          model: VYBO_TRANSCRIBE_MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    data: rawAudio,
                    mimeType: rawMime,
                  },
                },
                {
                  text:
                    langHint === 'es'
                      ? 'Transcribe exactamente lo que dice la persona sobre música o controles en español o inglés. Devuelve solo el texto hablado, sin puntuación inventada si no hay voz clara (si es silencio o ruido ininteligible devuelve cadena vacía).'
                      : 'Transcribe accurately what the speaker says about music or player controls in English or Spanish. Return only the spoken words; if silent or unintelligible noise return empty string.',
                },
              ],
            },
          ],
          config: {
            temperature: 0,
            maxOutputTokens: 200,
          },
        });

        const transcript = (result.text || '').trim();
        res.json({
          ok: true,
          transcript,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Audio transcription failed.';
        console.error('[VYBO Transcribe] failed:', msg);
        res.status(502).json({
          error: 'TRANSCRIPTION_FAILED',
          message: msg,
        });
      }
    }
  );

  app.post(
    '/api/vybo/speak',
    speakJsonParser,
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      if (!checkVyboRateLimit(`vybo-speak:${authUser.id}`, 30, 60_000)) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'Too many speech synthesis requests.',
        });
        return;
      }

      const ai = createGeminiClient('v1beta');
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_NOT_CONFIGURED',
          geminiConfigured: false,
          message: 'Gemini TTS requires GEMINI_API_KEY.',
        });
        return;
      }

      const body = (req.body || {}) as {
        text?: unknown;
        voiceName?: unknown;
      };
      const text =
        typeof body.text === 'string' ? body.text.trim().slice(0, 260) : '';
      const voiceName =
        typeof body.voiceName === 'string' && /^[A-Za-z]{3,20}$/.test(body.voiceName.trim())
          ? body.voiceName.trim()
          : 'Puck';

      if (!text) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Text is required for speech synthesis.',
        });
        return;
      }

      try {
        const response = await ai.models.generateContent({
          model: VYBO_TTS_MODEL,
          contents: text,
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const inline = part?.inlineData;
        if (!inline?.data) {
          res.status(502).json({
            error: 'TTS_EMPTY',
            message: 'Speech synthesis returned empty audio.',
          });
          return;
        }

        const mime = (inline.mimeType || '').toLowerCase();
        if (mime.includes('wav') || mime.includes('mp3') || mime.includes('mpeg') || mime.includes('ogg')) {
          res.json({
            ok: true,
            audioBase64: inline.data,
            mimeType: inline.mimeType || 'audio/wav',
          });
          return;
        }

        // Convert raw PCM L16 (default 24kHz) into a standard playable WAV container
        const rateMatch = mime.match(/rate=(\d+)/);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
        const pcmBuffer = Buffer.from(inline.data, 'base64');
        const wavBuffer = pcmToWavBuffer(pcmBuffer, sampleRate, 1, 16);
        res.json({
          ok: true,
          audioBase64: wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gemini TTS failed.';
        console.error('[VYBO TTS] failed:', msg);
        res.status(502).json({
          error: 'TTS_FAILED',
          message: msg,
        });
      }
    }
  );
}
