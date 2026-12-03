import {
  AlertTriangle,
  Disc3,
  Loader2,
  Pause,
  Play,
  Search,
  UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { MusicEntityArtistHit } from '../services/metadataService';
import { formatTime } from '../services/musicProvider';
import {
  SEARCH_DEBOUNCE_MS,
  unifiedMusicSearch,
} from '../services/musicSearchService';
import {
  fetchSpotifyAlbum,
  SpotifyAlbumHit,
  SpotifyArtistHit,
} from '../services/spotifyProvider';
import { MusicBrainzReleaseGroup, Track } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

export function MusicHubPanels() {
  const {
    searchQuery,
    setSearchQuery,
    settings,
    youtubeConfigured,
    spotifyStatus,
    refreshSpotifyStatus,
    discoveredYouTubeTracks,
    tracks,
    albums,
    artists,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    navigateTo,
  } = useVybe();

  const [loading, setLoading] = useState(false);
  const [ytWarning, setYtWarning] = useState<string | null>(null);
  const [spWarning, setSpWarning] = useState<string | null>(null);
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [spResults, setSpResults] = useState<Track[]>([]);
  const [spArtists, setSpArtists] = useState<SpotifyArtistHit[]>([]);
  const [spAlbums, setSpAlbums] = useState<SpotifyAlbumHit[]>([]);
  const [mbArtists, setMbArtists] = useState<MusicEntityArtistHit[]>([]);
  const [mbReleases, setMbReleases] = useState<MusicBrainzReleaseGroup[]>([]);
  const [loadingSpAlbumId, setLoadingSpAlbumId] = useState<string | null>(null);
  const latestSearchIdRef = useRef(0);

  const q = searchQuery.trim();
  const sourceFilter = settings.activeMusicSource;
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  useEffect(() => {
    if (!q) {
      latestSearchIdRef.current += 1;
      setYtResults([]);
      setSpResults([]);
      setSpArtists([]);
      setSpAlbums([]);
      setYtWarning(null);
      setSpWarning(null);
      setMbArtists([]);
      setMbReleases([]);
      setLoading(false);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setYtWarning(null);
      setSpWarning(null);
      try {
        const res = await unifiedMusicSearch({
          query: q,
          filter: sourceFilter === 'spotify' ? 'all' : 'songs',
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
        setYtResults(res.videos);
        setSpResults(res.spotifyTracks);
        setSpArtists(res.spotifyArtists);
        setSpAlbums(res.spotifyAlbums);
        setMbArtists(res.mbArtists);
        setMbReleases(res.mbReleases);
        if (res.ytError) {
          setYtWarning(res.ytError.message);
        }
        if (res.spotifyError) {
          setSpWarning(res.spotifyError.message);
          if (res.spotifyError.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
        }
      } finally {
        if (!controller.signal.aborted && latestSearchIdRef.current === searchId) {
          setLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    q,
    youtubeConfigured,
    spAuthenticated,
    sourceFilter,
    registerTracks,
    refreshSpotifyStatus,
  ]);

  const localMatches = useMemo(() => {
    const ql = q.toLowerCase();
    const demoOnly = tracks.filter((t) => t.sourceType === 'demo');
    if (!ql) return demoOnly;
    return demoOnly.filter(
      (t) =>
        t.title.toLowerCase().includes(ql) ||
        t.artistName.toLowerCase().includes(ql) ||
        t.albumTitle.toLowerCase().includes(ql)
    );
  }, [q, tracks]);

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

  const displayedTracks = useMemo(() => {
    if (sourceFilter === 'local-demo') return localMatches;
    if (sourceFilter === 'youtube') {
      return q ? ytResults : discoveredYouTubeTracks;
    }
    if (sourceFilter === 'spotify') {
      return q ? spResults : savedSpotifyTracks;
    }
    if (q) {
      const combined = [...spResults, ...ytResults];
      return combined.length > 0 ? combined : localMatches;
    }
    return discoveredYouTubeTracks.length > 0
      ? [...savedSpotifyTracks.slice(0, 4), ...discoveredYouTubeTracks]
      : localMatches;
  }, [
    sourceFilter,
    q,
    ytResults,
    spResults,
    savedSpotifyTracks,
    localMatches,
    discoveredYouTubeTracks,
  ]);

  const matchingDemoArtists = useMemo(() => {
    if (!q) return artists;
    const ql = q.toLowerCase();
    return artists.filter((a) => a.name.toLowerCase().includes(ql));
  }, [q, artists]);

  const handleOpenSpotifyAlbum = async (albumId: string) => {
    if (loadingSpAlbumId) return;
    setLoadingSpAlbumId(albumId);
    try {
      const alb = await fetchSpotifyAlbum(albumId);
      if (alb.tracks.length > 0) {
        registerTracks(alb.tracks);
        playTrack(
          alb.tracks[0].id,
          alb.tracks.map((t) => t.id),
          alb.tracks[0]
        );
      }
    } catch {
      setSpWarning('Unable to load tracks for that Spotify album.');
    } finally {
      setLoadingSpAlbumId(null);
    }
  };

  return (
    <section
      aria-label="Music Hub Explorer"
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-3 overflow-hidden"
    >
      {/* Integrated Music-Only Search Bar */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search songs, artists, albums..."
            aria-label="Search Music Hub"
            className="w-full pl-8 pr-3 py-2 rounded-xl text-xs text-white placeholder:text-zinc-400 bg-white/[0.07] border border-white/10 focus:outline-none focus:ring-1 focus:ring-white/30"
          />
        </div>
        <button
          type="button"
          onClick={() => navigateTo('search')}
          className="px-3 py-2 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 shrink-0"
        >
          Full View
        </button>
      </div>

      {/* Scrollable Music-Only Discovery Content */}
      <div className="flex-1 overflow-y-auto vybe-scroll space-y-4 pr-1">
        {ytWarning && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{ytWarning}</span>
          </div>
        )}
        {spWarning && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{spWarning}</span>
          </div>
        )}
        {sourceFilter === 'spotify' && !spAuthenticated && (
          <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/20 flex items-center justify-between gap-2 text-[11px] text-emerald-100">
            <span>Connect Spotify in Settings to search your Spotify catalog.</span>
            <button
              type="button"
              onClick={() => navigateTo('settings')}
              className="px-2 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 font-medium shrink-0"
            >
              Settings
            </button>
          </div>
        )}
        {loading && (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-300">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Searching music catalog...</span>
          </div>
        )}

        {/* Resolved Music Artists */}
        {(spArtists.length > 0 ||
          mbArtists.length > 0 ||
          matchingDemoArtists.length > 0) && (
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              Artists
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {spArtists.slice(0, 4).map((a) => (
                <button
                  key={`sp-${a.id}`}
                  type="button"
                  onClick={() => navigateTo('artist', { artistName: a.name })}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/15 text-xs text-white transition-colors"
                >
                  <UserCheck className="w-3 h-3 text-emerald-300" />
                  <span>{a.name}</span>
                </button>
              ))}
              {mbArtists.slice(0, 4).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() =>
                    navigateTo('artist', { artistId: a.id, artistName: a.name })
                  }
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/15 text-xs text-white transition-colors"
                >
                  <UserCheck className="w-3 h-3 text-zinc-300" />
                  <span>{a.name}</span>
                </button>
              ))}
              {matchingDemoArtists.slice(0, 3).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() =>
                    navigateTo('artist', { artistId: a.id, artistName: a.name })
                  }
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/15 text-xs text-white transition-colors"
                >
                  <UserCheck className="w-3 h-3 text-zinc-300" />
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Resolved Spotify Albums, MusicBrainz Releases or Demo Albums */}
        {(spAlbums.length > 0 || mbReleases.length > 0 || !q) && (
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              {q ? 'Albums, EPs & Singles' : 'Featured Releases'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {q
                ? [
                    ...spAlbums.slice(0, 4).map((alb) => (
                      <button
                        key={`sp-alb-${alb.id}`}
                        type="button"
                        disabled={loadingSpAlbumId === alb.id}
                        onClick={() => void handleOpenSpotifyAlbum(alb.id)}
                        className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors min-w-0 disabled:opacity-60"
                      >
                        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900 flex items-center justify-center">
                          {alb.artwork ? (
                            <ArtworkImage
                              src={alb.artwork}
                              alt={alb.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">
                            {alb.title}
                          </p>
                          <p className="text-[10px] text-emerald-300/90 truncate">
                            {alb.artistName} · Spotify
                          </p>
                        </div>
                      </button>
                    )),
                    ...mbReleases.slice(0, 6).map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() =>
                          navigateTo('mb-album', { mbReleaseId: rel.id })
                        }
                        className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors min-w-0"
                      >
                        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900 flex items-center justify-center">
                          {rel.artwork ? (
                            <ArtworkImage
                              src={rel.artwork}
                              alt={rel.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">
                            {rel.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {rel.artistName} · {rel.primaryType}
                          </p>
                        </div>
                      </button>
                    )),
                  ]
                : albums.slice(0, 6).map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('album', { albumId: alb.id })}
                      className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors min-w-0"
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                        <ArtworkImage
                          src={alb.artwork}
                          alt={alb.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">
                          {alb.title}
                        </p>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {alb.artistName}
                        </p>
                      </div>
                    </button>
                  ))}
            </div>
          </div>
        )}

        {/* Playable Music Tracks */}
        <div>
          <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
            {q ? 'Playable Music Tracks' : 'Music Discovery'}
          </h3>
          {displayedTracks.length === 0 ? (
            <p className="text-xs text-zinc-400 py-4 text-center">
              No tracks matched in the selected source.
            </p>
          ) : (
            <div className="space-y-1">
              {displayedTracks.slice(0, 14).map((tr) => {
                const active = currentTrack.id === tr.id;
                return (
                  <div
                    key={tr.id}
                    onClick={() =>
                      active
                        ? togglePlay()
                        : playTrack(
                            tr.id,
                            displayedTracks.map((x) => x.id),
                            tr
                          )
                    }
                    className={`group flex items-center justify-between gap-2.5 p-2 rounded-xl cursor-pointer transition-colors ${
                      active ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                        <ArtworkImage
                          src={tr.artwork}
                          alt={tr.title}
                          className="w-full h-full object-cover"
                        />
                        <div
                          className={`absolute inset-0 bg-black/45 flex items-center justify-center ${
                            active
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {active && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 text-white fill-white" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">
                          {tr.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {tr.artistName} · {tr.sourceLabel}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                      {formatTime(tr.duration)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
