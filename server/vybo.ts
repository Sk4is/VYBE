import { GoogleGenAI, Type } from '@google/genai';
import express from 'express';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';

export type VyboLanguage = 'es' | 'en';

export type VyboIntentAction =
  | 'play_music'
  | 'queue_track'
  | 'playback_control'
  | 'set_volume'
  | 'toggle_shuffle'
  | 'set_repeat'
  | 'toggle_favorite'
  | 'playlist_action'
  | 'navigate'
  | 'set_visual_mode'
  | 'room_action'
  | 'replay_query'
  | 'answer_now_playing'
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
  itemType?: 'track' | 'artist' | 'album' | 'playlist' | 'any';
  source?: 'any' | 'spotify' | 'local';
  shuffle?: boolean;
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
  playlistAction?: 'create' | 'add_current' | 'add_query' | 'open' | 'play';
  playlistName?: string;
  // navigate
  view?:
    | 'home'
    | 'discover'
    | 'search'
    | 'library'
    | 'replay'
    | 'rooms'
    | 'settings';
  homeSurface?: 'stage' | 'feed';
  libraryTab?:
    | 'favorites'
    | 'playlists'
    | 'albums'
    | 'history'
    | 'local';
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
    | 'create'
    | 'join'
    | 'leave'
    | 'add_current_track'
    | 'vote_current';
  roomTitle?: string;
  inviteCode?: string;
  voteValue?: 'up' | 'down';
  // replay
  replayFocus?: 'summary' | 'top_artist' | 'top_track' | 'streak';
  // clarification selection
  clarificationChoiceIndex?: number;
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
  spotifyAuthenticated?: boolean;
  activeRoomId?: string | null;
  currentTrack?: {
    id: string;
    title: string;
    artist: string;
    album: string;
    sourceType?: string;
  } | null;
  playlistNames?: string[];
  localTrackCount?: number;
}

export interface VyboPendingClarification {
  kind: 'play_candidate' | 'playlist_choice' | 'generic';
  prompt: string;
  options: Array<{
    id: string;
    label: string;
    subtitle?: string;
    itemType?: 'track' | 'artist' | 'album' | 'playlist';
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

function normalizeUtterance(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLanguageHint(
  raw: string,
  fallback: VyboLanguage
): VyboLanguage {
  const norm = normalizeUtterance(raw);
  if (!norm) return fallback;
  const esScore = (
    norm.match(
      /\b(pon|reproduce|toca|pausa|para|siguiente|anterior|sube|baja|volumen|silencia|abre|cambia|crea|agrega|anade|guarda|busca|favoritos|aleatorio|repetir|salas|letras|cine|escuchando|cual|cancion|artista|musica|mi|una|en)\b/g
    ) || []
  ).length;
  const enScore = (
    norm.match(
      /\b(play|pause|stop|resume|next|skip|previous|volume|mute|unmute|open|switch|create|add|save|search|favorite|like|shuffle|repeat|rooms|lyrics|cinema|playing|what|song|artist|music|my|queue|replay)\b/g
    ) || []
  ).length;
  if (esScore > enScore) return 'es';
  if (enScore > esScore) return 'en';
  return fallback;
}

/**
 * High-precision deterministic fast-path parser for unambiguous direct commands.
 * Leaves multi-clause, ambiguous, playlist, room, and catalog search phrasing
 * cleanly to Gemini NLU unless it is a clear direct control.
 */
export function tryDeterministicParse(
  utteranceRaw: string,
  language: VyboLanguage,
  pendingClarification?: VyboPendingClarification | null
): VyboStructuredIntent | null {
  const trimmed = utteranceRaw.trim();
  const norm = normalizeUtterance(trimmed);
  if (!norm) return null;

  const lang = detectLanguageHint(trimmed, language);

  // Check clarification numeric/ordinal replies first when clarifying
  if (pendingClarification && pendingClarification.options.length > 0) {
    if (
      /^(1|uno|una|primera|primero|la primera|el primero|first|one|the first|option 1|opcion 1)$/.test(
        norm
      )
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.99,
        clarificationChoiceIndex: 0,
      };
    }
    if (
      /^(2|dos|segunda|segundo|la segunda|el segundo|second|two|the second|option 2|opcion 2)$/.test(
        norm
      ) &&
      pendingClarification.options.length >= 2
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.99,
        clarificationChoiceIndex: 1,
      };
    }
    if (
      /^(3|tres|tercera|tercero|la tercera|el tercero|third|three|the third|option 3|opcion 3)$/.test(
        norm
      ) &&
      pendingClarification.options.length >= 3
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.99,
        clarificationChoiceIndex: 2,
      };
    }
  }

  // Exact direct playback controls
  if (
    /^(pausa|pausar|pause|deten|detener|para la musica|stop music|stop playing)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.99,
      playbackCommand: 'pause',
    };
  }
  if (
    /^(reanuda|reanudar|continua|continuar|resume|play|reproducir|pon play|unpause)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.98,
      playbackCommand: 'resume',
    };
  }
  if (
    /^(siguiente|proxima|siguiente cancion|cambia de cancion|salta|saltar|next|next song|next track|skip|skip song|skip track)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.99,
      playbackCommand: 'next',
    };
  }
  if (
    /^(anterior|cancion anterior|regresa la cancion|previa|previous|prev|previous song|previous track|go back a song)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.98,
      playbackCommand: 'previous',
    };
  }
  if (
    /^(reinicia|reiniciar|reinicia la cancion|desde el inicio|volver a empezar|restart|restart song|start over)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.97,
      playbackCommand: 'restart',
    };
  }

  // Volume direct commands
  const volNumMatch = norm.match(
    /^(?:pon |pon el |set |ajusta |adjust )?(?:volumen|volume)(?: a| al| to| at)? (\d{1,3})\s*%?$/
  );
  if (volNumMatch) {
    const val = Math.max(0, Math.min(100, Number(volNumMatch[1])));
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'set',
      volumeValue: val,
    };
  }
  if (
    /^(sube el volumen|subir volumen|mas volumen|volume up|louder|turn up|turn up the volume|raise volume)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'up',
    };
  }
  if (
    /^(baja el volumen|bajar volumen|menos volumen|volume down|quieter|turn down|turn down the volume|lower volume)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'down',
    };
  }
  if (/^(silencia|silenciar|mute|mute audio|mute volume|quita el sonido)$/.test(norm)) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'mute',
    };
  }
  if (/^(quita el silencio|desilenciar|unmute|restore sound|activa el sonido)$/.test(norm)) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'unmute',
    };
  }

  // Shuffle & Repeat
  if (
    /^(activa aleatorio|modo aleatorio|pon aleatorio|shuffle|shuffle on|turn on shuffle)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_shuffle',
      language: lang,
      confidence: 0.96,
      shuffleEnabled: norm.includes('shuffle') && !norm.includes('on') ? undefined : true,
    };
  }
  if (/^(desactiva aleatorio|quita aleatorio|shuffle off|turn off shuffle)$/.test(norm)) {
    return {
      action: 'toggle_shuffle',
      language: lang,
      confidence: 0.97,
      shuffleEnabled: false,
    };
  }
  if (/^(repite esta cancion|repetir una|repeat one|loop this song|loop track)$/.test(norm)) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'one',
    };
  }
  if (/^(repetir todo|repeat all|loop all|loop playlist)$/.test(norm)) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'all',
    };
  }
  if (/^(desactiva repetir|no repetir|repeat off|turn off repeat)$/.test(norm)) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'off',
    };
  }

  // Favorite current song
  if (
    /^(me gusta|me gusta esta cancion|dale like|agrega a favoritos|guarda en favoritos|like|like this song|favorite this song|save to favorites)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_favorite',
      language: lang,
      confidence: 0.97,
      favoriteAction: 'like',
    };
  }

  // What is playing right now
  if (
    /^(que esta sonando|que cancion es|cual es esta cancion|what is playing|whats playing|what song is this|current song)$/.test(
      norm
    )
  ) {
    return {
      action: 'answer_now_playing',
      language: lang,
      confidence: 0.98,
    };
  }

  // Visual modes
  if (
    /^(modo cine|pon modo cine|entra en modo cine|cinema|cinema mode|enter cinema mode|switch to cinema)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      visualMode: 'cinema',
    };
  }
  if (
    /^(canvas y letras|canvas mas letras|modo canvas|canvas lyrics|canvas and lyrics|switch to canvas)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      visualMode: 'canvas-lyrics',
    };
  }
  if (
    /^(solo letras|modo letras|lyrics only|show lyrics only|switch to lyrics)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      visualMode: 'lyrics-only',
    };
  }
  if (/^(modo normal|vista normal|normal mode|exit cinema|sal de cine)$/.test(norm)) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.96,
      visualMode: 'normal',
    };
  }

  // Clear direct view navigation
  if (/^(abre replay|ve a replay|ir a replay|open replay|go to replay|show replay)$/.test(norm)) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'replay',
    };
  }
  if (
    /^(abre salas|ve a salas|ir a salas|open rooms|go to rooms|show rooms|listening rooms)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'rooms',
    };
  }
  if (
    /^(abre biblioteca|ve a biblioteca|mi biblioteca|open library|go to library|show library)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
    };
  }
  if (
    /^(abre archivos locales|archivos locales|open local files|local files|local music)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'library',
      libraryTab: 'local',
    };
  }
  if (
    /^(abre ajustes|abre configuracion|configuracion|ajustes|open settings|go to settings|settings)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'settings',
    };
  }
  if (/^(abre inicio|ve al inicio|inicio|open home|go home|home)$/.test(norm)) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'home',
      homeSurface: 'stage',
    };
  }
  if (/^(abre para ti|para ti|descubrir|open discover|go to discover|discover|for you)$/.test(norm)) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'discover',
    };
  }

  // Queue open / toggle
  if (/^(abre la cola|ver cola|muestra la cola|open queue|show queue)$/.test(norm)) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.96,
      toggleQueue: true,
    };
  }
  if (/^(cierra la cola|oculta la cola|close queue|hide queue)$/.test(norm)) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.96,
      toggleQueue: false,
    };
  }

  // Direct "play <query>" / "pon <query>" / "reproduce <query>" (simple non-playlist commands)
  const playMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|toca|escuchar|quiero escuchar|play)\s+(.+)$/i
  );
  if (playMatch && playMatch[1]) {
    const rawTarget = playMatch[1].trim();
    const targetNorm = normalizeUtterance(rawTarget);
    // Avoid catching generic/ambiguous phrases or playlist/album/artist-specified phrasing better handled carefully
    if (
      targetNorm &&
      !/^(musica|music|algo|something|una cancion|a song|anything|lo que sea|whatever|playlist|mi playlist|esa|eso|esto|it|this|that)$/.test(
        targetNorm
      ) &&
      !/\b(playlist|lista|album|disco|artista|local|spotify|sala|room|aleatorio|shuffle)\b/i.test(
        targetNorm
      )
    ) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.88,
        query: rawTarget,
        itemType: 'any',
        source: 'any',
      };
    }
  }

  // Explicit vague command when offline or quick-handled
  if (
    /^(pon algo|reproduce algo|pon musica|play something|play music|algo|something)$/.test(
      norm
    )
  ) {
    return {
      action: 'clarify',
      language: lang,
      confidence: 0.92,
      replyText:
        lang === 'es'
          ? '¿Qué canción, artista o estilo te gustaría escuchar?'
          : 'Which song, artist, or vibe would you like to listen to?',
    };
  }

  return null;
}

const VYBO_INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    action: {
      type: Type.STRING,
      description:
        'Exactly one supported VYBE action: play_music, queue_track, playback_control, set_volume, toggle_shuffle, set_repeat, toggle_favorite, playlist_action, navigate, set_visual_mode, room_action, replay_query, answer_now_playing, clarify, not_understood, unsupported.',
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
      description: 'track | artist | album | playlist | any',
    },
    source: {
      type: Type.STRING,
      description: 'any | spotify | local',
    },
    shuffle: { type: Type.BOOLEAN },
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
      description: 'create | add_current | add_query | open | play',
    },
    playlistName: { type: Type.STRING },
    view: {
      type: Type.STRING,
      description:
        'home | discover | search | library | replay | rooms | settings',
    },
    homeSurface: {
      type: Type.STRING,
      description: 'stage | feed',
    },
    libraryTab: {
      type: Type.STRING,
      description: 'favorites | playlists | albums | history | local',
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
        'open_lobby | create | join | leave | add_current_track | vote_current',
    },
    roomTitle: { type: Type.STRING },
    inviteCode: { type: Type.STRING },
    voteValue: {
      type: Type.STRING,
      description: 'up | down',
    },
    replayFocus: {
      type: Type.STRING,
      description: 'summary | top_artist | top_track | streak',
    },
    clarificationChoiceIndex: { type: Type.NUMBER },
  },
  required: ['action', 'language', 'confidence'],
};

async function interpretWithGemini(params: {
  utterance: string;
  language: VyboLanguage;
  contextSummary?: VyboContextSummary;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  pendingClarification?: VyboPendingClarification | null;
}): Promise<
  | { ok: true; intent: VyboStructuredIntent; source: 'gemini' }
  | { ok: false; errorCode: string; message: string }
> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      ok: false,
      errorCode: 'GEMINI_NOT_CONFIGURED',
      message:
        params.language === 'es'
          ? 'La API de Gemini no está configurada en el servidor (falta GEMINI_API_KEY).'
          : 'Gemini AI is not configured on the server (missing GEMINI_API_KEY).',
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

  const systemInstruction = `You are VYBO's structured command interpreter for VYBE (an interactive music player).
Map the user's natural-language voice or text utterance to ONE real, supported VYBE action.

CRITICAL RULES:
1. NEVER invent tracks, artists, playlists, statistics, or unsupported capabilities.
2. Detect the user's language (Spanish "es" or English "en"; default to "${params.language}") and reply in that same language.
3. If the utterance is gibberish, incomplete, noisy transcript fragments, or ambiguous (e.g. "play that song", "pon algo"), use action="not_understood" or action="clarify" with a short helpful prompt.
4. If there is an active clarification with numbered options and the user picks one by number/ordinal/name, emit action="clarify" with clarificationChoiceIndex (0-based) or a direct play_music/playlist_action matching their choice.
5. Supported VYBE features ONLY:
   - play_music: play a track, artist, album, or playlist (from Spotify or local files). Set itemType accurately when the user says "artist", "album", "playlist", or "song/track". Set source="local" if user mentions local files / mp3 / uploaded files.
   - queue_track: add a song next ("pon después / play next" -> queueMode="next") or to the end of queue ("agrega a la cola / add to queue" -> queueMode="end"); set queueTarget="room" if they say "to the room / a la sala".
   - playback_control: pause, resume, toggle, next, previous, restart, seek_relative (seekSeconds + or -), seek_to (seekSeconds).
   - set_volume: set (0..100), up, down, mute, unmute.
   - toggle_shuffle / set_repeat: shuffleEnabled true/false (or omit to toggle), repeatMode off|all|one|cycle.
   - toggle_favorite: like, unlike, or toggle current track.
   - playlist_action: create (playlistName), add_current (add current song to playlistName), add_query (add trackQuery to playlistName), open (playlistName), play (playlistName).
   - navigate: home (stage or feed), discover, search (set query if searching visually), library (libraryTab: favorites|playlists|albums|history|local), replay (with optional replayRange: today|7d|30d|year|all), rooms, settings.
   - set_visual_mode: visualMode (normal|canvas-lyrics|lyrics-only|cinema), cinemaSubMode (canvas|ambient|lyrics), layoutPreset (cinematic-minimal|ultra-minimal|aether|nocturne|orbit-player|floating-studio|music-hub), toggleQueue, showLyrics.
   - room_action: open_lobby, create (roomTitle), join (inviteCode), leave, add_current_track, vote_current (voteValue: up|down).
   - replay_query: user asks about their listening stats (top artist, top track, listening time, streak) for replayRange (today|7d|30d|year|all) and replayFocus.
   - answer_now_playing: user asks what song/artist/album is currently playing.
   - unsupported: user requests something outside VYBE (e.g. weather, alarms, buying tickets, external apps).`;

  const userPrompt = `Current VYBE state:
- Active view: ${ctx.activeView || 'home'}, Visual mode: ${ctx.visualMode || 'normal'}, Layout preset: ${ctx.layoutPreset || 'cinematic-minimal'}
- Playing: ${ctx.isPlaying ? 'yes' : 'no'}, Volume: ${ctx.volumePct ?? 75}%, Muted: ${ctx.isMuted ? 'yes' : 'no'}, Shuffle: ${ctx.shuffle ? 'on' : 'off'}, Repeat: ${ctx.repeat || 'off'}
- Spotify connected: ${ctx.spotifyAuthenticated ? 'yes' : 'no'}, Local tracks count: ${ctx.localTrackCount ?? 0}
- Active listening room: ${ctx.activeRoomId || 'none'}
- Current track: ${ctx.currentTrack ? `"${ctx.currentTrack.title}" by ${ctx.currentTrack.artist} (${ctx.currentTrack.album})` : 'none'}
- User playlists: ${(ctx.playlistNames || []).slice(0, 20).join(', ') || 'none'}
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
        temperature: 0.15,
        maxOutputTokens: 360,
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return {
        ok: false,
        errorCode: 'EMPTY_AI_RESPONSE',
        message: 'Gemini returned an empty interpretation.',
      };
    }

    const parsed = JSON.parse(rawText) as VyboStructuredIntent;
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
    const msg = err instanceof Error ? err.message : 'Gemini interpretation failed.';
    console.error('[VYBO NLU] interpret error:', msg);
    return {
      ok: false,
      errorCode: 'GEMINI_REQUEST_FAILED',
      message: msg,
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

      // Deterministic fast-path first for instant unambiguous controls
      const fastIntent = tryDeterministicParse(
        utterance,
        language,
        body.pendingClarification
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

      // Semantic / conversational / complex music commands via Gemini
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
        const status = aiResult.errorCode === 'GEMINI_NOT_CONFIGURED' ? 503 : 502;
        res.status(status).json({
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
