import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerDownRight,
  Edit3,
  GripVertical,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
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
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';
import { PlaylistArtwork } from '../PlaylistArtwork';
import { PlaylistEditorModal } from '../PlaylistEditorModal';
import { PlaylistSongSearch } from '../PlaylistSongSearch';
import { PlaylistSortControl } from '../PlaylistSortControl';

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
    playTrackList,
    togglePlay,
    playNext,
    addToQueue,
    addTracksToQueue,
    setLastPlaylistContext,
    isFavoriteTrack,
    toggleFavoriteTrack,
    createPlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    navigateTo,
    goBack,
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

  const spSortedEntries = useMemo(
    () => sortPlaylistEntries(spPlaylist?.tracks || [], sortPreference),
    [spPlaylist?.tracks, sortPreference]
  );
  const spDisplayedTracks = useMemo(
    () => spSortedEntries.map((entry) => entry.track),
    [spSortedEntries]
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
  const localDisplayedTracks = useMemo(
    () => localSortedEntries.map((entry) => entry.track),
    [localSortedEntries]
  );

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

  // ==================== SPOTIFY PLAYLIST VIEW ====================
  if (isSpotifyPlaylist) {
    const canWriteSpotify = Boolean(
      spPlaylist?.canEdit && spotifyStatus?.canModifyPlaylists
    );
    const canReorderSpotify =
      canWriteSpotify && sortPreference.field === 'custom';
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
        className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
      >
        <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('nav.back')}</span>
            </button>
          </div>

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
                <div className="space-y-2">
                  <PlaylistSortControl
                    preference={sortPreference}
                    onChange={handleSortChange}
                    showReorderHint={
                      canWriteSpotify && spPlaylist.tracks.length > 1
                    }
                  />
                  <div className="space-y-1">
                    {spSortedEntries.map((entry, idx) => {
                      const track = entry.track;
                      const originalIdx = entry.originalIndex;
                      const isActive = currentTrack?.id === track.id;
                      const liked = isFavoriteTrack(track.id);
                      const playable = track.isPlayable !== false;
                      const isDragging = dragIdx === idx;
                      const isDragOver = dragOverIdx === idx && dragIdx !== idx;

                      return (
                        <div
                          key={`${track.id}-${originalIdx}`}
                          draggable={canReorderSpotify}
                          onDragStart={(e) => {
                            if (!canReorderSpotify) return;
                            setDragIdx(idx);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            if (!canReorderSpotify) return;
                            e.preventDefault();
                            if (dragIdx !== null && dragOverIdx !== idx) {
                              setDragOverIdx(idx);
                            }
                          }}
                          onDrop={(e) => {
                            if (!canReorderSpotify) return;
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
                              playTrackList(spDisplayedTracks, idx);
                            }
                          }}
                          className={`group flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors ${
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
                            <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                              {renderTrackArtists(track)}
                              {track.albumTitle &&
                                track.albumId.startsWith('sp-alb-') && (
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
                            className={`p-2 sm:p-1.5 rounded-lg ${
                              liked
                                ? 'text-rose-400'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => playNext(track.id, track)}
                            title={t('common.playNext')}
                            aria-label={t('common.playNext')}
                            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                          >
                            <CornerDownRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            title={t('common.addToQueue')}
                            aria-label={t('common.addToQueue')}
                            className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>
                          <AddToPlaylistButton
                            trackId={track.id}
                            trackObj={track}
                            compact
                          />
                          {canReorderSpotify && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSpotifyMoveTrack(
                                    originalIdx,
                                    originalIdx - 1
                                  )
                                }
                                disabled={originalIdx === 0}
                                aria-label={t('common.moveUp')}
                                className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSpotifyMoveTrack(
                                    originalIdx,
                                    originalIdx + 1
                                  )
                                }
                                disabled={
                                  originalIdx === spPlaylist.tracks.length - 1
                                }
                                aria-label={t('common.moveDown')}
                                className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canWriteSpotify && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleSpotifyRemoveTrack(
                                  originalIdx,
                                  track
                                )
                              }
                              aria-label={t('common.remove')}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/10"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  </div>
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
  const canReorderLocal = sortPreference.field === 'custom';

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('nav.back')}</span>
          </button>
        </div>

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
          <div className="space-y-2">
            <PlaylistSortControl
              preference={sortPreference}
              onChange={handleSortChange}
              showReorderHint={localRawTracks.length > 1}
            />
            <div className="space-y-1">
              {localSortedEntries.map((entry, idx) => {
                const track = entry.track;
                const rawIdx =
                  localResolvedItems[entry.originalIndex]?.rawIndex ??
                  entry.originalIndex;
                const isActive = currentTrack?.id === track.id;
                const liked = isFavoriteTrack(track.id);
                const playable = track.isPlayable !== false;
                const isDragging = dragIdx === idx;
                const isDragOver = dragOverIdx === idx && dragIdx !== idx;

                return (
                  <div
                    key={`${track.id}-${rawIdx}`}
                    draggable={canReorderLocal}
                    onDragStart={(e) => {
                      if (!canReorderLocal) return;
                      setDragIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (!canReorderLocal) return;
                      e.preventDefault();
                      if (dragIdx !== null && dragOverIdx !== idx) {
                        setDragOverIdx(idx);
                      }
                    }}
                    onDrop={(e) => {
                      if (!canReorderLocal) return;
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
                        playTrackList(localDisplayedTracks, idx, false);
                      }
                    }}
                    className={`group flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3 py-2.5 rounded-xl transition-colors ${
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
                        <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                          {renderTrackArtists(track)}
                          {track.albumTitle && (
                            <>
                              <span>·</span>
                              {track.albumId.startsWith('sp-alb-') ? (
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
                              ) : (
                                <span className="truncate">
                                  {track.albumTitle}
                                </span>
                              )}
                            </>
                          )}
                        </div>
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
                        className={`p-2 sm:p-1.5 rounded-lg ${
                          liked
                            ? 'text-rose-400'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => playNext(track.id, track)}
                        title={t('common.playNext')}
                        aria-label={t('common.playNext')}
                        className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                      >
                        <CornerDownRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => addToQueue(track.id, track)}
                        title={t('common.addToQueue')}
                        aria-label={t('common.addToQueue')}
                        className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                      >
                        <ListPlus className="w-4 h-4" />
                      </button>
                      {canReorderLocal && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const prevRawIdx =
                                localResolvedItems[
                                  localSortedEntries[idx - 1]?.originalIndex ??
                                    idx - 1
                                ]?.rawIndex ?? rawIdx - 1;
                              movePlaylistTrack(
                                localPlaylist.id,
                                rawIdx,
                                prevRawIdx
                              );
                            }}
                            disabled={idx === 0}
                            aria-label={t('common.moveUp')}
                            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextRawIdx =
                                localResolvedItems[
                                  localSortedEntries[idx + 1]?.originalIndex ??
                                    idx + 1
                                ]?.rawIndex ?? rawIdx + 1;
                              movePlaylistTrack(
                                localPlaylist.id,
                                rawIdx,
                                nextRawIdx
                              );
                            }}
                            disabled={idx === localSortedEntries.length - 1}
                            aria-label={t('common.moveDown')}
                            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          removeTrackFromPlaylist(localPlaylist.id, rawIdx)
                        }
                        aria-label={t('common.remove')}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/10"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right hidden sm:inline-block">
                        {formatTime(track.duration)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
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
