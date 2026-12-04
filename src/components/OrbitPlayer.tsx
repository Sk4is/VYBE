import { Disc3, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { fetchSpotifyAlbum } from '../services/spotifyProvider';
import { ArtworkImage } from './ArtworkImage';

export function OrbitPlayer() {
  const {
    currentTrack,
    activePalette,
    isPlaying,
    togglePlay,
    currentTime,
    duration,
    seek,
    carouselEntries,
    carouselIndex,
    setCarouselIndex,
    navigateTo,
    settings,
    artistReleasesLoading,
  } = useVybe();

  const total = carouselEntries.length;
  const safeIndex =
    total > 0 ? ((carouselIndex % total) + total) % total : 0;

  // Build a centered circular window of up to 10 entries so the active release is ALWAYS visible
  const orbitWindow = useMemo(() => {
    if (total === 0) return [];
    const maxNodes = Math.min(10, total);
    if (total <= 10) {
      return carouselEntries.map((entry, origIndex) => ({
        entry,
        origIndex,
      }));
    }
    const start = safeIndex - Math.floor(maxNodes / 2);
    const items: Array<{
      entry: (typeof carouselEntries)[number];
      origIndex: number;
    }> = [];
    for (let i = 0; i < maxNodes; i++) {
      const origIndex = (((start + i) % total) + total) % total;
      items.push({ entry: carouselEntries[origIndex], origIndex });
    }
    return items;
  }, [carouselEntries, safeIndex, total]);

  const focusedItem = carouselEntries[safeIndex] ?? null;

  // Fallback Spotify album artwork lookup with AbortController + monotonic request guard
  const [fallbackArtwork, setFallbackArtwork] = useState<string>('');
  const artworkReqIdRef = useRef<number>(0);

  useEffect(() => {
    const directArt =
      currentTrack?.officialArtwork || currentTrack?.artwork || '';
    if (directArt || !currentTrack?.albumId?.startsWith('sp-alb-')) {
      setFallbackArtwork('');
      return;
    }

    const reqId = ++artworkReqIdRef.current;
    const controller = new AbortController();
    fetchSpotifyAlbum(currentTrack.albumId, controller.signal)
      .then((alb) => {
        if (controller.signal.aborted || artworkReqIdRef.current !== reqId) {
          return;
        }
        if (alb.artwork) {
          setFallbackArtwork(alb.artwork);
        }
      })
      .catch(() => {
        // Ignore fallback failure
      });

    return () => controller.abort();
  }, [
    currentTrack?.id,
    currentTrack?.artwork,
    currentTrack?.officialArtwork,
    currentTrack?.albumId,
  ]);

  // Measure orbital field width to scale radius cleanly across screen sizes without clipping
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const [fieldSizePx, setFieldSizePx] = useState<number>(380);

  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        const minSide = Math.min(rect.width, rect.height);
        if (minSide > 180) {
          setFieldSizePx(minSide);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const progress =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  // SVG circular progress ring geometry
  const ringRadius = 92;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - progress);

  const handleRingClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!settings.orbitProgressRing || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const ratio = angle / (Math.PI * 2);
    seek(ratio * duration);
  };

  const centerArtwork =
    currentTrack?.officialArtwork ||
    currentTrack?.artwork ||
    fallbackArtwork ||
    focusedItem?.artwork ||
    '';

  const centerTitle = currentTrack?.title || focusedItem?.title || 'Ready to Play';
  const radiusPx = Math.max(114, Math.min(162, fieldSizePx * 0.4));
  const [r, g, b] = activePalette.glow;

  const openAlbumView = (albumId?: string) => {
    if (albumId && albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId });
    }
  };

  return (
    <section
      aria-label="Orbit Player radial stage"
      className="w-full h-full flex flex-col items-center justify-center relative select-none px-2"
    >
      {/* Orbital Field Container */}
      <div
        ref={fieldRef}
        className="relative w-[min(340px,82vw,46vh)] h-[min(340px,82vw,46vh)] sm:w-[min(410px,46vw,52vh)] sm:h-[min(410px,46vw,52vh)] flex items-center justify-center shrink-0"
      >
        {/* Subtle orbital halo rings */}
        <div
          aria-hidden="true"
          className="absolute inset-5 rounded-full border border-white/[0.08] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-14 rounded-full border border-white/[0.06] pointer-events-none"
        />

        {/* Ambient radial glow synced to activePalette */}
        <div
          aria-hidden="true"
          className="absolute w-56 h-56 rounded-full blur-3xl pointer-events-none transition-colors duration-700"
          style={{
            background: `radial-gradient(circle, rgba(${r}, ${g}, ${b}, 0.42) 0%, rgba(var(--vybe-primary), 0.16) 55%, transparent 78%)`,
          }}
        />

        {/* Interactive Radial Release Nodes */}
        {orbitWindow.map(({ entry, origIndex }) => {
          const count = orbitWindow.length;
          const stepRad = (Math.PI * 2) / Math.max(1, count);
          const focusedPos = orbitWindow.findIndex(
            (n) => n.origIndex === safeIndex
          );
          const windowPos = orbitWindow.findIndex(
            (n) => n.origIndex === origIndex
          );
          const relOffset = windowPos - (focusedPos === -1 ? 0 : focusedPos);
          const angle = -Math.PI / 2 + relOffset * stepRad;
          const x = Math.cos(angle) * radiusPx;
          const y = Math.sin(angle) * radiusPx;
          const isFocused = origIndex === safeIndex;

          return (
            <motion.button
              key={entry.id}
              type="button"
              initial={false}
              animate={{
                x,
                y,
                scale: isFocused ? 1.18 : 0.88,
                opacity: isFocused ? 1 : 0.78,
              }}
              whileHover={{ scale: isFocused ? 1.24 : 1.04, opacity: 1 }}
              transition={
                settings.reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 210, damping: 24 }
              }
              onClick={() => {
                if (!isFocused) {
                  setCarouselIndex(origIndex);
                } else if (
                  entry.kind === 'spotify-album' &&
                  entry.spotifyAlbum
                ) {
                  navigateTo('album', { albumId: entry.spotifyAlbum.id });
                } else if (currentTrack) {
                  togglePlay();
                } else {
                  navigateTo('search');
                }
              }}
              title={`${entry.title} · ${entry.subtitle}`}
              aria-label={
                isFocused
                  ? `Open ${entry.title}`
                  : `Rotate ${entry.title} to focus`
              }
              className={`absolute w-11 h-11 sm:w-13 sm:h-13 rounded-full overflow-hidden shadow-xl cursor-pointer transition-shadow ${
                isFocused
                  ? 'ring-2 ring-white/90 z-20'
                  : entry.isCurrentRelease
                    ? 'ring-2 ring-amber-300/70 z-15'
                    : 'ring-1 ring-white/25 z-10'
              }`}
              style={{
                boxShadow: isFocused
                  ? `0 10px 26px rgba(0,0,0,0.75), 0 0 22px rgba(${r}, ${g}, ${b}, 0.55)`
                  : '0 8px 18px rgba(0,0,0,0.6)',
              }}
            >
              <ArtworkImage
                src={entry.artwork}
                alt={entry.title}
                fallbackLabel={entry.title}
                className="w-full h-full object-cover"
              />
            </motion.button>
          );
        })}

        {/* Central Circular Artwork + Optional Progress Ring */}
        <div className="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center z-30">
          {settings.orbitProgressRing && (
            <svg
              viewBox="0 0 200 200"
              onClick={handleRingClick}
              role="slider"
              aria-label="Circular playback progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              className="absolute inset-0 w-full h-full -rotate-90 cursor-pointer"
            >
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="4"
              />
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="rgb(var(--vybe-accent))"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{
                  filter: `drop-shadow(0 0 8px rgba(${r}, ${g}, ${b}, 0.78))`,
                  transition: 'stroke-dashoffset 120ms linear',
                }}
              />
            </svg>
          )}

          <button
            type="button"
            onClick={() => {
              if (currentTrack) {
                togglePlay();
              } else if (focusedItem?.spotifyAlbum) {
                navigateTo('album', {
                  albumId: focusedItem.spotifyAlbum.id,
                });
              } else {
                navigateTo('search');
              }
            }}
            aria-label={
              currentTrack
                ? isPlaying
                  ? 'Pause track'
                  : 'Play track'
                : 'Search Spotify'
            }
            className="group relative w-36 h-36 sm:w-40 sm:h-40 rounded-full overflow-hidden ring-2 ring-white/30 shadow-2xl transition-transform hover:scale-[1.03] bg-zinc-950/80 flex items-center justify-center"
            style={{
              boxShadow: `0 22px 50px -10px rgba(0,0,0,0.85), 0 0 40px -10px rgba(${r}, ${g}, ${b}, 0.55)`,
            }}
          >
            {centerArtwork ? (
              <ArtworkImage
                src={centerArtwork}
                alt={centerTitle}
                className={`w-full h-full object-cover ${
                  isPlaying && !settings.reducedMotion
                    ? 'animate-[spin_28s_linear_infinite]'
                    : ''
                }`}
              />
            ) : (
              <Disc3
                className={`w-10 h-10 text-zinc-400 ${
                  artistReleasesLoading ? 'animate-spin' : ''
                }`}
              />
            )}
            <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <div className="w-11 h-11 rounded-full bg-black/65 backdrop-blur-md flex items-center justify-center border border-white/25">
                {isPlaying ? (
                  <Pause className="w-5 h-5 text-white fill-white" />
                ) : (
                  <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                )}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Compact Orbit Track & Focused Release Caption */}
      <div className="mt-1.5 text-center max-w-sm px-3">
        <p className="font-display text-base sm:text-lg font-semibold text-white truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]">
          {centerTitle}
        </p>
        <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-300/85 truncate mt-0.5">
          {currentTrack ? (
            <button
              type="button"
              onClick={() =>
                navigateTo('artist', {
                  artistId: currentTrack.artistId || undefined,
                  artistName: currentTrack.artistName,
                })
              }
              className="hover:text-white hover:underline underline-offset-2 truncate"
            >
              {currentTrack.artistName}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigateTo('search')}
              className="hover:text-white hover:underline underline-offset-2 truncate"
            >
              {focusedItem?.subtitle || 'Search Spotify to begin'}
            </button>
          )}
          {currentTrack && (currentTrack.albumTitle || focusedItem?.title) && (
            <>
              <span>·</span>
              <button
                type="button"
                onClick={() =>
                  openAlbumView(
                    focusedItem?.spotifyAlbum?.id || currentTrack.albumId
                  )
                }
                className="inline-flex items-center gap-1 text-zinc-400 hover:text-white truncate transition-colors"
              >
                <Disc3 className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {focusedItem?.title || currentTrack.albumTitle}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
