import {
  AlertCircle,
  ArrowUpToLine,
  Check,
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
  Repeat,
  Search,
  Share2,
  SkipForward,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { TranslationKey } from '../i18n/translations';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import {
  addTracksToSpotifyPlaylist,
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  fetchSpotifyPlaylist,
} from '../services/spotifyProvider';
import {
  LeftPanelMode,
  ManualQueueItem,
  SpotifyAlbumDetailData,
  SpotifyArtistProfileData,
  SpotifyPlaylistDetailData,
  Track,
} from '../types/music';
import {
  matchesPlaylistTrackSearch,
  PlaylistSortPreference,
  sortPlaylistEntries,
} from '../utils/playlistSort';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistArtwork } from './PlaylistArtwork';
import { PlaylistSelector, PlaylistSelectorItem } from './PlaylistSelector';
import { PlaylistSortControl } from './PlaylistSortControl';
import {
  useMenuCoordination,
  usePortalDismissal,
  useViewportPortalPosition,
} from './PortalMenu';

interface QueuePanelProps {
  embedded?: boolean;
  compactOverlay?: boolean;
}

const savedScrollTopByMode = new Map<LeftPanelMode, number>();

export function QueueOverlayLauncher({
  className = '',
}: {
  className?: string;
}) {
  const {
    manualQueue,
    queue,
    queueIndex,
    settings,
    setIsCompactQueueOpen,
  } = useVybe();
  const { t } = useTranslation();

  const upcomingContextCount = Math.max(
    0,
    queue.length - (queueIndex >= 0 ? queueIndex + 1 : 0)
  );
  const totalCount = manualQueue.length + upcomingContextCount;

  const activeLabel =
    settings.leftPanelMode === 'album'
      ? t('common.album')
      : settings.leftPanelMode === 'artist'
        ? t('common.artist')
        : settings.leftPanelMode === 'playlist'
          ? t('queue.tabPlaylists')
          : t('nav.queue');

  return (
    <button
      type="button"
      data-testid="queue-overlay-launcher"
      onClick={() => setIsCompactQueueOpen(true)}
      aria-label={t('queue.expand')}
      title={t('queue.expand')}
      className={`vybe-liquid-glass-pill h-9 px-3 rounded-2xl flex items-center gap-2 text-xs font-medium text-white/90 hover:text-white hover:bg-white/[0.12] active:scale-[0.97] transition-all shadow-lg pointer-events-auto ${className}`}
    >
      <ListMusic className="w-3.5 h-3.5 text-white/80 shrink-0" />
      <span className="truncate max-w-[120px]">{activeLabel}</span>
      {settings.leftPanelMode === 'queue' && totalCount > 0 && (
        <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-mono-tabular text-white/90 leading-none">
          {totalCount}
        </span>
      )}
    </button>
  );
}

const MODE_TABS: { id: LeftPanelMode; labelKey: TranslationKey }[] = [
  { id: 'album', labelKey: 'common.album' },
  { id: 'artist', labelKey: 'common.artist' },
  { id: 'playlist', labelKey: 'queue.tabPlaylists' },
  { id: 'queue', labelKey: 'nav.queue' },
];

type QueueRowKind = 'manual' | 'context' | 'track' | 'remote';

interface ContextMenuTarget {
  key: string;
  kind: QueueRowKind;
  track: Track;
  anchorEl: HTMLElement;
  manualItem?: ManualQueueItem;
  manualIndex?: number;
  contextQueueIdx?: number;
  isFirstMovableContext?: boolean;
  isLastMovableContext?: boolean;
  onPlayNow?: () => void;
}

function isQueueTrackUnavailable(track: Track): boolean {
  return (
    track.isPlayable === false ||
    (track.sourceType === 'local' && !track.audioUrl && !track.videoUrl)
  );
}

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

export function QueuePanel({
  embedded = false,
  compactOverlay = false,
}: QueuePanelProps) {
  const {
    manualQueue,
    activeManualUid,
    queue,
    queueIndex,
    queueContextLabel,
    spotifyRemoteQueue,
    getTrackById,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrack,
    playTrackList,
    playQueueIndex,
    playManualQueueItem,
    togglePlay,
    nextTrack,
    playNext,
    addToQueue,
    removeManualQueueItem,
    moveManualQueueItem,
    clearManualQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    enqueueOnSpotifyDevice,
    addTrackToPlaylist,
    refreshHomeFeed,
    showQueueNotice,
    homeFeed,
    playlists,
    lastPlaylistContext,
    setLastPlaylistContext,
    recordPlaylistPlay,
    getPlaylistSortPreference,
    setPlaylistSortPreference,
    playbackOwnership,
    takeOverPlaybackHere,
    openShareTrack,
    carouselEntries,
    carouselIndex,
    spotifyStatus,
    isQueueOpen,
    setIsQueueOpen,
    isCompactQueueOpen,
    setIsCompactQueueOpen,
    responsiveProfile,
    repeatQueue,
    toggleRepeatQueue,
    navigateTo,
    settings,
    updateSettings,
    setMenuInteracting,
    isMobileViewport,
    isMobileNowPlayingOpen,
    isEditingLayout,
    getModuleGeometry,
    effectiveLayoutPreset,
  } = useVybe();
  const { t } = useTranslation();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const pointerInsideRef = useRef(false);

  // Manual queue drag & drop state
  const [dragManualIdx, setDragManualIdx] = useState<number | null>(null);
  const [dragOverManualIdx, setDragOverManualIdx] = useState<number | null>(
    null
  );

  // Unified Portal Context Menu state
  const menuId = `queue-panel-menu-${useId()}`;
  const [menuTarget, setMenuTarget] = useState<ContextMenuTarget | null>(null);
  const [playlistSubOpen, setPlaylistSubOpen] = useState(false);
  const [addedPlaylistId, setAddedPlaylistId] = useState<string | null>(null);
  const [busySpotifyPlId, setBusySpotifyPlId] = useState<string | null>(null);
  const [playlistSubError, setPlaylistSubError] = useState<string | null>(null);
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
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState('');

  const activeMode: LeftPanelMode = settings.leftPanelMode;
  const collapsed = embedded && !compactOverlay && settings.leftPanelCollapsed;
  const queuePanelVisible = compactOverlay ? isCompactQueueOpen : isQueueOpen;

  const closeContextMenu = useCallback(() => {
    setMenuTarget(null);
    setPlaylistSubOpen(false);
    setAddedPlaylistId(null);
    setBusySpotifyPlId(null);
    setPlaylistSubError(null);
  }, []);

  useEffect(() => {
    setMenuInteracting(Boolean(menuTarget));
    if (stageRef.current) {
      if (menuTarget || pointerInsideRef.current) {
        stageRef.current.setAttribute('data-queue-interacting', 'true');
      } else {
        stageRef.current.removeAttribute('data-queue-interacting');
      }
    }
    return () => setMenuInteracting(false);
  }, [menuTarget, setMenuInteracting]);

  useMenuCoordination(menuId, Boolean(menuTarget), closeContextMenu);
  usePortalDismissal({
    open: Boolean(menuTarget),
    anchorEl: menuTarget?.anchorEl ?? null,
    menuRef: contextMenuRef,
    onDismiss: closeContextMenu,
  });

  const menuCoords = useViewportPortalPosition({
    open: Boolean(menuTarget),
    anchorEl: menuTarget?.anchorEl ?? null,
    menuRef: contextMenuRef,
    preferredWidth: 232,
    estimatedHeight: 320,
    align: 'right',
    recalcKey: `${menuTarget?.key ?? ''}-${playlistSubOpen}-${playlists.length}-${homeFeed?.playlists?.length ?? 0}-${playlistSubError ?? ''}`,
  });

  // Close menu cleanly if panel collapses or closes
  useEffect(() => {
    if (!queuePanelVisible || collapsed) {
      closeContextMenu();
    }
  }, [queuePanelVisible, collapsed, closeContextMenu]);

  // Restore scroll position seamlessly across resize transitions (embedded <-> overlay)
  useLayoutEffect(() => {
    if (!queuePanelVisible || collapsed) return;
    const el = scrollBodyRef.current;
    if (!el) return;
    const saved = savedScrollTopByMode.get(activeMode) ?? 0;
    if (saved > 0) {
      el.scrollTop = saved;
    }
  }, [queuePanelVisible, collapsed, activeMode, compactOverlay]);

  const activeCarouselEntry = carouselEntries[carouselIndex] || null;

  const targetAlbumId = useMemo(() => {
    if (currentTrack?.albumId?.startsWith('sp-alb-')) {
      return currentTrack.albumId;
    }
    if (activeCarouselEntry?.spotifyAlbum?.id?.startsWith('sp-alb-')) {
      return activeCarouselEntry.spotifyAlbum.id;
    }
    if (activeCarouselEntry?.track?.albumId?.startsWith('sp-alb-')) {
      return activeCarouselEntry.track.albumId;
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
      !queuePanelVisible ||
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
    queuePanelVisible,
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
      !queuePanelVisible ||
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
    queuePanelVisible,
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

  const activePlaylistSortPref = useMemo<PlaylistSortPreference>(
    () =>
      resolvedPlaylistCtx
        ? getPlaylistSortPreference(resolvedPlaylistCtx.id)
        : { field: 'custom', direction: 'asc' },
    [resolvedPlaylistCtx, getPlaylistSortPreference]
  );

  useEffect(() => {
    setPlaylistSearchQuery('');
  }, [resolvedPlaylistCtx?.id]);

  // Fetch Spotify Playlist Tracks when Playlist tab is active on a Spotify playlist
  useEffect(() => {
    if (
      !queuePanelVisible ||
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
    queuePanelVisible,
    collapsed,
    activeMode,
    resolvedPlaylistCtx,
    spotifyStatus?.authenticated,
    spPlaylistCache,
    registerTracks,
  ]);

  useEffect(() => {
    if (!compactOverlay || !isCompactQueueOpen || typeof window === 'undefined') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !menuTarget) {
        setIsCompactQueueOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compactOverlay, isCompactQueueOpen, menuTarget, setIsCompactQueueOpen]);

  // Resolve deterministic current slot inside playback context queue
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

  // User's manually queued tracks (always distinct from context tracks)
  const manualEntries = useMemo(() => {
    const out: Array<{
      item: ManualQueueItem;
      manualIdx: number;
      track: Track;
    }> = [];
    for (let i = 0; i < manualQueue.length; i++) {
      const item = manualQueue[i];
      const tr = getTrackById(item.trackId);
      if (tr) {
        out.push({ item, manualIdx: i, track: tr });
      }
    }
    return out;
  }, [manualQueue, getTrackById]);

  const localManualCount = useMemo(
    () => manualEntries.filter((e) => !e.item.syncedRemote).length,
    [manualEntries]
  );

  // Upcoming tracks in the current playback context (after active slot)
  const upcomingEntries = useMemo(() => {
    const startAt = activeQueueIdx >= 0 ? activeQueueIdx + 1 : 0;
    const out: Array<{ track: Track; queueIdx: number }> = [];
    for (let i = startAt; i < queue.length; i++) {
      const tr = getTrackById(queue[i]);
      if (tr) out.push({ track: tr, queueIdx: i });
    }
    return out;
  }, [queue, activeQueueIdx, getTrackById]);

  // Selector options for PlaylistSelector
  const personalSelectorItems = useMemo<PlaylistSelectorItem[]>(
    () =>
      playlists.map((pl) => {
        const artworks = pl.trackIds
          .slice(0, 4)
          .map((id) => getTrackById(id)?.artwork || '')
          .filter(Boolean);
        return {
          kind: 'local',
          id: pl.id,
          title: pl.name,
          subtitle: 'VYBE',
          trackCount: pl.trackIds.length,
          localCustomArtwork: pl.customArtwork,
          localTrackArtworks: artworks,
        };
      }),
    [playlists, getTrackById]
  );

  const spotifySelectorItems = useMemo<PlaylistSelectorItem[]>(
    () =>
      (homeFeed?.playlists || []).map((pl) => ({
        kind: 'spotify',
        id: pl.id,
        title: pl.title,
        subtitle: pl.ownerName || 'Spotify',
        trackCount: pl.trackCount,
        artwork: pl.artwork,
      })),
    [homeFeed?.playlists]
  );

  const totalUpcomingCount = manualEntries.length + upcomingEntries.length;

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

  if (!queuePanelVisible) {
    return null;
  }

  const starterTracks =
    homeFeed?.recentlyPlayed && homeFeed.recentlyPlayed.length > 0
      ? homeFeed.recentlyPlayed
      : homeFeed?.topTracks ?? [];

  const handleSetMode = (mode: LeftPanelMode) => {
    closeContextMenu();
    updateSettings({ leftPanelMode: mode, leftPanelCollapsed: false });
  };

  const handleToggleCollapse = () => {
    closeContextMenu();
    updateSettings({ leftPanelCollapsed: !settings.leftPanelCollapsed });
  };

  const openTrackMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    target: Omit<ContextMenuTarget, 'anchorEl'>
  ) => {
    e.stopPropagation();
    const anchorEl = e.currentTarget;
    if (menuTarget?.key === target.key) {
      closeContextMenu();
      return;
    }
    setPlaylistSubOpen(false);
    setAddedPlaylistId(null);
    setPlaylistSubError(null);
    setMenuTarget({ ...target, anchorEl });
  };

  const handleSendToSpotifyQueue = async (track: Track) => {
    closeContextMenu();
    const ok = await enqueueOnSpotifyDevice(track);
    showQueueNotice(
      ok ? 'success' : 'error',
      ok ? t('queue.sentToSpotify') : t('queue.failedSpotifyEnqueue')
    );
  };

  const headerSubtitle = (() => {
    if (activeMode === 'album') {
      return albumData?.title || currentTrack?.albumTitle || t('nav.spotifyHome');
    }
    if (activeMode === 'artist') {
      return (
        artistData?.name ||
        targetArtistRef.name ||
        currentTrack?.artistName ||
        t('nav.spotifyHome')
      );
    }
    if (activeMode === 'playlist') {
      return (
        activeLocalPlaylist?.name ||
        activeSpotifyPlaylist?.title ||
        resolvedPlaylistCtx?.title ||
        t('queue.selectPlaylist')
      );
    }
    return currentTrack
      ? t('queue.subtitleUpNext', { count: totalUpcomingCount })
      : t('queue.subtitleCount', { count: totalUpcomingCount });
  })();

  // Collapsed slim header card
  if (collapsed) {
    return (
      <aside
        aria-label={t('queue.expand')}
        className="w-full h-full pointer-events-none flex items-start"
      >
        <div className="w-full h-11 rounded-2xl vybe-glass-curved-panel px-3 flex items-center justify-between gap-2 pointer-events-auto [text-shadow:0_1px_6px_rgba(0,0,0,0.85)]">
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span className="text-xs font-medium text-white truncate tabular-nums">
              {activeMode === 'queue'
                ? `${t('nav.queue')} (${totalUpcomingCount})`
                : activeMode === 'album'
                  ? t('common.album')
                  : activeMode === 'artist'
                    ? t('common.artist')
                    : t('queue.tabPlaylists')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleCollapse}
            title={t('queue.expand')}
            aria-label={t('queue.expand')}
            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/15 transition-colors shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    );
  }

  const editableSpotifyPlaylists =
    spotifyStatus?.authenticated && spotifyStatus?.canModifyPlaylists
      ? (homeFeed?.playlists || []).filter((pl) => pl.canEdit)
      : [];

  const menuTrackUri = menuTarget
    ? menuTarget.track.spotifyUri ||
      (menuTarget.track.spotifyId
        ? `spotify:track:${menuTarget.track.spotifyId}`
        : menuTarget.track.id.startsWith('sp-trk-')
          ? `spotify:track:${menuTarget.track.id.replace(/^sp-trk-/, '')}`
          : '')
    : '';

  const minMovableContextIdx = activeQueueIdx >= 0 ? activeQueueIdx + 1 : 0;

  const queueGeom = embedded && !compactOverlay ? getModuleGeometry('queue') : null;
  const dockSide: 'left' | 'right' =
    settings.visualMode === 'canvas-lyrics'
      ? 'left'
      : queueGeom && queueGeom.xPct > 55
        ? 'right'
        : 'left';
  const isMultiPanelDocked =
    embedded &&
    !compactOverlay &&
    (effectiveLayoutPreset === 'floating-studio' ||
      effectiveLayoutPreset === 'music-hub');
  const isFloatingStudioDocked =
    embedded && !compactOverlay && effectiveLayoutPreset === 'floating-studio';
  const hideInlineNowPlayingCard =
    isFloatingStudioDocked && getModuleGeometry('nowPlaying').visible !== false;
  const useDesktop3DStage =
    !isMobileViewport &&
    !compactOverlay &&
    embedded &&
    !isMultiPanelDocked &&
    responsiveProfile.width >= 1200;

  const panelCard = (
    <div
      ref={stageRef}
      data-testid={useDesktop3DStage ? 'queue-3d-stage' : undefined}
      data-editing-layout={isEditingLayout ? 'true' : undefined}
      data-menu-open={menuTarget ? 'true' : undefined}
      onPointerEnter={() => {
        pointerInsideRef.current = true;
        stageRef.current?.setAttribute('data-queue-interacting', 'true');
      }}
      onPointerLeave={() => {
        pointerInsideRef.current = false;
        if (!menuTarget) {
          stageRef.current?.removeAttribute('data-queue-interacting');
        }
      }}
      className={
        useDesktop3DStage
          ? 'vybe-queue-3d-stage w-full h-full pointer-events-auto'
          : 'w-full h-full pointer-events-auto'
      }
    >
      <aside
        data-testid="queue-panel"
        aria-label={t('queue.title')}
        className={`@container relative w-full h-full flex flex-col rounded-3xl overflow-hidden pointer-events-auto min-w-0 [text-shadow:0_1px_6px_rgba(0,0,0,0.82),0_1px_2px_rgba(0,0,0,0.9)] ${
          compactOverlay
            ? 'vybe-liquid-glass shadow-2xl border border-white/16'
            : isMultiPanelDocked
              ? 'vybe-glass-floating'
              : 'vybe-glass-curved-panel'
        } ${
          useDesktop3DStage
            ? `vybe-queue-3d-card ${
                dockSide === 'right'
                  ? 'vybe-queue-3d-card--right'
                  : 'vybe-queue-3d-card--left'
              }`
            : ''
        } ${
          embedded && !compactOverlay
            ? ''
            : isMobileViewport
              ? 'max-h-full shadow-2xl border border-white/15 bg-[#090b10]/58'
              : compactOverlay
                ? 'max-h-full'
                : 'max-h-[68vh] sm:max-h-[60vh]'
        }`}
      >
        {/* Subtle Glass Reflection & Adaptive Edge Rim (pointer-events-none, compositor-only opacity/transform) */}
        <div
          aria-hidden="true"
          className="vybe-queue-glass-sheen absolute inset-0 rounded-[inherit] pointer-events-none z-[1]"
        />
        <div
          aria-hidden="true"
          className="vybe-queue-glass-rim absolute inset-0 rounded-[inherit] pointer-events-none z-[1]"
        />

        {/* Clean Header */}
        <div className="relative z-[2] px-3.5 pt-3 sm:pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/[0.07] shrink-0 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm sm:text-xs font-semibold text-white tracking-wide truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
              {activeMode === 'album'
                ? t('common.album')
                : activeMode === 'artist'
                  ? t('common.artist')
                  : activeMode === 'playlist'
                    ? t('queue.tabPlaylists')
                    : t('queue.title')}
            </h2>
            <p className="text-[11px] text-zinc-200/80 truncate tabular-nums">
              {headerSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                closeContextMenu();
                if (isMobileViewport) setIsQueueOpen(false);
                if (compactOverlay) setIsCompactQueueOpen(false);
                navigateTo('search');
              }}
              title={t('player.searchSpotifyCta')}
              aria-label={t('player.searchSpotifyCta')}
              className="text-zinc-200/85 hover:text-white w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg hover:bg-white/12 transition-colors"
            >
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
            {embedded && !compactOverlay ? (
              <button
                type="button"
                onClick={handleToggleCollapse}
                title={t('queue.collapse')}
                aria-label={t('queue.collapse')}
                className="text-zinc-200/85 hover:text-white w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg hover:bg-white/12 transition-colors"
              >
                <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  closeContextMenu();
                  if (compactOverlay) {
                    setIsCompactQueueOpen(false);
                  } else {
                    setIsQueueOpen(false);
                  }
                }}
                title={t('common.close')}
                aria-label={t('common.close')}
                data-testid="queue-overlay-close-btn"
                className="text-zinc-200/85 hover:text-white w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg hover:bg-white/12 transition-colors"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4-Section Navigation Bar */}
        <div className="relative z-[2] px-2.5 pt-2 pb-1.5 shrink-0">
          <div
            role="tablist"
            aria-label={t('queue.title')}
            className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-black/18 border border-white/[0.10]"
          >
            {MODE_TABS.map((tab) => {
              const selected = activeMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSetMode(tab.id)}
                  className={`min-h-[38px] sm:min-h-0 py-1.5 px-1 rounded-lg text-[11px] sm:text-[10px] font-medium transition-[background-color,color,box-shadow,border-color,opacity] duration-300 truncate min-w-0 ${
                    selected
                      ? 'text-white shadow-sm'
                      : 'text-zinc-200/85 hover:text-white hover:bg-white/[0.06]'
                  }`}
                  style={
                    selected
                      ? {
                          background:
                            'linear-gradient(135deg, rgba(var(--vybe-primary), 0.42) 0%, rgba(var(--vybe-secondary), 0.34) 100%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 0 0 1px rgba(var(--music-accent-rgb), 0.42), 0 4px 12px -4px rgba(var(--vybe-glow), 0.34)',
                          color: '#FFFFFF',
                          textShadow: '0 1px 3px rgba(0, 0, 0, 0.55)',
                        }
                      : undefined
                  }
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Panel Body */}
        <div
          ref={scrollBodyRef}
          onScroll={(e) => {
            savedScrollTopByMode.set(activeMode, e.currentTarget.scrollTop);
          }}
          className="relative z-[2] flex-1 min-h-0 overflow-y-auto overflow-x-hidden vybe-scroll px-2 pb-2.5 pt-1 space-y-2.5"
        >
        {/* ======================== TAB: QUEUE ======================== */}
        {activeMode === 'queue' && (
          <>
            {playbackOwnership.hasOtherActiveOwner &&
              playbackOwnership.ownerDeviceLabel && (
                <div className="rounded-2xl bg-sky-500/12 border border-sky-400/25 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-100 truncate">
                      {t(
                        playbackOwnership.remoteIsPlaying
                          ? 'sync.playingElsewhere'
                          : 'sync.pausedElsewhere',
                        {
                          device: playbackOwnership.ownerDeviceLabel,
                        }
                      )}
                    </p>
                    <p className="text-[10px] text-sky-200/75 truncate">
                      {t('sync.otherDevicePlayingNotice', {
                        device: playbackOwnership.ownerDeviceLabel,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void takeOverPlaybackHere()}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 text-[11px] font-semibold text-white shrink-0 transition-colors"
                  >
                    {t('sync.takeOverHere')}
                  </button>
                </div>
              )}

            {/* Now Playing Card (hidden in Floating Studio when NowPlayingCard is stacked above QueuePanel) */}
            {currentTrack && !hideInlineNowPlayingCard && (() => {
              const currentUnavailable = isQueueTrackUnavailable(currentTrack);
              const unavailableTooltip =
                currentTrack.sourceType === 'local'
                  ? t('queue.localReattachHint')
                  : t('playback.errTrackUnplayable', { title: currentTrack.title });
              return (
                <div className="space-y-1">
                  <p className="px-1.5 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {t('queue.nowPlaying')}
                  </p>
                  <div
                    onClick={togglePlay}
                    className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-2xl cursor-pointer ring-1 transition-all min-w-0 ${
                      currentUnavailable ? 'ring-amber-400/35' : 'ring-white/15'
                    }`}
                    style={{
                      background:
                        'linear-gradient(135deg, rgba(var(--vybe-primary), 0.22) 0%, rgba(var(--vybe-secondary), 0.16) 100%)',
                    }}
                  >
                    <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
                      <ArtworkImage
                        src={currentTrack.artwork}
                        alt={currentTrack.title}
                        className={`w-full h-full object-cover ${currentUnavailable ? 'opacity-65' : ''}`}
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                        {currentUnavailable ? (
                          <AlertCircle className="w-4 h-4 text-amber-300" />
                        ) : isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white fill-white" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {currentTrack.title}
                        </p>
                        {currentUnavailable && (
                          <span
                            title={unavailableTooltip}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/35 text-[9px] font-semibold text-amber-200 shrink-0"
                          >
                            {t('queue.unavailableBadge')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-200/80 truncate">
                        {currentUnavailable ? unavailableTooltip : formatArtistNames(currentTrack)}
                      </p>
                    </div>
                    {currentUnavailable && totalUpcomingCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          nextTrack();
                        }}
                        title={t('queue.skipToNext')}
                        aria-label={t('queue.skipToNext')}
                        className="p-1.5 rounded-lg text-amber-200 hover:text-white hover:bg-white/15 transition-colors shrink-0"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) =>
                        openTrackMenu(e, {
                          key: `now-${currentTrack.id}`,
                          kind: 'track',
                          track: currentTrack,
                          onPlayNow: togglePlay,
                        })
                      }
                      aria-label={`${t('queue.itemActions')}: ${currentTrack.title}`}
                      className="p-1.5 rounded-lg text-zinc-200/85 hover:text-white hover:bg-white/15 transition-colors shrink-0"
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Section 1: Manually Queued Tracks (Never Auto-Polluted) */}
            <div className="space-y-1">
              <div className="px-1.5 pt-0.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-300 truncate tabular-nums">
                  {t('queue.manualSection')} ({manualEntries.length})
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleRepeatQueue}
                    aria-pressed={repeatQueue}
                    aria-label={t('queue.repeatQueue')}
                    title={
                      repeatQueue
                        ? `${t('queue.repeatQueue')} · ${t('common.active')}`
                        : t('queue.repeatQueue')
                    }
                    data-testid="queue-repeat-toggle"
                    className={`inline-flex items-center justify-center p-1.5 sm:p-1 rounded-lg transition-[background-color,color,box-shadow,transform] duration-200 active:scale-95 ${
                      repeatQueue
                        ? 'shadow-sm'
                        : 'text-zinc-400 hover:text-white hover:bg-white/12'
                    }`}
                    style={
                      repeatQueue
                        ? {
                            background:
                              'rgba(var(--music-accent-rgb), 0.18)',
                            boxShadow:
                              'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.44)',
                            color: 'var(--music-accent)',
                          }
                        : undefined
                    }
                  >
                    <Repeat className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                  {manualEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={clearManualQueue}
                      title={t('queue.clearManual')}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 hover:text-rose-300 transition-colors shrink-0"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                      <span>
                        {localManualCount > 0
                          ? t('queue.clearManual')
                          : t('queue.clearUpcoming')}
                      </span>
                    </button>
                  )}
                </div>
              </div>

                {manualEntries.length === 0 && totalUpcomingCount === 0 ? (
                  <div className="py-6 flex flex-col items-center justify-center text-center px-3 text-zinc-300 text-xs space-y-2.5">
                    <p className="text-zinc-300/85 font-medium">
                      {t('queue.emptyTitle')}
                    </p>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      {t('queue.addHint')}
                    </p>
                    {starterTracks.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => playTrackList(starterTracks, 0)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('home.recentlyPlayed')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigateTo('search')}
                        className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
                      >
                        {t('player.searchSpotifyCta')}
                      </button>
                    )}
                  </div>
                ) : manualEntries.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-zinc-400/85">
                    {t('queue.noManualQueued')}
                  </p>
                ) : (
                  manualEntries.map(({ item, manualIdx, track }) => {
                    const isRemote = Boolean(item.syncedRemote);
                    const isUnavailable = isQueueTrackUnavailable(track);
                    const unavailableTitle =
                      track.sourceType === 'local'
                        ? t('queue.localReattachHint')
                        : t('playback.errTrackUnplayable', { title: track.title });
                    const isDragging = dragManualIdx === manualIdx;
                    const isDragOver =
                      dragOverManualIdx === manualIdx &&
                      dragManualIdx !== manualIdx;
                    const menuKey = `manual-${item.uid}`;
                    const menuOpen = menuTarget?.key === menuKey;
                    const isLoopActive =
                      repeatQueue && activeManualUid === item.uid;

                    return (
                      <div
                        key={item.uid}
                        draggable={!isRemote}
                        onDragStart={(e) => {
                          if (isRemote) return;
                          setDragManualIdx(manualIdx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', item.uid);
                        }}
                        onDragOver={(e) => {
                          if (isRemote || dragManualIdx === null) return;
                          e.preventDefault();
                          if (dragOverManualIdx !== manualIdx) {
                            setDragOverManualIdx(manualIdx);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (
                            !isRemote &&
                            dragManualIdx !== null &&
                            dragManualIdx !== manualIdx
                          ) {
                            moveManualQueueItem(dragManualIdx, manualIdx);
                          }
                          setDragManualIdx(null);
                          setDragOverManualIdx(null);
                        }}
                        onDragEnd={() => {
                          setDragManualIdx(null);
                          setDragOverManualIdx(null);
                        }}
                        onClick={() =>
                          isLoopActive && currentTrack?.id === track.id
                            ? togglePlay()
                            : playManualQueueItem(item.uid)
                        }
                        style={
                          isLoopActive
                            ? {
                                background:
                                  'linear-gradient(135deg, rgba(var(--vybe-primary), 0.24) 0%, rgba(var(--music-accent-rgb), 0.14) 100%)',
                                boxShadow:
                                  'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.36)',
                              }
                            : undefined
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-all min-w-0 ${
                          isUnavailable ? 'opacity-75' : ''
                        } ${
                          isDragging
                            ? 'opacity-45 bg-white/10'
                            : isDragOver
                              ? 'bg-white/15 ring-1 ring-white/40'
                              : isLoopActive
                                ? ''
                                : menuOpen
                                  ? 'bg-white/12 ring-1 ring-white/20'
                                  : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        {isRemote ? (
                          <span
                            title={t('queue.spotifyRemoteReadOnly')}
                            className="text-emerald-400 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Radio className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span
                            title={t('queue.dragToReorder')}
                            className="hidden @[220px]:inline-flex text-zinc-500 group-hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}

                        <div className="relative w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-zinc-900/80">
                          <ArtworkImage
                            src={track.artwork}
                            alt={track.title}
                            className={`w-full h-full object-cover ${isUnavailable ? 'opacity-65' : ''}`}
                          />
                          <div
                            className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                              isUnavailable
                                ? 'opacity-100'
                                : isLoopActive
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            {isUnavailable ? (
                              <AlertCircle className="w-3.5 h-3.5 text-amber-300" />
                            ) : isLoopActive && isPlaying ? (
                              <Pause className="w-3 h-3 text-white fill-white" />
                            ) : (
                              <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                            )}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className="text-xs font-medium text-white truncate"
                              style={
                                isLoopActive
                                  ? { color: 'var(--music-accent)' }
                                  : undefined
                              }
                            >
                              {track.title}
                            </p>
                            {isUnavailable && (
                              <span
                                title={unavailableTitle}
                                className="inline-flex items-center px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/30 text-[9px] font-medium text-amber-200 shrink-0"
                              >
                                {t('queue.unavailableBadge')}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-200/75 truncate">
                            {formatArtistNames(track)}
                          </p>
                        </div>

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) =>
                              openTrackMenu(e, {
                                key: menuKey,
                                kind: 'manual',
                                track,
                                manualItem: item,
                                manualIndex: manualIdx,
                                onPlayNow: () => playManualQueueItem(item.uid),
                              })
                            }
                            aria-label={`${t('queue.itemActions')}: ${track.title}`}
                            aria-expanded={menuOpen}
                            className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                              menuOpen
                                ? 'bg-white/18 text-white'
                                : 'text-zinc-400 hover:text-white hover:bg-white/15'
                            }`}
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
            </div>

            {/* Section 2: Up Next Context Queue (Album / Playlist / Search) */}
            {upcomingEntries.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-white/[0.08]">
                <div className="px-1.5 pt-0.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 truncate tabular-nums">
                    {queueContextLabel
                      ? t('queue.upNextContext', { source: queueContextLabel })
                      : t('queue.upNext')}{' '}
                    ({upcomingEntries.length})
                  </span>
                  <button
                    type="button"
                    onClick={clearUpcomingQueue}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 hover:text-rose-300 transition-colors shrink-0"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                    <span>{t('queue.clearUpcoming')}</span>
                  </button>
                </div>

                {upcomingEntries.map(({ track, queueIdx }, offsetIdx) => {
                  const menuKey = `ctx-${track.id}-${queueIdx}`;
                  const menuOpen = menuTarget?.key === menuKey;
                  const isFirst = queueIdx <= minMovableContextIdx;
                  const isLast = offsetIdx === upcomingEntries.length - 1;
                  const isUnavailable = isQueueTrackUnavailable(track);
                  const unavailableTitle =
                    track.sourceType === 'local'
                      ? t('queue.localReattachHint')
                      : t('playback.errTrackUnplayable', { title: track.title });

                  return (
                    <div
                      key={`${track.id}-${queueIdx}`}
                      onClick={() => playQueueIndex(queueIdx)}
                      className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors min-w-0 ${
                        isUnavailable ? 'opacity-75' : ''
                      } ${
                        menuOpen
                          ? 'bg-white/12 ring-1 ring-white/20'
                          : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="relative w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-zinc-900/80">
                        <ArtworkImage
                          src={track.artwork}
                          alt={track.title}
                          className={`w-full h-full object-cover ${isUnavailable ? 'opacity-65' : ''}`}
                        />
                        <div
                          className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                            isUnavailable
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {isUnavailable ? (
                            <AlertCircle className="w-3.5 h-3.5 text-amber-300" />
                          ) : (
                            <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                          )}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-medium text-white/95 truncate">
                            {track.title}
                          </p>
                          {isUnavailable && (
                            <span
                              title={unavailableTitle}
                              className="inline-flex items-center px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/30 text-[9px] font-medium text-amber-200 shrink-0"
                            >
                              {t('queue.unavailableBadge')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-200/75 truncate">
                          {formatArtistNames(track)}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            openTrackMenu(e, {
                              key: menuKey,
                              kind: 'context',
                              track,
                              contextQueueIdx: queueIdx,
                              isFirstMovableContext: isFirst,
                              isLastMovableContext: isLast,
                              onPlayNow: () => playQueueIndex(queueIdx),
                            })
                          }
                          aria-label={`${t('queue.itemActions')}: ${track.title}`}
                          aria-expanded={menuOpen}
                          className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                            menuOpen
                              ? 'bg-white/18 text-white'
                              : 'text-zinc-400 hover:text-white hover:bg-white/15'
                          }`}
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Section 3: Read-only Spotify Device Queue (when Connect remote queue is active) */}
            {spotifyRemoteQueue.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-white/[0.08]">
                <div className="px-1.5 pt-0.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/90 flex items-center gap-1 truncate tabular-nums">
                    <Radio className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {t('queue.spotifyRemoteSection')} (
                      {spotifyRemoteQueue.length})
                    </span>
                  </span>
                </div>
                <p className="px-1.5 text-[10px] text-zinc-400 leading-snug">
                  {t('queue.spotifyRemoteReadOnly')}
                </p>

                {spotifyRemoteQueue.slice(0, 12).map((tr, idx) => {
                  const menuKey = `remote-${tr.id}-${idx}`;
                  const menuOpen = menuTarget?.key === menuKey;
                  return (
                    <div
                      key={`${tr.id}-remote-${idx}`}
                      onClick={() => playTrack(tr.id, undefined, tr)}
                      className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors min-w-0 ${
                        menuOpen
                          ? 'bg-white/12 ring-1 ring-white/20'
                          : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <ArtworkImage
                        src={tr.artwork}
                        alt={tr.title}
                        className="w-8 h-8 rounded-lg object-cover shrink-0 bg-zinc-900/80"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-white/95 truncate">
                          {tr.title}
                        </p>
                        <p className="text-[11px] text-zinc-200/75 truncate">
                          {formatArtistNames(tr)}
                        </p>
                      </div>
                      <div
                        className="shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            openTrackMenu(e, {
                              key: menuKey,
                              kind: 'remote',
                              track: tr,
                              onPlayNow: () => playTrack(tr.id, undefined, tr),
                            })
                          }
                          aria-label={`${t('queue.itemActions')}: ${tr.title}`}
                          aria-expanded={menuOpen}
                          className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/15 transition-colors"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ======================== TAB: ALBUM TRACKS ======================== */}
        {activeMode === 'album' && (
          <div className="space-y-2 pt-0.5">
            {!spotifyStatus?.authenticated ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('home.connectCardBody')}
              </p>
            ) : !targetAlbumId ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('player.selectTrackHint')}
              </p>
            ) : albumLoadingId === targetAlbumId && !albumData ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('album.loading')}</span>
              </div>
            ) : albumData ? (
              <>
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10 min-w-0">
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
                    <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                      {albumData.artistName} ·{' '}
                      {t('album.tracksCount', {
                        count: albumData.tracks.length,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      playTrackList(
                        albumData.tracks,
                        0,
                        false,
                        albumData.title
                      )
                    }
                    aria-label={`${t('common.play')} ${albumData.title}`}
                    className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                  </button>
                </div>

                <div className="space-y-0.5">
                  {albumData.tracks.map((tr, idx) => {
                    const isActive = currentTrack?.id === tr.id;
                    const menuKey = `album-${tr.id}-${idx}`;
                    const menuOpen = menuTarget?.key === menuKey;
                    return (
                      <div
                        key={menuKey}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrackList(
                                albumData.tracks,
                                idx,
                                false,
                                albumData.title
                              )
                        }
                        style={
                          isActive
                            ? {
                                background:
                                  'rgba(var(--music-accent-rgb), 0.14)',
                                boxShadow:
                                  'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.30)',
                              }
                            : undefined
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors touch-manipulation min-w-0 ${
                          isActive
                            ? ''
                            : menuOpen
                              ? 'bg-white/10'
                              : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <span
                          className="w-5 text-center text-[11px] font-mono-tabular text-zinc-400 shrink-0"
                          style={
                            isActive
                              ? { color: 'var(--music-accent)' }
                              : undefined
                          }
                        >
                          {isActive && isPlaying ? (
                            <Pause className="w-3 h-3 mx-auto" />
                          ) : (
                            tr.trackNumber || idx + 1
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs font-medium text-white truncate"
                            style={
                              isActive
                                ? { color: 'var(--music-accent)' }
                                : undefined
                            }
                          >
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate tabular-nums">
                            {formatTime(tr.duration)}
                          </p>
                        </div>
                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) =>
                              openTrackMenu(e, {
                                key: menuKey,
                                kind: 'track',
                                track: tr,
                                onPlayNow: () =>
                                  playTrackList(
                                    albumData.tracks,
                                    idx,
                                    false,
                                    albumData.title
                                  ),
                              })
                            }
                            aria-label={`${t('queue.itemActions')}: ${tr.title}`}
                            aria-expanded={menuOpen}
                            className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                              menuOpen
                                ? 'bg-white/18 text-white'
                                : 'text-zinc-400 hover:text-white hover:bg-white/15'
                            }`}
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('album.error')}
              </p>
            )}
          </div>
        )}

        {/* ======================== TAB: ARTIST TRACKS ======================== */}
        {activeMode === 'artist' && (
          <div className="space-y-2 pt-0.5">
            {!spotifyStatus?.authenticated ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('home.connectCardBody')}
              </p>
            ) : !targetArtistKey ? (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('hub.noArtistSelected')}
              </p>
            ) : artistLoadingKey === targetArtistKey && !artistData ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('artist.loading')}</span>
              </div>
            ) : artistData ? (
              <>
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10 min-w-0">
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
                    <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                      {t('artist.popularTracks')} ·{' '}
                      {t('common.songsCount', {
                        count: artistData.popularTracks.length,
                      })}
                    </p>
                  </div>
                  {artistData.popularTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        playTrackList(
                          artistData.popularTracks,
                          0,
                          false,
                          artistData.name
                        )
                      }
                      aria-label={`${t('common.play')} ${artistData.name}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-0.5">
                  {artistData.popularTracks.map((tr, idx) => {
                    const isActive = currentTrack?.id === tr.id;
                    const menuKey = `artist-${tr.id}-${idx}`;
                    const menuOpen = menuTarget?.key === menuKey;
                    return (
                      <div
                        key={menuKey}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrackList(
                                artistData.popularTracks,
                                idx,
                                false,
                                artistData.name
                              )
                        }
                        style={
                          isActive
                            ? {
                                background:
                                  'rgba(var(--music-accent-rgb), 0.14)',
                                boxShadow:
                                  'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.30)',
                              }
                            : undefined
                        }
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors touch-manipulation min-w-0 ${
                          isActive
                            ? ''
                            : menuOpen
                              ? 'bg-white/10'
                              : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <ArtworkImage
                          src={tr.artwork}
                          alt={tr.title}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs font-medium text-white truncate"
                            style={
                              isActive
                                ? { color: 'var(--music-accent)' }
                                : undefined
                            }
                          >
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {tr.albumTitle}
                          </p>
                        </div>
                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) =>
                              openTrackMenu(e, {
                                key: menuKey,
                                kind: 'track',
                                track: tr,
                                onPlayNow: () =>
                                  playTrackList(
                                    artistData.popularTracks,
                                    idx,
                                    false,
                                    artistData.name
                                  ),
                              })
                            }
                            aria-label={`${t('queue.itemActions')}: ${tr.title}`}
                            aria-expanded={menuOpen}
                            className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                              menuOpen
                                ? 'bg-white/18 text-white'
                                : 'text-zinc-400 hover:text-white hover:bg-white/15'
                            }`}
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(artistData.albums.length > 0 ||
                  artistData.singlesAndEps.length > 0) && (
                  <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                    <div className="px-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                        {t('artist.discography')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          navigateTo('artist', {
                            artistId: artistData.id,
                            artistName: artistData.name,
                          })
                        }
                        className="text-[10px] font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
                      >
                        {t('queue.openArtist')}
                      </button>
                    </div>
                    <div className="space-y-0.5">
                      {[...artistData.albums, ...artistData.singlesAndEps]
                        .slice(0, 6)
                        .map((alb) => (
                          <button
                            key={alb.id}
                            type="button"
                            onClick={() =>
                              navigateTo('album', { albumId: alb.id })
                            }
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-white/[0.08] transition-colors text-left min-w-0"
                          >
                            <ArtworkImage
                              src={alb.artwork}
                              alt={alb.title}
                              fallbackLabel={alb.title}
                              className="w-8 h-8 rounded-lg object-cover shrink-0 bg-zinc-900"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-white truncate">
                                {alb.title}
                              </p>
                              <p className="text-[10px] text-zinc-400 truncate tabular-nums">
                                {alb.releaseDate
                                  ? alb.releaseDate.slice(0, 4)
                                  : ''}
                                {alb.releaseDate ? ' · ' : ''}
                                {alb.primaryType}
                              </p>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="py-8 px-3 text-center text-xs text-zinc-400">
                {t('artist.error')}
              </p>
            )}
          </div>
        )}

        {/* ======================== TAB: PLAYLISTS (CUSTOM GLASS SELECTOR) ======================== */}
        {activeMode === 'playlist' && (
          <div className="space-y-2 pt-0.5">
            <PlaylistSelector
              personalPlaylists={personalSelectorItems}
              spotifyPlaylists={spotifySelectorItems}
              selected={resolvedPlaylistCtx}
              onSelect={(next) => {
                closeContextMenu();
                setLastPlaylistContext(next);
              }}
            />

            {!resolvedPlaylistCtx ? (
              <div className="py-8 px-3 text-center space-y-2.5">
                <Music2 className="w-6 h-6 text-zinc-500 mx-auto" />
                <p className="text-xs text-zinc-400">
                  {t('library.playlistsEmptyTitle')}
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('library')}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs text-white"
                >
                  {t('nav.library')}
                </button>
              </div>
            ) : resolvedPlaylistCtx.kind === 'local' && activeLocalPlaylist ? (
              (() => {
                const tracksInPl = activeLocalPlaylist.trackIds
                  .map((id) => getTrackById(id))
                  .filter((tr): tr is Track => Boolean(tr));
                const sortedEntries = sortPlaylistEntries(
                  tracksInPl,
                  activePlaylistSortPref
                );
                const isFiltering = playlistSearchQuery.trim().length > 0;
                const filteredEntries = isFiltering
                  ? sortedEntries.filter((entry) =>
                      matchesPlaylistTrackSearch(
                        entry.track,
                        playlistSearchQuery
                      )
                    )
                  : sortedEntries;
                const displayedTracks = filteredEntries.map(
                  (entry) => entry.track
                );
                return (
                  <>
                    <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10 min-w-0">
                      <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0">
                        <PlaylistArtwork
                          customArtwork={activeLocalPlaylist.customArtwork}
                          trackArtworks={tracksInPl.map((tr) => tr.artwork)}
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
                        <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                          {t('common.songsCount', { count: tracksInPl.length })}
                        </p>
                      </div>
                      {displayedTracks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLastPlaylistContext({
                              kind: 'local',
                              id: activeLocalPlaylist.id,
                              title: activeLocalPlaylist.name,
                            });
                            recordPlaylistPlay(activeLocalPlaylist.id, 'local');
                            playTrackList(
                              displayedTracks,
                              0,
                              false,
                              activeLocalPlaylist.name
                            );
                          }}
                          aria-label={`${t('common.play')} ${activeLocalPlaylist.name}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                        </button>
                      )}
                    </div>

                    {tracksInPl.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="relative flex items-center rounded-xl bg-white/[0.06] border border-white/10 focus-within:border-white/30 transition-colors">
                          <Search className="w-3.5 h-3.5 text-zinc-400 ml-2.5 shrink-0 pointer-events-none" />
                          <input
                            type="text"
                            value={playlistSearchQuery}
                            onChange={(e) =>
                              setPlaylistSearchQuery(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' && playlistSearchQuery) {
                                e.preventDefault();
                                setPlaylistSearchQuery('');
                              }
                            }}
                            placeholder={t('playlist.searchInPlaylist')}
                            aria-label={t('playlist.searchInPlaylist')}
                            data-testid="queue-playlist-search-input"
                            className="w-full min-h-[34px] bg-transparent px-2 py-1 text-xs text-white placeholder:text-zinc-400 focus:outline-none"
                          />
                          {playlistSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setPlaylistSearchQuery('')}
                              aria-label={t('playlist.clearSearchAria')}
                              className="p-1 mr-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          {isFiltering ? (
                            <span className="text-[10px] text-zinc-400 tabular-nums truncate">
                              {t('playlist.searchMatchCount', {
                                count: filteredEntries.length,
                                total: sortedEntries.length,
                              })}
                            </span>
                          ) : (
                            <span />
                          )}
                          <PlaylistSortControl
                            compact
                            preference={activePlaylistSortPref}
                            onChange={(next) =>
                              setPlaylistSortPreference(
                                activeLocalPlaylist.id,
                                next
                              )
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      {tracksInPl.length === 0 ? (
                        <p className="py-5 text-center text-[11px] text-zinc-400">
                          {t('playlist.emptyTitle')}
                        </p>
                      ) : displayedTracks.length === 0 ? (
                        <div className="py-5 px-2 text-center space-y-2">
                          <p className="text-[11px] text-zinc-300">
                            {t('playlist.noSearchMatches', {
                              query: playlistSearchQuery.trim(),
                            })}
                          </p>
                          <button
                            type="button"
                            onClick={() => setPlaylistSearchQuery('')}
                            className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium text-white"
                          >
                            {t('search.clearQuery')}
                          </button>
                        </div>
                      ) : (
                        filteredEntries.map((entry, idx) => {
                          const tr = entry.track;
                          const isActive = currentTrack?.id === tr.id;
                          const menuKey = `pl-local-${tr.id}-${entry.originalIndex}`;
                          const menuOpen = menuTarget?.key === menuKey;
                          return (
                            <div
                              key={`${tr.id}-${entry.originalIndex}`}
                              onClick={() => {
                                if (isActive) {
                                  togglePlay();
                                } else {
                                  setLastPlaylistContext({
                                    kind: 'local',
                                    id: activeLocalPlaylist.id,
                                    title: activeLocalPlaylist.name,
                                  });
                                  recordPlaylistPlay(
                                    activeLocalPlaylist.id,
                                    'local'
                                  );
                                  playTrackList(
                                    displayedTracks,
                                    idx,
                                    false,
                                    activeLocalPlaylist.name
                                  );
                                }
                              }}
                              style={
                                isActive
                                  ? {
                                      background:
                                        'rgba(var(--music-accent-rgb), 0.14)',
                                      boxShadow:
                                        'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.30)',
                                    }
                                  : undefined
                              }
                              className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors min-w-0 ${
                                isActive
                                  ? ''
                                  : menuOpen
                                    ? 'bg-white/10'
                                    : 'hover:bg-white/[0.08]'
                              }`}
                            >
                              <ArtworkImage
                                src={tr.artwork}
                                alt={tr.title}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className="text-xs font-medium text-white truncate"
                                  style={
                                    isActive
                                      ? { color: 'var(--music-accent)' }
                                      : undefined
                                  }
                                >
                                  {tr.title}
                                </p>
                                <p className="text-[10px] text-zinc-400 truncate">
                                  {tr.artistName}
                                </p>
                              </div>
                              <div
                                className="flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={(e) =>
                                    openTrackMenu(e, {
                                      key: menuKey,
                                      kind: 'track',
                                      track: tr,
                                      onPlayNow: () => {
                                        setLastPlaylistContext({
                                          kind: 'local',
                                          id: activeLocalPlaylist.id,
                                          title: activeLocalPlaylist.name,
                                        });
                                        recordPlaylistPlay(
                                          activeLocalPlaylist.id,
                                          'local'
                                        );
                                        playTrackList(
                                          displayedTracks,
                                          idx,
                                          false,
                                          activeLocalPlaylist.name
                                        );
                                      },
                                    })
                                  }
                                  aria-label={`${t('queue.itemActions')}: ${tr.title}`}
                                  aria-expanded={menuOpen}
                                  className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                    menuOpen
                                      ? 'bg-white/18 text-white'
                                      : 'text-zinc-400 hover:text-white hover:bg-white/15'
                                  }`}
                                >
                                  <MoreHorizontal className="w-3.5 h-3.5" />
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
                <span>{t('playlist.loading')}</span>
              </div>
            ) : activeSpotifyPlaylist ? (
              (() => {
                const sortedEntries = sortPlaylistEntries(
                  activeSpotifyPlaylist.tracks,
                  activePlaylistSortPref
                );
                const isFiltering = playlistSearchQuery.trim().length > 0;
                const filteredEntries = isFiltering
                  ? sortedEntries.filter((entry) =>
                      matchesPlaylistTrackSearch(
                        entry.track,
                        playlistSearchQuery
                      )
                    )
                  : sortedEntries;
                const displayedTracks = filteredEntries.map(
                  (entry) => entry.track
                );
                return (
                  <>
                    <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-white/10 min-w-0">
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
                        <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                          {activeSpotifyPlaylist.ownerName} ·{' '}
                          {t('common.songsCount', {
                            count: activeSpotifyPlaylist.tracks.length,
                          })}
                        </p>
                      </div>
                      {displayedTracks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLastPlaylistContext({
                              kind: 'spotify',
                              id: activeSpotifyPlaylist.id,
                              title: activeSpotifyPlaylist.title,
                            });
                            recordPlaylistPlay(
                              activeSpotifyPlaylist.id,
                              'spotify'
                            );
                            playTrackList(
                              displayedTracks,
                              0,
                              false,
                              activeSpotifyPlaylist.title
                            );
                          }}
                          aria-label={`${t('common.play')} ${activeSpotifyPlaylist.title}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                        </button>
                      )}
                    </div>

                    {activeSpotifyPlaylist.tracks.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="relative flex items-center rounded-xl bg-white/[0.06] border border-white/10 focus-within:border-white/30 transition-colors">
                          <Search className="w-3.5 h-3.5 text-zinc-400 ml-2.5 shrink-0 pointer-events-none" />
                          <input
                            type="text"
                            value={playlistSearchQuery}
                            onChange={(e) =>
                              setPlaylistSearchQuery(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' && playlistSearchQuery) {
                                e.preventDefault();
                                setPlaylistSearchQuery('');
                              }
                            }}
                            placeholder={t('playlist.searchInPlaylist')}
                            aria-label={t('playlist.searchInPlaylist')}
                            data-testid="queue-playlist-search-input"
                            className="w-full min-h-[34px] bg-transparent px-2 py-1 text-xs text-white placeholder:text-zinc-400 focus:outline-none"
                          />
                          {playlistSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setPlaylistSearchQuery('')}
                              aria-label={t('playlist.clearSearchAria')}
                              className="p-1 mr-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          {isFiltering ? (
                            <span className="text-[10px] text-zinc-400 tabular-nums truncate">
                              {t('playlist.searchMatchCount', {
                                count: filteredEntries.length,
                                total: sortedEntries.length,
                              })}
                            </span>
                          ) : (
                            <span />
                          )}
                          <PlaylistSortControl
                            compact
                            preference={activePlaylistSortPref}
                            onChange={(next) =>
                              setPlaylistSortPreference(
                                activeSpotifyPlaylist.id,
                                next
                              )
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      {displayedTracks.length === 0 &&
                      activeSpotifyPlaylist.tracks.length > 0 ? (
                        <div className="py-5 px-2 text-center space-y-2">
                          <p className="text-[11px] text-zinc-300">
                            {t('playlist.noSearchMatches', {
                              query: playlistSearchQuery.trim(),
                            })}
                          </p>
                          <button
                            type="button"
                            onClick={() => setPlaylistSearchQuery('')}
                            className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium text-white"
                          >
                            {t('search.clearQuery')}
                          </button>
                        </div>
                      ) : (
                        filteredEntries.map((entry, idx) => {
                          const tr = entry.track;
                          const isActive = currentTrack?.id === tr.id;
                          const menuKey = `pl-sp-${tr.id}-${entry.originalIndex}`;
                          const menuOpen = menuTarget?.key === menuKey;
                          return (
                            <div
                              key={`${tr.id}-${entry.originalIndex}`}
                              onClick={() => {
                                if (isActive) {
                                  togglePlay();
                                } else {
                                  setLastPlaylistContext({
                                    kind: 'spotify',
                                    id: activeSpotifyPlaylist.id,
                                    title: activeSpotifyPlaylist.title,
                                  });
                                  recordPlaylistPlay(
                                    activeSpotifyPlaylist.id,
                                    'spotify'
                                  );
                                  playTrackList(
                                    displayedTracks,
                                    idx,
                                    false,
                                    activeSpotifyPlaylist.title
                                  );
                                }
                              }}
                              style={
                                isActive
                                  ? {
                                      background:
                                        'rgba(var(--music-accent-rgb), 0.14)',
                                      boxShadow:
                                        'inset 0 0 0 1px rgba(var(--music-accent-rgb), 0.30)',
                                    }
                                  : undefined
                              }
                              className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer transition-colors min-w-0 ${
                                isActive
                                  ? ''
                                  : menuOpen
                                    ? 'bg-white/10'
                                    : 'hover:bg-white/[0.08]'
                              }`}
                            >
                              <ArtworkImage
                                src={tr.artwork}
                                alt={tr.title}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className="text-xs font-medium text-white truncate"
                                  style={
                                    isActive
                                      ? { color: 'var(--music-accent)' }
                                      : undefined
                                  }
                                >
                                  {tr.title}
                                </p>
                                <p className="text-[10px] text-zinc-400 truncate">
                                  {tr.artistName}
                                </p>
                              </div>
                              <div
                                className="flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={(e) =>
                                    openTrackMenu(e, {
                                      key: menuKey,
                                      kind: 'track',
                                      track: tr,
                                      onPlayNow: () => {
                                        setLastPlaylistContext({
                                          kind: 'spotify',
                                          id: activeSpotifyPlaylist.id,
                                          title: activeSpotifyPlaylist.title,
                                        });
                                        recordPlaylistPlay(
                                          activeSpotifyPlaylist.id,
                                          'spotify'
                                        );
                                        playTrackList(
                                          displayedTracks,
                                          idx,
                                          false,
                                          activeSpotifyPlaylist.title
                                        );
                                      },
                                    })
                                  }
                                  aria-label={`${t('queue.itemActions')}: ${tr.title}`}
                                  aria-expanded={menuOpen}
                                  className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                    menuOpen
                                      ? 'bg-white/18 text-white'
                                      : 'text-zinc-400 hover:text-white hover:bg-white/15'
                                  }`}
                                >
                                  <MoreHorizontal className="w-3.5 h-3.5" />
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
            ) : null}
          </div>
        )}
      </div>

      {/* Unified High-Contrast Viewport-Clamped Portal Context Menu */}
      {menuTarget &&
        menuCoords &&
        createPortal(
          <div
            ref={contextMenuRef}
            role="menu"
            aria-label={t('queue.itemActions')}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${menuCoords.left}px`,
              top: `${menuCoords.top}px`,
              width: `${menuCoords.width}px`,
              maxHeight: `${menuCoords.maxHeight}px`,
            }}
            className="flex flex-col rounded-2xl vybe-glass-strong border border-white/18 p-1.5 z-[190] shadow-2xl overflow-y-auto vybe-scroll text-xs"
          >
            {/* Track Summary Header */}
            <div className="flex items-center gap-2 px-2 py-1.5 mb-1 border-b border-white/10 min-w-0">
              <ArtworkImage
                src={menuTarget.track.artwork}
                alt={menuTarget.track.title}
                className="w-7 h-7 rounded-md object-cover shrink-0 bg-zinc-900"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-white truncate">
                  {menuTarget.track.title}
                </p>
                <p className="text-[10px] text-zinc-400 truncate">
                  {menuTarget.track.artistName}
                </p>
              </div>
            </div>

            {menuTarget.onPlayNow && !isQueueTrackUnavailable(menuTarget.track) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const fn = menuTarget.onPlayNow;
                  closeContextMenu();
                  fn?.();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-100 hover:text-white hover:bg-white/12 text-left transition-colors"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t('queue.playThisTrack')}</span>
              </button>
            )}
            {isQueueTrackUnavailable(menuTarget.track) && (
              <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/12 border border-amber-400/25 text-[11px] text-amber-200 flex items-start gap-2 mb-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <span className="leading-snug">
                  {menuTarget.track.sourceType === 'local'
                    ? t('queue.localReattachHint')
                    : t('playback.errTrackUnplayable', { title: menuTarget.track.title })}
                </span>
              </div>
            )}

            {/* Queue Ordering & Insertion Actions */}
            {menuTarget.kind === 'manual' &&
              menuTarget.manualItem &&
              !menuTarget.manualItem.syncedRemote &&
              typeof menuTarget.manualIndex === 'number' && (
                <>
                  {menuTarget.manualIndex > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        moveManualQueueItem(menuTarget.manualIndex!, 0);
                        closeContextMenu();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                    >
                      <ArrowUpToLine className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t('queue.moveToTop')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={menuTarget.manualIndex <= 0}
                    onClick={() => {
                      moveManualQueueItem(
                        menuTarget.manualIndex!,
                        menuTarget.manualIndex! - 1
                      );
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
                  >
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.moveUp')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={
                      menuTarget.manualIndex >= manualEntries.length - 1
                    }
                    onClick={() => {
                      moveManualQueueItem(
                        menuTarget.manualIndex!,
                        menuTarget.manualIndex! + 1
                      );
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.moveDown')}</span>
                  </button>
                </>
              )}

            {menuTarget.kind === 'context' &&
              typeof menuTarget.contextQueueIdx === 'number' && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void playNext(menuTarget.track.id, menuTarget.track);
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.playNext')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void addToQueue(menuTarget.track.id, menuTarget.track);
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                  >
                    <ListPlus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.addToQueue')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={menuTarget.isFirstMovableContext}
                    onClick={() => {
                      moveQueueItem(
                        menuTarget.contextQueueIdx!,
                        menuTarget.contextQueueIdx! - 1
                      );
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
                  >
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.moveUp')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={menuTarget.isLastMovableContext}
                    onClick={() => {
                      moveQueueItem(
                        menuTarget.contextQueueIdx!,
                        menuTarget.contextQueueIdx! + 1
                      );
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('common.moveDown')}</span>
                  </button>
                </>
              )}

            {(menuTarget.kind === 'track' || menuTarget.kind === 'remote') && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void playNext(menuTarget.track.id, menuTarget.track);
                    closeContextMenu();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                >
                  <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('common.playNext')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void addToQueue(menuTarget.track.id, menuTarget.track);
                    closeContextMenu();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                >
                  <ListPlus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('common.addToQueue')}</span>
                </button>
              </>
            )}

            {/* Inline Expandable Add to Playlist Submenu */}
            <button
              type="button"
              role="menuitem"
              aria-expanded={playlistSubOpen}
              onClick={() => setPlaylistSubOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ListMusic className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t('common.addToPlaylist')}</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  playlistSubOpen ? 'rotate-90 text-white' : ''
                }`}
              />
            </button>

            {playlistSubOpen && (
              <div className="mx-1 mb-1 p-1 rounded-xl bg-black/35 border border-white/10 max-h-40 overflow-y-auto vybe-scroll space-y-0.5">
                {playlists.length === 0 &&
                editableSpotifyPlaylists.length === 0 ? (
                  <p className="px-2 py-1.5 text-[11px] text-zinc-400">
                    {t('playlist.noneYetHint')}
                  </p>
                ) : (
                  <>
                    {playlists.map((pl) => {
                      const justAdded = addedPlaylistId === pl.id;
                      const alreadyIn = pl.trackIds.includes(
                        menuTarget.track.id
                      );
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            addTrackToPlaylist(
                              pl.id,
                              menuTarget.track.id,
                              menuTarget.track
                            );
                            setAddedPlaylistId(pl.id);
                            window.setTimeout(() => closeContextMenu(), 420);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] text-zinc-200 hover:text-white hover:bg-white/10 text-left"
                        >
                          <span className="truncate">{pl.name}</span>
                          {justAdded || alreadyIn ? (
                            <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <span className="text-[10px] text-zinc-400 tabular-nums shrink-0">
                              {pl.trackIds.length}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {editableSpotifyPlaylists.length > 0 &&
                      Boolean(menuTrackUri) && (
                        <div className="pt-1 mt-1 border-t border-white/10 space-y-0.5">
                          <p className="px-2 py-0.5 text-[9px] uppercase tracking-wider text-emerald-300/80">
                            {t('queue.spotifyPlaylistsGroup')}
                          </p>
                          {editableSpotifyPlaylists.map((pl) => {
                            const justAdded = addedPlaylistId === pl.id;
                            const busy = busySpotifyPlId === pl.id;
                            return (
                              <button
                                key={pl.id}
                                type="button"
                                disabled={Boolean(busySpotifyPlId)}
                                onClick={async () => {
                                  if (!menuTrackUri) return;
                                  setBusySpotifyPlId(pl.id);
                                  setPlaylistSubError(null);
                                  try {
                                    await addTracksToSpotifyPlaylist(pl.id, [
                                      menuTrackUri,
                                    ]);
                                    setAddedPlaylistId(pl.id);
                                    void refreshHomeFeed(true);
                                    window.setTimeout(
                                      () => closeContextMenu(),
                                      480
                                    );
                                  } catch (err) {
                                    setPlaylistSubError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to add to Spotify playlist.'
                                    );
                                  } finally {
                                    setBusySpotifyPlId(null);
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] text-zinc-200 hover:text-white hover:bg-emerald-500/15 text-left"
                              >
                                <span className="truncate">{pl.title}</span>
                                {busy ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-emerald-300 shrink-0" />
                                ) : justAdded ? (
                                  <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                ) : (
                                  <span className="text-[10px] text-zinc-400 tabular-nums shrink-0">
                                    {pl.trackCount}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                  </>
                )}
                {playlistSubError && (
                  <p className="px-2 py-1 text-[10px] text-rose-300 leading-snug">
                    {playlistSubError}
                  </p>
                )}
              </div>
            )}

            {spotifyStatus?.authenticated &&
              menuTarget.track.sourceType === 'spotify' &&
              !menuTarget.manualItem?.syncedRemote &&
              menuTarget.kind !== 'remote' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleSendToSpotifyQueue(menuTarget.track)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
                >
                  <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{t('queue.spotifyEnqueue')}</span>
                </button>
              )}

            {menuTarget.track.albumId?.startsWith('sp-alb-') && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const albId = menuTarget.track.albumId;
                  closeContextMenu();
                  navigateTo('album', { albumId: albId });
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
              >
                <Disc3 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t('queue.goToAlbum')}</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const aId = menuTarget.track.artistId || undefined;
                const aName = menuTarget.track.artistName;
                closeContextMenu();
                navigateTo('artist', { artistId: aId, artistName: aName });
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('queue.goToArtist')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const trackToShare = menuTarget.track;
                closeContextMenu();
                openShareTrack(trackToShare);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zinc-200 hover:text-white hover:bg-white/12 text-left transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('songMenu.shareTrack')}</span>
            </button>

            {/* Queue Removal Section */}
            {menuTarget.kind === 'manual' && menuTarget.manualItem && (
              <div className="pt-1 mt-1 border-t border-white/10">
                {menuTarget.manualItem.syncedRemote ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      removeManualQueueItem(menuTarget.manualItem!.uid);
                      closeContextMenu();
                    }}
                    className="w-full flex items-start gap-2 px-2.5 py-2 rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-white/10 text-left transition-colors"
                  >
                    <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="text-[11px] leading-snug">
                      {t('queue.spotifyRemoteReadOnly')}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      removeManualQueueItem(menuTarget.manualItem!.uid);
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-rose-300 hover:bg-rose-500/18 text-left transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('queue.removeFromQueue')}</span>
                  </button>
                )}
              </div>
            )}

            {menuTarget.kind === 'context' &&
              typeof menuTarget.contextQueueIdx === 'number' && (
                <div className="pt-1 mt-1 border-t border-white/10">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      removeFromQueue(menuTarget.contextQueueIdx!);
                      closeContextMenu();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-rose-300 hover:bg-rose-500/18 text-left transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t('queue.removeFromQueue')}</span>
                  </button>
                </div>
              )}
          </div>,
          document.body
        )}
      </aside>
    </div>
  );

  if (compactOverlay && typeof document !== 'undefined') {
    return createPortal(
      <div
        data-testid="compact-queue-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={t('queue.title')}
        className="fixed inset-0 z-[115] pointer-events-auto"
      >
        <div
          onClick={() => {
            closeContextMenu();
            setIsCompactQueueOpen(false);
          }}
          className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        />
        <div className="fixed top-[max(64px,calc(env(safe-area-inset-top,0px)+60px))] left-3 sm:left-5 w-[min(360px,calc(100vw-24px))] min-w-[280px] h-[min(68dvh,560px)] pointer-events-auto">
          {panelCard}
        </div>
      </div>,
      document.body
    );
  }

  if (embedded) {
    return panelCard;
  }

  if (isMobileViewport && typeof document !== 'undefined') {
    return createPortal(
      <div
        data-testid="mobile-queue-drawer"
        className={`fixed inset-0 ${
          isMobileNowPlayingOpen ? 'z-[185]' : 'z-[115]'
        } md:hidden flex flex-col justify-end`}
      >
        <div
          onClick={() => {
            closeContextMenu();
            setIsQueueOpen(false);
          }}
          className="absolute inset-0 bg-black/75"
        />
        <div className="relative mx-2.5 mt-[max(56px,calc(env(safe-area-inset-top,0px)+52px))] mb-[max(14px,calc(env(safe-area-inset-bottom,0px)+12px))] h-[min(78dvh,640px)] pointer-events-auto">
          {panelCard}
        </div>
      </div>,
      document.body
    );
  }

  return (
    <div className="fixed inset-x-3 sm:inset-x-auto sm:left-5 top-[72px] sm:top-1/2 sm:-translate-y-1/2 z-30 sm:w-72 xl:w-80 h-[min(68vh,540px)] sm:h-[min(60vh,560px)] pointer-events-auto">
      {panelCard}
    </div>
  );
}
