import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Edit3,
  GripVertical,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import {
  addTracksToSpotifyPlaylist,
  fetchSpotifyPlaylist,
  removeTracksFromSpotifyPlaylist,
  reorderSpotifyPlaylistTracks,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import { SpotifyPlaylistDetailData, Track } from '../../types/music';
import {
  loadPlaylistSortPreference,
  PlaylistSortPreference,
  savePlaylistSortPreference,
  sortPlaylistEntries,
} from '../../utils/playlistSort';
import { ArtworkImage } from '../ArtworkImage';
import { PlaylistArtwork } from '../PlaylistArtwork';
import { PlaylistEditorModal } from '../PlaylistEditorModal';
import { PlaylistSongSearch } from '../PlaylistSongSearch';
import { PlaylistSortControl } from '../PlaylistSortControl';
import { SongRowContextMenu } from '../SongRowContextMenu';

function normalizePlaylistSearchText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function PlaylistView() {
  const {
    selectedPlaylistId,
    playlists,
    getTrackById,
    spotifyStatus,
    refreshSpotifyStatus,
    refreshHomeFeed,
    registerTracks,
    currentTrack,
    isPlaying,
    queue,
    queueIndex,
    isMobileViewport,
    playTrackList,
    togglePlay,
    addTracksToQueue,
    setLastPlaylistContext,
    recordPlaylistPlay,
    isFavoriteTrack,
    toggleFavoriteTrack,
    createPlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    navigateTo,
    settings,
  } = useVybe();
  const { t } = useTranslation();

  const isSpotifyPlaylist = Boolean(selectedPlaylistId?.startsWith('sp-pl-'));
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  // Spotify Playlist State
  const [spLoading, setSpLoading] = useState(isSpotifyPlaylist);
  const [spError, setSpError] = useState<{
    message: string;
    needsReconnect: boolean;
  } | null>(null);
  const [spActionError, setSpActionError] = useState<string | null>(null);
  const [spPlaylist, setSpPlaylist] =
    useState<SpotifyPlaylistDetailData | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Shared UI State
  const [editorOpen, setEditorOpen] = useState(false);
  const [showAddSongs, setShowAddSongs] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState('');

  const loadSpotifyPlaylist = useCallback(
    async (signal?: AbortSignal) => {
      if (!isSpotifyPlaylist || !selectedPlaylistId || !spAuthenticated) {
        setSpLoading(false);
        setSpError(null);
        setSpPlaylist(null);
        return;
      }
      setSpLoading(true);
      setSpError(null);
      setSpActionError(null);
      try {
        const data = await fetchSpotifyPlaylist(selectedPlaylistId, signal);
        if (signal?.aborted) return;
        if (data.tracks.length > 0) registerTracks(data.tracks);
        setSpPlaylist(data);
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setSpError({
            message: err.message,
            needsReconnect:
              err.needsScopeReconnect ||
              err.code === 'SPOTIFY_UNAUTHENTICATED',
          });
        } else {
          setSpError({
            message: err instanceof Error ? err.message : t('playlist.error'),
            needsReconnect: false,
          });
        }
      } finally {
        if (!signal?.aborted) setSpLoading(false);
      }
    },
    [
      isSpotifyPlaylist,
      selectedPlaylistId,
      spAuthenticated,
      registerTracks,
      refreshSpotifyStatus,
      t,
    ]
  );

  useEffect(() => {
    setCopiedNotice(false);
    setConfirmDelete(false);
    setShowAddSongs(false);
    setSpActionError(null);
    const controller = new AbortController();
    void loadSpotifyPlaylist(controller.signal);
    return () => controller.abort();
  }, [loadSpotifyPlaylist]);

  const localPlaylist = !isSpotifyPlaylist
    ? playlists.find((p) => p.id === selectedPlaylistId) || playlists[0]
    : undefined;

  const activeSortPlaylistId = isSpotifyPlaylist
    ? selectedPlaylistId || ''
    : localPlaylist?.id || '';

  const [sortPreference, setSortPreference] = useState<PlaylistSortPreference>(
    () => loadPlaylistSortPreference(activeSortPlaylistId)
  );

  useEffect(() => {
    setSortPreference(loadPlaylistSortPreference(activeSortPlaylistId));
    setPlaylistSearchQuery('');
    setDragIdx(null);
    setDragOverIdx(null);
  }, [activeSortPlaylistId]);

  const handleSortChange = useCallback(
    (next: PlaylistSortPreference) => {
      setSortPreference(next);
      if (activeSortPlaylistId) {
        savePlaylistSortPreference(activeSortPlaylistId, next);
      }
      setDragIdx(null);
      setDragOverIdx(null);
    },
    [activeSortPlaylistId]
  );

  const normalizedPlaylistQuery = useMemo(
    () => normalizePlaylistSearchText(playlistSearchQuery),
    [playlistSearchQuery]
  );
  const isFilteringPlaylist = normalizedPlaylistQuery.length > 0;

  const matchesPlaylistSearch = useCallback(
    (track: Track) => {
      if (!normalizedPlaylistQuery) return true;
      const artistList =
        track.artists && track.artists.length > 0
          ? track.artists.map((a) => a.name).join(' ')
          : '';
      const haystack = normalizePlaylistSearchText(
        `${track.title} ${track.artistName} ${artistList} ${track.albumTitle || ''}`
      );
      return haystack.includes(normalizedPlaylistQuery);
    },
    [normalizedPlaylistQuery]
  );

  const spSortedEntries = useMemo(
    () => sortPlaylistEntries(spPlaylist?.tracks || [], sortPreference),
    [spPlaylist?.tracks, sortPreference]
  );
  const spFilteredEntries = useMemo(
    () =>
      isFilteringPlaylist
        ? spSortedEntries.filter((entry) => matchesPlaylistSearch(entry.track))
        : spSortedEntries,
    [spSortedEntries, isFilteringPlaylist, matchesPlaylistSearch]
  );
  const spDisplayedTracks = useMemo(
    () => spFilteredEntries.map((entry) => entry.track),
    [spFilteredEntries]
  );

  const localResolvedItems = useMemo(
    () =>
      localPlaylist
        ? localPlaylist.trackIds
            .map((id, rawIndex) => ({ track: getTrackById(id), rawIndex }))
            .filter((item): item is { track: Track; rawIndex: number } =>
              Boolean(item.track)
            )
        : [],
    [localPlaylist, getTrackById]
  );
  const localRawTracks = useMemo(
    () => localResolvedItems.map((item) => item.track),
    [localResolvedItems]
  );
  const localSortedEntries = useMemo(
    () => sortPlaylistEntries(localRawTracks, sortPreference),
    [localRawTracks, sortPreference]
  );
  const localFilteredEntries = useMemo(
    () =>
      isFilteringPlaylist
        ? localSortedEntries.filter((entry) => matchesPlaylistSearch(entry.track))
        : localSortedEntries,
    [localSortedEntries, isFilteringPlaylist, matchesPlaylistSearch]
  );
  const localDisplayedTracks = useMemo(
    () => localFilteredEntries.map((entry) => entry.track),
    [localFilteredEntries]
  );

  const renderInPlaylistSearchBar = (
    matchedCount: number,
    totalCount: number
  ) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="relative flex items-center flex-1 sm:max-w-sm rounded-xl bg-white/[0.06] border border-white/12 focus-within:border-white/30 transition-colors">
        <Search className="w-4 h-4 text-zinc-400 ml-3 shrink-0 pointer-events-none" />
        <input
          type="text"
          value={playlistSearchQuery}
          onChange={(e) => setPlaylistSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && playlistSearchQuery) {
              e.preventDefault();
              setPlaylistSearchQuery('');
            }
          }}
          placeholder={t('playlist.searchInPlaylist')}
          aria-label={t('playlist.searchInPlaylist')}
          className="w-full min-h-[40px] sm:min-h-[36px] bg-transparent px-2.5 py-1.5 text-sm sm:text-xs text-white placeholder:text-zinc-400 focus:outline-none"
        />
        {playlistSearchQuery && (
          <button
            type="button"
            onClick={() => setPlaylistSearchQuery('')}
            aria-label={t('search.clearQuery')}
            className="p-1.5 mr-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {isFilteringPlaylist && (
        <span className="text-xs text-zinc-400 tabular-nums shrink-0 px-1">
          {t('playlist.searchMatchCount', {
            count: matchedCount,
            total: totalCount,
          })}
        </span>
      )}
    </div>
  );

  const formatTrackSubtitle = (track: Track) => {
    const artistNames =
      track.artists && track.artists.length > 0
        ? track.artists.map((a) => a.name).join(', ')
        : track.artistName;
    return track.albumTitle ? `${artistNames} · ${track.albumTitle}` : artistNames;
  };

  // ==================== SPOTIFY PLAYLIST VIEW ====================
  if (isSpotifyPlaylist) {
    const canWriteSpotify = Boolean(
      spPlaylist?.canEdit && spotifyStatus?.canModifyPlaylists
    );
    const canReorderSpotify =
      canWriteSpotify && sortPreference.field === 'custom' && !isFilteringPlaylist;
    const ownerNeedsScopeUpgrade = Boolean(
      spPlaylist?.canEdit && !spotifyStatus?.canModifyPlaylists
    );

    const handleCopyToLocal = () => {
      if (!spPlaylist) return;
      const created = createPlaylist(
        spPlaylist.title,
        spPlaylist.description ||
          t('playlist.byOwner', { owner: spPlaylist.ownerName })
      );
      if (spPlaylist.tracks.length > 0) {
        addTracksToPlaylist(created.id, spPlaylist.tracks);
      }
      setCopiedNotice(true);
    };

    const handleSpotifyAddTrack = async (track: Track) => {
      if (!spPlaylist) return;
      const uri =
        track.spotifyUri ||
        (track.spotifyId ? `spotify:track:${track.spotifyId}` : '');
      if (!uri) {
        throw new Error(t('playlist.error'));
      }
      await addTracksToSpotifyPlaylist(spPlaylist.spotifyId, [uri]);
      await loadSpotifyPlaylist();
      void refreshHomeFeed(true);
    };

    const handleSpotifyMoveTrack = async (fromIdx: number, toIdx: number) => {
      if (!spPlaylist || !canWriteSpotify) return;
      if (
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= spPlaylist.tracks.length ||
        toIdx >= spPlaylist.tracks.length ||
        fromIdx === toIdx
      ) {
        return;
      }
      setSpActionError(null);
      const insertBefore = toIdx > fromIdx ? toIdx + 1 : toIdx;
      const snapshotPrev = spPlaylist;
      const reordered = [...spPlaylist.tracks];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      setSpPlaylist({ ...spPlaylist, tracks: reordered });

      try {
        const res = await reorderSpotifyPlaylistTracks(spPlaylist.spotifyId, {
          rangeStart: fromIdx,
          insertBefore,
          rangeLength: 1,
          snapshotId: spPlaylist.snapshotId,
        });
        if (res.snapshotId) {
          setSpPlaylist((cur) =>
            cur ? { ...cur, snapshotId: res.snapshotId || cur.snapshotId } : cur
          );
        }
      } catch (err) {
        setSpPlaylist(snapshotPrev);
        setSpActionError(
          err instanceof Error ? err.message : t('playlist.error')
        );
      }
    };

    const handleSpotifyRemoveTrack = async (idx: number, track: Track) => {
      if (!spPlaylist || !canWriteSpotify) return;
      const uri =
        track.spotifyUri ||
        (track.spotifyId ? `spotify:track:${track.spotifyId}` : '');
      if (!uri) return;
      setSpActionError(null);

      const snapshotPrev = spPlaylist;
      const remaining = spPlaylist.tracks.filter((_, i) => i !== idx);
      setSpPlaylist({
        ...spPlaylist,
        tracks: remaining,
        totalTracks: Math.max(0, spPlaylist.totalTracks - 1),
        totalDurationSec: remaining.reduce((s, tr) => s + tr.duration, 0),
      });

      try {
        const res = await removeTracksFromSpotifyPlaylist(
          spPlaylist.spotifyId,
          [{ uri, positions: [idx] }],
          spPlaylist.snapshotId
        );
        if (res.snapshotId) {
          setSpPlaylist((cur) =>
            cur ? { ...cur, snapshotId: res.snapshotId || cur.snapshotId } : cur
          );
        }
        void refreshHomeFeed(true);
      } catch (err) {
        setSpPlaylist(snapshotPrev);
        setSpActionError(
          err instanceof Error ? err.message : t('playlist.error')
        );
      }
    };

    return (
      <motion.div
        initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5.25rem))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
      >
        <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">

          {!spAuthenticated ? (
            <div className="py-14 text-center space-y-4">
              <p className="text-sm text-zinc-300">
                {t('playlist.connectToView')}
              </p>
              <button
                type="button"
                onClick={() =>
                  void startSpotifyAuthPopup().then(() => refreshSpotifyStatus())
                }
                className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold"
              >
                {t('nav.connectSpotify')}
              </button>
            </div>
          ) : spLoading && !spPlaylist ? (
            <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
              <Loader2 className="w-6 h-6 animate-spin" />
              <p className="text-sm">{t('playlist.loading')}</p>
            </div>
          ) : spError || !spPlaylist ? (
            <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
              <AlertTriangle className="w-6 h-6 text-amber-300" />
              <p className="text-sm">
                {spError?.message || t('playlist.error')}
              </p>
              {spError?.needsReconnect && (
                <button
                  type="button"
                  onClick={() =>
                    void startSpotifyAuthPopup().then(() =>
                      refreshSpotifyStatus()
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  {t('home.reconnectSpotify')}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row gap-6 items-start md:items-end border-b border-white/10 pb-6">
                <div className="relative group w-36 h-36 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-white/10 shrink-0 ring-1 ring-white/20 shadow-2xl">
                  <PlaylistArtwork
                    fallbackUrl={spPlaylist.artwork}
                    trackArtworks={spPlaylist.tracks.map((tr) => tr.artwork)}
                    alt={spPlaylist.title}
                    className="w-full h-full"
                  />
                  {canWriteSpotify && (
                    <button
                      type="button"
                      onClick={() => setEditorOpen(true)}
                      className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-white text-xs font-medium"
                    >
                      <Camera className="w-5 h-5" />
                      <span>{t('playlist.editCover')}</span>
                    </button>
                  )}
                </div>

                <div className="flex-1 min-w-0 w-full">
                  <p className="text-xs font-medium text-zinc-400">
                    {t('playlist.spotifyBadge')}
                    {spPlaylist.collaborative
                      ? ` · ${t('playlist.collaborative')}`
                      : spPlaylist.public === false
                        ? ` · ${t('playlist.privateBadge')}`
                        : spPlaylist.public === true
                          ? ` · ${t('playlist.publicBadge')}`
                          : ''}
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                    {spPlaylist.title}
                  </h1>
                  {spPlaylist.description && (
                    <p className="text-sm text-zinc-300 mt-1.5 line-clamp-2">
                      {spPlaylist.description}
                    </p>
                  )}
                  <p className="text-xs text-zinc-400 mt-2 tabular-nums">
                    {t('playlist.byOwner', { owner: spPlaylist.ownerName })} ·{' '}
                    {t('album.tracksCount', {
                      count: spPlaylist.tracks.length,
                    })}{' '}
                    · {formatTotalDuration(spPlaylist.totalDurationSec)}
                  </p>

                  {ownerNeedsScopeUpgrade && (
                    <div className="mt-3 p-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-100">
                      <span>{t('playlist.ownerScopeBanner')}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void startSpotifyAuthPopup().then(() =>
                            refreshSpotifyStatus()
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 font-semibold text-amber-50"
                      >
                        {t('home.reconnectSpotify')}
                      </button>
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={spDisplayedTracks.length === 0}
                      onClick={() => {
                        setLastPlaylistContext({
                          kind: 'spotify',
                          id: spPlaylist.spotifyId,
                          title: spPlaylist.title,
                        });
                        recordPlaylistPlay(spPlaylist.id, 'spotify');
                        playTrackList(spDisplayedTracks, 0, false);
                      }}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white disabled:opacity-40 transition-transform active:scale-95"
                      style={{
                        backgroundColor: 'rgb(var(--vybe-primary))',
                        boxShadow:
                          '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                      }}
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>{t('playlist.playPlaylist')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={spDisplayedTracks.length === 0}
                      onClick={() => {
                        setLastPlaylistContext({
                          kind: 'spotify',
                          id: spPlaylist.spotifyId,
                          title: spPlaylist.title,
                        });
                        recordPlaylistPlay(spPlaylist.id, 'spotify');
                        playTrackList(spDisplayedTracks, 0, true);
                      }}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>{t('common.shuffle')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={spDisplayedTracks.length === 0}
                      onClick={() => {
                        void addTracksToQueue(spDisplayedTracks);
                      }}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>{t('playlist.queueAll')}</span>
                    </button>

                    {canWriteSpotify && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowAddSongs((v) => !v)}
                          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {showAddSongs
                              ? t('playlist.doneAdding')
                              : t('playlist.addSongs')}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditorOpen(true)}
                          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('playlist.editDetails')}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={spPlaylist.tracks.length === 0}
                      onClick={handleCopyToLocal}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      {copiedNotice ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span>{t('playlist.savedLocalCopy')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t('playlist.saveLocalCopy')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {spActionError && (
                <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-400/25 flex items-center gap-2.5 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{spActionError}</span>
                </div>
              )}

              {showAddSongs && canWriteSpotify && (
                <PlaylistSongSearch
                  existingTrackIds={spPlaylist.tracks.map((tr) => tr.id)}
                  onAddTrack={handleSpotifyAddTrack}
                  onClose={() => setShowAddSongs(false)}
                />
              )}

              {spPlaylist.tracks.length === 0 ? (
                <div className="py-12 text-center text-zinc-400 text-sm">
                  {t('playlist.emptySpotifyHint')}
                </div>
              ) : (
                <div className="space-y-3">
                  {renderInPlaylistSearchBar(
                    spFilteredEntries.length,
                    spSortedEntries.length
                  )}
                  <PlaylistSortControl
                    preference={sortPreference}
                    onChange={handleSortChange}
                    showReorderHint={
                      canWriteSpotify &&
                      !isFilteringPlaylist &&
                      spPlaylist.tracks.length > 1
                    }
                  />
                  {spFilteredEntries.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2.5 vybe-glass-subtle rounded-2xl">
                      <p className="text-sm text-zinc-200">
                        {t('playlist.noSearchMatches', {
                          query: playlistSearchQuery.trim(),
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={() => setPlaylistSearchQuery('')}
                        className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                      >
                        {t('search.clearQuery')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {spFilteredEntries.map((entry, idx) => {
                      const track = entry.track;
                      const originalIdx = entry.originalIndex;
                      const sameIdCount = spDisplayedTracks.reduce(
                        (acc, item) => (item.id === track.id ? acc + 1 : acc),
                        0
                      );
                      const isActiveOccurrence =
                        sameIdCount <= 1
                          ? currentTrack?.id === track.id
                          : currentTrack?.id === track.id &&
                            (() => {
                              const playableOccIdx = spDisplayedTracks
                                .slice(0, idx + 1)
                                .filter((item) => item.id === track.id && item.isPlayable !== false).length;
                              const queueOccIdx =
                                queueIndex >= 0 && queue[queueIndex] === track.id
                                  ? queue
                                      .slice(0, queueIndex + 1)
                                      .filter((id) => id === track.id).length
                                  : -1;
                              return queueOccIdx > 0 ? playableOccIdx === queueOccIdx : true;
                            })();
                      const isActive = isActiveOccurrence;
                      const liked = isFavoriteTrack(track.id);
                      const playable = track.isPlayable !== false;
                      const isDragging = dragIdx === idx;
                      const isDragOver = dragOverIdx === idx && dragIdx !== idx;
                      const allowDrag = canReorderSpotify && !isMobileViewport;

                      return (
                        <div
                          key={`${track.id}-${originalIdx}`}
                          draggable={allowDrag}
                          onDragStart={(e) => {
                            if (!allowDrag) return;
                            setDragIdx(idx);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            if (!allowDrag) return;
                            e.preventDefault();
                            if (dragIdx !== null && dragOverIdx !== idx) {
                              setDragOverIdx(idx);
                            }
                          }}
                          onDrop={(e) => {
                            if (!allowDrag) return;
                            e.preventDefault();
                            if (dragIdx !== null && dragIdx !== idx) {
                              void handleSpotifyMoveTrack(dragIdx, idx);
                            }
                            setDragIdx(null);
                            setDragOverIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragIdx(null);
                            setDragOverIdx(null);
                          }}
                          onClick={() => {
                            if (!playable) return;
                            if (isActive) togglePlay();
                            else {
                              setLastPlaylistContext({
                                kind: 'spotify',
                                id: spPlaylist.spotifyId,
                                title: spPlaylist.title,
                              });
                              recordPlaylistPlay(spPlaylist.id, 'spotify');
                              playTrackList(spDisplayedTracks, idx);
                            }
                          }}
                          className={`group flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors touch-manipulation ${
                            playable
                              ? 'cursor-pointer'
                              : 'opacity-50 cursor-not-allowed'
                          } ${
                            isDragging
                              ? 'opacity-45 bg-white/10'
                              : isDragOver
                                ? 'bg-white/15 ring-1 ring-white/40'
                                : isActive
                                  ? 'bg-white/15'
                                  : 'hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                            {canReorderSpotify && (
                              <span
                                title={t('playlist.dragToReorder')}
                                onClick={(e) => e.stopPropagation()}
                                className="hidden sm:inline-flex text-zinc-500 group-hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </span>
                            )}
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
                              <p className="text-sm font-medium text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-zinc-400 truncate">
                                {formatTrackSubtitle(track)}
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
                              aria-label={
                                liked
                                  ? t('common.removeFavorite')
                                  : t('common.favorite')
                              }
                              className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                liked
                                  ? 'text-rose-400'
                                  : 'text-zinc-400 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                              />
                            </button>
                            <SongRowContextMenu
                              track={track}
                              onPlay={() => {
                                if (!playable) return;
                                setLastPlaylistContext({
                                  kind: 'spotify',
                                  id: spPlaylist.spotifyId,
                                  title: spPlaylist.title,
                                });
                                recordPlaylistPlay(spPlaylist.id, 'spotify');
                                playTrackList(spDisplayedTracks, idx);
                              }}
                              onRemoveFromPlaylist={
                                canWriteSpotify
                                  ? () =>
                                      void handleSpotifyRemoveTrack(
                                        originalIdx,
                                        track
                                      )
                                  : undefined
                              }
                            />
                            <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                              {formatTime(track.duration)}
                            </span>
                          </div>
                        </div>
                    );
                  })}
                    </div>
                  )}
                </div>
              )}

              {canWriteSpotify && (
                <PlaylistEditorModal
                  open={editorOpen}
                  mode="edit"
                  initial={{
                    id: spPlaylist.spotifyId,
                    kind: 'spotify',
                    name: spPlaylist.title,
                    description: spPlaylist.description,
                    artwork: spPlaylist.artwork || null,
                    isPublic: spPlaylist.public ?? false,
                  }}
                  onClose={() => setEditorOpen(false)}
                  onSaved={() => void loadSpotifyPlaylist()}
                />
              )}
            </>
          )}
        </div>
      </motion.div>
    );
  }

  // ==================== LOCAL VYBE PLAYLIST VIEW ====================
  if (!localPlaylist) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="vybe-glass rounded-2xl p-8 text-center">
          <p className="text-zinc-300 mb-3">{t('playlist.noneFound')}</p>
          <button
            type="button"
            onClick={() => navigateTo('library')}
            className="px-4 py-2 rounded-xl bg-white/15 text-sm text-white"
          >
            {t('playlist.goToLibrary')}
          </button>
        </div>
      </div>
    );
  }

  const totalDuration = localRawTracks.reduce(
    (acc, tr) => acc + tr.duration,
    0
  );
  const canReorderLocal = sortPreference.field === 'custom' && !isFilteringPlaylist;

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5.25rem))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">

        {/* Header */}
        <div className="flex flex-col md:flex-row gap-6 items-start md:items-end border-b border-white/10 pb-6">
          <div className="relative group w-36 h-36 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-white/10 shrink-0 ring-1 ring-white/20 shadow-2xl">
            <PlaylistArtwork
              customArtwork={localPlaylist.customArtwork}
              trackArtworks={localRawTracks.map((tr) => tr.artwork)}
              alt={localPlaylist.name}
              className="w-full h-full"
            />
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-white text-xs font-medium"
            >
              <Camera className="w-5 h-5" />
              <span>{t('playlist.editCover')}</span>
            </button>
          </div>

          <div className="flex-1 min-w-0 w-full">
            <p className="text-xs font-medium text-zinc-400">
              {t('playlist.customPlaylistLabel')}
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
              {localPlaylist.name}
            </h1>
            {localPlaylist.description && (
              <p className="text-sm text-zinc-300 mt-1.5 line-clamp-2">
                {localPlaylist.description}
              </p>
            )}
            <p className="text-xs text-zinc-400 mt-2 tabular-nums">
              {t('album.tracksCount', { count: localRawTracks.length })} ·{' '}
              {formatTotalDuration(totalDuration)}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={localDisplayedTracks.length === 0}
                onClick={() => {
                  setLastPlaylistContext({
                    kind: 'local',
                    id: localPlaylist.id,
                    title: localPlaylist.name,
                  });
                  recordPlaylistPlay(localPlaylist.id, 'local');
                  playTrackList(localDisplayedTracks, 0, false);
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white disabled:opacity-40 transition-transform active:scale-95"
                style={{
                  backgroundColor: 'rgb(var(--vybe-primary))',
                  boxShadow: '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                }}
              >
                <Play className="w-4 h-4 fill-white" />
                <span>{t('playlist.playPlaylist')}</span>
              </button>

              <button
                type="button"
                disabled={localDisplayedTracks.length === 0}
                onClick={() => {
                  setLastPlaylistContext({
                    kind: 'local',
                    id: localPlaylist.id,
                    title: localPlaylist.name,
                  });
                  recordPlaylistPlay(localPlaylist.id, 'local');
                  playTrackList(localDisplayedTracks, 0, true);
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{t('common.shuffle')}</span>
              </button>

              <button
                type="button"
                disabled={localDisplayedTracks.length === 0}
                onClick={() => {
                  void addTracksToQueue(localDisplayedTracks);
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>{t('playlist.queueAll')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddSongs((v) => !v)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {showAddSongs
                    ? t('playlist.doneAdding')
                    : t('playlist.addSongs')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setEditorOpen(true)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t('playlist.editDetails')}</span>
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-300 hover:text-rose-300 vybe-glass-subtle hover:bg-white/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('common.delete')}</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/30 max-w-full">
                  <span className="text-xs text-rose-200">
                    {t('playlist.deleteQuestion')}
                  </span>
                  <button
                    type="button"
                    onClick={() => deletePlaylist(localPlaylist.id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500 text-white"
                  >
                    {t('common.confirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 text-xs text-zinc-300 hover:text-white"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated In-Playlist Spotify Song Search */}
        {showAddSongs && (
          <PlaylistSongSearch
            existingTrackIds={localPlaylist.trackIds}
            onAddTrack={(track) =>
              addTrackToPlaylist(localPlaylist.id, track.id, track)
            }
            onClose={() => setShowAddSongs(false)}
          />
        )}

        {/* Playlist Tracks with Sorting, Drag-and-Drop & Accessible Reordering */}
        {localRawTracks.length === 0 ? (
          <div className="py-12 text-center text-zinc-400 text-sm space-y-3">
            <p>{t('playlist.emptyLocalHint')}</p>
            {!showAddSongs && (
              <button
                type="button"
                onClick={() => setShowAddSongs(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('playlist.addSongs')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {renderInPlaylistSearchBar(
              localFilteredEntries.length,
              localSortedEntries.length
            )}
            <PlaylistSortControl
              preference={sortPreference}
              onChange={handleSortChange}
              showReorderHint={!isFilteringPlaylist && localRawTracks.length > 1}
            />
            {localFilteredEntries.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5 vybe-glass-subtle rounded-2xl">
                <p className="text-sm text-zinc-200">
                  {t('playlist.noSearchMatches', {
                    query: playlistSearchQuery.trim(),
                  })}
                </p>
                <button
                  type="button"
                  onClick={() => setPlaylistSearchQuery('')}
                  className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
                >
                  {t('search.clearQuery')}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {localFilteredEntries.map((entry, idx) => {
                const track = entry.track;
                const rawIdx =
                  localResolvedItems[entry.originalIndex]?.rawIndex ??
                  entry.originalIndex;
                const sameIdCount = localDisplayedTracks.reduce(
                  (acc, item) => (item.id === track.id ? acc + 1 : acc),
                  0
                );
                const isActive =
                  sameIdCount <= 1
                    ? currentTrack?.id === track.id
                    : currentTrack?.id === track.id &&
                      (() => {
                        const playableOccIdx = localDisplayedTracks
                          .slice(0, idx + 1)
                          .filter((item) => item.id === track.id && item.isPlayable !== false).length;
                        const queueOccIdx =
                          queueIndex >= 0 && queue[queueIndex] === track.id
                            ? queue
                                .slice(0, queueIndex + 1)
                                .filter((id) => id === track.id).length
                            : -1;
                        return queueOccIdx > 0 ? playableOccIdx === queueOccIdx : true;
                      })();
                const liked = isFavoriteTrack(track.id);
                const playable = track.isPlayable !== false;
                const isDragging = dragIdx === idx;
                const isDragOver = dragOverIdx === idx && dragIdx !== idx;
                const allowLocalDrag = canReorderLocal && !isMobileViewport;

                return (
                  <div
                    key={`${track.id}-${rawIdx}`}
                    draggable={allowLocalDrag}
                    onDragStart={(e) => {
                      if (!allowLocalDrag) return;
                      setDragIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (!allowLocalDrag) return;
                      e.preventDefault();
                      if (dragIdx !== null && dragOverIdx !== idx) {
                        setDragOverIdx(idx);
                      }
                    }}
                    onDrop={(e) => {
                      if (!allowLocalDrag) return;
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== idx) {
                        const fromRawIdx =
                          localResolvedItems[
                            localSortedEntries[dragIdx]?.originalIndex ?? dragIdx
                          ]?.rawIndex ?? dragIdx;
                        movePlaylistTrack(localPlaylist.id, fromRawIdx, rawIdx);
                      }
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onClick={() => {
                      if (!playable) return;
                      if (isActive) togglePlay();
                      else {
                        setLastPlaylistContext({
                          kind: 'local',
                          id: localPlaylist.id,
                          title: localPlaylist.name,
                        });
                        recordPlaylistPlay(localPlaylist.id, 'local');
                        playTrackList(localDisplayedTracks, idx, false);
                      }
                    }}
                    className={`group flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors touch-manipulation ${
                      playable
                        ? 'cursor-pointer'
                        : 'opacity-50 cursor-not-allowed'
                    } ${
                      isDragging
                        ? 'opacity-45 bg-white/10'
                        : isDragOver
                          ? 'bg-white/15 ring-1 ring-white/40'
                          : isActive
                            ? 'bg-white/15'
                            : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                      {canReorderLocal && (
                        <span
                          title={t('playlist.dragToReorder')}
                          onClick={(e) => e.stopPropagation()}
                          className="hidden sm:inline-flex text-zinc-500 group-hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <ArtworkImage
                        src={track.artwork}
                        alt={track.title}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-white truncate">
                          {track.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {formatTrackSubtitle(track)}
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
                        aria-label={
                          liked
                            ? t('common.removeFavorite')
                            : t('common.favorite')
                        }
                        className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                          liked
                            ? 'text-rose-400'
                            : 'text-zinc-400 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                        />
                      </button>
                      <SongRowContextMenu
                        track={track}
                        onPlay={() => {
                          if (!playable) return;
                          setLastPlaylistContext({
                            kind: 'local',
                            id: localPlaylist.id,
                            title: localPlaylist.name,
                          });
                          recordPlaylistPlay(localPlaylist.id, 'local');
                          playTrackList(localDisplayedTracks, idx, false);
                        }}
                        onRemoveFromPlaylist={() =>
                          removeTrackFromPlaylist(localPlaylist.id, rawIdx)
                        }
                      />
                      <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                        {formatTime(track.duration)}
                      </span>
                    </div>
                  </div>
                );
              })}
              </div>
            )}
          </div>
        )}

        <PlaylistEditorModal
          open={editorOpen}
          mode="edit"
          initial={{
            id: localPlaylist.id,
            kind: 'local',
            name: localPlaylist.name,
            description: localPlaylist.description,
            artwork: localPlaylist.customArtwork || null,
          }}
          onClose={() => setEditorOpen(false)}
        />
      </div>
    </motion.div>
  );
}
