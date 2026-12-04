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
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import { SEARCH_DEBOUNCE_MS } from '../services/musicSearchService';
import {
  searchSpotifyCatalog,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../services/spotifyProvider';
import {
  SpotifyAlbumSummary,
  SpotifyArtistSummary,
  Track,
} from '../types/music';
import { ArtworkImage } from './ArtworkImage';

export function MusicHubPanels() {
  const {
    searchQuery,
    setSearchQuery,
    settings,
    spotifyStatus,
    refreshSpotifyStatus,
    homeFeed,
    localAudioTracks,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlay,
    navigateTo,
  } = useVybe();
  const { t } = useTranslation();

  const [loading, setLoading] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [spTracks, setSpTracks] = useState<Track[]>([]);
  const [spArtists, setSpArtists] = useState<SpotifyArtistSummary[]>([]);
  const [spAlbums, setSpAlbums] = useState<SpotifyAlbumSummary[]>([]);
  const latestSearchIdRef = useRef(0);

  const q = searchQuery.trim();
  const sourceFilter = settings.activeMusicSource;
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  useEffect(() => {
    if (!q || !spAuthenticated || sourceFilter === 'local') {
      latestSearchIdRef.current += 1;
      setSpTracks([]);
      setSpArtists([]);
      setSpAlbums([]);
      setWarning(null);
      setLoading(false);
      return;
    }

    const searchId = ++latestSearchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setWarning(null);
      try {
        const res = await searchSpotifyCatalog(q, 'all', 0, controller.signal);
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        if (res.tracks.length > 0) {
          registerTracks(res.tracks);
        }
        setSpTracks(res.tracks);
        setSpArtists(res.artists);
        setSpAlbums(res.albums);
      } catch (err) {
        if (controller.signal.aborted || latestSearchIdRef.current !== searchId) {
          return;
        }
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setWarning(err.message);
        } else {
          setWarning('Unable to search Spotify right now.');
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
  }, [q, spAuthenticated, sourceFilter, registerTracks, refreshSpotifyStatus]);

  const localMatches = useMemo(() => {
    if (!q) return localAudioTracks;
    const ql = q.toLowerCase();
    return localAudioTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(ql) ||
        t.artistName.toLowerCase().includes(ql)
    );
  }, [q, localAudioTracks]);

  const idleSpotifyTracks = useMemo(() => {
    if (!homeFeed) return [];
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const tr of [...homeFeed.recentlyPlayed, ...homeFeed.topTracks]) {
      if (!seen.has(tr.id)) {
        seen.add(tr.id);
        combined.push(tr);
      }
    }
    return combined;
  }, [homeFeed]);

  const displayedTracks = useMemo(() => {
    if (sourceFilter === 'local') return localMatches;
    if (q) return spTracks.length > 0 ? spTracks : localMatches;
    return idleSpotifyTracks.length > 0 ? idleSpotifyTracks : localAudioTracks;
  }, [sourceFilter, q, spTracks, localMatches, idleSpotifyTracks, localAudioTracks]);

  const displayedAlbums = useMemo(() => {
    if (q) return spAlbums;
    if (!homeFeed) return [];
    return homeFeed.savedAlbums.length > 0
      ? homeFeed.savedAlbums
      : homeFeed.newReleases;
  }, [q, spAlbums, homeFeed]);

  const displayedArtists = useMemo(() => {
    if (q) return spArtists;
    return homeFeed?.topArtists || [];
  }, [q, spArtists, homeFeed]);

  return (
    <section
      aria-label={t('panel.searchPanel')}
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-3 overflow-hidden"
    >
      {/* Search Bar */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('hub.searchPlaceholder')}
            aria-label={t('nav.search')}
            className="w-full pl-8 pr-3 py-2 rounded-xl text-xs text-white placeholder:text-zinc-400 bg-white/[0.07] border border-white/10 focus:outline-none focus:ring-1 focus:ring-white/30"
          />
        </div>
        <button
          type="button"
          onClick={() => navigateTo('search')}
          className="px-3 py-2 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 shrink-0"
        >
          {t('hub.fullView')}
        </button>
      </div>

      {/* Scrollable Discovery Content */}
      <div className="flex-1 overflow-y-auto vybe-scroll space-y-4 pr-1">
        {warning && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{warning}</span>
          </div>
        )}

        {!spAuthenticated && (
          <div className="px-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/20 flex items-center justify-between gap-2 text-[11px] text-emerald-100">
            <span>{t('hub.connectBanner')}</span>
            <button
              type="button"
              onClick={() =>
                void startSpotifyAuthPopup().then(() => refreshSpotifyStatus())
              }
              className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold shrink-0"
            >
              {t('player.connectShort')}
            </button>
          </div>
        )}

        {loading && (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-300">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{t('search.searching')}</span>
          </div>
        )}

        {/* Artists */}
        {displayedArtists.length > 0 && (
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              {q ? t('search.artists') : t('home.topArtists')}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {displayedArtists.slice(0, 6).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() =>
                    navigateTo('artist', { artistId: a.id, artistName: a.name })
                  }
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/15 text-xs text-white transition-colors"
                >
                  <UserCheck className="w-3 h-3 text-emerald-300" />
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Albums */}
        {displayedAlbums.length > 0 && (
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              {q ? t('search.albums') : t('hub.recommendedReleases')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {displayedAlbums.slice(0, 6).map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => navigateTo('album', { albumId: alb.id })}
                  className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors min-w-0"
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
                    <p className="text-[10px] text-zinc-400 truncate">
                      {alb.artistName}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tracks */}
        <div>
          <h3 className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
            {q ? t('search.songs') : t('hub.recentAndTopTracks')}
          </h3>
          {displayedTracks.length === 0 ? (
            <p className="text-xs text-zinc-400 py-4 text-center">
              {spAuthenticated
                ? t('hub.emptyAuthenticated')
                : t('hub.emptyUnauthenticated')}
            </p>
          ) : (
            <div className="space-y-1">
              {displayedTracks.slice(0, 14).map((tr, idx) => {
                const active = currentTrack?.id === tr.id;
                return (
                  <div
                    key={tr.id}
                    onClick={() =>
                      active
                        ? togglePlay()
                        : playTrackList(displayedTracks, idx)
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
                          {tr.artistName}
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
