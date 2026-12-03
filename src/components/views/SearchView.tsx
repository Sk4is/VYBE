import {
  AlertTriangle,
  Disc3,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Search as SearchIcon,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { MusicEntityArtistHit } from '../../services/metadataService';
import { formatTime } from '../../services/musicProvider';
import {
  SEARCH_DEBOUNCE_MS,
  unifiedMusicSearch,
} from '../../services/musicSearchService';
import {
  fetchSpotifyAlbum,
  fetchSpotifyPlaylist,
  SpotifyAlbumHit,
  SpotifyArtistHit,
  SpotifyPlaylistHit,
} from '../../services/spotifyProvider';
import {
  searchYouTubeMusic,
  YouTubeServiceError,
} from '../../services/youtubeService';
import {
  MusicBrainzReleaseGroup,
  MusicSourceFilter,
  Track,
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
} from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

type SearchFilter = 'all' | 'songs' | 'playlists' | 'channels';

export function SearchView() {
  const {
    searchQuery,
    setSearchQuery,
    youtubeConfigured,
    youtubeNotice,
    spotifyStatus,
    refreshSpotifyStatus,
    discoveredYouTubeTracks,
    tracks,
    albums,
    artists,
    playlists,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
    updateSettings,
  } = useVybe();

  const [filter, setFilter] = useState<SearchFilter>('all');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytLoadingMore, setYtLoadingMore] = useState(false);
  const [ytError, setYtError] = useState<{
    code: string;
    message: string;
    retryable: boolean;
  } | null>(null);
  const [spError, setSpError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [ytVideos, setYtVideos] = useState<Track[]>([]);
  const [spTracks, setSpTracks] = useState<Track[]>([]);
  const [spArtists, setSpArtists] = useState<SpotifyArtistHit[]>([]);
  const [spAlbums, setSpAlbums] = useState<SpotifyAlbumHit[]>([]);
  const [spPlaylists, setSpPlaylists] = useState<SpotifyPlaylistHit[]>([]);
  const [loadingCollectionId, setLoadingCollectionId] = useState<string | null>(
    null
  );
  const [ytPlaylists, setYtPlaylists] = useState<YouTubePlaylistSummary[]>([]);
  const [ytChannels, setYtChannels] = useState<YouTubeChannelSummary[]>([]);
  const [mbArtists, setMbArtists] = useState<MusicEntityArtistHit[]>([]);
  const [mbReleases, setMbReleases] = useState<MusicBrainzReleaseGroup[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [usedCachedFallback, setUsedCachedFallback] = useState(false);
  const latestSearchIdRef = useRef(0);

  const q = searchQuery.trim();
  const sourceFilter = settings.activeMusicSource;
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  // Debounced (600ms) centralized Music-Only search (YouTube + Spotify + MusicBrainz + Persistent Cache)
  useEffect(() => {
    if (!q) {
      latestSearchIdRef.current += 1;
      setYtVideos([]);
      setSpTracks([]);
      setSpArtists([]);
      setSpAlbums([]);
      setSpPlaylists([]);
      setYtPlaylists([]);
      setYtChannels([]);
      setMbArtists([]);
      setMbReleases([]);
      setNextPageToken(null);
      setYtError(null);
      setSpError(null);
      setUsedCachedFallback(false);
      setYtLoading(false);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setYtLoading(true);
      setYtError(null);
      setSpError(null);
      setUsedCachedFallback(false);
      try {
        const res = await unifiedMusicSearch({
          query: q,
          filter,
          pageToken: null,
          includeYouTube:
            youtubeConfigured &&
            sourceFilter !== 'local-demo' &&
            sourceFilter !== 'spotify',
          includeSpotify:
            spAuthenticated &&
            sourceFilter !== 'local-demo' &&
            sourceFilter !== 'youtube',
          signal: controller.signal,
        });
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }

        const toRegister = [...res.videos, ...res.spotifyTracks];
        if (toRegister.length > 0) {
          registerTracks(toRegister);
        }
        setYtVideos(res.videos);
        setSpTracks(res.spotifyTracks);
        setSpArtists(res.spotifyArtists);
        setSpAlbums(res.spotifyAlbums);
        setSpPlaylists(res.spotifyPlaylists);
        setYtPlaylists(res.playlists);
        setYtChannels(res.channels);
        setNextPageToken(res.nextPageToken);
        setMbArtists(res.mbArtists);
        setMbReleases(res.mbReleases);
        setYtError(res.ytError);
        setSpError(res.spotifyError);
        if (res.spotifyError?.code === 'SPOTIFY_UNAUTHENTICATED') {
          void refreshSpotifyStatus();
        }
        setUsedCachedFallback(res.usedCachedFallback);
      } finally {
        if (!controller.signal.aborted && latestSearchIdRef.current === searchId) {
          setYtLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    q,
    filter,
    youtubeConfigured,
    spAuthenticated,
    sourceFilter,
    registerTracks,
    refreshSpotifyStatus,
    retryCounter,
  ]);

  const handleLoadMore = async () => {
    if (!q || !nextPageToken || ytLoadingMore) return;
    setYtLoadingMore(true);
    try {
      const res = await searchYouTubeMusic(q, filter, nextPageToken);
      registerTracks(res.videos);
      setYtVideos((prev) => [...prev, ...res.videos]);
      setYtPlaylists((prev) => [...prev, ...res.playlists]);
      setYtChannels((prev) => [...prev, ...res.channels]);
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      setYtError({
        code: err instanceof YouTubeServiceError ? err.code : 'YOUTUBE_ERROR',
        message:
          err instanceof Error ? err.message : 'Unable to load more results.',
        retryable:
          err instanceof YouTubeServiceError ? err.retryable : true,
      });
    } finally {
      setYtLoadingMore(false);
    }
  };

  // Local catalog & saved playlists filter (works immediately offline & as fallback)
  const localResults = useMemo(() => {
    const ql = q.toLowerCase();
    if (!ql) {
      return {
        songs:
          discoveredYouTubeTracks.length > 0
            ? discoveredYouTubeTracks
            : tracks.slice(0, 8),
        artists,
        albums,
        playlists,
      };
    }

    return {
      songs: tracks.filter(
        (t) =>
          t.sourceType === 'demo' &&
          (t.title.toLowerCase().includes(ql) ||
            t.artistName.toLowerCase().includes(ql) ||
            t.albumTitle.toLowerCase().includes(ql))
      ),
      artists: artists.filter(
        (a) =>
          a.name.toLowerCase().includes(ql) ||
          a.genres.some((g) => g.toLowerCase().includes(ql))
      ),
      albums: albums.filter(
        (a) =>
          a.title.toLowerCase().includes(ql) ||
          a.artistName.toLowerCase().includes(ql)
      ),
      playlists: playlists.filter(
        (p) =>
          p.name.toLowerCase().includes(ql) ||
          p.description.toLowerCase().includes(ql)
      ),
    };
  }, [q, discoveredYouTubeTracks, tracks, artists, albums, playlists]);

  const savedSpotifyTracks = useMemo(() => {
    const spOnly = tracks.filter((t) => t.sourceType === 'spotify');
    if (!q) return spOnly;
    const ql = q.toLowerCase();
    return spOnly.filter(
      (t) =>
        t.title.toLowerCase().includes(ql) ||
        t.artistName.toLowerCase().includes(ql) ||
        t.albumTitle.toLowerCase().includes(ql)
    );
  }, [q, tracks]);

  const handleOpenSpotifyCollection = async (
    kind: 'album' | 'playlist',
    id: string
  ) => {
    if (loadingCollectionId) return;
    setLoadingCollectionId(`${kind}:${id}`);
    setSpError(null);
    try {
      const data =
        kind === 'album'
          ? await fetchSpotifyAlbum(id)
          : await fetchSpotifyPlaylist(id);
      if (data.tracks.length > 0) {
        registerTracks(data.tracks);
        playTrack(
          data.tracks[0].id,
          data.tracks.map((t) => t.id),
          data.tracks[0]
        );
      } else {
        setSpError({
          code: 'SPOTIFY_EMPTY',
          message: `No playable tracks found in that Spotify ${kind}.`,
        });
      }
    } catch {
      setSpError({
        code: 'SPOTIFY_LOAD_FAILED',
        message: `Unable to load tracks for that Spotify ${kind}.`,
      });
    } finally {
      setLoadingCollectionId(null);
    }
  };

  const displayedSongs = useMemo(() => {
    if (sourceFilter === 'local-demo') return localResults.songs;
    if (sourceFilter === 'spotify') {
      return q ? spTracks : savedSpotifyTracks;
    }
    if (sourceFilter === 'youtube') {
      return q ? ytVideos : localResults.songs;
    }
    if (q) {
      const combined = [...spTracks, ...ytVideos];
      return combined.length > 0 ? combined : localResults.songs;
    }
    return savedSpotifyTracks.length > 0
      ? [...savedSpotifyTracks.slice(0, 4), ...localResults.songs]
      : localResults.songs;
  }, [
    sourceFilter,
    q,
    spTracks,
    ytVideos,
    savedSpotifyTracks,
    localResults.songs,
  ]);

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass-floating rounded-3xl p-6 sm:p-8 space-y-7">
        {/* Header & Music-Only Search Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              {q ? `Results for "${q}"` : 'Discover Music'}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              {youtubeConfigured || spAuthenticated
                ? 'Music-only discovery: official tracks, artists, albums, EPs, singles & playlists.'
                : 'Local demonstration catalog active.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Active Source Filter */}
            <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/[0.08]">
              {(
                [
                  { id: 'all', label: 'All Sources' },
                  { id: 'youtube', label: 'YouTube' },
                  { id: 'spotify', label: 'Spotify' },
                  { id: 'local-demo', label: 'Local & Demo' },
                ] as { id: MusicSourceFilter; label: string }[]
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => updateSettings({ activeMusicSource: src.id })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    sourceFilter === src.id
                      ? 'bg-white/20 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>

            {youtubeConfigured &&
              sourceFilter !== 'local-demo' &&
              sourceFilter !== 'spotify' && (
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/[0.08]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'songs', label: 'Songs' },
                    { id: 'playlists', label: 'Playlists' },
                    { id: 'channels', label: 'Channels' },
                  ] as { id: SearchFilter; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      filter === item.id
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {q && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Notices / Quota / Configuration */}
        {youtubeNotice && !q && (
          <div className="vybe-glass-subtle rounded-2xl p-4 flex items-start gap-3 text-xs text-zinc-300">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p>{youtubeNotice}</p>
          </div>
        )}

        {ytError && (
          <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">
                  {ytError.code === 'YOUTUBE_QUOTA_EXCEEDED'
                    ? 'YouTube API Daily Quota Reached'
                    : ytError.code === 'YOUTUBE_RATE_LIMITED'
                      ? 'YouTube API Temporarily Rate-Limited'
                      : ytError.code === 'YOUTUBE_AUTH_ERROR'
                        ? 'YouTube API Configuration Error'
                        : 'YouTube Search Unavailable'}
                </p>
                <p className="mt-0.5 text-amber-100/90">
                  {ytError.message}
                  {usedCachedFallback
                    ? ' Displaying previously cached matches below.'
                    : ''}
                </p>
              </div>
            </div>
            {ytError.retryable && (
              <button
                type="button"
                onClick={() => setRetryCounter((c) => c + 1)}
                className="px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-medium transition-colors"
              >
                Retry Search
              </button>
            )}
          </div>
        )}

        {spError && (
          <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">
                  Spotify Search Unavailable
                </p>
                <p className="mt-0.5 text-amber-100/90">{spError.message}</p>
              </div>
            </div>
            {spError.code === 'SPOTIFY_UNAUTHENTICATED' && (
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 font-medium transition-colors"
              >
                Reconnect Spotify
              </button>
            )}
          </div>
        )}

        {sourceFilter === 'spotify' && !spAuthenticated && (
          <div className="rounded-2xl p-4 bg-emerald-500/10 border border-emerald-400/20 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-100">
            <p>
              Connect your Spotify account in Settings to search Spotify tracks,
              artists, albums, and playlists.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('settings')}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 font-medium transition-colors"
            >
              Open Settings
            </button>
          </div>
        )}

        {ytLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-zinc-300 gap-3">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Searching music catalog...</p>
          </div>
        ) : (
          <>
            {/* Spotify, MusicBrainz & Demo Artists */}
            {q &&
              (spArtists.length > 0 ||
                mbArtists.length > 0 ||
                localResults.artists.length > 0) && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Artists
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {spArtists.map((artist) => (
                    <button
                      key={`sp-art-${artist.id}`}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistName: artist.name,
                        })
                      }
                      className="flex items-center gap-3 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-white/10 flex items-center justify-center shrink-0">
                        {artist.artwork ? (
                          <ArtworkImage
                            src={artist.artwork}
                            alt={artist.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <UserCheck className="w-4 h-4 text-emerald-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {artist.name}
                        </p>
                        <p className="text-[11px] text-emerald-300/85 truncate">
                          {artist.genres.slice(0, 2).join(' · ') ||
                            'Spotify Artist'}
                        </p>
                      </div>
                    </button>
                  ))}
                  {mbArtists.map((artist) => (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistId: artist.id,
                          artistName: artist.name,
                        })
                      }
                      className="flex items-center gap-3 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4 text-zinc-200" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {artist.name}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {artist.disambiguation ||
                            artist.genres?.slice(0, 2).join(' · ') ||
                            'Official Music Artist'}
                        </p>
                      </div>
                    </button>
                  ))}
                  {localResults.artists.map((artist) => (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistId: artist.id,
                          artistName: artist.name,
                        })
                      }
                      className="flex items-center gap-3 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                        <ArtworkImage
                          src={artist.artwork}
                          alt={artist.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {artist.name}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {artist.genres.slice(0, 2).join(' · ')}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Spotify Albums, MusicBrainz Albums, EPs & Singles */}
            {q &&
              (spAlbums.length > 0 ||
                mbReleases.length > 0 ||
                localResults.albums.length > 0) && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Albums, EPs &amp; Singles
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {spAlbums.map((alb) => (
                    <button
                      key={`sp-alb-${alb.id}`}
                      type="button"
                      disabled={loadingCollectionId === `album:${alb.id}`}
                      onClick={() =>
                        void handleOpenSpotifyCollection('album', alb.id)
                      }
                      className="group text-left p-2.5 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors disabled:opacity-60"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2 bg-zinc-900 flex items-center justify-center">
                        {alb.artwork ? (
                          <ArtworkImage
                            src={alb.artwork}
                            alt={alb.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <Disc3 className="w-6 h-6 text-zinc-500" />
                        )}
                      </div>
                      <p className="text-xs font-semibold text-white truncate">
                        {alb.title}
                      </p>
                      <p className="text-[11px] text-emerald-300/85 truncate">
                        {alb.artistName} · Spotify
                      </p>
                    </button>
                  ))}
                  {mbReleases.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() =>
                        navigateTo('mb-album', { mbReleaseId: rel.id })
                      }
                      className="group text-left p-2.5 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2 bg-zinc-900 flex items-center justify-center">
                        {rel.artwork ? (
                          <ArtworkImage
                            src={rel.artwork}
                            alt={rel.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <Disc3 className="w-6 h-6 text-zinc-500" />
                        )}
                      </div>
                      <p className="text-xs font-semibold text-white truncate">
                        {rel.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {rel.artistName} · {rel.primaryType}
                      </p>
                    </button>
                  ))}
                  {localResults.albums.map((album) => (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: album.id })}
                      className="group text-left p-2.5 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2">
                        <ArtworkImage
                          src={album.artwork}
                          alt={album.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-semibold text-white truncate">
                        {album.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {album.artistName} · Demo Album
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Songs & Videos */}
            {displayedSongs.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  {q
                    ? sourceFilter === 'spotify'
                      ? 'Spotify Tracks'
                      : sourceFilter !== 'local-demo' &&
                          (spTracks.length > 0 || ytVideos.length > 0)
                        ? 'Music Tracks & Official Videos'
                        : 'Local Demo Matches'
                    : discoveredYouTubeTracks.length > 0
                      ? 'Trending Music on YouTube'
                      : 'Featured Demo Tracks'}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {displayedSongs.map((track) => {
                    const isActive = currentTrack.id === track.id;
                    const liked = isFavoriteTrack(track.id);

                    return (
                      <div
                        key={track.id}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrack(
                                track.id,
                                displayedSongs.map((s) => s.id),
                                track
                              )
                        }
                        className={`group flex items-center justify-between gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                            <ArtworkImage
                              src={track.artwork}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                            <div
                              className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                isActive
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {isActive && isPlaying ? (
                                <Pause className="w-4 h-4 text-white fill-white" />
                              ) : (
                                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {track.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateTo('artist', {
                                    artistId:
                                      track.sourceType === 'demo'
                                        ? track.artistId
                                        : track.musicBrainz?.artistId,
                                    artistName: track.artistName,
                                  });
                                }}
                                className="hover:text-white hover:underline underline-offset-2 text-left"
                              >
                                {track.featuredArtists &&
                                track.featuredArtists.length > 0 &&
                                !track.artistName.toLowerCase().includes('ft.') &&
                                !track.artistName.toLowerCase().includes('feat.')
                                  ? `${track.artistName} ft. ${track.featuredArtists.join(', ')}`
                                  : track.artistName}
                              </button>
                              {track.isOfficialHint ? ' · Official' : ''}
                              {' · '}
                              {track.sourceLabel}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
                            aria-label="Favorite track"
                            className={`p-1.5 rounded-lg ${
                              liked
                                ? 'text-rose-400'
                                : 'text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            aria-label="Add to queue"
                            className="p-1.5 rounded-lg text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                          </button>
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                            <AddToPlaylistButton
                              trackId={track.id}
                              trackObj={track}
                              compact
                            />
                          </div>
                          <span className="text-xs font-mono-tabular text-zinc-400 ml-1">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* YouTube Channels / Artists */}
            {ytChannels.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Artist Channels
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                  {ytChannels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        navigateTo('yt-channel', { youtubeChannelId: ch.id })
                      }
                      className="group flex flex-col items-center text-center p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="w-20 h-20 rounded-full overflow-hidden mb-2.5 ring-1 ring-white/15">
                        <ArtworkImage
                          src={ch.artwork}
                          alt={ch.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-semibold text-white truncate w-full flex items-center justify-center gap-1">
                        <span className="truncate">{ch.name}</span>
                        <UserCheck className="w-3 h-3 text-zinc-400 shrink-0" />
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Channel
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Spotify & YouTube Playlists */}
            {spPlaylists.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Spotify Playlists
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {spPlaylists.map((pl) => (
                    <button
                      key={`sp-pl-${pl.id}`}
                      type="button"
                      disabled={loadingCollectionId === `playlist:${pl.id}`}
                      onClick={() =>
                        void handleOpenSpotifyCollection('playlist', pl.id)
                      }
                      className="flex items-center gap-3.5 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors text-left disabled:opacity-60"
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-white/10 flex items-center justify-center">
                        {pl.artwork ? (
                          <ArtworkImage
                            src={pl.artwork}
                            alt={pl.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-5 h-5 text-zinc-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {pl.title}
                        </p>
                        <p className="text-xs text-emerald-300/85 truncate mt-0.5">
                          {pl.ownerName} · {pl.trackCount} tracks
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {ytPlaylists.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  YouTube Playlists
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {ytPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigateTo('yt-playlist', { youtubePlaylistId: pl.id })
                      }
                      className="flex items-center gap-3.5 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors text-left"
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-white/10">
                        <ArtworkImage
                          src={pl.artwork}
                          alt={pl.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {pl.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {pl.channelTitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Local Demo Albums & Saved Playlists */}
            {!q && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Demo Soundscapes
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                  {localResults.albums.map((album) => (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() =>
                        navigateTo('album', { albumId: album.id })
                      }
                      className="group text-left p-2.5 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-2">
                        <ArtworkImage
                          src={album.artwork}
                          alt={album.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="text-xs font-semibold text-white truncate">
                        {album.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {album.artistName}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {localResults.playlists.length > 0 && (
              <section>
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Your Local Playlists
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {localResults.playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigateTo('playlist', { playlistId: pl.id })
                      }
                      className="flex items-center gap-3.5 p-3.5 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors text-left"
                    >
                      <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <Disc3 className="w-5 h-5 text-zinc-300" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {pl.name}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                          {pl.trackIds.length} tracks
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Empty Search State */}
            {q &&
              displayedSongs.length === 0 &&
              spArtists.length === 0 &&
              spAlbums.length === 0 &&
              spPlaylists.length === 0 &&
              mbArtists.length === 0 &&
              mbReleases.length === 0 &&
              ytPlaylists.length === 0 &&
              ytChannels.length === 0 && (
                <div className="py-16 flex flex-col items-center text-center text-zinc-400">
                  <SearchIcon className="w-8 h-8 mb-3 opacity-60" />
                  <p className="text-base font-medium text-zinc-200">
                    No matches found
                  </p>
                  <p className="text-sm mt-1">
                    Try another song title, artist name, or filter.
                  </p>
                </div>
              )}

            {/* Pagination Load More */}
            {q && nextPageToken && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={ytLoadingMore}
                  className="px-5 py-2.5 rounded-xl text-xs font-medium text-white vybe-glass-subtle hover:bg-white/15 disabled:opacity-50 transition-colors"
                >
                  {ytLoadingMore ? 'Loading more...' : 'Load More Results'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}
