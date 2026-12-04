import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownRight,
  Disc3,
  GripVertical,
  ListMusic,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { formatTime } from '../services/musicProvider';
import {
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  fetchSpotifyPlaylist,
} from '../services/spotifyProvider';
import {
  LeftPanelMode,
  SpotifyAlbumDetailData,
  SpotifyArtistProfileData,
  SpotifyPlaylistDetailData,
  Track,
} from '../types/music';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistArtwork } from './PlaylistArtwork';

interface QueuePanelProps {
  embedded?: boolean;
}

const MODE_TABS: { id: LeftPanelMode; label: string }[] = [
  { id: 'album', label: 'Album' },
  { id: 'artist', label: 'Artist' },
  { id: 'playlist', label: 'Playlist' },
  { id: 'queue', label: 'Queue' },
];

function formatArtistNames(track: Track): string {
  if (
    track.featuredArtists &&
    track.featuredArtists.length > 0 &&
    !track.artistName.toLowerCase().includes('ft.') &&
    !track.artistName.toLowerCase().includes('feat.')
  ) {
    return `${track.artistName} ft. ${track.featuredArtists.join(', ')}`;
  }
  return track.artistName;
}

export function QueuePanel({ embedded = false }: QueuePanelProps) {
  const {
    queue,
    queueIndex,
    getTrackById,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrackList,
    playPlaylist,
    playQueueIndex,
    togglePlay,
    playNext,
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    enqueueOnSpotifyDevice,
    homeFeed,
    playlists,
    lastPlaylistContext,
    setLastPlaylistContext,
    carouselEntries,
    carouselIndex,
    spotifyStatus,
    isQueueOpen,
    setIsQueueOpen,
    navigateTo,
    settings,
    updateSettings,
    setMenuInteracting,
  } = useVybe();

  const [dragQueueIdx, setDragQueueIdx] = useState<number | null>(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState<number | null>(null);
  const [contextRow, setContextRow] = useState<{
    queueIdx: number;
    track: Track;
    top: number;
    left: number;
  } | null>(null);
  const [spotifyQueueToast, setSpotifyQueueToast] = useState<string | null>(
    null
  );
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  // Contextual Album / Artist / Playlist data caches
  const [albumCache, setAlbumCache] = useState<
    Record<string, SpotifyAlbumDetailData>
  >({});
  const [albumLoadingId, setAlbumLoadingId] = useState<string | null>(null);

  const [artistCache, setArtistCache] = useState<
    Record<string, SpotifyArtistProfileData>
  >({});
  const [artistLoadingKey, setArtistLoadingKey] = useState<string | null>(null);

  const [spPlaylistCache, setSpPlaylistCache] = useState<
    Record<string, SpotifyPlaylistDetailData>
  >({});
  const [spPlaylistLoadingId, setSpPlaylistLoadingId] = useState<string | null>(
    null
  );

  const activeMode: LeftPanelMode = embedded
    ? settings.leftPanelMode
    : 'queue';
  const collapsed = embedded && settings.leftPanelCollapsed;

  // Close context menu on outside click / escape
  useEffect(() => {
    setMenuInteracting(Boolean(contextRow));
    if (!contextRow) return;
    const onDown = (e: MouseEvent) => {
      if (contextMenuRef.current?.contains(e.target as Node)) return;
      setContextRow(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextRow(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      setMenuInteracting(false);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextRow, setMenuInteracting]);

  const activeCarouselEntry = carouselEntries[carouselIndex] || null;

  const targetAlbumId = useMemo(() => {
    if (activeCarouselEntry?.spotifyAlbum?.id?.startsWith('sp-alb-')) {
      return activeCarouselEntry.spotifyAlbum.id;
    }
    if (currentTrack?.albumId?.startsWith('sp-alb-')) {
      return currentTrack.albumId;
    }
    return '';
  }, [activeCarouselEntry, currentTrack?.albumId]);

  const targetArtistRef = useMemo(() => {
    if (currentTrack?.sourceType === 'spotify') {
      return {
        id: currentTrack.artistId || '',
        name: currentTrack.artistName || '',
      };
    }
    if (activeCarouselEntry?.spotifyAlbum) {
      return {
        id: activeCarouselEntry.spotifyAlbum.artistId || '',
        name: activeCarouselEntry.spotifyAlbum.artistName || '',
      };
    }
    if (homeFeed?.topArtists?.[0]) {
      return {
        id: homeFeed.topArtists[0].id,
        name: homeFeed.topArtists[0].name,
      };
    }
    return { id: '', name: '' };
  }, [currentTrack, activeCarouselEntry, homeFeed?.topArtists]);

  const targetArtistKey = targetArtistRef.id || targetArtistRef.name;

  // Fetch Album Tracks when Album tab is visible
  useEffect(() => {
    if (
      !isQueueOpen ||
      collapsed ||
      activeMode !== 'album' ||
      !targetAlbumId ||
      !spotifyStatus?.authenticated ||
      albumCache[targetAlbumId]
    ) {
      return;
    }
    const ctrl = new AbortController();
    setAlbumLoadingId(targetAlbumId);
    fetchSpotifyAlbum(targetAlbumId, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return;
        if (data.tracks.length > 0) registerTracks(data.tracks);
        setAlbumCache((prev) => ({ ...prev, [targetAlbumId]: data }));
      })
      .catch(() => {
        // Ignore transient panel fetch failure
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setAlbumLoadingId(null);
      });
    return () => ctrl.abort();
  }, [
    isQueueOpen,
    collapsed,
    activeMode,
    targetAlbumId,
    spotifyStatus?.authenticated,
    albumCache,
    registerTracks,
  ]);

  // Fetch Artist Top Tracks when Artist tab is visible
  useEffect(() => {
    if (
      !isQueueOpen ||
      collapsed ||
      activeMode !== 'artist' ||
      !targetArtistKey ||
      !spotifyStatus?.authenticated ||
      artistCache[targetArtistKey]
    ) {
      return;
    }
    const ctrl = new AbortController();
    setArtistLoadingKey(targetArtistKey);
    fetchSpotifyArtistProfile(
      {
        id: targetArtistRef.id || undefined,
        name: targetArtistRef.name || undefined,
      },
      ctrl.signal
    )
      .then((profile) => {
        if (ctrl.signal.aborted) return;
        if (profile.popularTracks.length > 0) {
          registerTracks(profile.popularTracks);
        }
        setArtistCache((prev) => ({ ...prev, [targetArtistKey]: profile }));
      })
      .catch(() => {
        // Ignore transient panel fetch failure
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setArtistLoadingKey(null);
      });
    return () => ctrl.abort();
  }, [
    isQueueOpen,
    collapsed,
    activeMode,
    targetArtistKey,
    targetArtistRef.id,
    targetArtistRef.name,
    spotifyStatus?.authenticated,
    artistCache,
    registerTracks,
  ]);

  // Resolve contextual playlist (explicit context or first available local/Spotify playlist)
  const resolvedPlaylistCtx = useMemo(() => {
    if (lastPlaylistContext) {
      if (lastPlaylistContext.kind === 'local') {
        const exists = playlists.some((p) => p.id === lastPlaylistContext.id);
        if (exists) return lastPlaylistContext;
      } else {
        return lastPlaylistContext;
      }
    }
    if (playlists.length > 0) {
      return {
        kind: 'local' as const,
        id: playlists[0].id,
        title: playlists[0].name,
      };
    }
    if (homeFeed?.playlists?.[0]) {
      return {
        kind: 'spotify' as const,
        id: homeFeed.playlists[0].id,
        title: homeFeed.playlists[0].title,
      };
    }
    return null;
  }, [lastPlaylistContext, playlists, homeFeed?.playlists]);

  // Fetch Spotify Playlist Tracks when Playlist tab is active on a Spotify playlist
  useEffect(() => {
    if (
      !isQueueOpen ||
      collapsed ||
      activeMode !== 'playlist' ||
      resolvedPlaylistCtx?.kind !== 'spotify' ||
      !spotifyStatus?.authenticated ||
      spPlaylistCache[resolvedPlaylistCtx.id]
    ) {
      return;
    }
    const id = resolvedPlaylistCtx.id;
    const ctrl = new AbortController();
    setSpPlaylistLoadingId(id);
    fetchSpotifyPlaylist(id, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return;
        if (data.tracks.length > 0) registerTracks(data.tracks);
        setSpPlaylistCache((prev) => ({ ...prev, [id]: data }));
      })
      .catch(() => {
        // Ignore transient panel fetch failure
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSpPlaylistLoadingId(null);
      });
    return () => ctrl.abort();
  }, [
    isQueueOpen,
    collapsed,
    activeMode,
    resolvedPlaylistCtx,
    spotifyStatus?.authenticated,
    spPlaylistCache,
    registerTracks,
  ]);

  // Resolve deterministic current slot inside queue (must run unconditionally before early return)
  const activeQueueIdx = useMemo(() => {
    if (queue.length === 0) return -1;
    if (
      queueIndex >= 0 &&
      queueIndex < queue.length &&
      (!currentTrack || queue[queueIndex] === currentTrack.id)
    ) {
      return queueIndex;
    }
    if (currentTrack) {
      return queue.indexOf(currentTrack.id);
    }
    return -1;
  }, [queue, queueIndex, currentTrack]);

  const upcomingEntries = useMemo(() => {
    const startAt = activeQueueIdx >= 0 ? activeQueueIdx + 1 : 0;
    const out: Array<{ track: Track; queueIdx: number }> = [];
    for (let i = startAt; i < queue.length; i++) {
      const tr = getTrackById(queue[i]);
      if (tr) out.push({ track: tr, queueIdx: i });
    }
    return out;
  }, [queue, activeQueueIdx, getTrackById]);

  if (!isQueueOpen) {
    return null;
  }

  const starterTracks =
    homeFeed?.recentlyPlayed && homeFeed.recentlyPlayed.length > 0
      ? homeFeed.recentlyPlayed
      : homeFeed?.topTracks ?? [];

  const handleSetMode = (mode: LeftPanelMode) => {
    updateSettings({ leftPanelMode: mode, leftPanelCollapsed: false });
  };

  const handleToggleCollapse = () => {
    updateSettings({ leftPanelCollapsed: !settings.leftPanelCollapsed });
  };

  const openRowContextMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    queueIdx: number,
    track: Track
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const width = 200;
    const left = Math.max(
      12,
      Math.min(window.innerWidth - width - 12, rect.right - width)
    );
    const top = Math.min(window.innerHeight - 210, rect.bottom + 6);
    setContextRow({ queueIdx, track, top, left });
  };

  const handleSendToSpotifyQueue = async (track: Track) => {
    setContextRow(null);
    const ok = await enqueueOnSpotifyDevice(track);
    setSpotifyQueueToast(
      ok
        ? `Sent "${track.title}" to Spotify queue`
        : 'Open Spotify playback device first to push directly'
    );
    window.setTimeout(() => setSpotifyQueueToast(null), 2400);
  };

  // Collapsed slim header card (keeps center stage & carousel unobstructed)
  if (collapsed) {
    return (
      <aside
        aria-label="Music panel collapsed"
        className="w-full h-full pointer-events-none flex items-start"
      >
        <div className="w-full h-11 rounded-2xl vybe-glass-curved-panel px-3 flex items-center justify-between gap-2 pointer-events-auto shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span className="text-xs font-medium text-white truncate capitalize">
              {activeMode === 'queue'
                ? `Queue (${upcomingEntries.length})`
                : `${activeMode} Panel`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleCollapse}
            title="Expand panel"
            aria-label="Expand music panel"
            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/15 transition-colors shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    );
  }

  const albumData = targetAlbumId ? albumCache[targetAlbumId] : undefined;
  const artistData = targetArtistKey ? artistCache[targetArtistKey] : undefined;
  const activeLocalPlaylist =
    resolvedPlaylistCtx?.kind === 'local'
      ? playlists.find((p) => p.id === resolvedPlaylistCtx.id)
      : undefined;
  const activeSpotifyPlaylist =
    resolvedPlaylistCtx?.kind === 'spotify'
      ? spPlaylistCache[resolvedPlaylistCtx.id]
      : undefined;

  return (
    <aside
      aria-label="Music and Queue panel"
      className={
        embedded
          ? 'w-full h-full flex flex-col rounded-3xl overflow-hidden vybe-glass-curved-panel pointer-events-auto'
          : 'fixed left-4 sm:left-5 top-1/2 -translate-y-1/2 z-30 flex flex-col w-72 xl:w-80 max-h-[56vh] rounded-3xl overflow-hidden vybe-glass-curved-panel pointer-events-auto'
      }
    >
      {/* Top Header */}
      <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/[0.08] shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-semibold text-white/95 tracking-wide drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
            {activeMode === 'album'
              ? 'Album Tracks'
              : activeMode === 'artist'
                ? 'Artist Tracks'
                : activeMode === 'playlist'
                  ? 'Playlist View'
                  : 'Playback Queue'}
          </h2>
          <p className="text-[11px] text-zinc-300/75 truncate">
            {activeMode === 'queue'
              ? currentTrack
                ? `${upcomingEntries.length} up next`
                : `${queue.length} queued`
              : currentTrack
                ? currentTrack.artistName
                : 'Spotify Discovery'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('search')}
            title="Search Spotify"
            aria-label="Search Spotify"
            className="text-zinc-300/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          {embedded ? (
            <button
              type="button"
              onClick={handleToggleCollapse}
              title="Collapse panel"
              aria-label="Collapse music panel"
              className="text-zinc-300/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsQueueOpen(false)}
              aria-label="Close queue"
              className="text-zinc-300/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher Tabs (Normal Mode Customizable Panel) */}
      {embedded && (
        <div className="px-2.5 pt-2 pb-1.5 shrink-0">
          <div
            role="tablist"
            aria-label="Left panel view mode"
            className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-black/30 border border-white/[0.08]"
          >
            {MODE_TABS.map((t) => {
              const selected = activeMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSetMode(t.id)}
                  className={`py-1 rounded-lg text-[10px] font-medium transition-all truncate ${
                    selected
                      ? 'bg-white/18 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Toast Notice */}
      {spotifyQueueToast && (
        <div className="mx-2.5 mt-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/25 text-[11px] text-emerald-100 shrink-0">
          {spotifyQueueToast}
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll px-2 pb-2.5 pt-1 space-y-2">
        {/* ======================== TAB: QUEUE ======================== */}
        {activeMode === 'queue' && (
          <>
            {/* Now Playing */}
            {currentTrack && (
              <div className="space-y-1">
                <p className="px-1.5 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Now Playing
                </p>
                <div
                  onClick={togglePlay}
                  className="group flex items-center gap-2.5 px-2.5 py-2 rounded-2xl cursor-pointer ring-1 ring-white/25 transition-all"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(var(--vybe-primary), 0.36) 0%, rgba(var(--vybe-secondary), 0.30) 100%)',
                  }}
                >
                  <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
                    <ArtworkImage
                      src={currentTrack.artwork}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-white fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">
                      {currentTrack.title}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigateTo('artist', {
                          artistId: currentTrack.artistId || undefined,
                          artistName: currentTrack.artistName,
                        });
                      }}
                      className="text-[11px] text-zinc-200/80 hover:text-white hover:underline truncate block max-w-full text-left"
                    >
                      {formatArtistNames(currentTrack)}
                    </button>
                  </div>
                  <div
                    className="shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AddToPlaylistButton
                      trackId={currentTrack.id}
                      trackObj={currentTrack}
                      compact
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Up Next */}
            <div className="space-y-1">
              <div className="px-1.5 pt-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Up Next ({upcomingEntries.length})
                </span>
                {upcomingEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={clearUpcomingQueue}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="py-8 flex flex-col items-center justify-center text-center px-3 text-zinc-300 text-xs space-y-2.5">
                  <p className="text-zinc-300/85">Queue is empty.</p>
                  {starterTracks.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => playTrackList(starterTracks, 0)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Queue Recent Tracks</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigateTo('search')}
                      className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
                    >
                      Search Spotify
                    </button>
                  )}
                </div>
              ) : upcomingEntries.length === 0 ? (
                <div className="py-5 px-3 text-center text-[11px] text-zinc-400">
                  End of queue. Add tracks with Play Next or Queue from anywhere.
                </div>
              ) : (
                upcomingEntries.map(({ track, queueIdx }, offsetIdx) => {
                  const isDragging = dragQueueIdx === queueIdx;
                  const isDragOver =
                    dragOverQueueIdx === queueIdx && dragQueueIdx !== queueIdx;
                  const minMovableIdx = activeQueueIdx >= 0 ? activeQueueIdx + 1 : 0;

                  return (
                    <div
                      key={`${track.id}-${queueIdx}`}
                      draggable
                      onDragStart={(e) => {
                        setDragQueueIdx(queueIdx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(queueIdx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragQueueIdx !== null && dragOverQueueIdx !== queueIdx) {
                          setDragOverQueueIdx(queueIdx);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragQueueIdx !== null && dragQueueIdx !== queueIdx) {
                          moveQueueItem(dragQueueIdx, queueIdx);
                        }
                        setDragQueueIdx(null);
                        setDragOverQueueIdx(null);
                      }}
                      onDragEnd={() => {
                        setDragQueueIdx(null);
                        setDragOverQueueIdx(null);
                      }}
                      onClick={() => playQueueIndex(queueIdx)}
                      className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-all ${
                        isDragging
                          ? 'opacity-45 bg-white/10'
                          : isDragOver
                            ? 'bg-white/15 ring-1 ring-white/40'
                            : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <span
                        title="Drag to reorder"
                        className="text-zinc-500 group-hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>

                      <div className="relative w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-zinc-900/80">
                        <ArtworkImage
                          src={track.artwork}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-zinc-100 truncate">
                          {track.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {formatArtistNames(track)}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => moveQueueItem(queueIdx, queueIdx - 1)}
                          disabled={queueIdx <= minMovableIdx}
                          aria-label={`Move ${track.title} up`}
                          className="hidden group-hover:inline-flex p-1 rounded text-zinc-400 hover:text-white hover:bg-white/15 disabled:opacity-20"
                        >
                          <ChevronUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQueueItem(queueIdx, queueIdx + 1)}
                          disabled={offsetIdx === upcomingEntries.length - 1}
                          aria-label={`Move ${track.title} down`}
                          className="hidden group-hover:inline-flex p-1 rounded text-zinc-400 hover:text-white hover:bg-white/15 disabled:opacity-20"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => openRowContextMenu(e, queueIdx, track)}
                          aria-label={`Queue actions for ${track.title}`}
                          className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/15"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromQueue(queueIdx)}
                          aria-label={`Remove ${track.title} from queue`}
                          className="hidden group-hover:inline-flex p-1 rounded text-zinc-400 hover:text-rose-300 hover:bg-white/15"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* ======================== TAB: ALBUM TRACKS ======================== */}
        {activeMode === 'album' && (
          <div className="space-y-2 pt-1">
            {!spotifyStatus?.authenticated ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Connect Spotify in Settings to inspect album tracklists.
              </p>
            ) : !targetAlbumId ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Play a Spotify song or highlight an album on the 3D carousel to
                view its tracklist here.
              </p>
            ) : albumLoadingId === targetAlbumId && !albumData ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading album tracks...</span>
              </div>
            ) : albumData ? (
              <>
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10">
                  <ArtworkImage
                    src={albumData.artwork}
                    alt={albumData.title}
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        navigateTo('album', { albumId: albumData.id })
                      }
                      className="text-xs font-semibold text-white hover:underline truncate block max-w-full text-left"
                    >
                      {albumData.title}
                    </button>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {albumData.artistName} · {albumData.tracks.length} tracks
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => playTrackList(albumData.tracks, 0)}
                    aria-label={`Play ${albumData.title}`}
                    className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                  </button>
                </div>

                <div className="space-y-0.5">
                  {albumData.tracks.map((tr, idx) => {
                    const isActive = currentTrack?.id === tr.id;
                    return (
                      <div
                        key={tr.id}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrackList(albumData.tracks, idx)
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="w-5 text-center text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                          {isActive && isPlaying ? (
                            <Pause className="w-3 h-3 text-white mx-auto" />
                          ) : (
                            tr.trackNumber || idx + 1
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {formatTime(tr.duration)}
                          </p>
                        </div>
                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => playNext(tr.id, tr)}
                            title="Play next"
                            aria-label={`Play ${tr.title} next`}
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <CornerDownRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(tr.id, tr)}
                            title="Add to queue"
                            aria-label={`Add ${tr.title} to queue`}
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <ListPlus className="w-3 h-3" />
                          </button>
                          <AddToPlaylistButton
                            trackId={tr.id}
                            trackObj={tr}
                            compact
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Could not load album tracklist right now.
              </p>
            )}
          </div>
        )}

        {/* ======================== TAB: ARTIST TRACKS ======================== */}
        {activeMode === 'artist' && (
          <div className="space-y-2 pt-1">
            {!spotifyStatus?.authenticated ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Connect Spotify in Settings to explore artist top tracks.
              </p>
            ) : !targetArtistKey ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Play a track or browse an album to explore artist tracks.
              </p>
            ) : artistLoadingKey === targetArtistKey && !artistData ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading artist top tracks...</span>
              </div>
            ) : artistData ? (
              <>
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10">
                  <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-zinc-900">
                    <ArtworkImage
                      src={artistData.artwork}
                      alt={artistData.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        navigateTo('artist', {
                          artistId: artistData.id,
                          artistName: artistData.name,
                        })
                      }
                      className="text-xs font-semibold text-white hover:underline truncate block max-w-full text-left"
                    >
                      {artistData.name}
                    </button>
                    <p className="text-[11px] text-zinc-400 truncate">
                      Popular Tracks · {artistData.popularTracks.length} songs
                    </p>
                  </div>
                  {artistData.popularTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        playTrackList(artistData.popularTracks, 0)
                      }
                      aria-label={`Play ${artistData.name} popular tracks`}
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-0.5">
                  {artistData.popularTracks.map((tr, idx) => {
                    const isActive = currentTrack?.id === tr.id;
                    return (
                      <div
                        key={tr.id}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrackList(artistData.popularTracks, idx)
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <ArtworkImage
                          src={tr.artwork}
                          alt={tr.title}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {tr.albumTitle}
                          </p>
                        </div>
                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => playNext(tr.id, tr)}
                            title="Play next"
                            aria-label={`Play ${tr.title} next`}
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <CornerDownRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(tr.id, tr)}
                            title="Add to queue"
                            aria-label={`Add ${tr.title} to queue`}
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <ListPlus className="w-3 h-3" />
                          </button>
                          <AddToPlaylistButton
                            trackId={tr.id}
                            trackObj={tr}
                            compact
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                Could not load artist tracks right now.
              </p>
            )}
          </div>
        )}

        {/* ======================== TAB: CONTEXTUAL PLAYLIST ======================== */}
        {activeMode === 'playlist' && (
          <div className="space-y-2 pt-1">
            {(playlists.length > 0 || (homeFeed?.playlists?.length ?? 0) > 0) && (
              <select
                aria-label="Select playlist in left panel"
                value={
                  resolvedPlaylistCtx
                    ? `${resolvedPlaylistCtx.kind}:${resolvedPlaylistCtx.id}`
                    : ''
                }
                onChange={(e) => {
                  const [kind, ...rest] = e.target.value.split(':');
                  const id = rest.join(':');
                  if (!id) return;
                  setLastPlaylistContext({
                    kind: kind === 'spotify' ? 'spotify' : 'local',
                    id,
                  });
                }}
                className="w-full px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-zinc-100 focus:outline-none focus:ring-1 focus:ring-white/30"
              >
                {playlists.length > 0 && (
                  <optgroup label="VYBE Playlists">
                    {playlists.map((pl) => (
                      <option key={pl.id} value={`local:${pl.id}`}>
                        {pl.name} ({pl.trackIds.length})
                      </option>
                    ))}
                  </optgroup>
                )}
                {(homeFeed?.playlists?.length ?? 0) > 0 && (
                  <optgroup label="Spotify Playlists">
                    {homeFeed!.playlists.map((pl) => (
                      <option key={pl.id} value={`spotify:${pl.id}`}>
                        {pl.title} ({pl.trackCount})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}

            {!resolvedPlaylistCtx ? (
              <div className="py-8 px-3 text-center space-y-2.5">
                <Music2 className="w-6 h-6 text-zinc-500 mx-auto" />
                <p className="text-xs text-zinc-400">
                  No playlists available yet. Create one in Library.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('library')}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs text-white"
                >
                  Open Library
                </button>
              </div>
            ) : resolvedPlaylistCtx.kind === 'local' && activeLocalPlaylist ? (
              (() => {
                const tracksInPl = activeLocalPlaylist.trackIds
                  .map((id) => getTrackById(id))
                  .filter((t): t is Track => Boolean(t));
                return (
                  <>
                    <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10">
                      <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0">
                        <PlaylistArtwork
                          customArtwork={activeLocalPlaylist.customArtwork}
                          trackArtworks={tracksInPl.map((t) => t.artwork)}
                          alt={activeLocalPlaylist.name}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            navigateTo('playlist', {
                              playlistId: activeLocalPlaylist.id,
                            })
                          }
                          className="text-xs font-semibold text-white hover:underline truncate block max-w-full text-left"
                        >
                          {activeLocalPlaylist.name}
                        </button>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {tracksInPl.length} tracks
                        </p>
                      </div>
                      {tracksInPl.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            playPlaylist(activeLocalPlaylist.id, 0)
                          }
                          aria-label={`Play ${activeLocalPlaylist.name}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-0.5">
                      {tracksInPl.length === 0 ? (
                        <p className="py-5 text-center text-[11px] text-zinc-400">
                          Playlist is empty. Open it to add songs.
                        </p>
                      ) : (
                        tracksInPl.map((tr, idx) => {
                          const isActive = currentTrack?.id === tr.id;
                          return (
                            <div
                              key={`${tr.id}-${idx}`}
                              onClick={() =>
                                isActive
                                  ? togglePlay()
                                  : playPlaylist(activeLocalPlaylist.id, idx)
                              }
                              className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-white/15'
                                  : 'hover:bg-white/[0.08]'
                              }`}
                            >
                              <ArtworkImage
                                src={tr.artwork}
                                alt={tr.title}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-white truncate">
                                  {tr.title}
                                </p>
                                <p className="text-[10px] text-zinc-400 truncate">
                                  {tr.artistName}
                                </p>
                              </div>
                              <div
                                className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => playNext(tr.id, tr)}
                                  title="Play next"
                                  className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                                >
                                  <CornerDownRight className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addToQueue(tr.id, tr)}
                                  title="Add to queue"
                                  className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                                >
                                  <ListPlus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                );
              })()
            ) : spPlaylistLoadingId === resolvedPlaylistCtx.id &&
              !activeSpotifyPlaylist ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading Spotify playlist...</span>
              </div>
            ) : activeSpotifyPlaylist ? (
              <>
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10">
                  <ArtworkImage
                    src={activeSpotifyPlaylist.artwork}
                    alt={activeSpotifyPlaylist.title}
                    className="w-10 h-10 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        navigateTo('playlist', {
                          playlistId: activeSpotifyPlaylist.id,
                        })
                      }
                      className="text-xs font-semibold text-white hover:underline truncate block max-w-full text-left"
                    >
                      {activeSpotifyPlaylist.title}
                    </button>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {activeSpotifyPlaylist.ownerName} ·{' '}
                      {activeSpotifyPlaylist.tracks.length} tracks
                    </p>
                  </div>
                  {activeSpotifyPlaylist.tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        playTrackList(activeSpotifyPlaylist.tracks, 0)
                      }
                      aria-label={`Play ${activeSpotifyPlaylist.title}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-0.5">
                  {activeSpotifyPlaylist.tracks.map((tr, idx) => {
                    const isActive = currentTrack?.id === tr.id;
                    return (
                      <div
                        key={`${tr.id}-${idx}`}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrackList(activeSpotifyPlaylist.tracks, idx)
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <ArtworkImage
                          src={tr.artwork}
                          alt={tr.title}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {tr.artistName}
                          </p>
                        </div>
                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => playNext(tr.id, tr)}
                            title="Play next"
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <CornerDownRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(tr.id, tr)}
                            title="Add to queue"
                            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-white/15"
                          >
                            <ListPlus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>

      {/* Portal Context Menu for Queue Items */}
      {contextRow &&
        createPortal(
          <div
            ref={contextMenuRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${contextRow.left}px`,
              top: `${contextRow.top}px`,
            }}
            className="w-[200px] rounded-2xl vybe-glass-strong border border-white/15 p-1.5 z-[140] shadow-2xl space-y-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                const targetPos = activeQueueIdx >= 0 ? activeQueueIdx + 1 : 0;
                if (contextRow.queueIdx !== targetPos) {
                  moveQueueItem(contextRow.queueIdx, targetPos);
                }
                setContextRow(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/10 text-left"
            >
              <CornerDownRight className="w-3.5 h-3.5" />
              <span>Move to Play Next</span>
            </button>

            {spotifyStatus?.authenticated &&
              contextRow.track.sourceType === 'spotify' && (
                <button
                  type="button"
                  onClick={() => void handleSendToSpotifyQueue(contextRow.track)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/10 text-left"
                >
                  <Radio className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Send to Spotify Queue</span>
                </button>
              )}

            {contextRow.track.albumId?.startsWith('sp-alb-') && (
              <button
                type="button"
                onClick={() => {
                  navigateTo('album', { albumId: contextRow.track.albumId });
                  setContextRow(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/10 text-left"
              >
                <Disc3 className="w-3.5 h-3.5" />
                <span>Open Album</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                navigateTo('artist', {
                  artistId: contextRow.track.artistId || undefined,
                  artistName: contextRow.track.artistName,
                });
                setContextRow(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/10 text-left"
            >
              <User className="w-3.5 h-3.5" />
              <span>Go to Artist</span>
            </button>

            <div className="pt-0.5 mt-0.5 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  removeFromQueue(contextRow.queueIdx);
                  setContextRow(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-rose-300 hover:bg-rose-500/15 text-left"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove from Queue</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
}
