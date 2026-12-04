import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CornerDownRight,
  Disc3,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Search,
  Shuffle,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import {
  fetchSpotifyArtistAlbums,
  fetchSpotifyArtistProfile,
  searchSpotifyArtistCatalog,
  setSpotifyArtistFollowing,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import {
  SpotifyAlbumSummary,
  SpotifyArtistAlbumGroup,
  SpotifyArtistProfileData,
  Track,
} from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

function formatFollowers(count: number | null): string | null {
  if (count === null || !Number.isFinite(count) || count <= 0) return null;
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M followers`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K followers`;
  }
  return `${count.toLocaleString()} followers`;
}

type DiscographyTab = 'album' | 'single' | 'compilation' | 'appears_on';

export function ArtistProfileView() {
  const {
    selectedArtistId,
    selectedArtistName,
    spotifyStatus,
    refreshSpotifyStatus,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlay,
    playNext,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    goBack,
    settings,
  } = useVybe();

  const targetArtistId =
    selectedArtistId?.trim() ||
    (!selectedArtistName && currentTrack?.artistId.startsWith('sp-art-')
      ? currentTrack.artistId
      : '');
  const targetArtistName =
    selectedArtistName?.trim() ||
    (!targetArtistId ? currentTrack?.artistName || '' : '');

  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  const [loading, setLoading] = useState(Boolean(spAuthenticated && (targetArtistId || targetArtistName)));
  const [error, setError] = useState<{
    message: string;
    needsReconnect: boolean;
  } | null>(null);
  const [profile, setProfile] = useState<SpotifyArtistProfileData | null>(null);
  const [activeTab, setActiveTab] = useState<DiscographyTab>('album');
  const [extraAlbums, setExtraAlbums] = useState<
    Partial<Record<SpotifyArtistAlbumGroup, SpotifyAlbumSummary[]>>
  >({});
  const [hasMoreByGroup, setHasMoreByGroup] = useState<
    Partial<Record<SpotifyArtistAlbumGroup, number | null>>
  >({});
  const [loadingMoreGroup, setLoadingMoreGroup] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [followNotice, setFollowNotice] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  // Artist-scoped catalog search state
  const [artistSearchInput, setArtistSearchInput] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchNextOffset, setSearchNextOffset] = useState<number | null>(null);
  const [searchIndexedReleases, setSearchIndexedReleases] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchRetryCounter, setSearchRetryCounter] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const trimmed = artistSearchInput.trim();
    if (!trimmed) {
      setDebouncedSearchQuery('');
      setSearchResults([]);
      setSearchTotal(0);
      setSearchNextOffset(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [artistSearchInput]);

  useEffect(() => {
    setArtistSearchInput('');
    setDebouncedSearchQuery('');
    setSearchResults([]);
    setSearchTotal(0);
    setSearchNextOffset(null);
    setSearchIndexedReleases(0);
    setSearchError(null);
    setSearchLoading(false);
  }, [targetArtistId, targetArtistName]);

  useEffect(() => {
    if (!spAuthenticated || !profile?.id || !debouncedSearchQuery) {
      return;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(null);

    searchSpotifyArtistCatalog(
      profile.id,
      debouncedSearchQuery,
      { offset: 0, limit: 25 },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.tracks.length > 0) {
          registerTracks(res.tracks);
        }
        setSearchResults(res.tracks);
        setSearchTotal(res.total);
        setSearchNextOffset(res.hasMore ? res.nextOffset : null);
        setSearchIndexedReleases(res.indexedReleaseCount || 0);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSearchError(
          err instanceof Error
            ? err.message
            : 'Unable to search this artist catalog right now.'
        );
        setSearchResults([]);
        setSearchTotal(0);
        setSearchNextOffset(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      });

    return () => controller.abort();
  }, [spAuthenticated, profile?.id, debouncedSearchQuery, searchRetryCounter, registerTracks]);

  useEffect(() => {
    if (!spAuthenticated || (!targetArtistId && !targetArtistName)) {
      setLoading(false);
      setError(null);
      setProfile(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setFollowNotice(null);
    setExtraAlbums({});
    setHasMoreByGroup({});

    fetchSpotifyArtistProfile(
      {
        id: targetArtistId || undefined,
        name: targetArtistName || undefined,
      },
      controller.signal
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.popularTracks.length > 0) {
          registerTracks(data.popularTracks);
        }
        setProfile(data);
        setHasMoreByGroup({
          album: data.hasMorePrimary ? data.albums.length : null,
          single: data.hasMorePrimary ? data.singlesAndEps.length : null,
          compilation: data.hasMoreSecondary ? data.compilations.length : null,
          appears_on: data.hasMoreSecondary ? data.appearsOn.length : null,
        });
        // Pick first non-empty discography tab cleanly
        if (data.albums.length > 0) setActiveTab('album');
        else if (data.singlesAndEps.length > 0) setActiveTab('single');
        else if (data.compilations.length > 0) setActiveTab('compilation');
        else if (data.appearsOn.length > 0) setActiveTab('appears_on');
        else setActiveTab('album');
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setError({
            message: err.message,
            needsReconnect:
              err.needsScopeReconnect || err.code === 'SPOTIFY_UNAUTHENTICATED',
          });
        } else {
          setError({
            message:
              err instanceof Error
                ? err.message
                : 'Unable to load artist profile right now.',
            needsReconnect: false,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    spAuthenticated,
    targetArtistId,
    targetArtistName,
    registerTracks,
    refreshSpotifyStatus,
    retryCounter,
  ]);

  const handleConnectSpotify = async () => {
    await startSpotifyAuthPopup();
    await refreshSpotifyStatus();
  };

  const handleToggleFollow = async () => {
    if (!profile || followBusy) return;
    if (!profile.followSupported) {
      setFollowNotice(
        'Reconnect Spotify in Settings to grant follow permissions.'
      );
      return;
    }
    const nextFollow = !profile.isFollowing;
    setFollowBusy(true);
    setFollowNotice(null);
    try {
      const res = await setSpotifyArtistFollowing(profile.id, nextFollow);
      setProfile((prev) =>
        prev ? { ...prev, isFollowing: res.isFollowing } : prev
      );
    } catch (err) {
      if (err instanceof SpotifyServiceError && err.needsScopeReconnect) {
        setFollowNotice(
          'Reconnect Spotify to grant artist follow permissions.'
        );
      } else {
        setFollowNotice('Unable to update follow status right now.');
      }
    } finally {
      setFollowBusy(false);
    }
  };

  const discographyGroups = useMemo(() => {
    if (!profile) return [];
    const mergeUnique = (
      base: SpotifyAlbumSummary[],
      extra?: SpotifyAlbumSummary[]
    ) => {
      if (!extra || extra.length === 0) return base;
      const seen = new Set(base.map((b) => b.id));
      return [...base, ...extra.filter((e) => !seen.has(e.id))];
    };
    return [
      {
        id: 'album' as const,
        label: 'Albums',
        items: mergeUnique(profile.albums, extraAlbums.album),
      },
      {
        id: 'single' as const,
        label: 'Singles & EPs',
        items: mergeUnique(profile.singlesAndEps, extraAlbums.single),
      },
      {
        id: 'compilation' as const,
        label: 'Compilations',
        items: mergeUnique(profile.compilations, extraAlbums.compilation),
      },
      {
        id: 'appears_on' as const,
        label: 'Appears On',
        items: mergeUnique(profile.appearsOn, extraAlbums.appears_on),
      },
    ];
  }, [profile, extraAlbums]);

  const currentTabData =
    discographyGroups.find((g) => g.id === activeTab) || discographyGroups[0];
  const nextGroupOffset = hasMoreByGroup[activeTab] ?? null;

  const handleLoadMoreGroup = async () => {
    if (!profile || nextGroupOffset === null || loadingMoreGroup) return;
    setLoadingMoreGroup(true);
    try {
      const res = await fetchSpotifyArtistAlbums(
        profile.id,
        activeTab,
        nextGroupOffset
      );
      setExtraAlbums((prev) => ({
        ...prev,
        [activeTab]: [...(prev[activeTab] || []), ...res.items],
      }));
      setHasMoreByGroup((prev) => ({
        ...prev,
        [activeTab]: res.hasMore ? res.nextOffset : null,
      }));
    } catch {
      // Non-fatal pagination error
    } finally {
      setLoadingMoreGroup(false);
    }
  };

  const handleLoadMoreSearchResults = async () => {
    if (
      !profile ||
      !debouncedSearchQuery ||
      searchNextOffset === null ||
      searchLoadingMore
    ) {
      return;
    }
    setSearchLoadingMore(true);
    try {
      const res = await searchSpotifyArtistCatalog(
        profile.id,
        debouncedSearchQuery,
        { offset: searchNextOffset, limit: 25 }
      );
      if (res.tracks.length > 0) {
        registerTracks(res.tracks);
      }
      setSearchResults((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...res.tracks.filter((t) => !seen.has(t.id))];
      });
      setSearchTotal(res.total);
      setSearchNextOffset(res.hasMore ? res.nextOffset : null);
    } catch {
      // Non-fatal search pagination error
    } finally {
      setSearchLoadingMore(false);
    }
  };

  const renderTrackArtists = (track: Track) => {
    const list =
      track.artists && track.artists.length > 0
        ? track.artists
        : [
            {
              id: track.artistId,
              spotifyId: track.artistId.replace(/^sp-art-/, ''),
              name: track.artistName,
            },
          ];

    return (
      <span className="truncate">
        {list.map((a, idx) => (
          <span key={`${a.id}-${idx}`}>
            {idx > 0 && ', '}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigateTo('artist', {
                  artistId: a.id || undefined,
                  artistName: a.name,
                });
              }}
              className="hover:text-white hover:underline underline-offset-2 text-left"
            >
              {a.name}
            </button>
          </span>
        ))}
      </span>
    );
  };

  const renderTrackRow = (track: Track, idx: number, trackList: Track[]) => {
    const isActive = currentTrack?.id === track.id;
    const liked = isFavoriteTrack(track.id);
    const playable = track.isPlayable !== false;

    return (
      <div
        key={track.id}
        onClick={() => {
          if (!playable) return;
          if (isActive) togglePlay();
          else playTrackList(trackList, idx);
        }}
        className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl transition-colors ${
          playable ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
        } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
            {isActive && isPlaying ? (
              <Pause className="w-3.5 h-3.5 text-white mx-auto" />
            ) : (
              idx + 1
            )}
          </span>
          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
            <ArtworkImage
              src={track.artwork}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium text-white truncate">
                {track.title}
              </p>
              {track.explicit && (
                <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-semibold text-zinc-300 shrink-0">
                  E
                </span>
              )}
            </div>
            <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
              {renderTrackArtists(track)}
              {track.albumTitle && track.albumId.startsWith('sp-alb-') && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigateTo('album', {
                        albumId: track.albumId,
                      });
                    }}
                    className="hover:text-white hover:underline underline-offset-2 truncate"
                  >
                    {track.albumTitle}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => toggleFavoriteTrack(track.id, track)}
            aria-label="Toggle favorite"
            className={`p-1.5 rounded-lg ${
              liked ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => playNext(track.id, track)}
            aria-label={`Play ${track.title} next`}
            title="Play next"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
          >
            <CornerDownRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => addToQueue(track.id, track)}
            aria-label={`Add ${track.title} to queue`}
            title="Add to queue"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
          >
            <ListPlus className="w-4 h-4" />
          </button>
          <AddToPlaylistButton trackId={track.id} trackObj={track} compact />
          <span className="text-xs font-mono-tabular text-zinc-400 w-11 text-right">
            {formatTime(track.duration)}
          </span>
        </div>
      </div>
    );
  };

  const isSearchingArtist = artistSearchInput.trim().length > 0;

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {!spAuthenticated ? (
          <div className="py-14 flex flex-col items-center text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
              <Sparkles className="w-6 h-6 text-emerald-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold text-white">
                Connect Spotify to View Artists
              </h2>
              <p className="text-sm text-zinc-300 max-w-md">
                Sign in with your Spotify account to explore full artist
                profiles, top tracks, and discographies.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleConnectSpotify()}
              className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition-colors"
            >
              Connect Spotify
            </button>
          </div>
        ) : !targetArtistId && !targetArtistName ? (
          <div className="py-14 flex flex-col items-center text-center space-y-3 text-zinc-300">
            <Disc3 className="w-8 h-8 text-zinc-400" />
            <p className="text-sm">
              Select an artist from Search, an album, or the currently playing
              song to view their profile.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('search')}
              className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
            >
              Search Spotify
            </button>
          </div>
        ) : loading ? (
          <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">
              Loading {targetArtistName || 'artist'} from Spotify...
            </p>
          </div>
        ) : error || !profile ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm max-w-md">
              {error?.message ||
                `Unable to load Spotify profile for ${targetArtistName || 'this artist'}.`}
            </p>
            <div className="flex items-center gap-2">
              {error?.needsReconnect && (
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  Reconnect Spotify
                </button>
              )}
              <button
                type="button"
                onClick={() => setRetryCounter((c) => c + 1)}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white"
              >
                Retry
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Artist Hero */}
            <div className="flex flex-col md:flex-row gap-6 items-start md:items-center border-b border-white/10 pb-7">
              <div
                className="w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25 bg-zinc-900"
                style={{
                  boxShadow:
                    '0 22px 54px -12px rgba(0,0,0,0.75), 0 0 44px -10px rgba(var(--vybe-glow), 0.36)',
                }}
              >
                <ArtworkImage
                  src={profile.artwork}
                  alt={profile.name}
                  fallbackLabel={profile.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-zinc-400">Artist</p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                  {profile.name}
                </h1>

                {formatFollowers(profile.followers) && (
                  <p className="mt-1.5 text-sm text-zinc-300 tabular-nums">
                    {formatFollowers(profile.followers)}
                  </p>
                )}

                {profile.genres.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {profile.genres.slice(0, 5).map((genre) => (
                      <span
                        key={genre}
                        className="px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-[11px] text-zinc-200 capitalize"
                      >
                        {genre}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {profile.popularTracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          playTrackList(profile.popularTracks, 0, false)
                        }
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95"
                        style={{
                          backgroundColor: 'rgb(var(--vybe-primary))',
                          boxShadow:
                            '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                        }}
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>Play Popular</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          playTrackList(profile.popularTracks, 0, true)
                        }
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 transition-colors"
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>Shuffle</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleToggleFollow()}
                    disabled={followBusy}
                    title={
                      profile.followSupported
                        ? profile.isFollowing
                          ? 'Unfollow artist on Spotify'
                          : 'Follow artist on Spotify'
                        : 'Reconnect Spotify in Settings to follow artists'
                    }
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors disabled:opacity-60 ${
                      profile.isFollowing
                        ? 'bg-white/20 text-white border border-white/25'
                        : 'vybe-glass-subtle text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {profile.isFollowing ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-300" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>

                {followNotice && (
                  <p className="mt-2 text-xs text-amber-200">{followNotice}</p>
                )}
              </div>
            </div>

            {/* Artist-Scoped Catalog Search */}
            <section aria-label="Search this artist" className="space-y-3">
              <div className="relative flex items-center rounded-2xl bg-white/[0.06] border border-white/15 focus-within:border-white/35 focus-within:bg-white/[0.09] transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <Search className="w-4 h-4 text-zinc-400 ml-4 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={artistSearchInput}
                  onChange={(e) => setArtistSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && artistSearchInput) {
                      e.preventDefault();
                      setArtistSearchInput('');
                    }
                  }}
                  placeholder={`Search songs by ${profile.name}...`}
                  aria-label={`Search ${profile.name} catalog`}
                  className="w-full bg-transparent px-3 py-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none"
                />
                {searchLoading && (
                  <Loader2 className="w-4 h-4 text-zinc-300 animate-spin mr-2 shrink-0" />
                )}
                {artistSearchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setArtistSearchInput('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear artist search"
                    className="p-2 mr-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isSearchingArtist && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-display text-lg font-semibold text-white">
                        Search Results in {profile.name}
                      </h2>
                      {!searchLoading && !searchError && (
                        <span className="text-xs text-zinc-400 tabular-nums">
                          {searchTotal} {searchTotal === 1 ? 'song' : 'songs'}
                          {searchIndexedReleases > 0
                            ? ` · ${searchIndexedReleases} releases scanned`
                            : ''}
                        </span>
                      )}
                    </div>

                    {searchResults.length > 0 && (
                      <button
                        type="button"
                        onClick={() => playTrackList(searchResults, 0, false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Play Results</span>
                      </button>
                    )}
                  </div>

                  {searchLoading && searchResults.length === 0 ? (
                    <div className="py-10 flex flex-col items-center gap-2.5 text-zinc-300 vybe-glass-subtle rounded-2xl">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <p className="text-xs">
                        Searching {profile.name}&apos;s Spotify catalog...
                      </p>
                    </div>
                  ) : searchError ? (
                    <div className="py-8 px-4 flex flex-col items-center gap-2.5 text-center vybe-glass-subtle rounded-2xl">
                      <AlertTriangle className="w-5 h-5 text-amber-300" />
                      <p className="text-xs text-zinc-300 max-w-md">
                        {searchError}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSearchRetryCounter((c) => c + 1)}
                        className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                      >
                        Retry
                      </button>
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2.5 vybe-glass-subtle rounded-2xl">
                      <p className="text-sm text-zinc-200">
                        No matching songs found for &ldquo;{debouncedSearchQuery || artistSearchInput.trim()}&rdquo; in {profile.name}&apos;s catalog.
                      </p>
                      <button
                        type="button"
                        onClick={() => setArtistSearchInput('')}
                        className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                      >
                        Clear Search
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        {searchResults.map((track, idx) =>
                          renderTrackRow(track, idx, searchResults)
                        )}
                      </div>

                      {searchNextOffset !== null && (
                        <div className="flex justify-center pt-2">
                          <button
                            type="button"
                            onClick={() => void handleLoadMoreSearchResults()}
                            disabled={searchLoadingMore}
                            className="px-4 py-2 rounded-xl text-xs font-medium text-white vybe-glass-subtle hover:bg-white/15 disabled:opacity-50 transition-colors"
                          >
                            {searchLoadingMore
                              ? 'Loading...'
                              : 'Load More Matching Songs'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Popular Tracks */}
            {!isSearchingArtist && profile.popularTracks.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  Popular
                </h2>
                <div className="space-y-1">
                  {profile.popularTracks.map((track, idx) =>
                    renderTrackRow(track, idx, profile.popularTracks)
                  )}
                </div>
              </section>
            )}

            {/* Discography Tabs */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-white">
                  Discography
                </h2>

                <div
                  role="tablist"
                  aria-label="Discography categories"
                  className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/10"
                >
                  {discographyGroups.map((grp) => {
                    const active = activeTab === grp.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(grp.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-zinc-950'
                            : 'text-zinc-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {grp.label}
                        {grp.items.length > 0 ? ` (${grp.items.length})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!currentTabData || currentTabData.items.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400 vybe-glass-subtle rounded-2xl">
                  No releases found in {currentTabData?.label || 'this category'}.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {currentTabData.items.map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() =>
                          navigateTo('album', { albumId: alb.id })
                        }
                        className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/12 transition-colors"
                      >
                        <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-zinc-900 flex items-center justify-center">
                          {alb.artwork ? (
                            <ArtworkImage
                              src={alb.artwork}
                              alt={alb.title}
                              fallbackLabel={alb.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <Disc3 className="w-7 h-7 text-zinc-500" />
                          )}
                        </div>
                        <p className="font-display text-sm font-semibold text-white truncate">
                          {alb.title}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums truncate">
                          {alb.releaseDate ? alb.releaseDate.slice(0, 4) : ''}
                          {alb.releaseDate ? ' · ' : ''}
                          {alb.primaryType}
                          {alb.totalTracks > 0
                            ? ` · ${alb.totalTracks} tracks`
                            : ''}
                        </p>
                      </button>
                    ))}
                  </div>

                  {nextGroupOffset !== null && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => void handleLoadMoreGroup()}
                        disabled={loadingMoreGroup}
                        className="px-4 py-2 rounded-xl text-xs font-medium text-white vybe-glass-subtle hover:bg-white/15 disabled:opacity-50 transition-colors"
                      >
                        {loadingMoreGroup ? 'Loading...' : 'Load More Releases'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </motion.div>
  );
}
