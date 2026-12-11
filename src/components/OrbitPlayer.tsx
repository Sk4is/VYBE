import { Disc3, Pause, Play } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlaybackTime, useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  fetchSpotifyAlbum,
  fetchSpotifyArtistProfile,
  fetchSpotifyPlaylist,
} from '../services/spotifyProvider';
import { Track } from '../types/music';
import { ArtworkImage } from './ArtworkImage';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

interface OrbitTrackNode {
  track: Track;
  queueIdx: number;
  contextIdx: number;
}

function OrbitProgressRing({
  duration,
  glowRgb,
  seek,
  ariaLabel,
  disabled = false,
}: {
  duration: number;
  glowRgb: [number, number, number];
  seek: (seconds: number) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const currentTime = usePlaybackTime(true, 180);
  const progress =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const ringRadius = 92;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - progress);
  const [r, g, b] = glowRgb;

  const handleRingClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (disabled || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    seek((angle / (Math.PI * 2)) * duration);
  };

  return (
    <svg
      viewBox="0 0 200 200"
      onClick={handleRingClick}
      role="slider"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      className={`absolute inset-0 w-full h-full -rotate-90 ${disabled ? 'cursor-default' : 'cursor-pointer'}`}
    >
      <circle
        cx="100"
        cy="100"
        r={ringRadius}
        fill="none"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="3.5"
      />
      <circle
        cx="100"
        cy="100"
        r={ringRadius}
        fill="none"
        stroke="rgb(var(--vybe-accent))"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        style={{
          filter: `drop-shadow(0 0 8px rgba(${r}, ${g}, ${b}, 0.78))`,
          transition: 'stroke-dashoffset 180ms linear',
        }}
      />
    </svg>
  );
}

export function OrbitPlayer() {
  const {
    currentTrack,
    adState,
    activePalette,
    isPlaying,
    togglePlay,
    duration,
    seek,
    queue,
    queueIndex,
    getTrackById,
    registerTracks,
    playQueueIndex,
    playTrackList,
    playlists,
    lastPlaylistContext,
    homeFeed,
    spotifyStatus,
    navigateTo,
    settings,
  } = useVybe();
  const { t } = useTranslation();
  const isAdActive = adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;

  const [albumContextTracks, setAlbumContextTracks] = useState<Track[]>([]);
  const [artistContextTracks, setArtistContextTracks] = useState<Track[]>([]);
  const [playlistContextTracks, setPlaylistContextTracks] = useState<Track[]>([]);
  const [loadingContext, setLoadingContext] = useState(false);
  const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null);
  const [focusedRingIndex, setFocusedRingIndex] = useState<number>(0);

  const fetchedAlbumKeyRef = useRef<string | null>(null);
  const fetchedArtistKeyRef = useRef<string | null>(null);
  const fetchedPlaylistKeyRef = useRef<string | null>(null);

  // Resolve current queue tracks
  const resolvedQueueTracks = useMemo(() => {
    const out: Array<{ track: Track; queueIdx: number }> = [];
    const seen = new Set<string>();
    for (let i = 0; i < queue.length; i++) {
      const tr = getTrackById(queue[i]);
      if (tr && !seen.has(tr.id)) {
        seen.add(tr.id);
        out.push({ track: tr, queueIdx: i });
      }
    }
    return out;
  }, [queue, getTrackById]);

  // Load Spotify playlist tracks if active playlist context is Spotify and queue has < 2 items
  useEffect(() => {
    if (
      resolvedQueueTracks.length >= 2 ||
      lastPlaylistContext?.kind !== 'spotify' ||
      !spotifyStatus?.authenticated
    ) {
      return;
    }
    const plId = lastPlaylistContext.id;
    if (!plId || fetchedPlaylistKeyRef.current === plId) return;

    const controller = new AbortController();
    setLoadingContext(true);
    fetchSpotifyPlaylist(plId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        fetchedPlaylistKeyRef.current = plId;
        if (res.tracks.length > 0) {
          registerTracks(res.tracks);
          setPlaylistContextTracks(res.tracks);
        }
      })
      .catch(() => {
        // Ignore transient fetch errors
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingContext(false);
      });

    return () => controller.abort();
  }, [
    resolvedQueueTracks.length,
    lastPlaylistContext,
    spotifyStatus?.authenticated,
    registerTracks,
  ]);

  // If queue only has 1 track (e.g. direct single search play), hydrate real tracks from its album & artist
  useEffect(() => {
    const albumId = currentTrack?.albumId || '';
    if (!albumId.startsWith('sp-alb-') || !spotifyStatus?.authenticated) {
      setAlbumContextTracks([]);
      return;
    }
    if (resolvedQueueTracks.length >= 3) return;
    if (fetchedAlbumKeyRef.current === albumId) return;

    const controller = new AbortController();
    setLoadingContext(true);
    fetchSpotifyAlbum(albumId, controller.signal)
      .then((alb) => {
        if (controller.signal.aborted) return;
        fetchedAlbumKeyRef.current = albumId;
        if (alb.tracks.length > 0) {
          registerTracks(alb.tracks);
          setAlbumContextTracks(alb.tracks);
        }
      })
      .catch(() => {
        // Ignore album lookup error
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingContext(false);
      });

    return () => controller.abort();
  }, [
    currentTrack?.albumId,
    resolvedQueueTracks.length,
    spotifyStatus?.authenticated,
    registerTracks,
  ]);

  useEffect(() => {
    if (!currentTrack || !spotifyStatus?.authenticated) {
      setArtistContextTracks([]);
      return;
    }
    const queueAndAlbumCount = new Set([
      ...resolvedQueueTracks.map((r) => r.track.id),
      ...albumContextTracks.map((t) => t.id),
    ]).size;
    if (queueAndAlbumCount >= 4) return;

    const artistKey = currentTrack.artistId || currentTrack.artistName;
    if (!artistKey || fetchedArtistKeyRef.current === artistKey) return;

    const controller = new AbortController();
    fetchSpotifyArtistProfile(
      {
        id: currentTrack.artistId?.startsWith('sp-art-')
          ? currentTrack.artistId
          : undefined,
        name: currentTrack.artistName || undefined,
      },
      controller.signal
    )
      .then((prof) => {
        if (controller.signal.aborted) return;
        fetchedArtistKeyRef.current = artistKey;
        if (prof.popularTracks.length > 0) {
          registerTracks(prof.popularTracks);
          setArtistContextTracks(prof.popularTracks);
        }
      })
      .catch(() => {
        // Ignore artist lookup error
      });

    return () => controller.abort();
  }, [
    currentTrack,
    resolvedQueueTracks,
    albumContextTracks,
    spotifyStatus?.authenticated,
    registerTracks,
  ]);

  // Build real contextual track pool (Queue -> Active Playlist -> Album/Artist -> Spotify Home Feed)
  const { contextTracks, contextLabel } = useMemo(() => {
    const localPlaylistTracks: Track[] =
      lastPlaylistContext?.kind === 'local'
        ? (
            playlists.find((p) => p.id === lastPlaylistContext.id)?.trackIds ||
            []
          )
            .map((id) => getTrackById(id))
            .filter((t): t is Track => Boolean(t))
        : [];

    const activePlaylist =
      localPlaylistTracks.length > 0
        ? localPlaylistTracks
        : playlistContextTracks;

    // 1. Prefer active queue when it holds multiple tracks
    if (resolvedQueueTracks.length >= 2) {
      const merged: Track[] = resolvedQueueTracks.map((r) => r.track);
      const label =
        lastPlaylistContext?.title
          ? `${t('nowPlaying.title')} · ${lastPlaylistContext.title}`
          : currentTrack?.albumTitle
            ? `${t('nav.queue')} · ${currentTrack.albumTitle}`
            : t('queue.title');
      return { contextTracks: merged, contextLabel: label };
    }

    // 2. Active playlist when current track belongs to it or queue is small
    if (activePlaylist.length >= 2) {
      const plTitle =
        lastPlaylistContext?.title ||
        playlists.find((p) => p.id === lastPlaylistContext?.id)?.name ||
        t('common.playlist');
      return {
        contextTracks: activePlaylist,
        contextLabel: `${t('common.playlist')} · ${plTitle}`,
      };
    }

    // 3. Album + artist tracks surrounding current track
    if (currentTrack) {
      const seen = new Set<string>([currentTrack.id]);
      const combined: Track[] = [currentTrack];
      for (const t of albumContextTracks) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          combined.push(t);
        }
      }
      for (const t of artistContextTracks) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          combined.push(t);
        }
      }
      if (combined.length >= 2) {
        return {
          contextTracks: combined,
          contextLabel:
            albumContextTracks.length >= 2 && currentTrack.albumTitle
              ? currentTrack.albumTitle
              : currentTrack.artistName,
        };
      }
      return {
        contextTracks: combined,
        contextLabel: currentTrack.albumTitle || currentTrack.artistName,
      };
    }

    // 4. Cold-start fallback from user's real Spotify Home feed (never demo data)
    const feedTracks =
      homeFeed?.recentlyPlayed && homeFeed.recentlyPlayed.length > 0
        ? homeFeed.recentlyPlayed
        : homeFeed?.topTracks ?? [];
    if (feedTracks.length > 0) {
      return {
        contextTracks: feedTracks,
        contextLabel:
          homeFeed?.recentlyPlayed && homeFeed.recentlyPlayed.length > 0
            ? t('home.recentlyPlayed')
            : t('home.topTracks'),
      };
    }

    return { contextTracks: [] as Track[], contextLabel: t('orbit.emptyTitle') };
  }, [
    resolvedQueueTracks,
    lastPlaylistContext,
    playlists,
    playlistContextTracks,
    getTrackById,
    currentTrack,
    albumContextTracks,
    artistContextTracks,
    homeFeed?.recentlyPlayed,
    homeFeed?.topTracks,
    t,
  ]);

  // Select center track + up to 8 surrounding orbit nodes with zero overlap
  const centerTrack = currentTrack ?? contextTracks[0] ?? null;

  const surroundingNodes: OrbitTrackNode[] = useMemo(() => {
    if (contextTracks.length === 0) return [];
    const centerId = centerTrack?.id ?? null;

    // Prioritize tracks centered near the active queue cursor if playing a large playlist/album
    const activeIdx = centerId
      ? contextTracks.findIndex((t) => t.id === centerId)
      : 0;
    const ordered: Array<{ track: Track; contextIdx: number }> = [];
    const total = contextTracks.length;
    const startOffset = activeIdx >= 0 ? activeIdx + 1 : 0;

    for (let step = 0; step < total; step++) {
      const idx = (startOffset + step) % total;
      const tr = contextTracks[idx];
      if (!tr || tr.id === centerId) continue;
      if (ordered.some((o) => o.track.id === tr.id)) continue;
      ordered.push({ track: tr, contextIdx: idx });
      if (ordered.length >= 8) break;
    }

    return ordered.map(({ track, contextIdx }) => {
      const qIdx = queue.indexOf(track.id);
      return { track, queueIdx: qIdx, contextIdx };
    });
  }, [contextTracks, centerTrack?.id, queue]);

  useEffect(() => {
    if (focusedRingIndex >= surroundingNodes.length) {
      setFocusedRingIndex(0);
    }
  }, [focusedRingIndex, surroundingNodes.length]);

  // Measure orbital field container and outer section cleanly for responsive ring radius & zero overflow
  const sectionRef = useRef<HTMLElement | null>(null);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const [fieldSizePx, setFieldSizePx] = useState<number>(380);
  const [sectionBounds, setSectionBounds] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const sec = sectionRef.current;
    if (!sec || typeof ResizeObserver === 'undefined') return;
    const updateSec = () => {
      const rect = sec.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        setSectionBounds((prev) =>
          prev && Math.abs(prev.width - w) <= 2 && Math.abs(prev.height - h) <= 2
            ? prev
            : { width: w, height: h }
        );
      }
    };
    updateSec();
    const ro = new ResizeObserver(updateSec);
    ro.observe(sec);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const minSide = Math.min(rect.width, rect.height);
      if (minSide > 140) {
        setFieldSizePx(minSide);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleSelectOrbitTrack = useCallback(
    (node: OrbitTrackNode) => {
      if (isAdActive) return;
      if (
        node.queueIdx >= 0 &&
        node.queueIdx < queue.length &&
        queue[node.queueIdx] === node.track.id
      ) {
        playQueueIndex(node.queueIdx);
        return;
      }
      if (contextTracks.length > 0) {
        playTrackList(contextTracks, node.contextIdx);
      }
    },
    [isAdActive, queue, playQueueIndex, contextTracks, playTrackList]
  );

  const handleWheelKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (isAdActive || surroundingNodes.length === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedRingIndex((prev) => (prev + 1) % surroundingNodes.length);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedRingIndex(
        (prev) => (prev - 1 + surroundingNodes.length) % surroundingNodes.length
      );
    } else if (e.key === 'Enter') {
      const target = surroundingNodes[focusedRingIndex];
      if (target) {
        e.preventDefault();
        handleSelectOrbitTrack(target);
      }
    }
  };

  const centerArtwork = isAdActive
    ? ''
    : centerTrack?.officialArtwork || centerTrack?.artwork || '';
  const centerTitle = isAdActive
    ? adState.label || t('player.adPlaying')
    : centerTrack?.title || t('player.readyToPlay');
  const [r, g, b] = activePalette.glow;

  // Compute matched orbital dimensions so top/bottom radial labels stay cleanly inside the field
  // without colliding with contextLabel above, central metadata below, or adjacent ring covers.
  const isCompactField = fieldSizePx < 360;
  const nodeSizePx = fieldSizePx < 290 ? 38 : fieldSizePx < 330 ? 42 : isCompactField ? 46 : 52;
  const centerRingPx = Math.round(
    Math.max(122, Math.min(200, fieldSizePx * 0.43))
  );
  const centerArtPx = Math.round(centerRingPx * 0.79);
  const minSafeRadius = centerRingPx / 2 + nodeSizePx / 2 + (isCompactField ? 10 : 16);
  const maxSafeRadiusForLabels =
    fieldSizePx / 2 - nodeSizePx / 2 - (isCompactField ? 6 : 38);
  const radiusPx = Math.round(
    Math.max(
      minSafeRadius,
      Math.min(158, fieldSizePx * 0.36, maxSafeRadiusForLabels)
    )
  );

  const hoveredNode = hoveredTrackId
    ? surroundingNodes.find((n) => n.track.id === hoveredTrackId) ?? null
    : null;

  const showRadialLabels =
    !sectionBounds || (sectionBounds.width >= 520 && sectionBounds.height >= 360);
  const maxFieldBySection = sectionBounds
    ? Math.max(
        196,
        Math.min(
          sectionBounds.width - 28,
          sectionBounds.height - (sectionBounds.height < 410 ? 78 : 92)
        )
      )
    : null;

  void queueIndex;

  return (
    <section
      ref={sectionRef}
      aria-label={t('orbit.emptyTitle')}
      tabIndex={0}
      onKeyDown={handleWheelKeyDown}
      className="w-full h-full flex flex-col items-center justify-center relative select-none px-4 py-2 overflow-visible focus:outline-none"
    >
      {/* Context Micro-Label (dedicated vertical clearance above orbital labels) */}
      <p
        className={`text-[10px] uppercase tracking-[0.2em] text-zinc-300/80 ${
          sectionBounds && sectionBounds.height < 380 ? 'mb-1.5' : 'mb-3 sm:mb-3.5'
        } truncate max-w-[min(86vw,380px)] text-center shrink-0`}
        style={{ textShadow: '0 2px 8px rgba(0,0,0,0.85)' }}
      >
        {isAdActive
          ? t('player.adControlsDisabled')
          : hoveredNode
            ? `${t('queue.upNext')} · ${hoveredNode.track.title}`
            : contextLabel}
      </p>

      {/* Orbital Field Container */}
      <div
        ref={fieldRef}
        className="relative w-[min(320px,78vw,44vh)] h-[min(320px,78vw,44vh)] sm:w-[min(430px,46vw,52vh)] sm:h-[min(430px,46vw,52vh)] flex items-center justify-center shrink-0 overflow-visible"
        style={
          maxFieldBySection !== null
            ? {
                maxWidth: `${maxFieldBySection}px`,
                maxHeight: `${maxFieldBySection}px`,
              }
            : undefined
        }
      >
        {/* Subtle orbital halo rings */}
        <div
          aria-hidden="true"
          className="absolute inset-5 rounded-full border border-white/[0.09] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-14 rounded-full border border-white/[0.05] pointer-events-none"
        />

        {/* Ambient radial glow synced to activePalette */}
        <div
          aria-hidden="true"
          className="absolute w-56 sm:w-64 h-56 sm:h-64 rounded-full blur-3xl pointer-events-none transition-colors duration-700"
          style={{
            background: `radial-gradient(circle, rgba(${r}, ${g}, ${b}, 0.44) 0%, rgba(var(--vybe-primary), 0.16) 58%, transparent 80%)`,
          }}
        />

        {/* Surrounding Playable Spotify Track Nodes */}
        {surroundingNodes.map((node, i) => {
          const count = surroundingNodes.length;
          const stepRad = (Math.PI * 2) / Math.max(1, count);
          const angle = -Math.PI / 2 + i * stepRad;
          const x = Math.cos(angle) * radiusPx;
          const y = Math.sin(angle) * radiusPx;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);

          const isHovered = hoveredTrackId === node.track.id;
          const isKeyboardFocused = focusedRingIndex === i;

          // Position readable labels radially outward with dedicated vertical clearance
          let labelPlacementClass =
            'left-full ml-2.5 top-1/2 -translate-y-1/2 text-left items-start max-w-[106px] md:max-w-[126px] lg:max-w-[144px]';
          if (cosA > 0.28) {
            labelPlacementClass =
              'left-full ml-2.5 top-1/2 -translate-y-1/2 text-left items-start max-w-[106px] md:max-w-[126px] lg:max-w-[144px]';
          } else if (cosA < -0.28) {
            labelPlacementClass =
              'right-full mr-2.5 top-1/2 -translate-y-1/2 text-right items-end max-w-[106px] md:max-w-[126px] lg:max-w-[144px]';
          } else if (sinA < 0) {
            labelPlacementClass =
              'bottom-full mb-1.5 left-1/2 -translate-x-1/2 text-center items-center max-w-[132px] md:max-w-[152px] lg:max-w-[168px]';
          } else {
            labelPlacementClass =
              'top-full mt-1.5 left-1/2 -translate-x-1/2 text-center items-center max-w-[132px] md:max-w-[152px] lg:max-w-[168px]';
          }

          return (
            <motion.div
              key={node.track.id}
              initial={false}
              animate={{
                x,
                y,
                scale: isHovered ? 1.12 : 1,
                opacity: isHovered ? 1 : 0.9,
              }}
              transition={
                settings.reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 220, damping: 24 }
              }
              className={`absolute flex items-center justify-center ${
                isHovered ? 'z-40' : isKeyboardFocused ? 'z-25' : 'z-20'
              }`}
            >
              <button
                type="button"
                disabled={isAdActive}
                onClick={() => handleSelectOrbitTrack(node)}
                onMouseEnter={() => {
                  if (isAdActive) return;
                  setHoveredTrackId(node.track.id);
                  setFocusedRingIndex(i);
                }}
                onMouseLeave={() => setHoveredTrackId(null)}
                onFocus={() => setFocusedRingIndex(i)}
                aria-label={`Play ${node.track.title} by ${node.track.artistName}`}
                className={`group relative rounded-full overflow-hidden transition-all duration-200 ${
                  isAdActive
                    ? 'opacity-45 cursor-not-allowed ring-1 ring-white/15'
                    : isHovered
                      ? 'cursor-pointer ring-2 ring-white shadow-2xl'
                      : isKeyboardFocused
                        ? 'cursor-pointer ring-2 ring-white/65 shadow-xl'
                        : 'cursor-pointer ring-1 ring-white/30 shadow-lg hover:ring-white/80'
                }`}
                style={{
                  width: nodeSizePx,
                  height: nodeSizePx,
                  boxShadow: isHovered
                    ? `0 12px 28px rgba(0,0,0,0.8), 0 0 22px rgba(${r}, ${g}, ${b}, 0.65)`
                    : '0 8px 20px rgba(0,0,0,0.65)',
                }}
              >
                <ArtworkImage
                  src={node.track.artwork}
                  alt={node.track.title}
                  fallbackLabel={node.track.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                </span>
              </button>

              {/* Non-overlapping outward track label */}
              {showRadialLabels && (
                <button
                  type="button"
                  disabled={isAdActive}
                  onClick={() => handleSelectOrbitTrack(node)}
                  onMouseEnter={() => {
                    if (isAdActive) return;
                    setHoveredTrackId(node.track.id);
                    setFocusedRingIndex(i);
                  }}
                  onMouseLeave={() => setHoveredTrackId(null)}
                  className={`hidden sm:flex flex-col absolute pointer-events-auto w-max min-w-0 px-1.5 py-0.5 rounded-lg transition-colors duration-200 ${
                    isAdActive ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isHovered ? 'bg-black/45 backdrop-blur-sm' : 'bg-transparent'
                  } ${labelPlacementClass}`}
                  style={{
                    textShadow:
                      '0 2px 10px rgba(0, 0, 0, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95)',
                  }}
                >
                <span
                  className={`block w-full text-[11px] font-semibold leading-tight truncate ${
                    isHovered ? 'text-white' : 'text-zinc-100/90'
                  }`}
                >
                  {node.track.title}
                </span>
                  <span className="block w-full text-[9.5px] text-zinc-300/75 leading-tight truncate">
                    {node.track.artistName}
                  </span>
                </button>
              )}
            </motion.div>
          );
        })}

        {/* Central Circular Artwork + Optional Progress Ring */}
        <div
          className="relative flex items-center justify-center z-30"
          style={{ width: centerRingPx, height: centerRingPx }}
        >
          {settings.orbitProgressRing && (
            <OrbitProgressRing
              duration={
                isAdActive
                  ? adState.durationSec > 0
                    ? adState.durationSec
                    : 30
                  : duration
              }
              glowRgb={activePalette.glow}
              seek={seek}
              ariaLabel={
                isAdActive ? t('player.adControlsDisabled') : t('orbit.dragScrub')
              }
              disabled={isAdActive}
            />
          )}

          <button
            type="button"
            disabled={adPauseBlocked}
            onClick={() => {
              if (isAdActive) {
                if (!adPauseBlocked) togglePlay();
                return;
              }
              if (currentTrack) {
                togglePlay();
              } else if (centerTrack) {
                playTrackList(contextTracks, 0);
              } else {
                navigateTo('search');
              }
            }}
            aria-label={
              isAdActive
                ? centerTitle
                : currentTrack
                  ? isPlaying
                    ? t('orbit.centerPause')
                    : t('orbit.centerPlay')
                  : centerTrack
                    ? `${t('common.play')} ${centerTrack.title}`
                    : t('player.searchSpotifyCta')
            }
            className={`group relative rounded-full overflow-hidden ring-2 ring-white/35 shadow-2xl transition-transform bg-zinc-950/80 flex items-center justify-center ${
              adPauseBlocked
                ? 'cursor-default'
                : 'hover:scale-[1.03] cursor-pointer'
            }`}
            style={{
              width: centerArtPx,
              height: centerArtPx,
              boxShadow: `0 24px 55px -10px rgba(0,0,0,0.88), 0 0 46px -8px rgba(${r}, ${g}, ${b}, 0.6)`,
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={isAdActive ? 'spotify-ad' : centerTrack?.id || 'idle'}
                initial={
                  settings.reducedMotion ? false : { opacity: 0.4, scale: 0.94 }
                }
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  settings.reducedMotion
                    ? undefined
                    : { opacity: 0.4, scale: 0.94 }
                }
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                {isAdActive ? (
                  <SpotifyAdArtwork variant="card" className="w-full h-full" />
                ) : centerArtwork ? (
                  <ArtworkImage
                    src={centerArtwork}
                    alt={centerTitle}
                    className={`w-full h-full object-cover ${
                      isPlaying && !settings.reducedMotion
                        ? 'animate-[spin_30s_linear_infinite]'
                        : ''
                    }`}
                  />
                ) : (
                  <Disc3
                    className={`w-10 h-10 text-zinc-400 ${
                      loadingContext ? 'animate-spin' : ''
                    }`}
                  />
                )}
              </motion.div>
            </AnimatePresence>

            {!adPauseBlocked && (
              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="w-11 h-11 rounded-full bg-black/65 backdrop-blur-md flex items-center justify-center border border-white/25">
                  {isPlaying && (isAdActive || currentTrack?.id === centerTrack?.id) ? (
                    <Pause className="w-5 h-5 text-white fill-white" />
                  ) : (
                    <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                  )}
                </div>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Central Track Metadata & Playback State */}
      <div className="mt-3 sm:mt-3.5 text-center w-[min(88vw,28rem)] max-w-md px-3 shrink-0">
        <div className="flex items-center justify-center gap-2 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isPlaying && (isAdActive || currentTrack)
                ? 'bg-emerald-400'
                : currentTrack
                  ? 'bg-amber-300/80'
                  : 'bg-zinc-500'
            }`}
          />
          <p className="font-display text-base sm:text-lg font-semibold text-white truncate drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            {centerTitle}
          </p>
        </div>
        <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-200/85 min-w-0 mt-0.5">
          {isAdActive ? (
            <span className="truncate">{t('player.adSubtitleSpotify')}</span>
          ) : (
            <>
              {centerTrack ? (
                <button
                  type="button"
                  onClick={() =>
                    navigateTo('artist', {
                      artistId: centerTrack.artistId || undefined,
                      artistName: centerTrack.artistName,
                    })
                  }
                  className="hover:text-white hover:underline underline-offset-2 truncate min-w-0"
                >
                  {centerTrack.artistName}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="hover:text-white hover:underline underline-offset-2 truncate min-w-0"
                >
                  {t('orbit.emptyBody')}
                </button>
              )}
              {centerTrack?.albumTitle && (
                <>
                  <span className="text-zinc-500 shrink-0">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (centerTrack.albumId?.startsWith('sp-alb-')) {
                        navigateTo('album', { albumId: centerTrack.albumId });
                      }
                    }}
                    className="inline-flex items-center gap-1 text-zinc-300/80 hover:text-white truncate min-w-0 transition-colors"
                  >
                    <Disc3 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{centerTrack.albumTitle}</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
