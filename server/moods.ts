import { and, desc, eq } from 'drizzle-orm';
import type { Express, Request, Response } from 'express';
import { getReqAuthUser, requireAuth } from './auth.ts';
import { db, moodFeedback, moodPreferences } from './db.ts';
import { parseJsonSafe } from './userData.ts';

export type MoodId =
  | 'chill'
  | 'hype'
  | 'sad'
  | 'night-drive'
  | 'focus'
  | 'dreamy'
  | 'energetic'
  | 'nostalgic'
  | 'romantic';

export interface MoodDefinition {
  id: MoodId;
  keywords: string[];
  genreHints: string[];
  searchQueries: string[];
  accentHex: string;
  secondaryHex: string;
}

export const MOOD_CATALOG: MoodDefinition[] = [
  {
    id: 'chill',
    keywords: ['chill', 'relax', 'lofi', 'lo-fi', 'soft', 'easy', 'mellow', 'acoustic', 'calm', 'ambient', 'downtempo', 'sunday', 'tarde', 'suave'],
    genreHints: ['lo-fi', 'chill', 'indie', 'r&b', 'neo soul', 'acoustic', 'bedroom pop', 'bossa nova'],
    searchQueries: ['chill late night indie r&b', 'mellow neo soul acoustic'],
    accentHex: '#38BDF8',
    secondaryHex: '#4A3BD1',
  },
  {
    id: 'hype',
    keywords: ['hype', 'party', 'turn up', 'club', 'banger', 'trap', 'perreo', 'reggaeton', 'gym', 'workout', 'fiesta', 'energia'],
    genreHints: ['hip hop', 'trap', 'reggaeton', 'urbano latino', 'electronic', 'house', 'dance', 'rap'],
    searchQueries: ['high energy hip hop trap party', 'club electronic dance hits'],
    accentHex: '#F97316',
    secondaryHex: '#EC4899',
  },
  {
    id: 'sad',
    keywords: ['sad', 'melancol', 'cry', 'llorar', 'heartbreak', 'alone', 'lonely', 'blue', 'rain', 'triste', 'desamor'],
    genreHints: ['sad', 'emo', 'indie folk', 'alternative r&b', 'singer-songwriter', 'ballad'],
    searchQueries: ['melancholic indie ballad alternative', 'late night heartbreak r&b'],
    accentHex: '#64748B',
    secondaryHex: '#3B82F6',
  },
  {
    id: 'night-drive',
    keywords: ['night', 'drive', 'midnight', 'noche', 'carretera', 'neon', 'after hours', 'dark', 'synthwave', 'cruising'],
    genreHints: ['synthwave', 'dark r&b', 'electronic', 'alt z', 'modern rock', 'trap soul', 'melodic rap'],
    searchQueries: ['midnight night drive synthwave dark r&b', 'after hours moody electronic'],
    accentHex: '#6366F1',
    secondaryHex: '#0EA5E9',
  },
  {
    id: 'focus',
    keywords: ['focus', 'study', 'deep', 'work', 'coding', 'instrumental', 'piano', 'classical', 'concentracion', 'ambient'],
    genreHints: ['ambient', 'instrumental', 'classical', 'post-rock', 'jazz', 'minimal', 'electronic'],
    searchQueries: ['deep focus instrumental ambient beats', 'modern classical minimal piano'],
    accentHex: '#10B981',
    secondaryHex: '#0F766E',
  },
  {
    id: 'dreamy',
    keywords: ['dream', 'ethereal', 'cloud', 'float', 'space', 'sky', 'shoegaze', 'sueno', 'cielo', 'psychedelic'],
    genreHints: ['dream pop', 'shoegaze', 'psychedelic pop', 'synthpop', 'chillwave', 'indie pop'],
    searchQueries: ['dream pop ethereal shoegaze indie', 'psychedelic synthpop atmospheric'],
    accentHex: '#A855F7',
    secondaryHex: '#EC4899',
  },
  {
    id: 'energetic',
    keywords: ['intense', 'energy', 'power', 'rock', 'run', 'sprint', 'adrenal', 'punk', 'metal', 'electro'],
    genreHints: ['alternative rock', 'indie rock', 'punk', 'electronic', 'drum and bass', 'funk'],
    searchQueries: ['upbeat indie rock funk electronic', 'driving alternative rock anthem'],
    accentHex: '#EF4444',
    secondaryHex: '#F59E0B',
  },
  {
    id: 'nostalgic',
    keywords: ['nostalg', 'throwback', 'retro', 'classic', 'memories', 'recuerdos', '90s', '2000s', '80s', 'oldies', 'vintage'],
    genreHints: ['classic rock', '90s', '2000s', 'soul', 'disco', 'new wave', 'pop rock'],
    searchQueries: ['nostalgic 90s 2000s throwback classics', 'retro synth pop memories'],
    accentHex: '#F59E0B',
    secondaryHex: '#B45309',
  },
  {
    id: 'romantic',
    keywords: ['love', 'roman', 'amor', 'kiss', 'beso', 'slow', 'velvet', 'sensual', 'candle', 'intim', 'r&b'],
    genreHints: ['r&b', 'soul', 'bolero', 'latin pop', 'quiet storm', 'jazz', 'indie soul'],
    searchQueries: ['romantic slow r&b soul velvet', 'intimate latin soul acoustic'],
    accentHex: '#F43F5E',
    secondaryHex: '#8B5CF6',
  },
];

export const VALID_MOOD_IDS = new Set<MoodId>(MOOD_CATALOG.map((m) => m.id));

export interface MoodTrackCandidate {
  id: string;
  spotifyId?: string;
  spotifyUri?: string;
  title: string;
  artistId?: string;
  artistName: string;
  albumId?: string;
  albumTitle?: string;
  duration: number;
  artwork: string;
  externalUrl?: string;
  genres?: string[];
  sourceLabel?: string;
  sourceType: 'spotify' | 'local';
  isPlayable?: boolean;
  playlistContextName?: string;
  fromSaved?: boolean;
  fromRecent?: boolean;
  fromTop?: boolean;
  fromFavorite?: boolean;
}

export interface RankedMoodTrack {
  track: MoodTrackCandidate;
  score: number;
  reasons: string[];
  userVote: number;
  userTagged: boolean;
}

export async function getMoodPreferences(userId: string): Promise<{
  favoriteMoods: MoodId[];
  recentMoods: MoodId[];
  selectedMood: MoodId | null;
}> {
  const rows = await db
    .select()
    .from(moodPreferences)
    .where(eq(moodPreferences.userId, userId))
    .limit(1);
  const row = rows[0];
  const favs = parseJsonSafe<string[]>(row?.favoriteMoodsJson, []).filter(
    (m): m is MoodId => VALID_MOOD_IDS.has(m as MoodId)
  );
  const recents = parseJsonSafe<string[]>(row?.recentMoodsJson, []).filter(
    (m): m is MoodId => VALID_MOOD_IDS.has(m as MoodId)
  );
  const sel =
    row?.selectedMood && VALID_MOOD_IDS.has(row.selectedMood as MoodId)
      ? (row.selectedMood as MoodId)
      : null;
  return { favoriteMoods: favs, recentMoods: recents, selectedMood: sel };
}

export async function upsertMoodPreferences(
  userId: string,
  patch: {
    favoriteMoods?: MoodId[];
    recentMoods?: MoodId[];
    selectedMood?: MoodId | null;
    recordRecentMood?: MoodId;
  }
) {
  const cur = await getMoodPreferences(userId);
  const nextFavs = Array.isArray(patch.favoriteMoods)
    ? Array.from(
        new Set(patch.favoriteMoods.filter((m) => VALID_MOOD_IDS.has(m)))
      ).slice(0, 9)
    : cur.favoriteMoods;

  let nextRecents = Array.isArray(patch.recentMoods)
    ? patch.recentMoods.filter((m) => VALID_MOOD_IDS.has(m))
    : [...cur.recentMoods];
  if (patch.recordRecentMood && VALID_MOOD_IDS.has(patch.recordRecentMood)) {
    nextRecents = [
      patch.recordRecentMood,
      ...nextRecents.filter((m) => m !== patch.recordRecentMood),
    ];
  }
  nextRecents = nextRecents.slice(0, 6);

  const nextSelected =
    patch.selectedMood === null
      ? null
      : patch.selectedMood && VALID_MOOD_IDS.has(patch.selectedMood)
        ? patch.selectedMood
        : patch.recordRecentMood && VALID_MOOD_IDS.has(patch.recordRecentMood)
          ? patch.recordRecentMood
          : cur.selectedMood;

  const now = Date.now();
  const favJson = JSON.stringify(nextFavs);
  const recentJson = JSON.stringify(nextRecents);

  await db
    .insert(moodPreferences)
    .values({
      userId,
      favoriteMoodsJson: favJson,
      recentMoodsJson: recentJson,
      selectedMood: nextSelected,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: moodPreferences.userId,
      set: {
        favoriteMoodsJson: favJson,
        recentMoodsJson: recentJson,
        selectedMood: nextSelected,
        updatedAt: now,
      },
    });

  return {
    favoriteMoods: nextFavs,
    recentMoods: nextRecents,
    selectedMood: nextSelected,
  };
}

export async function rankMoodCandidates(params: {
  userId: string;
  moodId: MoodId;
  candidates: MoodTrackCandidate[];
  replayCountsByTrack?: Map<string, number>;
  favoriteTrackIds?: Set<string>;
  seedOffset?: number;
  limit?: number;
}): Promise<RankedMoodTrack[]> {
  const def = MOOD_CATALOG.find((m) => m.id === params.moodId) || MOOD_CATALOG[0];

  const feedbackRows = await db
    .select({
      trackId: moodFeedback.trackId,
      vote: moodFeedback.vote,
      tagExplicit: moodFeedback.tagExplicit,
      trackJson: moodFeedback.trackJson,
    })
    .from(moodFeedback)
    .where(
      and(
        eq(moodFeedback.userId, params.userId),
        eq(moodFeedback.moodId, params.moodId)
      )
    );

  const feedbackMap = new Map<string, { vote: number; tagExplicit: boolean }>();
  const extraTaggedCandidates: MoodTrackCandidate[] = [];
  const candidateIds = new Set(params.candidates.map((c) => c.id));

  for (const row of feedbackRows) {
    feedbackMap.set(row.trackId, {
      vote: Number(row.vote || 0),
      tagExplicit: Number(row.tagExplicit || 0) > 0,
    });
    if (
      (Number(row.tagExplicit || 0) > 0 || Number(row.vote || 0) > 0) &&
      !candidateIds.has(row.trackId)
    ) {
      const parsed = parseJsonSafe<MoodTrackCandidate | null>(row.trackJson, null);
      if (parsed && parsed.id && parsed.title && parsed.artistName) {
        extraTaggedCandidates.push(parsed);
        candidateIds.add(parsed.id);
      }
    }
  }

  const deduped = new Map<string, MoodTrackCandidate>();
  for (const c of [...extraTaggedCandidates, ...params.candidates]) {
    if (!c?.id || !c.title || !c.artistName) continue;
    const dedupeKey = `${c.title.toLowerCase().trim()}::${c.artistName.toLowerCase().trim()}`;
    const existing = deduped.get(dedupeKey);
    if (!existing) {
      deduped.set(dedupeKey, c);
    } else {
      deduped.set(dedupeKey, {
        ...existing,
        genres: Array.from(new Set([...(existing.genres || []), ...(c.genres || [])])),
        playlistContextName: existing.playlistContextName || c.playlistContextName,
        fromSaved: existing.fromSaved || c.fromSaved,
        fromRecent: existing.fromRecent || c.fromRecent,
        fromTop: existing.fromTop || c.fromTop,
        fromFavorite: existing.fromFavorite || c.fromFavorite,
      });
    }
  }

  const rotation = params.seedOffset ?? 0;
  const results: RankedMoodTrack[] = [];

  for (const track of deduped.values()) {
    const fb = feedbackMap.get(track.id);
    if (fb && fb.vote < 0) continue;

    let score = 0;
    const reasons: string[] = [];

    if (fb?.tagExplicit) {
      score += 45;
      reasons.push('reason.userTagged');
    }
    if (fb && fb.vote > 0) {
      score += 32;
      reasons.push('reason.userLiked');
    }

    const haystack = `${track.title} ${track.albumTitle || ''} ${
      track.playlistContextName || ''
    }`.toLowerCase();
    const genreList = (track.genres || []).map((g) => g.toLowerCase());

    let keywordMatches = 0;
    for (const kw of def.keywords) {
      if (haystack.includes(kw)) keywordMatches += 1;
    }
    if (keywordMatches > 0) {
      score += Math.min(28, keywordMatches * 14);
      reasons.push(
        track.playlistContextName ? 'reason.playlistMatch' : 'reason.titleMatch'
      );
    }

    let genreMatches = 0;
    for (const gh of def.genreHints) {
      if (genreList.some((g) => g.includes(gh) || gh.includes(g))) {
        genreMatches += 1;
      }
    }
    if (genreMatches > 0) {
      score += Math.min(30, genreMatches * 12);
      reasons.push('reason.genreAffinity');
    }

    if (track.fromTop) {
      score += 12;
      reasons.push('reason.topAffinity');
    }
    if (track.fromFavorite || params.favoriteTrackIds?.has(track.id)) {
      score += 10;
      reasons.push('reason.favoriteTrack');
    }
    if (track.fromSaved) {
      score += 8;
    }

    const replayPlays = params.replayCountsByTrack?.get(track.id) || 0;
    if (replayPlays >= 1 && replayPlays <= 4) {
      score += 9;
      reasons.push('reason.replayHistory');
    } else if (replayPlays > 10) {
      score -= 6;
    }

    let hash = rotation;
    for (let i = 0; i < track.id.length; i++) {
      hash = (hash * 33 + track.id.charCodeAt(i)) >>> 0;
    }
    score += (hash % 11) * 0.7;

    if (reasons.length === 0) {
      reasons.push('reason.catalogDiscovery');
    }

    results.push({
      track,
      score,
      reasons: Array.from(new Set(reasons)).slice(0, 2),
      userVote: fb?.vote ?? 0,
      userTagged: Boolean(fb?.tagExplicit),
    });
  }

  results.sort((a, b) => b.score - a.score);

  const artistCounts = new Map<string, number>();
  const diverse: RankedMoodTrack[] = [];
  for (const item of results) {
    const artistKey = item.track.artistName.toLowerCase().trim();
    const cur = artistCounts.get(artistKey) || 0;
    if (cur >= 2 && diverse.length < 18) continue;
    artistCounts.set(artistKey, cur + 1);
    diverse.push(item);
    if (diverse.length >= (params.limit ?? 24)) break;
  }

  return diverse;
}

const moodFeedbackBuckets = new Map<string, number[]>();
function allowMoodRateLimit(key: string, maxReq: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = (moodFeedbackBuckets.get(key) || []).filter((ts) => ts > now - windowMs);
  if (prev.length >= maxReq) return false;
  prev.push(now);
  moodFeedbackBuckets.set(key, prev);
  return true;
}

export function registerMoodPreferenceRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.get('/api/moods/preferences', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const [prefs, taggedRows] = await Promise.all([
        getMoodPreferences(authUser.id),
        db
          .select({
            trackId: moodFeedback.trackId,
            moodId: moodFeedback.moodId,
            vote: moodFeedback.vote,
            tagExplicit: moodFeedback.tagExplicit,
          })
          .from(moodFeedback)
          .where(eq(moodFeedback.userId, authUser.id))
          .orderBy(desc(moodFeedback.updatedAt))
          .limit(500),
      ]);
      res.json({
        ...prefs,
        feedback: taggedRows.map((r) => ({
          trackId: r.trackId,
          moodId: r.moodId,
          vote: r.vote,
          tagExplicit: Boolean(r.tagExplicit),
        })),
      });
    } catch (err) {
      console.error(
        `[VYBE Moods] GET /api/moods/preferences failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load mood preferences.',
      });
    }
  });

  app.put('/api/moods/preferences', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as {
      favoriteMoods?: unknown;
      selectedMood?: unknown;
      recordRecentMood?: unknown;
    };

    try {
      const next = await upsertMoodPreferences(authUser.id, {
        favoriteMoods: Array.isArray(body.favoriteMoods)
          ? body.favoriteMoods.filter((m): m is MoodId =>
              VALID_MOOD_IDS.has(m as MoodId)
            )
          : undefined,
        selectedMood:
          body.selectedMood === null
            ? null
            : typeof body.selectedMood === 'string' &&
                VALID_MOOD_IDS.has(body.selectedMood as MoodId)
              ? (body.selectedMood as MoodId)
              : undefined,
        recordRecentMood:
          typeof body.recordRecentMood === 'string' &&
          VALID_MOOD_IDS.has(body.recordRecentMood as MoodId)
            ? (body.recordRecentMood as MoodId)
            : undefined,
      });

      res.json({ ok: true, ...next });
    } catch (err) {
      console.error(
        `[VYBE Moods] PUT /api/moods/preferences failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to save mood preferences.',
      });
    }
  });

  app.post('/api/moods/feedback', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    if (!allowMoodRateLimit(`mood-fb:${authUser.id}`, 60, 60_000)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many mood updates. Please wait a moment.',
      });
      return;
    }

    const body = (req.body || {}) as {
      trackId?: unknown;
      moodId?: unknown;
      vote?: unknown;
      tagExplicit?: unknown;
      track?: unknown;
    };

    const trackId =
      typeof body.trackId === 'string' ? body.trackId.trim().slice(0, 160) : '';
    const moodId =
      typeof body.moodId === 'string' ? (body.moodId.trim() as MoodId) : null;
    if (!trackId || !moodId || !VALID_MOOD_IDS.has(moodId)) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Valid trackId and moodId are required.',
      });
      return;
    }

    const vote = body.vote === 1 ? 1 : body.vote === -1 ? -1 : 0;
    const tagExplicit = body.tagExplicit === true ? 1 : 0;
    const trackJson =
      body.track && typeof body.track === 'object' && !Array.isArray(body.track)
        ? JSON.stringify(body.track).slice(0, 8192)
        : '{}';

    try {
      if (vote === 0 && tagExplicit === 0) {
        await db
          .delete(moodFeedback)
          .where(
            and(
              eq(moodFeedback.userId, authUser.id),
              eq(moodFeedback.trackId, trackId),
              eq(moodFeedback.moodId, moodId)
            )
          );
      } else {
        const existingRows = await db
          .select({
            tagExplicit: moodFeedback.tagExplicit,
            trackJson: moodFeedback.trackJson,
          })
          .from(moodFeedback)
          .where(
            and(
              eq(moodFeedback.userId, authUser.id),
              eq(moodFeedback.trackId, trackId),
              eq(moodFeedback.moodId, moodId)
            )
          )
          .limit(1);
        const prev = existingRows[0];
        const finalTag = tagExplicit === 1 ? 1 : prev?.tagExplicit ?? 0;
        const finalTrackJson =
          trackJson !== '{}' ? trackJson : prev?.trackJson ?? '{}';

        await db
          .insert(moodFeedback)
          .values({
            userId: authUser.id,
            trackId,
            moodId,
            vote,
            tagExplicit: finalTag,
            trackJson: finalTrackJson,
            updatedAt: Date.now(),
          })
          .onConflictDoUpdate({
            target: [
              moodFeedback.userId,
              moodFeedback.trackId,
              moodFeedback.moodId,
            ],
            set: {
              vote,
              tagExplicit: finalTag,
              trackJson: finalTrackJson,
              updatedAt: Date.now(),
            },
          });
      }

      res.json({ ok: true, trackId, moodId, vote, tagExplicit: Boolean(tagExplicit) });
    } catch (err) {
      console.error(
        `[VYBE Moods] POST /api/moods/feedback failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to save mood feedback.',
      });
    }
  });
}
