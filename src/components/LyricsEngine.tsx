import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  LocateFixed,
  MicOff,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { searchManualLyrics } from '../services/lyricsService';
import { formatTime } from '../services/musicProvider';
import { LyricsCandidate } from '../types/music';

interface LyricsEngineProps {
  variant?: 'scrolling' | 'dimensional-3d';
}

export function LyricsEngine({ variant = 'scrolling' }: LyricsEngineProps) {
  const {
    currentTrack,
    currentTime,
    seek,
    settings,
    lyricsState,
    lyricsOffset,
    adjustLyricsOffset,
    setLyricsOffset,
    selectManualLyricsCandidate,
    clearManualLyricsSelection,
    updateTrackMetadataOverride,
  } = useVybe();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [manualScrolling, setManualScrolling] = useState(false);

  // Discreet manual lyrics picker & per-video offset sync panel
  const [pickerOpen, setPickerOpen] = useState(false);
  const [offsetOpen, setOffsetOpen] = useState(false);
  const [syncPickMode, setSyncPickMode] = useState(false);
  const [selectedSyncLineIdx, setSelectedSyncLineIdx] = useState<number>(0);

  const [searchTitle, setSearchTitle] = useState('');
  const [searchArtist, setSearchArtist] = useState('');
  const [searchingManual, setSearchingManual] = useState(false);
  const [manualResults, setManualResults] = useState<LyricsCandidate[]>([]);
  const [manualSearchError, setManualSearchError] = useState<string | null>(
    null
  );
  const [metadataSavedToast, setMetadataSavedToast] = useState(false);

  const lines = lyricsState.lines;

  // Exact video intro offset formula:
  // effectiveLyricTime = youtubePlaybackTime - videoIntroOffsetSeconds
  // (+12s intro offset means studio lyric time 0s occurs at 12s in the video)
  const effectiveTime = currentTime - lyricsOffset;

  const activeIndex = useMemo(() => {
    if (!lines || lines.length === 0) return -1;
    if (effectiveTime < lines[0].time - 0.15) return -1;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= effectiveTime + 0.15) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lines, effectiveTime]);

  useEffect(() => {
    setManualScrolling(false);
    setPickerOpen(false);
    setOffsetOpen(false);
    setSyncPickMode(false);
    setSelectedSyncLineIdx(0);
    setSearchTitle(currentTrack.title);
    setSearchArtist(currentTrack.artistName);
    setManualResults(lyricsState.candidates || []);
    setManualSearchError(null);
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [
    currentTrack.id,
    currentTrack.title,
    currentTrack.artistName,
    lyricsState.candidates,
  ]);

  useEffect(() => {
    if (variant !== 'scrolling' || manualScrolling || syncPickMode) return;
    const container = containerRef.current;
    if (!container) return;
    if (activeIndex < 0) {
      container.scrollTo({ top: 0, behavior: settings.reducedMotion ? 'auto' : 'smooth' });
      return;
    }
    const activeEl = lineRefs.current[activeIndex];
    if (!activeEl) return;

    const targetTop =
      activeEl.offsetTop -
      container.clientHeight * 0.42 +
      activeEl.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: settings.reducedMotion ? 'auto' : 'smooth',
    });
  }, [variant, activeIndex, manualScrolling, syncPickMode, settings.reducedMotion]);

  const handleReturnToCurrent = () => {
    setManualScrolling(false);
    const container = containerRef.current;
    const targetIdx = Math.max(0, activeIndex);
    const activeEl = lineRefs.current[targetIdx];
    if (container && activeEl) {
      const targetTop =
        activeEl.offsetTop -
        container.clientHeight * 0.42 +
        activeEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: settings.reducedMotion ? 'auto' : 'smooth',
      });
    }
  };

  const handleConfirmSyncToLine = (lineIdx = selectedSyncLineIdx) => {
    if (!lines || !lines[lineIdx]) return;
    const targetLine = lines[lineIdx];
    const computedOffset = Number((currentTime - targetLine.time).toFixed(2));
    setLyricsOffset(computedOffset);
    setSyncPickMode(false);
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = searchTitle.trim();
    const a = searchArtist.trim();
    if (!t && !a) return;

    setSearchingManual(true);
    setManualSearchError(null);
    try {
      const list = await searchManualLyrics({
        trackName: t,
        artistName: a,
        q: a && t ? `${a} ${t}` : t || a,
      });
      setManualResults(list);
      if (list.length === 0) {
        setManualSearchError('No matching lyrics found on LRCLIB for that query.');
      }
    } catch (err) {
      setManualSearchError(
        err instanceof Error ? err.message : 'Unable to search LRCLIB.'
      );
    } finally {
      setSearchingManual(false);
    }
  };

  const handleSaveMetadataAndRefresh = () => {
    if (!searchTitle.trim() || !searchArtist.trim()) return;
    updateTrackMetadataOverride(currentTrack.id, {
      title: searchTitle.trim(),
      artistName: searchArtist.trim(),
      featuredArtists: currentTrack.featuredArtists,
      albumTitle: currentTrack.albumTitle,
    });
    setMetadataSavedToast(true);
    window.setTimeout(() => setMetadataSavedToast(false), 2200);
    setPickerOpen(false);
  };

  const openPicker = () => {
    setSearchTitle(currentTrack.title);
    setSearchArtist(currentTrack.artistName);
    setManualResults(lyricsState.candidates || []);
    setManualSearchError(null);
    setPickerOpen(true);
  };

  const formatOffsetLabel = (sec: number) =>
    sec === 0 ? '0.0s' : `${sec > 0 ? '+' : ''}${sec.toFixed(1)}s`;

  const renderUtilityControls = () => (
    <div className="flex items-center gap-1.5 z-30">
      {lyricsState.synced && (
        <button
          type="button"
          onClick={() => {
            setOffsetOpen((v) => !v);
            if (!offsetOpen && activeIndex >= 0) {
              setSelectedSyncLineIdx(activeIndex);
            }
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors whitespace-nowrap ${
            offsetOpen || lyricsOffset !== 0
              ? 'bg-white/20 text-white'
              : 'vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/15'
          }`}
          title="Adjust video intro / lyrics synchronization offset"
        >
          <Clock className="w-3 h-3" />
          <span>
            {lyricsOffset === 0
              ? 'Sync'
              : `Offset ${formatOffsetLabel(lyricsOffset)}`}
          </span>
        </button>
      )}

      {currentTrack.sourceType === 'youtube' && (
        <button
          type="button"
          onClick={openPicker}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          <span>Find different lyrics</span>
        </button>
      )}
    </div>
  );

  const renderOffsetPopover = () => {
    if (!offsetOpen) return null;
    const chosenLine = lines?.[selectedSyncLineIdx];
    const previewOffset = chosenLine
      ? Number((currentTime - chosenLine.time).toFixed(1))
      : 0;

    return (
      <div className="absolute bottom-14 right-3 left-3 sm:left-auto sm:w-[376px] z-40 vybe-glass rounded-2xl p-3.5 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <p className="text-xs font-semibold text-white">
              Lyrics Timing Sync
            </p>
            <p className="text-[11px] text-zinc-400">
              Video {formatTime(currentTime)} · Lyric{' '}
              {effectiveTime >= 0 ? formatTime(effectiveTime) : 'Intro'} · Offset{' '}
              <span className="font-mono-tabular text-zinc-200">
                {formatOffsetLabel(lyricsOffset)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOffsetOpen(false);
              setSyncPickMode(false);
            }}
            aria-label="Close lyrics sync panel"
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Fine (±0.5s) and Coarse (±5s) Controls */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustLyricsOffset(-5)}
              title="Shift lyrics 5 seconds earlier"
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              Earlier -5s
            </button>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(-0.5)}
              title="Shift lyrics 0.5 seconds earlier"
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              -0.5s
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLyricsOffset(0)}
            title="Reset offset to 0s"
            aria-label="Reset lyrics offset"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-zinc-300 hover:text-white hover:bg-white/10"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustLyricsOffset(0.5)}
              title="Delay lyrics 0.5 seconds later (longer video intro)"
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              +0.5s
            </button>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(5)}
              title="Delay lyrics 5 seconds later (longer video intro)"
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              Later +5s
            </button>
          </div>
        </div>

        {/* Sync to Current Line Action */}
        {lines && lines.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-300">
                Sync to current line
              </span>
              {variant === 'scrolling' && (
                <button
                  type="button"
                  onClick={() => setSyncPickMode((v) => !v)}
                  className={`text-[11px] px-2 py-0.5 rounded-md transition-colors ${
                    syncPickMode
                      ? 'bg-white/20 text-white'
                      : 'text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {syncPickMode ? 'Picking in lyrics...' : 'Pick line from list'}
                </button>
              )}
            </div>

            <select
              value={selectedSyncLineIdx}
              onChange={(e) => setSelectedSyncLineIdx(Number(e.target.value))}
              aria-label="Select lyric line to sync with current video moment"
              className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900/90 border border-white/10 text-[11px] text-zinc-100 focus:outline-none focus:ring-1 focus:ring-white/30"
            >
              {lines.map((l, idx) => (
                <option key={idx} value={idx}>
                  [{formatTime(l.time)}] {l.text.slice(0, 48)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleConfirmSyncToLine(selectedSyncLineIdx)}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-white transition-colors"
              style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                Confirm Current Moment ({formatOffsetLabel(previewOffset)})
              </span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPickerModal = () =>
    pickerOpen && (
      <div className="absolute inset-2 sm:inset-4 z-40 vybe-glass rounded-2xl p-4 sm:p-5 flex flex-col gap-3 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Find Different Lyrics &amp; Metadata
            </h3>
            <p className="text-[11px] text-zinc-400">
              Search LRCLIB manually or correct song title &amp; artist
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            aria-label="Close lyrics search"
            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleManualSearch} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={searchTitle}
              onChange={(e) => setSearchTitle(e.target.value)}
              placeholder="Song title"
              aria-label="Song title"
              className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
            <input
              type="text"
              value={searchArtist}
              onChange={(e) => setSearchArtist(e.target.value)}
              placeholder="Primary artist"
              aria-label="Primary artist"
              className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={searchingManual}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-white transition-colors"
              style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
            >
              <Search className="w-3.5 h-3.5" />
              <span>{searchingManual ? 'Searching...' : 'Search LRCLIB'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveMetadataAndRefresh}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save Artist &amp; Title</span>
            </button>

            {lyricsState.isManualSelection && (
              <button
                type="button"
                onClick={() => {
                  clearManualLyricsSelection();
                  setPickerOpen(false);
                }}
                className="px-2.5 py-1.5 rounded-xl text-[11px] text-zinc-300 hover:text-white"
              >
                Use automatic match
              </button>
            )}
          </div>
        </form>

        {manualSearchError && (
          <p className="text-xs text-amber-300">{manualSearchError}</p>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll space-y-1.5 pr-1">
          {manualResults.length === 0 && !searchingManual ? (
            <p className="text-xs text-zinc-400 py-4 text-center">
              Adjust the song title or artist above and click Search LRCLIB.
            </p>
          ) : (
            manualResults.map((cand) => (
              <button
                key={cand.id}
                type="button"
                onClick={() => {
                  selectManualLyricsCandidate(cand);
                  setPickerOpen(false);
                }}
                className="w-full text-left p-2.5 rounded-xl vybe-glass-subtle hover:bg-white/15 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {cand.trackName}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {cand.artistName}
                    {cand.albumName ? ` · ${cand.albumName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-300">
                  <span>{cand.synced ? 'Synced' : 'Plain'}</span>
                  {cand.duration > 0 && (
                    <span className="font-mono-tabular text-zinc-400">
                      {formatTime(cand.duration)}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );

  if (lyricsState.status === 'loading') {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-7 py-6 flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-zinc-200 animate-spin" />
          <p className="text-sm text-zinc-200 font-medium">
            Searching lyrics for {currentTrack.artistName} — {currentTrack.title}...
          </p>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'error') {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-8 py-6 max-w-md flex flex-col items-center gap-3">
          <AlertCircle className="w-6 h-6 text-amber-300" />
          <h3 className="font-display text-base font-semibold text-white">
            Lyrics Temporarily Unavailable
          </h3>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {lyricsState.errorMessage || 'Could not reach lyrics provider.'}
          </p>
          {currentTrack.sourceType === 'youtube' && renderUtilityControls()}
        </div>
        {renderPickerModal()}
      </div>
    );
  }

  // Plain Lyrics Fallback (displayed cleanly without pretending to be synchronized)
  if (
    lyricsState.status === 'loaded' &&
    (!lines || lines.length === 0) &&
    lyricsState.plainLyrics
  ) {
    const plainLines = lyricsState.plainLyrics.split(/\r?\n/).filter(Boolean);
    return (
      <div className="relative w-full h-full flex flex-col min-h-0">
        <div className="px-6 pt-2 pb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-zinc-400">
            Plain lyrics · No timestamps on {lyricsState.source || 'LRCLIB'}
          </span>
          {renderUtilityControls()}
        </div>
        <div className="flex-1 overflow-y-auto vybe-scroll px-6 py-6 space-y-3">
          {plainLines.map((row, idx) => (
            <p
              key={idx}
              className="font-display text-lg sm:text-xl font-medium text-zinc-100/90 leading-relaxed"
            >
              {row}
            </p>
          ))}
        </div>
        {renderPickerModal()}
      </div>
    );
  }

  if (!lines || lines.length === 0) {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div className="vybe-glass-subtle rounded-2xl px-8 py-7 max-w-md flex flex-col items-center gap-3">
          <MicOff className="w-6 h-6 text-zinc-400" />
          <h3 className="font-display text-lg font-medium text-white">
            {lyricsState.instrumental ? 'Instrumental Track' : 'Lyrics Not Available'}
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {lyricsState.instrumental
              ? `${currentTrack.title} has no vocal lyrics.`
              : `No reliable lyrics match found on LRCLIB for "${currentTrack.title}" by ${currentTrack.artistName}.`}
          </p>
          {currentTrack.sourceType === 'youtube' && (
            <div className="pt-1">{renderUtilityControls()}</div>
          )}
        </div>
        {renderPickerModal()}
      </div>
    );
  }

  // MODE 2 (Visualizer Canvas + Lyrics) — DIMENSIONAL 3D LYRIC STAGE
  if (variant === 'dimensional-3d') {
    const baseAnchor = activeIndex >= 0 ? activeIndex : 0;
    const visibleOffsets = [-2, -1, 0, 1, 2];

    return (
      <div
        className="relative w-full h-full flex items-center justify-center px-4 sm:px-10 select-none overflow-hidden"
        style={{ perspective: '1150px' }}
      >
        <div
          className="relative w-full max-w-4xl h-[340px] sm:h-[380px] flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {visibleOffsets.map((offset) => {
            const lineIndex = baseAnchor + offset;
            if (lineIndex < 0 || lineIndex >= lines.length) return null;
            const line = lines[lineIndex];
            const isCenter = offset === 0 && activeIndex >= 0;
            const absOff = Math.abs(offset);

            const translateY =
              offset === 0 ? 0 : offset * (absOff === 1 ? 94 : 84);
            const translateZ =
              offset === 0 ? 75 : absOff === 1 ? -70 : -180;
            const rotateX =
              offset === 0 ? 0 : offset * (absOff === 1 ? -22 : -36);
            const rotateY = offset === 0 ? 0 : offset * 2.5;
            const scale = isCenter ? 1 : absOff === 1 ? 0.72 : 0.52;
            const opacity = isCenter ? 1 : absOff === 1 ? 0.44 : 0.16;
            const blurPx = isCenter ? 0 : absOff === 1 ? 0.8 : 2;

            return (
              <motion.button
                key={`${currentTrack.id}-${lineIndex}`}
                type="button"
                onClick={() => seek(Math.max(0, line.time + lyricsOffset))}
                initial={
                  settings.reducedMotion
                    ? false
                    : {
                        opacity: 0,
                        y: translateY + 42,
                        z: translateZ - 60,
                        rotateX: rotateX - 16,
                        scale: scale * 0.88,
                      }
                }
                animate={{
                  opacity,
                  y: translateY,
                  z: translateZ,
                  rotateX,
                  rotateY,
                  scale,
                }}
                exit={{ opacity: 0 }}
                transition={
                  settings.reducedMotion
                    ? { duration: 0 }
                    : {
                        type: 'spring',
                        stiffness: 175,
                        damping: 24,
                        mass: 0.9,
                      }
                }
                style={{
                  transformStyle: 'preserve-3d',
                  filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                  zIndex: 30 - absOff * 10,
                }}
                className="absolute w-full px-3 text-center cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`font-display block leading-[1.14] tracking-tight text-balance ${
                    isCenter
                      ? 'font-extrabold text-3xl sm:text-5xl xl:text-[54px] text-white vybe-lyric-3d'
                      : 'font-bold text-xl sm:text-2xl text-zinc-100 hover:text-white'
                  }`}
                  style={
                    isCenter
                      ? {
                          textShadow:
                            '0 3px 0 rgba(0,0,0,0.32), 0 7px 0 rgba(0,0,0,0.22), 0 18px 38px rgba(0,0,0,0.6), 0 0 46px rgba(var(--vybe-glow), 0.72)',
                        }
                      : undefined
                  }
                >
                  {line.text}
                </span>
              </motion.button>
            );
          })}
        </div>

        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 opacity-75 hover:opacity-100 transition-opacity">
          {renderUtilityControls()}
        </div>

        {renderOffsetPopover()}
        {renderPickerModal()}
      </div>
    );
  }

  // SYNCHRONIZED SCROLLING LYRICS (used in Lyrics Only & side-by-side Video + Lyrics)
  return (
    <div className="relative w-full h-full flex flex-col min-h-0">
      {syncPickMode && (
        <div className="mx-4 mt-1 px-3 py-1.5 rounded-xl bg-white/15 text-xs text-white flex items-center justify-between gap-2">
          <span>Click any lyric line below to select it for syncing</span>
          <button
            type="button"
            onClick={() => setSyncPickMode(false)}
            className="text-zinc-300 hover:text-white"
          >
            Cancel
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onWheel={() => setManualScrolling(true)}
        onTouchMove={() => setManualScrolling(true)}
        className="flex-1 overflow-y-auto vybe-scroll px-2 sm:px-5 py-[18vh] space-y-4"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
        }}
      >
        {lines.map((line, index) => {
          const isActive = index === activeIndex;
          const isPast = activeIndex >= 0 && index < activeIndex;
          const isSyncSelected = syncPickMode && index === selectedSyncLineIdx;

          return (
            <motion.button
              key={`${currentTrack.id}-${line.time}-${index}`}
              ref={(el) => {
                lineRefs.current[index] = el;
              }}
              type="button"
              onClick={() => {
                if (syncPickMode) {
                  setSelectedSyncLineIdx(index);
                  setSyncPickMode(false);
                  return;
                }
                seek(Math.max(0, line.time + lyricsOffset));
                setManualScrolling(false);
              }}
              animate={{
                opacity: isSyncSelected
                  ? 1
                  : isActive
                    ? 1
                    : isPast
                      ? 0.28
                      : 0.42,
                scale: isActive ? 1.01 : 1,
              }}
              transition={{ duration: settings.reducedMotion ? 0 : 0.3 }}
              className={`block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30 rounded-lg py-0.5 origin-left ${
                isSyncSelected ? 'ring-1 ring-white/40 px-2 bg-white/10' : ''
              }`}
            >
              <span
                className={`font-display block leading-snug tracking-tight transition-all duration-300 ${
                  isActive
                    ? 'text-xl sm:text-[26px] font-bold text-white'
                    : 'text-lg sm:text-[21px] font-semibold text-white/70 hover:text-white/95'
                }`}
                style={
                  isActive
                    ? {
                        textShadow:
                          '0 0 26px rgba(255, 255, 255, 0.42), 0 0 38px rgba(var(--vybe-glow), 0.55)',
                      }
                    : undefined
                }
              >
                {line.text}
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Bottom Controls Row */}
      <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto">
          {manualScrolling && (
            <button
              type="button"
              onClick={handleReturnToCurrent}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium text-white vybe-glass hover:bg-white/15 transition-colors shadow-lg whitespace-nowrap"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>Follow Lyrics</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto opacity-85 hover:opacity-100 transition-opacity">
          {renderUtilityControls()}
        </div>
      </div>

      {metadataSavedToast && (
        <div className="absolute top-3 right-4 z-40 px-3 py-1.5 rounded-xl vybe-glass text-xs text-white">
          Song metadata updated
        </div>
      )}

      {renderOffsetPopover()}
      {renderPickerModal()}
    </div>
  );
}
