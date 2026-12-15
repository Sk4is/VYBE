import {
  AlertTriangle,
  Award,
  Check,
  Disc3,
  Heart,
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
import { useQuickPreview } from '../../context/QuickPreviewContext';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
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
import {
  extractArtworkShareSuggestions,
  getFallbackShareColors,
  ShareColorOption,
} from '../../utils/artworkPalette';
import { formatCompactCount } from '../../utils/musicHubData';
import { buildQuickPreviewKey } from '../../utils/quickPreviewLogic';
import { ArtworkImage } from '../ArtworkImage';
import {
  QuickPreviewButton,
  QuickPreviewPanel,
} from '../QuickPreviewControls';
import { RatingBadge } from '../RatingBadge';
import { SongRowContextMenu } from '../SongRowContextMenu';
import { ArtistRankingsModal } from '../rankings/ArtistRankingsModal';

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
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
    activePalette,
  } = useVybe();
  const { isRowExpanded } = useQuickPreview();
  const { t, locale, formatNumber } = useTranslation();

  const targetArtistId =
    selectedArtistId?.trim() ||
    (!selectedArtistName && currentTrack?.artistId.startsWith('sp-art-')
      ? currentTrack.artistId
      : '');
  const targetArtistName =
    selectedArtistName?.trim() ||
    (!targetArtistId ? currentTrack?.artistName || '' : '');

  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  const [loading, setLoading] = useState(
    Boolean(spAuthenticated && (targetArtistId || targetArtistName))
  );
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
  const [bannerFailed, setBannerFailed] = useState(false);
  const [artworkBgFailed, setArtworkBgFailed] = useState(false);
  const [bannerPalette, setBannerPalette] = useState<{
    primaryHex: string;
    secondaryHex: string;
    accentHex: string;
  } | null>(null);
  const [artistRankingsOpen, setArtistRankingsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const formatFollowers = (count: number | null): string | null => {
    if (count === null || !Number.isFinite(count) || count <= 0) return null;
    return t('common.followersCount', {
      count: formatCompactCount(count, locale),
    });
  };

  const translatePrimaryType = (type: SpotifyAlbumSummary['primaryType']) => {
    switch (type) {
      case 'Single':
        return t('common.single');
      case 'EP':
        return t('common.ep');
      case 'Compilation':
        return t('common.compilation');
      default:
        return t('common.album');
    }
  };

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
          err instanceof Error ? err.message : t('artist.error')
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
  }, [
    spAuthenticated,
    profile?.id,
    debouncedSearchQuery,
    searchRetryCounter,
    registerTracks,
    t,
  ]);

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
    setBannerFailed(false);
    setArtworkBgFailed(false);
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
              err.needsScopeReconnect ||
              err.code === 'SPOTIFY_UNAUTHENTICATED',
          });
        } else {
          setError({
            message: err instanceof Error ? err.message : t('artist.error'),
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
    t,
  ]);

  const distinctBannerUrl =
    profile?.bannerUrl && profile.bannerUrl !== profile.artwork && !bannerFailed
      ? profile.bannerUrl
      : null;
  const hasBlurredArtworkBg = Boolean(
    !distinctBannerUrl && profile?.artwork && !artworkBgFailed
  );

  useEffect(() => {
    if (!profile || distinctBannerUrl) {
      setBannerPalette(null);
      return;
    }

    let cancelled = false;
    const fallbackColors = getFallbackShareColors(activePalette);
    const pickColors = (options: ShareColorOption[]) => {
      const grad =
        options.find((opt) => opt.kind === 'gradient') ||
        options.find((opt) => opt.kind === 'dominant') ||
        options[0];
      const dom = options.find((opt) => opt.kind === 'dominant') || grad;
      return {
        primaryHex: grad.primaryHex,
        secondaryHex: dom.secondaryHex,
        accentHex: grad.accentHex,
      };
    };

    setBannerPalette(pickColors(fallbackColors));

    const sourceArt = profile.artwork || profile.popularTracks[0]?.artwork || null;
    if (!sourceArt) {
      return;
    }

    void extractArtworkShareSuggestions(sourceArt, activePalette).then(
      (options) => {
        if (cancelled) return;
        setBannerPalette(pickColors(options));
      }
    );

    return () => {
      cancelled = true;
    };
  }, [profile, distinctBannerUrl, activePalette]);

  const handleConnectSpotify = async () => {
    await startSpotifyAuthPopup();
    await refreshSpotifyStatus();
  };

  const handleToggleFollow = async () => {
    if (!profile || followBusy) return;
    if (!profile.followSupported) {
      setFollowNotice(t('artist.followScopeTooltip'));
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
        setFollowNotice(t('artist.followScopeTooltip'));
      } else {
        setFollowNotice(t('artist.error'));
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
        label: t('artist.albums'),
        items: mergeUnique(profile.albums, extraAlbums.album),
      },
      {
        id: 'single' as const,
        label: t('artist.singlesAndEps'),
        items: mergeUnique(profile.singlesAndEps, extraAlbums.single),
      },
      {
        id: 'compilation' as const,
        label: t('artist.compilations'),
        items: mergeUnique(profile.compilations, extraAlbums.compilation),
      },
      {
        id: 'appears_on' as const,
        label: t('artist.appearsOn'),
        items: mergeUnique(profile.appearsOn, extraAlbums.appears_on),
      },
    ];
  }, [profile, extraAlbums, t]);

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
        const seen = new Set(prev.map((tr) => tr.id));
        return [...prev, ...res.tracks.filter((tr) => !seen.has(tr.id))];
      });
      setSearchTotal(res.total);
      setSearchNextOffset(res.hasMore ? res.nextOffset : null);
    } catch {
      // Non-fatal search pagination error
    } finally {
      setSearchLoadingMore(false);
    }
  };

  const formatTrackSubtitle = (track: Track) => {
    const artistNames =
      track.artists && track.artists.length > 0
        ? track.artists.map((a) => a.name).join(', ')
        : track.artistName;
    return track.albumTitle ? `${artistNames} · ${track.albumTitle}` : artistNames;
  };

  const renderTrackRow = (track: Track, idx: number, trackList: Track[]) => {
    const isActive = currentTrack?.id === track.id;
    const liked = isFavoriteTrack(track.id);
    const playable = track.isPlayable !== false;
    const previewKey = buildQuickPreviewKey(
      track,
      `artist-profile:${selectedArtistId || 'artist'}:${idx}`
    );
    const rowPreviewOpen = isRowExpanded(previewKey);

    return (
      <div key={`${track.id}-${idx}`}>
        <div
          onClick={() => {
            if (!playable) return;
            if (isActive) togglePlay();
            else playTrackList(trackList, idx);
          }}
          className={`group flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors touch-manipulation ${
            playable ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
          } ${
            rowPreviewOpen
              ? 'bg-white/[0.1] ring-1 ring-white/15'
              : isActive
                ? 'bg-white/15'
                : 'hover:bg-white/[0.06]'
          }`}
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
              <p className="text-xs text-zinc-400 truncate">
                {formatTrackSubtitle(track)}
              </p>
            </div>
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <QuickPreviewButton previewKey={previewKey} track={track} />
            <RatingBadge track={track} compact />
            <button
              type="button"
              onClick={() => toggleFavoriteTrack(track.id, track)}
              aria-label={
                liked ? t('common.removeFavorite') : t('common.favorite')
              }
              className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                liked
                  ? 'text-rose-400'
                  : 'text-zinc-400 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
            </button>
            <SongRowContextMenu
              track={track}
              onPlay={() => {
                if (!playable) return;
                playTrackList(trackList, idx);
              }}
            />
            {typeof track.streamCount === 'number' &&
              Number.isFinite(track.streamCount) &&
              track.streamCount > 0 && (
                <span className="text-xs font-mono-tabular text-zinc-400 hidden md:inline-block pr-2">
                  {formatNumber(track.streamCount)}
                </span>
              )}
            <span className="text-xs font-mono-tabular text-zinc-400 w-10 sm:w-11 text-right hidden sm:inline-block">
              {formatTime(track.duration)}
            </span>
          </div>
        </div>
        <QuickPreviewPanel previewKey={previewKey} track={track} />
      </div>
    );
  };

  const isSearchingArtist = artistSearchInput.trim().length > 0;
  const followersLabel = profile ? formatFollowers(profile.followers) : null;

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5.25rem))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl overflow-hidden p-4 sm:p-8 space-y-6 sm:space-y-8">

        {!spAuthenticated ? (
          <div className="py-14 flex flex-col items-center text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
              <Sparkles className="w-6 h-6 text-emerald-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold text-white">
                {t('artist.connectTitle')}
              </h2>
              <p className="text-sm text-zinc-300 max-w-md">
                {t('artist.connectBody')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleConnectSpotify()}
              className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition-colors"
            >
              {t('nav.connectSpotify')}
            </button>
          </div>
        ) : !targetArtistId && !targetArtistName ? (
          <div className="py-14 flex flex-col items-center text-center space-y-3 text-zinc-300">
            <Disc3 className="w-8 h-8 text-zinc-400" />
            <p className="text-sm">{t('artist.selectPrompt')}</p>
            <button
              type="button"
              onClick={() => navigateTo('search')}
              className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
            >
              {t('player.searchSpotifyCta')}
            </button>
          </div>
        ) : loading ? (
          <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">{t('artist.loading')}</p>
          </div>
        ) : error || !profile ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm max-w-md">
              {error?.message || t('artist.error')}
            </p>
            <div className="flex items-center gap-2">
              {error?.needsReconnect && (
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  {t('home.reconnectSpotify')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setRetryCounter((c) => c + 1)}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white"
              >
                {t('common.retry')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Artist Hero with Authentic Banner or Blurred Portrait Fallback & Seamless Bottom Fade */}
            <div
              data-testid="artist-hero-banner"
              className="relative -mx-4 -mt-4 sm:-mx-8 sm:-mt-8 px-4 pt-7 pb-10 sm:px-8 sm:pt-12 sm:pb-14 -mb-2 sm:-mb-3 overflow-hidden"
            >
              {/* Full-bleed Backdrop Masked to Fade Gradually into the Page Surface */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden select-none"
                style={{
                  maskImage:
                    'linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.95) 42%, rgba(0,0,0,0.48) 76%, rgba(0,0,0,0) 100%)',
                  WebkitMaskImage:
                    'linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.95) 42%, rgba(0,0,0,0.48) 76%, rgba(0,0,0,0) 100%)',
                }}
              >
                {/* Dominant Color Ambient Base */}
                <div
                  data-testid="artist-hero-adaptive-backdrop"
                  className="absolute inset-0 transition-[background] duration-700"
                  style={{
                    background: bannerPalette
                      ? `radial-gradient(ellipse 80% 90% at 20% 34%, ${bannerPalette.primaryHex}88 0%, transparent 68%), radial-gradient(ellipse 70% 80% at 82% 28%, ${bannerPalette.accentHex}44 0%, transparent 66%), linear-gradient(135deg, ${bannerPalette.primaryHex}55 0%, ${bannerPalette.secondaryHex}aa 100%)`
                      : 'radial-gradient(ellipse 80% 90% at 20% 34%, rgba(var(--vybe-primary), 0.36) 0%, transparent 68%), radial-gradient(ellipse 70% 80% at 82% 28%, rgba(var(--vybe-accent), 0.24) 0%, transparent 66%)',
                  }}
                />

                {distinctBannerUrl ? (
                  <img
                    data-testid="artist-hero-authentic-banner"
                    src={distinctBannerUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={() => setBannerFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover object-center opacity-82"
                  />
                ) : hasBlurredArtworkBg ? (
                  <img
                    data-testid="artist-hero-blurred-artwork"
                    src={profile.artwork}
                    alt=""
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={() => setArtworkBgFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover object-[50%_24%] scale-125 blur-[22px] saturate-135 opacity-62"
                  />
                ) : null}

                {/* Subtle Contrast & Color Blend Overlay (masked at bottom along with image) */}
                <div
                  className="absolute inset-0"
                  style={{
                    background: distinctBannerUrl
                      ? 'linear-gradient(90deg, rgba(10, 11, 18, 0.58) 0%, rgba(10, 11, 18, 0.24) 55%, rgba(10, 11, 18, 0.42) 100%), linear-gradient(180deg, rgba(10, 11, 18, 0.22) 0%, rgba(10, 11, 18, 0.14) 50%, rgba(10, 11, 18, 0.42) 100%)'
                      : bannerPalette
                        ? `linear-gradient(90deg, rgba(10, 11, 18, 0.50) 0%, rgba(10, 11, 18, 0.18) 55%, rgba(10, 11, 18, 0.34) 100%), radial-gradient(ellipse 75% 85% at 18% 36%, ${bannerPalette.primaryHex}38 0%, transparent 70%)`
                        : 'linear-gradient(90deg, rgba(10, 11, 18, 0.50) 0%, rgba(10, 11, 18, 0.18) 55%, rgba(10, 11, 18, 0.34) 100%)',
                  }}
                />
              </div>

              <div className="relative z-10 flex flex-col md:flex-row gap-5 sm:gap-6 items-start md:items-center">
                <div
                  className="w-28 h-28 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25 bg-zinc-900"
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

                <div className="flex-1 min-w-0 w-full">
                <p className="text-xs font-medium text-zinc-400">
                  {t('artist.verified')}
                </p>
                <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                  {profile.name}
                </h1>

                {followersLabel && (
                  <p className="mt-1.5 text-sm text-zinc-300 tabular-nums">
                    {followersLabel}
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
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-[transform,background-color,color,box-shadow] duration-300 active:scale-95"
                        style={{
                          backgroundColor: 'var(--music-accent)',
                          color: 'var(--music-accent-contrast)',
                          boxShadow:
                            '0 8px 24px -4px rgba(var(--music-accent-rgb), 0.42)',
                        }}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>{t('artist.playPopular')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          playTrackList(profile.popularTracks, 0, true)
                        }
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 transition-colors"
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>{t('common.shuffle')}</span>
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
                          ? t('artist.unfollowTooltip')
                          : t('artist.followTooltip')
                        : t('artist.followScopeTooltip')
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
                        <span>{t('artist.following')}</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>{t('artist.follow')}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setArtistRankingsOpen(true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
                  >
                    <Award className="w-4 h-4 vybe-adaptive-text" />
                    <span>{t('rankings.artistViewRankings')}</span>
                  </button>
                </div>

                  {followNotice && (
                    <p className="mt-2 text-xs text-amber-200">{followNotice}</p>
                  )}
                </div>
                <ArtistRankingsModal
                  target={
                    artistRankingsOpen && profile
                      ? {
                          artistId: profile.id,
                          artistName: profile.name,
                          artworkHint: profile.artwork,
                        }
                      : null
                  }
                  onClose={() => setArtistRankingsOpen(false)}
                />
              </div>
            </div>

            {/* Artist-Scoped Catalog Search */}
            <section
              aria-label={t('artist.searchResults')}
              className="space-y-3"
            >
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
                  placeholder={t('artist.searchCatalogPlaceholder', {
                    artist: profile.name,
                  })}
                  aria-label={t('artist.searchCatalogPlaceholder', {
                    artist: profile.name,
                  })}
                  className="w-full min-h-[44px] bg-transparent px-3 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none"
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
                    aria-label={t('search.clearQuery')}
                    className="p-2 mr-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isSearchingArtist && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {t('artist.resultsInArtist', { artist: profile.name })}
                      </h2>
                      {!searchLoading && !searchError && (
                        <span className="text-xs text-zinc-400 tabular-nums">
                          {t('common.songsCount', { count: searchTotal })}
                          {searchIndexedReleases > 0
                            ? ` · ${t('artist.releasesScanned', {
                                count: searchIndexedReleases,
                              })}`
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
                        <span>{t('artist.playResults')}</span>
                      </button>
                    )}
                  </div>

                  {searchLoading && searchResults.length === 0 ? (
                    <div className="py-10 flex flex-col items-center gap-2.5 text-zinc-300 vybe-glass-subtle rounded-2xl">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <p className="text-xs">{t('artist.searchingCatalog')}</p>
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
                        {t('common.retry')}
                      </button>
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2.5 vybe-glass-subtle rounded-2xl">
                      <p className="text-sm text-zinc-200">
                        {t('artist.noMatchingSongs', {
                          query:
                            debouncedSearchQuery || artistSearchInput.trim(),
                          artist: profile.name,
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={() => setArtistSearchInput('')}
                        className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                      >
                        {t('search.clearQuery')}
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
                              ? t('common.loading')
                              : t('artist.loadMoreMatchingSongs')}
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
                  {t('artist.popularTracks')}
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
                  {t('artist.discography')}
                </h2>

                <div
                  role="tablist"
                  aria-label={t('artist.discography')}
                  className="flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/10 overflow-x-auto no-scrollbar max-w-full"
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
                        className={`px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-0 ${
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
                  {t('artist.noReleasesInCategory', {
                    category: currentTabData?.label || '',
                  })}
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
                          {translatePrimaryType(alb.primaryType)}
                          {alb.totalTracks > 0
                            ? ` · ${t('album.tracksCount', {
                                count: alb.totalTracks,
                              })}`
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
                        {loadingMoreGroup
                          ? t('common.loading')
                          : t('artist.loadMoreReleases')}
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
