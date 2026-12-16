import {
  AppLanguage,
  AppView,
  FollowedPodcast,
  LayoutPresetId,
  LibraryTabId,
  Playlist,
  PodcastEpisode,
  PodcastEpisodeProgress,
  PodcastLibraryResponse,
  PodcastShowSummary,
  PodcastVideoResolutionResponse,
  PodcastVideoSource,
  RepeatMode,
  ReplayRange,
  ReplaySummaryResponse,
  SavedPodcastEpisode,
  SpotifyAlbumSummary,
  SpotifyArtistSummary,
  SpotifyPlaylistSummary,
  SpotifyStatusInfo,
  Track,
  VisualMode,
  VisualStateSnapshot,
  VybeRoomState,
  VybeSettings,
  VyboAssistantResponsePayload,
  VyboClarificationOption,
  VyboClientAction,
  VyboConversationContext,
  VyboExecutionResult,
  VyboPendingClarification,
  VyboRankingsTarget,
  VyboResultCard,
  VyboStructuredIntent,
} from '../types/music';
import { normalizeCompareKey } from './musicSearchService';
import {
  episodeToPlayableTrack,
  fetchPodcastDetailApi,
  resolvePodcastEpisodeVideoApi,
  searchPodcastsApi,
} from './podcastProvider';
import {
  addTracksToSpotifyPlaylist,
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  fetchSpotifyPlaylist,
  fetchSpotifyTrackById,
  searchSpotifyCatalog,
  SpotifyServiceError,
} from './spotifyProvider';
import {
  buildSearchQueryVariants,
  classifyMatchConfidence,
  normalizeCompareText,
  scoreTrackFuzzy,
  stripTrackParentheticals,
  tokenWeightedSimilarity,
} from './vyboFuzzySearch';

export interface VyboActionContext {
  language: AppLanguage;
  userAuthenticated: boolean;
  spotifyStatus: SpotifyStatusInfo | null;
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  getPlaybackTimingSnapshot: () => { currentTime: number; duration: number };
  queue: string[];
  queueIndex?: number;
  manualQueue: Array<{ uid: string; trackId: string }>;
  shuffle: boolean;
  repeat: RepeatMode;
  isMuted: boolean;
  settings: VybeSettings;
  activeView: AppView;
  activeRoomId: string | null;
  playlists: Playlist[];
  spotifyPlaylists: SpotifyPlaylistSummary[];
  favorites: string[];
  localAudioTracks: Track[];
  getTrackById: (id: string) => Track | undefined;
  registerTracks: (tracks: Track[], overwrite?: boolean) => void;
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
  playNext: (
    trackId: string,
    trackObj?: Track
  ) => Promise<{ ok: boolean; message?: string }>;
  addToQueue: (
    trackId: string,
    trackObj?: Track
  ) => Promise<{ ok: boolean; message?: string }>;
  addTracksToQueue?: (
    tracks: Track[]
  ) => Promise<{ ok: boolean; message?: string }>;
  removeManualQueueItem?: (uid: string) => boolean;
  moveManualQueueItem?: (fromIndex: number, toIndex: number) => void;
  clearManualQueue?: () => void;
  removeFromQueue?: (index: number) => void;
  moveQueueItem?: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue?: () => void;
  shuffleQueueTracks?: () => void;
  applyServerPlaylistSync?: (sync: {
    playlists: Playlist[];
    trackCache?: Record<string, Track>;
    stateVersion?: number;
  }) => void;
  setRequestedRankingsTarget?: (target: VyboRankingsTarget | null) => void;
  toggleFavoriteTrack: (trackId: string, trackObj?: Track) => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrack?: Track | string
  ) => Playlist;
  addTrackToPlaylist: (
    playlistId: string,
    trackId: string,
    trackObj?: Track
  ) => void;
  navigateTo: (
    view: AppView,
    params?: {
      albumId?: string;
      artistId?: string;
      artistName?: string;
      playlistId?: string;
      podcastId?: string;
      podcastFeedUrl?: string;
      libraryTab?: LibraryTabId;
    }
  ) => void;
  setHomeSurfaceMode: (mode: 'stage' | 'feed') => void;
  setSearchQuery: (q: string) => void;
  setVisualMode: (mode: VisualMode, patch?: Partial<VybeSettings>) => void;
  getVisualStateSnapshot?: () => VisualStateSnapshot;
  isMobileViewport?: boolean;
  isSettingsDirty?: boolean;
  closeMobileNowPlaying?: () => void;
  setLayoutPreset: (preset: LayoutPresetId) => void;
  setIsQueueOpen: (open: boolean) => void;
  updateSettings: (patch: Partial<VybeSettings>) => void;
  setActiveRoomId: (roomId: string | null) => void;
  setRequestedReplayRange: (range: ReplayRange | null) => void;
  awaitPlaybackOutcome?: (
    expectedTrackId?: string,
    timeoutMs?: number
  ) => Promise<{ ok: boolean; error?: string | null }>;
  podcastLibrary?: PodcastLibraryResponse;
  refreshPodcastLibrary?: () => Promise<PodcastLibraryResponse | null>;
  followPodcastShow?: (podcast: PodcastShowSummary) => Promise<boolean>;
  unfollowPodcastShow?: (podcastId: string) => Promise<boolean>;
  savePodcastEpisodeAction?: (
    episode: PodcastEpisode,
    podcast?: PodcastShowSummary | null
  ) => Promise<boolean>;
  unsavePodcastEpisodeAction?: (episodeId: string) => Promise<boolean>;
  playPodcastEpisode?: (
    episode: PodcastEpisode,
    queueEpisodes?: PodcastEpisode[],
    resumeFromSaved?: boolean,
    options?: { startInVideo?: boolean }
  ) => Promise<void>;
  skipForwardSec?: (sec?: number) => void;
  skipBackwardSec?: (sec?: number) => void;
  podcastPlaybackSpeed?: number;
  setPodcastPlaybackSpeed?: (speed: number) => void;
  podcastMediaMode?: 'audio' | 'video';
  setPodcastMediaMode?: (mode: 'audio' | 'video') => void;
  setPodcastVideoCompact?: (compact: boolean) => void;
  podcastVideoResolution?: PodcastVideoResolutionResponse | null;
  resolveVideoForCurrentPodcast?: (
    trackOverride?: Track,
    options?: { forceRefresh?: boolean }
  ) => Promise<PodcastVideoResolutionResponse | null>;
  selectPodcastVideoSource?: (sourceId: string) => void;
  setPodcastSearchQuery?: (q: string) => void;
  setRequestedPodcastSection?: (sec: 'following' | 'saved' | 'discover' | null) => void;
  setRequestedReplayCategory?: (cat: 'music' | 'podcasts' | null) => void;
  conversationContext?: VyboConversationContext | null;
}

function tx(lang: AppLanguage, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

function trackToOption(
  t: Track,
  prefixId = 'opt-trk'
): VyboClarificationOption {
  return {
    id: `${prefixId}-${t.id}`,
    label: t.title,
    subtitle: t.artistName,
    albumTitle: t.albumTitle,
    artwork: t.officialArtwork || t.artwork,
    sourceLabel:
      t.sourceLabel || (t.sourceType === 'local' ? 'Local' : 'Spotify'),
    itemType: 'track',
    payload: { track: t, trackId: t.id, artistName: t.artistName },
  };
}

function formatDurationShort(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function trackToPodcastFallbackEpisode(tr: Track): PodcastEpisode {
  return {
    id: tr.id,
    podcastId: tr.podcastId || tr.albumId || tr.artistId,
    podcastTitle: tr.podcastTitle || tr.albumTitle || tr.artistName,
    publisher: tr.sourceLabel || tr.artistName,
    feedUrl: tr.feedUrl || '',
    guid: tr.episodeGuid || tr.id,
    title: tr.title,
    description: tr.episodeDescription || '',
    artwork: tr.officialArtwork || tr.artwork,
    enclosureUrl: tr.audioUrl || '',
    enclosureType: 'audio/mpeg',
    durationSec: tr.duration || 0,
    publishedAt: tr.publishedAt ?? null,
    releaseDateIso: tr.releaseDate || '',
    playable: tr.isPlayable !== false && Boolean(tr.audioUrl || tr.videoUrl),
    videoUrl: tr.videoUrl,
    videoType: tr.videoType,
    youtubeVideoId: tr.youtubeVideoId,
    hasVideo: Boolean(tr.hasVideo || tr.videoUrl || tr.youtubeVideoId),
  };
}

function followedToPodcastShow(f: FollowedPodcast): PodcastShowSummary {
  return {
    id: f.podcastId,
    feedUrl: f.feedUrl,
    title: f.title,
    publisher: f.publisher,
    description: f.description || '',
    artwork: f.artwork,
    categories: Array.isArray(f.categories) ? f.categories : [],
    language: f.language ?? null,
    episodeCount: f.episodeCount ?? null,
  };
}

function savedRecordToPodcastEpisode(s: SavedPodcastEpisode): PodcastEpisode {
  return {
    id: s.episodeId,
    podcastId: s.podcastId,
    podcastTitle: s.podcastTitle,
    publisher: s.publisher,
    feedUrl: s.feedUrl,
    guid: s.episodeId,
    title: s.title,
    description: s.description || '',
    artwork: s.artwork,
    enclosureUrl: s.enclosureUrl,
    enclosureType: 'audio/mpeg',
    durationSec: s.durationSec || 0,
    publishedAt: s.publishedAt ?? null,
    releaseDateIso: s.publishedAt ? new Date(s.publishedAt).toISOString().slice(0, 10) : null,
    playable: Boolean(s.enclosureUrl),
  };
}

function progressRecordToPodcastEpisode(p: PodcastEpisodeProgress): PodcastEpisode {
  return {
    id: p.episodeId,
    podcastId: p.podcastId,
    podcastTitle: p.podcastTitle,
    publisher: p.podcastTitle,
    feedUrl: p.feedUrl,
    guid: p.episodeId,
    title: p.episodeTitle,
    description: '',
    artwork: p.artwork,
    enclosureUrl: p.enclosureUrl,
    enclosureType: 'audio/mpeg',
    durationSec: p.durationSec || 0,
    publishedAt: p.lastPlayedAt || null,
    releaseDateIso: p.lastPlayedAt ? new Date(p.lastPlayedAt).toISOString().slice(0, 10) : null,
    playable: Boolean(p.enclosureUrl),
  };
}

function podcastShowToResultCard(
  show: PodcastShowSummary,
  lang: AppLanguage
): VyboResultCard {
  return {
    kind: 'podcast',
    id: `pod-${show.id}`,
    title: show.title,
    subtitle: show.publisher || tx(lang, 'Podcast', 'Podcast'),
    artwork: show.artwork,
    sourceLabel: tx(lang, 'Podcast', 'Podcast'),
    podcast: show,
  };
}

function podcastEpisodeToResultCard(
  ep: PodcastEpisode,
  lang: AppLanguage
): VyboResultCard {
  const dur = ep.durationSec > 0 ? ` · ${formatDurationShort(ep.durationSec)}` : '';
  return {
    kind: 'episode',
    id: `ep-${ep.id}`,
    title: ep.title,
    subtitle: `${ep.podcastTitle}${dur}`,
    artwork: ep.artwork,
    sourceLabel: tx(lang, 'Episodio', 'Episode'),
    track: episodeToPlayableTrack(ep),
    trackId: ep.id,
    episode: ep,
  };
}

function videoSourceToResultCard(
  src: PodcastVideoSource,
  epTitle: string,
  epArtwork?: string,
  episode?: PodcastEpisode
): VyboResultCard {
  const dur =
    src.durationSec && src.durationSec > 0
      ? ` · ${formatDurationShort(src.durationSec)}`
      : '';
  return {
    kind: 'video_source',
    id: `vid-${src.id}`,
    title: src.title || epTitle,
    subtitle: `${src.channelTitle || src.label}${dur}`,
    artwork: src.thumbnail || epArtwork,
    sourceLabel: src.label,
    episode,
    videoSource: src,
  };
}

function videoSourceToOption(
  src: PodcastVideoSource,
  epTitle: string,
  epArtwork?: string,
  episode?: PodcastEpisode
): VyboClarificationOption {
  const dur =
    src.durationSec && src.durationSec > 0
      ? ` · ${formatDurationShort(src.durationSec)}`
      : '';
  return {
    id: `vopt-${src.id}`,
    label: src.title || epTitle,
    subtitle: `${src.channelTitle || src.label}${dur}`,
    artwork: src.thumbnail || epArtwork,
    sourceLabel: src.label,
    itemType: 'video_source',
    payload: {
      episode,
      videoSource: src,
    },
  };
}

function trackToResultCard(
  t: Track,
  opts?: { subtitle?: string; playCount?: number; listenedMinutes?: number }
): VyboResultCard {
  return {
    kind: 'track',
    id: `card-${t.id}`,
    title: t.title,
    subtitle: opts?.subtitle || t.artistName,
    albumTitle: t.albumTitle,
    artwork: t.officialArtwork || t.artwork,
    sourceLabel:
      t.sourceLabel || (t.sourceType === 'local' ? 'Local' : 'Spotify'),
    playCount: opts?.playCount,
    listenedMinutes: opts?.listenedMinutes,
    track: t,
    trackId: t.id,
    artistId: t.artistId,
    artistName: t.artistName,
  };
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
  successMessage: string,
  contextPatch?: Partial<VyboConversationContext>
): Promise<VyboExecutionResult> {
  if (!ctx.awaitPlaybackOutcome) {
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: successMessage,
      contextPatch,
    };
  }
  const outcome = await ctx.awaitPlaybackOutcome(expectedTrackId, 5500);
  if (outcome.ok) {
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: successMessage,
      contextPatch,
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
  const sim = tokenWeightedSimilarity(needleRaw, candidateRaw);
  return sim.score;
}

function findMatchingLocalTracks(query: string, localTracks: Track[]): Track[] {
  const scored = localTracks
    .filter((t) => t.isPlayable !== false)
    .map((t) => scoreTrackFuzzy(t, { fullQuery: query }))
    .filter((x) => x.score >= 0.44)
    .sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}

interface UnifiedPlaylistMatch {
  id: string;
  name: string;
  artwork?: string;
  trackCount: number;
  score: number;
  isSpotify: boolean;
  localPlaylist?: Playlist;
  spotifyPlaylist?: SpotifyPlaylistSummary;
}

function findMatchingPlaylists(
  query: string,
  ctx: VyboActionContext
): UnifiedPlaylistMatch[] {
  const results: UnifiedPlaylistMatch[] = [];
  for (const pl of ctx.playlists) {
    const score = scoreStringMatch(query, pl.name);
    if (score >= 0.45) {
      const firstTrack = pl.trackIds[0]
        ? ctx.getTrackById(pl.trackIds[0])
        : undefined;
      results.push({
        id: pl.id,
        name: pl.name,
        artwork: firstTrack?.officialArtwork || firstTrack?.artwork,
        trackCount: pl.trackIds.length,
        score,
        isSpotify: false,
        localPlaylist: pl,
      });
    }
  }
  for (const spPl of ctx.spotifyPlaylists) {
    const score = scoreStringMatch(query, spPl.title);
    if (score >= 0.45) {
      results.push({
        id: spPl.id,
        name: spPl.title,
        artwork: spPl.artwork,
        trackCount: spPl.trackCount,
        score,
        isSpotify: true,
        spotifyPlaylist: spPl,
      });
    }
  }
  return results.sort((a, b) => b.score - a.score);
}

function pickBestArtistMatch(
  query: string,
  artists: SpotifyArtistSummary[]
): { winner?: SpotifyArtistSummary; ambiguous?: SpotifyArtistSummary[] } {
  if (artists.length === 0) return {};
  const scored = artists
    .map((a) => ({ a, s: scoreStringMatch(query, a.name) }))
    .sort((x, y) => y.s - x.s);
  if (scored.length === 1 || scored[0].s >= 0.86) {
    return { winner: scored[0].a };
  }
  const close = scored.filter((x) => scored[0].s - x.s < 0.12).slice(0, 4);
  if (close.length > 1 && scored[0].s < 0.76) {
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
  const close = scored.filter((x) => scored[0].s - x.s < 0.14).slice(0, 4);
  if (close.length > 1 && scored[0].s < 0.76) {
    return { ambiguous: close.map((c) => c.a) };
  }
  return { winner: scored[0].a };
}

function setExplicitRepeatMode(ctx: VyboActionContext, target: 'off' | 'all' | 'one') {
  const order: RepeatMode[] = ['off', 'all', 'one'];
  const curIdx = order.indexOf(ctx.repeat);
  const tgtIdx = order.indexOf(target);
  const steps = (tgtIdx - curIdx + 3) % 3;
  for (let i = 0; i < steps; i += 1) ctx.cycleRepeat();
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
      ctx.registerTracks(playable);
      ctx.playTrackList(playable, 0, Boolean(shuffle), detail.title);
      return confirmPlaybackStarted(
        ctx,
        lang,
        playable[0].id,
        tx(
          lang,
          `Reproduciendo playlist ${detail.title}.`,
          `Playing playlist ${detail.title}.`
        ),
        {
          lastPlaylistId: detail.id,
          lastPlaylistName: detail.title,
          lastTrackId: playable[0].id,
          lastTrackTitle: playable[0].title,
          lastArtist: playable[0].artistName,
          awaitingField: undefined,
        }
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
      ),
      {
        lastPlaylistId: localPl.id,
        lastPlaylistName: localPl.name,
        awaitingField: undefined,
      }
    );
  }
  return {
    ok: false,
    expression: 'worried',
    autoClose: false,
    message: tx(lang, 'No pude abrir esa playlist.', 'Could not open that playlist.'),
  };
}

async function fetchRoomsOverview(): Promise<{
  myRooms: VybeRoomState[];
  activeRooms: VybeRoomState[];
}> {
  const res = await fetch('/api/rooms', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    rooms?: VybeRoomState[];
  };
  const allRooms = Array.isArray(data.rooms) ? data.rooms : [];
  return {
    myRooms: allRooms.filter((r) => r.isHost),
    activeRooms: allRooms,
  };
}

async function fetchRoomDetail(roomId: string): Promise<VybeRoomState | null> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { room?: VybeRoomState };
  return data.room || null;
}

async function resolveTrackObject(
  trackId: string,
  title: string,
  artistName: string,
  ctx: VyboActionContext,
  spConnected: boolean
): Promise<Track | null> {
  const existing = ctx.getTrackById(trackId);
  if (existing && existing.isPlayable !== false) return existing;

  const localHit = ctx.localAudioTracks.find((t) => t.id === trackId);
  if (localHit) return localHit;

  if (spConnected && trackId.startsWith('sp-trk-')) {
    const fetched = await fetchSpotifyTrackById(trackId);
    if (fetched) {
      ctx.registerTracks([fetched]);
      return fetched;
    }
  }

  if (spConnected && title) {
    try {
      const sp = await searchSpotifyCatalog(`${title} ${artistName}`.trim(), 'songs');
      const ranked = sp.tracks
        .filter((t) => t.isPlayable !== false)
        .map((t) =>
          scoreTrackFuzzy(t, { trackQuery: title, artistQuery: artistName })
        )
        .sort((a, b) => b.score - a.score);
      if (ranked[0] && ranked[0].score >= 0.72) {
        ctx.registerTracks([ranked[0].track]);
        return ranked[0].track;
      }
    } catch {
      // Ignore fallback search errors
    }
  }

  return null;
}

export async function executeVyboIntent(
  intent: VyboStructuredIntent,
  ctx: VyboActionContext,
  pendingClarification?: VyboPendingClarification | null
): Promise<VyboExecutionResult> {
  const lang: AppLanguage = intent.language || ctx.language || 'es';
  const spConnected = Boolean(ctx.spotifyStatus?.authenticated);

  // 0. Explicit dismissal ("adiós", "cierra vybo", "goodbye", "close vybo")
  if (intent.action === 'dismiss_vybo') {
    return {
      ok: true,
      expression: 'idle',
      autoClose: false,
      dismiss: true,
      pendingClarification: null,
      resultCards: [],
      message: tx(
        lang,
        '¡Hasta pronto! Aquí estaré cuando me necesites.',
        'See you soon! I will be right here when you need me.'
      ),
    };
  }

  // 1. Clarification handling (cancel, reject/retry, or selecting an option)
  if (intent.action === 'clarify') {
    if (intent.clarificationRejection === 'cancel') {
      return {
        ok: true,
        expression: 'idle',
        autoClose: false,
        pendingClarification: null,
        message: tx(lang, 'Vale, lo dejamos aquí.', 'Okay, cancelled.'),
        contextPatch: { awaitingField: undefined },
      };
    }

    if (intent.clarificationRejection === 'none_retry') {
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        pendingClarification: null,
        message: tx(
          lang,
          'Entendido. Dime el título exacto o el artista para buscarlo mejor.',
          'Got it. Tell me the exact title or artist so I can search better.'
        ),
        contextPatch: { awaitingField: 'track' },
      };
    }

    if (
      typeof intent.clarificationChoiceIndex === 'number' &&
      pendingClarification &&
      pendingClarification.options[intent.clarificationChoiceIndex]
    ) {
      const chosen =
        pendingClarification.options[intent.clarificationChoiceIndex];

      if (chosen.payload?.rejectRetry) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            'De acuerdo. Escribe o dime el título o artista exacto.',
            'Okay. Type or say the exact title or artist.'
          ),
          contextPatch: { awaitingField: 'track' },
        };
      }

      if (chosen.itemType === 'action' && chosen.payload?.repeatMode) {
        setExplicitRepeatMode(ctx, chosen.payload.repeatMode);
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            chosen.payload.repeatMode === 'one'
              ? 'Repitiendo esta canción.'
              : chosen.payload.repeatMode === 'all'
                ? 'Repitiendo toda la cola.'
                : 'Repetición desactivada.',
            chosen.payload.repeatMode === 'one'
              ? 'Repeating current track.'
              : chosen.payload.repeatMode === 'all'
                ? 'Repeating entire queue.'
                : 'Repeat turned off.'
          ),
          contextPatch: { awaitingField: undefined },
        };
      }

      if (chosen.itemType === 'room' && chosen.payload?.roomId) {
        ctx.setActiveRoomId(chosen.payload.roomId);
        ctx.setVisualMode('normal');
        ctx.navigateTo('rooms');
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            `Abriendo sala «${chosen.payload.roomTitle || chosen.label}».`,
            `Opening room "${chosen.payload.roomTitle || chosen.label}".`
          ),
          contextPatch: {
            lastRoomId: chosen.payload.roomId,
            lastRoomTitle: chosen.payload.roomTitle || chosen.label,
            awaitingField: undefined,
          },
        };
      }

      // Add current track to chosen playlist
      if (
        chosen.itemType === 'playlist' &&
        chosen.id.startsWith('add-pl-') &&
        chosen.payload?.playlistId
      ) {
        if (!ctx.currentTrack) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              'No hay canción reproduciéndose para añadir.',
              'No track is playing to add.'
            ),
          };
        }
        if (chosen.payload.isSpotifyPlaylist && ctx.currentTrack.spotifyUri) {
          try {
            await addTracksToSpotifyPlaylist(chosen.payload.playlistId, [
              ctx.currentTrack.spotifyUri,
            ]);
          } catch (err) {
            return {
              ok: false,
              expression: 'worried',
              autoClose: false,
              message: formatMusicProviderError(err, lang),
            };
          }
        } else {
          ctx.addTrackToPlaylist(
            chosen.payload.playlistId,
            ctx.currentTrack.id,
            ctx.currentTrack
          );
        }
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            `Añadida «${ctx.currentTrack.title}» a ${chosen.label}.`,
            `Added "${ctx.currentTrack.title}" to ${chosen.label}.`
          ),
          contextPatch: {
            lastPlaylistId: chosen.payload.playlistId,
            lastPlaylistName: chosen.label,
            awaitingField: undefined,
          },
        };
      }

      if (chosen.itemType === 'playlist') {
        return resolvePlaylistAndPlay(chosen, ctx, lang, intent.shuffle);
      }

      if (chosen.itemType === 'podcast' && chosen.payload?.podcast) {
        const pod = chosen.payload.podcast;
        ctx.setVisualMode('normal');
        ctx.navigateTo('podcast', {
          podcastId: pod.id,
          podcastFeedUrl: pod.feedUrl,
        });
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            `Abriendo podcast «${pod.title}».`,
            `Opening podcast "${pod.title}".`
          ),
          contextPatch: {
            lastPodcastId: pod.id,
            lastPodcastTitle: pod.title,
            awaitingField: undefined,
          },
        };
      }

      if (chosen.itemType === 'video_source' && chosen.payload?.videoSource) {
        const src = chosen.payload.videoSource;
        const ep = chosen.payload.episode;
        if (ep && ctx.playPodcastEpisode) {
          await ctx.playPodcastEpisode(ep, [ep], true, { startInVideo: true });
        } else {
          ctx.setPodcastMediaMode?.('video');
        }
        ctx.selectPodcastVideoSource?.(src.id);
        ctx.setVisualMode('normal');
        ctx.navigateTo('home');
        ctx.closeMobileNowPlaying?.();
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          pendingClarification: null,
          message: tx(
            lang,
            `Reproduciendo vídeo «${src.title || ep?.title || src.label}».`,
            `Playing video "${src.title || ep?.title || src.label}".`
          ),
          contextPatch: {
            lastPodcastId: ep?.podcastId,
            lastPodcastTitle: ep?.podcastTitle,
            lastEpisodeId: ep?.id,
            lastEpisodeTitle: ep?.title,
            awaitingField: undefined,
          },
        };
      }

      if (chosen.itemType === 'episode' && chosen.payload?.episode) {
        const ep = chosen.payload.episode;
        if (!ep.playable || !ep.enclosureUrl) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            pendingClarification: null,
            message: tx(
              lang,
              `El episodio «${ep.title}» no tiene audio disponible ahora mismo.`,
              `Episode "${ep.title}" does not have an audio stream available right now.`
            ),
          };
        }
        if (ctx.playPodcastEpisode) {
          await ctx.playPodcastEpisode(ep, [ep], true);
        } else {
          const epTrack = episodeToPlayableTrack(ep);
          ctx.registerTracks([epTrack]);
          ctx.playTrack(epTrack.id, undefined, epTrack);
        }
        return confirmPlaybackStarted(
          ctx,
          lang,
          ep.id,
          tx(
            lang,
            `Reproduciendo episodio «${ep.title}» de ${ep.podcastTitle}.`,
            `Playing episode "${ep.title}" from ${ep.podcastTitle}.`
          ),
          {
            lastPodcastId: ep.podcastId,
            lastPodcastTitle: ep.podcastTitle,
            lastEpisodeId: ep.id,
            lastEpisodeTitle: ep.title,
            lastTrackId: ep.id,
            lastTrackTitle: ep.title,
            awaitingField: undefined,
          }
        );
      }

      if (chosen.payload?.track) {
        const tr = chosen.payload.track;
        ctx.registerTracks([tr]);
        ctx.playTrack(tr.id, undefined, tr);
        return confirmPlaybackStarted(
          ctx,
          lang,
          tr.id,
          tx(
            lang,
            `Reproduciendo «${tr.title}» de ${tr.artistName}.`,
            `Playing "${tr.title}" by ${tr.artistName}.`
          ),
          {
            lastTrackId: tr.id,
            lastTrackTitle: tr.title,
            lastArtist: tr.artistName,
            awaitingField: undefined,
          }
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
        ctx.registerTracks(playable);
        ctx.playTrackList(playable, 0, Boolean(intent.shuffle), profile.name);
        return confirmPlaybackStarted(
          ctx,
          lang,
          playable[0].id,
          tx(
            lang,
            `Reproduciendo lo mejor de ${profile.name}.`,
            `Playing top tracks by ${profile.name}.`
          ),
          {
            lastArtist: profile.name,
            lastTrackId: playable[0].id,
            lastTrackTitle: playable[0].title,
            awaitingField: undefined,
          }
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
        ctx.registerTracks(playable);
        ctx.playTrackList(playable, 0, Boolean(intent.shuffle), album.title);
        return confirmPlaybackStarted(
          ctx,
          lang,
          playable[0].id,
          tx(lang, `Reproduciendo ${album.title}.`, `Playing ${album.title}.`),
          {
            lastAlbum: album.title,
            lastTrackId: playable[0].id,
            lastTrackTitle: playable[0].title,
            lastArtist: playable[0].artistName,
            awaitingField: undefined,
          }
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
          '¿Puedes darme un poco más de detalle sobre qué necesitas?',
          'Could you share a bit more detail about what you need?'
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
          'No hay ninguna canción o episodio en reproducción ahora mismo.',
          'Nothing is playing right now.'
        ),
      };
    }
    if (ctx.currentTrack.sourceType === 'podcast') {
      const ep = trackToPodcastFallbackEpisode(ctx.currentTrack);
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Suena el episodio «${ep.title}» de ${ep.podcastTitle}.`,
          `Playing episode "${ep.title}" from ${ep.podcastTitle}.`
        ),
        resultCards: [podcastEpisodeToResultCard(ep, lang)],
        contextPatch: {
          lastPodcastId: ep.podcastId,
          lastPodcastTitle: ep.podcastTitle,
          lastEpisodeId: ep.id,
          lastEpisodeTitle: ep.title,
        },
      };
    }
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: tx(
        lang,
        `Suena «${ctx.currentTrack.title}» de ${ctx.currentTrack.artistName}.`,
        `Now playing "${ctx.currentTrack.title}" by ${ctx.currentTrack.artistName}.`
      ),
      resultCards: [trackToResultCard(ctx.currentTrack)],
      contextPatch: {
        lastTrackId: ctx.currentTrack.id,
        lastTrackTitle: ctx.currentTrack.title,
        lastArtist: ctx.currentTrack.artistName,
      },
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
        autoClose: false,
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
        autoClose: false,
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
        autoClose: false,
        message: tx(lang, 'En pausa.', 'Paused.'),
      };
    }
    if (cmd === 'next') {
      ctx.nextTrack();
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(lang, 'Pasando a la siguiente.', 'Skipping to next track.'),
      };
    }
    if (cmd === 'previous') {
      ctx.prevTrack();
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(lang, 'Volviendo a la anterior.', 'Going back a track.'),
      };
    }
    if (cmd === 'restart') {
      ctx.seek(0);
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(lang, 'Canción reiniciada.', 'Track restarted.'),
      };
    }
    if (cmd === 'seek_relative' || cmd === 'seek_to') {
      const snap = ctx.getPlaybackTimingSnapshot();
      const maxDur =
        ctx.duration || snap.duration || ctx.currentTrack?.duration || 0;
      const delta = typeof intent.seekSeconds === 'number' ? intent.seekSeconds : 15;
      const target =
        cmd === 'seek_to'
          ? Math.max(0, delta)
          : Math.max(0, Math.min(maxDur || 999999, snap.currentTime + delta));
      ctx.seek(target);
      if (ctx.currentTrack?.sourceType === 'podcast') {
        const remaining = maxDur > 0 ? Math.max(0, maxDur - target) : 0;
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message:
            maxDur > 0
              ? tx(
                  lang,
                  `Posición: ${formatDurationShort(target)} (quedan ${formatDurationShort(remaining)}).`,
                  `Position: ${formatDurationShort(target)} (${formatDurationShort(remaining)} left).`
                )
              : tx(
                  lang,
                  `Posición: ${formatDurationShort(target)}.`,
                  `Position: ${formatDurationShort(target)}.`
                ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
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
        autoClose: false,
        message: tx(lang, 'Audio silenciado.', 'Audio muted.'),
      };
    }
    if (mode === 'unmute') {
      if (ctx.isMuted) ctx.toggleMute();
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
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
      autoClose: false,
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
      autoClose: false,
      message: desired
        ? tx(lang, 'Modo aleatorio activado.', 'Shuffle turned on.')
        : tx(lang, 'Modo aleatorio desactivado.', 'Shuffle turned off.'),
    };
  }

  if (intent.action === 'set_repeat') {
    // Ambiguous / status-like phrasing ("Repetición activada") -> clarify or confirm cleanly using playback context
    if (intent.needsConfirmation) {
      const statusPrompt =
        ctx.repeat === 'off'
          ? tx(
              lang,
              '¿Quieres activar la repetición para esta canción o para toda la cola?',
              'Would you like to repeat this song or the entire queue?'
            )
          : tx(
              lang,
              `La repetición ya está en modo «${ctx.repeat === 'one' ? 'esta canción' : 'toda la cola'}». ¿Qué modo quieres?`,
              `Repeat is already set to "${ctx.repeat === 'one' ? 'this song' : 'entire queue'}". Which mode do you want?`
            );
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: statusPrompt,
        pendingClarification: {
          kind: 'confirm_repeat',
          prompt: statusPrompt,
          options: [
            {
              id: 'rep-one',
              label: tx(lang, 'Esta canción', 'This song'),
              subtitle: tx(lang, 'Repetir en bucle', 'Loop track'),
              itemType: 'action',
              payload: { repeatMode: 'one' },
            },
            {
              id: 'rep-all',
              label: tx(lang, 'Toda la cola', 'Entire queue'),
              subtitle: tx(lang, 'Repetir lista/cola', 'Repeat queue'),
              itemType: 'action',
              payload: { repeatMode: 'all' },
            },
            {
              id: 'rep-off',
              label: tx(lang, 'Desactivar', 'Turn off'),
              subtitle: tx(lang, 'Sin repetición', 'Repeat off'),
              itemType: 'action',
              payload: { repeatMode: 'off' },
            },
          ],
        },
        contextPatch: { awaitingField: 'confirm_repeat' },
      };
    }

    const target = intent.repeatMode || 'cycle';
    if (target === 'cycle') {
      ctx.cycleRepeat();
      const nextMode =
        ctx.repeat === 'off' ? 'all' : ctx.repeat === 'all' ? 'one' : 'off';
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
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
    setExplicitRepeatMode(ctx, target);
    return {
      ok: true,
      expression: 'success',
      autoClose: false,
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
      autoClose: false,
      message: wantFav
        ? tx(
            lang,
            `«${ctx.currentTrack.title}» añadida a tus favoritos.`,
            `Added "${ctx.currentTrack.title}" to favorites.`
          )
        : tx(
            lang,
            `«${ctx.currentTrack.title}» quitada de favoritos.`,
            `Removed "${ctx.currentTrack.title}" from favorites.`
          ),
    };
  }

  // 6. Visual Mode / Layout Preset / Queue Panel
  if (intent.action === 'set_visual_mode') {
    if (intent.visualMode) {
      if (
        ctx.activeView === 'settings' &&
        intent.visualMode !== 'normal' &&
        ctx.isSettingsDirty
      ) {
        ctx.setVisualMode(intent.visualMode);
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'Tienes cambios sin guardar en Ajustes. Confirma en pantalla si deseas salir para cambiar de modo visual.',
            'You have unsaved changes in Settings. Confirm on screen to leave Settings and switch visual mode.'
          ),
        };
      }

      const isPureCanvas =
        intent.visualMode === 'cinema' &&
        intent.cinemaSubMode === 'canvas' &&
        intent.showLyrics === false;

      let settingsPatch: Partial<VybeSettings> | undefined;
      if (intent.visualMode === 'lyrics-only') {
        settingsPatch = {
          lyricsHiddenInLyricsMode: false,
          mobileNowPlayingMode: 'lyrics-only',
        };
      } else if (intent.visualMode === 'canvas-lyrics') {
        settingsPatch = {
          lyricsHiddenInLyricsMode: false,
          mobileNowPlayingMode: 'canvas',
          mobileLyricsOverlay: true,
        };
      } else if (isPureCanvas) {
        settingsPatch = {
          cinemaSubMode: 'canvas',
          cinemaShowLyrics: false,
          lyricsHiddenInLyricsMode: false,
          mobileNowPlayingMode: 'canvas',
          mobileLyricsOverlay: false,
        };
      } else if (intent.visualMode === 'cinema') {
        const cinemaPatch: Partial<VybeSettings> = {
          ...(intent.cinemaSubMode ? { cinemaSubMode: intent.cinemaSubMode } : {}),
          ...(typeof intent.showLyrics === 'boolean'
            ? { cinemaShowLyrics: intent.showLyrics }
            : {}),
        };
        if (Object.keys(cinemaPatch).length > 0) {
          settingsPatch = cinemaPatch;
        }
      }

      if (intent.visualMode === 'cinema' && ctx.closeMobileNowPlaying) {
        ctx.closeMobileNowPlaying();
      }

      ctx.setVisualMode(intent.visualMode, settingsPatch);
      if (settingsPatch && Object.keys(settingsPatch).length > 0) {
        ctx.updateSettings(settingsPatch);
      }

      await Promise.resolve();
      const snap = ctx.getVisualStateSnapshot?.();
      if (snap) {
        const viewOk = intent.visualMode === 'normal' || snap.activeView === 'home';
        const modeOk = snap.visualMode === intent.visualMode;
        const subOk =
          !isPureCanvas ||
          (snap.cinemaSubMode === 'canvas' && snap.cinemaShowLyrics === false);
        const lyricsOk =
          (intent.visualMode !== 'lyrics-only' &&
            intent.visualMode !== 'canvas-lyrics') ||
          !snap.lyricsHiddenInLyricsMode;

        if (!viewOk || !modeOk || !subOk || !lyricsOk) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              'No se pudo confirmar la activación de ese modo visual.',
              'Could not verify that visual mode activation.'
            ),
          };
        }
      }

      const modeNames: Record<VisualMode, string> = {
        normal: tx(lang, 'Normal', 'Normal'),
        'canvas-lyrics': tx(lang, 'Canvas + Letras', 'Canvas + Lyrics'),
        'lyrics-only': tx(lang, 'Solo Letras', 'Lyrics Only'),
        cinema: isPureCanvas ? 'Canvas' : tx(lang, 'Cine', 'Cinema'),
      };
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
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
        autoClose: false,
        message: tx(lang, 'Diseño aplicado.', 'Layout preset applied.'),
      };
    }
    if (typeof intent.toggleQueue === 'boolean') {
      ctx.setIsQueueOpen(intent.toggleQueue);
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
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
        autoClose: false,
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
              `Encontré «${localHits[0].title}» en tus archivos locales. Conecta Spotify en Ajustes para buscar también en streaming.`,
              `Found "${localHits[0].title}" in your local files. Connect Spotify in Settings to search streaming as well.`
            ),
            resultCards: localHits.slice(0, 4).map((t) => trackToResultCard(t)),
          };
        }
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `Abrí el buscador con «${intent.query}», pero Spotify no está conectado para buscar en el catálogo.`,
            `Opened Search for "${intent.query}", though Spotify is not connected to search the catalog.`
          ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Buscando «${intent.query}» en VYBE.`,
          `Searching for "${intent.query}" in VYBE.`
        ),
      };
    }

    if (view === 'library' && intent.libraryTab) {
      const tabMessages: Record<LibraryTabId, string> = {
        favorites: tx(lang, 'Abriendo tus favoritos.', 'Opening your favorites.'),
        playlists: tx(lang, 'Abriendo tus playlists.', 'Opening your playlists.'),
        albums: tx(lang, 'Abriendo tus álbumes guardados.', 'Opening saved albums.'),
        history: tx(lang, 'Abriendo tu historial.', 'Opening listening history.'),
        local: tx(lang, 'Abriendo tu música local.', 'Opening local music.'),
        podcasts: tx(lang, 'Abriendo tus podcasts.', 'Opening your podcasts.'),
      };
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tabMessages[intent.libraryTab],
        contextPatch: { lastIntent: 'navigate', awaitingField: undefined },
      };
    }

    const labels: Record<AppView, string> = {
      home: tx(lang, 'Inicio', 'Home'),
      discover: tx(lang, 'Para ti', 'Discover'),
      search: tx(lang, 'Buscar', 'Search'),
      library: tx(lang, 'Biblioteca', 'Library'),
      podcasts: tx(lang, 'Podcasts', 'Podcasts'),
      podcast: tx(lang, 'Podcast', 'Podcast'),
      rankings: 'Rankings',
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
      autoClose: false,
      message: tx(
        lang,
        `Abriendo ${labels[view]}.`,
        `Opening ${labels[view]}.`
      ),
      contextPatch: { lastIntent: 'navigate', awaitingField: undefined },
    };
  }

  // 8. Playlist CRUD, Favorites & Search Inside Playlists
  if (intent.action === 'playlist_action') {
    const action = intent.playlistAction || 'play';
    const plName = (intent.playlistName || '').trim();

    if (action === 'play_favorites') {
      const favTracks = ctx.favorites
        .map((id) => ctx.getTrackById(id))
        .filter((t): t is Track => Boolean(t && t.isPlayable !== false));
      if (favTracks.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'Todavía no tienes canciones reproducibles en Favoritos.',
            'You have no playable favorite tracks yet.'
          ),
        };
      }
      ctx.playTrackList(
        favTracks,
        0,
        Boolean(intent.shuffle),
        tx(lang, 'Favoritos', 'Favorites')
      );
      return confirmPlaybackStarted(
        ctx,
        lang,
        favTracks[0].id,
        tx(
          lang,
          `Reproduciendo tus ${favTracks.length} favoritos.`,
          `Playing your ${favTracks.length} favorite tracks.`
        ),
        {
          lastTrackId: favTracks[0].id,
          lastTrackTitle: favTracks[0].title,
          lastArtist: favTracks[0].artistName,
        }
      );
    }

    if (action === 'search_in_playlists') {
      const searchQ = (intent.query || intent.trackQuery || '').trim();
      if (!searchQ) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Qué canción o artista quieres buscar dentro de tus playlists?',
            'Which song or artist would you like to search inside your playlists?'
          ),
          contextPatch: { awaitingField: 'track' },
        };
      }
      const candidates: Array<{ track: Track; playlistName: string; score: number }> = [];
      const seenTrackIds = new Set<string>();

      for (const pl of ctx.playlists) {
        for (const tid of pl.trackIds) {
          const tr = ctx.getTrackById(tid);
          if (!tr || tr.isPlayable === false) continue;
          const m = scoreTrackFuzzy(tr, { fullQuery: searchQ });
          if (m.score >= 0.45 && !seenTrackIds.has(tr.id)) {
            seenTrackIds.add(tr.id);
            candidates.push({ track: tr, playlistName: pl.name, score: m.score });
          }
        }
      }

      if (spConnected && ctx.spotifyPlaylists.length > 0) {
        const toInspect = ctx.spotifyPlaylists.slice(0, 5);
        const settled = await Promise.allSettled(
          toInspect.map((spPl) => fetchSpotifyPlaylist(spPl.id))
        );
        for (const res of settled) {
          if (res.status !== 'fulfilled') continue;
          const detail = res.value;
          for (const tr of detail.tracks) {
            if (tr.isPlayable === false) continue;
            const m = scoreTrackFuzzy(tr, { fullQuery: searchQ });
            if (m.score >= 0.45 && !seenTrackIds.has(tr.id)) {
              seenTrackIds.add(tr.id);
              candidates.push({ track: tr, playlistName: detail.title, score: m.score });
            }
          }
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      if (candidates.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré «${searchQ}» en ninguna de tus playlists.`,
            `I did not find "${searchQ}" in any of your playlists.`
          ),
        };
      }

      if (candidates.length === 1 || candidates[0].score >= 0.88) {
        const hit = candidates[0];
        ctx.registerTracks([hit.track]);
        ctx.playTrack(hit.track.id, undefined, hit.track);
        return confirmPlaybackStarted(
          ctx,
          lang,
          hit.track.id,
          tx(
            lang,
            `Reproduciendo «${hit.track.title}» de tu playlist ${hit.playlistName}.`,
            `Playing "${hit.track.title}" from your playlist ${hit.playlistName}.`
          ),
          {
            lastTrackId: hit.track.id,
            lastTrackTitle: hit.track.title,
            lastArtist: hit.track.artistName,
            lastPlaylistName: hit.playlistName,
          }
        );
      }

      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Encontré ${Math.min(candidates.length, 5)} coincidencias en tus playlists.`,
          `Found ${Math.min(candidates.length, 5)} matches across your playlists.`
        ),
        resultCards: candidates.slice(0, 5).map((c) =>
          trackToResultCard(c.track, {
            subtitle: `${c.track.artistName} · ${c.playlistName}`,
          })
        ),
      };
    }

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
        autoClose: false,
        message: tx(
          lang,
          `Playlist «${created.name}» creada.`,
          `Created playlist "${created.name}".`
        ),
        contextPatch: { lastPlaylistId: created.id, lastPlaylistName: created.name },
      };
    }

    if (action === 'add_current' && !plName) {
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
      const editableSpotifyPls = ctx.spotifyPlaylists.filter((p) => p.canEdit);
      if (ctx.playlists.length === 0 && editableSpotifyPls.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No tienes playlists todavía. Di «Crea una playlist llamada ...» para empezar.',
            'You have no playlists yet. Say "Create a playlist called ..." to get started.'
          ),
        };
      }
      if (ctx.playlists.length === 1 && editableSpotifyPls.length === 0) {
        const onlyPl = ctx.playlists[0];
        ctx.addTrackToPlaylist(onlyPl.id, ctx.currentTrack.id, ctx.currentTrack);
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `Añadida «${ctx.currentTrack.title}» a ${onlyPl.name}.`,
            `Added "${ctx.currentTrack.title}" to ${onlyPl.name}.`
          ),
        };
      }
      const choiceOptions: VyboClarificationOption[] = [
        ...ctx.playlists.slice(0, 4).map((pl) => {
          const firstTr = pl.trackIds[0] ? ctx.getTrackById(pl.trackIds[0]) : undefined;
          return {
            id: `add-pl-${pl.id}`,
            label: pl.name,
            subtitle: tx(
              lang,
              `${pl.trackIds.length} canciones`,
              `${pl.trackIds.length} tracks`
            ),
            artwork: firstTr?.officialArtwork || firstTr?.artwork,
            sourceLabel: 'VYBE',
            itemType: 'playlist' as const,
            payload: { playlistId: pl.id, playlistName: pl.name, isSpotifyPlaylist: false },
          };
        }),
        ...editableSpotifyPls.slice(0, 2).map((spPl) => ({
          id: `add-pl-${spPl.id}`,
          label: spPl.title,
          subtitle: tx(lang, `${spPl.trackCount} canciones`, `${spPl.trackCount} tracks`),
          artwork: spPl.artwork,
          sourceLabel: 'Spotify',
          itemType: 'playlist' as const,
          payload: { playlistId: spPl.id, playlistName: spPl.title, isSpotifyPlaylist: true },
        })),
      ].slice(0, 5);

      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          `¿A qué playlist quieres añadir «${ctx.currentTrack.title}»?`,
          `Which playlist should I add "${ctx.currentTrack.title}" to?`
        ),
        pendingClarification: {
          kind: 'playlist_choice',
          prompt: ctx.currentTrack.title,
          options: choiceOptions,
        },
        contextPatch: { awaitingField: 'playlist' },
      };
    }

    if (!plName) {
      if (action === 'open') {
        ctx.navigateTo('library', { libraryTab: 'playlists' });
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(lang, 'Abriendo tus playlists.', 'Opening your playlists.'),
        };
      }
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

    const matches = findMatchingPlaylists(plName, ctx);

    // If multiple user playlists tie closely, clarify with visual cards
    if (
      matches.length > 1 &&
      matches[0].score < 0.9 &&
      matches[0].score - matches[1].score < 0.08
    ) {
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          'Encontré varias playlists parecidas. ¿Cuál eliges?',
          'I found a few matching playlists. Which one?'
        ),
        pendingClarification: {
          kind: 'playlist_choice',
          prompt: plName,
          options: matches.slice(0, 4).map((m) => ({
            id: action === 'add_current' ? `add-pl-${m.id}` : `pl-${m.id}`,
            label: m.name,
            subtitle: tx(lang, `${m.trackCount} canciones`, `${m.trackCount} tracks`),
            artwork: m.artwork,
            sourceLabel: m.isSpotify ? 'Spotify' : 'VYBE',
            itemType: 'playlist',
            payload: {
              playlistId: m.id,
              playlistName: m.name,
              isSpotifyPlaylist: m.isSpotify,
            },
          })),
        },
      };
    }

    if (matches.length === 0) {
      if (action === 'play' && spConnected) {
        try {
          const spRes = await searchSpotifyCatalog(plName, 'playlists');
          const bestPl = spRes.playlists[0];
          if (bestPl) {
            const detail = await fetchSpotifyPlaylist(bestPl.id);
            const playable = detail.tracks.filter((t) => t.isPlayable !== false);
            if (playable.length > 0) {
              ctx.registerTracks(playable);
              ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
              return confirmPlaybackStarted(
                ctx,
                lang,
                playable[0].id,
                tx(
                  lang,
                  `Reproduciendo playlist ${detail.title}.`,
                  `Playing playlist ${detail.title}.`
                ),
                { lastPlaylistId: detail.id, lastPlaylistName: detail.title }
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
          `No encontré ninguna playlist llamada «${plName}».`,
          `I could not find a playlist named "${plName}".`
        ),
      };
    }

    const chosenMatch = matches[0];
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
      if (chosenMatch.isSpotify && chosenMatch.spotifyPlaylist) {
        if (!chosenMatch.spotifyPlaylist.canEdit || !ctx.currentTrack.spotifyUri) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              `La playlist «${chosenMatch.name}» de Spotify es de solo lectura.`,
              `Spotify playlist "${chosenMatch.name}" cannot be edited here.`
            ),
          };
        }
        try {
          await addTracksToSpotifyPlaylist(chosenMatch.id, [
            ctx.currentTrack.spotifyUri,
          ]);
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
      } else {
        ctx.addTrackToPlaylist(
          chosenMatch.id,
          ctx.currentTrack.id,
          ctx.currentTrack
        );
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Añadida «${ctx.currentTrack.title}» a ${chosenMatch.name}.`,
          `Added "${ctx.currentTrack.title}" to ${chosenMatch.name}.`
        ),
      };
    }

    if (action === 'add_query' && intent.trackQuery && !chosenMatch.isSpotify) {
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
            `No encontré «${intent.trackQuery}» para añadirla.`,
            `I could not find "${intent.trackQuery}" to add.`
          ),
        };
      }
      ctx.addTrackToPlaylist(chosenMatch.id, foundTrack.id, foundTrack);
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Añadida «${foundTrack.title}» a ${chosenMatch.name}.`,
          `Added "${foundTrack.title}" to ${chosenMatch.name}.`
        ),
      };
    }

    if (action === 'open') {
      ctx.setVisualMode('normal');
      ctx.navigateTo('playlist', { playlistId: chosenMatch.id });
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Abriendo playlist ${chosenMatch.name}.`,
          `Opening playlist ${chosenMatch.name}.`
        ),
        contextPatch: { lastPlaylistId: chosenMatch.id, lastPlaylistName: chosenMatch.name },
      };
    }

    return resolvePlaylistAndPlay(
      {
        id: chosenMatch.id,
        label: chosenMatch.name,
        itemType: 'playlist',
        payload: {
          playlistId: chosenMatch.id,
          playlistName: chosenMatch.name,
          isSpotifyPlaylist: chosenMatch.isSpotify,
        },
      },
      ctx,
      lang,
      intent.shuffle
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
        autoClose: false,
        message: tx(lang, 'Abriendo salas de escucha.', 'Opening listening rooms.'),
      };
    }

    if (rAction === 'open_mine') {
      let overview;
      try {
        overview = await fetchRoomsOverview();
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const userRooms = [...overview.myRooms, ...overview.activeRooms].filter(
        (r, idx, arr) => arr.findIndex((x) => x.id === r.id) === idx
      );
      if (userRooms.length === 0) {
        ctx.setVisualMode('normal');
        ctx.navigateTo('rooms');
        return {
          ok: true,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No tienes ninguna sala creada o activa todavía. Abrí Salas para que puedas crear una.',
            'You do not have a created or active room yet. I opened Rooms so you can create one.'
          ),
        };
      }
      if (userRooms.length === 1 || ctx.activeRoomId) {
        const targetRoom =
          userRooms.find((r) => r.id === ctx.activeRoomId) || userRooms[0];
        ctx.setActiveRoomId(targetRoom.id);
        ctx.setVisualMode('normal');
        ctx.navigateTo('rooms');
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `Abriendo tu sala «${targetRoom.title}».`,
            `Opening your room "${targetRoom.title}".`
          ),
          contextPatch: { lastRoomId: targetRoom.id, lastRoomTitle: targetRoom.title },
        };
      }
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          'Tienes varias salas. ¿Cuál quieres abrir?',
          'You have several rooms. Which one should I open?'
        ),
        pendingClarification: {
          kind: 'room_choice',
          prompt: 'rooms',
          options: userRooms.slice(0, 4).map((r) => {
            const onlineCount = r.participants.filter(
              (p) => p.status !== 'disconnected'
            ).length;
            const hostName =
              r.participants.find((p) => p.isHost)?.displayName || 'Host';
            return {
              id: `room-${r.id}`,
              label: r.title,
              subtitle: tx(
                lang,
                `${onlineCount} en línea · Código ${r.inviteCode}`,
                `${onlineCount} online · Code ${r.inviteCode}`
              ),
              sourceLabel: hostName,
              itemType: 'room',
              payload: { roomId: r.id, roomTitle: r.title, inviteCode: r.inviteCode },
            };
          }),
        },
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
        autoClose: false,
        message: tx(
          lang,
          `Sala «${data.room.title}» creada (${data.room.inviteCode}).`,
          `Room "${data.room.title}" created (${data.room.inviteCode}).`
        ),
        contextPatch: { lastRoomId: data.room.id, lastRoomTitle: data.room.title },
      };
    }

    if (rAction === 'join') {
      const code = (intent.inviteCode || '').trim().toUpperCase();
      const titleNeedle = (intent.roomTitle || intent.query || '').trim();

      if (!code && titleNeedle) {
        let overview;
        try {
          overview = await fetchRoomsOverview();
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }
        const allRooms = [...overview.activeRooms, ...overview.myRooms].filter(
          (r, idx, arr) => arr.findIndex((x) => x.id === r.id) === idx
        );
        const scored = allRooms
          .map((r) => ({ room: r, score: scoreStringMatch(titleNeedle, r.title) }))
          .filter((x) => x.score >= 0.45)
          .sort((a, b) => b.score - a.score);

        if (scored.length === 1 || (scored.length > 1 && scored[0].score >= 0.88)) {
          const hit = scored[0].room;
          ctx.setActiveRoomId(hit.id);
          ctx.setVisualMode('normal');
          ctx.navigateTo('rooms');
          return {
            ok: true,
            expression: 'success',
            autoClose: false,
            message: tx(
              lang,
              `Entrando en la sala «${hit.title}».`,
              `Entering room "${hit.title}".`
            ),
            contextPatch: { lastRoomId: hit.id, lastRoomTitle: hit.title },
          };
        }
        if (scored.length > 1) {
          return {
            ok: false,
            expression: 'confused',
            autoClose: false,
            message: tx(
              lang,
              'Hay varias salas con un nombre parecido. ¿A cuál entras?',
              'There are several matching rooms. Which one would you like to join?'
            ),
            pendingClarification: {
              kind: 'room_choice',
              prompt: titleNeedle,
              options: scored.slice(0, 4).map(({ room }) => {
                const hostName =
                  room.participants.find((p) => p.isHost)?.displayName || 'Host';
                return {
                  id: `room-${room.id}`,
                  label: room.title,
                  subtitle: `${hostName} · ${room.inviteCode}`,
                  itemType: 'room',
                  payload: {
                    roomId: room.id,
                    roomTitle: room.title,
                    inviteCode: room.inviteCode,
                  },
                };
              }),
            },
          };
        }
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré ninguna sala llamada «${titleNeedle}». Si tienes un código de invitación, dímelo.`,
            `I could not find a room named "${titleNeedle}". Share an invite code if you have one.`
          ),
        };
      }

      if (!code) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Cuál es el nombre o código de invitación de la sala?',
            'What is the room name or invite code?'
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
        autoClose: false,
        message: tx(
          lang,
          `Unido a «${data.room.title}».`,
          `Joined "${data.room.title}".`
        ),
        contextPatch: { lastRoomId: data.room.id, lastRoomTitle: data.room.title },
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
        res = await fetch(
          `/api/rooms/${encodeURIComponent(ctx.activeRoomId)}/leave`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'include',
            body: JSON.stringify({}),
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
        autoClose: false,
        message: tx(lang, 'Saliste de la sala.', 'Left the listening room.'),
      };
    }

    if (rAction === 'show_queue' || rAction === 'list_participants' || rAction === 'vote_current') {
      let targetRoomId = ctx.activeRoomId || ctx.conversationContext?.lastRoomId || null;
      if (!targetRoomId) {
        try {
          const overview = await fetchRoomsOverview();
          targetRoomId = overview.activeRooms[0]?.id || overview.myRooms[0]?.id || null;
        } catch {
          targetRoomId = null;
        }
      }
      if (!targetRoomId) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No estás en ninguna sala activa ahora mismo.',
            'You are not in an active listening room right now.'
          ),
        };
      }
      const room = await fetchRoomDetail(targetRoomId);
      if (!room) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No pude cargar los datos de la sala.',
            'Could not load the room details.'
          ),
        };
      }

      if (rAction === 'show_queue') {
        if (room.queue.length === 0) {
          return {
            ok: true,
            expression: 'idle',
            autoClose: false,
            message: tx(
              lang,
              `La cola compartida de «${room.title}» está vacía.`,
              `The shared queue in "${room.title}" is empty.`
            ),
            contextPatch: { lastRoomId: room.id, lastRoomTitle: room.title },
          };
        }
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `Cola compartida de «${room.title}» (${room.queue.length} canciones).`,
            `Shared queue in "${room.title}" (${room.queue.length} tracks).`
          ),
          resultCards: room.queue.slice(0, 5).map((q) =>
            trackToResultCard(q.track, {
              subtitle: `${q.track.artistName} · ${q.addedByName}`,
            })
          ),
          contextPatch: { lastRoomId: room.id, lastRoomTitle: room.title },
        };
      }

      if (rAction === 'list_participants') {
        const names = room.participants.map((p) =>
          p.isHost ? `${p.displayName} (host)` : p.displayName
        );
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `En «${room.title}» (${names.length}): ${names.join(', ')}.`,
            `In "${room.title}" (${names.length}): ${names.join(', ')}.`
          ),
          contextPatch: { lastRoomId: room.id, lastRoomTitle: room.title },
        };
      }

      // vote_current
      if (!room.permissions.votingEnabled) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `Las votaciones están desactivadas por el anfitrión en «${room.title}».`,
            `Voting is disabled by the host in "${room.title}".`
          ),
        };
      }
      const targetItem =
        room.queue.find((q) => q.track.id === room.playback.currentTrack?.id) ||
        room.queue[0];
      if (!targetItem) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay canciones en la cola compartida para votar.',
            'There are no songs in the shared queue to vote on.'
          ),
        };
      }
      const voteRes = await fetch(
        `/api/rooms/${encodeURIComponent(room.id)}/queue/${encodeURIComponent(targetItem.id)}/vote`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({
            vote: intent.voteValue === 'down' ? 'down' : 'up',
          }),
        }
      );
      if (!voteRes.ok) {
        const errData = (await voteRes.json().catch(() => null)) as {
          message?: string;
        } | null;
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            errData?.message ||
            tx(lang, 'No pude registrar tu voto.', 'Could not submit your vote.'),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Voto registrado para «${targetItem.track.title}».`,
          `Voted for "${targetItem.track.title}".`
        ),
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
        const d = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            d?.message ||
            tx(
              lang,
              'No pude añadir esa canción a la sala (verifica si la cola está bloqueada o reservada al anfitrión).',
              'Could not add that track to the room (check if the queue is locked or host-only).'
            ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `«${ctx.currentTrack.title}» añadida a la cola de la sala.`,
          `Added "${ctx.currentTrack.title}" to the room queue.`
        ),
      };
    }
  }

  // 10. Replay Query & Interactive Result Cards
  if (intent.action === 'replay_query') {
    const focus = intent.replayFocus || 'summary';

    if (focus === 'top_favorites') {
      const favTracks = ctx.favorites
        .map((id) => ctx.getTrackById(id))
        .filter((t): t is Track => Boolean(t))
        .slice(0, 5);
      if (favTracks.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'Todavía no tienes canciones en Favoritos.',
            'You have no favorite songs saved yet.'
          ),
        };
      }
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Aquí tienes tus ${favTracks.length} canciones favoritas.`,
          `Here are your top ${favTracks.length} favorite songs.`
        ),
        resultCards: favTracks.map((t) => trackToResultCard(t)),
      };
    }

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
        : summary.rankings?.artistsAllTime?.length
          ? summary.rankings.artistsAllTime
          : summary.topArtists || [];
    const rankedTracks =
      range === '7d' && summary.rankings?.tracksThisWeek?.length
        ? summary.rankings.tracksThisWeek
        : summary.rankings?.tracksAllTime?.length
          ? summary.rankings.tracksAllTime
          : summary.topTracks || [];

    const topArtist = rankedArtists[0];
    const topTrack = rankedTracks[0];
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

    if (focus === 'top_track' && topTrack) {
      const resolvedTrack = await resolveTrackObject(
        topTrack.trackId,
        topTrack.title,
        topTrack.artistName,
        ctx,
        spConnected
      );
      const card: VyboResultCard = {
        kind: 'track',
        id: `replay-trk-${topTrack.trackId}`,
        title: topTrack.title,
        subtitle: topTrack.artistName,
        albumTitle: topTrack.albumTitle,
        artwork:
          resolvedTrack?.officialArtwork ||
          resolvedTrack?.artwork ||
          topTrack.artwork,
        sourceLabel:
          topTrack.sourceType === 'local' ? 'Local' : 'Spotify',
        playCount: topTrack.plays,
        listenedMinutes: Math.max(1, Math.round(topTrack.listenedMs / 60_000)),
        track: resolvedTrack || undefined,
        trackId: resolvedTrack?.id || topTrack.trackId,
        artistName: topTrack.artistName,
      };
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu canción más escuchada es «${topTrack.title}» de ${topTrack.artistName} (${topTrack.plays} reproducciones).`,
          `Your most played song is "${topTrack.title}" by ${topTrack.artistName} (${topTrack.plays} plays).`
        ),
        resultCards: [card],
        contextPatch: {
          lastTrackId: card.trackId,
          lastTrackTitle: topTrack.title,
          lastArtist: topTrack.artistName,
        },
      };
    }

    if (focus === 'top_artist' && topArtist) {
      let artistArtwork = topArtist.artwork;
      if (!artistArtwork && spConnected) {
        try {
          const spA = await searchSpotifyCatalog(topArtist.artistName, 'artists');
          artistArtwork = spA.artists[0]?.artwork || '';
        } catch {
          // Ignore optional artwork lookup failure
        }
      }
      const card: VyboResultCard = {
        kind: 'artist',
        id: `replay-art-${topArtist.artistId || topArtist.artistName}`,
        title: topArtist.artistName,
        subtitle: tx(
          lang,
          `${topArtist.plays} reproducciones · ${Math.max(1, Math.round(topArtist.listenedMs / 60_000))} min`,
          `${topArtist.plays} plays · ${Math.max(1, Math.round(topArtist.listenedMs / 60_000))} min`
        ),
        artwork: artistArtwork,
        playCount: topArtist.plays,
        listenedMinutes: Math.max(1, Math.round(topArtist.listenedMs / 60_000)),
        artistId: topArtist.artistId,
        artistName: topArtist.artistName,
      };
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu artista #1 es ${topArtist.artistName} (${Math.max(1, Math.round(topArtist.listenedMs / 60_000))} min · ${topArtist.plays} reproducciones).`,
          `Your #1 artist is ${topArtist.artistName} (${Math.max(1, Math.round(topArtist.listenedMs / 60_000))} min · ${topArtist.plays} plays).`
        ),
        resultCards: [card],
        contextPatch: { lastArtist: topArtist.artistName },
      };
    }

    if (focus === 'top_artists' && rankedArtists.length > 0) {
      const cards: VyboResultCard[] = rankedArtists.slice(0, 5).map((a) => ({
        kind: 'artist',
        id: `replay-art-${a.artistId || a.artistName}`,
        title: a.artistName,
        subtitle: tx(
          lang,
          `${a.plays} reproducciones · ${Math.max(1, Math.round(a.listenedMs / 60_000))} min`,
          `${a.plays} plays · ${Math.max(1, Math.round(a.listenedMs / 60_000))} min`
        ),
        artwork: a.artwork,
        playCount: a.plays,
        listenedMinutes: Math.max(1, Math.round(a.listenedMs / 60_000)),
        artistId: a.artistId,
        artistName: a.artistName,
      }));
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tus artistas más escuchados (${range === '7d' ? 'últimos 7 días' : 'Replay'}):`,
          `Your most listened artists (${range === '7d' ? 'last 7 days' : 'Replay'}):`
        ),
        resultCards: cards,
        contextPatch: { lastArtist: rankedArtists[0].artistName },
      };
    }

    if (focus === 'streak') {
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Tu racha actual es de ${streak} días seguidos escuchando (${totalMin} min en total).`,
          `Your current listening streak is ${streak} days (${totalMin} min total).`
        ),
      };
    }

    // Default / top_tracks / weekly summary -> interactive top tracks cards
    const cards: VyboResultCard[] = await Promise.all(
      rankedTracks.slice(0, 5).map(async (item) => {
        const resolvedTrack = await resolveTrackObject(
          item.trackId,
          item.title,
          item.artistName,
          ctx,
          spConnected
        );
        return {
          kind: 'track' as const,
          id: `replay-trk-${item.trackId}`,
          title: item.title,
          subtitle: item.artistName,
          albumTitle: item.albumTitle,
          artwork:
            resolvedTrack?.officialArtwork ||
            resolvedTrack?.artwork ||
            item.artwork,
          sourceLabel: item.sourceType === 'local' ? 'Local' : 'Spotify',
          playCount: item.plays,
          listenedMinutes: Math.max(1, Math.round(item.listenedMs / 60_000)),
          track: resolvedTrack || undefined,
          trackId: resolvedTrack?.id || item.trackId,
          artistName: item.artistName,
        };
      })
    );

    return {
      ok: true,
      expression: 'success',
      autoClose: false,
      message: tx(
        lang,
        `Llevas ${totalMin} min${topArtist ? ` · #1: ${topArtist.artistName}` : ''}${topTrack ? ` · «${topTrack.title}»` : ''}.`,
        `${totalMin} min listened${topArtist ? ` · #1: ${topArtist.artistName}` : ''}${topTrack ? ` · "${topTrack.title}"` : ''}.`
      ),
      resultCards: cards,
      contextPatch: topTrack
        ? {
            lastTrackId: topTrack.trackId,
            lastTrackTitle: topTrack.title,
            lastArtist: topTrack.artistName,
          }
        : undefined,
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
              `No encontré «${q}» para añadir a la cola.`,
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
        const d = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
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
        autoClose: false,
        message: tx(
          lang,
          `«${targetTrack.title}» añadida a la sala.`,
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
      autoClose: false,
      message:
        intent.queueMode === 'next'
          ? tx(
              lang,
              `«${targetTrack.title}» sonará a continuación.`,
              `"${targetTrack.title}" will play next.`
            )
          : tx(
              lang,
              `«${targetTrack.title}» añadida a la cola.`,
              `Added "${targetTrack.title}" to queue.`
            ),
    };
  }

  // 11b. Dedicated Podcast Actions (Discovery, Playback, Subscriptions, Saved, Video, Speed, Progress, Replay)
  if (intent.action === 'podcast_action') {
    const pAction = intent.podcastAction || 'open_library';
    const pQuery = (intent.podcastQuery || intent.query || '').trim();

    const getLib = async (): Promise<PodcastLibraryResponse | null> => {
      if (ctx.podcastLibrary) return ctx.podcastLibrary;
      if (ctx.refreshPodcastLibrary) return await ctx.refreshPodcastLibrary();
      return null;
    };

    const resolveActiveShow = async (): Promise<PodcastShowSummary | null> => {
      const activePodcastId =
        ctx.currentTrack?.sourceType === 'podcast'
          ? ctx.currentTrack.podcastId || ctx.conversationContext?.lastPodcastId
          : ctx.conversationContext?.lastPodcastId;
      const activeFeedUrl =
        ctx.currentTrack?.sourceType === 'podcast'
          ? ctx.currentTrack.feedUrl
          : undefined;

      if (pQuery) {
        const lib = await getLib();
        const followedHit = lib?.followed.find(
          (f) => scoreStringMatch(pQuery, f.title) >= 0.55
        );
        if (followedHit) {
          return followedToPodcastShow(followedHit);
        }
        const searchRes = await searchPodcastsApi(pQuery, { limit: 6 });
        if (searchRes.shows.length > 0) {
          const ranked = [...searchRes.shows].sort(
            (a, b) => scoreStringMatch(pQuery, b.title) - scoreStringMatch(pQuery, a.title)
          );
          return ranked[0];
        }
        if (searchRes.episodes.length > 0) {
          const ep = searchRes.episodes[0];
          return {
            id: ep.podcastId,
            title: ep.podcastTitle,
            publisher: ep.publisher || '',
            description: '',
            artwork: ep.artwork,
            feedUrl: ep.feedUrl,
            categories: ep.categories || [],
            episodeCount: null,
          };
        }
        return null;
      }

      if (activePodcastId || activeFeedUrl) {
        const lib = await getLib();
        const followed = lib?.followed.find((f) => f.podcastId === activePodcastId);
        if (followed) {
          return followedToPodcastShow(followed);
        }
        if (ctx.currentTrack?.sourceType === 'podcast') {
          return {
            id: ctx.currentTrack.podcastId || ctx.currentTrack.albumId || ctx.currentTrack.id,
            title: ctx.currentTrack.podcastTitle || ctx.currentTrack.albumTitle || ctx.currentTrack.artistName,
            publisher: ctx.currentTrack.artistName,
            description: ctx.currentTrack.episodeDescription || '',
            artwork: ctx.currentTrack.officialArtwork || ctx.currentTrack.artwork,
            feedUrl: ctx.currentTrack.feedUrl || '',
            categories: [],
            episodeCount: null,
          };
        }
      }
      return null;
    };

    if (pAction === 'open_library') {
      ctx.setVisualMode('normal');
      ctx.setPodcastSearchQuery?.('');
      ctx.setRequestedPodcastSection?.(null);
      ctx.navigateTo('podcasts');
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(lang, 'Abriendo Podcasts.', 'Opening Podcasts.'),
      };
    }

    if (pAction === 'open_following') {
      ctx.setVisualMode('normal');
      ctx.setPodcastSearchQuery?.('');
      ctx.setRequestedPodcastSection?.('following');
      ctx.navigateTo('podcasts');
      const lib = await getLib();
      const followed = lib?.followed || [];
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message:
          followed.length > 0
            ? tx(
                lang,
                `Sigues ${followed.length} ${followed.length === 1 ? 'podcast' : 'podcasts'}.`,
                `You follow ${followed.length} ${followed.length === 1 ? 'podcast' : 'podcasts'}.`
              )
            : tx(
                lang,
                'Abriendo Podcasts seguidos. Aún no sigues ninguno.',
                'Opening followed podcasts. You are not following any shows yet.'
              ),
        resultCards: followed
          .slice(0, 5)
          .map((f) => podcastShowToResultCard(followedToPodcastShow(f), lang)),
      };
    }

    if (pAction === 'open_saved') {
      ctx.setVisualMode('normal');
      ctx.setPodcastSearchQuery?.('');
      ctx.setRequestedPodcastSection?.('saved');
      ctx.navigateTo('podcasts');
      const lib = await getLib();
      const saved = lib?.savedEpisodes || [];
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message:
          saved.length > 0
            ? tx(
                lang,
                `Tienes ${saved.length} ${saved.length === 1 ? 'episodio guardado' : 'episodios guardados'}.`,
                `You have ${saved.length} saved ${saved.length === 1 ? 'episode' : 'episodes'}.`
              )
            : tx(
                lang,
                'Abriendo tus episodios guardados. Todavía no has guardado ninguno.',
                'Opening saved episodes. You have no saved episodes yet.'
              ),
        resultCards: saved
          .slice(0, 5)
          .map((s) => podcastEpisodeToResultCard(savedRecordToPodcastEpisode(s), lang)),
      };
    }

    if (pAction === 'open_replay') {
      ctx.setVisualMode('normal');
      ctx.setRequestedReplayCategory?.('podcasts');
      ctx.navigateTo('replay');
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          'Abriendo tus estadísticas de Podcasts en Replay.',
          'Opening your Podcast statistics in Replay.'
        ),
      };
    }

    if (pAction === 'search') {
      if (!pQuery) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Qué podcast, tema, creador o episodio quieres buscar?',
            'Which podcast, topic, creator, or episode would you like to search for?'
          ),
        };
      }
      let searchRes;
      try {
        searchRes = await searchPodcastsApi(pQuery, { limit: 10 });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      ctx.setVisualMode('normal');
      ctx.setPodcastSearchQuery?.(pQuery);
      ctx.navigateTo('podcasts');

      const cards: VyboResultCard[] = [
        ...searchRes.shows.slice(0, 3).map((s) => podcastShowToResultCard(s, lang)),
        ...searchRes.episodes.slice(0, 3).map((ep) => podcastEpisodeToResultCard(ep, lang)),
      ].slice(0, 5);

      if (cards.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré podcasts ni episodios sobre «${pQuery}».`,
            `I could not find any podcasts or episodes for "${pQuery}".`
          ),
        };
      }

      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Encontré ${searchRes.shows.length} podcasts y ${searchRes.episodes.length} episodios sobre «${pQuery}».`,
          `Found ${searchRes.shows.length} podcasts and ${searchRes.episodes.length} episodes for "${pQuery}".`
        ),
        resultCards: cards,
        contextPatch: searchRes.shows[0]
          ? {
              lastPodcastId: searchRes.shows[0].id,
              lastPodcastTitle: searchRes.shows[0].title,
            }
          : undefined,
      };
    }

    if (pAction === 'open_detail') {
      let show: PodcastShowSummary | null = null;
      try {
        show = await resolveActiveShow();
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!show) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            pQuery ? `No encontré el podcast «${pQuery}».` : 'No sé qué podcast abrir.',
            pQuery ? `I could not find podcast "${pQuery}".` : 'I am not sure which podcast to open.'
          ),
        };
      }
      ctx.setVisualMode('normal');
      ctx.navigateTo('podcast', { podcastId: show.id, podcastFeedUrl: show.feedUrl });
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(lang, `Abriendo «${show.title}».`, `Opening "${show.title}".`),
        contextPatch: { lastPodcastId: show.id, lastPodcastTitle: show.title },
      };
    }

    if (pAction === 'play_latest' || pAction === 'play_another') {
      let show: PodcastShowSummary | null = null;
      try {
        show = await resolveActiveShow();
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!show) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            pQuery
              ? `No encontré ningún podcast llamado «${pQuery}».`
              : 'Dime el nombre del podcast para buscar un episodio.',
            pQuery
              ? `I could not find a podcast named "${pQuery}".`
              : 'Tell me the podcast name to find an episode.'
          ),
        };
      }

      let detail;
      try {
        detail = await fetchPodcastDetailApi({
          podcastId: show.id,
          feedUrl: show.feedUrl,
        });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }

      const playable = detail.episodes.filter((ep) => ep.playable && Boolean(ep.enclosureUrl));
      if (playable.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `«${detail.show.title}» no tiene episodios con audio reproducible.`,
            `"${detail.show.title}" has no playable episodes available.`
          ),
        };
      }

      const excludeId =
        pAction === 'play_another'
          ? ctx.currentTrack?.sourceType === 'podcast'
            ? ctx.currentTrack.id
            : ctx.conversationContext?.lastEpisodeId
          : undefined;

      const chosen =
        (excludeId ? playable.find((ep) => ep.id !== excludeId) : playable[0]) ||
        playable[0];

      if (ctx.playPodcastEpisode) {
        await ctx.playPodcastEpisode(chosen, playable, false);
      } else {
        const tr = episodeToPlayableTrack(chosen);
        ctx.registerTracks([tr]);
        ctx.playTrack(tr.id, undefined, tr);
      }

      return confirmPlaybackStarted(
        ctx,
        lang,
        chosen.id,
        tx(
          lang,
          `Reproduciendo «${chosen.title}» de ${detail.show.title}.`,
          `Playing "${chosen.title}" from ${detail.show.title}.`
        ),
        {
          lastPodcastId: detail.show.id,
          lastPodcastTitle: detail.show.title,
          lastEpisodeId: chosen.id,
          lastEpisodeTitle: chosen.title,
          lastTrackId: chosen.id,
          lastTrackTitle: chosen.title,
        }
      );
    }

    if (pAction === 'continue_listening') {
      const lib = await getLib();
      const entry = lib?.continueListening?.find(
        (p) => !p.completed && Boolean(p.enclosureUrl)
      );
      if (!entry) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No tienes ningún episodio de podcast sin terminar en tu historial.',
            'You do not have any unfinished podcast episodes right now.'
          ),
        };
      }
      const ep = progressRecordToPodcastEpisode(entry);
      if (ctx.playPodcastEpisode) {
        await ctx.playPodcastEpisode(ep, [ep], true);
      } else {
        const tr = episodeToPlayableTrack(ep);
        ctx.registerTracks([tr]);
        ctx.playTrack(tr.id, undefined, tr);
      }
      const resumeAt = formatDurationShort(entry.positionSec);
      return confirmPlaybackStarted(
        ctx,
        lang,
        ep.id,
        tx(
          lang,
          `Continuando «${ep.title}» desde ${resumeAt}.`,
          `Resuming "${ep.title}" from ${resumeAt}.`
        ),
        {
          lastPodcastId: entry.podcastId,
          lastPodcastTitle: ep.podcastTitle,
          lastEpisodeId: entry.episodeId,
          lastEpisodeTitle: ep.title,
          lastTrackId: entry.episodeId,
          lastTrackTitle: ep.title,
        }
      );
    }

    if (pAction === 'follow' || pAction === 'unfollow') {
      let show: PodcastShowSummary | null = null;
      try {
        show = await resolveActiveShow();
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      if (!show) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            'No hay ningún podcast seleccionado o sonando ahora mismo.',
            'No podcast is currently playing or selected.'
          ),
        };
      }
      if (pAction === 'follow') {
        const okFollow = ctx.followPodcastShow ? await ctx.followPodcastShow(show) : false;
        return {
          ok: okFollow,
          expression: okFollow ? 'success' : 'worried',
          autoClose: false,
          message: okFollow
            ? tx(lang, `Ahora sigues a «${show.title}».`, `Following "${show.title}".`)
            : tx(lang, `No pude seguir a «${show.title}».`, `Could not follow "${show.title}".`),
          contextPatch: okFollow
            ? { lastPodcastId: show.id, lastPodcastTitle: show.title }
            : undefined,
        };
      } else {
        const okUnfollow = ctx.unfollowPodcastShow
          ? await ctx.unfollowPodcastShow(show.id)
          : false;
        return {
          ok: okUnfollow,
          expression: okUnfollow ? 'success' : 'worried',
          autoClose: false,
          message: okUnfollow
            ? tx(lang, `Dejaste de seguir a «${show.title}».`, `Unfollowed "${show.title}".`)
            : tx(lang, `No pude dejar de seguir a «${show.title}».`, `Could not unfollow "${show.title}".`),
        };
      }
    }

    if (pAction === 'save_episode' || pAction === 'unsave_episode') {
      const activeEp =
        ctx.currentTrack?.sourceType === 'podcast'
          ? trackToPodcastFallbackEpisode(ctx.currentTrack)
          : undefined;
      if (!activeEp) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay ningún episodio de podcast reproduciéndose ahora.',
            'No podcast episode is playing right now.'
          ),
        };
      }
      if (pAction === 'save_episode') {
        const okSave = ctx.savePodcastEpisodeAction
          ? await ctx.savePodcastEpisodeAction(activeEp)
          : false;
        return {
          ok: okSave,
          expression: okSave ? 'success' : 'worried',
          autoClose: false,
          message: okSave
            ? tx(lang, `Episodio «${activeEp.title}» guardado.`, `Saved episode "${activeEp.title}".`)
            : tx(lang, 'No pude guardar este episodio.', 'Could not save this episode.'),
        };
      } else {
        const okUnsave = ctx.unsavePodcastEpisodeAction
          ? await ctx.unsavePodcastEpisodeAction(activeEp.id)
          : false;
        return {
          ok: okUnsave,
          expression: okUnsave ? 'success' : 'worried',
          autoClose: false,
          message: okUnsave
            ? tx(
                lang,
                `Episodio «${activeEp.title}» quitado de guardados.`,
                `Removed "${activeEp.title}" from saved episodes.`
              )
            : tx(lang, 'No pude quitar este episodio de guardados.', 'Could not remove saved episode.'),
        };
      }
    }

    if (pAction === 'set_speed') {
      const rawSpeed = typeof intent.playbackSpeed === 'number' ? intent.playbackSpeed : 1;
      const clamped = Math.round(Math.max(0.75, Math.min(2, rawSpeed)) * 100) / 100;
      ctx.setPodcastPlaybackSpeed?.(clamped);
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Velocidad de reproducción ajustada a ${clamped}x.`,
          `Playback speed set to ${clamped}x.`
        ),
      };
    }

    if (pAction === 'current_position' || pAction === 'remaining_time') {
      if (!ctx.currentTrack || ctx.currentTrack.sourceType !== 'podcast') {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay ningún episodio de podcast cargado ahora mismo.',
            'There is no podcast episode loaded right now.'
          ),
        };
      }
      const snap = ctx.getPlaybackTimingSnapshot();
      const pos = Math.max(0, snap.currentTime || 0);
      const dur = Math.max(0, ctx.duration || snap.duration || ctx.currentTrack.duration || 0);
      const left = dur > 0 ? Math.max(0, dur - pos) : 0;

      if (pAction === 'current_position') {
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message:
            dur > 0
              ? tx(
                  lang,
                  `Vas por el ${formatDurationShort(pos)} de ${formatDurationShort(dur)} en «${ctx.currentTrack.title}».`,
                  `You are at ${formatDurationShort(pos)} of ${formatDurationShort(dur)} in "${ctx.currentTrack.title}".`
                )
              : tx(
                  lang,
                  `Llevas ${formatDurationShort(pos)} de «${ctx.currentTrack.title}».`,
                  `You are at ${formatDurationShort(pos)} in "${ctx.currentTrack.title}".`
                ),
        };
      }

      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message:
          dur > 0
            ? tx(
                lang,
                `Quedan ${formatDurationShort(left)} para que termine «${ctx.currentTrack.title}».`,
                `${formatDurationShort(left)} remaining in "${ctx.currentTrack.title}".`
              )
            : tx(
                lang,
                `La duración total de «${ctx.currentTrack.title}» no está disponible todavía.`,
                `Total duration for "${ctx.currentTrack.title}" is not available yet.`
              ),
      };
    }

    const activateVideoForTrack = async (
      targetTrack: Track,
      fallbackEpisode?: PodcastEpisode
    ): Promise<VyboExecutionResult> => {
      const wantAudio = intent.podcastQuery === 'audio';
      if (wantAudio) {
        ctx.setPodcastMediaMode?.('audio');
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(lang, 'Cambiado a solo audio.', 'Switched to audio mode.'),
        };
      }

      ctx.setVisualMode('normal');
      ctx.navigateTo('home');
      ctx.closeMobileNowPlaying?.();
      ctx.setPodcastMediaMode?.('video');

      const res = ctx.resolveVideoForCurrentPodcast
        ? await ctx.resolveVideoForCurrentPodcast(targetTrack)
        : null;

      if (res) {
        if (
          res.selectionRequired &&
          res.youtubeCandidates.length > 0 &&
          !res.sources.some((s) => s.type !== 'youtube')
        ) {
          const epObj =
            fallbackEpisode || trackToPodcastFallbackEpisode(targetTrack);
          return {
            ok: true,
            expression: 'confused',
            autoClose: false,
            message: tx(
              lang,
              `Encontré ${res.youtubeCandidates.length} vídeos posibles para «${targetTrack.title}». Elige cuál reproducir.`,
              `I found ${res.youtubeCandidates.length} possible videos for "${targetTrack.title}". Choose which one to play.`
            ),
            resultCards: res.youtubeCandidates
              .slice(0, 5)
              .map((src) =>
                videoSourceToResultCard(
                  src,
                  targetTrack.title,
                  targetTrack.artwork,
                  epObj
                )
              ),
            pendingClarification: {
              kind: 'podcast_choice',
              prompt: 'video_source',
              options: res.youtubeCandidates
                .slice(0, 5)
                .map((src) =>
                  videoSourceToOption(
                    src,
                    targetTrack.title,
                    targetTrack.artwork,
                    epObj
                  )
                ),
            },
          };
        }

        if (res.hasPlayableVideo) {
          return {
            ok: true,
            expression: 'success',
            autoClose: false,
            message: tx(
              lang,
              `Reproduciendo el vídeo de «${targetTrack.title}».`,
              `Playing video for "${targetTrack.title}".`
            ),
            contextPatch: {
              lastPodcastId: targetTrack.podcastId || targetTrack.albumId,
              lastPodcastTitle:
                targetTrack.podcastTitle || targetTrack.albumTitle,
              lastEpisodeId: targetTrack.id,
              lastEpisodeTitle: targetTrack.title,
            },
          };
        }

        ctx.setPodcastMediaMode?.('audio');
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            res.notice ||
            tx(
              lang,
              `No encontré una fuente de vídeo oficial disponible para «${targetTrack.title}».`,
              `No playable official video stream was found for "${targetTrack.title}".`
            ),
        };
      }

      // Fallback when resolveVideoForCurrentPodcast is omitted (e.g. standalone unit checks)
      const hasInlineVideo = Boolean(
        targetTrack.videoUrl ||
          targetTrack.youtubeVideoId ||
          targetTrack.spotifyEpisodeUri ||
          (targetTrack.videoSources && targetTrack.videoSources.length > 0)
      );
      if (!hasInlineVideo) {
        ctx.setPodcastMediaMode?.('audio');
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `Este episodio («${targetTrack.title}») no incluye vídeo; solo audio disponible.`,
            `This episode ("${targetTrack.title}") does not have a video stream available.`
          ),
        };
      }

      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: tx(
          lang,
          `Reproduciendo el vídeo de «${targetTrack.title}».`,
          `Playing video for "${targetTrack.title}".`
        ),
      };
    };

    if (pAction === 'play_video') {
      if (ctx.currentTrack?.sourceType === 'podcast') {
        return activateVideoForTrack(ctx.currentTrack);
      }

      if (!pQuery || pQuery === 'audio') {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay ningún episodio de podcast reproduciéndose ahora.',
            'No podcast episode is playing right now.'
          ),
        };
      }
      // Fall through cleanly if user asked to play video of a named show/episode
    }

    if (pAction === 'find_video' || (pAction === 'play_video' && pQuery)) {
      if (pQuery && pQuery !== 'audio') {
        let searchRes;
        try {
          searchRes = await searchPodcastsApi(pQuery, { limit: 6 });
        } catch (err) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: formatMusicProviderError(err, lang),
          };
        }

        let targetEp: PodcastEpisode | null =
          searchRes.episodes.find((ep) => ep.hasVideo) ||
          searchRes.episodes[0] ||
          null;

        if (!targetEp && searchRes.shows.length > 0) {
          try {
            const det = await fetchPodcastDetailApi({
              podcastId: searchRes.shows[0].id,
              feedUrl: searchRes.shows[0].feedUrl,
            });
            targetEp =
              det.episodes.find((ep) => ep.playable && ep.hasVideo) ||
              det.episodes.find((ep) => ep.playable) ||
              null;
          } catch {
            // Keep null -> report honestly below
          }
        }

        if (!targetEp) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message: tx(
              lang,
              `No encontré episodios para «${pQuery}».`,
              `I could not find any podcast episodes for "${pQuery}".`
            ),
          };
        }

        const res = await resolvePodcastEpisodeVideoApi({
          episodeId: targetEp.id,
          podcastId: targetEp.podcastId,
          podcastTitle: targetEp.podcastTitle,
          episodeTitle: targetEp.title,
          publisher: targetEp.publisher,
          feedUrl: targetEp.feedUrl,
          durationSec: targetEp.durationSec,
          publishedAt: targetEp.publishedAt ?? null,
          videoUrl: targetEp.videoUrl,
          videoType: targetEp.videoType,
          youtubeVideoId: targetEp.youtubeVideoId,
          spotifyEpisodeUri: targetEp.spotifyEpisodeUri,
          videoSources: targetEp.videoSources,
        });

        const sources =
          res.sources.length > 0 ? res.sources : res.youtubeCandidates;
        if (!res.hasPlayableVideo && sources.length === 0) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message:
              res.notice ||
              tx(
                lang,
                `No encontré una versión en vídeo disponible para «${targetEp.title}».`,
                `No video version was found for "${targetEp.title}".`
              ),
          };
        }

        const cards = sources
          .slice(0, 5)
          .map((src) =>
            videoSourceToResultCard(
              src,
              targetEp!.title,
              targetEp!.artwork,
              targetEp!
            )
          );
        const options = sources
          .slice(0, 5)
          .map((src) =>
            videoSourceToOption(
              src,
              targetEp!.title,
              targetEp!.artwork,
              targetEp!
            )
          );

        if (sources.length === 1 && pAction === 'play_video') {
          if (ctx.playPodcastEpisode) {
            await ctx.playPodcastEpisode(targetEp, [targetEp], true, {
              startInVideo: true,
            });
          } else {
            const tr = episodeToPlayableTrack(targetEp);
            ctx.registerTracks([tr]);
            ctx.playTrack(tr.id, undefined, tr);
            ctx.setPodcastMediaMode?.('video');
          }
          ctx.selectPodcastVideoSource?.(sources[0].id);
          ctx.setVisualMode('normal');
          ctx.navigateTo('home');
          ctx.closeMobileNowPlaying?.();
          return {
            ok: true,
            expression: 'success',
            autoClose: false,
            message: tx(
              lang,
              `Reproduciendo en vídeo «${targetEp.title}».`,
              `Playing "${targetEp.title}" in video mode.`
            ),
            resultCards: cards,
          };
        }

        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `Encontré ${sources.length} ${sources.length === 1 ? 'vídeo disponible' : 'vídeos disponibles'} para «${targetEp.title}».`,
            `Found ${sources.length} video ${sources.length === 1 ? 'source' : 'sources'} for "${targetEp.title}".`
          ),
          resultCards: cards,
          pendingClarification:
            options.length > 0
              ? {
                  kind: 'podcast_choice',
                  prompt: 'video_source',
                  options,
                }
              : undefined,
        };
      }

      if (!ctx.currentTrack || ctx.currentTrack.sourceType !== 'podcast') {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            'Dime de qué episodio o podcast quieres buscar el vídeo.',
            'Tell me which podcast or episode video you want me to find.'
          ),
        };
      }
      return activateVideoForTrack(ctx.currentTrack);
    }

    if (pAction === 'play_latest_video') {
      let show: PodcastShowSummary | null = null;
      try {
        show = await resolveActiveShow();
        if (!show && !pQuery) {
          const lib = await getLib();
          if (lib?.followed && lib.followed.length > 0) {
            show = followedToPodcastShow(lib.followed[0]);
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

      if (!show) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            pQuery
              ? `No encontré ningún podcast llamado «${pQuery}».`
              : 'Dime qué podcast quieres ver en vídeo.',
            pQuery
              ? `I could not find a podcast named "${pQuery}".`
              : 'Tell me which podcast you want to watch in video mode.'
          ),
        };
      }

      let detail;
      try {
        detail = await fetchPodcastDetailApi({
          podcastId: show.id,
          feedUrl: show.feedUrl,
        });
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }

      const playable = detail.episodes.filter(
        (ep) => ep.playable && Boolean(ep.enclosureUrl || ep.videoUrl)
      );
      if (playable.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `«${detail.show.title}» no tiene episodios reproducibles.`,
            `"${detail.show.title}" has no playable episodes.`
          ),
        };
      }

      const chosen = playable.find((ep) => ep.hasVideo) || playable[0];
      if (ctx.playPodcastEpisode) {
        await ctx.playPodcastEpisode(chosen, playable, false, {
          startInVideo: true,
        });
      } else {
        const tr = episodeToPlayableTrack(chosen);
        ctx.registerTracks([tr]);
        ctx.playTrack(tr.id, undefined, tr);
        ctx.setPodcastMediaMode?.('video');
      }

      return activateVideoForTrack(episodeToPlayableTrack(chosen), chosen);
    }

    if (pAction === 'resume_video') {
      if (ctx.currentTrack?.sourceType === 'podcast') {
        if (!ctx.isPlaying) {
          ctx.togglePlay();
        }
        return activateVideoForTrack(ctx.currentTrack);
      }

      const lib = await getLib();
      const entry = lib?.continueListening?.find(
        (p) => !p.completed && Boolean(p.enclosureUrl)
      );
      if (!entry) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No tienes ningún episodio de podcast para continuar en vídeo.',
            'You do not have an unfinished podcast episode to resume in video.'
          ),
        };
      }
      const ep = progressRecordToPodcastEpisode(entry);
      if (ctx.playPodcastEpisode) {
        await ctx.playPodcastEpisode(ep, [ep], true, { startInVideo: true });
      } else {
        const tr = episodeToPlayableTrack(ep);
        ctx.registerTracks([tr]);
        ctx.playTrack(tr.id, undefined, tr);
        ctx.setPodcastMediaMode?.('video');
      }
      return activateVideoForTrack(episodeToPlayableTrack(ep), ep);
    }

    if (pAction === 'minimize_video' || pAction === 'expand_video') {
      const wantCompact = pAction === 'minimize_video';
      if (!ctx.currentTrack || ctx.currentTrack.sourceType !== 'podcast') {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            'No hay ningún episodio de podcast reproduciéndose ahora.',
            'No podcast episode is playing right now.'
          ),
        };
      }

      if (ctx.podcastMediaMode !== 'video') {
        const res = ctx.resolveVideoForCurrentPodcast
          ? await ctx.resolveVideoForCurrentPodcast(ctx.currentTrack)
          : null;
        const hasInline = Boolean(
          ctx.currentTrack.videoUrl ||
            ctx.currentTrack.youtubeVideoId ||
            (ctx.currentTrack.videoSources &&
              ctx.currentTrack.videoSources.length > 0)
        );
        if ((res && !res.hasPlayableVideo) || (!res && !hasInline)) {
          return {
            ok: false,
            expression: 'worried',
            autoClose: false,
            message:
              res?.notice ||
              tx(
                lang,
                `«${ctx.currentTrack.title}» no tiene vídeo disponible para ajustar el tamaño.`,
                `"${ctx.currentTrack.title}" does not have a video stream available.`
              ),
          };
        }
        ctx.setPodcastMediaMode?.('video');
      }

      ctx.setPodcastVideoCompact?.(wantCompact);
      ctx.setVisualMode('normal');
      ctx.navigateTo('home');
      ctx.closeMobileNowPlaying?.();
      return {
        ok: true,
        expression: 'success',
        autoClose: false,
        message: wantCompact
          ? tx(lang, 'Vídeo en modo compacto.', 'Switched video to compact dock.')
          : tx(lang, 'Vídeo ampliado.', 'Expanded video player.'),
      };
    }

    if (pAction === 'check_video') {
      if (!ctx.currentTrack || ctx.currentTrack.sourceType !== 'podcast') {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            'Pon o selecciona un episodio de podcast primero para comprobar si tiene vídeo.',
            'Play or select a podcast episode first so I can check if it has video.'
          ),
        };
      }

      const res = ctx.resolveVideoForCurrentPodcast
        ? await ctx.resolveVideoForCurrentPodcast(ctx.currentTrack)
        : null;

      if (!res) {
        const hasInline = Boolean(
          ctx.currentTrack.videoUrl ||
            ctx.currentTrack.youtubeVideoId ||
            (ctx.currentTrack.videoSources &&
              ctx.currentTrack.videoSources.length > 0)
        );
        return {
          ok: true,
          expression: hasInline ? 'success' : 'idle',
          autoClose: false,
          message: hasInline
            ? tx(
                lang,
                `Sí, «${ctx.currentTrack.title}» tiene vídeo disponible.`,
                `Yes, "${ctx.currentTrack.title}" has video available.`
              )
            : tx(
                lang,
                'Este episodio no tiene una versión en vídeo disponible.',
                'This episode does not have a video version available.'
              ),
        };
      }

      if (res.youtubeStatus === 'api_key_missing' || res.youtubeStatus === 'error') {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message:
            res.notice ||
            tx(
              lang,
              'No pude comprobar en YouTube si este episodio tiene vídeo ahora mismo.',
              'I could not verify whether this episode has a YouTube video right now.'
            ),
        };
      }

      const availableSources =
        res.sources.length > 0 ? res.sources : res.youtubeCandidates;
      if (res.hasPlayableVideo && availableSources.length > 0) {
        const epObj = trackToPodcastFallbackEpisode(ctx.currentTrack);
        const cards = availableSources
          .slice(0, 5)
          .map((src) =>
            videoSourceToResultCard(
              src,
              ctx.currentTrack!.title,
              ctx.currentTrack!.artwork,
              epObj
            )
          );
        const options = availableSources
          .slice(0, 5)
          .map((src) =>
            videoSourceToOption(
              src,
              ctx.currentTrack!.title,
              ctx.currentTrack!.artwork,
              epObj
            )
          );
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(
            lang,
            `Sí, «${ctx.currentTrack.title}» tiene ${availableSources.length === 1 ? 'una versión en vídeo disponible' : `${availableSources.length} opciones de vídeo disponibles`}.`,
            `Yes, "${ctx.currentTrack.title}" has ${availableSources.length === 1 ? 'a video version available' : `${availableSources.length} video options available`}.`
          ),
          resultCards: cards,
          pendingClarification:
            options.length > 0
              ? {
                  kind: 'podcast_choice',
                  prompt: 'video_source',
                  options,
                }
              : undefined,
        };
      }

      return {
        ok: true,
        expression: 'idle',
        autoClose: false,
        message:
          res.notice ||
          tx(
            lang,
            'Este episodio no tiene una versión en vídeo disponible.',
            'This episode does not have a video version available.'
          ),
      };
    }
  }

  // 12. Smart Music Search & Playback (Tracks, Fuzzy Typos, Disambiguation, Artists, Albums, Playlists, Local)
  if (intent.action === 'play_music') {
    let resolvedArtistQuery = intent.artistQuery;
    if (intent.referenceLastArtist) {
      resolvedArtistQuery =
        intent.artistQuery ||
        ctx.currentTrack?.artistName ||
        ctx.conversationContext?.lastArtist ||
        undefined;
      if (!resolvedArtistQuery) {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿De qué artista quieres que ponga otra canción?',
            'Which artist would you like another song from?'
          ),
          pendingClarification: {
            kind: 'artist_followup',
            prompt: 'artist',
            options: [],
          },
          contextPatch: { awaitingField: 'artist' },
        };
      }
    }

    if (
      intent.selectionStrategy === 'another' &&
      !resolvedArtistQuery &&
      !intent.trackQuery &&
      !intent.query
    ) {
      if (ctx.currentTrack?.artistName || ctx.conversationContext?.lastArtist) {
        resolvedArtistQuery =
          ctx.currentTrack?.artistName || ctx.conversationContext?.lastArtist;
      } else if (ctx.queue.length > 1) {
        ctx.nextTrack();
        return {
          ok: true,
          expression: 'success',
          autoClose: false,
          message: tx(lang, 'Pasando a otra canción.', 'Switching to another track.'),
        };
      } else {
        return {
          ok: false,
          expression: 'confused',
          autoClose: false,
          message: tx(
            lang,
            '¿Qué canción o artista quieres escuchar?',
            'Which song or artist would you like to listen to?'
          ),
          contextPatch: { awaitingField: 'track' },
        };
      }
    }

    const query = (
      intent.query ||
      [intent.trackQuery, resolvedArtistQuery].filter(Boolean).join(' ')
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

    const itemType = resolvedArtistQuery && !intent.trackQuery ? 'artist' : intent.itemType || 'any';
    const source = intent.source || 'any';

    const excludedTrackIds = new Set<string>();
    const excludedTitleKeys = new Set<string>();
    if (intent.excludeCurrentTrack) {
      if (ctx.currentTrack) {
        excludedTrackIds.add(ctx.currentTrack.id);
        excludedTitleKeys.add(
          normalizeCompareText(stripTrackParentheticals(ctx.currentTrack.title))
        );
      }
      for (const prevId of ctx.conversationContext?.lastSearchTrackIds || []) {
        excludedTrackIds.add(prevId);
      }
    }

    const localMatches =
      source !== 'spotify' ? findMatchingLocalTracks(query, ctx.localAudioTracks) : [];
    const playlistMatches =
      itemType === 'playlist' || itemType === 'any'
        ? findMatchingPlaylists(query, ctx)
        : [];

    // Explicit playlist playback
    if (itemType === 'playlist') {
      if (playlistMatches.length > 0 && playlistMatches[0].score >= 0.65) {
        const hit = playlistMatches[0];
        return resolvePlaylistAndPlay(
          {
            id: hit.id,
            label: hit.name,
            itemType: 'playlist',
            payload: {
              playlistId: hit.id,
              playlistName: hit.name,
              isSpotifyPlaylist: hit.isSpotify,
            },
          },
          ctx,
          lang,
          intent.shuffle
        );
      }
      if (source !== 'local' && spConnected) {
        try {
          const sp = await searchSpotifyCatalog(query, 'playlists');
          if (sp.playlists.length > 0) {
            const detail = await fetchSpotifyPlaylist(sp.playlists[0].id);
            const playable = detail.tracks.filter((t) => t.isPlayable !== false);
            if (playable.length > 0) {
              ctx.registerTracks(playable);
              ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
              return confirmPlaybackStarted(
                ctx,
                lang,
                playable[0].id,
                tx(
                  lang,
                  `Reproduciendo playlist ${detail.title}.`,
                  `Playing playlist ${detail.title}.`
                ),
                { lastPlaylistId: detail.id, lastPlaylistName: detail.title }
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
          `No encontré ninguna playlist «${query}».`,
          `I could not find playlist "${query}".`
        ),
      };
    }

    // Explicit local source requested
    if (source === 'local') {
      const filteredLocal = localMatches.filter(
        (t) => !excludedTrackIds.has(t.id)
      );
      if (filteredLocal.length === 0) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: tx(
            lang,
            `No encontré «${query}» en tus archivos locales.`,
            `I could not find "${query}" in your local files.`
          ),
        };
      }
      ctx.playTrackList(
        filteredLocal,
        0,
        Boolean(intent.shuffle),
        tx(lang, 'Archivos locales', 'Local Files')
      );
      return confirmPlaybackStarted(
        ctx,
        lang,
        filteredLocal[0].id,
        tx(
          lang,
          `Reproduciendo ${filteredLocal[0].title} (archivo local).`,
          `Playing ${filteredLocal[0].title} (local file).`
        ),
        {
          lastTrackId: filteredLocal[0].id,
          lastTrackTitle: filteredLocal[0].title,
          lastArtist: filteredLocal[0].artistName,
        }
      );
    }

    // Spotify disconnected fallback -> local files & local playlists
    if (!spConnected) {
      const usableLocal = localMatches.filter(
        (t) =>
          !excludedTrackIds.has(t.id) &&
          !excludedTitleKeys.has(
            normalizeCompareText(stripTrackParentheticals(t.title))
          )
      );
      if (usableLocal.length > 0) {
        ctx.playTrackList(usableLocal, 0, Boolean(intent.shuffle), 'Local');
        return confirmPlaybackStarted(
          ctx,
          lang,
          usableLocal[0].id,
          tx(
            lang,
            `Reproduciendo ${usableLocal[0].title}.`,
            `Playing ${usableLocal[0].title}.`
          ),
          {
            lastTrackId: usableLocal[0].id,
            lastTrackTitle: usableLocal[0].title,
            lastArtist: usableLocal[0].artistName,
          }
        );
      }
      if (
        playlistMatches.length > 0 &&
        !playlistMatches[0].isSpotify &&
        playlistMatches[0].localPlaylist &&
        playlistMatches[0].localPlaylist.trackIds.length > 0
      ) {
        const pl = playlistMatches[0].localPlaylist;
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
          `No encontré «${query}» en tus archivos locales y Spotify no está conectado. Conecta Spotify en Ajustes para buscar y reproducir música del catálogo.`,
          `No local match for "${query}" and Spotify is not connected. Connect Spotify in Settings to search and play catalog tracks.`
        ),
      };
    }

    // Artist request ("Pon otra canción de Post Malone", "Pon música de The Weeknd")
    if (itemType === 'artist') {
      const targetArtist = (resolvedArtistQuery || query).trim();
      let sp;
      try {
        sp = await searchSpotifyCatalog(targetArtist, 'all');
      } catch (err) {
        return {
          ok: false,
          expression: 'worried',
          autoClose: false,
          message: formatMusicProviderError(err, lang),
        };
      }
      const { winner, ambiguous } = pickBestArtistMatch(targetArtist, sp.artists);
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
            prompt: targetArtist,
            options: ambiguous.map((a) => ({
              id: a.id,
              label: a.name,
              subtitle: a.genres?.[0] || tx(lang, 'Artista', 'Artist'),
              artwork: a.artwork,
              sourceLabel: 'Spotify',
              itemType: 'artist',
              payload: { artistId: a.id, artistName: a.name },
            })),
          },
        };
      }

      const artistTracks: Track[] = [];
      const seenIds = new Set<string>();
      const pushArtistTrack = (t: Track) => {
        if (t.isPlayable === false || seenIds.has(t.id)) return;
        seenIds.add(t.id);
        artistTracks.push(t);
      };

      if (winner) {
        try {
          const profile = await fetchSpotifyArtistProfile({
            id: winner.id,
            name: winner.name,
          });
          profile.popularTracks.forEach(pushArtistTrack);
        } catch {
          // Fall back to catalog tracks from search
        }
      }

      const targetArtistLabel = winner?.name || targetArtist;
      for (const tr of [...localMatches, ...sp.tracks]) {
        const artistMatch = scoreTrackFuzzy(tr, {
          artistQuery: targetArtistLabel,
        });
        if (artistMatch.artistScore >= 0.65) {
          pushArtistTrack(tr);
        }
      }

      // Filter out excluded track(s) when user requested "otra canción de <artist>"!
      const nonExcluded = intent.excludeCurrentTrack
        ? artistTracks.filter(
            (t) =>
              !excludedTrackIds.has(t.id) &&
              !excludedTitleKeys.has(
                normalizeCompareText(stripTrackParentheticals(t.title))
              )
          )
        : artistTracks;

      const finalPool = nonExcluded.length > 0 ? nonExcluded : artistTracks;

      if (finalPool.length > 0) {
        ctx.registerTracks(finalPool);
        ctx.playTrackList(
          finalPool,
          0,
          Boolean(intent.shuffle),
          targetArtistLabel
        );
        return confirmPlaybackStarted(
          ctx,
          lang,
          finalPool[0].id,
          intent.excludeCurrentTrack
            ? tx(
                lang,
                `Poniendo otra canción de ${targetArtistLabel}: «${finalPool[0].title}».`,
                `Playing another track by ${targetArtistLabel}: "${finalPool[0].title}".`
              )
            : tx(
                lang,
                `Reproduciendo a ${targetArtistLabel}: «${finalPool[0].title}».`,
                `Playing ${targetArtistLabel}: "${finalPool[0].title}".`
              ),
          {
            lastArtist: targetArtistLabel,
            lastTrackId: finalPool[0].id,
            lastTrackTitle: finalPool[0].title,
            lastSearchTrackIds: [
              ...(ctx.conversationContext?.lastSearchTrackIds || []).slice(-4),
              finalPool[0].id,
            ],
            awaitingField: undefined,
          }
        );
      }

      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré canciones reproducibles del artista «${targetArtist}».`,
          `Could not find playable tracks for artist "${targetArtist}".`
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
              artwork: a.artwork,
              sourceLabel: 'Spotify',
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
          ctx.registerTracks(playable);
          ctx.playTrackList(playable, 0, Boolean(intent.shuffle), detail.title);
          return confirmPlaybackStarted(
            ctx,
            lang,
            playable[0].id,
            tx(lang, `Reproduciendo álbum ${detail.title}.`, `Playing album ${detail.title}.`),
            {
              lastAlbum: detail.title,
              lastArtist: detail.artistName,
              lastTrackId: playable[0].id,
              lastTrackTitle: playable[0].title,
            }
          );
        }
      }
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: tx(
          lang,
          `No encontré el álbum «${query}».`,
          `Could not find album "${query}".`
        ),
      };
    }

    // Track or 'any': Multi-variant fuzzy retrieval across local + Spotify + Artist fallback
    const { searchQueries, artistHints } = buildSearchQueryVariants(
      query,
      intent.trackQuery,
      resolvedArtistQuery
    );

    const collectedTracks = new Map<string, Track>();
    let matchedArtists: SpotifyArtistSummary[] = [];
    for (const lt of localMatches) {
      collectedTracks.set(lt.id, lt);
    }

    let firstProviderError: unknown = null;
    try {
      const primaryRes = await searchSpotifyCatalog(searchQueries[0] || query, 'all');
      matchedArtists = primaryRes.artists || [];
      for (const tr of primaryRes.tracks) {
        if (tr.isPlayable !== false) collectedTracks.set(tr.id, tr);
      }

      // Check initial fuzzy scores; if weak or empty, query fallback variants & artist top tracks!
      const initialRanked = Array.from(collectedTracks.values())
        .map((t) =>
          scoreTrackFuzzy(t, {
            fullQuery: query,
            trackQuery: intent.trackQuery,
            artistQuery: resolvedArtistQuery,
          })
        )
        .sort((a, b) => b.score - a.score);

      if (!initialRanked[0] || initialRanked[0].score < 0.8) {
        const extraVariants = searchQueries.slice(1, 3);
        const extraResults = await Promise.allSettled(
          extraVariants.map((vq) => searchSpotifyCatalog(vq, 'songs'))
        );
        for (const r of extraResults) {
          if (r.status === 'fulfilled') {
            for (const tr of r.value.tracks) {
              if (tr.isPlayable !== false) collectedTracks.set(tr.id, tr);
            }
          }
        }

        // Artist-hint recovery (critical for e.g. "Saints of jealousy little skies" -> pulls Lil Skies's real catalog!)
        const artistHint = artistHints[0] || resolvedArtistQuery;
        if (artistHint) {
          try {
            const artSearch = await searchSpotifyCatalog(artistHint, 'artists');
            if (artSearch.artists.length > 0) {
              matchedArtists = [...matchedArtists, ...artSearch.artists];
              const bestArt = pickBestArtistMatch(artistHint, artSearch.artists).winner;
              if (bestArt) {
                const profile = await fetchSpotifyArtistProfile({
                  id: bestArt.id,
                  name: bestArt.name,
                });
                for (const tr of profile.popularTracks) {
                  if (tr.isPlayable !== false) collectedTracks.set(tr.id, tr);
                }
              }
            }
          } catch {
            // Optional artist expansion failure does not abort search
          }
        }
      }
    } catch (err) {
      firstProviderError = err;
    }

    if (firstProviderError && collectedTracks.size === 0) {
      return {
        ok: false,
        expression: 'worried',
        autoClose: false,
        message: formatMusicProviderError(firstProviderError, lang),
      };
    }

    const combinedTracks = Array.from(collectedTracks.values());

    // Check if query matches one of user's own playlists strictly better than any song
    const topPl = playlistMatches[0];
    const rankedMatches = combinedTracks
      .map((t) =>
        scoreTrackFuzzy(t, {
          fullQuery: query,
          trackQuery: intent.trackQuery,
          artistQuery: resolvedArtistQuery,
        })
      )
      .sort((a, b) => b.score - a.score);

    const bestTrackScore = rankedMatches[0]?.score || 0;
    if (
      itemType === 'any' &&
      topPl &&
      topPl.score >= 0.88 &&
      topPl.score > bestTrackScore + 0.08 &&
      topPl.trackCount > 0
    ) {
      return resolvePlaylistAndPlay(
        {
          id: topPl.id,
          label: topPl.name,
          itemType: 'playlist',
          payload: {
            playlistId: topPl.id,
            playlistName: topPl.name,
            isSpotifyPlaylist: topPl.isSpotify,
          },
        },
        ctx,
        lang,
        intent.shuffle
      );
    }

    const filteredRanked = intent.excludeCurrentTrack
      ? rankedMatches.filter(
          (m) =>
            !excludedTrackIds.has(m.track.id) &&
            !excludedTitleKeys.has(
              normalizeCompareText(stripTrackParentheticals(m.track.title))
            )
        )
      : rankedMatches;

    const classification = classifyMatchConfidence(
      filteredRanked.length > 0 ? filteredRanked : rankedMatches,
      {
        hasExplicitArtist: Boolean(resolvedArtistQuery),
        itemType,
        queryText: intent.trackQuery || query,
      }
    );

    if (classification.tier === 'high' && classification.topMatch) {
      const winner = classification.topMatch.track;
      const queuePool = [
        winner,
        ...combinedTracks
          .filter((t) => t.id !== winner.id && t.isPlayable !== false)
          .slice(0, 12),
      ];
      ctx.registerTracks(queuePool);
      ctx.playTrackList(queuePool, 0, Boolean(intent.shuffle), query);
      return confirmPlaybackStarted(
        ctx,
        lang,
        winner.id,
        tx(
          lang,
          `Reproduciendo «${winner.title}» de ${winner.artistName}.`,
          `Playing "${winner.title}" by ${winner.artistName}.`
        ),
        {
          lastTrackId: winner.id,
          lastTrackTitle: winner.title,
          lastArtist: winner.artistName,
          awaitingField: undefined,
        }
      );
    }

    // Medium confidence (e.g. typo/phonetic match like "Saints of jealousy little skies" -> "Signs of Jealousy" by "Lil Skies")
    // Confirm with real cover/title/artist card before playing!
    if (classification.tier === 'medium' && classification.topMatch) {
      const tr = classification.topMatch.track;
      ctx.registerTracks([tr]);
      const options: VyboClarificationOption[] = [
        {
          ...trackToOption(tr, 'confirm-trk'),
          subtitle: `${tr.artistName} · ${tx(lang, 'Sí, reproducir', 'Yes, play this')}`,
        },
        ...classification.candidates
          .slice(1, 3)
          .map((c) => trackToOption(c.track, 'alt-trk')),
        {
          id: 'confirm-no-retry',
          label: tx(lang, 'Ninguna, busca otra', 'None, search again'),
          subtitle: tx(lang, 'Probar otro título o artista', 'Try another title or artist'),
          itemType: 'action',
          payload: { rejectRetry: true },
        },
      ];

      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          `¿Te refieres a «${tr.title}», de ${tr.artistName}?`,
          `Did you mean "${tr.title}" by ${tr.artistName}?`
        ),
        pendingClarification: {
          kind: 'confirm_track',
          originalQuery: query,
          prompt: query,
          options,
        },
        contextPatch: {
          lastTrackTitle: tr.title,
          lastArtist: tr.artistName,
          awaitingField: 'confirm_track',
        },
      };
    }

    // Ambiguous (e.g. "Pon Forever" -> 2 to 5 real selectable candidate cards)
    if (
      classification.tier === 'ambiguous' &&
      classification.candidates.length > 1
    ) {
      const candidateTracks = classification.candidates.slice(0, 5).map((c) => c.track);
      ctx.registerTracks(candidateTracks);
      return {
        ok: false,
        expression: 'confused',
        autoClose: false,
        message: tx(
          lang,
          'Encontré varias canciones parecidas. ¿Cuál quieres escuchar?',
          'I found several matching songs. Which one would you like?'
        ),
        pendingClarification: {
          kind: 'play_candidate',
          originalQuery: query,
          prompt: query,
          options: candidateTracks.map((t) => trackToOption(t, 'cand-trk')),
        },
        contextPatch: {
          lastQuery: query,
          awaitingField: 'candidate',
        },
      };
    }

    // Fallback to exact/strong artist match if the user typed an artist name
    if (itemType === 'any' && matchedArtists.length > 0) {
      const bestArt = pickBestArtistMatch(query, matchedArtists).winner;
      if (bestArt && scoreStringMatch(query, bestArt.name) >= 0.72) {
        try {
          const profile = await fetchSpotifyArtistProfile({
            id: bestArt.id,
            name: bestArt.name,
          });
          const playable = profile.popularTracks.filter(
            (t) => t.isPlayable !== false
          );
          if (playable.length > 0) {
            ctx.registerTracks(playable);
            ctx.playTrackList(playable, 0, Boolean(intent.shuffle), profile.name);
            return confirmPlaybackStarted(
              ctx,
              lang,
              playable[0].id,
              tx(
                lang,
                `Reproduciendo a ${profile.name}.`,
                `Playing ${profile.name}.`
              ),
              {
                lastArtist: profile.name,
                lastTrackId: playable[0].id,
                lastTrackTitle: playable[0].title,
              }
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
        `No encontré ninguna canción que coincida con «${query}» en Spotify ni en tu biblioteca.`,
        `I could not find any song matching "${query}" on Spotify or in your library.`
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

export async function executeVyboAssistantPayload(
  payload: VyboAssistantResponsePayload,
  ctx: VyboActionContext
): Promise<VyboExecutionResult> {
  const lang = payload.language || ctx.language;
  const actions: VyboClientAction[] = Array.isArray(payload.clientActions)
    ? payload.clientActions
    : [];

  let playbackFailureMessage: string | null = null;

  for (const action of actions) {
    if (action.type === 'apply_playlist_sync') {
      const tracks = action.trackCache ? Object.values(action.trackCache) : [];
      if (tracks.length > 0) {
        ctx.registerTracks(tracks);
      }
      ctx.applyServerPlaylistSync?.({
        playlists: action.playlists,
        trackCache: action.trackCache,
        stateVersion: action.stateVersion,
      });
      continue;
    }

    if (action.type === 'play_tracks') {
      const playable = (action.tracks || []).filter(
        (t) => t && t.isPlayable !== false
      );
      if (playable.length === 0) {
        playbackFailureMessage = tx(
          lang,
          'No encontré pistas reproducibles para esa solicitud.',
          'No playable tracks were found for that request.'
        );
        continue;
      }
      ctx.registerTracks(playable);
      const startIdx =
        typeof action.startIndex === 'number' &&
        action.startIndex >= 0 &&
        action.startIndex < playable.length
          ? action.startIndex
          : 0;
      ctx.playTrackList(
        playable,
        startIdx,
        Boolean(action.shuffle),
        action.contextLabel ?? null
      );
      if (ctx.awaitPlaybackOutcome) {
        const expectedTrack = playable[startIdx];
        const outcome = await ctx.awaitPlaybackOutcome(expectedTrack?.id, 5500);
        if (!outcome.ok) {
          playbackFailureMessage =
            outcome.error ||
            tx(
              lang,
              'No pude iniciar la reproducción en el dispositivo actual. Verifica tu dispositivo o sesión de Spotify.',
              'Could not start playback on the active device. Check your device or Spotify session.'
            );
        }
      }
      continue;
    }

    if (action.type === 'queue_manage') {
      const incoming = Array.isArray(action.tracks)
        ? action.tracks.filter((t) => t && t.isPlayable !== false)
        : [];
      if (incoming.length > 0) {
        ctx.registerTracks(incoming);
      }

      const startUpcoming =
        typeof ctx.queueIndex === 'number' && ctx.queueIndex >= 0
          ? ctx.queueIndex + 1
          : 0;

      if (action.mode === 'clear') {
        ctx.clearManualQueue?.();
        ctx.clearUpcomingQueue?.();
      } else if (action.mode === 'shuffle') {
        ctx.shuffleQueueTracks?.();
      } else if (action.mode === 'replace') {
        ctx.clearManualQueue?.();
        ctx.clearUpcomingQueue?.();
        if (incoming.length > 0) {
          if (ctx.addTracksToQueue) {
            await ctx.addTracksToQueue(incoming);
          } else {
            for (const tr of incoming) {
              await ctx.addToQueue(tr.id, tr);
            }
          }
        }
      } else if (action.mode === 'add') {
        if (incoming.length > 0) {
          if (ctx.addTracksToQueue) {
            await ctx.addTracksToQueue(incoming);
          } else {
            for (const tr of incoming) {
              await ctx.addToQueue(tr.id, tr);
            }
          }
        }
      } else if (action.mode === 'play_next') {
        for (let i = incoming.length - 1; i >= 0; i -= 1) {
          const tr = incoming[i];
          await ctx.playNext(tr.id, tr);
        }
      } else if (action.mode === 'remove') {
        if (Array.isArray(action.targetIds) && action.targetIds.length > 0) {
          const idSet = new Set(action.targetIds);
          for (const m of ctx.manualQueue) {
            if (idSet.has(m.trackId)) {
              ctx.removeManualQueueItem?.(m.uid);
            }
          }
          const matchingQIndices: number[] = [];
          for (let qi = startUpcoming; qi < ctx.queue.length; qi += 1) {
            if (idSet.has(ctx.queue[qi])) {
              matchingQIndices.push(qi);
            }
          }
          for (let j = matchingQIndices.length - 1; j >= 0; j -= 1) {
            ctx.removeFromQueue?.(matchingQIndices[j]);
          }
        }
        if (Array.isArray(action.indices) && action.indices.length > 0) {
          const sortedDesc = [...new Set(action.indices)].sort((a, b) => b - a);
          const manualLen = ctx.manualQueue.length;
          for (const idx of sortedDesc) {
            if (idx < 0) continue;
            if (idx < manualLen) {
              const target = ctx.manualQueue[idx];
              if (target) ctx.removeManualQueueItem?.(target.uid);
            } else {
              const qIdx = startUpcoming + (idx - manualLen);
              if (qIdx >= startUpcoming && qIdx < ctx.queue.length) {
                ctx.removeFromQueue?.(qIdx);
              }
            }
          }
        }
      } else if (
        action.mode === 'reorder' &&
        typeof action.fromIndex === 'number' &&
        typeof action.toIndex === 'number'
      ) {
        const manualLen = ctx.manualQueue.length;
        const fromIdx = action.fromIndex;
        const toIdx = action.toIndex;
        if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
          if (fromIdx < manualLen && toIdx < manualLen) {
            ctx.moveManualQueueItem?.(fromIdx, toIdx);
          } else if (fromIdx >= manualLen && toIdx >= manualLen) {
            ctx.moveQueueItem?.(
              startUpcoming + (fromIdx - manualLen),
              startUpcoming + (toIdx - manualLen)
            );
          } else if (fromIdx >= manualLen && toIdx === 0) {
            const qIdx = startUpcoming + (fromIdx - manualLen);
            const tid = ctx.queue[qIdx];
            if (tid) {
              ctx.removeFromQueue?.(qIdx);
              await ctx.playNext(tid, ctx.getTrackById(tid));
            }
          }
        }
      }

      if (action.openQueue) {
        ctx.setIsQueueOpen(true);
      }
      continue;
    }

    if (action.type === 'navigate_view') {
      ctx.setVisualMode('normal');
      if (ctx.isMobileViewport) {
        ctx.closeMobileNowPlaying?.();
      }
      if (action.view === 'rankings' && action.rankingsTarget) {
        ctx.setRequestedRankingsTarget?.(action.rankingsTarget);
      }
      ctx.navigateTo(action.view, action.params);
      continue;
    }

    if (action.type === 'playback_control') {
      const subResult = await executeVyboIntent(action.intent, ctx, null);
      if (!subResult.ok && subResult.message) {
        playbackFailureMessage = subResult.message;
      }
    }
  }

  if (playbackFailureMessage) {
    return {
      ok: false,
      expression: 'worried',
      autoClose: false,
      message: playbackFailureMessage,
      resultCards: payload.resultCards,
      pendingClarification: payload.pendingClarification ?? null,
      contextPatch: payload.contextPatch,
    };
  }

  return {
    ok: !payload.pendingClarification,
    expression: payload.expression,
    message: payload.replyText,
    autoClose: false,
    resultCards: payload.resultCards,
    pendingClarification: payload.pendingClarification ?? null,
    contextPatch: payload.contextPatch,
  };
}
