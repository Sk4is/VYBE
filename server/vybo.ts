import { GoogleGenAI } from '@google/genai';
import express from 'express';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import type { SpotifyServerGateway } from './spotifyGateway.ts';
import {
  clearVyboUserSessionMemory,
  executeVyboToolCall,
  getVyboUserSessionMemory,
  VYBO_TOOL_DECLARATIONS,
  type VyboToolContextSummary,
} from './vyboTools.ts';
import {
  detectLanguageHint,
  normalizeUtterance,
  tryDeterministicParse,
  type VyboLanguage,
} from '../src/services/vyboDeterministicParser.ts';
import type {
  VyboAssistantResponsePayload,
  VyboClientAction,
  VyboExpression,
  VyboPendingClarification,
  VyboResultCard,
  VyboStructuredIntent,
} from '../src/types/music.ts';

export type { VyboLanguage };
export { clearVyboUserSessionMemory, tryDeterministicParse };
export type { VyboStructuredIntent };

export type VyboIntentAction = VyboStructuredIntent['action'];

export type VyboContextSummary = VyboToolContextSummary;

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

void detectLanguageHint;
void normalizeUtterance;

export interface VyboInteractionOutputPart {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  arguments?: Record<string, unknown>;
}

export interface VyboInteractionResponse {
  id?: string;
  outputs?: VyboInteractionOutputPart[];
}

export interface VyboInteractionsClient {
  create(params: Record<string, unknown>): Promise<VyboInteractionResponse>;
}

function classifyGeminiError(
  err: unknown,
  lang: VyboLanguage
): { errorCode: string; httpStatus: number; message: string; diagnostic: string } {
  const rawMsg =
    err instanceof Error ? err.message : String(err || 'Gemini request failed');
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
  if (
    statusFromErr === 429 ||
    /\bresource_exhausted\b|rate limit|quota/.test(lower)
  ) {
    return {
      errorCode: 'GEMINI_RATE_LIMITED',
      httpStatus: 429,
      diagnostic: 'rate limit / quota exhausted',
      message:
        lang === 'es'
          ? 'El servicio de IA alcanzó su límite temporal. Comandos directos siguen funcionando.'
          : 'The AI service hit its temporary rate limit. Direct commands still work.',
    };
  }
  if (statusFromErr === 404 || /\bnot_found\b|model.*not found/.test(lower)) {
    return {
      errorCode: 'GEMINI_MODEL_UNAVAILABLE',
      httpStatus: 502,
      diagnostic: `model unavailable: ${VYBO_NLU_MODEL}`,
      message:
        lang === 'es'
          ? 'El modelo de IA no está disponible ahora mismo.'
          : 'The AI model is currently unavailable.',
    };
  }
  return {
    errorCode: 'GEMINI_REQUEST_FAILED',
    httpStatus: 502,
    diagnostic: rawMsg.slice(0, 180),
    message:
      lang === 'es'
        ? 'No pude completar esa petición con el asistente inteligente. Inténtalo de nuevo o usa un comando directo.'
        : 'Could not complete that request with the AI assistant. Please retry or use a direct command.',
  };
}

function buildSystemInstruction(lang: VyboLanguage): string {
  return `You are VYBO, the intelligent personal music assistant inside VYBE.
You interpret natural language in Spanish ("es") and English ("en"), access real user data via function calls, and execute real actions inside VYBE.

CORE RULES:
1. NEVER invent or fabricate songs, artists, release years, ratings, album averages, playlists, queue items, or listening stats. ALWAYS call tools first to inspect real data before answering or taking action.
2. When the user asks to play songs matching criteria (year, year range, genre, mood, artist, minimum rating, unplayed recently, popular from a year, or combined conditions):
   - Call search_tracks (or get_user_ratings / get_listening_statistics) to find real verified tracks matching ALL conditions.
   - Then call play_tracks with those verified track IDs (useLastSearchResults=true or explicit trackIds).
   - If Spotify is disconnected or zero tracks match all conditions, state that honestly and suggest relaxing a filter—NEVER play unrelated or invented songs.
3. For queue requests (add tracks/album/playlist, play next, inspect queue, remove track/position, reorder, clear, shuffle, replace):
   - Call queue_manage (and search_tracks first if tracks need resolution).
4. For ratings, album rankings, artist rankings, or Replay insights (highest-rated album, top 10 albums, highest-average artist, lowest-rated tracks, albums rated this month, compare artists, rankings for a year, rated albums not listened to recently):
   - Call get_album_rankings, get_artist_rankings, get_user_ratings, or get_listening_statistics.
   - Always cite exact scores (e.g. 9.20/10) and track/album counts returned by the tools.
5. For playlists (create, add current/multiple tracks, remove tracks, rename, find, merge, copy, move, deduplicate, remove saved tracks):
   - Call create_playlist, update_playlist_tracks, rename_playlist, merge_playlists, or get_user_playlists.
   - For follow-ups like "make it 30 songs", "remove anything I already have saved", "now add my five highest-rated songs from that year", "add this song to my playlist", resolve "it" / "that year" / "this song" using get_playback_and_context and the previous tool results in session memory!
   - If update_playlist_tracks returns needsConfirmation=true, ask the user clearly to confirm before removing bulk tracks. Never silently delete a whole playlist.
6. For personalized music discovery ("suggest/discover songs I don't know", "something matching my taste"):
   - Call discover_recommendations (and optionally save into a playlist if requested) and briefly explain WHY those picks fit based on the user's real taste signals returned by the tool.
7. Keep your final reply concise, friendly, accurate, and strictly in the user's language (default "${lang}"), confirming what you actually did after tool execution.`;
}

function buildContextUserPrompt(params: {
  utterance: string;
  language: VyboLanguage;
  contextSummary?: VyboContextSummary;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  pendingClarification?: VyboPendingClarification | null;
  memActivePlaylist?: { id: string | null; name: string | null };
  memLastCriteria?: Record<string, unknown> | null;
}): string {
  const ctx = params.contextSummary || {};
  const historyLines = (params.conversationHistory || [])
    .slice(-5)
    .map((h) => `${h.role === 'user' ? 'User' : 'VYBO'}: ${h.text.slice(0, 220)}`)
    .join('\n');

  const clarificationText = params.pendingClarification
    ? `Active clarification: "${params.pendingClarification.prompt}". Options: ${params.pendingClarification.options
        .map((o, idx) => `${idx + 1}) ${o.label}`)
        .join('; ')}.`
    : 'None.';

  return `VYBE Runtime State:
- Language preference: ${params.language}
- Active view: ${ctx.activeView || 'home'}
- Playing: ${ctx.isPlaying ? 'yes' : 'no'}, Shuffle: ${ctx.shuffle ? 'on' : 'off'}, Repeat: ${ctx.repeat || 'off'}, Volume: ${ctx.volumePct ?? 75}%
- Spotify connected: ${ctx.spotifyAuthenticated ? 'yes' : 'no'}, Local tracks: ${ctx.localTrackCount ?? 0}
- Current track: ${
    ctx.currentTrack
      ? `"${ctx.currentTrack.title}" by ${ctx.currentTrack.artist} (album: "${ctx.currentTrack.album}", id: ${ctx.currentTrack.id}, releaseDate: ${ctx.currentTrack.releaseDate || 'unknown'})`
      : 'none'
  }
- Active queue items count: ${ctx.queueSnapshot?.totalCount ?? 0}
- Known playlists: ${(ctx.playlistNames || []).slice(0, 25).join(', ') || 'none'}
- Active session playlist: ${params.memActivePlaylist?.name ? `"${params.memActivePlaylist.name}" (${params.memActivePlaylist.id})` : 'none'}
- Previous search criteria: ${params.memLastCriteria ? JSON.stringify(params.memLastCriteria) : 'none'}
- Pending clarification: ${clarificationText}
${historyLines ? `Recent conversation:\n${historyLines}\n` : ''}User request: "${params.utterance}"`;
}

async function runVyboAgentOrchestrator(params: {
  req: Request;
  userId: string;
  utterance: string;
  language: VyboLanguage;
  contextSummary?: VyboContextSummary;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  pendingClarification?: VyboPendingClarification | null;
  spotifyGateway?: SpotifyServerGateway;
  interactionsClient: VyboInteractionsClient | null;
}): Promise<
  | { ok: true; source: 'gemini_agent'; assistantResult: VyboAssistantResponsePayload }
  | { ok: false; errorCode: string; httpStatus: number; message: string; diagnostic: string }
> {
  if (!params.interactionsClient) {
    return {
      ok: false,
      errorCode: 'GEMINI_NOT_CONFIGURED',
      httpStatus: 503,
      diagnostic: 'GEMINI_API_KEY not configured',
      message:
        params.language === 'es'
          ? 'La API de Gemini no está configurada en el servidor (falta GEMINI_API_KEY) para peticiones complejas. Los comandos directos siguen funcionando.'
          : 'Gemini AI is not configured on the server (missing GEMINI_API_KEY) for complex requests. Direct commands still work.',
    };
  }

  const mem = getVyboUserSessionMemory(params.userId);
  const env = {
    req: params.req,
    userId: params.userId,
    language: params.language,
    contextSummary: params.contextSummary,
    spotifyGateway: params.spotifyGateway,
    collectedActions: [] as VyboClientAction[],
    collectedCards: [] as VyboResultCard[],
    pendingClarification: null as VyboPendingClarification | null,
  };

  const systemInstruction = buildSystemInstruction(params.language);
  const initialInput = buildContextUserPrompt({
    utterance: params.utterance,
    language: params.language,
    contextSummary: params.contextSummary,
    conversationHistory: params.conversationHistory,
    pendingClarification: params.pendingClarification,
    memActivePlaylist: {
      id: mem.activePlaylistId,
      name: mem.activePlaylistName,
    },
    memLastCriteria: mem.lastCriteria,
  });

  try {
    let interaction: VyboInteractionResponse;
    try {
      interaction = await params.interactionsClient.create({
        model: VYBO_NLU_MODEL,
        system_instruction: systemInstruction,
        tools: VYBO_TOOL_DECLARATIONS,
        input: initialInput,
        ...(mem.lastInteractionId
          ? { previous_interaction_id: mem.lastInteractionId }
          : {}),
        generation_config: {
          thinking_level: 'low',
        },
      });
    } catch (firstErr) {
      // Retry seamlessly if previous_interaction_id expired or became invalid
      if (mem.lastInteractionId) {
        mem.lastInteractionId = null;
        interaction = await params.interactionsClient.create({
          model: VYBO_NLU_MODEL,
          system_instruction: systemInstruction,
          tools: VYBO_TOOL_DECLARATIONS,
          input: initialInput,
          generation_config: {
            thinking_level: 'low',
          },
        });
      } else {
        throw firstErr;
      }
    }

    let stepCount = 0;
    const maxToolHops = 7;
    let hadToolError = false;

    while (stepCount < maxToolHops) {
      const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
      const toolCalls = outputs.filter((p) => p?.type === 'function_call' && p?.name);
      if (toolCalls.length === 0) break;

      const functionResults: Array<{
        type: 'function_result';
        name: string;
        call_id: string;
        result: string;
      }> = [];

      for (const call of toolCalls) {
        const callName = String(call.name || '');
        const callId = String(call.id || `call_${stepCount}_${callName}`);
        const callArgs =
          call.arguments && typeof call.arguments === 'object'
            ? call.arguments
            : {};

        const toolOutput = await executeVyboToolCall(callName, callArgs, env);
        if (toolOutput.ok === false && !toolOutput.needsConfirmation) {
          hadToolError = true;
        }
        functionResults.push({
          type: 'function_result',
          name: callName,
          call_id: callId,
          result: JSON.stringify(toolOutput),
        });
      }

      stepCount += 1;
      interaction = await params.interactionsClient.create({
        model: VYBO_NLU_MODEL,
        system_instruction: systemInstruction,
        tools: VYBO_TOOL_DECLARATIONS,
        ...(interaction.id ? { previous_interaction_id: interaction.id } : {}),
        input: functionResults,
        generation_config: {
          thinking_level: 'low',
        },
      });
    }

    if (interaction.id) {
      mem.lastInteractionId = interaction.id;
    }

    const finalOutputs = Array.isArray(interaction.outputs)
      ? interaction.outputs
      : [];
    const textParts = finalOutputs
      .filter((p) => p?.type === 'text' && typeof p?.text === 'string')
      .map((p) => p.text!.trim())
      .filter(Boolean);

    let replyText = textParts.join(' ').trim();
    if (!replyText) {
      if (env.pendingClarification) {
        replyText = env.pendingClarification.prompt;
      } else if (env.collectedActions.length > 0) {
        replyText =
          params.language === 'es'
            ? 'Listo, he actualizado tu música en VYBE.'
            : 'Done, I have updated that in VYBE.';
      } else {
        return {
          ok: false,
          errorCode: 'EMPTY_AI_RESPONSE',
          httpStatus: 502,
          diagnostic: 'empty interaction text output',
          message:
            params.language === 'es'
              ? 'El asistente devolvió una respuesta vacía.'
              : 'The AI assistant returned an empty response.',
        };
      }
    }

    const expression: VyboExpression = env.pendingClarification
      ? 'confused'
      : hadToolError && env.collectedActions.length === 0 && env.collectedCards.length === 0
        ? 'worried'
        : env.collectedActions.length > 0 || env.collectedCards.length > 0
          ? 'success'
          : 'idle';

    const dedupedCards: VyboResultCard[] = [];
    const seenCardIds = new Set<string>();
    for (const c of env.collectedCards) {
      if (!seenCardIds.has(c.id)) {
        seenCardIds.add(c.id);
        dedupedCards.push(c);
      }
    }

    return {
      ok: true,
      source: 'gemini_agent',
      assistantResult: {
        replyText,
        expression,
        language: params.language,
        clientActions: env.collectedActions,
        ...(dedupedCards.length > 0 ? { resultCards: dedupedCards.slice(0, 8) } : {}),
        pendingClarification: env.pendingClarification,
        contextPatch: {
          activePlaylistId: mem.activePlaylistId || undefined,
          activePlaylistName: mem.activePlaylistName || undefined,
          lastCriteria: mem.lastCriteria || undefined,
          lastSearchTrackIds: mem.lastTrackIds.slice(0, 50),
        },
      },
    };
  } catch (err) {
    const classified = classifyGeminiError(err, params.language);
    console.error(`[VYBO Agent] ${classified.errorCode}:`, classified.diagnostic);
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
  assertAllowedPostOrigin: (req: Request) => boolean,
  options: {
    spotifyGateway?: SpotifyServerGateway;
    createInteractionsClient?: () => VyboInteractionsClient | null;
  } = {}
): void {
  const interpretJsonParser = express.json({ limit: '256kb' });
  const transcribeJsonParser = express.json({ limit: '10mb' });
  const speakJsonParser = express.json({ limit: '32kb' });

  const resolveInteractionsClient = (): VyboInteractionsClient | null => {
    if (options.createInteractionsClient) {
      return options.createInteractionsClient();
    }
    const ai = createGeminiClient();
    if (!ai) return null;
    return {
      create: (params) =>
        ai.interactions.create(
          params as unknown as Parameters<typeof ai.interactions.create>[0]
        ) as Promise<VyboInteractionResponse>,
    };
  };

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
        typeof body.utterance === 'string'
          ? body.utterance.trim().slice(0, 600)
          : '';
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

      // 1. Instant deterministic fast-path ONLY for direct unambiguous player/app/single-track controls
      const fastIntent = tryDeterministicParse(
        utterance,
        language,
        body.pendingClarification || null,
        body.contextSummary?.conversationContext || null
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

      // 2. Full tool-calling AI assistant orchestrator via Gemini Interactions API
      const agentResult = await runVyboAgentOrchestrator({
        req,
        userId: authUser.id,
        utterance,
        language,
        contextSummary: body.contextSummary,
        conversationHistory: Array.isArray(body.conversationHistory)
          ? body.conversationHistory
          : [],
        pendingClarification: body.pendingClarification || null,
        spotifyGateway: options.spotifyGateway,
        interactionsClient: resolveInteractionsClient(),
      });

      if (!agentResult.ok) {
        console.warn(
          `[VYBO Interpret] user=${authUser.id} route=/api/vybo/interpret error=${agentResult.errorCode} status=${agentResult.httpStatus}`
        );
        res.status(agentResult.httpStatus).json({
          ok: false,
          error: agentResult.errorCode,
          geminiConfigured: getVyboServerStatus().geminiConfigured,
          message: agentResult.message,
        });
        return;
      }

      res.json({
        ok: true,
        source: agentResult.source,
        geminiConfigured: true,
        assistantResult: agentResult.assistantResult,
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
      const rawAudio =
        typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime =
        typeof body.mimeType === 'string'
          ? body.mimeType.split(';')[0].trim().toLowerCase()
          : 'audio/webm';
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
        typeof body.voiceName === 'string' &&
        /^[A-Za-z]{3,20}$/.test(body.voiceName.trim())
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
        if (
          mime.includes('wav') ||
          mime.includes('mp3') ||
          mime.includes('mpeg') ||
          mime.includes('ogg')
        ) {
          res.json({
            ok: true,
            audioBase64: inline.data,
            mimeType: inline.mimeType || 'audio/wav',
          });
          return;
        }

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
