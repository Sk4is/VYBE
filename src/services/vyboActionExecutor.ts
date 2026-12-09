import {
  AppLanguage,
  AppView,
  LayoutPresetId,
  LibraryTabId,
  Playlist,
  RepeatMode,
  ReplayRange,
  ReplaySummaryResponse,
  SpotifyAlbumSummary,
  SpotifyArtistSummary,
  SpotifyStatusInfo,
  Track,
  VisualMode,
  VybeRoomState,
  VybeSettings,
  VyboClarificationOption,
  VyboExecutionResult,
  VyboPendingClarification,
  VyboStructuredIntent,
} from '../types/music';
import { normalizeCompareKey } from './musicSearchService';
import {
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  fetchSpotifyPlaylist,
  searchSpotifyCatalog,
  SpotifyServiceError,
} from './spotifyProvider';

export interface VyboActionContext {
  language: AppLanguage;
  userAuthenticated: boolean;
  spotifyStatus: SpotifyStatusInfo | null;
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  getPlaybackTimingSnapshot: () => { currentTime: number; duration: number };
  queue: string[];
  manualQueue: Array<{ uid: string; trackId: string }>;
  shuffle: boolean;
  repeat: RepeatMode;
  isMuted: boolean;
  settings: VybeSettings;
  activeView: AppView;
  activeRoomId: string | null;
  playlists: Playlist[];
  localAudioTracks: Track[];
  isFavoriteTrack: (trackId: string) => boolean;
  togglePlay: () => void;
  playTrack: (
    trackId: string,
    newQueue?: string[],
    trackObj?: Track,
    explicitQueueIndex?: number,
    contextLabel?: string | null
  ) => void;
  playTrackList: (
    tracks: Track[],
    startIndex?: number,
    shuffleOrder?: boolean,
    contextLabel?: string | null
  ) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  playNext: (trackId: string, trackObj?: Track) => Promise<{ ok: boolean; message?: string }>;
  addToQueue: (trackId: string, trackObj?: Track) => Promise<{ ok: boolean; message?: string }>;
  toggleFavoriteTrack: (trackId: string, trackObj?: Track) => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrack?: Track | string
  ) => Playlist;
  addTrackToPlaylist: (playlistId: string, trackId: string, trackObj?: Track) => void;
  navigateTo: (
    view: AppView,
    params?: {
      albumId?: string;
      artistId?: string;
      artistName?: string;
      playlistId?: string;
      libraryTab?: LibraryTabId;
    }
  ) => void;
  setHomeSurfaceMode: (mode: 'stage' | 'feed') => void;
  setSearchQuery: (q: string) => void;
  setVisualMode: (mode: VisualMode) => void;
  setLayoutPreset: (preset: LayoutPresetId) => void;
  setIsQueueOpen: (open: boolean) => void;
  updateSettings: (patch: Partial<VybeSettings>) => void;
  setActiveRoomId: (roomId: string | null) => void;
  setRequestedReplayRange: (range: ReplayRange | null) => void;
  awaitPlaybackOutcome?: (
    expectedTrackId?: string,
    timeoutMs?: number
  ) => Promise<{ ok: boolean; error?: string | null }>;
}

function tx(lang: AppLanguage, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

function formatMusicProviderError(err: unknown, lang: AppLanguage): string {
  if (err instanceof SpotifyServiceError) {
    if (err.status === 401 || err.code === 'SPOTIFY_UNAUTHENTICATED') {
      return tx(
        lang,
        'Tu sesión de Spotify expiró o no está conectada. Reconecta Spotify en Ajustes.',
        'Your Spotify session expired or is disconnected. Reconnect Spotify in Settings.'
      );
    }
    if (err.status === 403 || err.code === 'SPOTIFY_INSUFFICIENT_SCOPE') {
      return tx(
        lang,
        'Faltan permisos de Spotify para esta acción. Reconecta Spotify en Ajustes.',
        'Additional Spotify permissions are needed. Reconnect Spotify in Settings.'
      );
    }
    if (err.status === 429 || err.code === 'SPOTIFY_RATE_LIMIT') {
      return tx(
        lang,
        'Spotify alcanzó el límite temporal de peticiones. Espera unos segundos e inténtalo de nuevo.',
        'Spotify reached a temporary rate limit. Wait a few seconds and try again.'
      );
    }
    if (err.status === 503 || err.code === 'SPOTIFY_NOT_CONFIGURED') {
      return tx(
        lang,
        'La integración con Spotify no está disponible o configurada en el servidor.',
        'Spotify integration is unavailable or unconfigured on the server.'
      );
    }
    return err.message;
  }
  if (err instanceof TypeError) {
    return tx(
      lang,
      'Sin conexión con el catálogo de música. Comprueba tu red e inténtalo otra vez.',
      'Network error reaching the music catalog. Check your connection and try again.'
    );
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  return tx(
    lang,
    'El proveedor de música no respondió correctamente.',
    'The music provider failed to respond.'
  );
}

async function confirmPlaybackStarted(
  ctx: VyboActionContext,
  lang: AppLanguage,
  expectedTrackId: string | undefined,
  successMessage: string
): Promise<VyboExecutionResult> {
  if (!ctx.awaitPlaybackOutcome) {
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: successMessage,
    };
  }
  const outcome = await ctx.awaitPlaybackOutcome(expectedTrackId, 5500);
  if (outcome.ok) {
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: successMessage,
    };
  }
  return {
    ok: false,
    expression: 'worried',
    autoClose: false,
    message:
      outcome.error ||
      tx(
        lang,
        'No se pudo iniciar la reproducción en este dispositivo.',
        'Playback could not be started on this device.'
      ),
  };
}

function getLocalTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function scoreStringMatch(needleRaw: string, candidateRaw: string): number {
  const needle = normalizeCompareKey(needleRaw);
  const cand = normalizeCompareKey(candidateRaw);
  if (!needle || !cand) return 0;
  if (cand === needle) return 1.0;
  if (cand.startsWith(needle)) return 0.9;
  if (cand.includes(needle)) return 0.78;
  const words = needle.split(' ').filter((w) => w.length > 1);
  if (words.length === 0) return 0;
  let hits = 0;
  for (const w of words) {
    if (cand.includes(w)) hits += 1;
  }
  return (hits / words.length) * 0.72;
}

function findMatchingLocalTracks(query: string, localTracks: Track[]): Track[] {
  const scored = localTracks
    .filter((t) => t.isPlayable !== false)
    .map((t) => {
      const titleScore = scoreStringMatch(query, t.title);
      const artistScore = scoreStringMatch(query, t.artistName);
      const combinedScore = scoreStringMatch(query, `${t.title} ${t.artistName}`);
      const score = Math.max(titleScore, artistScore * 0.92, combinedScore);
      return { track: t, score };
    })
    .filter((x) => x.score >= 0.45)
    .sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}

function findMatchingLocalPlaylists(
  query: string,
  playlists: Playlist[]
): Array<{ playlist: Playlist; score: number }> {
  return playlists
    .map((pl) => ({ playlist: pl, score: scoreStringMatch(query, pl.name) }))
    .filter((x) => x.score >= 0.48)
    .sort((a, b) => b.score - a.score);
}

function pickBestArtistMatch(
  query: string,
  artists: SpotifyArtistSummary[]
): { winner?: SpotifyArtistSummary; ambiguous?: SpotifyArtistSummary[] } {
  if (artists.length === 0) return {};
  const scored = artists
    .map((a) => ({ a, s: scoreStringMatch(query, a.name) }))
    .sort((x, y) => y.s - x.s);
  if (scored.length === 1 || scored[0].s >= 0.88) {
    return { winner: scored[0].a };
  }
  const close = scored.filter((x) => scored[0].s - x.s < 0.14).slice(0, 3);
  if (close.length > 1 && scored[0].s < 0.78) {
    return { ambiguous: close.map((c) => c.a) };
  }
  return { winner: scored[0].a };
}

function pickBestAlbumMatch(
  query: string,
  albums: SpotifyAlbumSummary[]
): { winner?: SpotifyAlbumSummary; ambiguous?: SpotifyAlbumSummary[] } {
  if (albums.length === 0) return {};
  const scored = albums
    .map((a) => ({
      a,
      s: Math.max(
        scoreStringMatch(query, a.title),
        scoreStringMatch(query, `${a.title} ${a.artistName}`)
      ),
    }))
    .sort((x, y) => y.s - x.s);
  if (scored.length === 1 || scored[0].s >= 0.86) {
    return { winner: scored[0].a };
  }
  const close = scored.filter((x) => scored[0].s - x.s < 0.14).slice(0, 3);
  if (close.length > 1 && scored[0].s < 0.76) {
    return { ambiguous: close.map((c) => c.a) };
  }
  return { winner: scored[0].a };
}

function pickBestTrackMatch(
  query: string,
  artistHint: string | undefined,
  candidates: Track[]
): { winner?: Track; ambiguous?: Track[] } {
  const playable = candidates.filter((t) => t.isPlayable !== false);
  if (playable.length === 0) return {};
  const scored = playable
    .map((t) => {
      const titleScore = scoreStringMatch(query, t.title);
      const comboScore = scoreStringMatch(query, `${t.title} ${t.artistName}`);
      const artistBoost = artistHint
        ? scoreStringMatch(artistHint, t.artistName) * 0.4
        : 0;
      return {
        t,
        s: Math.max(titleScore, comboScore) + artistBoost,
      };
    })
    .sort((a, b) => b.s - a.s);

  if (scored[0].s < 0.36) return {};
  if (scored.length === 1 || scored[0].s >= 0.88) {
    return { winner: scored[0].t };
  }

  // Detect genuine ambiguity: short generic 1-word query with multiple distinct close hits
  const wordCount = normalizeCompareKey(query).split(' ').filter(Boolean).length;
  const distinctClose = scored
    .filter((x) => scored[0].s - x.s < 0.12)
    .slice(0, 3);
  if (
    !artistHint &&
    wordCount <= 2 &&
    distinctClose.length > 1 &&
    scored[0].s < 0.8 &&
    (distinctClose[0].t.title.toLowerCase() !==
      distinctClose[1].t.title.toLowerCase() ||
      distinctClose[0].t.artistName.toLowerCase() !==
        distinctClose[1].t.artistName.toLowerCase())
  ) {
    return { ambiguous: distinctClose.map((d) => d.t) };
  }
  return { winner: scored[0].t };
}

async function resolvePlaylistAndPlay(
  option: VyboClarificationOption,
  ctx: VyboActionContext,
  lang: AppLanguage,
  shuffle?: boolean
): Promise<VyboExecutionResult> {
  const payload = option.payload || {};
  if (payload.playlistId) {
    if (payload.isSpotifyPlaylist) {
      let detail;
      try {
        detail = await fetchSpotifyPlaylist(payload.playlistId);
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const playable = detail.tracks.filter((t) => t.isPlayable !== false);
      if (playable.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `La playlist "${detail.title}" no tiene canciones reproducibles.`,
            `Playlist "${detail.title}" has no playable tracks.`
          ),
        };
      }
      ctx.playTrackList(playable, 0, Boolean(shuffle), detail.title);
      return confirmPlaybackStarted(
        ctx,
        lang,
        playable[0].id,
        tx(
          lang,
          `Reproduciendo playlist ${detail.title}.`,
          `Playing playlist ${detail.title}.`
        )
      );
    }
    const localPl = ctx.playlists.find((p) => p.id === payload.playlistId);
    if (!localPl || localPl.trackIds.length === 0) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'Esa playlist está vacía o no está disponible.',
          'That playlist is empty or unavailable.'
        ),
      };
    }
    if (shuffle && !ctx.shuffle) {
      ctx.toggleShuffle();
    }
    ctx.playPlaylist(localPl.id, 0);
    return confirmPlaybackStarted(
      ctx,
      lang,
      localPl.trackIds[0],
      tx(
        lang,
        `Reproduciendo ${localPl.name}.`,
        `Playing ${localPl.name}.`
      )
    );
  }
  return {
    ok: false,
    expression: 'worried',
    autoClose: false,
    message: tx(lang, 'No pude abrir esa playlist.', 'Could not open that playlist.'),
  };
}

export async function executeVyboIntent(
  intent: VyboStructuredIntent,
  ctx: VyboActionContext,
  pendingClarification?: VyboPendingClarification | null
): Promise<VyboExecutionResult> {
  const lang: AppLanguage = intent.language || ctx.language || 'es';
  const spConnected = Boolean(ctx.spotifyStatus?.authenticated);

  // 1. Clarification handling (both prompting and selecting an option)
  if (intent.action === 'clarify') {
    if (
      typeof intent.clarificationChoiceIndex === 'number' &&
      pendingClarification &&
      pendingClarification.options[intent.clarificationChoiceIndex]
    ) {
      const chosen =
        pendingClarification.options[intent.clarificationChoiceIndex];
      if (chosen.itemType === 'playlist') {
        return resolvePlaylistAndPlay(chosen, ctx, lang, intent.shuffle);
      }
      if (chosen.payload?.track) {
        const tr = chosen.payload.track;
        ctx.playTrack(tr.id, undefined, tr);
        return confirmPlaybackStarted(
          ctx,
          lang,
          tr.id,
          tx(
            lang,
            `Reproduciendo ${tr.title} de ${tr.artistName}.`,
            `Playing ${tr.title} by ${tr.artistName}.`
          )
        );
      }
      if (chosen.payload?.artistId || chosen.payload?.artistName) {
        let profile;
        try {
          profile = await fetchSpotifyArtistProfile({
            id: chosen.payload.artistId,
            name: chosen.payload.artistName,
          });
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
        const playable = profile.popularTracks.filter((t) => t.isPlayable !== false);
        if (playable.length === 0) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              `No encontré canciones reproducibles de ${profile.name}.`,
              `No playable tracks found for ${profile.name}.`
            ),
          };
        }
        ctx.playTrackList(playable, 0, Boolean(intent.shuffle), profile.name);
        return confirmPlaybackStarted(
          ctx,
          lang,
          playable[0].id,
          tx(
            lang,
            `Reproduciendo lo mejor de ${profile.name}.`,
            `Playing top tracks by ${profile.name}.`
          )
        );
      }
      if (chosen.payload?.albumId) {
        let album;
        try {
          album = await fetchSpotifyAlbum(chosen.payload.albumId);
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
        const playable = album.tracks.filter((t) => t.isPlayable !== false);
        if (playable.length === 0) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              `El álbum ${album.title} no tiene pistas reproducibles.`,
              `Album ${album.title} has no playable tracks.`
            ),
          };
        }
        ctx.playTrackList(playable, 0, Boolean(intent.shuffle), album.title);
        return confirmPlaybackStarted(
          ctx,
          lang,
          playable[0].id,
          tx(
            lang,
            `Reproduciendo ${album.title}.`,
            `Playing ${album.title}.`
          )
        );
      }
    }

    return {
      ok: false,
      expression: 'confused',
      autoClose: false,
      pendingClarification: pendingClarification || null,
      message:
        intent.replyText ||
        tx(
          lang,
          '¿Puedes darme un poco más de detalle sobre qué quieres escuchar?',
          'Could you share a bit more detail about what you want to play?'
        ),
    };
  }

  if (intent.action === 'not_understood') {
    return {
      ok: false,
      expression: 'confused',
      autoClose: false,
      pendingClarification: pendingClarification || null,
      message:
        intent.replyText ||
        tx(
          lang,
          'No logré entender esa petición. ¿Puedes repetirla de otra forma?',
          'I did not quite catch that. Could you rephrase it?'
        ),
    };
  }

  if (intent.action === 'unsupported') {
    return {
      ok: false,
      expression: 'worried',
      autoClose: false,
      message:
        intent.replyText ||
        tx(
          lang,
          'Puedo controlar música, playlists, colas, Replay, salas y modos visuales en VYBE, pero no esa función.',
          'I can control music, playlists, queues, Replay, rooms, and visual modes in VYBE, though not that task.'
        ),
    };
  }

  // 2. Answer Now Playing
  if (intent.action === 'answer_now_playing') {
    if (!ctx.currentTrack) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'No hay ninguna canción en reproducción ahora mismo.',
          'Nothing is playing right now.'
        ),
      };
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: tx(
        lang,
        `Suena "${ctx.currentTrack.title}" de ${ctx.currentTrack.artistName}.`,
        `Now playing "${ctx.currentTrack.title}" by ${ctx.currentTrack.artistName}.`
      ),
    };
  }

  // 3. Playback Control
  if (intent.action === 'playback_control') {
    const cmd = intent.playbackCommand || 'toggle';
    const hasAnyQueue =
      Boolean(ctx.currentTrack) ||
      ctx.queue.length > 0 ||
      ctx.manualQueue.length > 0;

    if (!hasAnyQueue) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'No hay canciones cargadas en el reproductor.',
          'There are no tracks loaded in the player yet.'
        ),
      };
    }

    if (cmd === 'pause') {
      if (ctx.isPlaying) ctx.togglePlay();
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Reproducción en pausa.', 'Playback paused.'),
      };
    }
    if (cmd === 'resume') {
      if (!ctx.isPlaying) {
        ctx.togglePlay();
        return confirmPlaybackStarted(
          ctx,
          lang,
          ctx.currentTrack?.id,
          tx(lang, 'Reproducción reanudada.', 'Resuming playback.')
        );
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Reproducción reanudada.', 'Resuming playback.'),
      };
    }
    if (cmd === 'toggle') {
      const nextStatePlaying = !ctx.isPlaying;
      ctx.togglePlay();
      if (nextStatePlaying) {
        return confirmPlaybackStarted(
          ctx,
          lang,
          ctx.currentTrack?.id,
          tx(lang, 'Reproduciendo.', 'Playing.')
        );
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'En pausa.', 'Paused.'),
      };
    }
    if (cmd === 'next') {
      ctx.nextTrack();
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Pasando a la siguiente.', 'Skipping to next track.'),
      };
    }
    if (cmd === 'previous') {
      ctx.prevTrack();
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Volviendo a la anterior.', 'Going back a track.'),
      };
    }
    if (cmd === 'restart') {
      ctx.seek(0);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Canción reiniciada.', 'Track restarted.'),
      };
    }
    if (cmd === 'seek_relative' || cmd === 'seek_to') {
      const snap = ctx.getPlaybackTimingSnapshot();
      const maxDur = ctx.duration || snap.duration || ctx.currentTrack?.duration || 0;
      const delta = typeof intent.seekSeconds === 'number' ? intent.seekSeconds : 15;
      const target =
        cmd === 'seek_to'
          ? Math.max(0, delta)
          : Math.max(0, Math.min(maxDur || 9999, snap.currentTime + delta));
      ctx.seek(target);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Posición actualizada.', 'Seek updated.'),
      };
    }
  }

  // 4. Volume, Shuffle, Repeat
  if (intent.action === 'set_volume') {
    const mode = intent.volumeMode || 'set';
    const currentPct = Math.round((ctx.settings.volume ?? 0.75) * 100);
    if (mode === 'mute') {
      if (!ctx.isMuted) ctx.toggleMute();
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Audio silenciado.', 'Audio muted.'),
      };
    }
    if (mode === 'unmute') {
      if (ctx.isMuted) ctx.toggleMute();
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Sonido activado.', 'Audio unmuted.'),
      };
    }
    let nextPct = currentPct;
    if (mode === 'up') nextPct = Math.min(100, currentPct + 15);
    else if (mode === 'down') nextPct = Math.max(5, currentPct - 15);
    else if (typeof intent.volumeValue === 'number') {
      nextPct = Math.max(0, Math.min(100, Math.round(intent.volumeValue)));
    }
    if (ctx.isMuted && nextPct > 0) ctx.toggleMute();
    ctx.setVolume(nextPct / 100);
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: tx(lang, `Volumen al ${nextPct}%.`, `Volume set to ${nextPct}%.`),
    };
  }

  if (intent.action === 'toggle_shuffle') {
    const desired =
      typeof intent.shuffleEnabled === 'boolean'
        ? intent.shuffleEnabled
        : !ctx.shuffle;
    if (ctx.shuffle !== desired) {
      ctx.toggleShuffle();
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: desired
        ? tx(lang, 'Modo aleatorio activado.', 'Shuffle turned on.')
        : tx(lang, 'Modo aleatorio desactivado.', 'Shuffle turned off.'),
    };
  }

  if (intent.action === 'set_repeat') {
    const target = intent.repeatMode || 'cycle';
    if (target === 'cycle') {
      ctx.cycleRepeat();
      const nextMode =
        ctx.repeat === 'off' ? 'all' : ctx.repeat === 'all' ? 'one' : 'off';
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          nextMode === 'one'
            ? 'Repetición de canción activada.'
            : nextMode === 'all'
              ? 'Repetición de cola activada.'
              : 'Repetición desactivada.',
          nextMode === 'one'
            ? 'Repeat one enabled.'
            : nextMode === 'all'
              ? 'Repeat all enabled.'
              : 'Repeat turned off.'
        ),
      };
    }
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const curIdx = order.indexOf(ctx.repeat);
    const tgtIdx = order.indexOf(target);
    const steps = (tgtIdx - curIdx + 3) % 3;
    for (let i = 0; i < steps; i++) ctx.cycleRepeat();
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: tx(
        lang,
        target === 'one'
          ? 'Repitiendo esta canción.'
          : target === 'all'
            ? 'Repitiendo toda la cola.'
            : 'Repetición desactivada.',
        target === 'one'
          ? 'Repeating current track.'
          : target === 'all'
            ? 'Repeating entire queue.'
            : 'Repeat turned off.'
      ),
    };
  }

  // 5. Toggle Favorite
  if (intent.action === 'toggle_favorite') {
    if (!ctx.currentTrack) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'No hay canción sonando para guardar en favoritos.',
          'No song is playing to save to favorites.'
        ),
      };
    }
    const already = ctx.isFavoriteTrack(ctx.currentTrack.id);
    const mode = intent.favoriteAction || 'toggle';
    const wantFav = mode === 'like' ? true : mode === 'unlike' ? false : !already;
    if (already !== wantFav) {
      ctx.toggleFavoriteTrack(ctx.currentTrack.id, ctx.currentTrack);
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: wantFav
        ? tx(
            lang,
            `"${ctx.currentTrack.title}" añadida a tus favoritos.`,
            `Added "${ctx.currentTrack.title}" to favorites.`
          )
        : tx(
            lang,
            `"${ctx.currentTrack.title}" quitada de favoritos.`,
            `Removed "${ctx.currentTrack.title}" from favorites.`
          ),
    };
  }

  // 6. Visual Mode / Layout Preset / Queue Panel
  if (intent.action === 'set_visual_mode') {
    if (intent.visualMode) {
      ctx.setVisualMode(intent.visualMode);
      if (intent.cinemaSubMode && intent.visualMode === 'cinema') {
        ctx.updateSettings({ cinemaSubMode: intent.cinemaSubMode });
      }
      const modeNames: Record<VisualMode, string> = {
        normal: tx(lang, 'Normal', 'Normal'),
        'canvas-lyrics': tx(lang, 'Canvas + Letras', 'Canvas + Lyrics'),
        'lyrics-only': tx(lang, 'Solo Letras', 'Lyrics Only'),
        cinema: tx(lang, 'Cine', 'Cinema'),
      };
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Modo visual: ${modeNames[intent.visualMode]}.`,
          `Visual mode: ${modeNames[intent.visualMode]}.`
        ),
      };
    }
    if (intent.layoutPreset) {
      ctx.setVisualMode('normal');
      ctx.navigateTo('home');
      ctx.setHomeSurfaceMode('stage');
      ctx.setLayoutPreset(intent.layoutPreset);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Diseño aplicado.', 'Layout preset applied.'),
      };
    }
    if (typeof intent.toggleQueue === 'boolean') {
      ctx.setIsQueueOpen(intent.toggleQueue);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: intent.toggleQueue
          ? tx(lang, 'Cola abierta.', 'Queue opened.')
          : tx(lang, 'Cola ocultada.', 'Queue hidden.'),
      };
    }
    if (typeof intent.showLyrics === 'boolean') {
      ctx.updateSettings({
        cinemaShowLyrics: intent.showLyrics,
        lyricsHiddenInLyricsMode: !intent.showLyrics,
      });
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: intent.showLyrics
          ? tx(lang, 'Letras visibles.', 'Lyrics shown.')
          : tx(lang, 'Letras ocultadas.', 'Lyrics hidden.'),
      };
    }
  }

  // 7. Navigation
  if (intent.action === 'navigate') {
    const view = intent.view || 'home';
    ctx.setVisualMode('normal');
    if (view === 'replay' && intent.replayRange) {
      ctx.setRequestedReplayRange(intent.replayRange);
    }
    if (view === 'home' && intent.homeSurface) {
      ctx.setHomeSurfaceMode(intent.homeSurface);
    }
    if (view === 'search' && intent.query) {
      ctx.setSearchQuery(intent.query);
    }
    ctx.navigateTo(view, {
      ...(view === 'library' && intent.libraryTab
        ? { libraryTab: intent.libraryTab }
        : {}),
    });
    if (view === 'search' && intent.query) {
      if (!spConnected) {
        const localHits = findMatchingLocalTracks(intent.query, ctx.localAudioTracks);
        if (localHits.length > 0) {
          return {
            ok: true,
            expression: 'success',
            autoClose: false,
            message: tx(
              lang,
              `Encontré "${localHits[0].title}" en tus archivos locales. Conecta Spotify en Ajustes para buscar también en streaming.`,
              `Found "${localHits[0].title}" in your local files. Connect Spotify in Settings to search streaming as well.`
            ),
          };
        }
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `Abrí el buscador con "${intent.query}", pero Spotify no está conectado para buscar en el catálogo.`,
            `Opened Search for "${intent.query}", though Spotify is not connected to search the catalog.`
          ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Buscando "${intent.query}" en VYBE.`,
          `Searching for "${intent.query}" in VYBE.`
        ),
      };
    }
    const labels: Record<AppView, string> = {
      home: tx(lang, 'Inicio', 'Home'),
      discover: tx(lang, 'Para ti', 'Discover'),
      search: tx(lang, 'Buscar', 'Search'),
      library: tx(lang, 'Biblioteca', 'Library'),
      replay: 'Replay',
      rooms: tx(lang, 'Salas de escucha', 'Listening Rooms'),
      settings: tx(lang, 'Ajustes', 'Settings'),
      album: tx(lang, 'Álbum', 'Album'),
      artist: tx(lang, 'Artista', 'Artist'),
      playlist: 'Playlist',
    };
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message: tx(
        lang,
        `Abriendo ${labels[view]}.`,
        `Opening ${labels[view]}.`
      ),
    };
  }

  // 8. Playlist CRUD & Playback
  if (intent.action === 'playlist_action') {
    const action = intent.playlistAction || 'play';
    const plName = (intent.playlistName || intent.query || '').trim();

    if (action === 'create') {
      if (!plName) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Qué nombre quieres ponerle a la nueva playlist?',
            'What would you like to name the new playlist?'
          ),
        };
      }
      const created = ctx.createPlaylist(plName, '');
      ctx.navigateTo('playlist', { playlistId: created.id });
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Playlist "${created.name}" creada.`,
          `Created playlist "${created.name}".`
        ),
      };
    }

    if (!plName) {
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          '¿A qué playlist te refieres?',
          'Which playlist do you mean?'
        ),
      };
    }

    const matches = findMatchingLocalPlaylists(plName, ctx.playlists);
    if (matches.length === 0) {
      if (action === 'play' && spConnected) {
        try {
          const spRes = await searchSpotifyCatalog(plName, 'playlists');
          const bestPl = spRes.playlists[0];
          if (bestPl) {
            const detail = await fetchSpotifyPlaylist(bestPl.id);
            const playable = detail.tracks.filter((t) => t.isPlayable !== false);
            if (playable.length > 0) {
              ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
              return confirmPlaybackStarted(
                ctx,
                lang,
                playable[0].id,
                tx(
                  lang,
                  `Reproduciendo playlist ${detail.title}.`,
                  `Playing playlist ${detail.title}.`
                )
              );
            }
          }
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré ninguna playlist llamada "${plName}".`,
          `I could not find a playlist named "${plName}".`
        ),
      };
    }

    const chosenPl = matches[0].playlist;
    if (action === 'add_current') {
      if (!ctx.currentTrack) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay canción reproduciéndose para añadir.',
            'There is no track playing to add.'
          ),
        };
      }
      ctx.addTrackToPlaylist(chosenPl.id, ctx.currentTrack.id, ctx.currentTrack);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Añadida "${ctx.currentTrack.title}" a ${chosenPl.name}.`,
          `Added "${ctx.currentTrack.title}" to ${chosenPl.name}.`
        ),
      };
    }

    if (action === 'add_query' && intent.trackQuery) {
      const localMatches = findMatchingLocalTracks(
        intent.trackQuery,
        ctx.localAudioTracks
      );
      let foundTrack: Track | undefined = localMatches[0];
      if (!foundTrack && spConnected) {
        try {
          const sp = await searchSpotifyCatalog(intent.trackQuery, 'songs');
          foundTrack = sp.tracks.find((t) => t.isPlayable !== false);
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
      }
      if (!foundTrack) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré "${intent.trackQuery}" para añadirla.`,
            `I could not find "${intent.trackQuery}" to add.`
          ),
        };
      }
      ctx.addTrackToPlaylist(chosenPl.id, foundTrack.id, foundTrack);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Añadida "${foundTrack.title}" a ${chosenPl.name}.`,
          `Added "${foundTrack.title}" to ${chosenPl.name}.`
        ),
      };
    }

    if (action === 'open') {
      ctx.setVisualMode('normal');
      ctx.navigateTo('playlist', { playlistId: chosenPl.id });
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Abriendo playlist ${chosenPl.name}.`,
          `Opening playlist ${chosenPl.name}.`
        ),
      };
    }

    // Play playlist
    if (chosenPl.trackIds.length === 0) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `La playlist "${chosenPl.name}" está vacía.`,
          `Playlist "${chosenPl.name}" is empty.`
        ),
      };
    }
    if (intent.shuffle && !ctx.shuffle) ctx.toggleShuffle();
    ctx.playPlaylist(chosenPl.id, 0);
    return confirmPlaybackStarted(
      ctx,
      lang,
      chosenPl.trackIds[0],
      tx(
        lang,
        `Reproduciendo ${chosenPl.name}.`,
        `Playing ${chosenPl.name}.`
      )
    );
  }

  // 9. Collaborative Listening Rooms
  if (intent.action === 'room_action') {
    const rAction = intent.roomAction || 'open_lobby';
    if (rAction === 'open_lobby') {
      ctx.setVisualMode('normal');
      ctx.navigateTo('rooms');
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Abriendo salas de escucha.', 'Opening listening rooms.'),
      };
    }

    if (rAction === 'create') {
      const title =
        (intent.roomTitle || '').trim() ||
        tx(lang, 'Sesión VYBE', 'VYBE Session');
      let res: Response;
      try {
        res = await fetch('/api/rooms', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({ title }),
        });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const data = (await res.json().catch(() => null)) as {
        room?: VybeRoomState;
        message?: string;
      } | null;
      if (!res.ok || !data?.room) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            data?.message ||
            tx(lang, 'No se pudo crear la sala.', 'Could not create the room.'),
        };
      }
      ctx.setActiveRoomId(data.room.id);
      ctx.setVisualMode('normal');
      ctx.navigateTo('rooms');
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Sala "${data.room.title}" creada (${data.room.inviteCode}).`,
          `Room "${data.room.title}" created (${data.room.inviteCode}).`
        ),
      };
    }

    if (rAction === 'join') {
      const code = (intent.inviteCode || intent.query || '').trim().toUpperCase();
      if (!code) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Cuál es el código de invitación de la sala?',
            'What is the room invite code?'
          ),
        };
      }
      let res: Response;
      try {
        res = await fetch('/api/rooms/join', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({ inviteCode: code }),
        });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const data = (await res.json().catch(() => null)) as {
        room?: VybeRoomState;
        message?: string;
      } | null;
      if (!res.ok || !data?.room) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            data?.message ||
            tx(
              lang,
              `No encontré ninguna sala con código ${code}.`,
              `I could not find a room with code ${code}.`
            ),
        };
      }
      ctx.setActiveRoomId(data.room.id);
      ctx.setVisualMode('normal');
      ctx.navigateTo('rooms');
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `Unido a "${data.room.title}".`,
          `Joined "${data.room.title}".`
        ),
      };
    }

    if (rAction === 'leave') {
      if (!ctx.activeRoomId) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No estás en ninguna sala activa.',
            'You are not in an active room.'
          ),
        };
      }
      let res: Response;
      try {
        res = await fetch(`/api/rooms/${encodeURIComponent(ctx.activeRoomId)}/leave`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({}),
        });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(lang, 'No pude salir de la sala.', 'Could not leave room.'),
        };
      }
      ctx.setActiveRoomId(null);
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(lang, 'Saliste de la sala.', 'Left the listening room.'),
      };
    }

    if (rAction === 'add_current_track') {
      if (!ctx.activeRoomId) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'Únete o crea una sala antes de añadir canciones.',
            'Join or create a room before adding tracks.'
          ),
        };
      }
      if (!ctx.currentTrack) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay canción reproduciéndose para añadir a la sala.',
            'No track is playing to add to the room.'
          ),
        };
      }
      let res: Response;
      try {
        res = await fetch(
          `/api/rooms/${encodeURIComponent(ctx.activeRoomId)}/queue`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'include',
            body: JSON.stringify({ track: ctx.currentTrack }),
          }
        );
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => null)) as { message?: string } | null;
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            d?.message ||
            tx(
              lang,
              'No pude añadir esa canción a la sala.',
              'Could not add that track to the room.'
            ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `"${ctx.currentTrack.title}" añadida a la cola de la sala.`,
          `Added "${ctx.currentTrack.title}" to the room queue.`
        ),
      };
    }
  }

  // 10. Replay Query (real database summary!)
  if (intent.action === 'replay_query') {
    const range: ReplayRange = intent.replayRange || '30d';
    const params = new URLSearchParams({
      range,
      todayKey: getLocalTodayKey(),
    });
    let res: Response;
    try {
      res = await fetch(`/api/replay/summary?${params.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
    } catch (err) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: formatMusicProviderError(err, lang),
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'No pude cargar tus estadísticas de Replay ahora.',
          'Could not load your Replay stats right now.'
        ),
      };
    }
    const summary = (await res.json()) as ReplaySummaryResponse;
    const totalMin = Math.round((summary.totals?.listenedMs || 0) / 60_000);
    const rankedArtists =
      range === '7d' && summary.rankings?.artistsThisWeek?.length
        ? summary.rankings.artistsThisWeek
        : summary.rankings?.artistsAllTime;
    const rankedTracks =
      range === '7d' && summary.rankings?.tracksThisWeek?.length
        ? summary.rankings.tracksThisWeek
        : summary.rankings?.tracksAllTime;
    const topArtist = rankedArtists?.[0] || summary.topArtists?.[0];
    const topTrack = rankedTracks?.[0] || summary.topTracks?.[0];
    const streak = summary.totals?.streakDays || 0;

    if (totalMin === 0 && !topArtist && !topTrack) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          'Todavía no hay historial registrado en ese período de Replay.',
          'No listening history recorded in that Replay period yet.'
        ),
      };
    }

    if (intent.replayFocus === 'top_artist' && topArtist) {
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu artista #1 es ${topArtist.artistName} (${Math.round(topArtist.listenedMs / 60_000)} min).`,
          `Your #1 artist is ${topArtist.artistName} (${Math.round(topArtist.listenedMs / 60_000)} min).`
        ),
      };
    }
    if (intent.replayFocus === 'top_track' && topTrack) {
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu canción más escuchada es "${topTrack.title}" de ${topTrack.artistName}.`,
          `Your top track is "${topTrack.title}" by ${topTrack.artistName}.`
        ),
      };
    }
    if (intent.replayFocus === 'streak') {
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu racha actual es de ${streak} días seguidos escuchando.`,
          `Your current listening streak is ${streak} days.`
        ),
      };
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: tx(
        lang,
        `Llevas ${totalMin} min${topArtist ? ` · #1: ${topArtist.artistName}` : ''}${topTrack ? ` · "${topTrack.title}"` : ''}.`,
        `${totalMin} min listened${topArtist ? ` · #1: ${topArtist.artistName}` : ''}${topTrack ? ` · "${topTrack.title}"` : ''}.`
      ),
    };
  }

  // 11. Queue Track
  if (intent.action === 'queue_track') {
    const q = (intent.query || intent.trackQuery || '').trim();
    let targetTrack: Track | undefined = q
      ? findMatchingLocalTracks(q, ctx.localAudioTracks)[0]
      : ctx.currentTrack || undefined;

    if (!targetTrack && q && spConnected) {
      try {
        const sp = await searchSpotifyCatalog(q, 'songs');
        targetTrack = sp.tracks.find((t) => t.isPlayable !== false);
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
    }

    if (!targetTrack) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: q
          ? tx(
              lang,
              `No encontré "${q}" para añadir a la cola.`,
              `I could not find "${q}" to queue.`
            )
          : tx(
              lang,
              'No hay canción disponible para encolar.',
              'No track available to queue.'
            ),
      };
    }

    if (intent.queueTarget === 'room') {
      if (!ctx.activeRoomId) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No estás en ninguna sala activa.',
            'You are not in an active listening room.'
          ),
        };
      }
      let res: Response;
      try {
        res = await fetch(
          `/api/rooms/${encodeURIComponent(ctx.activeRoomId)}/queue`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'include',
            body: JSON.stringify({ track: targetTrack }),
          }
        );
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => null)) as { message?: string } | null;
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            d?.message ||
            tx(
              lang,
              'No se pudo añadir la canción a la sala.',
              'Could not add that track to the room.'
            ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: true,
        message: tx(
          lang,
          `"${targetTrack.title}" añadida a la sala.`,
          `Added "${targetTrack.title}" to the room queue.`
        ),
      };
    }

    const qRes =
      intent.queueMode === 'next'
        ? await ctx.playNext(targetTrack.id, targetTrack)
        : await ctx.addToQueue(targetTrack.id, targetTrack);

    if (!qRes.ok) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message:
          qRes.message ||
          tx(lang, 'No pude añadir esa canción a la cola.', 'Could not queue track.'),
      };
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: true,
      message:
        intent.queueMode === 'next'
          ? tx(
              lang,
              `"${targetTrack.title}" sonará a continuación.`,
              `"${targetTrack.title}" will play next.`
            )
          : tx(
              lang,
              `"${targetTrack.title}" añadida a la cola.`,
              `Added "${targetTrack.title}" to queue.`
            ),
    };
  }

  // 12. Play Music (Tracks, Artists, Albums, Playlists, Local Files)
  if (intent.action === 'play_music') {
    const query = (
      intent.query ||
      [intent.trackQuery, intent.artistQuery].filter(Boolean).join(' ')
    ).trim();

    if (!query) {
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          '¿Qué canción, artista o playlist quieres reproducir?',
          'Which song, artist, or playlist would you like to play?'
        ),
      };
    }

    const itemType = intent.itemType || 'any';
    const source = intent.source || 'any';

    // Handle local-only or local-first playlists & tracks
    const localMatches =
      source !== 'spotify' ? findMatchingLocalTracks(query, ctx.localAudioTracks) : [];
    const localPlaylistMatches =
      itemType === 'playlist' || itemType === 'any'
        ? findMatchingLocalPlaylists(query, ctx.playlists)
        : [];

    // Explicit playlist request
    if (itemType === 'playlist') {
      if (localPlaylistMatches.length > 0 && localPlaylistMatches[0].score >= 0.65) {
        const pl = localPlaylistMatches[0].playlist;
        if (pl.trackIds.length === 0) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              `La playlist "${pl.name}" está vacía.`,
              `Playlist "${pl.name}" is empty.`
            ),
          };
        }
        if (intent.shuffle && !ctx.shuffle) ctx.toggleShuffle();
        ctx.playPlaylist(pl.id, 0);
        return confirmPlaybackStarted(
          ctx,
          lang,
          pl.trackIds[0],
          tx(lang, `Reproduciendo ${pl.name}.`, `Playing ${pl.name}.`)
        );
      }
      if (source !== 'local' && spConnected) {
        try {
          const sp = await searchSpotifyCatalog(query, 'playlists');
          if (sp.playlists.length > 0) {
            const detail = await fetchSpotifyPlaylist(sp.playlists[0].id);
            const playable = detail.tracks.filter((t) => t.isPlayable !== false);
            if (playable.length > 0) {
              ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
              return confirmPlaybackStarted(
                ctx,
                lang,
                playable[0].id,
                tx(
                  lang,
                  `Reproduciendo playlist ${detail.title}.`,
                  `Playing playlist ${detail.title}.`
                )
              );
            }
          }
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré ninguna playlist "${query}".`,
          `I could not find playlist "${query}".`
        ),
      };
    }

    // Explicit local source requested
    if (source === 'local') {
      if (localMatches.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré "${query}" en tus archivos locales.`,
            `I could not find "${query}" in your local files.`
          ),
        };
      }
      ctx.playTrackList(
        localMatches,
        0,
        Boolean(intent.shuffle),
        tx(lang, 'Archivos locales', 'Local Files')
      );
      return confirmPlaybackStarted(
        ctx,
        lang,
        localMatches[0].id,
        tx(
          lang,
          `Reproduciendo ${localMatches[0].title} (archivo local).`,
          `Playing ${localMatches[0].title} (local file).`
        )
      );
    }

    // Spotify disconnected fallback -> local files & local playlists
    if (!spConnected) {
      if (localMatches.length > 0) {
        ctx.playTrackList(localMatches, 0, Boolean(intent.shuffle), 'Local');
        return confirmPlaybackStarted(
          ctx,
          lang,
          localMatches[0].id,
          tx(
            lang,
            `Reproduciendo ${localMatches[0].title}.`,
            `Playing ${localMatches[0].title}.`
          )
        );
      }
      if (localPlaylistMatches.length > 0 && localPlaylistMatches[0].playlist.trackIds.length > 0) {
        const pl = localPlaylistMatches[0].playlist;
        ctx.playPlaylist(pl.id, 0);
        return confirmPlaybackStarted(
          ctx,
          lang,
          pl.trackIds[0],
          tx(lang, `Reproduciendo ${pl.name}.`, `Playing ${pl.name}.`)
        );
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré "${query}" en tus archivos locales y Spotify no está conectado. Conecta Spotify en Ajustes para buscar y reproducir música del catálogo.`,
          `No local match for "${query}" and Spotify is not connected. Connect Spotify in Settings to search and play catalog tracks.`
        ),
      };
    }

    // Artist request
    if (itemType === 'artist') {
      let sp;
      try {
        sp = await searchSpotifyCatalog(query, 'artists');
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const { winner, ambiguous } = pickBestArtistMatch(query, sp.artists);
      if (ambiguous && ambiguous.length > 1) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            'Encontré varios artistas similares. ¿Cuál quieres escuchar?',
            'I found a few matching artists. Which one should I play?'
          ),
          pendingClarification: {
            kind: 'play_candidate',
            prompt: query,
            options: ambiguous.map((a) => ({
              id: a.id,
              label: a.name,
              subtitle: a.genres?.[0] || tx(lang, 'Artista', 'Artist'),
              itemType: 'artist',
              payload: { artistId: a.id, artistName: a.name },
            })),
          },
        };
      }
      if (winner) {
        let profile;
        try {
          profile = await fetchSpotifyArtistProfile({
            id: winner.id,
            name: winner.name,
          });
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
        const playable = profile.popularTracks.filter((t) => t.isPlayable !== false);
        if (playable.length > 0) {
          ctx.playTrackList(playable, 0, Boolean(intent.shuffle), profile.name);
          return confirmPlaybackStarted(
            ctx,
            lang,
            playable[0].id,
            tx(
              lang,
              `Reproduciendo a ${profile.name}.`,
              `Playing ${profile.name}.`
            )
          );
        }
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré música reproducible para el artista "${query}".`,
          `Could not find playable music for artist "${query}".`
        ),
      };
    }

    // Album request
    if (itemType === 'album') {
      let sp;
      try {
        sp = await searchSpotifyCatalog(query, 'albums');
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const { winner, ambiguous } = pickBestAlbumMatch(query, sp.albums);
      if (ambiguous && ambiguous.length > 1) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            'Hay varios álbumes parecidos. ¿Cuál reproduzco?',
            'There are a few similar albums. Which one should I play?'
          ),
          pendingClarification: {
            kind: 'play_candidate',
            prompt: query,
            options: ambiguous.map((a) => ({
              id: a.id,
              label: a.title,
              subtitle: a.artistName,
              itemType: 'album',
              payload: { albumId: a.id },
            })),
          },
        };
      }
      if (winner) {
        let detail;
        try {
          detail = await fetchSpotifyAlbum(winner.id);
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
        const playable = detail.tracks.filter((t) => t.isPlayable !== false);
        if (playable.length > 0) {
          ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
          return confirmPlaybackStarted(
            ctx,
            lang,
            playable[0].id,
            tx(
              lang,
              `Reproduciendo álbum ${detail.title}.`,
              `Playing album ${detail.title}.`
            )
          );
        }
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré el álbum "${query}".`,
          `Could not find album "${query}".`
        ),
      };
    }

    // General 'track' or 'any': search Spotify all + fallback variant + local tracks + local playlists
    let sp;
    try {
      sp = await searchSpotifyCatalog(query, 'all');
      if (
        sp.tracks.filter((t) => t.isPlayable !== false).length === 0 &&
        intent.trackQuery &&
        normalizeCompareKey(intent.trackQuery) !== normalizeCompareKey(query)
      ) {
        const secondary = await searchSpotifyCatalog(intent.trackQuery, 'songs');
        if (secondary.tracks.length > 0) {
          sp = { ...sp, tracks: secondary.tracks };
        }
      }
    } catch (err) {
      if (localMatches.length > 0) {
        ctx.playTrackList(localMatches, 0, Boolean(intent.shuffle), 'Local');
        return confirmPlaybackStarted(
          ctx,
          lang,
          localMatches[0].id,
          tx(
            lang,
            `Reproduciendo ${localMatches[0].title}.`,
            `Playing ${localMatches[0].title}.`
          )
        );
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: formatMusicProviderError(err, lang),
      };
    }

    const combinedTracks = [...localMatches, ...sp.tracks];

    // If user didn't specify type and a user playlist matches closely while track matches are weak, play playlist!
    const topPl = localPlaylistMatches[0];
    const bestTrackScore = combinedTracks[0]
      ? Math.max(
          scoreStringMatch(query, combinedTracks[0].title),
          scoreStringMatch(query, `${combinedTracks[0].title} ${combinedTracks[0].artistName}`)
        )
      : 0;
    if (
      itemType === 'any' &&
      topPl &&
      topPl.score >= 0.85 &&
      topPl.score > bestTrackScore &&
      topPl.playlist.trackIds.length > 0
    ) {
      if (intent.shuffle && !ctx.shuffle) ctx.toggleShuffle();
      ctx.playPlaylist(topPl.playlist.id, 0);
      return confirmPlaybackStarted(
        ctx,
        lang,
        topPl.playlist.trackIds[0],
        tx(
          lang,
          `Reproduciendo tu playlist ${topPl.playlist.name}.`,
          `Playing your playlist ${topPl.playlist.name}.`
        )
      );
    }

    const matchQuery = intent.trackQuery || query;
    const { winner, ambiguous } = pickBestTrackMatch(
      matchQuery,
      intent.artistQuery,
      combinedTracks
    );

    if (ambiguous && ambiguous.length > 1) {
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          'Encontré varias opciones cercanas. ¿Cuál quieres escuchar?',
          'I found a few close matches. Which one would you like?'
        ),
        pendingClarification: {
          kind: 'play_candidate',
          prompt: query,
          options: ambiguous.map((t) => ({
            id: t.id,
            label: t.title,
            subtitle: t.artistName,
            itemType: 'track',
            payload: { track: t },
          })),
        },
      };
    }

    if (winner) {
      const queuePool = [
        winner,
        ...combinedTracks.filter((t) => t.id !== winner.id && t.isPlayable !== false).slice(0, 12),
      ];
      ctx.playTrackList(queuePool, 0, Boolean(intent.shuffle), query);
      return confirmPlaybackStarted(
        ctx,
        lang,
        winner.id,
        tx(
          lang,
          `Reproduciendo "${winner.title}" de ${winner.artistName}.`,
          `Playing "${winner.title}" by ${winner.artistName}.`
        )
      );
    }

    // Fallback to artist top tracks if query matched an artist cleanly
    if (itemType === 'any' && sp.artists.length > 0) {
      const artistWinner = sp.artists[0];
      if (scoreStringMatch(query, artistWinner.name) >= 0.72) {
        try {
          const profile = await fetchSpotifyArtistProfile({
            id: artistWinner.id,
            name: artistWinner.name,
          });
          const playable = profile.popularTracks.filter((t) => t.isPlayable !== false);
          if (playable.length > 0) {
            ctx.playTrackList(playable, 0, Boolean(intent.shuffle), profile.name);
            return confirmPlaybackStarted(
              ctx,
              lang,
              playable[0].id,
              tx(
                lang,
                `Reproduciendo a ${profile.name}.`,
                `Playing ${profile.name}.`
              )
            );
          }
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
      }
    }

    return {
      ok: false,
      expression: 'worried',
      autoClose: false,
      message: tx(
        lang,
        `No encontré "${query}" en Spotify ni en tu biblioteca. ¿Quieres probar con otro título o artista?`,
        `I could not find "${query}" on Spotify or in your library. Want to try another title or artist?`
      ),
    };
  }

  return {
    ok: false,
    expression: 'confused',
    autoClose: false,
    message: tx(
      lang,
      'No logré completar esa acción. ¿Puedes intentarlo con otras palabras?',
      'I could not complete that action. Could you try phrasing it differently?'
    ),
  };
}
