import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BarChart3,
  Check,
  Clock,
  Disc3,
  History,
  LayoutGrid,
  Layers,
  List,
  Loader2,
  MessageSquareText,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Trophy,
  UserRound,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuickPreview } from '../../context/QuickPreviewContext';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import type { Track } from '../../types/music';
import { buildQuickPreviewKey } from '../../utils/quickPreviewLogic';
import {
  buildCanonicalArtistKey,
  DEFAULT_ALBUMS_RANKING_PREFS,
  DEFAULT_SONGS_RANKING_PREFS,
  filterAndSortAlbumRankings,
  filterAndSortSongRankings,
  formatSongScoreFromTenths,
  getRatingCategoryForTenths,
  getRatingCategoryLabel,
  type AlbumCompletionFilter,
  type AlbumSortField,
  type ComputedAlbumRanking,
  type SongSortField,
  type SortDirection,
  type TrackRatingRecord,
} from '../../utils/rankingsLogic';
import type { CountdownLimit } from '../../utils/rankingsExtendedLogic';
import {
  getRatingColorSpec,
  getRatingColorSpecFromTenths,
} from '../../utils/ratingColors';
import {
  buildFallbackShowcaseTheme,
  resolveShowcasePaletteTheme,
  type ShowcasePaletteTheme,
} from '../../utils/showcasePalette';
import { ArtworkImage } from '../ArtworkImage';
import {
  QuickPreviewButton,
  QuickPreviewPanel,
} from '../QuickPreviewControls';
import { SongRowContextMenu } from '../SongRowContextMenu';
import { AlbumArtAtmosphere } from '../rankings/AlbumArtAtmosphere';
import { ArtistRankingsModal } from '../rankings/ArtistRankingsModal';
import { RankingsAlbumDetailView } from '../rankings/RankingsAlbumDetailView';
import { RankingsCompareSection } from '../rankings/RankingsCompareSection';
import { RankingsCountdownModal } from '../rankings/RankingsCountdownModal';
import { RankingsGlassSelect } from '../rankings/RankingsGlassSelect';
import { RankingsHistorySection } from '../rankings/RankingsHistorySection';
import { RankingsPendingAlbumsSection } from '../rankings/RankingsPendingAlbumsSection';
import { RankingsStatsSection } from '../rankings/RankingsStatsSection';
import { RankingsTierListSection } from '../rankings/RankingsTierListSection';
import {
  CircularAlbumScore,
  CompactScorePill,
} from '../rankings/RatingVisuals';

type RankingsSubmode = 'rankings' | 'tierlist' | 'compare' | 'stats' | 'pending' | 'history';
type SortOptionValue = `${AlbumSortField}:${SortDirection}`;

function ratingRecordToTrack(
  rec: TrackRatingRecord,
  getTrackById?: (id: string) => Track | undefined
): Track {
  const snap =
    rec.trackSnapshot && typeof rec.trackSnapshot === 'object'
      ? (rec.trackSnapshot as Partial<Track>)
      : null;

  const fallbackId = rec.spotifyTrackId
    ? `sp-trk-${rec.spotifyTrackId}`
    : rec.canonicalTrackKey;
  const resolvedId =
    typeof snap?.id === 'string' && snap.id ? snap.id : fallbackId;
  const liveTrack = getTrackById ? getTrackById(resolvedId) : undefined;

  return {
    id: resolvedId,
    title: snap?.title || rec.trackTitle,
    artistId: snap?.artistId ?? rec.artistId ?? '',
    artistName: snap?.artistName || rec.artistName,
    artists:
      Array.isArray(snap?.artists) && snap.artists.length > 0
        ? snap.artists
        : rec.artists.map((a) => ({
            id: a.id,
            spotifyId: a.spotifyId || '',
            name: a.name,
          })),
    albumId:
      snap?.albumId ||
      (rec.spotifyAlbumId ? `sp-alb-${rec.spotifyAlbumId}` : rec.canonicalAlbumKey || ''),
    albumTitle: snap?.albumTitle || rec.albumTitle,
    artwork: snap?.artwork || rec.albumArtwork,
    duration: snap?.duration || rec.durationSec || liveTrack?.duration || 0,
    audioUrl: snap?.audioUrl || liveTrack?.audioUrl || '',
    sourceType: rec.providerSource === 'local' ? 'local' : 'spotify',
    sourceLabel:
      snap?.sourceLabel || (rec.providerSource === 'local' ? 'Local MP3' : 'Spotify'),
    spotifyId: snap?.spotifyId || rec.spotifyTrackId || undefined,
    spotifyUri:
      snap?.spotifyUri ||
      (rec.spotifyTrackId ? `spotify:track:${rec.spotifyTrackId}` : undefined),
    isrc: snap?.isrc || rec.isrc || undefined,
    releaseDate: snap?.releaseDate || rec.albumReleaseDate || undefined,
    discNumber: snap?.discNumber || rec.discNumber || 1,
    trackNumber: snap?.trackNumber || rec.trackNumber || 1,
    externalUrl: snap?.externalUrl || liveTrack?.externalUrl,
    previewUrl: snap?.previewUrl || liveTrack?.previewUrl,
    highlightStartSec:
      snap?.highlightStartSec ?? liveTrack?.highlightStartSec ?? null,
    sha256: snap?.sha256 || liveTrack?.sha256 || undefined,
    isPlayable: snap?.isPlayable ?? true,
    genre: snap?.genre ?? '',
    lyrics: snap?.lyrics ?? null,
  };
}

function formatShortDate(ts: number, language: 'en' | 'es'): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function RankingsView() {
  const {
    user,
    setAuthModalOpen,
    computedAlbums,
    songRatingsList,
    rankingPreferences,
    rankingsLoading,
    rankingsHydrated,
    rankingsError,
    rankingsSaveStatus,
    refreshRankings,
    retryLastRankingsMutation,
    clearRankingsSaveFeedback,
    updateRankingPreferences,
    deleteTrackRating,
    openRatingModal,
    openShowcase,
    openRankingsShare,
    ratingHistory,
    getRankingReview,
    getTrackById,
    playTrackList,
    currentTrack,
    isPlaying,
    togglePlay,
    navigateTo,
    settings,
    activePalette,
    requestedRankingsTarget,
    setRequestedRankingsTarget,
  } = useVybe();
  const { isRowExpanded, cleanupScope } = useQuickPreview();
  const { t, language } = useTranslation();
  const rankingsScrollRef = useRef<HTMLDivElement | null>(null);

  const activeTab = rankingPreferences.activeTab;
  const albumsPrefs = rankingPreferences.albums;
  const songsPrefs = rankingPreferences.songs;

  const [submode, setSubmode] = useState<RankingsSubmode>('rankings');
  const [selectedRankingAlbumKey, setSelectedRankingAlbumKey] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'songs' || submode !== 'rankings' || selectedRankingAlbumKey) {
      cleanupScope('rankings-songs::');
    }
  }, [activeTab, submode, selectedRankingAlbumKey, cleanupScope]);

  useEffect(() => {
    return () => {
      cleanupScope('rankings-songs::');
    };
  }, [cleanupScope]);
  const [countdownModal, setCountdownModal] = useState<{
    open: boolean;
    limit: CountdownLimit;
  }>({ open: false, limit: 5 });
  const [artistModalTarget, setArtistModalTarget] = useState<{
    artistId?: string;
    artistName: string;
    canonicalArtistKey?: string;
    artworkHint?: string;
  } | null>(null);

  useEffect(() => {
    if (!requestedRankingsTarget) return;
    const target = requestedRankingsTarget;
    if (target.tab && target.tab !== rankingPreferences.activeTab) {
      void updateRankingPreferences({ activeTab: target.tab });
    }
    if (target.submode) {
      setSubmode(target.submode);
    }
    if (target.canonicalAlbumKey) {
      if (computedAlbums.byAlbumKey[target.canonicalAlbumKey]) {
        setSelectedRankingAlbumKey(target.canonicalAlbumKey);
      } else {
        const matched = computedAlbums.allAlbums.find(
          (a) =>
            a.canonicalAlbumKey === target.canonicalAlbumKey ||
            a.navigableAlbumId === target.canonicalAlbumKey ||
            a.spotifyAlbumId === target.canonicalAlbumKey
        );
        if (matched) {
          setSelectedRankingAlbumKey(matched.canonicalAlbumKey);
        }
      }
    } else if (target.submode && target.submode !== 'rankings') {
      setSelectedRankingAlbumKey(null);
    }
    if (target.artistName) {
      setArtistModalTarget({
        artistId: target.artistId,
        artistName: target.artistName,
        canonicalArtistKey: buildCanonicalArtistKey(
          target.artistId || undefined,
          target.artistName
        ),
      });
    }
    setRequestedRankingsTarget(null);
  }, [
    computedAlbums.allAlbums,
    computedAlbums.byAlbumKey,
    rankingPreferences.activeTab,
    requestedRankingsTarget,
    setRequestedRankingsTarget,
    updateRankingPreferences,
  ]);
  const [albumSearchDraft, setAlbumSearchDraft] = useState(albumsPrefs.searchQuery);
  const [songSearchDraft, setSongSearchDraft] = useState(songsPrefs.searchQuery);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [busyDeleteKey, setBusyDeleteKey] = useState<string | null>(null);

  useEffect(() => {
    setAlbumSearchDraft(albumsPrefs.searchQuery);
  }, [albumsPrefs.searchQuery]);

  useEffect(() => {
    setSongSearchDraft(songsPrefs.searchQuery);
  }, [songsPrefs.searchQuery]);

  // Debounced album search persistence
  useEffect(() => {
    if (albumSearchDraft === albumsPrefs.searchQuery) return;
    const id = window.setTimeout(() => {
      void updateRankingPreferences({
        albums: { ...albumsPrefs, searchQuery: albumSearchDraft },
      });
    }, 180);
    return () => window.clearTimeout(id);
  }, [albumSearchDraft, albumsPrefs, updateRankingPreferences]);

  // Debounced song search persistence
  useEffect(() => {
    if (songSearchDraft === songsPrefs.searchQuery) return;
    const id = window.setTimeout(() => {
      void updateRankingPreferences({
        songs: { ...songsPrefs, searchQuery: songSearchDraft },
      });
    }, 180);
    return () => window.clearTimeout(id);
  }, [songSearchDraft, songsPrefs, updateRankingPreferences]);

  const albumArtistOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const alb of computedAlbums.eligibleAlbums) {
      if (!map.has(alb.canonicalArtistKey)) {
        map.set(alb.canonicalArtistKey, alb.artistName);
      }
    }
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [computedAlbums.eligibleAlbums]);

  const songArtistOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of songRatingsList) {
      const key = buildCanonicalArtistKey(s.artistId, s.artistName);
      if (!map.has(key)) {
        map.set(key, s.artistName);
      }
    }
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [songRatingsList]);

  const albumArtistSelectOptions = useMemo(
    () => [
      { value: '', label: t('rankings.filterArtistAll') },
      ...albumArtistOptions.map((a) => ({ value: a.key, label: a.name })),
    ],
    [albumArtistOptions, t]
  );

  const songArtistSelectOptions = useMemo(
    () => [
      { value: '', label: t('rankings.filterArtistAll') },
      ...songArtistOptions.map((a) => ({ value: a.key, label: a.name })),
    ],
    [songArtistOptions, t]
  );

  const effectiveAlbumsPrefs = useMemo(
    () => ({ ...albumsPrefs, searchQuery: albumSearchDraft }),
    [albumsPrefs, albumSearchDraft]
  );

  const effectiveSongsPrefs = useMemo(
    () => ({ ...songsPrefs, searchQuery: songSearchDraft }),
    [songsPrefs, songSearchDraft]
  );

  const displayedAlbums = useMemo(
    () =>
      filterAndSortAlbumRankings(
        computedAlbums.eligibleAlbums,
        effectiveAlbumsPrefs
      ),
    [computedAlbums.eligibleAlbums, effectiveAlbumsPrefs]
  );

  const displayedSongs = useMemo(
    () => filterAndSortSongRankings(songRatingsList, effectiveSongsPrefs),
    [songRatingsList, effectiveSongsPrefs]
  );

  const displayedSongTracks = useMemo(
    () =>
      displayedSongs.map((rec) => ratingRecordToTrack(rec, getTrackById)),
    [displayedSongs, getTrackById]
  );

  const belowThresholdAlbums = useMemo(
    () =>
      computedAlbums.allAlbums.filter((a) => a.status === 'below_threshold'),
    [computedAlbums.allAlbums]
  );

  const pendingMetadataAlbums = useMemo(
    () =>
      computedAlbums.allAlbums.filter((a) => a.status === 'pending_metadata'),
    [computedAlbums.allAlbums]
  );

  const albumsHaveCustomFilters = Boolean(
    albumSearchDraft.trim() ||
      albumsPrefs.artistFilter ||
      albumsPrefs.completionFilter !== 'all' ||
      albumsPrefs.sortField !== DEFAULT_ALBUMS_RANKING_PREFS.sortField ||
      albumsPrefs.sortDirection !== DEFAULT_ALBUMS_RANKING_PREFS.sortDirection
  );

  const songsHaveCustomFilters = Boolean(
    songSearchDraft.trim() ||
      songsPrefs.artistFilter ||
      songsPrefs.sortField !== DEFAULT_SONGS_RANKING_PREFS.sortField ||
      songsPrefs.sortDirection !== DEFAULT_SONGS_RANKING_PREFS.sortDirection
  );

  const sortOptions: { value: SortOptionValue; label: string }[] = [
    { value: 'rating:desc', label: t('rankings.sortRatingDesc') },
    { value: 'rating:asc', label: t('rankings.sortRatingAsc') },
    { value: 'title:asc', label: t('rankings.sortTitleAsc') },
    { value: 'title:desc', label: t('rankings.sortTitleDesc') },
    { value: 'artist:asc', label: t('rankings.sortArtistAsc') },
    { value: 'artist:desc', label: t('rankings.sortArtistDesc') },
    { value: 'releaseDate:desc', label: t('rankings.sortReleaseNewest') },
    { value: 'releaseDate:asc', label: t('rankings.sortReleaseOldest') },
    { value: 'ratingDate:desc', label: t('rankings.sortRatedNewest') },
    { value: 'ratingDate:asc', label: t('rankings.sortRatedOldest') },
  ];

  const handleSortChange = (scope: 'albums' | 'songs', raw: string) => {
    const [field, dir] = raw.split(':') as [AlbumSortField | SongSortField, SortDirection];
    if (!field || (dir !== 'asc' && dir !== 'desc')) return;
    if (scope === 'albums') {
      void updateRankingPreferences({
        albums: {
          ...albumsPrefs,
          searchQuery: albumSearchDraft,
          sortField: field as AlbumSortField,
          sortDirection: dir,
        },
      });
    } else {
      void updateRankingPreferences({
        songs: {
          ...songsPrefs,
          searchQuery: songSearchDraft,
          sortField: field as SongSortField,
          sortDirection: dir,
        },
      });
    }
  };

  const handleResetAlbumsFilters = () => {
    setAlbumSearchDraft('');
    void updateRankingPreferences({
      albums: { ...DEFAULT_ALBUMS_RANKING_PREFS },
    });
  };

  const handleResetSongsFilters = () => {
    setSongSearchDraft('');
    void updateRankingPreferences({
      songs: { ...DEFAULT_SONGS_RANKING_PREFS },
    });
  };

  const selectedAlbum = useMemo(
    () =>
      selectedRankingAlbumKey
        ? (computedAlbums.byAlbumKey[selectedRankingAlbumKey] ?? null)
        : null,
    [selectedRankingAlbumKey, computedAlbums.byAlbumKey]
  );

  const selectedAlbumRank = useMemo(() => {
    if (!selectedAlbum) return null;
    const idx = displayedAlbums.findIndex(
      (a) => a.canonicalAlbumKey === selectedAlbum.canonicalAlbumKey
    );
    return idx >= 0 ? idx + 1 : null;
  }, [selectedAlbum, displayedAlbums]);

  const handleOpenAlbum = (alb: ComputedAlbumRanking) => {
    setSelectedRankingAlbumKey(alb.canonicalAlbumKey);
    rankingsScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const selectedAlbumColorSpec = useMemo(
    () =>
      selectedAlbum && selectedAlbum.averageScore !== null
        ? getRatingColorSpec(selectedAlbum.averageScore)
        : null,
    [selectedAlbum]
  );

  const [selectedAlbumTheme, setSelectedAlbumTheme] =
    useState<ShowcasePaletteTheme>(() =>
      buildFallbackShowcaseTheme(activePalette)
    );

  useEffect(() => {
    if (!selectedAlbum) return;
    let cancelled = false;
    setSelectedAlbumTheme(buildFallbackShowcaseTheme(activePalette));
    void resolveShowcasePaletteTheme(selectedAlbum.artwork, activePalette).then(
      (resolved) => {
        if (!cancelled) setSelectedAlbumTheme(resolved);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [selectedAlbum?.canonicalAlbumKey, selectedAlbum?.artwork, activePalette]);

  const isAlbumDetailOpen = Boolean(user && selectedAlbum);

  const handleConfirmDeleteSong = async (canonicalTrackKey: string) => {
    setBusyDeleteKey(canonicalTrackKey);
    await deleteTrackRating(canonicalTrackKey);
    setBusyDeleteKey(null);
    setConfirmDeleteKey(null);
  };

  return (
    <div className="relative w-full h-full min-h-0">
      {isAlbumDetailOpen && selectedAlbum && (
        <AlbumArtAtmosphere
          artworkUrl={selectedAlbum.artwork}
          theme={selectedAlbumTheme}
          accentGlowRgba={selectedAlbumColorSpec?.glowRgba}
          drift={false}
          testId="rankings-album-detail-atmosphere"
          className="z-0"
        />
      )}

      <motion.div
        ref={rankingsScrollRef}
        initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative z-10 w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5.25rem))] sm:pt-[106px] xl:pt-[max(84px,9.5vh)] pb-[max(calc(var(--vybe-bottom-player-clearance,84px)+24px),calc(env(safe-area-inset-bottom,0px)+5.75rem))]"
      >
        {isAlbumDetailOpen && selectedAlbum ? (
          <div className="max-w-6xl mx-auto">
            <RankingsAlbumDetailView
              album={selectedAlbum}
              rankIndex={selectedAlbumRank}
              onBack={() => {
                setSelectedRankingAlbumKey(null);
                rankingsScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
              }}
              onInspectArtist={(art) => setArtistModalTarget(art)}
            />
          </div>
        ) : (
          <div className="max-w-6xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-6">
            {!user ? (
              <div className="py-16 flex flex-col items-center text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl vybe-adaptive-subtle border flex items-center justify-center">
                  <Award className="w-6 h-6 vybe-adaptive-text" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h1 className="font-display text-2xl font-semibold text-white">
                    {t('rankings.signInTitle')}
                  </h1>
                  <p className="text-sm text-zinc-300">{t('rankings.signInBody')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen('login')}
                  className="min-h-[44px] px-6 py-2.5 rounded-full text-sm font-semibold transition-transform active:scale-95"
                  style={{
                    backgroundColor: 'var(--music-accent)',
                    color: 'var(--music-accent-contrast)',
                  }}
                >
                  {t('rankings.signInCta')}
                </button>
              </div>
            ) : (
              <>
                {/* Header + Primary Tab Switcher */}
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Award className="w-6 h-6 vybe-adaptive-text shrink-0" />
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                    {t('rankings.title')}
                  </h1>
                  {rankingsSaveStatus === 'saving' && (
                    <span
                      data-testid="rankings-save-status"
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-medium text-zinc-300"
                    >
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>{t('rankings.statusSaving')}</span>
                    </span>
                  )}
                  {rankingsSaveStatus === 'saved' && (
                    <span
                      data-testid="rankings-save-status"
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-500/12 border border-emerald-400/25 text-[11px] font-medium text-emerald-300"
                    >
                      <Check className="w-3 h-3" />
                      <span>{t('rankings.statusSaved')}</span>
                    </span>
                  )}
                  {rankingsSaveStatus === 'error' && (
                    <button
                      type="button"
                      data-testid="rankings-save-status"
                      onClick={() => void retryLastRankingsMutation()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-rose-500/14 hover:bg-rose-500/22 border border-rose-400/30 text-[11px] font-medium text-rose-200 transition-colors"
                    >
                      <AlertTriangle className="w-3 h-3 text-rose-300" />
                      <span>
                        {t('rankings.statusSaveFailed')} — {t('common.retry')}
                      </span>
                    </button>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl">
                  {t('rankings.subtitle')}
                </p>
                <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 vybe-adaptive-text shrink-0" />
                  <span>{t('rankings.autoScoreRule')}</span>
                </p>
              </div>

              {/* Persisted Albums / Songs Tab Switch */}
              <div
                role="tablist"
                aria-label={t('rankings.title')}
                className="inline-flex items-center p-1 rounded-2xl bg-white/[0.05] border border-white/10 self-start lg:self-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={submode === 'rankings' && activeTab === 'albums'}
                  data-testid="rankings-tab-albums"
                  onClick={() => {
                    setSelectedRankingAlbumKey(null);
                    setSubmode('rankings');
                    void updateRankingPreferences({ activeTab: 'albums' });
                  }}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
                    submode === 'rankings' && activeTab === 'albums'
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Disc3 className="w-4 h-4 shrink-0" />
                  <span>{t('rankings.tabAlbums')}</span>
                  <span
                    className={`font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-md ${
                      submode === 'rankings' && activeTab === 'albums'
                        ? 'bg-zinc-900/15 text-zinc-900'
                        : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {computedAlbums.eligibleAlbums.length}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={submode === 'rankings' && activeTab === 'songs'}
                  data-testid="rankings-tab-songs"
                  onClick={() => {
                    setSelectedRankingAlbumKey(null);
                    setSubmode('rankings');
                    void updateRankingPreferences({ activeTab: 'songs' });
                  }}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
                    submode === 'rankings' && activeTab === 'songs'
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Music2 className="w-4 h-4 shrink-0" />
                  <span>{t('rankings.tabSongs')}</span>
                  <span
                    className={`font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-md ${
                      submode === 'rankings' && activeTab === 'songs'
                        ? 'bg-zinc-900/15 text-zinc-900'
                        : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {songRatingsList.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Extended Experience Mode Strip + Countdown & Share Launchers */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'rankings', label: t('rankings.submodeRankings'), icon: Award },
                    { id: 'tierlist', label: t('rankings.submodeTierList'), icon: Layers },
                    { id: 'compare', label: t('rankings.submodeCompare'), icon: Swords },
                    { id: 'stats', label: t('rankings.submodeStats'), icon: BarChart3 },
                    {
                      id: 'pending',
                      label: t('rankings.submodePending'),
                      icon: Clock,
                      badge: belowThresholdAlbums.length,
                    },
                    { id: 'history', label: t('rankings.submodeHistory'), icon: History },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = submode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedRankingAlbumKey(null);
                        setSubmode(item.id);
                      }}
                      aria-pressed={active}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-white/16 border-white/30 text-white'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                      {'badge' in item && item.badge > 0 && (
                        <span className="px-1.5 py-0.2 rounded-md bg-amber-400/20 text-amber-200 font-mono-tabular text-[10px]">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([5, 10, 20] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCountdownModal({ open: true, limit: n })}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/12 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 transition-colors"
                  >
                    <Trophy className="w-3 h-3 text-amber-300" />
                    <span>Top {n}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    openRankingsShare({
                      template: selectedAlbum
                        ? 'album'
                        : submode === 'tierlist'
                          ? 'tier'
                          : submode === 'compare'
                            ? 'compare'
                            : 'top',
                      album: selectedAlbum ?? undefined,
                      topTarget: activeTab,
                      topLimit: 5,
                    })
                  }
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-white/[0.09] hover:bg-white/[0.18] border border-white/14 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('rankings.shareBtn')}</span>
                </button>
              </div>
            </div>

            {rankingsError && (
              <div className="rounded-2xl bg-rose-500/12 border border-rose-400/25 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>{rankingsError}</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      rankingsSaveStatus === 'error'
                        ? void retryLastRankingsMutation()
                        : void refreshRankings()
                    }
                    className="px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-white font-medium"
                  >
                    {t('common.retry')}
                  </button>
                  {rankingsSaveStatus === 'error' && (
                    <button
                      type="button"
                      onClick={() => clearRankingsSaveFeedback()}
                      aria-label={t('common.close')}
                      className="p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(rankingsLoading || (!rankingsHydrated && !rankingsError)) &&
            songRatingsList.length === 0 ? (
              <div
                data-testid="rankings-loading-state"
                className="py-16 flex flex-col items-center gap-3 text-zinc-300"
              >
                <Loader2 className="w-6 h-6 animate-spin" />
                <p className="text-sm">{t('rankings.loading')}</p>
              </div>
            ) : !rankingsHydrated &&
              rankingsError &&
              songRatingsList.length === 0 ? (
              <div
                data-testid="rankings-hydration-error-state"
                className="py-16 flex flex-col items-center text-center gap-3 text-zinc-300"
              >
                <AlertTriangle className="w-7 h-7 text-rose-300" />
                <p className="text-sm font-semibold text-white">
                  {t('rankings.loadErrorTitle')}
                </p>
                <button
                  type="button"
                  onClick={() => void refreshRankings()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                >
                  {t('common.retry')}
                </button>
              </div>
            ) : selectedAlbum ? (
              <RankingsAlbumDetailView
                album={selectedAlbum}
                rankIndex={selectedAlbumRank}
                onBack={() => setSelectedRankingAlbumKey(null)}
                onInspectArtist={(art) => setArtistModalTarget(art)}
              />
            ) : submode === 'tierlist' ? (
              <RankingsTierListSection
                eligibleAlbums={computedAlbums.eligibleAlbums}
                onSelectAlbum={handleOpenAlbum}
                onShareTierList={() => openRankingsShare({ template: 'tier' })}
              />
            ) : submode === 'compare' ? (
              <RankingsCompareSection
                eligibleAlbums={computedAlbums.eligibleAlbums}
                onSelectAlbum={handleOpenAlbum}
                onShareComparison={(left, right) =>
                  openRankingsShare({
                    template: 'compare',
                    compareLeft: left,
                    compareRight: right,
                  })
                }
              />
            ) : submode === 'stats' ? (
              <RankingsStatsSection
                songRatings={songRatingsList}
                computedAlbums={computedAlbums}
                onSelectAlbum={handleOpenAlbum}
                onInspectArtist={(art) => setArtistModalTarget(art)}
              />
            ) : submode === 'pending' ? (
              <RankingsPendingAlbumsSection
                allAlbums={computedAlbums.allAlbums}
                onSelectAlbum={handleOpenAlbum}
              />
            ) : submode === 'history' ? (
              <RankingsHistorySection
                history={ratingHistory}
                allAlbums={computedAlbums.allAlbums}
              />
            ) : activeTab === 'albums' ? (
              /* ============================================================== */
              /* ALBUMS RANKING TAB                                             */
              /* ============================================================== */
              <div className="space-y-5" data-testid="rankings-albums-panel">
                {/* Independent Albums Toolbar */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col md:flex-row gap-2.5">
                    {/* Search */}
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={albumSearchDraft}
                        onChange={(e) => setAlbumSearchDraft(e.target.value)}
                        placeholder={t('rankings.searchAlbumsPlaceholder')}
                        aria-label={t('rankings.searchAlbumsPlaceholder')}
                        className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-white/[0.06] border border-white/12 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35 vybe-adaptive-ring"
                      />
                      {albumSearchDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlbumSearchDraft('');
                            void updateRankingPreferences({
                              albums: { ...albumsPrefs, searchQuery: '' },
                            });
                          }}
                          aria-label={t('common.clear')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Sort */}
                    <RankingsGlassSelect
                      testId="rankings-albums-sort-select"
                      value={`${albumsPrefs.sortField}:${albumsPrefs.sortDirection}`}
                      options={sortOptions}
                      onChange={(nextVal) => handleSortChange('albums', nextVal)}
                      ariaLabel={t('rankings.sortLabel')}
                      icon={<ArrowUpDown className="w-3.5 h-3.5" />}
                      closeLabel={t('common.close')}
                      reducedMotion={Boolean(settings.reducedMotion)}
                      triggerClassName="md:w-56"
                      minMenuWidth={248}
                    />

                    {/* Artist Filter */}
                    <RankingsGlassSelect
                      testId="rankings-albums-artist-select"
                      value={albumsPrefs.artistFilter ?? ''}
                      options={albumArtistSelectOptions}
                      onChange={(nextVal) =>
                        void updateRankingPreferences({
                          albums: {
                            ...albumsPrefs,
                            searchQuery: albumSearchDraft,
                            artistFilter: nextVal || null,
                          },
                        })
                      }
                      ariaLabel={t('rankings.filterArtistAll')}
                      icon={<UserRound className="w-3.5 h-3.5" />}
                      searchable={albumArtistOptions.length >= 6}
                      searchPlaceholder={t('rankings.filterArtistPlaceholder')}
                      emptySearchLabel={t('rankings.filterArtistEmpty')}
                      clearSearchLabel={t('rankings.clearFilterSearch')}
                      closeLabel={t('common.close')}
                      reducedMotion={Boolean(settings.reducedMotion)}
                      triggerClassName="md:w-52"
                      minMenuWidth={240}
                    />
                  </div>

                  {/* Secondary Row: Completion filter, Grid/List toggle, Reset */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: t('rankings.filterCompletionAll') },
                          {
                            id: 'completed',
                            label: t('rankings.filterCompletionCompleted'),
                          },
                          {
                            id: 'provisional',
                            label: t('rankings.filterCompletionProvisional'),
                          },
                        ] as { id: AlbumCompletionFilter; label: string }[]
                      ).map((opt) => {
                        const selected = albumsPrefs.completionFilter === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              void updateRankingPreferences({
                                albums: {
                                  ...albumsPrefs,
                                  searchQuery: albumSearchDraft,
                                  completionFilter: opt.id,
                                },
                              })
                            }
                            aria-pressed={selected}
                            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                              selected
                                ? 'bg-white text-zinc-950 border-white font-semibold'
                                : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                      {albumsHaveCustomFilters && (
                        <button
                          type="button"
                          onClick={handleResetAlbumsFilters}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('rankings.resetFilters')}</span>
                        </button>
                      )}

                      <div className="inline-flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/10">
                        <button
                          type="button"
                          onClick={() =>
                            void updateRankingPreferences({ albumsLayout: 'grid' })
                          }
                          aria-label={t('rankings.viewGrid')}
                          aria-pressed={rankingPreferences.albumsLayout === 'grid'}
                          title={t('rankings.viewGrid')}
                          className={`min-w-[36px] min-h-[34px] rounded-lg flex items-center justify-center transition-colors ${
                            rankingPreferences.albumsLayout === 'grid'
                              ? 'bg-white text-zinc-950'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          <LayoutGrid className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void updateRankingPreferences({ albumsLayout: 'list' })
                          }
                          aria-label={t('rankings.viewList')}
                          aria-pressed={rankingPreferences.albumsLayout === 'list'}
                          title={t('rankings.viewList')}
                          className={`min-w-[36px] min-h-[34px] rounded-lg flex items-center justify-center transition-colors ${
                            rankingPreferences.albumsLayout === 'list'
                              ? 'bg-white text-zinc-950'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          <List className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Albums Content */}
                {computedAlbums.eligibleAlbums.length === 0 ? (
                  <div className="py-14 px-4 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-3">
                    <Disc3 className="w-9 h-9 mx-auto text-zinc-400" />
                    <div className="space-y-1 max-w-md mx-auto">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {t('rankings.emptyAlbumsTitle')}
                      </h2>
                      <p className="text-xs sm:text-sm text-zinc-400">
                        {t('rankings.emptyAlbumsBody')}
                      </p>
                      {belowThresholdAlbums.length > 0 && (
                        <p className="text-xs text-amber-200/90 pt-1">
                          {t('rankings.emptyAlbumsWithPartial', {
                            ratedSongs: belowThresholdAlbums.reduce(
                              (acc, a) => acc + a.ratedTracksCount,
                              0
                            ),
                            inProgressAlbums: belowThresholdAlbums.length,
                          })}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {belowThresholdAlbums.slice(0, 3).map((alb) => (
                        <button
                          key={alb.canonicalAlbumKey}
                          type="button"
                          onClick={() => handleOpenAlbum(alb)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs text-zinc-100 flex items-center gap-2 transition-colors"
                        >
                          <span className="truncate max-w-[180px] font-medium">
                            {alb.title}
                          </span>
                          <span className="font-mono-tabular text-zinc-400">
                            {alb.ratedTracksCount}/{alb.totalTracks}
                          </span>
                        </button>
                      ))}
                      {belowThresholdAlbums.length === 0 && (
                        <button
                          type="button"
                          onClick={() => navigateTo('search')}
                          className="min-h-[40px] px-4 py-2 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-semibold text-white transition-colors"
                        >
                          {t('rankings.exploreMusic')}
                        </button>
                      )}
                    </div>
                  </div>
                ) : displayedAlbums.length === 0 ? (
                  <div className="py-12 px-4 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-2.5">
                    <p className="text-sm font-semibold text-white">
                      {t('rankings.emptyFilteredTitle')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('rankings.emptyFilteredBody')}
                    </p>
                    <button
                      type="button"
                      onClick={handleResetAlbumsFilters}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('rankings.resetFilters')}</span>
                    </button>
                  </div>
                ) : rankingPreferences.albumsLayout === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {displayedAlbums.map((alb, idx) => {
                      const cat = alb.category;
                      const catLabel = cat
                        ? getRatingCategoryLabel(cat, language)
                        : '';
                      const colorSpec =
                        alb.averageScore !== null
                          ? getRatingColorSpec(alb.averageScore)
                          : null;
                      const pct = Math.round(alb.completionRatio * 100);
                      const statusLabel =
                        alb.status === 'completed'
                          ? t('rankings.statusCompleted')
                          : t('rankings.statusProvisional');

                      return (
                        <div
                          key={alb.canonicalAlbumKey}
                          data-testid={`ranking-album-card-${alb.canonicalAlbumKey}`}
                          onClick={() => handleOpenAlbum(alb)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenAlbum(alb);
                            }
                          }}
                          className="group cursor-pointer rounded-2xl vybe-glass-subtle border border-white/10 p-4 flex flex-col gap-3.5 hover:border-white/25 hover:bg-white/[0.06] transition-colors text-left"
                        >
                          <div className="flex items-start gap-3.5 flex-1">
                            <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-zinc-900 ring-1 ring-white/15 shrink-0">
                              <ArtworkImage
                                src={alb.artwork}
                                alt={alb.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[10px] font-mono-tabular font-semibold text-white">
                                #{idx + 1}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-display text-sm sm:text-base font-semibold text-white group-hover:underline underline-offset-2 line-clamp-2 leading-snug">
                                {alb.title}
                              </p>

                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setArtistModalTarget({
                                      artistId: alb.artistId || undefined,
                                      artistName: alb.artistName,
                                      canonicalArtistKey: alb.canonicalArtistKey,
                                      artworkHint: alb.artwork,
                                    });
                                  }}
                                  className="hover:text-white hover:underline underline-offset-2 truncate max-w-full text-left"
                                >
                                  {alb.artistName}
                                </button>
                                {alb.releaseYear && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono-tabular">
                                      {alb.releaseYear}
                                    </span>
                                  </>
                                )}
                              </div>

                              {alb.editionLabel && (
                                <span className="inline-block px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] text-zinc-300 truncate max-w-full">
                                  {alb.editionLabel}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Automatic Circular Score + Color-Coded Category */}
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                            <div className="flex items-center gap-3">
                              <CircularAlbumScore
                                score={alb.averageScore}
                                formattedScore={alb.formattedAverage}
                                size="sm"
                                showOutOfTen={false}
                              />
                              {catLabel && colorSpec && (
                                <span
                                  className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide"
                                  style={{
                                    backgroundColor: colorSpec.hex,
                                    color: colorSpec.solidTextHex,
                                    boxShadow: colorSpec.isPerfect
                                      ? `0 0 12px ${colorSpec.strongGlowRgba}`
                                      : undefined,
                                  }}
                                >
                                  {catLabel}
                                </span>
                              )}
                            </div>

                            <span
                              className={`text-[11px] font-medium ${
                                alb.status === 'completed'
                                  ? 'text-emerald-300'
                                  : 'text-cyan-300'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </div>

                          {/* Progress & Completion (separate from action bar) */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono-tabular text-zinc-300">
                                {t('rankings.tracksRatedProgress', {
                                  rated: alb.ratedTracksCount,
                                  total: alb.totalTracks ?? alb.ratedTracksCount,
                                })}
                              </span>
                              <span className="font-mono-tabular text-zinc-400">
                                {pct}%
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: colorSpec?.hex || '#ffffff',
                                }}
                              />
                            </div>
                          </div>

                          {/* Unified Bottom Action Bar */}
                          <div
                            data-testid={`ranking-card-actions-${alb.canonicalAlbumKey}`}
                            className="flex items-center gap-1.5 pt-2.5 border-t border-white/[0.08]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenAlbum(alb)}
                              className="flex-[0.88] min-w-0 h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/14 border border-white/[0.08] text-[11px] font-semibold text-zinc-200 hover:text-white inline-flex items-center justify-center whitespace-nowrap transition-colors"
                            >
                              <span className="truncate">{t('rankings.openAlbumDetail')}</span>
                            </button>

                            <button
                              type="button"
                              data-testid={`play-showcase-${alb.canonicalAlbumKey}`}
                              onClick={() => openShowcase(alb)}
                              className="flex-[1.12] min-w-0 h-9 px-2.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span className="truncate">{t('rankings.playAnimation')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openRankingsShare({
                                  template: 'album',
                                  album: alb,
                                })
                              }
                              aria-label={t('rankings.showcaseShare')}
                              title={t('rankings.showcaseShare')}
                              className="w-9 h-9 shrink-0 rounded-xl bg-white/[0.07] hover:bg-white/14 border border-white/[0.08] text-zinc-200 hover:text-white inline-flex items-center justify-center transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Albums List Layout */
                  <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.07] overflow-hidden">
                    {displayedAlbums.map((alb, idx) => {
                      const cat = alb.category;
                      const catLabel = cat
                        ? getRatingCategoryLabel(cat, language)
                        : '';
                      const colorSpec =
                        alb.averageScore !== null
                          ? getRatingColorSpec(alb.averageScore)
                          : null;
                      const statusLabel =
                        alb.status === 'completed'
                          ? t('rankings.statusCompleted')
                          : t('rankings.statusProvisional');

                      return (
                        <div
                          key={alb.canonicalAlbumKey}
                          onClick={() => handleOpenAlbum(alb)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenAlbum(alb);
                            }
                          }}
                          className="group cursor-pointer p-3 sm:p-4 hover:bg-white/[0.04] transition-colors"
                        >
                          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="w-7 text-center text-xs font-mono-tabular font-semibold text-zinc-400 shrink-0">
                                #{idx + 1}
                              </span>
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 ring-1 ring-white/15 shrink-0">
                                <ArtworkImage
                                  src={alb.artwork}
                                  alt={alb.title}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-display text-sm sm:text-base font-semibold text-white group-hover:underline underline-offset-2 truncate max-w-full text-left">
                                    {alb.title}
                                  </span>
                                  {alb.editionLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[10px] text-zinc-300">
                                      {alb.editionLabel}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400 mt-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setArtistModalTarget({
                                        artistId: alb.artistId || undefined,
                                        artistName: alb.artistName,
                                        canonicalArtistKey: alb.canonicalArtistKey,
                                        artworkHint: alb.artwork,
                                      });
                                    }}
                                    className="hover:text-white hover:underline underline-offset-2 truncate text-left"
                                  >
                                    {alb.artistName}
                                  </button>
                                  {alb.releaseYear && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono-tabular">
                                        {alb.releaseYear}
                                      </span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-tabular">
                                    {t('rankings.tracksRatedProgress', {
                                      rated: alb.ratedTracksCount,
                                      total:
                                        alb.totalTracks ?? alb.ratedTracksCount,
                                    })}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      alb.status === 'completed'
                                        ? 'text-emerald-300'
                                        : 'text-cyan-300'
                                    }
                                  >
                                    {statusLabel}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-2.5 shrink-0 ml-auto"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {catLabel && colorSpec && (
                                <span
                                  className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide"
                                  style={{
                                    backgroundColor: colorSpec.hex,
                                    color: colorSpec.solidTextHex,
                                  }}
                                >
                                  {catLabel}
                                </span>
                              )}
                              <CircularAlbumScore
                                score={alb.averageScore}
                                formattedScore={alb.formattedAverage}
                                size="xs"
                                showOutOfTen={false}
                              />
                              <button
                                type="button"
                                onClick={() => openShowcase(alb)}
                                title={t('rankings.playAnimation')}
                                aria-label={t('rankings.playAnimation')}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 flex items-center justify-center transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openRankingsShare({
                                    template: 'album',
                                    album: alb,
                                  })
                                }
                                title={t('rankings.showcaseShare')}
                                aria-label={t('rankings.showcaseShare')}
                                className="min-w-[36px] min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/14 text-zinc-200 flex items-center justify-center transition-colors"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Subtle status notices for partial/pending albums when eligible list exists */}
                {computedAlbums.eligibleAlbums.length > 0 &&
                  (belowThresholdAlbums.length > 0 ||
                    pendingMetadataAlbums.length > 0) && (
                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-4 py-3 text-xs text-zinc-400 space-y-1">
                      {belowThresholdAlbums.length > 0 && (
                        <p>
                          {t('rankings.emptyAlbumsWithPartial', {
                            ratedSongs: belowThresholdAlbums.reduce(
                              (acc, a) => acc + a.ratedTracksCount,
                              0
                            ),
                            inProgressAlbums: belowThresholdAlbums.length,
                          })}
                        </p>
                      )}
                      {pendingMetadataAlbums.length > 0 && (
                        <p>
                          {t('rankings.pendingAlbumsNote', {
                            count: pendingMetadataAlbums.length,
                          })}
                        </p>
                      )}
                    </div>
                  )}
              </div>
            ) : (
              /* ============================================================== */
              /* SONGS RANKING TAB                                              */
              /* ============================================================== */
              <div className="space-y-5" data-testid="rankings-songs-panel">
                {/* Independent Songs Toolbar */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col md:flex-row gap-2.5">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={songSearchDraft}
                        onChange={(e) => setSongSearchDraft(e.target.value)}
                        placeholder={t('rankings.searchSongsPlaceholder')}
                        aria-label={t('rankings.searchSongsPlaceholder')}
                        className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-white/[0.06] border border-white/12 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35 vybe-adaptive-ring"
                      />
                      {songSearchDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setSongSearchDraft('');
                            void updateRankingPreferences({
                              songs: { ...songsPrefs, searchQuery: '' },
                            });
                          }}
                          aria-label={t('common.clear')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <RankingsGlassSelect
                      testId="rankings-songs-sort-select"
                      value={`${songsPrefs.sortField}:${songsPrefs.sortDirection}`}
                      options={sortOptions}
                      onChange={(nextVal) => handleSortChange('songs', nextVal)}
                      ariaLabel={t('rankings.sortLabel')}
                      icon={<ArrowUpDown className="w-3.5 h-3.5" />}
                      closeLabel={t('common.close')}
                      reducedMotion={Boolean(settings.reducedMotion)}
                      triggerClassName="md:w-56"
                      minMenuWidth={248}
                    />

                    <RankingsGlassSelect
                      testId="rankings-songs-artist-select"
                      value={songsPrefs.artistFilter ?? ''}
                      options={songArtistSelectOptions}
                      onChange={(nextVal) =>
                        void updateRankingPreferences({
                          songs: {
                            ...songsPrefs,
                            searchQuery: songSearchDraft,
                            artistFilter: nextVal || null,
                          },
                        })
                      }
                      ariaLabel={t('rankings.filterArtistAll')}
                      icon={<UserRound className="w-3.5 h-3.5" />}
                      searchable={songArtistOptions.length >= 6}
                      searchPlaceholder={t('rankings.filterArtistPlaceholder')}
                      emptySearchLabel={t('rankings.filterArtistEmpty')}
                      clearSearchLabel={t('rankings.clearFilterSearch')}
                      closeLabel={t('common.close')}
                      reducedMotion={Boolean(settings.reducedMotion)}
                      triggerClassName="md:w-52"
                      minMenuWidth={240}
                    />
                  </div>

                  {songsHaveCustomFilters && (
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={handleResetSongsFilters}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('rankings.resetFilters')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Songs List Content */}
                {songRatingsList.length === 0 ? (
                  <div className="py-14 px-4 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-3">
                    <Star className="w-9 h-9 mx-auto text-zinc-400" />
                    <div className="space-y-1 max-w-md mx-auto">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {t('rankings.emptySongsTitle')}
                      </h2>
                      <p className="text-xs sm:text-sm text-zinc-400">
                        {t('rankings.emptySongsBody')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('search')}
                      className="min-h-[40px] px-4 py-2 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-semibold text-white transition-colors"
                    >
                      {t('rankings.exploreMusic')}
                    </button>
                  </div>
                ) : displayedSongs.length === 0 ? (
                  <div className="py-12 px-4 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-2.5">
                    <p className="text-sm font-semibold text-white">
                      {t('rankings.emptyFilteredTitle')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('rankings.emptyFilteredBody')}
                    </p>
                    <button
                      type="button"
                      onClick={handleResetSongsFilters}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('rankings.resetFilters')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                    {displayedSongs.map((rec, idx) => {
                      const track = displayedSongTracks[idx];
                      const cat = getRatingCategoryForTenths(rec.ratingTenths);
                      const catLabel = getRatingCategoryLabel(cat, language);
                      const scoreText = formatSongScoreFromTenths(rec.ratingTenths);
                      const isActive =
                        currentTrack?.id === track.id ||
                        (Boolean(rec.spotifyTrackId) &&
                          currentTrack?.spotifyId === rec.spotifyTrackId);
                      const confirming =
                        confirmDeleteKey === rec.canonicalTrackKey;
                      const deleting = busyDeleteKey === rec.canonicalTrackKey;
                      const ratedDateLabel = formatShortDate(
                        rec.updatedAt,
                        language
                      );
                      const previewKey = buildQuickPreviewKey(
                        track,
                        'rankings-songs'
                      );
                      const rowPreviewOpen = isRowExpanded(previewKey);

                      return (
                        <div key={rec.canonicalTrackKey}>
                          <div
                            data-testid={`ranking-song-row-${rec.canonicalTrackKey}`}
                            onClick={() =>
                              isActive
                                ? togglePlay()
                                : playTrackList(displayedSongTracks, idx)
                            }
                            className={`group flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 cursor-pointer transition-colors ${
                              rowPreviewOpen
                                ? 'bg-white/[0.11]'
                                : isActive
                                  ? 'bg-white/14'
                                  : 'hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                              <span className="w-6 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                                {isActive && isPlaying ? (
                                  <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                                ) : (
                                  idx + 1
                                )}
                              </span>

                              <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                                <ArtworkImage
                                  src={rec.albumArtwork}
                                  alt={rec.trackTitle}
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

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-sm font-medium text-white truncate">
                                    {rec.trackTitle}
                                  </p>
                                  {getRankingReview('song', rec.canonicalTrackKey) && (
                                    <span
                                      title={
                                        getRankingReview('song', rec.canonicalTrackKey)
                                          ?.shortReview
                                      }
                                      className="text-sky-300 shrink-0"
                                    >
                                      <MessageSquareText className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-xs text-zinc-400 truncate">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setArtistModalTarget({
                                        artistId: rec.artistId || undefined,
                                        artistName: rec.artistName,
                                        artworkHint: rec.albumArtwork,
                                      });
                                    }}
                                    className="hover:text-white hover:underline underline-offset-2 truncate max-w-[160px] text-left"
                                  >
                                    {rec.artistName}
                                  </button>
                                  {rec.albumTitle && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      {(() => {
                                        const linkedAlbum =
                                          (rec.canonicalAlbumKey
                                            ? computedAlbums.byAlbumKey[rec.canonicalAlbumKey]
                                            : undefined) ??
                                          computedAlbums.allAlbums.find(
                                            (a) =>
                                              rec.spotifyAlbumId &&
                                              a.spotifyAlbumId === rec.spotifyAlbumId
                                          ) ??
                                          null;
                                        return linkedAlbum ? (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleOpenAlbum(linkedAlbum);
                                            }}
                                            className="hover:text-white hover:underline underline-offset-2 truncate max-w-[180px] text-left"
                                          >
                                            {rec.albumTitle}
                                          </button>
                                        ) : (
                                          <span className="truncate max-w-[180px]">
                                            {rec.albumTitle}
                                          </span>
                                        );
                                      })()}
                                    </>
                                  )}
                                  {ratedDateLabel && (
                                    <span className="hidden md:inline text-[11px] text-zinc-500 ml-1">
                                      · {t('rankings.ratedOnDate', { date: ratedDateLabel })}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-1.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <QuickPreviewButton
                                previewKey={previewKey}
                                track={track}
                              />

                              <CompactScorePill
                                score={rec.score}
                                formattedScore={scoreText}
                                size="md"
                                onClick={() => openRatingModal(track)}
                                title={`${scoreText} / 10 · ${catLabel}`}
                              />
                              <span
                                className="hidden md:inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md border"
                                style={{
                                  backgroundColor: getRatingColorSpecFromTenths(
                                    rec.ratingTenths
                                  ).softBgRgba,
                                  borderColor: getRatingColorSpecFromTenths(
                                    rec.ratingTenths
                                  ).borderRgba,
                                  color: getRatingColorSpecFromTenths(
                                    rec.ratingTenths
                                  ).onDarkTextHex,
                                }}
                              >
                                {catLabel}
                              </span>

                              {confirming ? (
                                <button
                                  type="button"
                                  disabled={deleting}
                                  onClick={() =>
                                    void handleConfirmDeleteSong(
                                      rec.canonicalTrackKey
                                    )
                                  }
                                  className="min-h-[38px] sm:min-h-[32px] px-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-[11px] font-semibold text-white whitespace-nowrap"
                                >
                                  {t('common.confirm')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteKey(rec.canonicalTrackKey)
                                  }
                                  aria-label={t('rankings.deleteRating')}
                                  title={t('rankings.deleteRating')}
                                  className="min-w-[38px] min-h-[38px] sm:min-w-[32px] sm:min-h-[32px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-rose-500/12 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <SongRowContextMenu
                                track={track}
                                onPlay={() =>
                                  playTrackList(displayedSongTracks, idx)
                                }
                              />

                              <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden lg:inline-block">
                                {rec.durationSec > 0
                                  ? formatTime(rec.durationSec)
                                  : '—'}
                              </span>
                            </div>
                          </div>

                          {rowPreviewOpen && (
                            <div className="px-3 sm:px-4 pb-3">
                              <QuickPreviewPanel
                                previewKey={previewKey}
                                track={track}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
          </div>
        )}

      </motion.div>

      <RankingsCountdownModal
        open={countdownModal.open}
        initialTarget={activeTab}
        initialLimit={countdownModal.limit}
        onClose={() => setCountdownModal((prev) => ({ ...prev, open: false }))}
        onShareTop={(targetType, limit) =>
          openRankingsShare({
            template: 'top',
            topTarget: targetType,
            topLimit: limit,
          })
        }
      />

      <ArtistRankingsModal
        target={artistModalTarget}
        onClose={() => setArtistModalTarget(null)}
        onSelectAlbum={(alb) => {
          setArtistModalTarget(null);
          handleOpenAlbum(alb);
        }}
      />
    </div>
  );
}
