import { Disc3, Pause, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useVybe } from '../context/VybeContext';
import { ArtworkImage } from './ArtworkImage';

export function OrbitPlayer() {
  const {
    currentTrack,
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
  } = useVybe();

  const total = carouselEntries.length;
  const safeIndex = total > 0 ? carouselIndex % total : 0;
  const orbitNodes = carouselEntries.slice(0, 10);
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
    // Angle starting from top (-PI/2) clockwise
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const ratio = angle / (Math.PI * 2);
    seek(ratio * duration);
  };

  return (
    <section
      aria-label="Orbit Player radial stage"
      className="w-full h-full flex flex-col items-center justify-center relative select-none"
    >
      {/* Orbital Field Container */}
      <div className="relative w-[340px] h-[340px] sm:w-[410px] sm:h-[410px] flex items-center justify-center">
        {/* Subtle orbital halo rings */}
        <div
          aria-hidden="true"
          className="absolute inset-5 rounded-full border border-white/[0.08] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-14 rounded-full border border-white/[0.06] pointer-events-none"
        />

        {/* Ambient radial glow */}
        <div
          aria-hidden="true"
          className="absolute w-56 h-56 rounded-full blur-3xl pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--vybe-glow), 0.42) 0%, rgba(var(--vybe-primary), 0.14) 55%, transparent 78%)',
          }}
        />

        {/* Interactive Radial Release Nodes */}
        {orbitNodes.map((entry, idx) => {
          const count = orbitNodes.length;
          // Rotate whole ring so selected carouselIndex glides smoothly to top (-90deg)
          const stepRad = (Math.PI * 2) / Math.max(1, count);
          const relOffset = idx - safeIndex;
          const angle = -Math.PI / 2 + relOffset * stepRad;
          const radiusPx = 158;
          const x = Math.cos(angle) * radiusPx;
          const y = Math.sin(angle) * radiusPx;
          const isFocused = idx === safeIndex;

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
                  setCarouselIndex(idx);
                } else if (entry.kind === 'mb-release' && entry.mbRelease) {
                  navigateTo('mb-album', { mbReleaseId: entry.mbRelease.id });
                } else if (entry.kind === 'album' && entry.albumId) {
                  navigateTo('album', { albumId: entry.albumId });
                } else {
                  togglePlay();
                }
              }}
              title={`${entry.title} · ${entry.subtitle}`}
              aria-label={
                isFocused
                  ? `Open ${entry.title}`
                  : `Rotate ${entry.title} to focus`
              }
              className={`absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden shadow-xl cursor-pointer transition-shadow ${
                isFocused
                  ? 'ring-2 ring-white/85 z-20'
                  : 'ring-1 ring-white/25 z-10'
              }`}
              style={{
                boxShadow: isFocused
                  ? '0 10px 26px rgba(0,0,0,0.75), 0 0 22px rgba(var(--vybe-glow), 0.5)'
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
        <div className="relative w-48 h-48 flex items-center justify-center z-30">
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
                  filter: 'drop-shadow(0 0 8px rgba(var(--vybe-glow), 0.75))',
                  transition: 'stroke-dashoffset 120ms linear',
                }}
              />
            </svg>
          )}

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause track' : 'Play track'}
            className="group relative w-40 h-40 rounded-full overflow-hidden ring-2 ring-white/30 shadow-2xl transition-transform hover:scale-[1.03]"
            style={{
              boxShadow:
                '0 22px 50px -10px rgba(0,0,0,0.85), 0 0 40px -10px rgba(var(--vybe-glow), 0.5)',
            }}
          >
            <ArtworkImage
              src={currentTrack.artwork}
              alt={currentTrack.title}
              className={`w-full h-full object-cover ${
                isPlaying && !settings.reducedMotion
                  ? 'animate-[spin_28s_linear_infinite]'
                  : ''
              }`}
            />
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
      <div className="mt-1 text-center max-w-sm px-3">
        <p className="font-display text-base sm:text-lg font-semibold text-white truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]">
          {currentTrack.title}
        </p>
        <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-300/85 truncate mt-0.5">
          <button
            type="button"
            onClick={() =>
              navigateTo('artist', {
                artistId:
                  currentTrack.sourceType === 'demo'
                    ? currentTrack.artistId
                    : currentTrack.musicBrainz?.artistId,
                artistName: currentTrack.artistName,
              })
            }
            className="hover:text-white hover:underline underline-offset-2 truncate"
          >
            {currentTrack.artistName}
          </button>
          {orbitNodes[safeIndex] && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-zinc-400 truncate">
                <Disc3 className="w-3 h-3 shrink-0" />
                <span className="truncate">{orbitNodes[safeIndex].title}</span>
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
