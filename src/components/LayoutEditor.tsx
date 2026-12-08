import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Grid,
  Loader2,
  Move,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { LAYOUT_PRESETS } from '../data/layoutPresets';
import { useTranslation } from '../i18n/useTranslation';
import { LayoutModuleId } from '../types/music';
import { CANVAS_LYRICS_QUEUE_BOUNDS } from '../utils/canvasLyricsLayout';

export interface ActiveSnapGuides {
  verticalLinesPct: number[];
  horizontalLinesPct: number[];
  equalSpacingHint: string | null;
}

interface RectPct {
  id: string;
  label: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function rectsOverlap(a: RectPct, b: RectPct, marginPct = 0.4): boolean {
  return !(
    a.right + marginPct <= b.left ||
    a.left >= b.right + marginPct ||
    a.bottom + marginPct <= b.top ||
    a.top >= b.bottom + marginPct
  );
}

interface LayoutEditorContextValue {
  activeModules: LayoutModuleId[];
  collidingModules: Partial<Record<LayoutModuleId, string[]>>;
  snapPosition: (
    moduleId: LayoutModuleId,
    rawX: number,
    rawY: number,
    wPct: number,
    hPct: number,
    prevX?: number,
    prevY?: number
  ) => { xPct: number; yPct: number };
  clearGuides: () => void;
}

const LayoutEditorContext = createContext<LayoutEditorContextValue | null>(
  null
);

export function useLayoutEditorContext() {
  return useContext(LayoutEditorContext);
}

interface LayoutEditorStageProps {
  activeModules: LayoutModuleId[];
  children: React.ReactNode;
}

export function LayoutEditorStage({
  activeModules,
  children,
}: LayoutEditorStageProps) {
  const {
    settings,
    isEditingLayout,
    setIsEditingLayout,
    selectedLayoutModule,
    setSelectedLayoutModule,
    snapToGrid,
    setSnapToGrid,
    preventLayoutOverlap,
    setPreventLayoutOverlap,
    getModuleGeometry,
    resetSelectedModule,
    resetCurrentLayout,
    resetAllLayouts,
    customLayouts,
    activeCustomLayoutId,
    saveCustomLayout,
    accountSaveStatus,
    accountSaveError,
    flushUserDataNow,
    navigateTo,
  } = useVybe();
  const { t, moduleLabel, presetCopy } = useTranslation();

  const [guides, setGuides] = useState<ActiveSnapGuides>({
    verticalLinesPct: [],
    horizontalLinesPct: [],
    equalSpacingHint: null,
  });
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [saveCustomOpen, setSaveCustomOpen] = useState(false);
  const [customNameInput, setCustomNameInput] = useState('');
  const [customSaveBusy, setCustomSaveBusy] = useState(false);
  const [customSaveFeedback, setCustomSaveFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [doneBusy, setDoneBusy] = useState(false);

  const clearGuides = useCallback(() => {
    setGuides({
      verticalLinesPct: [],
      horizontalLinesPct: [],
      equalSpacingHint: null,
    });
  }, []);

  // Build bounding boxes of all active modules for collision checks
  const getModuleRects = useCallback((): RectPct[] => {
    const rects: RectPct[] = [];
    for (const id of activeModules) {
      const g = getModuleGeometry(id);
      if (g.visible === false) continue;
      const w = g.wPct ?? 24;
      const h = g.hPct ?? 20;
      rects.push({
        id,
        label: moduleLabel(id),
        left: g.xPct - w / 2,
        right: g.xPct + w / 2,
        top: g.yPct - h / 2,
        bottom: g.yPct + h / 2,
      });
    }
    return rects;
  }, [activeModules, getModuleGeometry, moduleLabel]);

  const collidingModules = useMemo(() => {
    const result: Partial<Record<LayoutModuleId, string[]>> = {};
    if (!isEditingLayout) return result;
    const rects = getModuleRects();
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i];
      const overlaps: string[] = [];
      for (let j = 0; j < rects.length; j++) {
        if (i === j) continue;
        const b = rects[j];
        if (rectsOverlap(a, b, 0.25)) {
          overlaps.push(b.label);
        }
      }
      if (overlaps.length > 0) {
        result[a.id as LayoutModuleId] = overlaps;
      }
    }
    return result;
  }, [isEditingLayout, getModuleRects]);

  const collisionCount = Object.keys(collidingModules).length;

  const snapPosition = useCallback(
    (
      moduleId: LayoutModuleId,
      rawX: number,
      rawY: number,
      wPct: number,
      hPct: number,
      prevX?: number,
      prevY?: number
    ) => {
      const halfW = wPct / 2;
      const halfH = hPct / 2;

      // Keep inside safe viewport bounds (with Canvas+Lyrics zone guards)
      const isCanvasLyricsQueue =
        settings.visualMode === 'canvas-lyrics' && moduleId === 'queue';
      const minX = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.minLeftPct + halfW
        : halfW + 0.5;
      const maxX = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.maxRightPct - halfW
        : 99.5 - halfW;
      const minY = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.minTopPct + halfH
        : settings.visualMode === 'canvas-lyrics' &&
            (moduleId === 'progress' || moduleId === 'controls')
          ? 79 + halfH
          : halfH + 6.5;
      const maxY = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.maxBottomPct - halfH
        : 99.2 - halfH;

      let x = Math.max(minX, Math.min(maxX, rawX));
      let y = Math.max(minY, Math.min(maxY, rawY));

      if (snapToGrid) {
        x = Math.round(x / 2.5) * 2.5;
        y = Math.round(y / 2.5) * 2.5;
      }

      const vLines: number[] = [];
      const hLines: number[] = [];
      const threshold = 1.35;

      // Center & safe edge snap targets
      if (Math.abs(x - 50) <= threshold) {
        x = 50;
        vLines.push(50);
      } else if (Math.abs(x - halfW - 2) <= threshold) {
        x = halfW + 2;
        vLines.push(2);
      } else if (Math.abs(x + halfW - 98) <= threshold) {
        x = 98 - halfW;
        vLines.push(98);
      }

      if (Math.abs(y - 50) <= threshold) {
        y = 50;
        hLines.push(50);
      } else if (Math.abs(y - halfH - 7.5) <= threshold) {
        y = halfH + 7.5;
        hLines.push(7.5);
      } else if (Math.abs(y + halfH - 97.5) <= threshold) {
        y = 97.5 - halfH;
        hLines.push(97.5);
      }

      // Sibling edge, center & equal-spacing snapping
      const siblingRects: RectPct[] = [];

      for (const otherId of activeModules) {
        if (otherId === moduleId) continue;
        const og = getModuleGeometry(otherId);
        if (og.visible === false) continue;
        const ow = og.wPct ?? 24;
        const oh = og.hPct ?? 20;
        siblingRects.push({
          id: otherId,
          label: moduleLabel(otherId),
          left: og.xPct - ow / 2,
          right: og.xPct + ow / 2,
          top: og.yPct - oh / 2,
          bottom: og.yPct + oh / 2,
        });

        // Horizontal alignments (x center, left edge, right edge)
        if (Math.abs(x - og.xPct) <= threshold) {
          x = og.xPct;
          vLines.push(og.xPct);
        } else if (Math.abs(x - halfW - (og.xPct - ow / 2)) <= threshold) {
          x = og.xPct - ow / 2 + halfW;
          vLines.push(og.xPct - ow / 2);
        } else if (Math.abs(x + halfW - (og.xPct + ow / 2)) <= threshold) {
          x = og.xPct + ow / 2 - halfW;
          vLines.push(og.xPct + ow / 2);
        }

        // Vertical alignments (y center, top edge, bottom edge)
        if (Math.abs(y - og.yPct) <= threshold) {
          y = og.yPct;
          hLines.push(og.yPct);
        } else if (Math.abs(y - halfH - (og.yPct - oh / 2)) <= threshold) {
          y = og.yPct - oh / 2 + halfH;
          hLines.push(og.yPct - oh / 2);
        } else if (Math.abs(y + halfH - (og.yPct + oh / 2)) <= threshold) {
          y = og.yPct + oh / 2 - halfH;
          hLines.push(og.yPct + oh / 2);
        }
      }

      // Check equal vertical or horizontal spacing against pairs of siblings
      let equalSpacingHint: string | null = null;
      if (siblingRects.length >= 2) {
        const sortedX = [...siblingRects].sort((a, b) => a.left - b.left);
        for (let i = 0; i < sortedX.length - 1; i++) {
          const gap = sortedX[i + 1].left - sortedX[i].right;
          if (gap > 1 && gap < 15) {
            const candidateRightOfSecond = sortedX[i + 1].right + gap + halfW;
            if (Math.abs(x - candidateRightOfSecond) <= threshold) {
              x = candidateRightOfSecond;
              equalSpacingHint = t('layout.equalHorizontalGap', {
                gap: gap.toFixed(1),
              });
              break;
            }
          }
        }
      }

      // Optional collision prevention: slide cleanly outside overlapping sibling boxes
      if (preventLayoutOverlap) {
        const pad = 0.8;
        const candidate: RectPct = {
          id: moduleId,
          label: moduleId,
          left: x - halfW,
          right: x + halfW,
          top: y - halfH,
          bottom: y + halfH,
        };

        for (const sib of siblingRects) {
          if (!rectsOverlap(candidate, sib, pad)) continue;
          const pushLeftX = sib.left - pad - halfW;
          const pushRightX = sib.right + pad + halfW;
          const pushUpY = sib.top - pad - halfH;
          const pushDownY = sib.bottom + pad + halfH;

          const options: { nx: number; ny: number; dist: number }[] = [];
          if (pushLeftX >= halfW + 0.5) {
            options.push({ nx: pushLeftX, ny: y, dist: Math.abs(x - pushLeftX) });
          }
          if (pushRightX <= 99.5 - halfW) {
            options.push({ nx: pushRightX, ny: y, dist: Math.abs(x - pushRightX) });
          }
          if (pushUpY >= halfH + 6.5) {
            options.push({ nx: x, ny: pushUpY, dist: Math.abs(y - pushUpY) });
          }
          if (pushDownY <= 99.2 - halfH) {
            options.push({ nx: x, ny: pushDownY, dist: Math.abs(y - pushDownY) });
          }

          options.sort((a, b) => a.dist - b.dist);
          let resolved = false;
          for (const opt of options) {
            const testRect: RectPct = {
              id: moduleId,
              label: moduleId,
              left: opt.nx - halfW,
              right: opt.nx + halfW,
              top: opt.ny - halfH,
              bottom: opt.ny + halfH,
            };
            if (!siblingRects.some((s) => rectsOverlap(testRect, s, pad * 0.5))) {
              x = opt.nx;
              y = opt.ny;
              candidate.left = x - halfW;
              candidate.right = x + halfW;
              candidate.top = y - halfH;
              candidate.bottom = y + halfH;
              resolved = true;
              break;
            }
          }
          if (!resolved && prevX !== undefined && prevY !== undefined) {
            x = prevX;
            y = prevY;
            break;
          }
        }
      }

      setGuides({
        verticalLinesPct: Array.from(new Set(vLines.map((n) => Number(n.toFixed(2))))),
        horizontalLinesPct: Array.from(
          new Set(hLines.map((n) => Number(n.toFixed(2))))
        ),
        equalSpacingHint,
      });

      return {
        xPct: Math.max(minX, Math.min(maxX, x)),
        yPct: Math.max(minY, Math.min(maxY, y)),
      };
    },
    [
      activeModules,
      getModuleGeometry,
      snapToGrid,
      preventLayoutOverlap,
      moduleLabel,
      settings.visualMode,
      t,
    ]
  );

  const activePresetMeta =
    LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset) ??
    LAYOUT_PRESETS[0];
  const localizedPreset = presetCopy(activePresetMeta.id);
  const activeCustomLayout = useMemo(
    () =>
      activeCustomLayoutId
        ? customLayouts.find((item) => item.id === activeCustomLayoutId) ?? null
        : null,
    [activeCustomLayoutId, customLayouts]
  );

  const handleSaveCustomOnStage = async () => {
    if (customSaveBusy) return;
    setCustomSaveBusy(true);
    setCustomSaveFeedback(null);
    try {
      const res = await saveCustomLayout(customNameInput);
      if (!res.ok) {
        setCustomSaveFeedback({
          ok: false,
          text: res.error || t('settings.unsavedSaveError'),
        });
        return;
      }
      setCustomNameInput('');
      setSaveCustomOpen(false);
      setCustomSaveFeedback({
        ok: true,
        text: t('layout.customSavedNotice', {
          name: res.layout?.name || customNameInput.trim(),
        }),
      });
    } finally {
      setCustomSaveBusy(false);
    }
  };

  const handleDoneEditing = async () => {
    if (doneBusy) return;
    setDoneBusy(true);
    setConfirmResetAll(false);
    try {
      await flushUserDataNow();
    } finally {
      setDoneBusy(false);
      setIsEditingLayout(false);
    }
  };

  return (
    <LayoutEditorContext.Provider
      value={{ activeModules, collidingModules, snapPosition, clearGuides }}
    >
      <div
        className="relative w-full h-full pointer-events-none"
        data-layout-preset={settings.layoutPreset}
        data-editing-layout={isEditingLayout ? 'true' : 'false'}
        onPointerDown={(e) => {
          if (isEditingLayout && e.target === e.currentTarget) {
            setSelectedLayoutModule(null);
          }
        }}
      >
        {/* Subtle optional grid overlay only during Edit Layout + Grid Snap */}
        {isEditingLayout && snapToGrid && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[15] pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.16) 1px, transparent 1px)',
              backgroundSize: '2.5vw 2.5vh',
            }}
          />
        )}

        {/* Dynamic Alignment Guides shown strictly while dragging */}
        {isEditingLayout && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[45] pointer-events-none"
          >
            {guides.verticalLinesPct.map((pct) => (
              <div
                key={`v-${pct}`}
                className="absolute top-0 bottom-0 w-px"
                style={{
                  left: `${pct}%`,
                  background:
                    pct === 50
                      ? 'rgba(var(--vybe-accent), 0.9)'
                      : 'rgba(255, 255, 255, 0.55)',
                  boxShadow:
                    pct === 50
                      ? '0 0 10px rgba(var(--vybe-accent), 0.75)'
                      : undefined,
                }}
              />
            ))}
            {guides.horizontalLinesPct.map((pct) => (
              <div
                key={`h-${pct}`}
                className="absolute left-0 right-0 h-px"
                style={{
                  top: `${pct}%`,
                  background:
                    pct === 50
                      ? 'rgba(var(--vybe-accent), 0.9)'
                      : 'rgba(255, 255, 255, 0.55)',
                  boxShadow:
                    pct === 50
                      ? '0 0 10px rgba(var(--vybe-accent), 0.75)'
                      : undefined,
                }}
              />
            ))}
            {guides.equalSpacingHint && (
              <div className="fixed top-28 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/75 border border-white/20 text-[11px] font-medium text-white backdrop-blur-md">
                {guides.equalSpacingHint}
              </div>
            )}
          </div>
        )}

        {/* Modular Floating Panels */}
        {children}

        {/* Floating Edit Layout Toolbar */}
        {isEditingLayout && (
          <div
            role="region"
            aria-label={t('layout.editorTitle')}
            className="fixed top-[max(56px,calc(env(safe-area-inset-top,0px)+52px))] sm:top-[62px] left-1/2 -translate-x-1/2 z-[60] pointer-events-auto vybe-glass-floating rounded-2xl px-3 sm:px-3.5 py-2 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 border border-white/25 shadow-2xl max-w-[calc(100vw-24px)] max-h-[34dvh] overflow-y-auto vybe-scroll"
          >
            <div className="flex items-center gap-1.5 pr-2 border-r border-white/15">
              <Move className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                {t('nav.editLayout')} · {localizedPreset.name}
                {activeCustomLayout ? ` (${activeCustomLayout.name})` : ''}
              </span>
              {selectedLayoutModule && (
                <span className="text-[11px] text-zinc-300 whitespace-nowrap">
                  · {moduleLabel(selectedLayoutModule)}
                </span>
              )}
            </div>

            {accountSaveStatus === 'saving' && (
              <span
                role="status"
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 text-[11px] text-zinc-200 whitespace-nowrap"
              >
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{t('persistence.statusSaving')}</span>
              </span>
            )}
            {accountSaveStatus === 'saved' && (
              <span
                role="status"
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[11px] text-emerald-200 whitespace-nowrap"
              >
                <Check className="w-3 h-3" />
                <span>{t('persistence.statusSaved')}</span>
              </span>
            )}
            {accountSaveStatus === 'error' && (
              <button
                type="button"
                onClick={() => void flushUserDataNow()}
                title={accountSaveError || undefined}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30 whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('persistence.retrySave')}</span>
              </button>
            )}

            {collisionCount > 0 && (
              <div
                role="status"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-[11px] font-medium text-amber-200 whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {collisionCount === 1
                    ? t('layout.panelsOverlapOne')
                    : t('layout.panelsOverlapMany', { count: collisionCount })}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSnapToGrid(!snapToGrid)}
              aria-pressed={snapToGrid}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${
                snapToGrid
                  ? 'bg-white/20 text-white border border-white/25'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Grid className="w-3 h-3" />
              <span>{t('layout.snapGrid')}</span>
            </button>

            <button
              type="button"
              onClick={() => setPreventLayoutOverlap(!preventLayoutOverlap)}
              aria-pressed={preventLayoutOverlap}
              title={t('layout.preventOverlap')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${
                preventLayoutOverlap
                  ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/40'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              <span>{t('layout.preventOverlap')}</span>
            </button>

            <button
              type="button"
              disabled={!selectedLayoutModule}
              onClick={resetSelectedModule}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('layout.resetSelected')}</span>
            </button>

            <button
              type="button"
              onClick={resetCurrentLayout}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('layout.resetPreset')}</span>
            </button>

            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('layout.resetAll')}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-xl bg-rose-500/20 border border-rose-400/35">
                <span className="text-[11px] text-rose-100">
                  {t('layout.resetAllQuestion')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllLayouts();
                    setConfirmResetAll(false);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-rose-500/80 text-white text-[11px] font-semibold hover:bg-rose-500"
                >
                  {t('common.confirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="px-1.5 py-0.5 rounded-lg text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setCustomSaveFeedback(null);
                setSaveCustomOpen((prev) => !prev);
              }}
              aria-expanded={saveCustomOpen}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${
                saveCustomOpen
                  ? 'bg-[#4A3BD1]/35 text-white border border-[#7969F5]/60'
                  : 'text-zinc-200 hover:text-white hover:bg-white/10'
              }`}
            >
              <BookmarkPlus className="w-3 h-3" />
              <span>{t('layout.saveAsCustom')}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await flushUserDataNow();
                setIsEditingLayout(false);
                navigateTo('settings');
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{t('layout.presetsAndClock')}</span>
            </button>

            <button
              type="button"
              disabled={doneBusy}
              onClick={() => void handleDoneEditing()}
              className="flex items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-semibold text-zinc-950 bg-white hover:bg-zinc-200 disabled:opacity-60 transition-colors"
            >
              {doneBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{t('layout.doneEditing')}</span>
            </button>

            {saveCustomOpen && (
              <div className="w-full pt-1.5 mt-0.5 border-t border-white/15 flex flex-wrap items-center justify-center gap-1.5">
                <input
                  type="text"
                  value={customNameInput}
                  onChange={(e) => setCustomNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveCustomOnStage();
                    } else if (e.key === 'Escape') {
                      setSaveCustomOpen(false);
                    }
                  }}
                  maxLength={80}
                  placeholder={t('layout.customNamePlaceholder')}
                  className="min-w-[200px] flex-1 max-w-xs px-2.5 py-1 rounded-lg bg-black/45 border border-white/20 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#7969F5]"
                />
                <button
                  type="button"
                  disabled={customSaveBusy || !customNameInput.trim()}
                  onClick={() => void handleSaveCustomOnStage()}
                  className="px-2.5 py-1 rounded-lg bg-[#4A3BD1] hover:bg-[#5E4FE3] disabled:opacity-45 text-white text-[11px] font-semibold transition-colors"
                >
                  {customSaveBusy
                    ? t('persistence.statusSaving')
                    : t('layout.saveCurrentCustom')}
                </button>
                <button
                  type="button"
                  onClick={() => setSaveCustomOpen(false)}
                  aria-label={t('common.close')}
                  className="p-1 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {customSaveFeedback && (
              <div
                role={customSaveFeedback.ok ? 'status' : 'alert'}
                className={`w-full text-center text-[11px] pt-0.5 ${
                  customSaveFeedback.ok ? 'text-emerald-200' : 'text-rose-200'
                }`}
              >
                {customSaveFeedback.text}
              </div>
            )}
          </div>
        )}
      </div>
    </LayoutEditorContext.Provider>
  );
}
