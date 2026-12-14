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
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlaybackTime, useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { searchManualLyrics } from '../services/lyricsService';
import { formatTime } from '../services/musicProvider';
import {
  getActiveFontSupportsWeight,
  getLyricFontCssFamily,
  isKineticLyricStyle,
  resolveLyricStyleConfig,
  resolveLyricTextColor,
} from '../services/kineticLyricsPresets';
import {
  LyricLine,
  LyricsCandidate,
  LyricStyleCustomization,
  LyricStylePreset,
} from '../types/music';
import {
  KineticLyricsStage,
  KineticStyleAnimatedPreview,
} from './KineticLyricsStage';
import { MobileCanvasLyricsStage } from './MobileCanvasLyricsStage';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

interface LyricsEngineProps {
  variant?: 'scrolling' | 'dimensional-3d';
  compactStage?: boolean;
  forceHideChrome?: boolean;
}

function computeActiveLyricIndex(
  lines: LyricLine[] | null | undefined,
  effectiveTime: number
): number {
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
}

function KaraokeWordsLine({
  line,
  lyricsOffset,
  isMobileViewport,
}: {
  line: LyricLine;
  lyricsOffset: number;
  isMobileViewport: boolean;
}) {
  const currentTime = usePlaybackTime(true, 85);
  const effectiveTime = currentTime - lyricsOffset;
  const wordGlowShadow = isMobileViewport
    ? '0 0 14px rgba(var(--vybe-glow), 0.72)'
    : '0 0 26px rgba(var(--vybe-glow), 0.9), 0 0 44px rgba(var(--vybe-accent), 0.55)';

  return (
    <>
      {line.words?.map((w, wIdx) => {
        const reached = effectiveTime >= w.time;
        return (
          <span
            key={`${w.time}-${wIdx}`}
            className="transition-colors duration-150"
            style={{
              color: reached ? 'rgb(var(--vybe-accent))' : '#ffffff',
              textShadow: reached ? wordGlowShadow : undefined,
            }}
          >
            {w.text}{' '}
          </span>
        );
      })}
    </>
  );
}

function OffsetTimingHeaderStats({
  lyricsOffset,
  formatOffsetLabel,
}: {
  lyricsOffset: number;
  formatOffsetLabel: (sec: number) => string;
}) {
  const { t } = useTranslation();
  const currentTime = usePlaybackTime(true, 200);
  const effectiveTime = currentTime - lyricsOffset;
  return (
    <p className="text-[11px] text-zinc-400">
      {t('lyrics.timingSummaryVideo')} {formatTime(currentTime)} ·{' '}
      {t('lyrics.timingSummaryLyric')}{' '}
      {effectiveTime >= 0
        ? formatTime(effectiveTime)
        : t('lyrics.timingSummaryIntro')}{' '}
      · {t('lyrics.offsetLabel')}{' '}
      <span className="font-mono-tabular text-zinc-200">
        {formatOffsetLabel(lyricsOffset)}
      </span>
    </p>
  );
}

function OffsetConfirmLabel({
  chosenLineTime,
  formatOffsetLabel,
}: {
  chosenLineTime?: number;
  formatOffsetLabel: (sec: number) => string;
}) {
  const { t } = useTranslation();
  const currentTime = usePlaybackTime(true, 200);
  const previewOffset =
    chosenLineTime !== undefined
      ? Number((currentTime - chosenLineTime).toFixed(1))
      : 0;
  return (
    <span>
      {t('lyrics.confirmMoment')} ({formatOffsetLabel(previewOffset)})
    </span>
  );
}

export function LyricsEngine({
  variant = 'scrolling',
  compactStage = false,
  forceHideChrome = false,
}: LyricsEngineProps) {
  const {
    currentTrack,
    adState,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    seek,
    settings,
    lyricsState,
    lyricsOffset,
    adjustLyricsOffset,
    setLyricsOffset,
    selectManualLyricsCandidate,
    clearManualLyricsSelection,
    updateTrackMetadataOverride,
    isMobileViewport,
    isUiHidden,
    setMenuInteracting,
  } = useVybe();
  const { t } = useTranslation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [manualScrolling, setManualScrolling] = useState(false);

  // Measured dimensions for dynamic zero-overlap positioning in stage mode
  const [stageHeight, setStageHeight] = useState<number>(420);
  const [measuredHeights, setMeasuredHeights] = useState<
    Record<number, number>
  >({});
  const measuredNodesRef = useRef<Map<number, HTMLButtonElement>>(new Map());
  const sharedLineObserverRef = useRef<ResizeObserver | null>(null);
  const refCallbacksRef = useRef<Map<number, (el: HTMLButtonElement | null) => void>>(
    new Map()
  );
  const pendingHeightsRef = useRef<Record<number, number>>({});
  const heightRafRef = useRef<number | null>(null);

  // Track previous anchor safely so distant seeks use a crisp crossfade on the same render frame
  const prevAnchorRef = useRef<number>(0);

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

  // Subscribe only to active line index transitions (avoids re-rendering LyricsEngine on intermediate time ticks)
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    computeActiveLyricIndex(
      lines,
      getPlaybackTimingSnapshot().currentTime - lyricsOffset
    )
  );

  useEffect(() => {
    const syncActiveIndex = () => {
      const snap = getPlaybackTimingSnapshot();
      const next = computeActiveLyricIndex(lines, snap.currentTime - lyricsOffset);
      setActiveIndex((prev) => (prev === next ? prev : next));
    };
    syncActiveIndex();
    return subscribePlaybackTiming(syncActiveIndex);
  }, [lines, lyricsOffset, getPlaybackTimingSnapshot, subscribePlaybackTiming]);

  const baseAnchor = activeIndex >= 0 ? activeIndex : 0;
  const isDistantSeek = Math.abs(baseAnchor - prevAnchorRef.current) > 2;

  useEffect(() => {
    prevAnchorRef.current = baseAnchor;
  }, [baseAnchor]);

  // Reset scroll & popovers strictly ONLY when switching tracks
  useEffect(() => {
    setManualScrolling(false);
    setPickerOpen(false);
    setOffsetOpen(false);
    setSyncPickMode(false);
    setSelectedSyncLineIdx(0);
    setManualSearchError(null);
    pendingHeightsRef.current = {};
    setMeasuredHeights({});
    prevAnchorRef.current = 0;
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [currentTrack?.id]);

  // Sync manual search defaults cleanly without interrupting playback scrolling
  useEffect(() => {
    setSearchTitle(currentTrack?.title || '');
    setSearchArtist(currentTrack?.artistName || '');
    setManualResults(lyricsState.candidates || []);
  }, [currentTrack?.title, currentTrack?.artistName, lyricsState.candidates]);

  // Suspend auto-hide while lyrics sync/picker tools are open
  const isLyricToolOpen = pickerOpen || offsetOpen || syncPickMode;
  useEffect(() => {
    if (!isLyricToolOpen) return;
    setMenuInteracting(true);
    return () => setMenuInteracting(false);
  }, [isLyricToolOpen, setMenuInteracting]);

  // Observe stage height & scrolling container height so lyrics dynamically recenter on UI collapse/resize
  const [scrollContainerHeight, setScrollContainerHeight] = useState<number>(0);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setStageHeight(entry.contentRect.height);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [variant, lyricsState.status]);

  useEffect(() => {
    if (variant !== 'scrolling') return;
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const h = Math.round(entry.contentRect.height);
        if (h > 0) {
          setScrollContainerHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [variant, lyricsState.status]);

  // Single shared ResizeObserver for stage lyric lines, batching updates via rAF (zero per-render ref churn / zero offsetHeight reflow)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        const idxAttr = target.dataset.lineIndex;
        if (!idxAttr) continue;
        const idx = Number(idxAttr);
        const h = Math.round(
          entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
        );
        if (
          h > 0 &&
          (pendingHeightsRef.current[idx] === undefined ||
            Math.abs(pendingHeightsRef.current[idx] - h) > 1)
        ) {
          pendingHeightsRef.current[idx] = h;
          changed = true;
        }
      }
      if (changed && heightRafRef.current === null) {
        heightRafRef.current = requestAnimationFrame(() => {
          heightRafRef.current = null;
          setMeasuredHeights({ ...pendingHeightsRef.current });
        });
      }
    });
    sharedLineObserverRef.current = ro;
    measuredNodesRef.current.forEach((node) => ro.observe(node));
    return () => {
      if (heightRafRef.current !== null) {
        cancelAnimationFrame(heightRafRef.current);
        heightRafRef.current = null;
      }
      ro.disconnect();
      sharedLineObserverRef.current = null;
    };
  }, []);

  const getMeasuredLineRef = useCallback((lineIndex: number) => {
    let cb = refCallbacksRef.current.get(lineIndex);
    if (cb) return cb;
    cb = (node: HTMLButtonElement | null) => {
      const prevNode = measuredNodesRef.current.get(lineIndex);
      if (prevNode && prevNode !== node) {
        sharedLineObserverRef.current?.unobserve(prevNode);
        measuredNodesRef.current.delete(lineIndex);
      }
      if (!node) return;
      node.dataset.lineIndex = String(lineIndex);
      measuredNodesRef.current.set(lineIndex, node);
      sharedLineObserverRef.current?.observe(node);
    };
    refCallbacksRef.current.set(lineIndex, cb);
    return cb;
  }, []);

  // Silky rAF cubic-out scroll tween for Lyrics Only mode
  const scrollAnimRef = useRef<number | null>(null);

  const animateScrollTo = useCallback(
    (container: HTMLDivElement, rawTargetTop: number, durationMs: number) => {
      if (scrollAnimRef.current !== null) {
        cancelAnimationFrame(scrollAnimRef.current);
        scrollAnimRef.current = null;
      }
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      const targetTop = Math.max(0, Math.min(maxTop, rawTargetTop));
      const startTop = container.scrollTop;
      const diff = targetTop - startTop;
      if (durationMs <= 0 || Math.abs(diff) < 1.5) {
        container.scrollTop = targetTop;
        return;
      }
      const startPerf = performance.now();
      const step = (now: number) => {
        const elapsed = now - startPerf;
        const t = Math.min(1, elapsed / durationMs);
        // Smooth quintic ease-out
        const eased = 1 - Math.pow(1 - t, 3.6);
        container.scrollTop = startTop + diff * eased;
        if (t < 1) {
          scrollAnimRef.current = requestAnimationFrame(step);
        } else {
          scrollAnimRef.current = null;
        }
      };
      scrollAnimRef.current = requestAnimationFrame(step);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (scrollAnimRef.current !== null) {
        cancelAnimationFrame(scrollAnimRef.current);
      }
    };
  }, []);

  // Smooth scrolling for Lyrics Only mode (re-centers on seek, offset, mode, or style switches)
  useEffect(() => {
    if (variant !== 'scrolling' || manualScrolling || syncPickMode) return;
    const container = containerRef.current;
    if (!container) return;
    const tweenMs = settings.reducedMotion
      ? 0
      : settings.lyricsAnimationIntensity === 'low'
        ? 340
        : settings.lyricsAnimationIntensity === 'high'
          ? 560
          : 460;

    if (activeIndex < 0) {
      animateScrollTo(container, 0, tweenMs);
      return;
    }
    const activeEl = lineRefs.current[activeIndex];
    if (!activeEl) return;

    const centerRatio = isUiHidden ? 0.5 : 0.44;
    const targetTop =
      activeEl.offsetTop -
      container.clientHeight * centerRatio +
      activeEl.clientHeight / 2;

    animateScrollTo(container, targetTop, tweenMs);
  }, [
    variant,
    activeIndex,
    manualScrolling,
    syncPickMode,
    isUiHidden,
    scrollContainerHeight,
    settings.reducedMotion,
    settings.lyricsFontSize,
    settings.lyricsCustomScale,
    settings.lyricsStyle,
    settings.lyricsAnimationIntensity,
    animateScrollTo,
  ]);

  const handleReturnToCurrent = () => {
    setManualScrolling(false);
    const container = containerRef.current;
    const targetIdx = Math.max(0, activeIndex);
    const activeEl = lineRefs.current[targetIdx];
    if (container && activeEl) {
      const centerRatio = isUiHidden ? 0.5 : 0.44;
      const targetTop =
        activeEl.offsetTop -
        container.clientHeight * centerRatio +
        activeEl.clientHeight / 2;
      animateScrollTo(container, targetTop, settings.reducedMotion ? 0 : 420);
    }
  };

  const handleConfirmSyncToLine = (lineIdx = selectedSyncLineIdx) => {
    if (!lines || !lines[lineIdx]) return;
    const targetLine = lines[lineIdx];
    const currentPlayback = getPlaybackTimingSnapshot().currentTime;
    const computedOffset = Number((currentPlayback - targetLine.time).toFixed(2));
    setLyricsOffset(computedOffset);
    setSyncPickMode(false);
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = searchTitle.trim();
    const trimmedArtist = searchArtist.trim();
    if (!trimmedTitle && !trimmedArtist) return;

    setSearchingManual(true);
    setManualSearchError(null);
    try {
      const list = await searchManualLyrics({
        trackName: trimmedTitle,
        artistName: trimmedArtist,
        q:
          trimmedArtist && trimmedTitle
            ? `${trimmedArtist} ${trimmedTitle}`
            : trimmedTitle || trimmedArtist,
      });
      setManualResults(list);
      if (list.length === 0) {
        setManualSearchError(t('lyrics.noLrclibMatches'));
      }
    } catch (err) {
      setManualSearchError(
        err instanceof Error ? err.message : t('lyrics.providerUnavailable')
      );
    } finally {
      setSearchingManual(false);
    }
  };

  const handleSaveMetadataAndRefresh = () => {
    if (!currentTrack || !searchTitle.trim() || !searchArtist.trim()) return;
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
    if (!currentTrack) return;
    setSearchTitle(currentTrack.title);
    setSearchArtist(currentTrack.artistName);
    setManualResults(lyricsState.candidates || []);
    setManualSearchError(null);
    setPickerOpen(true);
  };

  const formatOffsetLabel = (sec: number) =>
    sec === 0 ? '0.0s' : `${sec > 0 ? '+' : ''}${sec.toFixed(1)}s`;

  // Appearance preset helpers
  const lyricStyle = settings.lyricsStyle;
  const resolvedStyleCfg = resolveLyricStyleConfig(lyricStyle, settings);
  const isKineticStyle = isKineticLyricStyle(lyricStyle);
  const styleFontFamilyCss = getLyricFontCssFamily(
    resolvedStyleCfg.fontFamily,
    lyricStyle
  );
  const styleFontWeight = getActiveFontSupportsWeight(
    resolvedStyleCfg.fontFamily,
    lyricStyle,
    resolvedStyleCfg.fontWeight
  );
  const styleGlowMult = Math.max(0.2, (resolvedStyleCfg.glowIntensity ?? 55) / 55);
  const styleBlurMult = Math.max(0, (resolvedStyleCfg.blurIntensity ?? 35) / 35);
  const hasCustomFontOverride = resolvedStyleCfg.fontFamily !== 'default';
  const hasCustomColorOverride = resolvedStyleCfg.colorMode !== 'white';

  const inactiveBaseOpacity = Math.max(
    0.15,
    Math.min(0.75, settings.lyricsInactiveOpacity / 100)
  );
  const textDepthShadow =
    resolvedStyleCfg.contrastTreatment === 'none'
      ? 'none'
      : settings.lyricsBackdropContrast === 'high'
        ? '0 2px 14px rgba(0, 0, 0, 0.82), 0 0 6px rgba(0, 0, 0, 0.48)'
        : settings.lyricsBackdropContrast === 'low'
          ? '0 1px 6px rgba(0, 0, 0, 0.35)'
          : '0 2px 10px rgba(0, 0, 0, 0.56)';
  const joinShadows = (...parts: Array<string | undefined | false>) => {
    const valid = parts.filter((p): p is string => Boolean(p && p !== 'none'));
    return valid.length > 0 ? valid.join(', ') : 'none';
  };

  const fontSizeMult =
    resolvedStyleCfg.fontSizeScale !== undefined &&
    settings.lyricStyleConfigs?.[lyricStyle]?.fontSizeScale !== undefined
      ? Math.max(0.7, Math.min(1.7, resolvedStyleCfg.fontSizeScale / 100))
      : settings.lyricsFontSize === 'small'
        ? 0.85
        : settings.lyricsFontSize === 'large'
          ? 1.18
          : settings.lyricsFontSize === 'xlarge'
            ? 1.34
            : settings.lyricsFontSize === 'custom'
              ? Math.max(
                  0.75,
                  Math.min(1.6, (settings.lyricsCustomScale ?? 100) / 100)
                )
              : 1;

  const avoidFilterAndClip = isMobileViewport || settings.reducedMotion;

  const renderLineText = (line: LyricLine, isActiveLine: boolean) => {
    // Word-level highlighting strictly ONLY when reliable word-level timestamps exist
    if (
      lyricStyle === 'karaoke-glow' &&
      isActiveLine &&
      line.words &&
      line.words.length > 0
    ) {
      return (
        <KaraokeWordsLine
          line={line}
          lyricsOffset={lyricsOffset}
          isMobileViewport={isMobileViewport}
        />
      );
    }
    return line.text;
  };

  const renderUtilityControls = () => (
    <div
      data-no-immersive="true"
      className="flex flex-wrap items-center justify-center gap-1.5 z-30 max-w-full"
    >
      {lyricsState.synced && (
        <button
          type="button"
          onClick={() => {
            setOffsetOpen((v) => !v);
            if (!offsetOpen && activeIndex >= 0) {
              setSelectedSyncLineIdx(activeIndex);
            }
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-[11px] font-medium transition-colors whitespace-nowrap ${
            offsetOpen || lyricsOffset !== 0
              ? 'bg-white/20 text-white'
              : 'vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/15'
          }`}
          title={t('lyrics.timingSyncTitle')}
        >
          <Clock className="w-3 h-3 shrink-0" />
          <span>
            {lyricsOffset === 0
              ? t('lyrics.syncButtonLabel')
              : t('lyrics.offsetBadge', {
                  offset: formatOffsetLabel(lyricsOffset),
                })}
          </span>
        </button>
      )}

      {Boolean(currentTrack) && (
        <button
          type="button"
          onClick={openPicker}
          className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/15 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <span>{t('lyrics.findDifferent')}</span>
        </button>
      )}
    </div>
  );

  const renderOffsetPopover = () => {
    if (!offsetOpen) return null;
    const chosenLine = lines?.[selectedSyncLineIdx];

    return (
      <div
        data-immersive-suspend="true"
        className="absolute bottom-12 right-2 left-2 sm:left-auto sm:right-3 sm:w-[376px] max-h-[75dvh] overflow-y-auto vybe-scroll z-40 vybe-glass rounded-2xl p-3.5 space-y-3 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <p className="text-xs font-semibold text-white">
              {t('lyrics.timingSyncTitle')}
            </p>
            <OffsetTimingHeaderStats
              lyricsOffset={lyricsOffset}
              formatOffsetLabel={formatOffsetLabel}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setOffsetOpen(false);
              setSyncPickMode(false);
            }}
            aria-label={t('common.close')}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Fine (±0.5s) and Coarse (±5s) Controls */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustLyricsOffset(-5)}
              title={t('lyrics.offsetMuchEarlier')}
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              {t('lyrics.offsetMuchEarlier')}
            </button>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(-0.5)}
              title={t('lyrics.offsetEarlier')}
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              {t('lyrics.offsetEarlier')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLyricsOffset(0)}
            title={t('lyrics.offsetReset')}
            aria-label={t('lyrics.offsetReset')}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-zinc-300 hover:text-white hover:bg-white/10"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t('lyrics.offsetReset')}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustLyricsOffset(0.5)}
              title={t('lyrics.offsetLater')}
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              {t('lyrics.offsetLater')}
            </button>
            <button
              type="button"
              onClick={() => adjustLyricsOffset(5)}
              title={t('lyrics.offsetMuchLater')}
              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular bg-white/10 hover:bg-white/20 text-white"
            >
              {t('lyrics.offsetMuchLater')}
            </button>
          </div>
        </div>

        {/* Sync to Current Line Action */}
        {lines && lines.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-300">
                {t('lyrics.syncToCurrentLine')}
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
                  {syncPickMode
                    ? t('lyrics.pickingInLyrics')
                    : t('lyrics.pickLineInLyrics')}
                </button>
              )}
            </div>

            <select
              value={selectedSyncLineIdx}
              onChange={(e) => setSelectedSyncLineIdx(Number(e.target.value))}
              aria-label={t('lyrics.syncToCurrentLine')}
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
              <OffsetConfirmLabel
                chosenLineTime={chosenLine?.time}
                formatOffsetLabel={formatOffsetLabel}
              />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPickerModal = () =>
    pickerOpen && (
      <div
        data-immersive-suspend="true"
        role="dialog"
        aria-modal="true"
        aria-label={t('lyrics.pickerModalTitle')}
        className="absolute inset-x-2 top-2 bottom-2 sm:inset-4 max-h-[82dvh] z-40 max-w-[95vw] mx-auto vybe-glass rounded-2xl p-3.5 sm:p-5 flex flex-col gap-3 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              {t('lyrics.pickerModalTitle')}
            </h3>
            <p className="text-[11px] text-zinc-400">
              {t('lyrics.pickerModalSub')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            aria-label={t('common.close')}
            className="p-2 sm:p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10"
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
              placeholder={t('lyrics.metadataTrackTitle')}
              aria-label={t('lyrics.metadataTrackTitle')}
              className="px-3 py-2 sm:py-1.5 rounded-xl bg-white/10 text-sm sm:text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
            <input
              type="text"
              value={searchArtist}
              onChange={(e) => setSearchArtist(e.target.value)}
              placeholder={t('lyrics.metadataArtist')}
              aria-label={t('lyrics.metadataArtist')}
              className="px-3 py-2 sm:py-1.5 rounded-xl bg-white/10 text-sm sm:text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={searchingManual}
              className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium text-white transition-colors"
              style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
            >
              <Search className="w-3.5 h-3.5" />
              <span>
                {searchingManual
                  ? t('lyrics.searchingBtn')
                  : t('lyrics.searchLrclib')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveMetadataAndRefresh}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('lyrics.saveArtistTitle')}</span>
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
                {t('lyrics.useAutoMatch')}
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
              {t('lyrics.adjustPrompt')}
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
                  <span>
                    {cand.synced ? t('lyrics.syncedWord') : t('lyrics.plainWord')}
                  </span>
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

  const isCanvasVariant = variant === 'dimensional-3d';
  const hideLyricsChrome =
    (isUiHidden || forceHideChrome) && !offsetOpen && !pickerOpen && !syncPickMode;

  if (adState.active) {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div
          className={`rounded-2xl px-7 py-6 max-w-sm flex flex-col items-center gap-3 ${
            isCanvasVariant ? 'bg-transparent border-0 shadow-none' : 'vybe-glass-subtle'
          }`}
          style={
            isCanvasVariant
              ? { textShadow: '0 2px 16px rgba(0,0,0,0.85)' }
              : undefined
          }
        >
          <div className="w-12 h-12 rounded-2xl overflow-hidden ring-1 ring-white/20">
            <SpotifyAdArtwork variant="card" className="w-full h-full" />
          </div>
          <h3 className="font-display text-lg font-medium text-white">
            {adState.label || t('player.adPlaying')}
          </h3>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {t('player.adSubtitleSpotify')}
          </p>
        </div>
      </div>
    );
  }

  if (!currentTrack) {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div
          className={`rounded-2xl px-8 py-7 max-w-md flex flex-col items-center gap-2.5 ${
            isCanvasVariant ? 'bg-transparent border-0 shadow-none' : 'vybe-glass-subtle'
          }`}
          style={
            isCanvasVariant
              ? { textShadow: '0 2px 16px rgba(0,0,0,0.85)' }
              : undefined
          }
        >
          <MicOff className="w-6 h-6 text-zinc-400" />
          <h3 className="font-display text-lg font-medium text-white">
            {t('lyrics.noSongTitle')}
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {t('lyrics.noSongBody')}
          </p>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'loading') {
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div
          className={`rounded-2xl px-7 py-6 flex flex-col items-center gap-3 ${
            isCanvasVariant ? 'bg-transparent border-0 shadow-none' : 'vybe-glass-subtle'
          }`}
          style={
            isCanvasVariant
              ? { textShadow: '0 2px 16px rgba(0,0,0,0.85)' }
              : undefined
          }
        >
          <Loader2 className="w-6 h-6 text-zinc-200 animate-spin" />
          <p className="text-sm text-zinc-200 font-medium">
            {t('lyrics.searchingFor', {
              artist: currentTrack.artistName,
              title: currentTrack.title,
            })}
          </p>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'error') {
    if (isCanvasVariant && isMobileViewport) {
      return (
        <div className="relative flex flex-col items-center justify-end h-full pb-2 px-4 text-center">
          <div
            aria-hidden={hideLyricsChrome}
            className={`flex flex-col items-center gap-2 transition-[opacity,max-height] duration-[380ms] overflow-hidden ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pointer-events-none'
                : 'max-h-32 opacity-100'
            }`}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full vybe-glass-subtle text-[11px] text-zinc-200/90">
              <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate max-w-[220px]">
                {t('lyrics.tempUnavailable')}
              </span>
            </div>
            {renderUtilityControls()}
          </div>
          {renderPickerModal()}
        </div>
      );
    }
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div
          className={`rounded-2xl px-8 py-6 max-w-md flex flex-col items-center gap-3 ${
            isCanvasVariant ? 'bg-transparent border-0 shadow-none' : 'vybe-glass-subtle'
          }`}
          style={
            isCanvasVariant
              ? { textShadow: '0 2px 16px rgba(0,0,0,0.85)' }
              : undefined
          }
        >
          <AlertCircle className="w-6 h-6 text-amber-300" />
          <h3 className="font-display text-base font-semibold text-white">
            {t('lyrics.tempUnavailable')}
          </h3>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {lyricsState.errorMessage || t('lyrics.providerUnavailable')}
          </p>
          <div
            aria-hidden={hideLyricsChrome}
            className={`transition-[opacity,max-height] duration-[380ms] overflow-hidden ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pt-0 pointer-events-none'
                : 'max-h-20 opacity-100 pt-1'
            }`}
          >
            {renderUtilityControls()}
          </div>
        </div>
        {renderPickerModal()}
      </div>
    );
  }

  // Plain Lyrics Fallback
  if (
    lyricsState.status === 'loaded' &&
    (!lines || lines.length === 0) &&
    lyricsState.plainLyrics
  ) {
    const plainLines = lyricsState.plainLyrics.split(/\r?\n/).filter(Boolean);
    return (
      <div className="relative w-full h-full flex flex-col min-h-0 overflow-hidden">
        <div
          aria-hidden={hideLyricsChrome}
          className={`flex flex-wrap items-center justify-between gap-2 shrink-0 overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            hideLyricsChrome
              ? 'max-h-0 opacity-0 pt-0 pb-0 px-3 sm:px-6 pointer-events-none'
              : 'max-h-20 opacity-100 pt-1.5 pb-1 px-3 sm:px-6'
          }`}
        >
          <span className="text-[11px] font-medium text-zinc-400">
            {t('lyrics.plainHeader', { source: lyricsState.source || 'LRCLIB' })}
          </span>
          {renderUtilityControls()}
        </div>
        <div
          className="flex-1 overflow-y-auto overflow-x-hidden lyrics-scroll-container px-3 sm:px-6 py-4 sm:py-6 space-y-2.5 sm:space-y-3"
          style={{
            maskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 8%, black 16%, black 84%, rgba(0,0,0,0.85) 92%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 8%, black 16%, black 84%, rgba(0,0,0,0.85) 92%, transparent 100%)',
          }}
        >
          {plainLines.map((row, idx) => (
            <p
              key={idx}
              style={{
                fontSize: `${Math.round((isMobileViewport ? 18 : 22) * fontSizeMult)}px`,
              }}
              className={`font-display font-medium text-zinc-100/90 leading-relaxed break-words [overflow-wrap:anywhere] ${
                isCanvasVariant ? 'max-w-2xl mx-auto text-center' : ''
              }`}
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
    if (compactStage && hideLyricsChrome) {
      return null;
    }
    if (isCanvasVariant && isMobileViewport) {
      return (
        <div className="relative flex flex-col items-center justify-end h-full pb-2 px-4 text-center">
          <div
            aria-hidden={hideLyricsChrome}
            className={`flex flex-col items-center gap-2 transition-[opacity,max-height] duration-[380ms] overflow-hidden ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pointer-events-none'
                : 'max-h-32 opacity-100'
            }`}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full vybe-glass-subtle text-[11px] text-zinc-200/90">
              <MicOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate max-w-[220px]">
                {lyricsState.instrumental
                  ? t('lyrics.instrumental')
                  : t('lyrics.notFound')}
              </span>
            </div>
            {renderUtilityControls()}
          </div>
          {renderPickerModal()}
        </div>
      );
    }
    return (
      <div className="relative flex flex-col items-center justify-center h-full px-6 text-center">
        <div
          className={`rounded-2xl px-8 py-7 max-w-md flex flex-col items-center gap-3 ${
            isCanvasVariant ? 'bg-transparent border-0 shadow-none' : 'vybe-glass-subtle'
          }`}
          style={
            isCanvasVariant
              ? { textShadow: '0 2px 16px rgba(0,0,0,0.85)' }
              : undefined
          }
        >
          <MicOff className="w-6 h-6 text-zinc-400" />
          <h3 className="font-display text-lg font-medium text-white">
            {lyricsState.instrumental
              ? t('lyrics.instrumental')
              : t('lyrics.notFound')}
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {lyricsState.instrumental
              ? t('lyrics.instrumentalDesc', { title: currentTrack.title })
              : t('lyrics.notAvailableDesc', {
                  title: currentTrack.title,
                  artist: currentTrack.artistName,
                })}
          </p>
          <div
            aria-hidden={hideLyricsChrome}
            className={`transition-[opacity,max-height] duration-[380ms] overflow-hidden ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pt-0 pointer-events-none'
                : 'max-h-20 opacity-100 pt-1'
            }`}
          >
            {renderUtilityControls()}
          </div>
        </div>
        {renderPickerModal()}
      </div>
    );
  }

  // ===========================================================================
  // STAGE LYRICS (Canvas + Lyrics mode): Measured Dynamic Non-Overlapping Layout
  // ===========================================================================
  if (variant === 'dimensional-3d') {
    if (isKineticStyle && isKineticLyricStyle(lyricStyle)) {
      return (
        <div
          data-lyrics-style={lyricStyle}
          className="relative w-full h-full flex flex-col min-h-0 select-none"
        >
          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
            <KineticLyricsStage
              trackId={currentTrack.id}
              styleId={lyricStyle}
              lines={lines}
              activeIndex={activeIndex}
              lyricsOffset={lyricsOffset}
              config={resolvedStyleCfg}
              reducedMotion={settings.reducedMotion}
              inactiveBaseOpacity={inactiveBaseOpacity}
              compactStage={compactStage}
              isMobileViewport={isMobileViewport}
              seek={seek}
            />
          </div>

          <div
            data-testid="lyrics-sync-toolbar"
            aria-hidden={hideLyricsChrome}
            className={`shrink-0 flex items-center justify-center z-30 overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pt-0 pb-0 px-3 pointer-events-none'
                : 'max-h-20 opacity-100 pt-2 pb-1 px-3'
            }`}
          >
            {renderUtilityControls()}
          </div>

          {renderOffsetPopover()}
          {renderPickerModal()}
        </div>
      );
    }

    if (isMobileViewport) {
      return (
        <div
          data-lyrics-style={`mobile-${settings.mobileCanvasLyrics?.animationStyle ?? 'smooth-flow'}`}
          className="relative w-full h-full flex flex-col min-h-0 select-none"
        >
          <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
            <MobileCanvasLyricsStage
              trackId={currentTrack.id}
              lines={lines}
              plainLyrics={lyricsState.plainLyrics}
              lyricsOffset={lyricsOffset}
              reducedMotion={settings.reducedMotion}
              config={settings.mobileCanvasLyrics}
              seek={seek}
            />
          </div>

          <div
            data-testid="lyrics-sync-toolbar"
            aria-hidden={hideLyricsChrome}
            className={`shrink-0 flex items-center justify-center z-30 overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              hideLyricsChrome
                ? 'max-h-0 opacity-0 pt-0 pb-0 px-3 pointer-events-none'
                : 'max-h-20 opacity-100 pt-2 pb-1 px-3'
            }`}
          >
            {renderUtilityControls()}
          </div>

          {renderOffsetPopover()}
          {renderPickerModal()}
        </div>
      );
    }
    const isCurvedCarousel = lyricStyle === 'curved-carousel';
    const visibleOffsets = isCurvedCarousel
      ? [-3, -2, -1, 0, 1, 2, 3]
      : [-2, -1, 0, 1, 2];

    // Style-specific visual parameters — 6 unmistakably distinct spatial styles
    const getStyleMetrics = (offset: number) => {
      const absOff = Math.abs(offset);
      const isCenter = offset === 0 && activeIndex >= 0;

      if (lyricStyle === 'minimal') {
        return {
          scale: isCenter ? 1 : absOff === 1 ? 0.88 : 0.78,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? inactiveBaseOpacity
              : inactiveBaseOpacity * 0.42,
          rotateX: 0,
          rotateY: 0,
          rotateZ: 0,
          translateX: 0,
          translateZ: 0,
          blurPx: 0,
        };
      }

      if (lyricStyle === 'smooth-flow') {
        return {
          scale: isCenter ? 1.03 : absOff === 1 ? 0.87 : 0.74,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? Math.min(0.82, inactiveBaseOpacity * 1.1)
              : inactiveBaseOpacity * 0.45,
          rotateX: 0,
          rotateY: 0,
          rotateZ: 0,
          translateX: 0,
          translateZ: 0,
          blurPx: isCenter ? 0 : absOff === 1 ? 1.0 : 2.2,
          clipPath: undefined as string | undefined,
        };
      }

      if (lyricStyle === 'cinematic-reveal') {
        return {
          scale: isCenter ? 1.04 : absOff === 1 ? 0.9 : 0.8,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? inactiveBaseOpacity * 0.92
              : inactiveBaseOpacity * 0.36,
          rotateX: 0,
          rotateY: 0,
          rotateZ: 0,
          translateX: isCenter ? 0 : offset < 0 ? -12 : 12,
          translateZ: 0,
          blurPx: isCenter ? 0 : absOff === 1 ? 0.35 : 0.9,
          clipPath: isCenter ? 'inset(0 0% 0 0)' : 'inset(0 6% 0 0)',
        };
      }

      if (lyricStyle === 'karaoke-glow') {
        return {
          scale: isCenter ? 1.07 : absOff === 1 ? 0.82 : 0.66,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? inactiveBaseOpacity * 0.96
              : inactiveBaseOpacity * 0.42,
          rotateX: isCenter ? 0 : offset * -8,
          rotateY: 0,
          rotateZ: 0,
          translateX: 0,
          translateZ: isCenter ? 46 : absOff === 1 ? -38 : -96,
          blurPx: isCenter ? 0 : absOff === 1 ? 0.35 : 1.1,
          clipPath: undefined as string | undefined,
        };
      }

      if (lyricStyle === 'curved-carousel') {
        const isCompact = compactStage || isMobileViewport;
        const radius = isCompact ? 185 : 240;
        const thetaDeg = offset * (isCompact ? 18 : 20);
        const thetaRad = (thetaDeg * Math.PI) / 180;
        const zDrum = Math.round(radius * (Math.cos(thetaRad) - 1) + 84);
        return {
          scale: isCenter
            ? 1.02
            : absOff === 1
              ? 0.84
              : absOff === 2
                ? 0.68
                : 0.54,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? Math.min(0.85, inactiveBaseOpacity * 1.15)
              : absOff === 2
                ? inactiveBaseOpacity * 0.62
                : inactiveBaseOpacity * 0.3,
          rotateX: isCenter ? 0 : -thetaDeg,
          rotateY: 0,
          rotateZ: 0,
          translateX: 0,
          translateZ: zDrum,
          blurPx: isCenter ? 0 : absOff === 1 ? 0.45 : absOff === 2 ? 1.25 : 2.3,
          clipPath: undefined as string | undefined,
        };
      }

      if (lyricStyle === 'floating-depth') {
        return {
          scale: isCenter ? 1.02 : absOff === 1 ? 0.82 : 0.64,
          opacity: isCenter
            ? 1
            : absOff === 1
              ? Math.min(0.88, inactiveBaseOpacity * 1.15)
              : inactiveBaseOpacity * 0.48,
          rotateX: isCenter ? 0 : offset * (absOff === 1 ? -12 : -22),
          rotateY: isCenter ? 0 : offset * 7,
          rotateZ: isCenter ? 0 : offset * -1.4,
          translateX: isCenter
            ? 0
            : Math.round(
                Math.sin(offset * 1.2) * (compactStage || isMobileViewport ? 10 : 28)
              ),
          translateZ: isCenter ? 104 : absOff === 1 ? -90 : -210,
          blurPx: isCenter ? 0 : absOff === 1 ? 0.55 : 1.6,
          clipPath: undefined as string | undefined,
        };
      }

      // Depth Zoom ('cinematic-3d'): dramatic forward Z-zoom onto active lyric & deep Z recession on exit
      return {
        scale: isCenter ? 1.08 : absOff === 1 ? 0.72 : 0.5,
        opacity: isCenter
          ? 1
          : absOff === 1
            ? inactiveBaseOpacity * 0.9
            : inactiveBaseOpacity * 0.34,
        rotateX: isCenter ? 0 : offset * (absOff === 1 ? -10 : -18),
        rotateY: 0,
        rotateZ: 0,
        translateX: 0,
        translateZ: isCenter ? 96 : absOff === 1 ? -115 : -250,
        blurPx: isCenter ? 0 : absOff === 1 ? 0.85 : 2.2,
        clipPath: undefined as string | undefined,
      };
    };

    const STAGE_PERSPECTIVE = 1180;
    const isStagePerspective =
      lyricStyle === 'cinematic-3d' ||
      lyricStyle === 'curved-carousel' ||
      lyricStyle === 'floating-depth' ||
      lyricStyle === 'karaoke-glow';

    // Fallback estimated height before ResizeObserver fires on first paint (invariant of active state)
    const estimateHeight = (text: string) => {
      const charsPerLine = compactStage || isMobileViewport ? 22 : 34;
      const wrappedLines = Math.max(1, Math.ceil(text.length / charsPerLine));
      const linePx = (isMobileViewport ? 31 : 42) * fontSizeMult;
      return wrappedLines * linePx + 14;
    };

    // Projected on-screen visual height accounting for scale, perspective foreshortening, and 3D rotation envelope
    const getScreenHeight = (offset: number) => {
      const idx = baseAnchor + offset;
      if (idx < 0 || idx >= lines.length) return 0;
      const rawH =
        measuredHeights[idx] || estimateHeight(lines[idx].text);
      const metrics = getStyleMetrics(offset);
      const persp = isStagePerspective
        ? STAGE_PERSPECTIVE / (STAGE_PERSPECTIVE - metrics.translateZ)
        : 1;
      const rotYRad = Math.abs((metrics.rotateY * Math.PI) / 180);
      const rotZRad = Math.abs((metrics.rotateZ * Math.PI) / 180);
      const tiltEnvelope =
        isStagePerspective
          ? Math.sin(rotYRad) * (compactStage || isMobileViewport ? 110 : 280) +
            Math.sin(rotZRad) * (compactStage || isMobileViewport ? 85 : 190)
          : 0;
      return (rawH * metrics.scale + tiltEnvelope) * persp;
    };

    // Dynamic cumulative screen-space vertical offsets computed from projected heights so lines NEVER overlap
    const gapPrimary = Math.round(
      (isCurvedCarousel
        ? compactStage || isMobileViewport
          ? 11
          : 16
        : compactStage || isMobileViewport
          ? 14
          : 24) * Math.max(0.9, fontSizeMult)
    );
    const gapOuter = Math.round(
      gapPrimary * (isCurvedCarousel ? 0.72 : 0.85)
    );

    const screenH0 = getScreenHeight(0);
    const screenYPositions: Record<number, number> = { 0: 0 };
    const cssYPositions: Record<number, number> = { 0: 0 };
    let posCursor = screenH0 / 2;
    let negCursor = screenH0 / 2;
    const maxOffset = isCurvedCarousel ? 3 : 2;

    for (let step = 1; step <= maxOffset; step++) {
      const g = step === 1 ? gapPrimary : gapOuter;
      const shDown = getScreenHeight(step);
      const shUp = getScreenHeight(-step);
      const minDownY = posCursor + g + shDown / 2;
      const minUpY = negCursor + g + shUp / 2;

      if (isCurvedCarousel) {
        const arcR = compactStage || isMobileViewport ? 165 : 225;
        const arcDeg = step * (compactStage || isMobileViewport ? 18 : 20);
        const arcY = arcR * Math.sin((arcDeg * Math.PI) / 180);
        screenYPositions[step] = Math.max(minDownY, arcY);
        screenYPositions[-step] = -Math.max(minUpY, arcY);
      } else {
        screenYPositions[step] = minDownY;
        screenYPositions[-step] = -minUpY;
      }

      const mDown = getStyleMetrics(step);
      const mUp = getStyleMetrics(-step);
      cssYPositions[step] = isStagePerspective
        ? screenYPositions[step] *
          ((STAGE_PERSPECTIVE - mDown.translateZ) / STAGE_PERSPECTIVE)
        : screenYPositions[step];
      cssYPositions[-step] = isStagePerspective
        ? screenYPositions[-step] *
          ((STAGE_PERSPECTIVE - mUp.translateZ) / STAGE_PERSPECTIVE)
        : screenYPositions[-step];

      posCursor = screenYPositions[step] + shDown / 2;
      negCursor = Math.abs(screenYPositions[-step]) + shUp / 2;
    }

    // Responsive typography adaptation for very long phrases (wraps cleanly, never clips)
    const getFontPx = (text: string) => {
      const len = text.length;
      const baseDesktop = isMobileViewport
        ? compactStage
          ? 24
          : stageHeight < 280
            ? 24
            : 30
        : compactStage
          ? 35
          : 50;
      const lengthFactor =
        len > 105 ? 0.62 : len > 74 ? 0.74 : len > 48 ? 0.86 : 1;
      const px = Math.round(baseDesktop * fontSizeMult * lengthFactor);
      return Math.max(isMobileViewport ? 17 : 22, Math.min(68, px));
    };

    const activeLineSpanSec =
      lines[baseAnchor + 1] && lines[baseAnchor]
        ? Math.max(0.25, lines[baseAnchor + 1].time - lines[baseAnchor].time)
        : 3.4;

    // Smooth continuous transition config (clamped cleanly on short lines so rapid lyrics never lag)
    const getTransition = () => {
      if (settings.reducedMotion) {
        return { duration: 0 };
      }
      if (activeLineSpanSec < 0.95) {
        return {
          duration: Math.max(0.08, Math.min(0.22, Number((activeLineSpanSec * 0.28).toFixed(2)))),
          ease: [0.22, 1, 0.36, 1] as const,
        };
      }
      if (isDistantSeek) {
        return { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const };
      }
      if (settings.lyricsAnimationIntensity === 'low') {
        return { duration: 0.42, ease: [0.25, 0.9, 0.35, 1] as const };
      }
      if (settings.lyricsAnimationIntensity === 'high') {
        return {
          type: 'spring' as const,
          stiffness: 175,
          damping: 27,
          mass: 0.92,
        };
      }
      // Medium default: smooth 540ms continuous cubic-bezier glide
      return { duration: 0.54, ease: [0.22, 1, 0.36, 1] as const };
    };

    const transitionConfig = getTransition();
    const maxSafeHalfSpan = Math.max(140, stageHeight * 0.5);

    return (
      <div
        data-lyrics-style={lyricStyle}
        className="relative w-full h-full flex flex-col min-h-0 select-none"
      >
        {/* Main Lyric Stage Viewport (completely transparent — no rectangular box behind lyrics) */}
        <div
          ref={stageRef}
          className="relative flex-1 min-h-0 w-full flex items-center justify-center px-3 sm:px-8 overflow-hidden"
          style={{
            perspective: isStagePerspective ? `${STAGE_PERSPECTIVE}px` : undefined,
          }}
        >
          <div
            className={`relative w-full ${
              compactStage ? 'max-w-xl' : 'max-w-4xl'
            } h-full flex items-center justify-center`}
            style={{
              transformStyle: isStagePerspective ? 'preserve-3d' : undefined,
            }}
          >
            <AnimatePresence initial={false}>
              {visibleOffsets.map((offset) => {
                const lineIndex = baseAnchor + offset;
                if (lineIndex < 0 || lineIndex >= lines.length) return null;

                const line = lines[lineIndex];
                const isCenter = offset === 0 && activeIndex >= 0;
                const absOff = Math.abs(offset);
                const metrics = getStyleMetrics(offset);
                const targetY = cssYPositions[offset];
                const screenY = screenYPositions[offset];
                const lineHalfH = getScreenHeight(offset) / 2;

                // Only hide extreme outer lines (+/-2, +/-3) if container is too short to fit without clipping
                if (
                  absOff >= 2 &&
                  Math.abs(screenY) + lineHalfH > maxSafeHalfSpan
                ) {
                  return null;
                }

                const fontPx = getFontPx(line.text);
                const edgeFadeMult =
                  absOff === 1 && Math.abs(screenY) + lineHalfH > maxSafeHalfSpan
                    ? 0.72
                    : 1;

                const textShadow = (() => {
                  if (!isCenter) return textDepthShadow;
                  if (isMobileViewport) {
                    if (lyricStyle === 'minimal') return textDepthShadow;
                    if (lyricStyle === 'karaoke-glow') {
                      return joinShadows(textDepthShadow, '0 0 18px rgba(var(--vybe-accent), 0.72)');
                    }
                    if (lyricStyle === 'cinematic-3d' || lyricStyle === 'floating-depth') {
                      return joinShadows(textDepthShadow, '0 0 22px rgba(var(--vybe-glow), 0.56)');
                    }
                    return joinShadows(textDepthShadow, '0 0 16px rgba(var(--vybe-glow), 0.42)');
                  }
                  if (lyricStyle === 'minimal') {
                    return joinShadows(textDepthShadow, '0 2px 12px rgba(0, 0, 0, 0.38)');
                  }
                  if (lyricStyle === 'smooth-flow') {
                    return joinShadows(textDepthShadow, '0 6px 24px rgba(0, 0, 0, 0.48), 0 0 28px rgba(var(--vybe-glow), 0.32)');
                  }
                  if (lyricStyle === 'cinematic-reveal') {
                    return joinShadows(textDepthShadow, '0 4px 20px rgba(0,0,0,0.55), 0 0 32px rgba(var(--vybe-accent), 0.48)');
                  }
                  if (lyricStyle === 'karaoke-glow') {
                    return joinShadows(textDepthShadow, '0 0 22px rgba(var(--vybe-accent), 0.88), 0 0 52px rgba(var(--vybe-glow), 0.8), 0 8px 24px rgba(0,0,0,0.6)');
                  }
                  if (lyricStyle === 'curved-carousel') {
                    return joinShadows(textDepthShadow, '0 4px 22px rgba(0, 0, 0, 0.58), 0 0 42px rgba(var(--vybe-glow), 0.58)');
                  }
                  if (lyricStyle === 'floating-depth') {
                    return joinShadows(textDepthShadow, '0 10px 34px rgba(0, 0, 0, 0.68), 0 0 42px rgba(var(--vybe-glow), 0.58)');
                  }
                  // cinematic-3d (Depth Zoom)
                  return joinShadows(textDepthShadow, '0 3px 0 rgba(0,0,0,0.34), 0 7px 0 rgba(0,0,0,0.22), 0 18px 38px rgba(0,0,0,0.62), 0 0 46px rgba(var(--vybe-glow), 0.7)');
                })();

                const isCinematicReveal = lyricStyle === 'cinematic-reveal';
                const isDepthZoom = lyricStyle === 'cinematic-3d';

                return (
                  <motion.button
                    key={`${currentTrack.id}-${lineIndex}`}
                    ref={getMeasuredLineRef(lineIndex)}
                    type="button"
                    data-lyric-offset={offset}
                    onClick={() => seek(Math.max(0, line.time + lyricsOffset))}
                    initial={
                      settings.reducedMotion
                        ? false
                        : isCinematicReveal
                          ? {
                              opacity: 0,
                              x: -24,
                              y: targetY + 12,
                              scale: metrics.scale * 0.96,
                              ...(avoidFilterAndClip
                                ? {}
                                : {
                                    clipPath: 'inset(0 100% 0 0)',
                                    filter: 'blur(2px)',
                                  }),
                            }
                          : isDepthZoom
                            ? {
                                opacity: 0,
                                x: 0,
                                y: targetY + (offset >= 0 ? 44 : -44),
                                z: -240,
                                rotateX: metrics.rotateX,
                                scale: 0.52,
                                ...(avoidFilterAndClip ? {} : { filter: 'blur(2px)' }),
                              }
                            : {
                                opacity: 0,
                                x: metrics.translateX,
                                y: targetY + (offset >= 0 ? 46 : -46),
                                z: metrics.translateZ - 36,
                                rotateX: metrics.rotateX,
                                scale: metrics.scale * 0.92,
                                ...(avoidFilterAndClip ? {} : { filter: 'blur(1.5px)' }),
                              }
                    }
                    animate={{
                      opacity: metrics.opacity * edgeFadeMult,
                      x: metrics.translateX,
                      y: targetY,
                      z: metrics.translateZ,
                      rotateX: metrics.rotateX,
                      rotateY: metrics.rotateY,
                      rotateZ: metrics.rotateZ,
                      scale: metrics.scale,
                      ...(avoidFilterAndClip
                        ? {}
                        : {
                            filter:
                              metrics.blurPx > 0
                                ? `blur(${metrics.blurPx}px)`
                                : 'blur(0px)',
                            ...(isCinematicReveal
                              ? { clipPath: metrics.clipPath || 'inset(0 0% 0 0)' }
                              : {}),
                          }),
                    }}
                    exit={
                      settings.reducedMotion
                        ? { opacity: 0 }
                        : isCinematicReveal
                          ? {
                              opacity: 0,
                              x: 22,
                              y: targetY - 14,
                              ...(avoidFilterAndClip
                                ? {}
                                : {
                                    clipPath: 'inset(0 0 0 100%)',
                                    filter: 'blur(2px)',
                                  }),
                            }
                          : isDepthZoom
                            ? {
                                opacity: 0,
                                y: targetY + (offset <= 0 ? -44 : 44),
                                z: -240,
                                scale: 0.58,
                                ...(avoidFilterAndClip ? {} : { filter: 'blur(2px)' }),
                              }
                            : {
                                opacity: 0,
                                x: metrics.translateX,
                                y: targetY + (offset <= 0 ? -48 : 48),
                                z: metrics.translateZ - 42,
                                scale: metrics.scale * 0.88,
                                ...(avoidFilterAndClip ? {} : { filter: 'blur(1.5px)' }),
                              }
                    }
                    transition={transitionConfig}
                    style={{
                      transformStyle: isStagePerspective
                        ? 'preserve-3d'
                        : undefined,
                      willChange: avoidFilterAndClip
                        ? 'transform, opacity'
                        : 'transform, opacity, filter',
                      zIndex: 40 - absOff * 10,
                    }}
                    className="absolute inset-x-0 mx-auto w-full max-w-[min(46rem,calc(100vw-48px))] min-[1200px]:max-w-[min(46rem,56vw)] text-center cursor-pointer focus-visible:outline-none px-2 sm:px-6 bg-transparent border-0 shadow-none"
                  >
                    <span
                      className={`block max-w-[94%] sm:max-w-[90%] mx-auto tracking-tight text-balance break-words leading-[1.18] transition-colors duration-300 ${
                        lyricStyle === 'minimal'
                          ? isCenter
                            ? 'font-medium text-white'
                            : 'font-medium text-zinc-200 hover:text-white'
                          : lyricStyle === 'smooth-flow'
                            ? isCenter
                              ? 'font-display font-semibold text-white'
                              : 'font-display font-semibold text-zinc-200 hover:text-white'
                            : isCenter
                              ? 'font-display font-bold text-white'
                              : 'font-display font-bold text-zinc-100 hover:text-white'
                      }`}
                      style={{
                        fontSize: `${fontPx}px`,
                        fontFamily: hasCustomFontOverride
                          ? styleFontFamilyCss
                          : undefined,
                        fontWeight: hasCustomFontOverride
                          ? styleFontWeight
                          : undefined,
                        letterSpacing: `${resolvedStyleCfg.letterSpacing}em`,
                        color:
                          hasCustomColorOverride && isCenter
                            ? resolveLyricTextColor(resolvedStyleCfg, true)
                            : lyricStyle === 'karaoke-glow' &&
                                isCenter &&
                                (!line.words || line.words.length === 0)
                              ? 'rgb(var(--vybe-accent))'
                              : undefined,
                        textShadow:
                          styleGlowMult > 1.25 && isCenter
                            ? joinShadows(textShadow, '0 0 36px rgba(var(--vybe-glow), 0.72)')
                            : textShadow,
                        filter:
                          !isCenter && styleBlurMult > 1.25 && !avoidFilterAndClip
                            ? `blur(${Math.min(4, metrics.blurPx * styleBlurMult)}px)`
                            : undefined,
                      }}
                    >
                      {renderLineText(line, isCenter)}
                    </span>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </div>

        {/* Dedicated Non-Overlapping Bottom Sync Toolbar */}
        <div
          data-testid="lyrics-sync-toolbar"
          aria-hidden={hideLyricsChrome}
          className={`shrink-0 flex items-center justify-center z-30 overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            hideLyricsChrome
              ? 'max-h-0 opacity-0 pt-0 pb-0 px-3 pointer-events-none'
              : 'max-h-20 opacity-100 pt-2 pb-1 px-3'
          }`}
        >
          {renderUtilityControls()}
        </div>

        {renderOffsetPopover()}
        {renderPickerModal()}
      </div>
    );
  }

  // ===========================================================================
  // SYNCHRONIZED SCROLLING LYRICS (Lyrics Only mode)
  // ===========================================================================
  // Constant typography dimensions prevent document-flow reflow when lines highlight;
  // emphasis is driven strictly via GPU-composited scale, opacity, stroke, and text-local shadow.
  const scrollFontPx = Math.max(
    15,
    Math.min(
      44,
      Math.round((isMobileViewport ? 20 : 27) * fontSizeMult)
    )
  );

  const scrollActiveSpanSec =
    lines[baseAnchor + 1] && lines[baseAnchor]
      ? Math.max(0.25, lines[baseAnchor + 1].time - lines[baseAnchor].time)
      : 3.4;

  const baseScrollDuration =
    settings.reducedMotion
      ? 0
      : settings.lyricsAnimationIntensity === 'low'
        ? 0.24
        : settings.lyricsAnimationIntensity === 'high'
          ? 0.48
          : 0.36;

  const scrollDuration =
    settings.reducedMotion
      ? 0
      : scrollActiveSpanSec < 0.9
        ? Math.min(baseScrollDuration, Math.max(0.1, Number((scrollActiveSpanSec * 0.32).toFixed(2))))
        : baseScrollDuration;

  return (
    <div
      data-lyrics-style={lyricStyle}
      className="relative w-full h-full flex flex-col min-h-0 overflow-hidden"
    >
      {syncPickMode && (
        <div className="mx-3 sm:mx-4 mt-1 px-3 py-1.5 rounded-xl bg-white/15 text-xs text-white flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{t('lyrics.clickLinePrompt')}</span>
          <button
            type="button"
            onClick={() => setSyncPickMode(false)}
            className="text-zinc-300 hover:text-white shrink-0"
          >
            {t('common.cancel')}
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onWheel={() => setManualScrolling(true)}
        onTouchMove={() => setManualScrolling(true)}
        data-testid="lyrics-scrolling-container"
        className="flex-1 overflow-y-auto overflow-x-hidden lyrics-scroll-container px-2 sm:px-5 py-[14dvh] sm:py-[22vh] space-y-2.5 sm:space-y-4.5"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.82) 10%, black 18%, black 82%, rgba(0,0,0,0.82) 90%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.82) 10%, black 18%, black 82%, rgba(0,0,0,0.82) 90%, transparent 100%)',
        }}
      >
        {lines.map((line, index) => {
          const isActive = index === activeIndex;
          const isPast = activeIndex >= 0 && index < activeIndex;
          const isSyncSelected = syncPickMode && index === selectedSyncLineIdx;

          const inactiveOpacity = isPast
            ? Math.max(0.14, inactiveBaseOpacity * 0.65)
            : Math.max(0.18, inactiveBaseOpacity * 0.88);

          const activeShadow =
            lyricStyle === 'minimal'
              ? textDepthShadow
              : isMobileViewport
                ? lyricStyle === 'karaoke-glow'
                  ? joinShadows(textDepthShadow, '0 0 18px rgba(var(--vybe-accent), 0.72)')
                  : joinShadows(textDepthShadow, '0 0 18px rgba(var(--vybe-glow), 0.45)')
                : lyricStyle === 'karaoke-glow'
                  ? joinShadows(textDepthShadow, '0 0 24px rgba(var(--vybe-accent), 0.78), 0 0 42px rgba(var(--vybe-glow), 0.65)')
                  : joinShadows(textDepthShadow, '0 0 24px rgba(255, 255, 255, 0.38), 0 0 36px rgba(var(--vybe-glow), 0.52)');

          const isFloatingCard = lyricStyle === 'floating-depth';

          return (
            <motion.button
              key={`${currentTrack.id}-${line.time}-${index}`}
              ref={(el) => {
                lineRefs.current[index] = el;
              }}
              type="button"
              data-no-immersive="true"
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
                    : inactiveOpacity,
                scale: isActive
                  ? lyricStyle === 'minimal'
                    ? 1.025
                    : 1.045
                  : 0.96,
                x:
                  lyricStyle === 'cinematic-reveal' && isActive
                    ? 4
                    : 0,
                ...(avoidFilterAndClip
                  ? {}
                  : {
                      filter:
                        !isActive && lyricStyle === 'smooth-flow'
                          ? 'blur(0.75px)'
                          : 'blur(0px)',
                    }),
              }}
              transition={{
                duration: scrollDuration,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ willChange: 'transform, opacity' }}
              className={`block w-full max-w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30 origin-left transition-colors ${
                isFloatingCard
                  ? `rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 border ${
                      isActive
                        ? 'bg-white/[0.10] border-white/25'
                        : 'bg-white/[0.03] border-white/10'
                    }`
                  : 'rounded-lg px-1 py-0.5'
              } ${isSyncSelected ? 'ring-1 ring-white/40 px-2 bg-white/10' : ''}`}
            >
              <span
                className={`block w-[94%] sm:w-[92%] leading-[1.32] sm:leading-[1.38] tracking-tight transition-colors duration-300 break-words [overflow-wrap:anywhere] ${
                  lyricStyle === 'minimal'
                    ? 'font-medium'
                    : 'font-display font-semibold'
                } ${isActive ? 'text-white' : 'text-white/80 hover:text-white'}`}
                style={{
                  fontSize: `${scrollFontPx}px`,
                  fontFamily:
                    isKineticStyle || hasCustomFontOverride
                      ? styleFontFamilyCss
                      : undefined,
                  fontWeight:
                    isKineticStyle || hasCustomFontOverride
                      ? styleFontWeight
                      : undefined,
                  letterSpacing: `${resolvedStyleCfg.letterSpacing}em`,
                  lineHeight: resolvedStyleCfg.lineSpacing,
                  color:
                    isActive &&
                    (hasCustomColorOverride || isKineticStyle) &&
                    (!line.words || line.words.length === 0)
                      ? resolveLyricTextColor(resolvedStyleCfg, true)
                      : isActive &&
                          lyricStyle === 'karaoke-glow' &&
                          (!line.words || line.words.length === 0)
                        ? 'rgb(var(--vybe-accent))'
                        : undefined,
                  textShadow: isActive ? activeShadow : textDepthShadow,
                }}
              >
                {renderLineText(line, isActive)}
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Dedicated Non-Overlapping Bottom Sync Toolbar (above playback bar) */}
      <div
        data-testid="lyrics-sync-toolbar"
        aria-hidden={hideLyricsChrome}
        className={`shrink-0 flex flex-wrap items-center justify-between gap-2 z-30 overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          hideLyricsChrome
            ? 'max-h-0 opacity-0 pt-0 pb-0 px-2 sm:px-3 pointer-events-none'
            : 'max-h-20 opacity-100 pt-1.5 pb-1 px-2 sm:px-3'
        }`}
      >
        <div>
          {manualScrolling && (
            <button
              type="button"
              onClick={handleReturnToCurrent}
              className="flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-medium text-white vybe-glass hover:bg-white/15 transition-colors shadow-lg whitespace-nowrap"
            >
              <LocateFixed className="w-3.5 h-3.5 shrink-0" />
              <span>{t('lyrics.followLyrics')}</span>
            </button>
          )}
        </div>

        <div className="opacity-90 hover:opacity-100 transition-opacity ml-auto">
          {renderUtilityControls()}
        </div>
      </div>

      {metadataSavedToast && (
        <div className="absolute top-3 right-4 z-40 px-3 py-1.5 rounded-xl vybe-glass text-xs text-white">
          {t('lyrics.metadataUpdatedShort')}
        </div>
      )}

      {renderOffsetPopover()}
      {renderPickerModal()}
    </div>
  );
}

export function LyricStyleAnimatedPreview({
  styleId,
  compact = false,
  configOverride,
}: {
  styleId: LyricStylePreset;
  compact?: boolean;
  configOverride?: LyricStyleCustomization;
}) {
  const { settings } = useVybe();
  const { t } = useTranslation();

  const previewSampleLines = [
    t('lyrics.sample1'),
    t('lyrics.sample2'),
    t('lyrics.sample3'),
    t('lyrics.sample4'),
  ];

  const effectiveConfig =
    configOverride ?? resolveLyricStyleConfig(styleId, settings);

  if (isKineticLyricStyle(styleId)) {
    return (
      <KineticStyleAnimatedPreview
        styleId={styleId}
        config={effectiveConfig}
        sampleLinesText={previewSampleLines}
        reducedMotion={settings.reducedMotion}
        compact={compact}
      />
    );
  }

  return (
    <ClassicLyricStyleAnimatedPreview
      styleId={styleId}
      compact={compact}
      effectiveConfig={effectiveConfig}
      previewSampleLines={previewSampleLines}
    />
  );
}

function ClassicLyricStyleAnimatedPreview({
  styleId,
  compact,
  effectiveConfig,
  previewSampleLines,
}: {
  styleId: LyricStylePreset;
  compact: boolean;
  effectiveConfig: LyricStyleCustomization;
  previewSampleLines: string[];
}) {
  const { settings } = useVybe();
  const [step, setStep] = useState(0);
  const [isVisible, setIsVisible] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '80px', threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (settings.reducedMotion || !isVisible) return;
    const baseMs =
      settings.lyricsAnimationIntensity === 'low'
        ? 2200
        : settings.lyricsAnimationIntensity === 'high'
          ? 1350
          : 1700;
    const ms = Math.round(
      baseMs / Math.max(0.5, Math.min(1.8, effectiveConfig.animationSpeed))
    );
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % 4);
    }, ms);
    return () => window.clearInterval(id);
  }, [
    settings.reducedMotion,
    settings.lyricsAnimationIntensity,
    effectiveConfig.animationSpeed,
    isVisible,
  ]);

  const durationSec = settings.reducedMotion
    ? 0
    : (settings.lyricsAnimationIntensity === 'low'
        ? 0.45
        : settings.lyricsAnimationIntensity === 'high'
          ? 0.72
          : 0.56) / Math.max(0.5, Math.min(1.8, effectiveConfig.animationSpeed));

  const customFontCss =
    effectiveConfig.fontFamily !== 'default'
      ? getLyricFontCssFamily(effectiveConfig.fontFamily, styleId)
      : undefined;
  const customColor =
    effectiveConfig.colorMode !== 'white'
      ? resolveLyricTextColor(effectiveConfig, true)
      : undefined;

  return (
    <div
      ref={containerRef}
      data-testid={`lyric-preview-${styleId}`}
      className={`relative w-full overflow-hidden rounded-xl border border-white/10 flex items-center justify-center select-none ${
        compact ? 'h-28' : 'h-40 sm:h-44'
      }`}
      style={{
        perspective: '520px',
        background:
          'radial-gradient(circle at 50% 45%, rgba(var(--vybe-primary), 0.22) 0%, rgba(10,12,20,0.88) 78%)',
      }}
    >
      <div
        className="relative w-full h-full flex items-center justify-center px-3"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {[-1, 0, 1].map((offset) => {
          const idx =
            (step + offset + previewSampleLines.length) %
            previewSampleLines.length;
          const isCenter = offset === 0;
          const line = previewSampleLines[idx];

          let y = offset * (compact ? 23 : 30);
          let z = 0;
          let rotX = 0;
          let rotY = 0;
          let x = 0;
          let scale = isCenter ? 1 : 0.78;
          let opacity = isCenter ? 1 : 0.42;

          if (styleId === 'curved-carousel') {
            rotX = offset * -24;
            z = isCenter ? 28 : -24;
            y = offset * (compact ? 22 : 28);
          } else if (styleId === 'cinematic-3d') {
            z = isCenter ? 36 : -68;
            scale = isCenter ? 1.05 : 0.68;
            opacity = isCenter ? 1 : 0.36;
          } else if (styleId === 'floating-depth') {
            z = isCenter ? 32 : -44;
            x = isCenter ? 0 : offset * 10;
            rotY = offset * 8;
          } else if (styleId === 'cinematic-reveal') {
            x = isCenter ? 0 : offset * 10;
          } else if (styleId === 'karaoke-glow') {
            scale = isCenter ? 1.04 : 0.76;
          }

          return (
            <motion.div
              key={`${styleId}-${idx}`}
              initial={false}
              animate={{
                y,
                z,
                x,
                rotateX: rotX,
                rotateY: rotY,
                scale,
                opacity,
                ...(styleId === 'cinematic-reveal'
                  ? {
                      clipPath: isCenter
                        ? 'inset(0 0% 0 0)'
                        : 'inset(0 18% 0 0)',
                    }
                  : {}),
              }}
              transition={{ duration: durationSec, ease: [0.22, 1, 0.36, 1] }}
              className={`absolute inset-x-3 text-center truncate ${
                styleId === 'floating-depth'
                  ? `rounded-lg px-2.5 py-1 border ${
                      isCenter
                        ? 'bg-white/15 border-white/30'
                        : 'bg-white/5 border-white/10'
                    }`
                  : ''
              }`}
            >
              <span
                className={`block truncate font-display ${
                  compact ? 'text-[11px]' : 'text-sm sm:text-base'
                } ${isCenter ? 'font-bold text-white' : 'font-medium text-zinc-300'}`}
                style={{
                  fontFamily: customFontCss,
                  letterSpacing: `${effectiveConfig.letterSpacing}em`,
                  color: isCenter
                    ? customColor ??
                      (styleId === 'karaoke-glow'
                        ? 'rgb(var(--vybe-accent))'
                        : undefined)
                    : undefined,
                  textShadow:
                    styleId === 'karaoke-glow' && isCenter
                      ? '0 0 16px rgba(var(--vybe-accent), 0.9)'
                      : undefined,
                }}
              >
                {line}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
