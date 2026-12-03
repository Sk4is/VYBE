import {
  Check,
  Grid,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import React, { createContext, useCallback, useContext, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { LAYOUT_PRESETS, MODULE_CONSTRAINTS } from '../data/layoutPresets';
import { LayoutModuleId, PanelGeometry } from '../types/music';

export interface ActiveSnapGuides {
  verticalLinesPct: number[];
  horizontalLinesPct: number[];
  equalSpacingHint: string | null;
}

interface LayoutEditorContextValue {
  activeModules: LayoutModuleId[];
  snapPosition: (
    moduleId: LayoutModuleId,
    rawX: number,
    rawY: number,
    wPct: number,
    hPct: number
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
    getModuleGeometry,
    resetSelectedModule,
    resetCurrentLayout,
    resetAllLayouts,
    navigateTo,
  } = useVybe();

  const [guides, setGuides] = useState<ActiveSnapGuides>({
    verticalLinesPct: [],
    horizontalLinesPct: [],
    equalSpacingHint: null,
  });
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const clearGuides = useCallback(() => {
    setGuides({
      verticalLinesPct: [],
      horizontalLinesPct: [],
      equalSpacingHint: null,
    });
  }, []);

  const snapPosition = useCallback(
    (
      moduleId: LayoutModuleId,
      rawX: number,
      rawY: number,
      wPct: number,
      hPct: number
    ) => {
      const halfW = wPct / 2;
      const halfH = hPct / 2;

      // Keep inside safe viewport bounds
      let x = Math.max(halfW + 0.5, Math.min(99.5 - halfW, rawX));
      let y = Math.max(halfH + 6.5, Math.min(99.2 - halfH, rawY));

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
      const siblingRects: {
        id: LayoutModuleId;
        geom: PanelGeometry;
        left: number;
        right: number;
        top: number;
        bottom: number;
      }[] = [];

      for (const otherId of activeModules) {
        if (otherId === moduleId) continue;
        const og = getModuleGeometry(otherId);
        if (og.visible === false) continue;
        const ow = og.wPct ?? 24;
        const oh = og.hPct ?? 20;
        siblingRects.push({
          id: otherId,
          geom: og,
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
              equalSpacingHint = `Equal horizontal gap (${gap.toFixed(1)}%)`;
              break;
            }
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
        xPct: Math.max(halfW + 0.5, Math.min(99.5 - halfW, x)),
        yPct: Math.max(halfH + 6.5, Math.min(99.2 - halfH, y)),
      };
    },
    [activeModules, getModuleGeometry, snapToGrid]
  );

  const activePresetMeta =
    LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset) ??
    LAYOUT_PRESETS[0];

  return (
    <LayoutEditorContext.Provider
      value={{ activeModules, snapPosition, clearGuides }}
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
            aria-label="Layout editor toolbar"
            className="fixed top-[62px] left-1/2 -translate-x-1/2 z-[60] pointer-events-auto vybe-glass-floating rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-center gap-2 border border-white/25 shadow-2xl max-w-[95vw]"
          >
            <div className="flex items-center gap-1.5 pr-2 border-r border-white/15">
              <Move className="w-3.5 h-3.5 text-amber-300" />
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                Edit Layout · {activePresetMeta.name}
              </span>
              {selectedLayoutModule && (
                <span className="text-[11px] text-zinc-300 whitespace-nowrap">
                  · {MODULE_CONSTRAINTS[selectedLayoutModule].label}
                </span>
              )}
            </div>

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
              <span>Grid Snap</span>
            </button>

            <button
              type="button"
              disabled={!selectedLayoutModule}
              onClick={resetSelectedModule}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Selected</span>
            </button>

            <button
              type="button"
              onClick={resetCurrentLayout}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Layout</span>
            </button>

            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Reset All</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-xl bg-rose-500/20 border border-rose-400/35">
                <span className="text-[11px] text-rose-100">Reset all?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllLayouts();
                    setConfirmResetAll(false);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-rose-500/80 text-white text-[11px] font-semibold hover:bg-rose-500"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="px-1.5 py-0.5 rounded-lg text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setIsEditingLayout(false);
                navigateTo('settings');
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Presets &amp; Clock</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setConfirmResetAll(false);
                setIsEditingLayout(false);
              }}
              className="flex items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-semibold text-zinc-950 bg-white hover:bg-zinc-200 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        )}
      </div>
    </LayoutEditorContext.Provider>
  );
}
