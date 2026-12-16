import type {
  AppLanguage,
  LayoutPresetId,
  VyboConversationContext,
  VyboPendingClarification,
  VyboStructuredIntent,
} from '../types/music';

export type VyboLanguage = AppLanguage;

const ARTIST_ALIAS_MAP: ReadonlyArray<{
  pattern: RegExp;
  canonical: string;
}> = [
  { pattern: /\bthe\s*weeknd\b/gi, canonical: 'The Weeknd' },
  { pattern: /\btheweekend\b/gi, canonical: 'The Weeknd' },
  { pattern: /\bdaft\s*punk\b/gi, canonical: 'Daft Punk' },
  { pattern: /\bbad\s*bunny\b/gi, canonical: 'Bad Bunny' },
  { pattern: /\btaylor\s*swift\b/gi, canonical: 'Taylor Swift' },
  { pattern: /\bdua\s*lipa\b/gi, canonical: 'Dua Lipa' },
  { pattern: /\bbillie\s*eilish\b/gi, canonical: 'Billie Eilish' },
  { pattern: /\bariana\s*grande\b/gi, canonical: 'Ariana Grande' },
  { pattern: /\bpost\s*malone?\b/gi, canonical: 'Post Malone' },
  { pattern: /\bpostmalone\b/gi, canonical: 'Post Malone' },
  { pattern: /\btravis\s*scott\b/gi, canonical: 'Travis Scott' },
  { pattern: /\bbruno\s*mars\b/gi, canonical: 'Bruno Mars' },
  { pattern: /\bkendrick\s*lamar\b/gi, canonical: 'Kendrick Lamar' },
  { pattern: /\bimagine\s*dragons\b/gi, canonical: 'Imagine Dragons' },
  { pattern: /\barctic\s*monkeys\b/gi, canonical: 'Arctic Monkeys' },
  { pattern: /\btame\s*impala\b/gi, canonical: 'Tame Impala' },
  { pattern: /\bpink\s*floyd\b/gi, canonical: 'Pink Floyd' },
  { pattern: /\bled\s*zeppelin\b/gi, canonical: 'Led Zeppelin' },
  { pattern: /\bmichael\s*jackson\b/gi, canonical: 'Michael Jackson' },
  { pattern: /\blinkin\s*park\b/gi, canonical: 'Linkin Park' },
  { pattern: /\bsabrina\s*carpenter\b/gi, canonical: 'Sabrina Carpenter' },
  { pattern: /\bolivia\s*rodrigo\b/gi, canonical: 'Olivia Rodrigo' },
  { pattern: /\bchappell\s*roan\b/gi, canonical: 'Chappell Roan' },
  { pattern: /\bfrank\s*ocean\b/gi, canonical: 'Frank Ocean' },
  { pattern: /\bkarol\s*g\b/gi, canonical: 'Karol G' },
  { pattern: /\brauw\s*alejandro\b/gi, canonical: 'Rauw Alejandro' },
  { pattern: /\bpeso\s*pluma\b/gi, canonical: 'Peso Pluma' },
  { pattern: /\bc\s*tangana\b/gi, canonical: 'C. Tangana' },
  { pattern: /\blady\s*gaga\b/gi, canonical: 'Lady Gaga' },
  { pattern: /\bed\s*sheeran\b/gi, canonical: 'Ed Sheeran' },
  { pattern: /\bjustin\s*bieber\b/gi, canonical: 'Justin Bieber' },
  { pattern: /\bharry\s*styles\b/gi, canonical: 'Harry Styles' },
  { pattern: /\blana\s*del\s*rey\b/gi, canonical: 'Lana Del Rey' },
  { pattern: /\bmac\s*miller\b/gi, canonical: 'Mac Miller' },
  { pattern: /\bdoja\s*cat\b/gi, canonical: 'Doja Cat' },
  { pattern: /\bdepeche\s*mode\b/gi, canonical: 'Depeche Mode' },
  { pattern: /\bfleetwood\s*mac\b/gi, canonical: 'Fleetwood Mac' },
  { pattern: /\b(?:lil|little)\s*sk(?:ies|ys|y)\b/gi, canonical: 'Lil Skies' },
  { pattern: /\blilskies\b/gi, canonical: 'Lil Skies' },
  { pattern: /\b(?:lil|little)\s*tjay\b/gi, canonical: 'Lil Tjay' },
  { pattern: /\b(?:lil|little)\s*baby\b/gi, canonical: 'Lil Baby' },
  { pattern: /\b(?:lil|little)\s*wayne\b/gi, canonical: 'Lil Wayne' },
  { pattern: /\b(?:lil|little)\s*uzi\s*vert\b/gi, canonical: 'Lil Uzi Vert' },
  { pattern: /\b(?:lil|little)\s*nas\s*x\b/gi, canonical: 'Lil Nas X' },
  { pattern: /\bjuice\s*wrld\b/gi, canonical: 'Juice WRLD' },
  { pattern: /\bchris\s*brown\b/gi, canonical: 'Chris Brown' },
  { pattern: /\blewis\s*capaldi\b/gi, canonical: 'Lewis Capaldi' },
];

export function normalizeUtterance(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:()"'`«»]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDisplayTarget(raw: string): string {
  return raw
    .trim()
    .replace(/^[¿?¡!.,;:"'«»\s]+|[¿?¡!.,;:"'«»\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripVisualAndCommandFillers(normText: string): string {
  return normText
    .replace(/^(?:hey|oye|ok|hola)\s+vybo\s+/i, '')
    .replace(/^vybo\s+/i, '')
    .replace(/\s+(?:por favor|please|gracias|thanks|ahora|now)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMusicText(raw: string): string {
  let out = cleanDisplayTarget(raw);
  if (!out) return '';
  for (const entry of ARTIST_ALIAS_MAP) {
    entry.pattern.lastIndex = 0;
    out = out.replace(entry.pattern, entry.canonical);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function extractKnownArtistSuffixOrPrefix(text: string): {
  trackQuery?: string;
  artistQuery?: string;
  normalizedQuery: string;
} {
  const normalizedQuery = normalizeMusicText(text);
  const normLower = normalizeUtterance(normalizedQuery);
  for (const entry of ARTIST_ALIAS_MAP) {
    const canonNorm = normalizeUtterance(entry.canonical);
    if (normLower === canonNorm) {
      return {
        artistQuery: entry.canonical,
        normalizedQuery,
      };
    }
    if (normLower.endsWith(` ${canonNorm}`)) {
      const idx = normalizedQuery
        .toLowerCase()
        .lastIndexOf(entry.canonical.toLowerCase());
      if (idx > 0) {
        const left = cleanDisplayTarget(
          normalizedQuery.slice(0, idx).replace(/[-–—]+$/, '')
        );
        if (left.length >= 2) {
          return {
            trackQuery: left,
            artistQuery: entry.canonical,
            normalizedQuery: `${left} ${entry.canonical}`.trim(),
          };
        }
      }
    }
    if (normLower.startsWith(`${canonNorm} `)) {
      const idx = normalizedQuery
        .toLowerCase()
        .indexOf(entry.canonical.toLowerCase());
      if (idx === 0) {
        const right = cleanDisplayTarget(
          normalizedQuery.slice(entry.canonical.length).replace(/^[-–—]+/, '')
        );
        if (right.length >= 2) {
          return {
            trackQuery: right,
            artistQuery: entry.canonical,
            normalizedQuery: `${right} ${entry.canonical}`.trim(),
          };
        }
      }
    }
  }
  return { normalizedQuery };
}

export function extractSongAndArtist(rawTarget: string): {
  query: string;
  trackQuery?: string;
  artistQuery?: string;
} {
  const cleaned = cleanDisplayTarget(rawTarget);
  if (!cleaned) return { query: '' };

  // 1. "<song> - <artist>"
  const dashSplit = cleaned.match(/^(.{2,}?)\s+[-–—]\s+(.{2,})$/);
  if (dashSplit) {
    const trackPart = normalizeMusicText(dashSplit[1]);
    const artistPart = normalizeMusicText(dashSplit[2]);
    if (trackPart && artistPart) {
      return {
        query: `${trackPart} ${artistPart}`,
        trackQuery: trackPart,
        artistQuery: artistPart,
      };
    }
  }

  // 2. "<song> by <artist>" or "<song> de <artist>"
  const byOrDeMatch = cleaned.match(/^(.{2,})\s+(by|de|del)\s+(.{2,})$/i);
  if (byOrDeMatch) {
    const leftRaw = cleanDisplayTarget(byOrDeMatch[1]);
    const prep = byOrDeMatch[2].toLowerCase();
    const rightRaw = cleanDisplayTarget(byOrDeMatch[3]);
    const rightNorm = normalizeUtterance(rightRaw);

    const isLikelyInternalTitleDe =
      prep === 'de' &&
      /^(la|las|los|mi|tu|su|un|una)\b/.test(rightNorm) &&
      !ARTIST_ALIAS_MAP.some((a) => {
        a.pattern.lastIndex = 0;
        return a.pattern.test(rightRaw);
      });

    if (!isLikelyInternalTitleDe && leftRaw.length >= 2 && rightRaw.length >= 2) {
      const trackPart = normalizeMusicText(leftRaw);
      const artistPart = normalizeMusicText(rightRaw);
      return {
        query: `${trackPart} ${artistPart}`,
        trackQuery: trackPart,
        artistQuery: artistPart,
      };
    }
  }

  // 3. Bare joined or unpunctuated "Starboy Theweeknd" / "Saints of jealousy little skies"
  const aliasSplit = extractKnownArtistSuffixOrPrefix(cleaned);
  return {
    query: aliasSplit.normalizedQuery,
    ...(aliasSplit.trackQuery ? { trackQuery: aliasSplit.trackQuery } : {}),
    ...(aliasSplit.artistQuery ? { artistQuery: aliasSplit.artistQuery } : {}),
  };
}

export function detectLanguageHint(
  raw: string,
  fallback: VyboLanguage
): VyboLanguage {
  const norm = normalizeUtterance(raw);
  if (!norm) return fallback;
  const esScore = (
    norm.match(
      /\b(pon|ponme|reproduce|toca|pausa|para|continua|sigue|reanuda|siguiente|anterior|reinicia|sube|baja|volumen|silencia|abre|ensename|muestrame|quiero|vamos|cambia|activa|desactiva|crea|agrega|anade|guarda|quita|busca|favoritos|aleatorio|repetir|repeticion|salas|letras|cine|escuchando|cual|cancion|artista|musica|biblioteca|estadisticas|otra|segunda|primera|ninguna|mi|una|esta|ahora|el|la|los|las|de|episodio|episodios|velocidad|adios|cierra|hasta|queda)\b/g
    ) || []
  ).length;
  const enScore = (
    norm.match(
      /\b(play|pause|stop|resume|continue|next|skip|previous|restart|volume|mute|unmute|open|show|switch|enable|disable|activate|turn|create|add|save|remove|search|find|favorite|favorites|like|shuffle|repeat|rooms|lyrics|cinema|library|statistics|stats|another|second|first|playing|what|song|track|artist|music|my|this|by|on|to|episode|episodes|latest|unfinished|speed|remaining|goodbye|bye|close)\b/g
    ) || []
  ).length;
  if (esScore > enScore) return 'es';
  if (enScore > esScore) return 'en';
  return fallback;
}

const ORDINAL_INDEX_RULES: ReadonlyArray<{ index: number; pattern: RegExp }> = [
  {
    index: 0,
    pattern:
      /^(?:1|uno|una|primera|primero|la primera|el primero|la numero 1|el numero 1|numero 1|la opcion 1|opcion 1|first|one|the first|first one|number 1|option 1)$/,
  },
  {
    index: 1,
    pattern:
      /^(?:2|dos|segunda|segundo|la segunda|el segundo|la numero 2|el numero 2|numero 2|la opcion 2|opcion 2|second|two|the second|second one|number 2|option 2)$/,
  },
  {
    index: 2,
    pattern:
      /^(?:3|tres|tercera|tercero|la tercera|el tercero|la numero 3|el numero 3|numero 3|la opcion 3|opcion 3|third|three|the third|third one|number 3|option 3)$/,
  },
  {
    index: 3,
    pattern:
      /^(?:4|cuatro|cuarta|cuarto|la cuarta|el cuarto|la numero 4|el numero 4|numero 4|la opcion 4|opcion 4|fourth|four|the fourth|fourth one|number 4|option 4)$/,
  },
  {
    index: 4,
    pattern:
      /^(?:5|cinco|quinta|quinto|la quinta|el quinto|la numero 5|el numero 5|numero 5|la opcion 5|opcion 5|fifth|five|the fifth|fifth one|number 5|option 5)$/,
  },
];

const LAYOUT_PRESETS: ReadonlyArray<{ id: LayoutPresetId; pattern: RegExp }> = [
  { id: 'cinematic-minimal', pattern: /\b(cinematic minimal|minimalista cinematico)\b/ },
  { id: 'ultra-minimal', pattern: /\b(ultra minimal|ultracompacto|ultra minimalista)\b/ },
  { id: 'aether', pattern: /\b(aether|eter)\b/ },
  { id: 'nocturne', pattern: /\b(nocturne|nocturno)\b/ },
  { id: 'orbit-player', pattern: /\b(orbit player|orbit|orbita)\b/ },
  { id: 'floating-studio', pattern: /\b(floating studio|estudio flotante)\b/ },
  { id: 'music-hub', pattern: /\b(music hub|centro musical)\b/ },
];

const NON_BARE_QUERY_HEAD_WORDS = new Set([
  'why',
  'how',
  'when',
  'where',
  'who',
  'what',
  'which',
  'could',
  'would',
  'should',
  'can',
  'please',
  'explain',
  'recommend',
  'suggest',
  'create',
  'make',
  'build',
  'generate',
  'tell',
  'help',
  'hello',
  'hi',
  'hey',
  'open',
  'show',
  'go',
  'enable',
  'disable',
  'activate',
  'turn',
  'repeat',
  'shuffle',
  'por',
  'como',
  'cuando',
  'donde',
  'quien',
  'que',
  'cual',
  'puedes',
  'podrias',
  'explica',
  'recomienda',
  'sugiere',
  'crea',
  'haz',
  'genera',
  'dime',
  'ayuda',
  'hola',
  'buenos',
  'buenas',
  'abre',
  'abrir',
  'ensename',
  'ensenar',
  'muestrame',
  'mostrar',
  'ver',
  'vamos',
  'quiero',
  'activa',
  'activar',
  'desactiva',
  'desactivar',
  'repeticion',
  'repetir',
  'estadisticas',
]);

const BARE_APP_COMMAND_GUARD_PATTERN =
  /\b(replay|estadisticas|statistics|stats|favoritos|favorites|liked songs|playlists?|podcasts?|episodios?|episodes?|episodios guardados|saved episodes|salas?|rooms?|repeticion|repetir|repeat|aleatorio|shuffle|volumen|volume|biblioteca|library|cola compartida|shared queue|participantes|quien esta|who is in|modo cine|cinema mode|solo letras|lyrics only|canvas y letras|ajustes|settings|configuracion)\b/i;

const COMPLEX_NL_CLAUSE_PATTERN =
  /\b(playlist|lista|for driving|for studying|for working|for sleeping|for running|for workout|para conducir|para manejar|para estudiar|para trabajar|para dormir|para entrenar|deberia|similar to|parecido a|parecidas a|parecidos a|something like|algo como|algo para|vibe|mood|feel like|me siento|because|porque|(?:19|20)\d{2}|valorad[ao]s?|puntuad[ao]s?|calificad[ao]s?|rated|rating|ratings|score|scores|ranking|rankings|promedio|average|al menos|at least|mejor(?:es)?|peor(?:es)?|highest|lowest|top\s+\d+|compara|compare|\bvs\b|no he escuchado|haven't listened|havent listened|not listened|sin escuchar|recientemente|recently|popular(?:es)?|descubr(?:e|ir)|recomienda(?:me)?|recomendacion(?:es)?|discover|recommend(?:ations)?|guardad[ao]s?|saved|duplicad[ao]s?|duplicates?|renombra|rename|combina|fusiona|merge|limpia|vacia|clear|reordena|reorder|mueve|move|copia|copy|elimina|quita|remueve|remove|que hay en la cola|what(?:'s| is) in (?:my |the )?queue|en aleatorio|aleatoriamente|favorit[ao]s|favorites|melodic|rap|hip\s*hop|trap|r&b|synthwave|rock|pop|indie|jazz|electronic|electronica|era|decada|decade|\d+\s+(?:canciones|temas|pistas|songs|tracks|albumes|albums))\b/i;

function isLikelyBareMusicQuery(trimmed: string, norm: string): boolean {
  if (!norm || norm.length < 2 || trimmed.length > 90) return false;
  if (!/[a-z0-9]{2,}/.test(norm)) return false;

  const words = norm.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 7) return false;

  if (NON_BARE_QUERY_HEAD_WORDS.has(words[0])) return false;
  if (BARE_APP_COMMAND_GUARD_PATTERN.test(norm)) return false;
  if (COMPLEX_NL_CLAUSE_PATTERN.test(norm)) return false;
  if (/[?¿]/.test(trimmed)) return false;

  return true;
}

function isClearlyUnrelatedNewCommand(norm: string): boolean {
  return /^(abre|abrir|ve a|ir a|ensename|muestrame|quiero ver|vamos a|pausa|para|deten|reanuda|continua|siguiente|anterior|reinicia|sube|baja|silencia|desilencia|repeticion|activa|desactiva|crea|anade|agrega|pon|reproduce|busca|open|show|go to|pause|resume|next|skip|previous|restart|volume|mute|unmute|play|search|que esta sonando|cual es mi|what is playing|what is my|cierra vybo|close vybo|adios|goodbye)\b/.test(
    norm
  );
}

/**
 * Reliable, bilingual (Spanish + English) deterministic command parser for VYBO.
 * Classifies application intents STRICTLY BEFORE music search so navigation,
 * repeat/playback controls, rooms, playlists, and Replay stats never get treated
 * as literal song titles.
 */
export function tryDeterministicParse(
  utteranceRaw: string,
  language: VyboLanguage,
  pendingClarification?: VyboPendingClarification | null,
  conversationContext?: VyboConversationContext | null
): VyboStructuredIntent | null {
  const trimmed = utteranceRaw.trim();
  const norm = normalizeUtterance(trimmed);
  if (!trimmed) return null;
  if (!norm) {
    return {
      action: 'not_understood',
      language,
      confidence: 0.9,
    };
  }

  const lang = detectLanguageHint(trimmed, language);

  // 1. Pending clarification conversational replies (ordinals, yes/no, artist match, rejection, cancel)
  if (pendingClarification && pendingClarification.options.length > 0) {
    // 1a. Cancellation
    if (
      /^(cancelar|cancela|olvidalo|dejalo|nada|no importa|cancel|never mind|nevermind|forget it|exit)$/.test(
        norm
      )
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.99,
        clarificationRejection: 'cancel',
      };
    }

    // 1b. Rejection / retry ("Ninguna, busca otra", "no es esa")
    if (
      /^(ninguna|ninguno|ninguna de esas|ninguna busca otra|busca otra|otra vez|no es esa|no es ninguna|none|neither|try another|search again|another search|no busca otra)$/.test(
        norm
      ) ||
      (/\b(ninguna|ninguno|neither|none of them|none of these)\b/.test(norm) &&
        norm.split(' ').length <= 6)
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.98,
        clarificationRejection: 'none_retry',
      };
    }

    if (pendingClarification.kind === 'confirm_action') {
      return null;
    }

    // 1c. Confirm single track prompt ("Sí", "esa", "ponla", "yes")
    if (
      pendingClarification.kind === 'confirm_track' &&
      pendingClarification.options.length >= 1
    ) {
      if (
        /^(si|claro|vale|ok|okay|esa|esa misma|esa es|ponla|reproducela|dale|exacto|correcto|yes|yeah|yep|yup|sure|that one|play it|correct|right)$/.test(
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
        /^(no|nop|nope|no es|no esa|otra|busca otra|buscar otra)$/.test(norm)
      ) {
        return {
          action: 'clarify',
          language: lang,
          confidence: 0.98,
          clarificationRejection: 'none_retry',
        };
      }
    }

    // 1d. Repeat confirmation clarification
    if (pendingClarification.kind === 'confirm_repeat') {
      if (/\b(esta cancion|solo esta|una|this song|one|track)\b/.test(norm)) {
        return {
          action: 'set_repeat',
          language: lang,
          confidence: 0.99,
          repeatMode: 'one',
        };
      }
      if (/\b(toda la cola|cola|todo|todas|playlist|all|queue)\b/.test(norm)) {
        return {
          action: 'set_repeat',
          language: lang,
          confidence: 0.99,
          repeatMode: 'all',
        };
      }
      if (/\b(desactiva|desactivar|quita|no|off|disable)\b/.test(norm)) {
        return {
          action: 'set_repeat',
          language: lang,
          confidence: 0.99,
          repeatMode: 'off',
        };
      }
    }

    // 1e. Ordinal choice ("la primera", "la segunda", "2", "second")
    for (const rule of ORDINAL_INDEX_RULES) {
      if (
        rule.index < pendingClarification.options.length &&
        rule.pattern.test(norm)
      ) {
        return {
          action: 'clarify',
          language: lang,
          confidence: 0.99,
          clarificationChoiceIndex: rule.index,
        };
      }
    }
    if (
      /^(la ultima|el ultimo|ultima|ultimo|the last|last one)$/.test(norm) &&
      pendingClarification.options.length > 0
    ) {
      return {
        action: 'clarify',
        language: lang,
        confidence: 0.97,
        clarificationChoiceIndex: pendingClarification.options.length - 1,
      };
    }

    // 1f. Selection by artist / subtitle / title fragment ("la de Lil Skies", "Lil Tjay", "de Chris Brown")
    const artistSelectMatch = norm.match(
      /^(?:la\s+de|el\s+de|de|by|from|the\s+one\s+by)\s+(.+)$/
    );
    const candidateNeedle = artistSelectMatch?.[1]
      ? normalizeUtterance(normalizeMusicText(artistSelectMatch[1]))
      : !isClearlyUnrelatedNewCommand(norm)
        ? normalizeUtterance(normalizeMusicText(norm))
        : '';

    if (candidateNeedle && candidateNeedle.length >= 2) {
      const matchedOptIdx = pendingClarification.options.findIndex((opt) => {
        if (opt.payload?.rejectRetry) return false;
        const labelNorm = normalizeUtterance(opt.label);
        const subNorm = normalizeUtterance(opt.subtitle || '');
        const artistNorm = normalizeUtterance(
          opt.payload?.track?.artistName || opt.payload?.artistName || ''
        );
        const comboNorm = `${labelNorm} ${subNorm} ${artistNorm}`.trim();
        return (
          labelNorm === candidateNeedle ||
          subNorm === candidateNeedle ||
          artistNorm === candidateNeedle ||
          comboNorm === candidateNeedle ||
          (candidateNeedle.length >= 3 &&
            (labelNorm.includes(candidateNeedle) ||
              subNorm.includes(candidateNeedle) ||
              artistNorm.includes(candidateNeedle)))
        );
      });
      if (matchedOptIdx >= 0) {
        return {
          action: 'clarify',
          language: lang,
          confidence: 0.96,
          clarificationChoiceIndex: matchedOptIdx,
          clarificationMatchedValue: candidateNeedle,
        };
      }
    }
  }

  // Follow-up artist answer when VYBO explicitly asked "¿De qué artista...?"
  if (
    pendingClarification?.kind === 'artist_followup' &&
    pendingClarification.originalQuery &&
    !isClearlyUnrelatedNewCommand(norm) &&
    norm.split(' ').length <= 4
  ) {
    const artistNormalized = normalizeMusicText(trimmed);
    if (artistNormalized) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.94,
        query: `${pendingClarification.originalQuery} ${artistNormalized}`.trim(),
        trackQuery: pendingClarification.originalQuery,
        artistQuery: artistNormalized,
        itemType: 'track',
        source: 'any',
      };
    }
  }

  // Also support follow-up artist answer tracked via conversationContext.awaitingField === 'artist'
  if (
    conversationContext?.awaitingField === 'artist' &&
    !isClearlyUnrelatedNewCommand(norm) &&
    norm.split(' ').length <= 4 &&
    !BARE_APP_COMMAND_GUARD_PATTERN.test(norm)
  ) {
    const artistNormalized = normalizeMusicText(trimmed);
    if (artistNormalized) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.91,
        artistQuery: artistNormalized,
        query: artistNormalized,
        itemType: 'artist',
        excludeCurrentTrack: true,
        selectionStrategy: 'artist_other',
      };
    }
  }

  // 2. Greetings & help
  if (
    /^(hola|hey|buenas|buenos dias|buenas tardes|buenas noches|hi|hello|hey vybo|hola vybo|quien eres|who are you|que puedes hacer|what can you do|ayuda|help)$/.test(
      norm
    )
  ) {
    return {
      action: 'clarify',
      language: lang,
      confidence: 0.95,
      replyText:
        lang === 'es'
          ? 'Pídeme una canción, podcast, artista, tus estadísticas de Replay, playlists, salas o controles de reproducción.'
          : 'Ask me to play a song, podcast, or artist, check your Replay stats, open playlists or rooms, or control playback.',
    };
  }

  // 2b. Explicit VYBO dismissal / farewell ONLY (NEVER match song or podcast requests like "Pon Adiós de Gustavo Cerati")
  if (
    !/^(pon|ponme|reproduce|toca|busca|encuentra|escucha|play|search|find|listen)\b/.test(
      norm
    ) &&
    !/\b(?:de|del|by)\s+[a-z0-9]{2,}/.test(norm) &&
    /^(?:adios|adios vybo|hasta luego|nos vemos|chao|chau|vete|cierra vybo|cerrar vybo|cierra el asistente|cerrar el asistente|desaparece|apagate|bye|goodbye|bye vybo|goodbye vybo|see you|see you later|close vybo|dismiss vybo|exit vybo)$/.test(
      norm
    )
  ) {
    return {
      action: 'dismiss_vybo',
      language: lang,
      confidence: 0.99,
    };
  }

  // 3. Clear unsupported out-of-scope tasks
  if (
    /\b(el tiempo|el clima|weather|forecast|pronostico|alarma|alarm|temporizador|timer|despertador|pizza|uber|taxi|compra entradas|buy tickets|llama a|call mom|send email|envia un correo)\b/.test(
      norm
    )
  ) {
    return {
      action: 'unsupported',
      language: lang,
      confidence: 0.95,
    };
  }

  // 4. Playback controls
  if (
    /^(pausa|pausar|pausa la musica|pausa la cancion|pause|pause music|pause playback|deten|detener|para|para la musica|stop|stop music|stop playing)$/.test(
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
    /^(reanuda|reanudar|reanuda la musica|continua|continuar|continua la musica|sigue|sigue reproduciendo|dale play|pon play|resume|resume playback|resume music|continue|keep playing|play|reproducir|unpause)$/.test(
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
    /^(siguiente|siguiente cancion|siguiente pista|proxima|proxima cancion|pasa cancion|pasa de cancion|cambia de cancion|cambia cancion|salta|saltar|salta esta cancion|next|next song|next track|skip|skip song|skip track|skip this song)$/.test(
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
    /^(anterior|cancion anterior|pista anterior|regresa|regresa la cancion|vuelve a la cancion anterior|previa|previous|prev|previous song|previous track|go back|go back a song|last song)$/.test(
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
    /^(reinicia|reiniciar|reinicia la cancion|reinicia esta cancion|desde el inicio|desde el principio|empieza de nuevo|volver a empezar|restart|restart song|restart track|restart this song|start over|from the beginning|play from start)$/.test(
      norm
    )
  ) {
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.98,
      playbackCommand: 'restart',
    };
  }

  const seekRelMatch = norm.match(
    /^(?:adelanta|avanza|salta|fast forward|skip forward|skip ahead|forward|seek forward|retrocede|atrasa|regresa|rewind|skip back|seek back|back)(?:\s+(?:el\s+episodio|the\s+episode|la\s+cancion))?\s+(\d{1,3})\s*(?:s|seg|segundos|sec|secs|seconds)?$/
  );
  if (seekRelMatch) {
    const secs = Math.max(1, Math.min(600, Number(seekRelMatch[1])));
    const isBack = /^(retrocede|atrasa|regresa|rewind|skip back|seek back|back)/.test(norm);
    return {
      action: 'playback_control',
      language: lang,
      confidence: 0.96,
      playbackCommand: 'seek_relative',
      seekSeconds: isBack ? -secs : secs,
    };
  }

  // 5. Volume controls
  const volNumMatch = norm.match(
    /^(?:pon|cambia|ajusta|deja|sube|baja|set|change|adjust|turn)?\s*(?:el |the |my )?(?:volumen|volume)\s*(?:a|al|en|to|at)?\s*(\d{1,3})\s*(?:%|por ciento|percent)?$/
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
    /^(sube el volumen|subir volumen|subele|subele al volumen|mas volumen|volume up|louder|turn up|turn up the volume|raise volume|increase volume)$/.test(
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
    /^(baja el volumen|bajar volumen|bajale|bajale al volumen|menos volumen|volume down|quieter|turn down|turn down the volume|lower volume|decrease volume)$/.test(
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

  if (
    /^(silencia|silenciar|silencia el audio|mute|mute audio|mute volume|quita el sonido)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'mute',
    };
  }

  if (
    /^(quita el silencio|desilencia|desilenciar|unmute|restore sound|activa el sonido)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_volume',
      language: lang,
      confidence: 0.98,
      volumeMode: 'unmute',
    };
  }

  // 6. Shuffle & Repeat (MUST run before music search so "Repetición activada" is never searched!)
  if (
    /^(activa aleatorio|activa el modo aleatorio|modo aleatorio|pon aleatorio|pon en aleatorio|aleatorio activado|shuffle|shuffle on|turn on shuffle|enable shuffle)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_shuffle',
      language: lang,
      confidence: 0.96,
      shuffleEnabled: norm === 'shuffle' ? undefined : true,
    };
  }

  if (
    /^(desactiva aleatorio|desactiva el modo aleatorio|quita aleatorio|aleatorio desactivado|shuffle off|turn off shuffle|disable shuffle)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_shuffle',
      language: lang,
      confidence: 0.97,
      shuffleEnabled: false,
    };
  }

  if (
    /^(repite esta cancion|repetir esta cancion|repetir una|pon en bucle|en bucle|repeat one|repeat this song|loop this song|loop track)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'one',
    };
  }

  if (
    /^(repetir todo|repite todo|repetir cola|repetir toda la cola|activa repeticion|activa el modo repeticion|pon repeticion|modo repeticion|repeat all|loop all|loop playlist|loop queue|enable repeat|turn on repeat|repeat on)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'all',
    };
  }

  if (
    /^(repeticion activada|modo repeticion activado|repeticion encendida|repeat enabled|repeat activated|repeat mode on)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.95,
      repeatMode: 'all',
      needsConfirmation: true,
    };
  }

  if (
    /^(desactiva repetir|desactiva repeticion|desactiva la repeticion|quita repetir|quita la repeticion|no repetir|sin repeticion|repeticion desactivada|repeat off|turn off repeat|disable repeat)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_repeat',
      language: lang,
      confidence: 0.97,
      repeatMode: 'off',
    };
  }

  // 7. Favorite current track toggle
  if (
    /^(?:me gusta|me gusta esta cancion|me encanta esta cancion|dale like|da like|agrega|anade|pon|guarda)(?:\s+esta\s+cancion)?\s+(?:a|en)\s+(?:mis\s+)?favoritos$/.test(
      norm
    ) ||
    /^(me gusta|me gusta esta cancion|me encanta esta cancion|dale like|like|like this song|love this song|favorite|favorite this song|add to favorites|add this song to favorites|save to favorites|save this song to favorites)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_favorite',
      language: lang,
      confidence: 0.98,
      favoriteAction: 'like',
    };
  }

  if (
    /^(quita|elimina|saca)(?: esta cancion)? de (?:mis )?favoritos$/.test(
      norm
    ) ||
    /^(unlike|unlike this song|remove from favorites|remove this song from favorites|unfavorite)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_favorite',
      language: lang,
      confidence: 0.98,
      favoriteAction: 'unlike',
    };
  }

  // 8. What is playing right now
  if (
    /^(que esta sonando|que suena|que cancion es|que cancion es esta|cual es esta cancion|como se llama esta cancion|quien canta esto|quien canta esta cancion|what is playing|whats playing|what song is playing|what song is this|who sings this|current song)$/.test(
      norm
    )
  ) {
    return {
      action: 'answer_now_playing',
      language: lang,
      confidence: 0.98,
    };
  }

  // 9. Visual modes & Queue visibility & Layout presets
  const visualCmdRaw = stripVisualAndCommandFillers(norm);
  const normNoPlus = visualCmdRaw
    .replace(/\s*\+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isExplicitSongTitleForVisualKeyword =
    /^(?:pon|ponme|reproduce|toca|busca|play|put\s+on)\s+(?:la\s+cancion|el\s+tema|la\s+pista|el\s+album|the\s+song|the\s+track|track|song)\b/.test(
      normNoPlus
    ) ||
    /\b(?:canvas|letras?|lyrics|cinema|cine|normal)\s+(?:de|by|del)\s+(?!esta\s+cancion|la\s+cancion|este\s+tema|spotify|this\s+song|this\s+track|current\s+song|current\s+track)[a-z0-9]/.test(
      normNoPlus
    );

  if (!isExplicitSongTitleForVisualKeyword) {
    // 9a. Canvas + Lyrics (must run BEFORE pure Canvas and pure Lyrics Only)
    if (
      /^(?:(?:ponme|pon|activa|activar|habilita|abre|cambia(?:\s+a)?|entra(?:\s+en|\s+a)?|quiero\s+ver|quiero|muestrame|muestra|ensename|ensena|ver|play|enable|activate|turn\s+on|show(?:\s+me)?|switch\s+to)\s+)?(?:(?:el\s+|al\s+|modo\s+)?(?:canvas|lienzo|fondo\s+animado)\s*(?:\+|y|mas|con|junto\s+con|and|with|&)\s*(?:las?\s+)?(?:letras?|lyrics)|(?:las?\s+)?(?:letras?|lyrics)\s*(?:\+|y|mas|con|junto\s+con|and|with|&)\s*(?:el\s+)?(?:canvas|lienzo|fondo\s+animado))(?:\s+(?:mode|modo|en\s+pantalla|on\s+screen|a\s+la\s+vez|juntos?|simultaneamente|at\s+the\s+same\s+time|together))*(?:\s+(?:de\s+esta\s+cancion|de\s+la\s+cancion|of\s+this\s+song|for\s+this\s+song))?$/.test(
        visualCmdRaw
      ) ||
      /^(?:(?:quiero\s+ver|muestrame|muestra|ponme|pon|ver)\s+)?(?:las?\s+)?(?:letras?|lyrics)\s+(?:con|junto\s+con|y|with|and)\s+(?:el\s+|al\s+|the\s+)?(?:canvas|lienzo|fondo\s+animado)(?:\s+(?:a\s+la\s+vez|juntos?|simultaneamente|at\s+the\s+same\s+time|together|de\s+esta\s+cancion|of\s+this\s+song))*$/.test(
        normNoPlus
      )
    ) {
      return {
        action: 'set_visual_mode',
        language: lang,
        confidence: 0.99,
        visualMode: 'canvas-lyrics',
        showLyrics: true,
      };
    }

    // 9b. Pure Canvas (animated Canvas stage without lyrics panel)
    if (
      /^(?:(?:ponme|pon|activa|activar|habilita|abre|cambia(?:\s+a)?|entra(?:\s+en|\s+a)?|quiero\s+ver|quiero|muestrame|muestra|ensename|ensena|ver|enable|activate|turn\s+on|show(?:\s+me)?|switch\s+to)\s+)?(?:(?:solo|unicamente|only)\s+)?(?:el\s+|al\s+|en\s+|the\s+)?(?:modo\s+)?(?:canvas|lienzo|fondo\s+animado)(?:\s+(?:mode|modo|animado|de\s+spotify|de\s+esta\s+cancion|of\s+this\s+song|sin\s+letras|without\s+lyrics|solo|only|en\s+pantalla|on\s+screen))*$/.test(
        normNoPlus
      )
    ) {
      return {
        action: 'set_visual_mode',
        language: lang,
        confidence: 0.99,
        visualMode: 'cinema',
        cinemaSubMode: 'canvas',
        showLyrics: false,
      };
    }

    // 9c. Lyrics Only
    if (
      /^(?:(?:ponme|pon|activa|activar|habilita|abre|cambia(?:\s+a)?|entra(?:\s+en|\s+a)?|quiero\s+ver|quiero|muestrame|muestra|ensename|ensena|ver|enable|activate|turn\s+on|show(?:\s+me)?|switch\s+to)\s+)?(?:el\s+|al\s+|en\s+)?(?:(?:modo\s+)?(?:lyrics\s+only|solo\s+letras?|only\s+lyrics)|(?:solo\s+(?:las?\s+|la\s+)|only\s+(?:the\s+)?)(?:letras?|lyrics)|(?:las?\s+|la\s+|the\s+)?(?:letras?|lyrics)(?:\s+(?:only|solas?))?)(?:\s+(?:mode|modo|en\s+pantalla|on\s+screen|de\s+esta\s+cancion|de\s+este\s+tema|de\s+la\s+cancion|actual(?:es)?|of\s+this\s+song|for\s+this\s+song))*$/.test(
        normNoPlus
      )
    ) {
      return {
        action: 'set_visual_mode',
        language: lang,
        confidence: 0.99,
        visualMode: 'lyrics-only',
        showLyrics: true,
      };
    }

    // 9d. Cinema mode
    if (
      /^(?:(?:ponme|pon|activa|activar|habilita|abre|cambia(?:\s+a)?|entra(?:\s+en|\s+a)?|quiero\s+ver|enable|activate|enter|turn\s+on|switch\s+to)\s+)?(?:el\s+|al\s+|en\s+|the\s+)?(?:modo\s+)?(?:cine|cinema)(?:\s+mode)?$/.test(
        normNoPlus
      )
    ) {
      return {
        action: 'set_visual_mode',
        language: lang,
        confidence: 0.98,
        visualMode: 'cinema',
      };
    }

    // 9e. Return to Normal mode
    if (
      /^(?:(?:vuelve|volver|regresa|regresar|cambia|cambiar|pon|activa|sal|salir|desactiva|quitar?|quit|back|return|switch|turn\s+off|exit)\s+(?:al?\s+|a\s+|to\s+|de\s+|del\s+|from\s+)?)*(?:(?:modo|vista|mode|view)\s+)?(?:normal|estandar|standard)$/.test(
        normNoPlus
      ) ||
      /^(?:sal|salir|desactiva|quita|cierra|exit|turn\s+off|close)\s+(?:de\s+|del\s+|el\s+|la\s+|the\s+)?(?:modo\s+)?(?:cine|cinema|canvas|lienzo|solo\s+letras|lyrics\s+only|canvas\s+y\s+letras|fondo\s+animado|las?\s+letras|lyrics)$/.test(
        normNoPlus
      )
    ) {
      return {
        action: 'set_visual_mode',
        language: lang,
        confidence: 0.97,
        visualMode: 'normal',
      };
    }
  }

  if (
    /^(abre la cola|abre cola|ver cola|ver la cola|muestra la cola|muestrame la cola|ensename la cola|open queue|open the queue|show queue|show the queue)$/.test(
      norm
    ) &&
    !/compartida|sala|room/.test(norm)
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      toggleQueue: true,
    };
  }

  if (
    /^(cierra la cola|oculta la cola|close queue|close the queue|hide queue|hide the queue)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      toggleQueue: false,
    };
  }

  if (
    /^(oculta las letras|esconde las letras|oculta la letra|esconde la letra|hide lyrics|disable lyrics)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.95,
      showLyrics: false,
    };
  }

  if (/\b(diseno|layout|preset|escenario|stage|estilo|theme)\b/.test(norm)) {
    for (const lp of LAYOUT_PRESETS) {
      if (lp.pattern.test(norm)) {
        return {
          action: 'set_visual_mode',
          language: lang,
          confidence: 0.95,
          layoutPreset: lp.id,
        };
      }
    }
  }

  // 10. Replay queries & Statistics (CHECK BEFORE REPLAY NAVIGATION & MUSIC SEARCH!)
  if (
    /\b(estadisticas de podcasts?|resumen de podcasts?|replay de podcasts?|podcasts? stats|podcasts? replay)\b/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'open_replay',
    };
  }

  const replayRangeHint = /\b(hoy|today)\b/.test(norm)
    ? 'today'
    : /\b(semana|7d|week|weekly|semanal)\b/.test(norm)
      ? '7d'
      : /\b(mes|30d|month)\b/.test(norm)
        ? '30d'
        : /\b(ano|year)\b/.test(norm)
          ? 'year'
          : /\b(todo|siempre|all time)\b/.test(norm)
            ? 'all'
            : '30d';

  if (
    /\b(cual es mi cancion mas escuchada|cual es el tema que mas escucho|mi cancion mas escuchada|mi cancion top|what is my most played song|what is my top song|my top song|my top track|my most played track|cancion #?1)\b/.test(
      norm
    )
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.96,
      replayFocus: 'top_track',
      replayRange: replayRangeHint,
    };
  }

  if (
    /\b(cual es mi artista mas escuchado|quien es mi artista mas escuchado|mi artista mas escuchado|mi artista favorito|mi artista top|what is my most listened artist|who is my top artist|my top artist|my most played artist|artista #?1)\b/.test(
      norm
    )
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.96,
      replayFocus: 'top_artist',
      replayRange: replayRangeHint,
    };
  }

  if (
    /\b(artistas mas escuchados|mis artistas mas escuchados|top artistas|most listened artists|my top artists)\b/.test(
      norm
    )
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.95,
      replayFocus: 'top_artists',
      replayRange: replayRangeHint,
    };
  }

  if (
    /\b(cinco canciones favoritas|5 canciones favoritas|top 5 canciones|top 5 favorite songs|five favorite songs|my five favorite songs|mis 5 favoritas)\b/.test(
      norm
    )
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.95,
      replayFocus: 'top_favorites',
      replayRange: replayRangeHint,
    };
  }

  if (
    /\b(lo que mas he escuchado|que he escuchado mas|que es lo que mas escucho|mis canciones mas escuchadas|what have i listened to the most|what i listen to most|my most played songs|top tracks|listening stats)\b/.test(
      norm
    ) &&
    !/^(abre|ve a|ir a|vamos a)\s/.test(norm) &&
    !/\bpodcasts?\b/.test(norm)
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.95,
      replayFocus: 'top_tracks',
      replayRange: replayRangeHint,
    };
  }

  if (/\b(mi racha|my streak|dias seguidos)\b/.test(norm)) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.95,
      replayFocus: 'streak',
      replayRange: '30d',
    };
  }

  // 10b. Podcast commands (Bilingual ES/EN — MUST run before generic navigation & music search!)
  if (
    /^(?:por que minuto (?:iba|voy)|en que minuto (?:estoy|va|iba)|donde me quede|en que punto (?:estoy|iba)|posicion actual|cuanto llevo|what minute am i on|where am i in this episode|where did i leave off|current position)(?:\s+(?:de\s+este\s+episodio|del\s+episodio|de\s+este\s+podcast|of\s+this\s+episode|in\s+this\s+episode))?$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'current_position',
    };
  }

  if (
    /^(?:cuanto tiempoqueda|cuanto queda|cuanto falta(?:\s+para\s+(?:que\s+termine|acabar|terminar))?|cuanto tiempo queda|cuanto tiempo falta(?:\s+para\s+(?:que\s+termine|acabar|terminar))?|tiempo restante|how much time is left|how much is left|how much left|how much longer(?:\s+is\s+(?:this|the)\s+episode)?|time remaining|remaining time)(?:\s+(?:de\s+este\s+episodio|del\s+episodio|de\s+este\s+podcast|of\s+this\s+episode|in\s+this\s+episode|on\s+this\s+episode))?$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'remaining_time',
    };
  }

  // Parse decimal playback speeds preserving commas and dots BEFORE normalizeUtterance strips them
  const rawSpeedNorm = trimmed
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const speedMatch = rawSpeedNorm.match(
    /^(?:pon(?:lo|la)?|cambia|ajusta|deja|set|change|playback)?\s*(?:la\s+|the\s+)?(?:velocidad(?:\s+de\s+reproduccion)?|playback\s+speed|speed)?\s*(?:a|en|to|at)?\s*(0[.,]75|1(?:[.,]0+)?|1[.,]25|1[.,]5|1[.,]75|2(?:[.,]0+)?)\s*x?$/
  );
  if (
    speedMatch &&
    /\b(velocidad|speed|ponlo|ponla|set|0[.,]75|1[.,]25|1[.,]5|1[.,]75|2x|1[.,]5x|1[.,]25x|1x)\b/.test(
      rawSpeedNorm
    )
  ) {
    const parsedSpeed = Number(speedMatch[1].replace(',', '.'));
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'set_speed',
      playbackSpeed: parsedSpeed,
    };
  }

  if (
    /^(?:pon|cambia|ajusta|set)?\s*(?:la\s+)?(?:velocidad\s+(?:normal|estandar)|normal\s+speed|1x\s+speed)$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.96,
      podcastAction: 'set_speed',
      playbackSpeed: 1,
    };
  }

  if (
    /^(?:pon|cambia|ajusta|set)?\s*(?:la\s+)?(?:velocidad\s+doble|doble\s+velocidad|double\s+speed|2x\s+speed)$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.96,
      podcastAction: 'set_speed',
      playbackSpeed: 2,
    };
  }

  // Video / audio mode & episode video commands for video podcasts
  const podcastVideoNorm = stripVisualAndCommandFillers(norm);
  const latestVideoWithShow = trimmed.match(
    /^(?:(?:hey|oye|ok)?\s*vybo\s+)?(?:(?:ponme|pon|reproduce|ver|quiero\s+ver|abre|play|watch|put\s+on)\s+)?(?:el\s+|the\s+)?(?:[uú]ltimo|m[aá]s\s+reciente|latest|newest)\s+(?:episodio|cap[ií]tulo|episode)\s+(?:en\s+v[ií]deo|in\s+video|with\s+video|con\s+v[ií]deo)\s+(?:de|del|of|from)\s+(.+?)(?:\s+(?:por\s+favor|please|ahora|now))?$/i
  ) || trimmed.match(
    /^(?:(?:hey|oye|ok)?\s*vybo\s+)?(?:(?:ponme|pon|reproduce|ver|quiero\s+ver|abre|play|watch|put\s+on)\s+)?(?:el\s+|the\s+)?(?:[uú]ltimo|m[aá]s\s+reciente|latest|newest)\s+(?:episodio|cap[ií]tulo|episode)\s+(?:de|del|of|from)\s+(.+?)\s+(?:en\s+v[ií]deo|in\s+video|with\s+video|con\s+v[ií]deo)(?:\s+(?:por\s+favor|please|ahora|now))?$/i
  );
  if (latestVideoWithShow?.[1]) {
    const q = cleanDisplayTarget(latestVideoWithShow[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.98,
        podcastAction: 'play_latest_video',
        podcastQuery: q,
      };
    }
  }

  if (
    /^(?:(?:ponme|pon|reproduce|ver|quiero\s+ver|abre|play|watch|put\s+on)\s+)?(?:el\s+|the\s+)?(?:ultimo|mas\s+reciente|latest|newest)\s+(?:episodio|capitulo|episode)\s+(?:en\s+video|in\s+video|con\s+video|with\s+video)(?:\s+(?:de\s+este\s+podcast|del\s+podcast|of\s+this\s+podcast|of\s+this\s+show))?$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'play_latest_video',
    };
  }

  if (
    /^(?:(?:continua|continuar|reanuda|reanudar|sigue|resume|continue)\s+(?:viendo\s+|watching\s+)?)?(?:el\s+|este\s+|the\s+|this\s+)?(?:video|episodio\s+en\s+video|video\s+episode)\s+(?:por\s+donde\s+iba|donde\s+iba|donde\s+lo\s+deje|where\s+i\s+left\s+off|from\s+where\s+i\s+left\s+off)$/.test(
      podcastVideoNorm
    ) ||
    /^(?:continua|continuar|reanuda|reanudar|sigue(?:\s+viendo)?|resume|continue(?:\s+watching)?)\s+(?:el\s+|este\s+|mi\s+|the\s+|this\s+|my\s+)?(?:video(?:\s+del\s+podcast|\s+de\s+este\s+episodio)?|episodio\s+en\s+video|podcast\s+video|(?:podcast|episodio|episode)\s+(?:en\s+video|con\s+video|in\s+video|with\s+video))$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'resume_video',
    };
  }

  const findVideoNamedMatch = trimmed.match(
    /^(?:(?:hey|oye|ok)?\s*vybo\s+)?(?:busca(?:r)?|encuentra|search(?:\s+for)?|find)\s+(?:(?:el|la|un|una|the|a)\s+)?(?:(?:versi[oó]n\s+(?:en|con)\s+|si\s+hay\s+)?v[ií]deo|video\s+version)\s+(?:de|del|para|of|for)\s+(.+?)(?:\s+(?:por\s+favor|please|ahora|now))?$/i
  );
  if (
    /^(?:busca(?:r)?|encuentra|search(?:\s+for)?|find)\s+(?:(?:el|la|un|una|the|a)\s+)?(?:(?:version\s+(?:en|con)\s+|si\s+hay\s+)?video|video\s+version)(?:\s+(?:de|del|para|of|for)\s+(?:este\s+episodio|el\s+episodio|este\s+podcast|el\s+podcast|this\s+episode|this\s+podcast))?$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'find_video',
    };
  }
  if (findVideoNamedMatch?.[1]) {
    const rawTarget = cleanDisplayTarget(findVideoNamedMatch[1]);
    const targetNorm = normalizeUtterance(rawTarget);
    if (
      /^(?:este\s+episodio|el\s+episodio|este\s+podcast|el\s+podcast|this\s+episode|this\s+podcast)$/.test(
        targetNorm
      )
    ) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.97,
        podcastAction: 'find_video',
      };
    }
    if (rawTarget) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.96,
        podcastAction: 'find_video',
        podcastQuery: rawTarget,
      };
    }
  }

  if (
    /^(?:pon(?:me)?\s+(?:el\s+)?video|ver\s+(?:el\s+|en\s+)?video|quiero\s+ver(?:lo|la)?\s+en\s+video|cambia(?:r)?\s+a\s+(?:modo\s+)?video|activar?\s+(?:el\s+)?video|modo\s+video|watch\s+(?:the\s+)?video|watch\s+(?:this|it)\s+in\s+video|switch\s+to\s+video|play\s+(?:the\s+)?video|show\s+(?:the\s+)?video)(?:\s+(?:de\s+este\s+episodio|del\s+episodio|de\s+este\s+podcast|del\s+podcast|of\s+this\s+episode|of\s+this\s+podcast|for\s+this\s+episode))?$/.test(
      podcastVideoNorm
    ) ||
    /^(?:quiero\s+ver\s+(?:el\s+)?video\s+(?:de\s+este\s+(?:episodio|podcast)|del\s+(?:episodio|podcast))|watch\s+this\s+podcast\s+video)$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'play_video',
      podcastQuery: 'video',
    };
  }

  if (
    /^(?:cambia(?:r)?\s+a\s+(?:solo\s+)?audio|vuelve\s+al?\s+audio|volver\s+al?\s+audio|solo\s+audio|pon(?:me)?\s+(?:solo\s+)?(?:el\s+)?audio|switch\s+(?:back\s+)?to\s+audio|back\s+to\s+audio|return\s+to\s+audio|audio\s+only)$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'play_video',
      podcastQuery: 'audio',
    };
  }

  // Minimize / compact podcast video dock
  if (
    /^(?:pon(?:me)?\s+(?:el\s+)?video\s+(?:en\s+)?(?:pequeno|chico|mini|compacto|dock)|haz\s+(?:el\s+)?video\s+(?:mas\s+)?pequeno|minimiza(?:r)?\s+(?:el\s+)?video|reduce\s+(?:el\s+)?video|modo\s+(?:video\s+)?(?:compacto|pequeno)|dock\s+(?:the\s+)?video|minimize\s+(?:the\s+)?video|make\s+(?:the\s+)?video\s+small(?:er)?|compact\s+video)$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'minimize_video',
    };
  }

  // Expand / enlarge podcast video stage
  if (
    /^(?:amplia(?:r)?\s+(?:el\s+)?video|agranda(?:r)?\s+(?:el\s+)?video|expande?\s+(?:el\s+)?video|haz\s+(?:el\s+)?video\s+(?:mas\s+)?grande|pon(?:me)?\s+(?:el\s+)?video\s+(?:en\s+|mas\s+)?grande|desacopla(?:r)?\s+(?:el\s+)?video|expand\s+(?:the\s+)?video|enlarge\s+(?:the\s+)?video|make\s+(?:the\s+)?video\s+big(?:ger)?|maximize\s+(?:the\s+)?video)$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'expand_video',
    };
  }

  // Check whether current episode has playable video
  if (
    /^(?:(?:este\s+(?:episodio|capitulo|podcast)|el\s+(?:episodio|podcast))\s+tiene\s+video|tiene\s+video\s+(?:este\s+(?:episodio|capitulo|podcast)|el\s+(?:episodio|podcast))|hay\s+video(?:\s+(?:de|para)\s+(?:este\s+(?:episodio|podcast)|el\s+(?:episodio|podcast)))?|disponible\s+en\s+video|does\s+this\s+(?:episode|podcast)\s+have\s+(?:a\s+)?video|is\s+there\s+(?:a\s+)?video(?:\s+for\s+this\s+(?:episode|podcast))?|has\s+video)$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'check_video',
    };
  }

  // Search current or named podcast/episode on YouTube ("Busca este podcast en YouTube")
  if (
    /^(?:busca(?:r)?|encuentra|search(?:\s+for)?|find)\s+(?:(?:este|el|this|the)\s+)?(?:podcast|episodio|capitulo|episode|video)(?:\s+(?:de\s+este\s+(?:episodio|podcast)|del\s+(?:episodio|podcast)))?\s+(?:en|on)\s+youtube$/.test(
      podcastVideoNorm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'find_video',
    };
  }
  const searchOnYoutubeNamed = trimmed.match(
    /^(?:(?:hey|oye|ok)?\s*vybo\s+)?(?:busca(?:r)?|encuentra|search(?:\s+for)?|find)\s+(?:(?:el|la|un|the)\s+)?(?:(?:v[ií]deo|video|podcast|episodio|episode)\s+(?:de|del|of|for)\s+)?(.+?)\s+(?:en|on)\s+youtube(?:\s+(?:por\s+favor|please|ahora|now))?$/i
  );
  if (searchOnYoutubeNamed?.[1]) {
    const rawTarget = cleanDisplayTarget(searchOnYoutubeNamed[1]);
    const targetNorm = normalizeUtterance(rawTarget);
    if (
      /^(?:este\s+episodio|el\s+episodio|este\s+podcast|el\s+podcast|this\s+episode|this\s+podcast)$/.test(
        targetNorm
      )
    ) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.98,
        podcastAction: 'find_video',
      };
    }
    if (rawTarget) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.96,
        podcastAction: 'find_video',
        podcastQuery: rawTarget,
      };
    }
  }

  // Follow / unfollow podcast
  const unfollowPodcastMatch = trimmed.match(
    /^(?:deja de seguir|dejar de seguir|unfollow)(?:\s+(?:este|el|this|the))?\s*(?:podcast|programa|show)(?:\s+(.+))?$/i
  );
  if (unfollowPodcastMatch || /^(?:deja de seguir este podcast|unfollow this podcast)$/.test(norm)) {
    const rawTarget = unfollowPodcastMatch?.[1] ? cleanDisplayTarget(unfollowPodcastMatch[1]) : undefined;
    const isDeictic = rawTarget && /^(?:este|ese|aquel|actual|this|that|current)$/i.test(rawTarget);
    const q = rawTarget && !isDeictic ? rawTarget : undefined;
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'unfollow',
      ...(q ? { podcastQuery: q } : {}),
    };
  }

  const followPodcastMatch = trimmed.match(
    /^(?:sigue|seguir|suscribete a|follow|subscribe to)(?:\s+(?:este|el|this|the|a))?\s*(?:podcast|programa|show)(?:\s+(.+))?$/i
  );
  if (followPodcastMatch || /^(?:sigue este podcast|follow this podcast)$/.test(norm)) {
    const rawTarget = followPodcastMatch?.[1] ? cleanDisplayTarget(followPodcastMatch[1]) : undefined;
    const isDeictic = rawTarget && /^(?:este|ese|aquel|actual|this|that|current)$/i.test(rawTarget);
    const q = rawTarget && !isDeictic ? rawTarget : undefined;
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'follow',
      ...(q ? { podcastQuery: q } : {}),
    };
  }

  // Save / unsave current episode
  if (
    /^(?:quita|elimina|borra|remove|unsave)(?:\s+(?:este|el|this|the))?\s*(?:episodio|episode)(?:\s+(?:de\s+guardados|from\s+saved))?$/.test(
      norm
    ) ||
    /^(?:unsave this episode|remove this episode from saved)$/.test(norm)
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'unsave_episode',
    };
  }

  if (
    /^(?:guarda|guardar|marca|save|bookmark)(?:\s+(?:este|el|this|the))?\s*(?:episodio|episode)(?:\s+(?:para luego|for later|en guardados))?$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'save_episode',
    };
  }

  // Continue / resume unfinished podcast episode
  if (
    /^(?:continua|continuar|reanuda|reanudar|sigue|resume|continue)(?:\s+(?:escuchando|listening(?:\s+to)?))?\s*(?:mi|el|este|the|my|unfinished)?\s*(?:podcast|episodio(?:\s+sin\s+terminar)?|unfinished\s+podcast|unfinished\s+episode)(?:\s+(?:por\s+donde\s+iba|donde\s+iba|donde\s+lo\s+deje|desde\s+donde\s+lo\s+deje|where\s+i\s+left\s+off|from\s+where\s+i\s+left\s+off))?$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.97,
      podcastAction: 'continue_listening',
    };
  }

  // Open following podcasts
  if (
    /^(?:(?:abre(?:me)?|abrir|ver|ensename|muestrame|ir a|ve a|open|show(?:\s+me)?|go to)\s+)?(?:los\s+|mis\s+|my\s+|the\s+)?(?:podcasts?\s+(?:que\s+sigo|seguidos|i\s+follow)|followed\s+podcasts|following\s+podcasts|shows\s+i\s+follow)$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'open_following',
    };
  }

  // Open saved episodes / podcast library
  if (
    /^(?:abre(?:me)?|abrir|ver|ensename|muestrame|ir a|ve a|open|show(?:\s+me)?|go to)\s+(?:los\s+|mis\s+|my\s+|the\s+)?(?:episodios guardados|saved episodes|episodios de podcast guardados)$/.test(
      norm
    ) ||
    /^(?:episodios guardados|saved episodes)$/.test(norm)
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'open_saved',
    };
  }

  if (
    /^(?:(?:abre(?:me)?|abrir|ver|ensename|muestrame|ir a|ve a|open|show(?:\s+me)?|go to)\s+(?:los\s+|mis\s+|my\s+|the\s+)?)podcasts?$/.test(
      norm
    )
  ) {
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.98,
      podcastAction: 'open_library',
    };
  }

  // Play latest episode of <show>
  const playLatestMatch = trimmed.match(
    /^(?:(?:ponme|pon|reproduce|escucha|play|put on)\s+)?(?:el\s+|the\s+)?(?:[uú]ltimo|m[aá]s\s+reciente|latest|newest|new)\s+(?:episodio|cap[ií]tulo|episode)\s+(?:de|del|of|from)\s+(.+)$/i
  );
  if (playLatestMatch?.[1]) {
    const q = cleanDisplayTarget(playLatestMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.97,
        podcastAction: 'play_latest',
        podcastQuery: q,
      };
    }
  }

  // Play another episode of <show> (omitting deictic targets like "este podcast" / "that podcast")
  const playAnotherEpMatch = trimmed.match(
    /^(?:(?:ponme|pon|reproduce|escucha|play|put on)\s+)?(?:otro|another|different)\s+(?:episodio|cap[ií]tulo|episode)(?:\s+(?:de|del|of|from)\s+(.+))?$/i
  );
  if (playAnotherEpMatch) {
    const rawTarget = playAnotherEpMatch[1] ? cleanDisplayTarget(playAnotherEpMatch[1]) : undefined;
    const isDeictic =
      rawTarget &&
      /^(?:este|ese|aquel|el mismo|this|that|the same)(?:\s+(?:podcast|programa|show))?$/i.test(
        normalizeUtterance(rawTarget)
      );
    const q = rawTarget && !isDeictic ? rawTarget : undefined;
    return {
      action: 'podcast_action',
      language: lang,
      confidence: 0.96,
      podcastAction: 'play_another',
      ...(q ? { podcastQuery: q } : {}),
    };
  }

  // Search podcasts explicitly: "busca episodios de X", "busca el podcast X", "busca X en podcasts"
  const searchInPodcastsMatch = trimmed.match(
    /^(?:busca|buscar|encuentra|search(?:\s+for)?|find)\s+(.+?)\s+(?:en\s+(?:los\s+)?podcasts?|in\s+podcasts?)$/i
  );
  if (searchInPodcastsMatch?.[1]) {
    const q = cleanDisplayTarget(searchInPodcastsMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.97,
        podcastAction: 'search',
        podcastQuery: q,
      };
    }
  }

  const searchEpisodesOrShowMatch = trimmed.match(
    /^(?:busca|buscar|encuentra|search(?:\s+for)?|find)\s+(?:(?:el|los|un|the|some)?\s*(?:podcasts?|programas?|episodios?|episodes?)\s+(?:de|sobre|acerca\s+de|about|on|by|from)?\s*)(.+)$/i
  );
  if (searchEpisodesOrShowMatch?.[1]) {
    const q = cleanDisplayTarget(searchEpisodesOrShowMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.96,
        podcastAction: 'search',
        podcastQuery: q,
      };
    }
  }

  // Search podcasts by topic/category/creator: "busca podcasts de historia", "podcasts sobre tecnologia", "find podcasts about science"
  const searchPodcastTopicMatch = trimmed.match(
    /^(?:(?:busca|buscar|encuentra|recomienda|ens[eñ]ame|mu[eé]strame|ponme|pon|search(?:\s+for)?|find|show(?:\s+me)?|discover|recommend)\s+)?podcasts?\s+(?:de|sobre|acerca\s+de|about|on|by|from)\s+(.+)$/i
  );
  if (searchPodcastTopicMatch?.[1]) {
    const q = cleanDisplayTarget(searchPodcastTopicMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.96,
        podcastAction: 'search',
        podcastQuery: q,
      };
    }
  }

  const searchUnPodcastMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|busca|encuentra|play|find|search(?:\s+for)?)\s+(?:un|una|some|a)\s+podcasts?\s+(?:de|sobre|about|on)\s+(.+)$/i
  );
  if (searchUnPodcastMatch?.[1]) {
    const q = cleanDisplayTarget(searchUnPodcastMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.96,
        podcastAction: 'search',
        podcastQuery: q,
      };
    }
  }

  const playNamedPodcastMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|escucha|play|put on)\s+(?:el\s+|the\s+)?podcast\s+(.+)$/i
  );
  if (playNamedPodcastMatch?.[1]) {
    const q = cleanDisplayTarget(playNamedPodcastMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.95,
        podcastAction: 'play_latest',
        podcastQuery: q,
      };
    }
  }

  const openPodcastDetailMatch = trimmed.match(
    /^(?:abre|open|ver|show)\s+(?:el\s+|the\s+)?podcast\s+(.+)$/i
  );
  if (openPodcastDetailMatch?.[1]) {
    const q = cleanDisplayTarget(openPodcastDetailMatch[1]);
    if (q) {
      return {
        action: 'podcast_action',
        language: lang,
        confidence: 0.95,
        podcastAction: 'open_detail',
        podcastQuery: q,
      };
    }
  }

  // 11. Application Navigation (Replay, Stats, Favorites, Playlists, Library, Rooms, Settings, Home, Discover, Search)
  // Supports "abre", "abre el", "abre mi", "abre mis", "enséñame", "muéstrame", "quiero ver", "vamos a", "ir a", "ve a"
  const NAV_PREFIX =
    '(?:(?:abre(?:me)?|abrir|ve a|ir a|vamos a|ensename|ensenarme|muestrame|mostrar|ver|quiero ver|quiero ir a|open|go to|show(?: me)?|view|take me to)\\s+)?';

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:el\\s+|la\\s+|mi\\s+|mis\\s+|the\\s+|my\\s+)?(?:replay|estadisticas(?:\\s+musicales)?|resumen\\s+musical|stats|music\\s+stats|statistics|lo\\s+que\\s+mas\\s+he\\s+escuchado)(?:\\s+(?:de\\s+)?(hoy|esta\\s+semana|este\\s+mes|este\\s+ano|todo))?$`
    ).test(norm) &&
    !/^(que|cual|cuanto|how|what)\b/.test(norm) &&
    !/\bpodcasts?\b/.test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'replay',
      ...( /\b(hoy|today|semana|week|mes|month|ano|year|todo|all)\b/.test(norm)
        ? { replayRange: replayRangeHint }
        : {} ),
    };
  }

  // Play favorites explicitly vs view favorites
  if (
    /^(?:pon(?:me)?|reproduce|toca|escucha|quiero escuchar|play|put on)\s+(?:mi\s+lista\s+de\s+|mis\s+|las\s+|my\s+)?(?:favoritos|favorites|canciones favoritas|liked songs)$/.test(
      norm
    )
  ) {
    return {
      action: 'playlist_action',
      language: lang,
      confidence: 0.97,
      playlistAction: 'play_favorites',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:los\\s+|las\\s+|mis\\s+|my\\s+|the\\s+)?(?:favoritos|favorites|canciones favoritas|liked songs)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.98,
      view: 'library',
      libraryTab: 'favorites',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:las\\s+|mis\\s+|my\\s+|the\\s+)?(?:playlists|listas|listas de reproduccion)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.98,
      view: 'library',
      libraryTab: 'playlists',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:la\\s+|mi\\s+|the\\s+|my\\s+)?(?:biblioteca|library)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.98,
      view: 'library',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:los\\s+|mis\\s+|my\\s+)?(?:albumes|albumes guardados|saved albums|albums)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
      libraryTab: 'albums',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:el\\s+|mi\\s+|my\\s+)?(?:historial|history|recientes|recently played)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'library',
      libraryTab: 'history',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:los\\s+|mis\\s+|my\\s+)?(?:archivos locales|musica local|local files|local music)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
      libraryTab: 'local',
    };
  }

  // 12. Collaborative Rooms actions (lobby, my room, join by name/code, shared queue, participants, vote, add song)
  if (
    new RegExp(
      `^${NAV_PREFIX}(?:las\\s+|mis\\s+|my\\s+|the\\s+)?(?:salas|salas de escucha|salas colaborativas|rooms|listening rooms)$`
    ).test(norm)
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.98,
      roomAction: 'open_lobby',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:mi\\s+|my\\s+)(?:sala|room)$`
    ).test(norm)
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.96,
      roomAction: 'open_mine',
    };
  }

  const joinRoomMatch = trimmed.match(
    /^(?:entra(?:\s+en|\s+a)?|[uú]nete\s+a|abre|ir\s+a|join|enter|open)\s+(?:la\s+|the\s+)?(?:sala|room)\s+(.+)$/i
  );
  if (joinRoomMatch?.[1]) {
    const target = cleanDisplayTarget(joinRoomMatch[1]);
    if (target) {
      const looksLikeCode = /^[A-Z0-9-]{4,12}$/i.test(target) && !/\s/.test(target);
      return {
        action: 'room_action',
        language: lang,
        confidence: 0.96,
        roomAction: 'join',
        ...(looksLikeCode ? { inviteCode: target.toUpperCase() } : { roomTitle: target }),
      };
    }
  }

  const createRoomMatch = trimmed.match(
    /^(?:crea|crear|abre|nueva|create|start|open)\s+(?:una\s+|a\s+|new\s+)?(?:sala|room)(?:\s+(?:llamada|called|named)\s+(.+))?$/i
  );
  if (createRoomMatch) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.95,
      roomAction: 'create',
      ...(createRoomMatch[1] ? { roomTitle: cleanDisplayTarget(createRoomMatch[1]) } : {}),
    };
  }

  if (
    /^(sal|salir|deja|abandona|leave|exit)\s+(?:de\s+)?(?:la\s+|mi\s+|the\s+)?(?:sala|room)$/.test(
      norm
    )
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.96,
      roomAction: 'leave',
    };
  }

  if (
    /^(?:agrega|anade|pon|mete|add)\s+(?:esta\s+cancion|esto|this\s+song|current\s+track)?\s*(?:a\s+la\s+|en\s+la\s+|to\s+the\s+|to\s+)?(?:sala|room|cola\s+compartida|shared\s+queue)$/.test(
      norm
    )
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.96,
      roomAction: 'add_current_track',
    };
  }

  if (
    /^(?:muestrame|muestra|ensename|ver|abre|que hay en|show|open|what is in)\s+(?:la\s+|the\s+)?(?:cola compartida|cola de la sala|shared queue|room queue)$/.test(
      norm
    )
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.96,
      roomAction: 'show_queue',
    };
  }

  if (
    /^(?:quien esta en la sala|quienes estan en la sala|participantes de la sala|ver participantes|who is in the room|room participants|list participants)$/.test(
      norm
    )
  ) {
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.96,
      roomAction: 'list_participants',
    };
  }

  if (
    /^(?:vota|vota por|dale voto a|vote(?: for)?|upvote|downvote)\s+(?:esta cancion|la cancion actual|this song|current song|track)?$/.test(
      norm
    )
  ) {
    const isDown = /\bdownvote\b/.test(norm);
    return {
      action: 'room_action',
      language: lang,
      confidence: 0.95,
      roomAction: 'vote_current',
      voteValue: isDown ? 'down' : 'up',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:los\\s+|la\\s+|the\\s+)?(?:ajustes|configuracion|preferencias|settings|preferences)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'settings',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:al\\s+|el\\s+|the\\s+)?(?:inicio|home|escenario|stage)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'home',
      homeSurface: 'stage',
    };
  }

  if (
    new RegExp(`^${NAV_PREFIX}(?:para ti|descubrir|discover|for you)$`).test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'discover',
    };
  }

  if (
    new RegExp(
      `^${NAV_PREFIX}(?:el\\s+|la\\s+|the\\s+)?(?:buscador|buscar|busqueda|search)$`
    ).test(norm)
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'search',
    };
  }

  // 13. Playlist management & search inside playlists
  const searchInPlaylistsMatch = trimmed.match(
    /^(?:busca|encuentra|search|find)\s+(.+?)\s+(?:en\s+(?:mis\s+|las\s+)?(?:playlists|listas)|in\s+(?:my\s+)?playlists)$/i
  );
  if (searchInPlaylistsMatch?.[1]) {
    const q = cleanDisplayTarget(searchInPlaylistsMatch[1]);
    return {
      action: 'playlist_action',
      language: lang,
      confidence: 0.95,
      playlistAction: 'search_in_playlists',
      query: q,
    };
  }

  if (
    /^(?:busca|encuentra|search|find)\s+(?:una\s+canci[oó]n|algo|a\s+song)\s+(?:en\s+(?:mis\s+)?(?:playlists|listas)|in\s+(?:my\s+)?playlists)$/i.test(
      norm
    )
  ) {
    return {
      action: 'playlist_action',
      language: lang,
      confidence: 0.93,
      playlistAction: 'search_in_playlists',
    };
  }

  const addToNamedPlaylistMatch = trimmed.match(
    /^(?:agrega|a[nñ]ade|guarda|pon|add|save)\s+(?:esta\s+canci[oó]n|esto|this\s+song|current\s+track)\s+(?:a|en|to)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:playlist|lista)\s+(.+)$/i
  );
  if (addToNamedPlaylistMatch?.[1]) {
    return {
      action: 'playlist_action',
      language: lang,
      confidence: 0.96,
      playlistAction: 'add_current',
      playlistName: cleanDisplayTarget(addToNamedPlaylistMatch[1]),
    };
  }

  if (
    /^(?:agrega|anade|guarda|pon|add|save)\s+(?:esta\s+cancion|esto|this\s+song|current\s+track)\s+(?:a|en|to)\s+(?:una\s+|mi\s+|my\s+|a\s+)?(?:playlist|lista)$/.test(
      norm
    )
  ) {
    return {
      action: 'playlist_action',
      language: lang,
      confidence: 0.95,
      playlistAction: 'add_current',
    };
  }

  const explicitPlaylistPlayMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|toca|play|put on)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:playlist|lista(?:\s+de\s+reproducci[oó]n)?)\s+(?:de\s+)?(.+)$/i
  );
  if (explicitPlaylistPlayMatch?.[1]) {
    let plTarget = cleanDisplayTarget(explicitPlaylistPlayMatch[1]);
    let shuffleFlag = false;
    if (/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i.test(plTarget)) {
      shuffleFlag = true;
      plTarget = cleanDisplayTarget(
        plTarget.replace(
          /\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i,
          ''
        )
      );
    }
    if (plTarget && !COMPLEX_NL_CLAUSE_PATTERN.test(plTarget)) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.94,
        playlistAction: 'play',
        playlistName: plTarget,
        ...(shuffleFlag ? { shuffle: true } : {}),
      };
    }
  }

  const explicitPlaylistOpenMatch = trimmed.match(
    /^(?:abre|ens[eñ]ame|mu[eé]strame|open|show|ve a)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:playlist|lista)\s+(?:de\s+)?(.+)$/i
  );
  if (explicitPlaylistOpenMatch?.[1]) {
    const plTarget = cleanDisplayTarget(explicitPlaylistOpenMatch[1]);
    if (
      plTarget &&
      !/^(esta|esa|active|this|that|current|mi)$/i.test(normalizeUtterance(plTarget)) &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(normalizeUtterance(plTarget))
    ) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.94,
        playlistAction: 'open',
        playlistName: plTarget,
      };
    }
  }

  const explicitCreatePlaylistMatch = trimmed.match(
    /^(?:crea|crear|nueva|create)\s+(?:una\s+|a\s+)?(?:playlist|lista)(?:\s+(?:llamada|called|named))?\s+(.+)$/i
  );
  if (explicitCreatePlaylistMatch?.[1]) {
    const plName = cleanDisplayTarget(explicitCreatePlaylistMatch[1]);
    const hasExplicitNamed = /\b(llamada|called|named)\b/i.test(trimmed);
    const plNorm = normalizeUtterance(plName);
    if (
      plName &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(plNorm) &&
      (hasExplicitNamed
        ? !/\b(con|with|que tenga|that has|from|de|y|and)\b/i.test(plNorm) &&
          plNorm.split(' ').length <= 5
        : !/^(de|con|para|of|with|for|from|that|que)\b/i.test(plNorm) &&
          plNorm.split(' ').length <= 4)
    ) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.93,
        playlistAction: 'create',
        playlistName: plName,
      };
    }
  }

  // 14. Explicit queue track commands (simple single track queries only; multi-track/criteria go to AI tools)
  const queueNextMatch = trimmed.match(
    /^(?:pon(?:me)?\s+(?:despu[eé]s|a continuaci[oó]n)|play\s+next)\s+(.+)$/i
  );
  if (queueNextMatch?.[1]) {
    const rawQ = cleanDisplayTarget(queueNextMatch[1]);
    const qNorm = normalizeUtterance(rawQ);
    if (
      rawQ &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(qNorm) &&
      !/^(el\s+album|la\s+playlist|the\s+album|the\s+playlist|mis\s+|las\s+|los\s+|\d+\s+)/i.test(
        qNorm
      )
    ) {
      const extracted = extractSongAndArtist(rawQ);
      if (extracted.query) {
        return {
          action: 'queue_track',
          language: lang,
          confidence: 0.93,
          queueMode: 'next',
          queueTarget: 'personal',
          ...extracted,
        };
      }
    }
  }

  const queueEndMatch = trimmed.match(
    /^(?:agrega|a[nñ]ade|pon|add)\s+(.+?)\s+(?:a la cola|en la cola|to queue|to the queue)$/i
  );
  if (queueEndMatch?.[1]) {
    const rawQ = cleanDisplayTarget(queueEndMatch[1]);
    const qNorm = normalizeUtterance(rawQ);
    if (
      rawQ &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(qNorm) &&
      !/^(el\s+album|la\s+playlist|the\s+album|the\s+playlist|mis\s+|las\s+|los\s+|\d+\s+)/i.test(
        qNorm
      )
    ) {
      const extracted = extractSongAndArtist(rawQ);
      if (extracted.query) {
        return {
          action: 'queue_track',
          language: lang,
          confidence: 0.93,
          queueMode: 'end',
          queueTarget: 'personal',
          ...extracted,
        };
      }
    }
  }

  // 15. Explicit "otra canción / algo más / del mismo artista" instructions (MUST RUN BEFORE play_music title extraction!)
  // Handles Failure D: "Pon otra canción de Post Malone", "Reproduce algo más de Post Malone",
  // "Cámbiame a otra de Post Malone", "Pon otra del mismo artista", "Quiero escuchar otra canción suya"
  const sameArtistOtherMatch =
    /^(?:ponme|pon|reproduce|toca|cambiame a|cambia a|quiero escuchar|escuchar|play|put on|switch to)?\s*(?:otra(?:\s+cancion|\s+pista|\s+tema)?|una(?:\s+cancion)?\s+(?:diferente|distinta|nueva)|algo\s+mas|another(?:\s+song|\s+track|\s+one)?|something\s+else)\s+(?:suya|suyo|de\s+el|de\s+ella|del\s+mismo\s+(?:artista|cantante|grupo|autor)|de\s+(?:este|ese)\s+(?:artista|cantante)|by\s+the\s+same\s+artist|by\s+them|from\s+them)$/.test(
      norm
    );
  if (sameArtistOtherMatch) {
    return {
      action: 'play_music',
      language: lang,
      confidence: 0.97,
      itemType: 'artist',
      source: 'any',
      referenceLastArtist: true,
      excludeCurrentTrack: true,
      selectionStrategy: 'artist_other',
    };
  }

  const anotherByArtistMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|toca|c[aá]mbiame\s+a|cambia\s+a|quiero\s+escuchar|escucha(?:r)?|play|put\s+on|switch\s+to)?\s*(?:otra(?:\s+(?:canci[oó]n|pista|tema))?|una\s+(?:canci[oó]n|pista|tema)\s+(?:diferente|distinta|nueva)|algo\s+m[aá]s|m[aá]s\s+m[uú]sica|another(?:\s+(?:song|track|one))?|something\s+else|a\s+different\s+(?:song|track))\s+(?:de|del|by|from)\s+(.+)$/i
  );
  if (anotherByArtistMatch?.[1]) {
    let rawArtist = cleanDisplayTarget(anotherByArtistMatch[1]);
    rawArtist = cleanDisplayTarget(
      rawArtist.replace(/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i, '')
    );
    const artistNormalized = normalizeMusicText(rawArtist);
    if (
      artistNormalized &&
      !/^(el|la|ellos|them|algo|something)$/i.test(normalizeUtterance(artistNormalized))
    ) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.97,
        query: artistNormalized,
        artistQuery: artistNormalized,
        itemType: 'artist',
        source: 'any',
        excludeCurrentTrack: true,
        selectionStrategy: 'artist_other',
      };
    }
  }

  // Generic "Pon otra canción" without artist
  if (
    /^(?:ponme|pon|reproduce|toca|cambiame a|quiero escuchar|play|put on)?\s*(?:otra cancion|otra pista|otro tema|otra|una diferente|una distinta|algo diferente|another song|another track|another one|something else)$/.test(
      norm
    )
  ) {
    return {
      action: 'play_music',
      language: lang,
      confidence: 0.94,
      excludeCurrentTrack: true,
      selectionStrategy: 'another',
    };
  }

  // 16. Explicit search commands: "Busca Starboy", "Search Starboy", "Busca y pon Starboy"
  const searchAndPlayMatch = trimmed.match(
    /^(?:busca y pon|busca y reproduce|search and play|find and play)\s+(.+)$/i
  );
  if (searchAndPlayMatch?.[1]) {
    const extracted = extractSongAndArtist(searchAndPlayMatch[1]);
    if (extracted.query) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.94,
        itemType: 'any',
        source: 'any',
        ...extracted,
      };
    }
  }

  const searchMatch = trimmed.match(
    /^(?:busca|buscar|encuentra|search(?:\s+for)?|find)\s+(.+)$/i
  );
  if (searchMatch?.[1]) {
    const rawTarget = cleanDisplayTarget(searchMatch[1]);
    const targetNorm = normalizeUtterance(rawTarget);
    if (
      targetNorm &&
      !/^(algo|something|musica|music|canciones|songs)$/.test(targetNorm) &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(targetNorm)
    ) {
      const normalized = normalizeMusicText(rawTarget);
      return {
        action: 'navigate',
        language: lang,
        confidence: 0.93,
        view: 'search',
        query: normalized || rawTarget,
      };
    }
  }

  // 17. Artist music requests: "Pon música de The Weeknd", "Pon algo de Lil Skies"
  const artistMusicMatch = trimmed.match(
    /^(?:(?:ponme|pon|reproduce|toca|escuchar|quiero escuchar|play|put on)\s+)?(?:m[uú]sica|canciones|temas|algo|lo mejor|music|songs|tracks|something)\s+(?:de|del|by|from)\s+(.+)$/i
  );
  if (artistMusicMatch?.[1]) {
    let rawArtist = cleanDisplayTarget(artistMusicMatch[1]);
    let shuffleFlag = false;
    if (/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i.test(rawArtist)) {
      shuffleFlag = true;
      rawArtist = cleanDisplayTarget(
        rawArtist.replace(
          /\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i,
          ''
        )
      );
    }
    const artistNormalized = normalizeMusicText(rawArtist);
    const artistNormCheck = normalizeUtterance(artistNormalized);
    if (
      artistNormalized &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(artistNormCheck) &&
      !BARE_APP_COMMAND_GUARD_PATTERN.test(artistNormCheck) &&
      !/^(algo|something|lo que sea|cualquiera|este|ese|este ano|este mes)$/i.test(
        artistNormCheck
      )
    ) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.95,
        query: artistNormalized,
        artistQuery: artistNormalized,
        itemType: 'artist',
        source: 'any',
        ...(shuffleFlag ? { shuffle: true } : {}),
      };
    }
  }

  // 18. Explicit "pon/reproduce/toca/play <target>" (track, artist, album, local)
  const playMatch = trimmed.match(
    /^(?:ponme|pon|ponte|reproduce|toca|escuchar|escucha|quiero escuchar|play|put on|listen to)\s+(.+)$/i
  );
  if (playMatch?.[1]) {
    let rawTarget = cleanDisplayTarget(playMatch[1]);
    let shuffleFlag = false;
    let sourceHint: 'any' | 'spotify' | 'local' = 'any';
    let itemTypeHint: 'track' | 'artist' | 'album' | 'playlist' | 'any' = 'any';

    if (/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i.test(rawTarget)) {
      shuffleFlag = true;
      rawTarget = cleanDisplayTarget(
        rawTarget.replace(
          /\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i,
          ''
        )
      );
    }

    if (
      /\s+(?:local|en archivos locales|de mis archivos|from local files|local file)$/i.test(
        rawTarget
      )
    ) {
      sourceHint = 'local';
      rawTarget = cleanDisplayTarget(
        rawTarget.replace(
          /\s+(?:local|en archivos locales|de mis archivos|from local files|local file)$/i,
          ''
        )
      );
    }

    const albumPrefix = rawTarget.match(
      /^(?:el\s+|the\s+)?(?:[aá]lbum|disco)\s+(.+)$/i
    );
    if (albumPrefix?.[1]) {
      itemTypeHint = 'album';
      rawTarget = cleanDisplayTarget(albumPrefix[1]);
    } else {
      const artistPrefix = rawTarget.match(
        /^(?:al?\s+|el\s+|the\s+)?(?:artista|artist)\s+(.+)$/i
      );
      if (artistPrefix?.[1]) {
        itemTypeHint = 'artist';
        rawTarget = cleanDisplayTarget(artistPrefix[1]);
      } else {
        const songPrefix = rawTarget.match(
          /^(?:la\s+|el\s+|the\s+)?(?:canci[oó]n|song|track|tema)\s+(.+)$/i
        );
        if (songPrefix?.[1]) {
          itemTypeHint = 'track';
          rawTarget = cleanDisplayTarget(songPrefix[1]);
        }
      }
    }

    const targetNorm = normalizeUtterance(rawTarget);
    if (
      targetNorm &&
      !/^(musica|music|algo|something|una cancion|a song|esa cancion|esta cancion|aquella cancion|that song|this song|anything|lo que sea|whatever|playlist|mi playlist|esa|eso|esto|it|this|that)$/.test(
        targetNorm
      ) &&
      !BARE_APP_COMMAND_GUARD_PATTERN.test(targetNorm) &&
      !COMPLEX_NL_CLAUSE_PATTERN.test(targetNorm)
    ) {
      const extracted = extractSongAndArtist(rawTarget);
      if (extracted.query) {
        return {
          action: 'play_music',
          language: lang,
          confidence: 0.92,
          itemType: itemTypeHint,
          source: sourceHint,
          ...(shuffleFlag ? { shuffle: true } : {}),
          ...extracted,
        };
      }
    }
  }

  // 19. Explicit vague music request -> clarify cleanly without needing AI
  if (
    /^(pon algo|reproduce algo|pon musica|ponme musica|pon esa cancion|reproduce esa cancion|play something|play music|play that song|play this song|algo|something)$/.test(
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

  // 20. Guard against misinterpreting short unmatched app commands as music titles
  if (
    BARE_APP_COMMAND_GUARD_PATTERN.test(norm) &&
    !COMPLEX_NL_CLAUSE_PATTERN.test(norm)
  ) {
    return {
      action: 'clarify',
      language: lang,
      confidence: 0.85,
      replyText:
        lang === 'es'
          ? 'Parece un comando de la app, pero no estoy seguro de qué vista o ajuste quieres abrir. ¿Replay, favoritos, playlists, salas o repetición?'
          : 'That sounds like an app command, but I am not sure which view or control you want. Replay, favorites, playlists, rooms, or repeat?',
    };
  }

  // 21. Bare song title or song-and-artist query (e.g. "Starboy Theweeknd", "Saints of jealousy little skies", "Forever")
  if (isLikelyBareMusicQuery(trimmed, norm)) {
    const extracted = extractSongAndArtist(trimmed);
    if (extracted.query) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.87,
        itemType: 'any',
        source: 'any',
        ...extracted,
      };
    }
  }

  return null;
}
