import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Copy,
  Crown,
  Disc3,
  Flame,
  Heart,
  Link2,
  Loader2,
  LogOut,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  SkipForward,
  Sparkles,
  Star,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { TranslationKey } from '../../i18n/translations';
import { useTranslation } from '../../i18n/useTranslation';
import {
  searchSpotifyCatalog,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import {
  MoodId,
  RoomQueueItemPayload,
  RoomReactionEvent,
  RoomReactionKind,
  Track,
  VybeRoomState,
} from '../../types/music';
import { MoodEnginePanel } from '../MoodEnginePanel';

interface FloatingReaction extends RoomReactionEvent {
  laneOffset: number;
}

const REACTION_BUTTONS: Array<{
  kind: RoomReactionKind;
  icon: typeof Heart;
  accent: string;
}> = [
  { kind: 'heart', icon: Heart, accent: 'text-rose-400' },
  { kind: 'fire', icon: Flame, accent: 'text-orange-400' },
  { kind: 'star', icon: Star, accent: 'text-amber-300' },
  { kind: 'music', icon: Music2, accent: 'vybe-adaptive-text' },
  { kind: 'glow', icon: Sparkles, accent: 'text-sky-300' },
];

function formatTimeMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function RoomsView() {
  const {
    user,
    spotifyStatus,
    refreshSpotifyStatus,
    spotifySdkReady,
    activeConnectDevice,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    seek,
    getPlaybackTimingSnapshot,
    registerTracks,
    showQueueNotice,
    setVisualMode,
    activeRoomId,
    setActiveRoomId,
    pendingRoomInviteCode,
    clearPendingRoomInvite,
    settings,
  } = useVybe();
  const { t } = useTranslation();

  // Lobby state
  const [rooms, setRooms] = useState<VybeRoomState[]>([]);
  const [lobbyLoading, setLobbyLoading] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [newRoomTitle, setNewRoomTitle] = useState('');
  const [optHostControls, setOptHostControls] = useState(true);
  const [optEveryoneSuggest, setOptEveryoneSuggest] = useState(true);
  const [optEveryoneReorder, setOptEveryoneReorder] = useState(false);
  const [optVoting, setOptVoting] = useState(true);
  const [includeCurrentTrack, setIncludeCurrentTrack] = useState(true);
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [inviteInput, setInviteInput] = useState('');
  const [joiningRoom, setJoiningRoom] = useState(false);

  // Active room state
  const [activeRoom, setActiveRoom] = useState<VybeRoomState | null>(null);
  const [wsStatus, setWsStatus] = useState<
    'connected' | 'reconnecting' | 'polling'
  >('reconnecting');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Add tracks state
  const [addTab, setAddTab] = useState<'search' | 'moods'>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingTrackId, setAddingTrackId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const serverOffsetMsRef = useRef<number>(0);
  const pingSentAtRef = useRef<number>(0);
  const lastAppliedSeqRef = useRef<number>(0);
  const lastAutoSyncAtRef = useRef<number>(0);
  const lastHostBroadcastKeyRef = useRef<string>('');
  const lastHostBroadcastAtRef = useRef<number>(0);

  const canUseSpotifyPlayback = Boolean(
    spotifyStatus?.authenticated && (spotifySdkReady || activeConnectDevice)
  );

  const presenceStatus = spotifyStatus?.authenticated
    ? canUseSpotifyPlayback
      ? 'connected'
      : 'waiting_playback'
    : 'playback_unavailable';

  const loadRoomsList = useCallback(async () => {
    setLobbyLoading(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/rooms', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { rooms: VybeRoomState[] };
      setRooms(Array.isArray(data.rooms) ? data.rooms : []);
    } catch (err) {
      setLobbyError(
        err instanceof Error ? err.message : 'Could not load listening rooms'
      );
    } finally {
      setLobbyLoading(false);
    }
  }, [t]);

  const enterRoom = useCallback(
    async (roomId: string) => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) {
          setActiveRoomId(null);
          return;
        }
        const data = (await res.json()) as { room: VybeRoomState };
        if (data.room && !data.room.endedAt) {
          lastAppliedSeqRef.current = 0;
          setActiveRoom(data.room);
          setActiveRoomId(data.room.id);
        } else {
          setActiveRoomId(null);
        }
      } catch {
        // Ignore transient failure
      }
    },
    [setActiveRoomId]
  );

  // Initial lobby load & restore activeRoomId if returning from Cinema
  useEffect(() => {
    void loadRoomsList();
    if (activeRoomId && (!activeRoom || activeRoom.id !== activeRoomId)) {
      void enterRoom(activeRoomId);
    }
  }, [loadRoomsList, activeRoomId, activeRoom, enterRoom]);

  // Handle ?roomInvite= auto-join
  useEffect(() => {
    if (!pendingRoomInviteCode) return;
    const code = pendingRoomInviteCode;
    clearPendingRoomInvite();
    setInviteInput(code);
    void (async () => {
      setJoiningRoom(true);
      setLobbyError(null);
      try {
        const res = await fetch('/api/rooms/join', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ inviteCode: code }),
        });
        const data = (await res.json()) as {
          room?: VybeRoomState;
          message?: string;
        };
        if (!res.ok || !data.room) {
          setLobbyError(data.message || 'Invalid room invite');
          return;
        }
        lastAppliedSeqRef.current = 0;
        setActiveRoom(data.room);
        setActiveRoomId(data.room.id);
      } catch (err) {
        setLobbyError(
          err instanceof Error ? err.message : 'Could not join listening room'
        );
      } finally {
        setJoiningRoom(false);
      }
    })();
  }, [pendingRoomInviteCode, clearPendingRoomInvite, setActiveRoomId, t]);

  // WebSocket live connection + exponential backoff + HTTP polling fallback
  useEffect(() => {
    if (!activeRoom?.id) return;
    const roomId = activeRoom.id;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const startPolling = () => {
      setWsStatus('polling');
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(async () => {
        if (disposed) return;
        try {
          const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
            credentials: 'include',
            cache: 'no-store',
          });
          if (res.status === 404 || res.status === 410) {
            showQueueNotice('info', t('rooms.endedNotice'));
            setActiveRoom(null);
            setActiveRoomId(null);
            void loadRoomsList();
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as { room?: VybeRoomState };
            if (data.room) {
              setActiveRoom(data.room);
            }
          }
        } catch {
          // Keep polling
        }
      }, 5000);
    };

    const connectWs = () => {
      if (disposed) return;
      setWsStatus(attempt === 0 ? 'reconnecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/rooms?roomId=${encodeURIComponent(roomId)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsStatus('connected');
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
        ws.send(JSON.stringify({ type: 'presence', status: presenceStatus }));
        pingSentAtRef.current = Date.now();
        ws.send(JSON.stringify({ type: 'ping' }));
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            pingSentAtRef.current = Date.now();
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            room?: VybeRoomState;
            reaction?: RoomReactionEvent;
            serverMs?: number;
          };
          if (msg.type === 'room:state' && msg.room) {
            setActiveRoom(msg.room);
          } else if (msg.type === 'room:reaction' && msg.reaction) {
            const incoming: FloatingReaction = {
              ...msg.reaction,
              laneOffset: 10 + (Math.abs(msg.reaction.createdAt) % 72),
            };
            setReactions((prev) => [...prev.slice(-14), incoming]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((r) => r.id !== incoming.id));
            }, 2600);
          } else if (msg.type === 'room:ended') {
            showQueueNotice('info', t('rooms.endedNotice'));
            setActiveRoom(null);
            setActiveRoomId(null);
            void loadRoomsList();
          } else if (msg.type === 'pong' && typeof msg.serverMs === 'number') {
            const rttMid = (pingSentAtRef.current + Date.now()) / 2;
            serverOffsetMsRef.current = msg.serverMs - rttMid;
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed) return;
        attempt += 1;
        if (attempt >= 5) {
          startPolling();
          return;
        }
        setWsStatus('reconnecting');
        const delay = Math.min(10_000, 1500 * Math.pow(2, attempt - 1));
        reconnectTimer = window.setTimeout(connectWs, delay);
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeRoom?.id, loadRoomsList, setActiveRoomId, showQueueNotice, t]);

  // Update presence status over open socket when Spotify readiness changes
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'presence', status: presenceStatus }));
    }
  }, [presenceStatus]);

  const canControlPlayback = Boolean(
    activeRoom && (activeRoom.isHost || !activeRoom.permissions.hostControlsPlayback)
  );

  // Host broadcast helper
  const pushRoomPlayback = useCallback(
    async (
      roomId: string,
      payload: {
        track?: Track | null;
        positionMs?: number;
        isPlaying?: boolean;
        consumeQueueItemId?: string;
      }
    ) => {
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/playback`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify(payload),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { room?: VybeRoomState };
          if (data.room) setActiveRoom(data.room);
        }
      } catch {
        // Non-fatal
      }
    },
    []
  );

  // Sync host's local Spotify playback changes to the room (throttled)
  useEffect(() => {
    if (!activeRoom?.id || !activeRoom.isHost) return;
    if (!currentTrack) return;
    const snap = getPlaybackTimingSnapshot();
    const posMs = Math.max(0, Math.round(snap.currentTime * 1000));
    const broadcastKey = `${activeRoom.id}|${currentTrack.id}|${isPlaying ? 1 : 0}`;
    const now = Date.now();
    if (
      lastHostBroadcastKeyRef.current === broadcastKey &&
      now - lastHostBroadcastAtRef.current < 8000
    ) {
      return;
    }
    if (now - lastHostBroadcastAtRef.current < 1200) return;

    lastHostBroadcastKeyRef.current = broadcastKey;
    lastHostBroadcastAtRef.current = now;
    void pushRoomPlayback(activeRoom.id, {
      track: currentTrack,
      positionMs: posMs,
      isPlaying,
    });
  }, [
    activeRoom?.id,
    activeRoom?.isHost,
    currentTrack,
    isPlaying,
    getPlaybackTimingSnapshot,
    pushRoomPlayback,
  ]);

  const syncListenerToRoom = useCallback(
    (room: VybeRoomState, manual = false) => {
      if (!canUseSpotifyPlayback) return;
      const roomTrack = room.playback.currentTrack;
      if (!roomTrack) return;

      const elapsed = room.playback.isPlaying
        ? Math.max(
            0,
            Date.now() +
              serverOffsetMsRef.current -
              room.playback.updatedAtServerMs
          )
        : 0;
      const targetMs = Math.max(0, room.playback.positionMs + elapsed);

      registerTracks([roomTrack], false);
      const localSameTrack = currentTrack?.id === roomTrack.id;
      const snap = getPlaybackTimingSnapshot();
      const localPosMs = Math.max(0, snap.currentTime * 1000);
      const driftMs = Math.abs(localPosMs - targetMs);

      if (!localSameTrack) {
        playTrack(roomTrack.id, [roomTrack.id], roomTrack, 0, room.title);
        if (targetMs > 2500) {
          window.setTimeout(() => {
            seek(targetMs / 1000);
          }, 800);
        }
        return;
      }

      if (room.playback.isPlaying !== isPlaying) {
        togglePlay();
      }
      if (manual || driftMs > 2500) {
        seek(targetMs / 1000);
      }
    },
    [
      canUseSpotifyPlayback,
      currentTrack?.id,
      getPlaybackTimingSnapshot,
      isPlaying,
      playTrack,
      registerTracks,
      seek,
      togglePlay,
    ]
  );

  // Conservative automatic sync for listeners when room sequence advances
  useEffect(() => {
    if (!activeRoom || activeRoom.isHost) return;
    if (!canUseSpotifyPlayback) return;
    const seq = activeRoom.playback.sequence || 0;
    if (seq <= lastAppliedSeqRef.current) return;
    const now = Date.now();
    if (
      lastAppliedSeqRef.current > 0 &&
      now - lastAutoSyncAtRef.current < 5000
    ) {
      return;
    }
    lastAppliedSeqRef.current = seq;
    lastAutoSyncAtRef.current = now;
    syncListenerToRoom(activeRoom, false);
  }, [activeRoom, canUseSpotifyPlayback, syncListenerToRoom]);

  // Lobby actions
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRoom(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          title: newRoomTitle.trim() || t('rooms.roomNamePlaceholder'),
          hostControlsPlayback: optHostControls,
          allowEveryoneSuggest: optEveryoneSuggest,
          allowEveryoneReorder: optEveryoneReorder,
          votingEnabled: optVoting,
          initialTrack: includeCurrentTrack ? currentTrack : null,
        }),
      });
      const data = (await res.json()) as {
        room?: VybeRoomState;
        message?: string;
      };
      if (!res.ok || !data.room) {
        setLobbyError(data.message || 'Could not create room');
        return;
      }
      lastAppliedSeqRef.current = 0;
      setNewRoomTitle('');
      setActiveRoom(data.room);
      setActiveRoomId(data.room.id);
    } catch (err) {
      setLobbyError(
        err instanceof Error ? err.message : 'Could not create room'
      );
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteInput.trim().toUpperCase();
    if (!code) return;
    setJoiningRoom(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ inviteCode: code }),
      });
      const data = (await res.json()) as {
        room?: VybeRoomState;
        message?: string;
      };
      if (!res.ok || !data.room) {
        setLobbyError(data.message || 'Could not join room');
        return;
      }
      lastAppliedSeqRef.current = 0;
      setInviteInput('');
      setActiveRoom(data.room);
      setActiveRoomId(data.room.id);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Could not join room');
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/?roomInvite=${encodeURIComponent(
      activeRoom.inviteCode
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      showQueueNotice('success', t('rooms.inviteCopied'));
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      showQueueNotice('info', activeRoom.inviteCode);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    try {
      await fetch(`/api/rooms/${encodeURIComponent(activeRoom.id)}/leave`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Ignore
    }
    setActiveRoom(null);
    setActiveRoomId(null);
    void loadRoomsList();
  };

  const handleEndRoom = async () => {
    if (!activeRoom?.isHost) return;
    try {
      await fetch(`/api/rooms/${encodeURIComponent(activeRoom.id)}/end`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Ignore
    }
    setActiveRoom(null);
    setActiveRoomId(null);
    void loadRoomsList();
  };

  const handleUpdatePermission = async (
    patch: Partial<VybeRoomState['permissions']>
  ) => {
    if (!activeRoom?.isHost) return;
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(activeRoom.id)}/settings`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify(patch),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { room?: VybeRoomState };
        if (data.room) setActiveRoom(data.room);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleAddToRoomQueue = async (track: Track, moodId?: MoodId) => {
    if (!activeRoom) return;
    setAddingTrackId(track.id);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(activeRoom.id)}/queue`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ track, moodId: moodId || null }),
        }
      );
      const data = (await res.json()) as {
        room?: VybeRoomState;
        message?: string;
      };
      if (!res.ok) {
        showQueueNotice('error', data.message || 'Could not add track to room');
        return;
      }
      if (data.room) setActiveRoom(data.room);
    } catch {
      showQueueNotice('error', 'Could not add track to room');
    } finally {
      setAddingTrackId(null);
    }
  };

  const handleVoteQueueItem = async (itemId: string) => {
    if (!activeRoom) return;
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(activeRoom.id)}/queue/${encodeURIComponent(
          itemId
        )}/vote`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { room?: VybeRoomState };
        if (data.room) setActiveRoom(data.room);
      }
    } catch {
      // Ignore
    }
  };

  const handleRemoveQueueItem = async (itemId: string) => {
    if (!activeRoom) return;
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(activeRoom.id)}/queue/${encodeURIComponent(
          itemId
        )}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { room?: VybeRoomState };
        if (data.room) setActiveRoom(data.room);
      }
    } catch {
      // Ignore
    }
  };

  const handleMoveQueueItem = async (index: number, delta: -1 | 1) => {
    if (!activeRoom) return;
    const next = [...activeRoom.queue];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    const orderedIds = next.map((q) => q.id);
    setActiveRoom((prev) => (prev ? { ...prev, queue: next } : prev));
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(activeRoom.id)}/queue/reorder`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ orderedIds }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { room?: VybeRoomState };
        if (data.room) setActiveRoom(data.room);
      }
    } catch {
      // Ignore
    }
  };

  const handlePlayQueueItem = async (item: RoomQueueItemPayload) => {
    if (!activeRoom || !canControlPlayback) return;
    registerTracks([item.track], false);
    if (canUseSpotifyPlayback) {
      playTrack(
        item.track.id,
        [item.track.id],
        item.track,
        0,
        activeRoom.title
      );
    }
    await pushRoomPlayback(activeRoom.id, {
      track: item.track,
      positionMs: 0,
      isPlaying: true,
      consumeQueueItemId: item.id,
    });
  };

  const handleRoomTogglePlay = async () => {
    if (!activeRoom || !canControlPlayback) return;
    const activeRoomTrack = activeRoom.playback.currentTrack || currentTrack;
    if (!activeRoomTrack) return;
    const nextIsPlaying = !activeRoom.playback.isPlaying;
    if (canUseSpotifyPlayback) {
      if (currentTrack?.id !== activeRoomTrack.id) {
        registerTracks([activeRoomTrack], false);
        playTrack(
          activeRoomTrack.id,
          [activeRoomTrack.id],
          activeRoomTrack,
          0,
          activeRoom.title
        );
      } else {
        togglePlay();
      }
    }
    const snap = getPlaybackTimingSnapshot();
    await pushRoomPlayback(activeRoom.id, {
      track: activeRoomTrack,
      positionMs: Math.max(0, Math.round(snap.currentTime * 1000)),
      isPlaying: nextIsPlaying,
    });
  };

  const handleSendReaction = async (kind: RoomReactionKind) => {
    if (!activeRoom) return;
    try {
      await fetch(`/api/rooms/${encodeURIComponent(activeRoom.id)}/reaction`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ kind }),
      });
    } catch {
      // Rate limit or network error ignored gracefully
    }
  };

  const handleSearchTracks = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const data = await searchSpotifyCatalog(q, 'songs', 0);
      setSearchResults(data.tracks || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleConnectSpotify = async () => {
    const res = await startSpotifyAuthPopup();
    if (res.ok) {
      await refreshSpotifyStatus();
    }
  };

  const canSuggest = Boolean(
    activeRoom &&
      (activeRoom.isHost || activeRoom.permissions.allowEveryoneSuggest)
  );
  const canReorder = Boolean(
    activeRoom &&
      (activeRoom.isHost || activeRoom.permissions.allowEveryoneReorder)
  );

  // Estimated live position in room track
  const roomTrackDurationMs = useMemo(() => {
    const sec = activeRoom?.playback.currentTrack?.duration || 0;
    return sec > 0 ? sec * 1000 : 0;
  }, [activeRoom?.playback.currentTrack?.duration]);

  // ---------------- LOBBY VIEW ----------------
  if (!activeRoom) {
    return (
      <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
        <div className="max-w-5xl mx-auto space-y-7">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] vybe-adaptive-text">
              <Radio className="w-3.5 h-3.5" />
              <span>{t('rooms.badge')}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('rooms.title')}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl">
              {t('rooms.subtitle')}
            </p>
          </div>

          {lobbyError && (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/30 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
              <span>{lobbyError}</span>
              <button
                type="button"
                onClick={() => setLobbyError(null)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Create Room Card */}
            <form
              onSubmit={(e) => void handleCreateRoom(e)}
              className="rounded-3xl vybe-glass-floating border border-white/12 p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl vybe-adaptive-subtle border flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h2 className="font-display text-lg font-semibold text-white">
                  {t('rooms.createTitle')}
                </h2>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 font-medium">
                  {t('rooms.roomNameLabel')}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={newRoomTitle}
                  onChange={(e) => setNewRoomTitle(e.target.value)}
                  placeholder={t('rooms.roomNamePlaceholder')}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-black/35 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                />
              </div>

              <div className="space-y-2 text-xs text-zinc-200">
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>{t('rooms.permHostPlayback')}</span>
                  <input
                    type="checkbox"
                    checked={optHostControls}
                    onChange={(e) => setOptHostControls(e.target.checked)}
                    style={{ accentColor: 'var(--vybe-accent-primary)' }}
                    className="w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>{t('rooms.permEveryoneSuggest')}</span>
                  <input
                    type="checkbox"
                    checked={optEveryoneSuggest}
                    onChange={(e) => setOptEveryoneSuggest(e.target.checked)}
                    style={{ accentColor: 'var(--vybe-accent-primary)' }}
                    className="w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>{t('rooms.permEveryoneReorder')}</span>
                  <input
                    type="checkbox"
                    checked={optEveryoneReorder}
                    onChange={(e) => setOptEveryoneReorder(e.target.checked)}
                    style={{ accentColor: 'var(--vybe-accent-primary)' }}
                    className="w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span>{t('rooms.permVoting')}</span>
                  <input
                    type="checkbox"
                    checked={optVoting}
                    onChange={(e) => setOptVoting(e.target.checked)}
                    style={{ accentColor: 'var(--vybe-accent-primary)' }}
                    className="w-4 h-4"
                  />
                </label>
                {currentTrack && (
                  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer vybe-adaptive-text">
                    <span className="truncate">
                      + {currentTrack.title} — {currentTrack.artistName}
                    </span>
                    <input
                      type="checkbox"
                      checked={includeCurrentTrack}
                      onChange={(e) => setIncludeCurrentTrack(e.target.checked)}
                      style={{ accentColor: 'var(--vybe-accent-primary)' }}
                      className="w-4 h-4 shrink-0"
                    />
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={creatingRoom}
                className="w-full min-h-[44px] rounded-xl vybe-adaptive-accent disabled:opacity-55 text-sm font-semibold flex items-center justify-center gap-2"
              >
                {creatingRoom ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>{t('rooms.createBtn')}</span>
              </button>
            </form>

            {/* Join Room & Your Active Rooms */}
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleJoinByCode(e)}
                className="rounded-3xl vybe-glass-floating border border-white/12 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                    <Link2 className="w-4 h-4 vybe-adaptive-text" />
                  </div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {t('rooms.joinTitle')}
                  </h2>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) =>
                      setInviteInput(e.target.value.toUpperCase())
                    }
                    placeholder={t('rooms.inviteCodePlaceholder')}
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-black/35 border border-white/15 text-sm font-mono tracking-wider text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                  />
                  <button
                    type="submit"
                    disabled={joiningRoom || !inviteInput.trim()}
                    className="min-h-[44px] px-5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-45 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shrink-0"
                  >
                    {joiningRoom && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    <span>{t('rooms.joinBtn')}</span>
                  </button>
                </div>
              </form>

              <div className="rounded-3xl vybe-glass-subtle border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 vybe-adaptive-text" />
                    <span>{t('rooms.yourRoomsTitle')}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadRoomsList()}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
                    aria-label={t('common.retry')}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${lobbyLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>

                {rooms.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-3">
                    {t('rooms.subtitle')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rooms.map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => void enterRoom(rm.id)}
                        className="w-full p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 flex items-center justify-between gap-3 text-left transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-white truncate">
                              {rm.title}
                            </p>
                            {rm.isHost && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md vybe-adaptive-subtle border font-semibold">
                                {t('rooms.hostBadge')}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                            {rm.inviteCode} ·{' '}
                            {t('rooms.participantsCount', {
                              count: rm.participants.length,
                            })}
                          </p>
                        </div>
                        <span className="text-xs font-semibold vybe-adaptive-text shrink-0">
                          {t('rooms.joinBtn')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- ACTIVE ROOM VIEW ----------------
  const roomTrack = activeRoom.playback.currentTrack;

  return (
    <div className="w-full h-full overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(4.75rem,calc(env(safe-area-inset-top,0px)+4.5rem))] pb-40 sm:pb-44">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Room Header */}
        <div className="rounded-3xl vybe-glass-floating border border-white/12 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-lg border ${
                  wsStatus === 'connected'
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                    : wsStatus === 'polling'
                      ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                      : 'bg-white/10 border-white/15 text-zinc-300'
                }`}
              >
                {wsStatus === 'connected' ? (
                  <Wifi className="w-3 h-3" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                <span>
                  {wsStatus === 'connected'
                    ? t('rooms.wsConnected')
                    : wsStatus === 'polling'
                      ? t('rooms.wsPolling')
                      : t('rooms.wsReconnecting')}
                </span>
              </span>
              <span className="text-xs font-mono text-zinc-300 bg-white/[0.06] border border-white/10 px-2.5 py-0.5 rounded-lg">
                {activeRoom.inviteCode}
              </span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
              {activeRoom.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
            >
              {copiedInvite ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{t('rooms.copyInvite')}</span>
            </button>

            <button
              type="button"
              onClick={() => setVisualMode('cinema')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl vybe-adaptive-accent text-xs font-semibold flex items-center gap-1.5"
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>{t('rooms.localCinemaBtn')}</span>
            </button>

            {activeRoom.isHost && (
              <button
                type="button"
                onClick={() => setShowPermissions((v) => !v)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  showPermissions
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/12'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>{t('rooms.permissionsTitle')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('rooms.leaveRoom')}</span>
            </button>

            {activeRoom.isHost && (
              <button
                type="button"
                onClick={() => void handleEndRoom()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-semibold text-rose-200 transition-colors"
              >
                {t('rooms.endRoom')}
              </button>
            )}
          </div>
        </div>

        {/* Host Permissions Drawer */}
        {activeRoom.isHost && showPermissions && (
          <div className="rounded-2xl vybe-glass-subtle border border-white/12 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-zinc-200">
            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04] cursor-pointer">
              <span>{t('rooms.permHostPlayback')}</span>
              <input
                type="checkbox"
                checked={activeRoom.permissions.hostControlsPlayback}
                onChange={(e) =>
                  void handleUpdatePermission({
                    hostControlsPlayback: e.target.checked,
                  })
                }
                style={{ accentColor: 'var(--vybe-accent-primary)' }}
                className="w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04] cursor-pointer">
              <span>{t('rooms.permEveryoneSuggest')}</span>
              <input
                type="checkbox"
                checked={activeRoom.permissions.allowEveryoneSuggest}
                onChange={(e) =>
                  void handleUpdatePermission({
                    allowEveryoneSuggest: e.target.checked,
                  })
                }
                style={{ accentColor: 'var(--vybe-accent-primary)' }}
                className="w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04] cursor-pointer">
              <span>{t('rooms.permEveryoneReorder')}</span>
              <input
                type="checkbox"
                checked={activeRoom.permissions.allowEveryoneReorder}
                onChange={(e) =>
                  void handleUpdatePermission({
                    allowEveryoneReorder: e.target.checked,
                  })
                }
                style={{ accentColor: 'var(--vybe-accent-primary)' }}
                className="w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04] cursor-pointer">
              <span>{t('rooms.permVoting')}</span>
              <input
                type="checkbox"
                checked={activeRoom.permissions.votingEnabled}
                onChange={(e) =>
                  void handleUpdatePermission({
                    votingEnabled: e.target.checked,
                  })
                }
                style={{ accentColor: 'var(--vybe-accent-primary)' }}
                className="w-4 h-4"
              />
            </label>
          </div>
        )}

        {/* Honest Spotify Playback Notice */}
        {!canUseSpotifyPlayback && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-2xl">
              <p className="text-xs font-semibold text-amber-200">
                {t('rooms.playbackHonestyTitle')}
              </p>
              <p className="text-[11px] text-amber-100/80 leading-relaxed">
                {t('rooms.playbackHonestyBody')}
              </p>
            </div>
            {!spotifyStatus?.authenticated && (
              <button
                type="button"
                onClick={() => void handleConnectSpotify()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl vybe-adaptive-accent text-xs font-semibold shrink-0"
              >
                {t('nav.connectSpotify')}
              </button>
            )}
          </div>
        )}

        {/* Main 2-column Layout: Stage + Participants | Shared Queue + Add */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Live Room Stage, Reactions & Participants */}
          <div className="lg:col-span-5 space-y-5">
            {/* Room Now Playing Stage + Floating Reactions */}
            <div className="relative overflow-hidden rounded-3xl vybe-glass-floating border border-white/12 p-5 space-y-4">
              {/* Floating Reactions Layer */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden z-20"
              >
                <AnimatePresence>
                  {reactions.map((rx) => {
                    const meta =
                      REACTION_BUTTONS.find((b) => b.kind === rx.kind) ||
                      REACTION_BUTTONS[0];
                    const RxIcon = meta.icon;
                    return (
                      <motion.div
                        key={rx.id}
                        initial={
                          settings.reducedMotion
                            ? { opacity: 0.9 }
                            : { opacity: 0, y: 20, scale: 0.8 }
                        }
                        animate={
                          settings.reducedMotion
                            ? { opacity: 1 }
                            : { opacity: [0, 1, 1, 0], y: -150, scale: 1.05 }
                        }
                        exit={{ opacity: 0 }}
                        transition={{ duration: 2.4, ease: 'easeOut' }}
                        style={{ left: `${rx.laneOffset}%` }}
                        className="absolute bottom-14 flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15"
                      >
                        <RxIcon className={`w-3.5 h-3.5 ${meta.accent}`} />
                        <span className="text-[10px] text-white font-medium max-w-[80px] truncate">
                          {rx.displayName}
                        </span>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-white/12 shrink-0">
                  {roomTrack?.artwork ? (
                    <img
                      src={roomTrack.artwork}
                      alt={roomTrack.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Disc3 className="w-8 h-8 text-zinc-600" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-display text-base sm:text-lg font-bold text-white truncate">
                    {roomTrack?.title || t('player.noTrackSelected')}
                  </p>
                  <p className="text-xs sm:text-sm vybe-adaptive-text truncate">
                    {roomTrack?.artistName || activeRoom.title}
                  </p>
                  {roomTrack && roomTrackDurationMs > 0 && (
                    <p className="text-[11px] tabular-nums text-zinc-400">
                      {formatTimeMs(activeRoom.playback.positionMs)} /{' '}
                      {formatTimeMs(roomTrackDurationMs)}
                    </p>
                  )}
                </div>
              </div>

              {/* Transport & Sync Row */}
              <div className="flex flex-wrap items-center gap-2">
                {canControlPlayback && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRoomTogglePlay()}
                      disabled={!roomTrack && !currentTrack}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl vybe-adaptive-accent disabled:opacity-45 text-xs font-semibold flex items-center gap-1.5"
                    >
                      {activeRoom.playback.isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" />
                      )}
                      <span>
                        {activeRoom.playback.isPlaying
                          ? t('common.pause')
                          : t('common.play')}
                      </span>
                    </button>

                    {activeRoom.queue.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void handlePlayQueueItem(activeRoom.queue[0])
                        }
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>{t('rooms.playNextInRoom')}</span>
                      </button>
                    )}
                  </>
                )}

                {canUseSpotifyPlayback && roomTrack && (
                  <button
                    type="button"
                    onClick={() => syncListenerToRoom(activeRoom, true)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('rooms.syncNow')}</span>
                  </button>
                )}
              </div>

              {/* Live Reactions Bar */}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-400 font-medium">
                  {t('rooms.reactionsLabel')}
                </span>
                <div className="flex items-center gap-1.5">
                  {REACTION_BUTTONS.map((btn) => {
                    const Icon = btn.icon;
                    return (
                      <button
                        key={btn.kind}
                        type="button"
                        onClick={() => void handleSendReaction(btn.kind)}
                        className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 flex items-center justify-center transition-transform active:scale-90"
                      >
                        <Icon className={`w-4 h-4 ${btn.accent}`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Participants List (NO emails exposed) */}
            <div className="rounded-3xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Users className="w-4 h-4 vybe-adaptive-text" />
                  <span>
                    {t('rooms.participantsCount', {
                      count: activeRoom.participants.length,
                    })}
                  </span>
                </span>
              </h2>
              <div className="space-y-2 max-h-60 overflow-y-auto vybe-scroll pr-1">
                {activeRoom.participants.map((p) => {
                  const statusText =
                    p.status === 'connected'
                      ? t('rooms.statusConnected')
                      : p.status === 'waiting_playback'
                        ? t('rooms.statusWaiting')
                        : p.status === 'playback_unavailable'
                          ? t('rooms.statusUnavailable')
                          : t('rooms.statusOffline');
                  return (
                    <div
                      key={p.userId}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/8"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          style={{ backgroundColor: p.avatarColor || '#334155' }}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden"
                        >
                          {p.avatarUpdatedAt > 0 ? (
                            <img
                              src={`/api/auth/avatar/${encodeURIComponent(
                                p.userId
                              )}?v=${p.avatarUpdatedAt}`}
                              alt={p.displayName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            p.displayName.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-semibold text-white truncate">
                              {p.displayName}
                            </p>
                            {p.isHost && (
                              <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                            )}
                          </div>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {statusText}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Shared Queue & Add Tracks */}
          <div className="lg:col-span-7 space-y-5">
            {/* Shared Queue */}
            <div className="rounded-3xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  {t('rooms.sharedQueueTitle')} ({activeRoom.queue.length})
                </h2>
              </div>

              {activeRoom.queue.length === 0 ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  {t('rooms.emptyQueue')}
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto vybe-scroll pr-1">
                  {activeRoom.queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/8 hover:bg-white/[0.08] transition-colors"
                    >
                      <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                        {item.track.artwork ? (
                          <img
                            src={item.track.artwork}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Disc3 className="w-4 h-4 text-zinc-500" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-medium text-white truncate">
                          {item.track.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {item.track.artistName} ·{' '}
                          {t('rooms.suggestedBy', { name: item.addedByName })}
                          {item.moodId
                            ? ` · ${t(`moods.${item.moodId}.name` as TranslationKey)}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {activeRoom.permissions.votingEnabled && (
                          <button
                            type="button"
                            onClick={() => void handleVoteQueueItem(item.id)}
                            className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-semibold tabular-nums flex items-center gap-1 transition-colors ${
                              item.votedByMe
                                ? 'vybe-adaptive-subtle'
                                : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/12'
                            }`}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                            <span>{item.votes}</span>
                          </button>
                        )}

                        {canControlPlayback && (
                          <button
                            type="button"
                            onClick={() => void handlePlayQueueItem(item)}
                            aria-label={t('common.play')}
                            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}

                        {canReorder && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveQueueItem(idx, -1)}
                              className="min-w-[30px] min-h-[34px] rounded-lg hover:bg-white/10 disabled:opacity-30 text-zinc-300 flex items-center justify-center"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeRoom.queue.length - 1}
                              onClick={() => void handleMoveQueueItem(idx, 1)}
                              className="min-w-[30px] min-h-[34px] rounded-lg hover:bg-white/10 disabled:opacity-30 text-zinc-300 flex items-center justify-center"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {(activeRoom.isHost ||
                          item.addedByUserId === user?.id) && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveQueueItem(item.id)}
                            aria-label={t('common.remove')}
                            className="min-w-[34px] min-h-[34px] rounded-xl hover:bg-rose-500/20 text-zinc-400 hover:text-rose-200 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add Tracks Panel (Search + Mood Engine Picker) */}
            {canSuggest && (
              <div className="rounded-3xl vybe-glass-subtle border border-white/10 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-white">
                    {t('rooms.addTracksTitle')}
                  </h3>

                  <div className="inline-flex rounded-xl bg-black/30 border border-white/10 p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setAddTab('search')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        addTab === 'search'
                          ? 'vybe-adaptive-selected'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>{t('nav.search')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddTab('moods')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        addTab === 'moods'
                          ? 'vybe-adaptive-selected'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t('moods.tabMoods')}</span>
                    </button>
                  </div>
                </div>

                {addTab === 'search' ? (
                  <div className="space-y-3">
                    <form
                      onSubmit={(e) => void handleSearchTracks(e)}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('rooms.searchPlaceholder')}
                        className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-black/35 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                      />
                      <button
                        type="submit"
                        disabled={searching || !searchQuery.trim()}
                        className="min-h-[42px] px-4 rounded-xl vybe-adaptive-accent disabled:opacity-45 text-xs font-semibold flex items-center gap-1.5"
                      >
                        {searching ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Search className="w-4 h-4" />
                        )}
                        <span>{t('nav.search')}</span>
                      </button>
                    </form>

                    {searchResults.length > 0 && (
                      <div className="space-y-1.5 max-h-64 overflow-y-auto vybe-scroll pr-1">
                        {searchResults.slice(0, 15).map((tr) => (
                          <div
                            key={tr.id}
                            className="flex items-center gap-3 p-2 rounded-xl bg-white/[0.03] border border-white/8"
                          >
                            <img
                              src={tr.artwork}
                              alt=""
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-white truncate">
                                {tr.title}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                {tr.artistName}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={addingTrackId === tr.id}
                              onClick={() => void handleAddToRoomQueue(tr)}
                              className="min-h-[34px] px-3 py-1 rounded-xl vybe-adaptive-accent disabled:opacity-50 text-xs font-semibold flex items-center gap-1 shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{t('playlist.addBtn')}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <MoodEnginePanel
                    compactRoomPicker
                    onAddTrackToRoom={handleAddToRoomQueue}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
