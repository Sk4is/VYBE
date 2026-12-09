import type {
  AppLanguage,
  LayoutPresetId,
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
  { pattern: /\bpost\s*malone\b/gi, canonical: 'Post Malone' },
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
      const idx = normalizedQuery.toLowerCase().lastIndexOf(entry.canonical.toLowerCase());
      if (idx > 0) {
        const left = cleanDisplayTarget(normalizedQuery.slice(0, idx).replace(/[-–—]+$/, ''));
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
      const idx = normalizedQuery.toLowerCase().indexOf(entry.canonical.toLowerCase());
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
  // Use the last explicit separator so titles like "Canción de Amor de Artist" stay intact,
  // and guard against splitting Spanish article phrases like "de la" / "de los" / "de las"
  // when they appear inside a song title unless the right side is a recognized artist.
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

  // 3. Bare joined or unpunctuated "Starboy Theweeknd" / "Starboy The Weeknd"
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
      /\b(pon|ponme|reproduce|toca|pausa|para|continua|sigue|reanuda|siguiente|anterior|reinicia|sube|baja|volumen|silencia|abre|cambia|activa|desactiva|crea|agrega|anade|guarda|quita|busca|favoritos|aleatorio|repetir|salas|letras|cine|escuchando|cual|cancion|artista|musica|biblioteca|mi|una|esta|ahora|el|la|los|las|de)\b/g
    ) || []
  ).length;
  const enScore = (
    norm.match(
      /\b(play|pause|stop|resume|continue|next|skip|previous|restart|volume|mute|unmute|open|switch|enable|disable|activate|turn|create|add|save|remove|search|find|favorite|favorites|like|shuffle|repeat|rooms|lyrics|cinema|library|playing|what|song|track|artist|music|my|this|by|on|to)\b/g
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
      /^(1|uno|una|primera|primero|la primera|el primero|first|one|the first|option 1|opcion 1)$/,
  },
  {
    index: 1,
    pattern:
      /^(2|dos|segunda|segundo|la segunda|el segundo|second|two|the second|option 2|opcion 2)$/,
  },
  {
    index: 2,
    pattern:
      /^(3|tres|tercera|tercero|la tercera|el tercero|third|three|the third|option 3|opcion 3)$/,
  },
  {
    index: 3,
    pattern:
      /^(4|cuatro|cuarta|cuarto|la cuarta|el cuarto|fourth|four|the fourth|option 4|opcion 4)$/,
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
]);

const COMPLEX_NL_CLAUSE_PATTERN =
  /\b(playlist|lista|for driving|for studying|for working|for sleeping|for running|for workout|para conducir|para manejar|para estudiar|para trabajar|para dormir|para entrenar|deberia|similar to|parecido a|parecidas a|something like|algo como|algo para|vibe|mood|feel like|me siento|because|porque)\b/i;

function isLikelyBareMusicQuery(trimmed: string, norm: string): boolean {
  if (!norm || norm.length < 2 || trimmed.length > 90) return false;
  if (!/[a-z0-9]{2,}/.test(norm)) return false;

  const words = norm.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 7) return false;

  if (NON_BARE_QUERY_HEAD_WORDS.has(words[0])) return false;
  if (COMPLEX_NL_CLAUSE_PATTERN.test(norm)) return false;
  if (/[?¿]/.test(trimmed)) return false;

  return true;
}

/**
 * Reliable, bilingual (Spanish + English) deterministic command parser for VYBO.
 * Runs cleanly on both server and client without requiring an external AI model
 * for music searches, playback controls, visual modes, navigation, or common requests.
 * Leaves genuine multi-clause / creative natural-language requests (`null`) to optional Gemini NLU.
 */
export function tryDeterministicParse(
  utteranceRaw: string,
  language: VyboLanguage,
  pendingClarification?: VyboPendingClarification | null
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

  // 1. Clarification numeric/ordinal or option-label replies when clarification is open
  if (pendingClarification && pendingClarification.options.length > 0) {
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

    if (norm.length >= 3) {
      const matchedOptIdx = pendingClarification.options.findIndex((opt) => {
        const labelNorm = normalizeUtterance(opt.label);
        const comboNorm = normalizeUtterance(
          `${opt.label} ${opt.subtitle || ''}`
        );
        return (
          labelNorm === norm ||
          comboNorm === norm ||
          (norm.length >= 4 && labelNorm.includes(norm))
        );
      });
      if (matchedOptIdx >= 0) {
        return {
          action: 'clarify',
          language: lang,
          confidence: 0.95,
          clarificationChoiceIndex: matchedOptIdx,
        };
      }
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
          ? 'Pídeme una canción, artista, control de reproducción, modo visual o vista de VYBE.'
          : 'Ask me to play a song or artist, control playback, switch visual modes, or open a VYBE view.',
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
    /^(?:adelanta|avanza|skip forward|forward|seek forward|retrocede|atrasa|rewind|back)\s+(\d{1,3})\s*(?:s|seg|segundos|sec|secs|seconds)?$/
  );
  if (seekRelMatch) {
    const secs = Math.max(1, Math.min(600, Number(seekRelMatch[1])));
    const isBack = /^(retrocede|atrasa|rewind|back)/.test(norm);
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

  // 6. Shuffle & Repeat
  if (
    /^(activa aleatorio|activa el modo aleatorio|modo aleatorio|pon aleatorio|pon en aleatorio|shuffle|shuffle on|turn on shuffle|enable shuffle)$/.test(
      norm
    )
  ) {
    return {
      action: 'toggle_shuffle',
      language: lang,
      confidence: 0.96,
      shuffleEnabled:
        norm === 'shuffle' ? undefined : true,
    };
  }

  if (
    /^(desactiva aleatorio|desactiva el modo aleatorio|quita aleatorio|shuffle off|turn off shuffle|disable shuffle)$/.test(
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
    /^(repite esta cancion|repetir esta cancion|repetir una|repeat one|repeat this song|loop this song|loop track)$/.test(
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
    /^(repetir todo|repite todo|repetir cola|repeat all|loop all|loop playlist|loop queue)$/.test(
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
    /^(desactiva repetir|quita repetir|no repetir|repeat off|turn off repeat|disable repeat)$/.test(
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

  // 7. Favorite current track
  if (
    /^(?:me gusta|me gusta esta cancion|dale like|da like|agrega|anade|pon|guarda)(?:\s+esta\s+cancion)?\s+(?:a|en)\s+(?:mis\s+)?favoritos$/.test(
      norm
    ) ||
    /^(me gusta|me gusta esta cancion|dale like|like|like this song|favorite|favorite this song|add to favorites|add this song to favorites|save to favorites|save this song to favorites)$/.test(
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
    /^(quita|elimina|saca)(?: esta cancion)? de (?:mis )?favoritos$/.test(norm) ||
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
    /^(que esta sonando|que suena|que cancion es|que cancion es esta|cual es esta cancion|como se llama esta cancion|what is playing|whats playing|what song is playing|what song is this|current song)$/.test(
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
  if (
    /^(modo cine|pon modo cine|pon el modo cine|activa modo cine|activa el modo cine|entra en modo cine|entra a modo cine|cinema|cinema mode|enable cinema mode|activate cinema mode|enter cinema mode|turn on cinema mode|switch to cinema)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.98,
      visualMode: 'cinema',
    };
  }

  if (
    /^(canvas y letras|canvas mas letras|modo canvas|pon canvas y letras|activa canvas y letras|canvas lyrics|canvas and lyrics|switch to canvas|canvas mode)$/.test(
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
    /^(solo letras|solo las letras|pon solo letras|pon solo las letras|activa solo letras|activa solo las letras|modo letras|modo solo letras|lyrics only|only lyrics|show lyrics only|show only lyrics|enable lyrics only|switch to lyrics)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.98,
      visualMode: 'lyrics-only',
    };
  }

  if (
    /^(modo normal|vista normal|salir de cine|sal de cine|desactiva modo cine|normal mode|exit cinema|turn off cinema)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.97,
      visualMode: 'normal',
    };
  }

  if (
    /^(abre la cola|abre cola|ver cola|ver la cola|muestra la cola|open queue|open the queue|show queue|show the queue)$/.test(
      norm
    )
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
    /^(muestra las letras|enseña las letras|ensena las letras|activa las letras|show lyrics|enable lyrics)$/.test(
      norm
    )
  ) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.95,
      showLyrics: true,
    };
  }

  if (/^(oculta las letras|esconde las letras|hide lyrics|disable lyrics)$/.test(norm)) {
    return {
      action: 'set_visual_mode',
      language: lang,
      confidence: 0.95,
      showLyrics: false,
    };
  }

  if (
    /\b(diseno|layout|preset|escenario|stage|estilo|theme)\b/.test(norm)
  ) {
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

  // 10. Direct view navigation
  if (
    /^(abre|ve a|ir a|muestrame|muestra|open|go to|show)?\s*(?:mi\s+)?replay(?:\s+de\s+(hoy|esta semana|este mes|este ano|todo))?$/.test(
      norm
    ) &&
    !/^(que|cual|cuanto|how|what)\b/.test(norm)
  ) {
    const replayRange = /\b(hoy|today)\b/.test(norm)
      ? 'today'
      : /\b(semana|7d|week)\b/.test(norm)
        ? '7d'
        : /\b(mes|30d|month)\b/.test(norm)
          ? '30d'
          : /\b(ano|year)\b/.test(norm)
            ? 'year'
            : /\b(todo|siempre|all)\b/.test(norm)
              ? 'all'
              : undefined;
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'replay',
      ...(replayRange ? { replayRange } : {}),
    };
  }

  if (
    /^(abre|ve a|ir a|muestra|open|go to|show)?\s*(?:las\s+)?(salas|salas de escucha|rooms|listening rooms)$/.test(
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
    /^(abre|ve a|ir a|muestra|open|go to|show)?\s*(?:la |mi |the |my )?(biblioteca|library)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.98,
      view: 'library',
    };
  }

  if (
    /^(abre|ve a|ir a|open|go to|show)?\s*(?:mis\s+|my\s+)?(favoritos|favorites|canciones favoritas|liked songs)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
      libraryTab: 'favorites',
    };
  }

  if (
    /^(abre|ve a|ir a|open|go to|show)?\s*(?:mis\s+|my\s+)?(playlists|listas|listas de reproduccion)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
      libraryTab: 'playlists',
    };
  }

  if (
    /^(abre|ve a|ir a|open|go to|show)?\s*(?:mi\s+|my\s+)?(historial|history|recientes|recently played)$/.test(
      norm
    )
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
    /^(abre|ve a|ir a|open|go to|show)?\s*(?:los\s+|mis\s+|my\s+)?(archivos locales|musica local|local files|local music)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.97,
      view: 'library',
      libraryTab: 'local',
    };
  }

  if (
    /^(abre|ve a|ir a|open|go to|show)?\s*(?:los\s+|la\s+)?(ajustes|configuracion|preferencias|settings|preferences)$/.test(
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

  if (
    /^(abre|ve al|ve a|ir al|ir a|open|go to|go)?\s*(inicio|home|escenario|stage)$/.test(
      norm
    )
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
    /^(abre|ve a|ir a|open|go to|show)?\s*(para ti|descubrir|discover|for you)$/.test(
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
    /^(abre|ve a|ir a|open|go to|show)\s+(?:el\s+|la\s+)?(buscador|buscar|busqueda|search)$/.test(
      norm
    )
  ) {
    return {
      action: 'navigate',
      language: lang,
      confidence: 0.96,
      view: 'search',
    };
  }

  // 11. Explicit queue track commands
  const queueNextMatch = trimmed.match(
    /^(?:pon(?:me)?\s+(?:despu[eé]s|a continuaci[oó]n)|play\s+next)\s+(.+)$/i
  );
  if (queueNextMatch?.[1]) {
    const extracted = extractSongAndArtist(queueNextMatch[1]);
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

  const queueEndMatch = trimmed.match(
    /^(?:agrega|a[nñ]ade|pon|add)\s+(.+?)\s+(?:a la cola|en la cola|to queue|to the queue)$/i
  );
  if (queueEndMatch?.[1]) {
    const extracted = extractSongAndArtist(queueEndMatch[1]);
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

  // 12. Explicit search commands: "Busca Starboy", "Search Starboy", "Find The Weeknd"
  // Also supports "Busca y pon Starboy" as play_music.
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

  // 13. Artist music requests: "Pon música de The Weeknd", "Play music by The Weeknd", "Canciones de Bad Bunny"
  const artistMusicMatch = trimmed.match(
    /^(?:(?:ponme|pon|reproduce|toca|escuchar|quiero escuchar|play|put on)\s+)?(?:m[uú]sica|canciones|temas|lo mejor|music|songs|tracks)\s+(?:de|del|by|from)\s+(.+)$/i
  );
  if (artistMusicMatch?.[1]) {
    let rawArtist = cleanDisplayTarget(artistMusicMatch[1]);
    let shuffleFlag = false;
    if (/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i.test(rawArtist)) {
      shuffleFlag = true;
      rawArtist = cleanDisplayTarget(
        rawArtist.replace(/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i, '')
      );
    }
    const artistNormalized = normalizeMusicText(rawArtist);
    if (
      artistNormalized &&
      !/^(algo|something|lo que sea|cualquiera)$/i.test(normalizeUtterance(artistNormalized))
    ) {
      return {
        action: 'play_music',
        language: lang,
        confidence: 0.94,
        query: artistNormalized,
        artistQuery: artistNormalized,
        itemType: 'artist',
        source: 'any',
        ...(shuffleFlag ? { shuffle: true } : {}),
      };
    }
  }

  // 14. Explicit playlist open/play & simple named creation
  const explicitPlaylistPlayMatch = trimmed.match(
    /^(?:ponme|pon|reproduce|play)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:playlist|lista(?:\s+de\s+reproducci[oó]n)?)\s+(.+)$/i
  );
  if (explicitPlaylistPlayMatch?.[1]) {
    let plTarget = cleanDisplayTarget(explicitPlaylistPlayMatch[1]);
    let shuffleFlag = false;
    if (/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i.test(plTarget)) {
      shuffleFlag = true;
      plTarget = cleanDisplayTarget(
        plTarget.replace(/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i, '')
      );
    }
    if (plTarget && !COMPLEX_NL_CLAUSE_PATTERN.test(plTarget)) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.92,
        playlistAction: 'play',
        playlistName: plTarget,
        ...(shuffleFlag ? { shuffle: true } : {}),
      };
    }
  }

  const explicitPlaylistOpenMatch = trimmed.match(
    /^(?:abre|open|show|ve a)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:playlist|lista)\s+(.+)$/i
  );
  if (explicitPlaylistOpenMatch?.[1]) {
    const plTarget = cleanDisplayTarget(explicitPlaylistOpenMatch[1]);
    if (plTarget) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.93,
        playlistAction: 'open',
        playlistName: plTarget,
      };
    }
  }

  const explicitCreatePlaylistMatch = trimmed.match(
    /^(?:crea|crear|create)\s+(?:una\s+|a\s+)?(?:playlist|lista)\s+(?:llamada|called|named)\s+(.+)$/i
  );
  if (explicitCreatePlaylistMatch?.[1]) {
    const plName = cleanDisplayTarget(explicitCreatePlaylistMatch[1]);
    if (plName) {
      return {
        action: 'playlist_action',
        language: lang,
        confidence: 0.93,
        playlistAction: 'create',
        playlistName: plName,
      };
    }
  }

  // 15. Explicit "pon/reproduce/toca/play <target>" (track, artist, album, local)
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
        rawTarget.replace(/\s+(?:en aleatorio|aleatorio|on shuffle|shuffled)$/i, '')
      );
    }

    if (/\s+(?:local|en archivos locales|de mis archivos|from local files|local file)$/i.test(rawTarget)) {
      sourceHint = 'local';
      rawTarget = cleanDisplayTarget(
        rawTarget.replace(/\s+(?:local|en archivos locales|de mis archivos|from local files|local file)$/i, '')
      );
    }

    const albumPrefix = rawTarget.match(/^(?:el\s+|the\s+)?(?:[aá]lbum|disco)\s+(.+)$/i);
    if (albumPrefix?.[1]) {
      itemTypeHint = 'album';
      rawTarget = cleanDisplayTarget(albumPrefix[1]);
    } else {
      const artistPrefix = rawTarget.match(/^(?:al?\s+|el\s+|the\s+)?(?:artista|artist)\s+(.+)$/i);
      if (artistPrefix?.[1]) {
        itemTypeHint = 'artist';
        rawTarget = cleanDisplayTarget(artistPrefix[1]);
      } else {
        const songPrefix = rawTarget.match(/^(?:la\s+|the\s+)?(?:canci[oó]n|song|track|tema)\s+(.+)$/i);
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

  // 16. Explicit vague music request -> clarify cleanly without needing AI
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

  // 17. Direct bare Replay queries
  if (
    /\b(mi artista (?:mas escuchado|favorito|top)|my top artist|artista #?1)\b/.test(norm)
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.93,
      replayFocus: 'top_artist',
      replayRange: /\b(semana|week)\b/.test(norm) ? '7d' : '30d',
    };
  }
  if (
    /\b(mi cancion (?:mas escuchada|top)|my top song|my top track|cancion #?1)\b/.test(norm)
  ) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.93,
      replayFocus: 'top_track',
      replayRange: /\b(semana|week)\b/.test(norm) ? '7d' : '30d',
    };
  }
  if (/\b(mi racha|my streak|dias seguidos)\b/.test(norm)) {
    return {
      action: 'replay_query',
      language: lang,
      confidence: 0.93,
      replayFocus: 'streak',
      replayRange: '30d',
    };
  }

  // 18. Bare song title or song-and-artist query (e.g. "Starboy Theweeknd", "Starboy de The Weeknd", "Midnight Circuit")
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
