import type { Track } from '../types/music';

const STOP_WORDS = new Set([
  'a',
  'al',
  'an',
  'and',
  'by',
  'con',
  'de',
  'del',
  'el',
  'en',
  'for',
  'from',
  'feat',
  'ft',
  'in',
  'la',
  'las',
  'los',
  'of',
  'on',
  'or',
  'the',
  'to',
  'un',
  'una',
  'with',
  'y',
]);

const JOINED_ARTIST_SPLITS: Array<[RegExp, string]> = [
  [/\btheweeknd\b/gi, 'the weeknd'],
  [/\bpostmalone\b/gi, 'post malone'],
  [/\blilskies\b/gi, 'lil skies'],
  [/\bliltjay\b/gi, 'lil tjay'],
  [/\blilbaby\b/gi, 'lil baby'],
  [/\blilwayne\b/gi, 'lil wayne'],
  [/\blilnasx\b/gi, 'lil nas x'],
  [/\bliluzivert\b/gi, 'lil uzi vert'],
  [/\bbadbunny\b/gi, 'bad bunny'],
  [/\btravisscott\b/gi, 'travis scott'],
  [/\btaylorswift\b/gi, 'taylor swift'],
  [/\bbillieeilish\b/gi, 'billie eilish'],
  [/\bdualipa\b/gi, 'dua lipa'],
  [/\barianagrande\b/gi, 'ariana grande'],
  [/\bdaftpunk\b/gi, 'daft punk'],
  [/\bjuicewrld\b/gi, 'juice wrld'],
  [/\bbrunomars\b/gi, 'bruno mars'],
  [/\bjustinbieber\b/gi, 'justin bieber'],
  [/\bkendricklamar\b/gi, 'kendrick lamar'],
  [/\bchrisbrown\b/gi, 'chris brown'],
  [/\bedsheeran\b/gi, 'ed sheeran'],
];

const PENALIZED_COVER_TOKENS = [
  'karaoke',
  'tribute',
  '8-bit',
  '8 bit',
  'lullaby',
  'ringtone',
  'instrumental version',
  'cover band',
  'made famous by',
  'originally performed by',
  'soundalike',
  'nightcore',
  'slowed + reverb',
  'sped up',
];

export function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeCompareText(input: string): string {
  return stripAccents(String(input || ''))
    .toLowerCase()
    .replace(/['’`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripTrackParentheticals(title: string): string {
  return String(title || '')
    .replace(
      /\s*[\(\[][^)\]]*(?:feat\.?|ft\.?|remaster(?:ed)?|version|radio edit|explicit|clean|deluxe|bonus|live)[^)\]]*[\)\]]/gi,
      ''
    )
    .replace(/\s+-\s+(?:remaster(?:ed)?|radio edit|single version|explicit).*$/i, '')
    .trim();
}

export function expandMusicAliases(input: string): {
  text: string;
  usedNonSpaceAlias: boolean;
} {
  let text = normalizeCompareText(input);
  let usedNonSpaceAlias = false;

  for (const [pattern, replacement] of JOINED_ARTIST_SPLITS) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
    }
  }

  // Spoken/ASR "little <name>" -> "lil <name>" (e.g. "little skies" -> "lil skies")
  const withLil = text.replace(/\blittle\s+(?=[a-z0-9]{2,})/g, 'lil ');
  if (withLil !== text) {
    text = withLil;
    usedNonSpaceAlias = true;
  }

  // Common voice recognition artist typos
  const artistFixes: Array<[RegExp, string]> = [
    [/\bthe\s+weekend\b/g, 'the weeknd'],
    [/\blil\s+sky\b/g, 'lil skies'],
    [/\blil\s+skys\b/g, 'lil skies'],
    [/\bpost\s+malon\b/g, 'post malone'],
  ];
  for (const [pattern, replacement] of artistFixes) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      usedNonSpaceAlias = true;
    }
  }

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    usedNonSpaceAlias,
  };
}

export function damerauLevenshtein(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0)
  );
  for (let i = 0; i <= lenA; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lenB; j += 1) dp[0][j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[lenA][lenB];
}

export function phoneticSkeleton(word: string): string {
  const clean = normalizeCompareText(word).replace(/\s+/g, '');
  if (!clean) return '';
  let mapped = clean
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/kn/g, 'n')
    .replace(/wr/g, 'r')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/(.)\1+/g, '$1');
  if (mapped.length > 2) {
    const first = mapped[0];
    const rest = mapped.slice(1).replace(/[aeiouyh]/g, '');
    mapped = first + rest;
  }
  return mapped;
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) {
    return a === b ? 1 : 0;
  }
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      overlap += 1;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

export function wordSimilarity(rawA: string, rawB: string): number {
  const a = normalizeCompareText(rawA).replace(/\s+/g, '');
  const b = normalizeCompareText(rawB).replace(/\s+/g, '');
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxLen = Math.max(a.length, b.length);
  const editSim = 1 - damerauLevenshtein(a, b) / maxLen;
  const dice = bigramDice(a, b);
  const skelA = phoneticSkeleton(a);
  const skelB = phoneticSkeleton(b);
  const skelSim =
    skelA && skelB
      ? 1 -
        damerauLevenshtein(skelA, skelB) /
          Math.max(skelA.length, skelB.length)
      : 0;
  const sameInitial = a[0] === b[0] ? 0.08 : 0;
  const combined = editSim * 0.45 + dice * 0.25 + skelSim * 0.3 + sameInitial;
  return Math.min(1, Math.max(0, combined));
}

export function tokenWeightedSimilarity(queryRaw: string, targetRaw: string): {
  score: number;
  exactMatch: boolean;
  fuzzyCorrected: boolean;
} {
  const qNorm = normalizeCompareText(queryRaw);
  const tNorm = normalizeCompareText(targetRaw);
  if (!qNorm || !tNorm) {
    return { score: 0, exactMatch: false, fuzzyCorrected: false };
  }
  if (qNorm === tNorm) {
    return { score: 1, exactMatch: true, fuzzyCorrected: false };
  }
  if (qNorm.replace(/\s+/g, '') === tNorm.replace(/\s+/g, '')) {
    return { score: 0.98, exactMatch: true, fuzzyCorrected: false };
  }

  const qAlias = expandMusicAliases(qNorm);
  const tAlias = expandMusicAliases(tNorm);
  if (qAlias.text === tAlias.text) {
    return {
      score: qAlias.usedNonSpaceAlias ? 0.94 : 0.98,
      exactMatch: !qAlias.usedNonSpaceAlias,
      fuzzyCorrected: qAlias.usedNonSpaceAlias,
    };
  }

  const qTokens = qAlias.text.split(' ').filter(Boolean);
  const tTokens = tAlias.text.split(' ').filter(Boolean);
  if (qTokens.length === 0 || tTokens.length === 0) {
    return { score: 0, exactMatch: false, fuzzyCorrected: false };
  }

  let weightSum = 0;
  let scoreSum = 0;
  let anyFuzzyNonExact = qAlias.usedNonSpaceAlias;

  for (const qt of qTokens) {
    const weight = STOP_WORDS.has(qt) ? 0.45 : Math.max(1, Math.min(3, qt.length * 0.4));
    let best = 0;
    for (const tt of tTokens) {
      const sim = wordSimilarity(qt, tt);
      if (sim > best) best = sim;
    }
    if (best < 0.95) anyFuzzyNonExact = true;
    weightSum += weight;
    scoreSum += best * weight;
  }

  const coverageForward = weightSum > 0 ? scoreSum / weightSum : 0;

  // Also check how much of the target was covered (prevents short prefix from stealing long mismatched title)
  let reverseWeightSum = 0;
  let reverseScoreSum = 0;
  for (const tt of tTokens) {
    const weight = STOP_WORDS.has(tt) ? 0.4 : 1;
    let best = 0;
    for (const qt of qTokens) {
      const sim = wordSimilarity(tt, qt);
      if (sim > best) best = sim;
    }
    reverseWeightSum += weight;
    reverseScoreSum += best * weight;
  }
  const coverageReverse =
    reverseWeightSum > 0 ? reverseScoreSum / reverseWeightSum : 0;

  const stringEdit =
    1 -
    damerauLevenshtein(qAlias.text, tAlias.text) /
      Math.max(qAlias.text.length, tAlias.text.length);

  let blended =
    coverageForward * 0.56 + coverageReverse * 0.24 + Math.max(0, stringEdit) * 0.2;

  if (tAlias.text.includes(qAlias.text)) {
    blended = Math.max(blended, 0.86);
  }

  return {
    score: Math.min(1, Math.max(0, blended)),
    exactMatch: false,
    fuzzyCorrected: anyFuzzyNonExact,
  };
}

export interface FuzzyTrackMatch {
  track: Track;
  score: number;
  titleScore: number;
  artistScore: number;
  usedCorrection: boolean;
}

export function scoreTrackFuzzy(
  track: Track,
  opts: {
    fullQuery?: string;
    trackQuery?: string;
    artistQuery?: string;
    rawUtterance?: string;
  }
): FuzzyTrackMatch {
  const cleanTitle = stripTrackParentheticals(track.title);
  const fullArtists = [
    track.artistName,
    ...(track.artists?.map((a) => a.name) || []),
    ...(track.featuredArtists || []),
  ]
    .filter(Boolean)
    .join(' ');
  const combinedCandidate = `${cleanTitle} ${track.artistName}`.trim();

  const wantsSpecialVersion =
    /\b(karaoke|tribute|instrumental|remix|cover|live|nightcore|8-bit|slowed|sped up)\b/i.test(
      `${opts.fullQuery || ''} ${opts.trackQuery || ''} ${opts.rawUtterance || ''}`
    );

  const lowerTitle = `${track.title} ${track.albumTitle}`.toLowerCase();
  const isPenalizedCover =
    !wantsSpecialVersion &&
    PENALIZED_COVER_TOKENS.some((tok) => lowerTitle.includes(tok));

  let titleScore = 0;
  let artistScore = 0;
  let usedCorrection = false;

  if (opts.trackQuery && opts.artistQuery) {
    const tPrimary = tokenWeightedSimilarity(opts.trackQuery, cleanTitle);
    const tFull = tokenWeightedSimilarity(opts.trackQuery, track.title);
    const tBest = tPrimary.score >= tFull.score ? tPrimary : tFull;
    const aPrimary = tokenWeightedSimilarity(opts.artistQuery, track.artistName);
    const aFull = tokenWeightedSimilarity(opts.artistQuery, fullArtists);
    const aBest = aPrimary.score >= aFull.score ? aPrimary : aFull;

    titleScore = tBest.score;
    artistScore = aBest.score;
    usedCorrection = tBest.fuzzyCorrected || aBest.fuzzyCorrected;

    // Also try matching combined string in case split boundary was slightly off
    const comb = tokenWeightedSimilarity(
      `${opts.trackQuery} ${opts.artistQuery}`,
      combinedCandidate
    );
    const splitScore = titleScore * 0.58 + artistScore * 0.42;
    let total = Math.max(splitScore, comb.score * 0.96);

    // Penalize sharply if caller gave an artist AND candidate artist does NOT match
    if (artistScore < 0.42 && comb.score < 0.72) {
      total -= 0.25;
    }

    if (isPenalizedCover) total -= 0.35;
    if (typeof track.popularity === 'number' && track.popularity > 0) {
      total += (track.popularity / 100) * 0.04;
    }
    if (track.sourceType === 'local') total += 0.015;

    return {
      track,
      score: Math.min(1, Math.max(0, total)),
      titleScore,
      artistScore,
      usedCorrection,
    };
  }

  if (opts.artistQuery && !opts.trackQuery) {
    const aPrimary = tokenWeightedSimilarity(opts.artistQuery, track.artistName);
    const aFull = tokenWeightedSimilarity(opts.artistQuery, fullArtists);
    const aBest = aPrimary.score >= aFull.score ? aPrimary : aFull;
    artistScore = aBest.score;
    titleScore = aBest.score;
    usedCorrection = aBest.fuzzyCorrected;
    let total = artistScore;
    if (isPenalizedCover) total -= 0.35;
    if (typeof track.popularity === 'number' && track.popularity > 0) {
      total += (track.popularity / 100) * 0.06;
    }
    return {
      track,
      score: Math.min(1, Math.max(0, total)),
      titleScore,
      artistScore,
      usedCorrection,
    };
  }

  const query = opts.trackQuery || opts.fullQuery || '';
  const tPrimary = tokenWeightedSimilarity(query, cleanTitle);
  const tFull = tokenWeightedSimilarity(query, track.title);
  const aPrimary = tokenWeightedSimilarity(query, track.artistName);
  const combMatch = tokenWeightedSimilarity(query, combinedCandidate);

  const qAlias = expandMusicAliases(query);
  const qTokens = qAlias.text.split(' ').filter(Boolean);

  // If the bare query has 3+ tokens and mixes title + artist (e.g. "Saints of jealousy little skies"),
  // also test all split points (prefix = title, suffix = artist)!
  let bestSplitScore = 0;
  let bestSplitTitle = 0;
  let bestSplitArtist = 0;
  let bestSplitCorrected = false;
  if (qTokens.length >= 2) {
    for (let split = 1; split < qTokens.length; split += 1) {
      const tPart = qTokens.slice(0, split).join(' ');
      const aPart = qTokens.slice(split).join(' ');
      const ts = tokenWeightedSimilarity(tPart, cleanTitle);
      const as = tokenWeightedSimilarity(aPart, fullArtists);
      const combined = ts.score * 0.56 + as.score * 0.44;
      if (combined > bestSplitScore) {
        bestSplitScore = combined;
        bestSplitTitle = ts.score;
        bestSplitArtist = as.score;
        bestSplitCorrected = ts.fuzzyCorrected || as.fuzzyCorrected || qAlias.usedNonSpaceAlias;
      }
    }
  }

  const bestTitleOnly = Math.max(tPrimary.score, tFull.score);
  const bestCandidate = Math.max(
    bestTitleOnly,
    aPrimary.score * 0.92,
    combMatch.score,
    bestSplitScore
  );

  if (bestSplitScore >= bestTitleOnly && bestSplitScore >= combMatch.score) {
    titleScore = bestSplitTitle;
    artistScore = bestSplitArtist;
    usedCorrection = bestSplitCorrected;
  } else if (combMatch.score > bestTitleOnly) {
    titleScore = combMatch.score;
    artistScore = aPrimary.score;
    usedCorrection = combMatch.fuzzyCorrected || qAlias.usedNonSpaceAlias;
  } else {
    titleScore = bestTitleOnly;
    artistScore = aPrimary.score;
    usedCorrection =
      (tPrimary.score >= tFull.score
        ? tPrimary.fuzzyCorrected
        : tFull.fuzzyCorrected) || qAlias.usedNonSpaceAlias;
  }

  let total = bestCandidate;
  if (isPenalizedCover) total -= 0.35;
  if (typeof track.popularity === 'number' && track.popularity > 0) {
    total += (track.popularity / 100) * 0.04;
  }
  if (track.sourceType === 'local') total += 0.015;

  return {
    track,
    score: Math.min(1, Math.max(0, total)),
    titleScore,
    artistScore,
    usedCorrection,
  };
}

export type FuzzyConfidenceTier = 'high' | 'medium' | 'ambiguous' | 'none';

export interface FuzzyConfidenceResult {
  tier: FuzzyConfidenceTier;
  topMatch: FuzzyTrackMatch | null;
  candidates: FuzzyTrackMatch[];
}

export function classifyMatchConfidence(
  ranked: FuzzyTrackMatch[],
  opts: {
    hasExplicitArtist: boolean;
    itemType?: string;
    queryText: string;
  }
): FuzzyConfidenceResult {
  // Deduplicate near-identical title+artist tracks (e.g., clean vs explicit or album vs single)
  const unique: FuzzyTrackMatch[] = [];
  const seenKeys = new Set<string>();
  for (const item of ranked) {
    const key = `${normalizeCompareText(stripTrackParentheticals(item.track.title))}::${normalizeCompareText(item.track.artistName)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    unique.push(item);
  }

  const viable = unique.filter((m) => m.score >= 0.42);
  if (viable.length === 0) {
    return { tier: 'none', topMatch: null, candidates: [] };
  }

  const top = viable[0];
  const second = viable[1];
  const wordCount = normalizeCompareText(opts.queryText).split(' ').filter(Boolean).length;

  // Artist-only queries with good artist score play directly
  if (opts.itemType === 'artist' && top.artistScore >= 0.72) {
    return { tier: 'high', topMatch: top, candidates: viable.slice(0, 5) };
  }

  // If the user gave a short generic title (1-2 words, no artist) AND multiple distinct songs match strongly,
  // present 2-5 real candidate cards (e.g. "Pon Forever" -> Drake, Chris Brown, Labrinth, Lewis Capaldi...)
  const closeCompetitors = viable.filter(
    (m, idx) =>
      idx > 0 &&
      (m.score >= 0.72 || top.score - m.score <= 0.09)
  );
  if (!opts.hasExplicitArtist && wordCount <= 2 && closeCompetitors.length >= 1) {
    return {
      tier: 'ambiguous',
      topMatch: top,
      candidates: viable.slice(0, 5),
    };
  }

  // Exact or near-exact strong match with clear lead
  const clearLead = !second || top.score - second.score >= 0.07;
  if (
    top.score >= 0.85 &&
    !top.usedCorrection &&
    (clearLead || (opts.hasExplicitArtist && top.artistScore >= 0.82))
  ) {
    return { tier: 'high', topMatch: top, candidates: viable.slice(0, 5) };
  }

  // High score reached via fuzzy typo/phonetic correction (e.g. "Saints of jealousy little skies" -> "Signs of Jealousy" by "Lil Skies")
  // OR moderate confidence clear winner -> ask short visual confirmation before auto-playing!
  if (top.score >= 0.58 && (clearLead || top.usedCorrection || opts.hasExplicitArtist)) {
    return { tier: 'medium', topMatch: top, candidates: viable.slice(0, 4) };
  }

  // Multiple weaker or close candidates -> show candidate cards
  if (viable.length >= 2) {
    return { tier: 'ambiguous', topMatch: top, candidates: viable.slice(0, 5) };
  }

  // Single borderline hit -> confirm instead of blindly playing wrong song
  if (top.score >= 0.48) {
    return { tier: 'medium', topMatch: top, candidates: [top] };
  }

  return { tier: 'none', topMatch: null, candidates: [] };
}

export function buildSearchQueryVariants(
  rawQuery: string,
  trackQuery?: string,
  artistQuery?: string
): {
  searchQueries: string[];
  artistHints: string[];
} {
  const seenQ = new Set<string>();
  const searchQueries: string[] = [];
  const pushQ = (q: string | undefined) => {
    const clean = String(q || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 2) return;
    const key = clean.toLowerCase();
    if (seenQ.has(key)) return;
    seenQ.add(key);
    searchQueries.push(clean);
  };

  const primaryRaw =
    trackQuery && artistQuery ? `${trackQuery} ${artistQuery}` : rawQuery;
  pushQ(primaryRaw);

  const expanded = expandMusicAliases(primaryRaw);
  pushQ(expanded.text);

  if (trackQuery && artistQuery) {
    const tExp = expandMusicAliases(trackQuery).text;
    const aExp = expandMusicAliases(artistQuery).text;
    pushQ(`${tExp} ${aExp}`);
    pushQ(tExp);
  }

  // Drop stop words & short ambiguous first word if 3+ tokens (great for "saints of jealousy lil skies" -> "jealousy lil skies")
  const expandedTokens = expanded.text.split(' ').filter(Boolean);
  const contentTokens = expandedTokens.filter((w) => !STOP_WORDS.has(w));
  if (contentTokens.length >= 2) {
    pushQ(contentTokens.join(' '));
    if (contentTokens.length >= 3) {
      pushQ(contentTokens.slice(1).join(' '));
    }
  }

  const artistHints: string[] = [];
  const pushArtistHint = (a: string | undefined) => {
    const clean = String(a || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 2) return;
    if (!artistHints.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      artistHints.push(clean);
    }
  };

  if (artistQuery) {
    pushArtistHint(artistQuery);
    pushArtistHint(expandMusicAliases(artistQuery).text);
  } else if (expandedTokens.length >= 3) {
    // Last 2 tokens (e.g. "lil skies", "post malone", "the weeknd") or last 1 token as artist search hint
    pushArtistHint(expandedTokens.slice(-2).join(' '));
  }

  return { searchQueries, artistHints };
}
