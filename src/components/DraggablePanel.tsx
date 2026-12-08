import { GripHorizontal } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { MODULE_CONSTRAINTS } from '../data/layoutPresets';
import { useTranslation } from '../i18n/useTranslation';
import { LayoutModuleId } from '../types/music';
import { computeResponsivePanelPlacement } from '../utils/responsiveLayout';
import { CANVAS_LYRICS_QUEUE_BOUNDS } from '../utils/canvasLyricsLayout';
import { useLayoutEditorContext } from './LayoutEditor';

type ResizeDir = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

interface DraggablePanelProps {
  moduleId: LayoutModuleId;
  children: React.ReactNode;
  className?: string;
  zIndex?: number;
  allowPointerEventsInNormal?: boolean;
}

export function DraggablePanel({
  moduleId,
  children,
  className = '',
  zIndex = 24,
  allowPointerEventsInNormal = true,
}: DraggablePanelProps) {
  const {
    settings,
    effectiveLayoutPreset,
    isEditingLayout,
    selectedLayoutModule,
    setSelectedLayoutModule,
    getModuleGeometry,
    updateModuleGeometry,
    activeClockConfig,
    activePlaybackBarConfig,
    updateClockConfig,
    isUiHidden,
    responsiveProfile,
    isMobileViewport,
  } = useVybe();

  const editorCtx = useLayoutEditorContext();
  const { t, moduleLabel } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const isShortLandscape = responsiveProfile.isShortLandscape;

  const geom = getModuleGeometry(moduleId);
  const constraint = MODULE_CONSTRAINTS[moduleId];
  const localizedLabel = moduleLabel(moduleId);
  const isSelected = isEditingLayout && selectedLayoutModule === moduleId;
  const overlapsWith = editorCtx?.collidingModules?.[moduleId] ?? [];
  const hasCollision = isEditingLayout && overlapsWith.length > 0;

  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
    origWPct: number;
    origHPct: number;
  } | null>(null);

  const hasCustomDesktopGeom = Boolean(
    settings.layoutsByPreset?.[effectiveLayoutPreset]?.[moduleId]
  );
  const hasCustomMobileGeom = Boolean(
    settings.mobileLayoutsByPreset?.[effectiveLayoutPreset]?.[moduleId]
  );
  const hasCustomGeom = isMobileViewport
    ? hasCustomMobileGeom
    : hasCustomDesktopGeom;

  const isCanvasLyricsQueue =
    !isMobileViewport &&
    settings.visualMode === 'canvas-lyrics' &&
    moduleId === 'queue';

  const responsivePlacement = isCanvasLyricsQueue
    ? null
    : computeResponsivePanelPlacement({
        moduleId,
        preset: effectiveLayoutPreset,
        geom,
        hasCustomGeom,
        isEditingLayout,
        profile: responsiveProfile,
        controlsHeightPx: activePlaybackBarConfig.heightPx,
      });

  if (geom.visible === false || responsivePlacement?.hidden) {
    return null;
  }

  if (isMobileViewport && !isEditingLayout && moduleId === 'progress') {
    return null;
  }

  const wPct = geom.wPct ?? 24;
  const hPct = geom.hPct ?? 24;

  const startDrag = (e: React.PointerEvent) => {
    if (!isEditingLayout) return;
    if ((e.target as HTMLElement)?.dataset?.resizeHandle) return;
    e.preventDefault();
    e.stopPropagation();

    setSelectedLayoutModule(moduleId);
    setDragging(true);

    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(320, window.innerHeight);

    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origXPct: geom.xPct,
      origYPct: geom.yPct,
      origWPct: wPct,
      origHPct: hPct,
    };

    const handleMove = (ev: PointerEvent) => {
      if (!dragStateRef.current) return;
      const dxPct = ((ev.clientX - dragStateRef.current.startX) / vw) * 100;
      const dyPct = ((ev.clientY - dragStateRef.current.startY) / vh) * 100;
      const rawX = dragStateRef.current.origXPct + dxPct;
      const rawY = dragStateRef.current.origYPct + dyPct;

      const snapped = editorCtx
        ? editorCtx.snapPosition(
            moduleId,
            rawX,
            rawY,
            dragStateRef.current.origWPct,
            dragStateRef.current.origHPct,
            geom.xPct,
            geom.yPct
          )
        : { xPct: rawX, yPct: rawY };

      updateModuleGeometry(moduleId, {
        xPct: snapped.xPct,
        yPct: snapped.yPct,
      });
    };

    const handleUp = () => {
      dragStateRef.current = null;
      setDragging(false);
      editorCtx?.clearGuides();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startResize = (dir: ResizeDir, e: React.PointerEvent) => {
    if (!isEditingLayout || !constraint.resizable) return;
    e.preventDefault();
    e.stopPropagation();

    setSelectedLayoutModule(moduleId);
    setResizing(true);

    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(320, window.innerHeight);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = geom.xPct;
    const origY = geom.yPct;
    const origW = wPct;
    const origH = hPct;
    const origClockFontPx = activeClockConfig.fontSizePx;

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / vw) * 100;
      const dyPct = ((ev.clientY - startY) / vh) * 100;

      let nextW = origW;
      let nextH = origH;
      let nextX = origX;
      let nextY = origY;

      const minWBound = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.minWPct
        : constraint.minW;
      const maxWBound = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.maxWPct
        : constraint.maxW;
      const minHBound = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.minHPct
        : constraint.minH;
      const maxHBound = isCanvasLyricsQueue
        ? CANVAS_LYRICS_QUEUE_BOUNDS.maxHPct
        : constraint.maxH;

      if (dir.includes('e')) {
        nextW = Math.max(minWBound, Math.min(maxWBound, origW + dxPct * 2));
      } else if (dir.includes('w')) {
        nextW = Math.max(minWBound, Math.min(maxWBound, origW - dxPct * 2));
      }

      if (dir.includes('s')) {
        nextH = Math.max(minHBound, Math.min(maxHBound, origH + dyPct * 2));
      } else if (dir.includes('n')) {
        nextH = Math.max(minHBound, Math.min(maxHBound, origH - dyPct * 2));
      }

      // If single-edge resize feels better anchored from opposite edge: keep symmetric or nudge slightly
      if (dir === 'e' || dir === 'w') {
        nextX = origX;
      }
      if (dir === 'n' || dir === 's') {
        nextY = origY;
      }

      updateModuleGeometry(moduleId, {
        xPct: nextX,
        yPct: nextY,
        wPct: nextW,
        hPct: nextH,
      });

      if (moduleId === 'clock') {
        const scaleFactor = Math.sqrt((nextW / origW) * (nextH / origH));
        if (Math.abs(scaleFactor - 1) > 0.005) {
          const nextFontPx = Math.round(
            Math.max(36, Math.min(180, origClockFontPx * scaleFactor))
          );
          updateClockConfig({ fontSizePx: nextFontPx });
        }
      }
    };

    const handleUp = () => {
      setResizing(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isEditingLayout) return;
    const step = e.shiftKey ? 0.25 : 1.0;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;

    e.preventDefault();
    e.stopPropagation();
    setSelectedLayoutModule(moduleId);
    updateModuleGeometry(moduleId, {
      xPct: geom.xPct + dx,
      yPct: geom.yPct + dy,
    });
  };

  const useMobileBottomDock =
    (isMobileViewport || isShortLandscape) &&
    !isEditingLayout &&
    !hasCustomMobileGeom &&
    (moduleId === 'controls' || moduleId === 'progress');

  const effectiveLeftPct =
    responsivePlacement?.leftPct !== undefined
      ? responsivePlacement.leftPct
      : isMobileViewport &&
          !isEditingLayout &&
          moduleId === 'clock' &&
          (geom.xPct < 30 || geom.xPct > 70)
        ? 50
        : geom.xPct;

  const effectiveTopCss = responsivePlacement?.topCss
    ? responsivePlacement.topCss
    : useMobileBottomDock
      ? 'auto'
      : (isMobileViewport || isShortLandscape) &&
          !isEditingLayout &&
          !hasCustomMobileGeom &&
          moduleId === 'clock'
        ? isShortLandscape
          ? `max(${geom.yPct}%, calc(env(safe-area-inset-top, 0px) + 88px))`
          : `max(${geom.yPct}%, calc(env(safe-area-inset-top, 0px) + 108px))`
        : isMobileViewport &&
            !isEditingLayout &&
            (moduleId === 'controls' || moduleId === 'progress')
          ? `calc(${geom.yPct}% - env(safe-area-inset-bottom, 0px) * 0.65)`
          : `${geom.yPct}%`;

  const effectiveBottomCss = responsivePlacement?.bottomCss
    ? responsivePlacement.bottomCss
    : useMobileBottomDock
      ? moduleId === 'controls'
        ? 'calc(env(safe-area-inset-bottom, 0px) + 6px)'
        : 'calc(env(safe-area-inset-bottom, 0px) + 64px)'
      : undefined;

  const responsiveWidthStyle = responsivePlacement?.widthCss
    ? responsivePlacement.widthCss
    : useMobileBottomDock
      ? moduleId === 'controls'
        ? 'min(96vw, 560px)'
        : 'min(94vw, 520px)'
      : moduleId === 'controls'
        ? `min(96vw, max(${wPct}%, 580px))`
        : moduleId === 'progress'
          ? `min(92vw, max(${wPct}%, 360px))`
          : moduleId === 'clock'
            ? `min(92vw, max(${wPct}%, 280px))`
            : moduleId === 'carousel'
              ? `min(94vw, max(${wPct}%, 460px))`
              : moduleId === 'aetherStage' ||
                  moduleId === 'nocturneStage' ||
                  moduleId === 'orbit'
                ? `min(92vw, max(${wPct}%, 340px))`
                : `${wPct}%`;

  const responsiveHeightStyle =
    moduleId === 'controls'
      ? undefined
      : responsivePlacement?.heightCss
        ? responsivePlacement.heightCss
        : useMobileBottomDock && moduleId === 'progress'
          ? '22px'
          : `${hPct}%`;

  const responsiveMinHeightStyle =
    moduleId === 'controls' ? 'max-content' : undefined;

  const clockGeom = getModuleGeometry('clock');
  let immersiveShiftY = '';
  if (
    isUiHidden &&
    !isEditingLayout &&
    !hasCustomGeom &&
    settings.visualMode === 'normal'
  ) {
    const isCenterpiece =
      moduleId === 'carousel' ||
      moduleId === 'aetherStage' ||
      moduleId === 'nocturneStage' ||
      moduleId === 'orbit';
    const isSideClockDesktop =
      !isMobileViewport &&
      !responsivePlacement?.leftPct &&
      (clockGeom.xPct < 35 || clockGeom.xPct > 65);

    if (isCenterpiece) {
      if (isSideClockDesktop) {
        const shiftDvh = Number((50 - geom.yPct).toFixed(2));
        if (Math.abs(shiftDvh) > 0.2) {
          immersiveShiftY = ` translateY(${shiftDvh}dvh)`;
        }
      } else {
        immersiveShiftY = ' translateY(4.5dvh)';
      }
    } else if (moduleId === 'clock' && !isSideClockDesktop) {
      immersiveShiftY = ' translateY(3.5dvh)';
    }
  }

  const baseTransform =
    useMobileBottomDock || responsivePlacement?.useBottomAnchor
      ? 'translate(-50%, 0)'
      : 'translate(-50%, -50%)';

  return (
    <div
      data-layout-module={moduleId}
      role={isEditingLayout ? 'region' : undefined}
      aria-label={isEditingLayout ? localizedLabel : undefined}
      tabIndex={isEditingLayout ? 0 : undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={startDrag}
      style={{
        left: `${effectiveLeftPct}%`,
        top: effectiveTopCss,
        bottom: effectiveBottomCss,
        width: responsiveWidthStyle,
        height: responsiveHeightStyle,
        maxHeight: responsivePlacement?.maxHeightCss,
        minHeight:
          moduleId === 'controls' ? responsiveMinHeightStyle : undefined,
        transform: `${baseTransform}${immersiveShiftY}`,
        zIndex: isEditingLayout
          ? dragging || resizing
            ? 55
            : isSelected
              ? 40
              : zIndex
          : zIndex,
      }}
      className={`fixed ${
        settings.reducedMotion
          ? 'transition-[box-shadow] duration-200'
          : 'transition-[transform,box-shadow] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
      } ${
        isEditingLayout
          ? `pointer-events-auto cursor-grab active:cursor-grabbing rounded-2xl ${
              hasCollision
                ? 'ring-2 ring-rose-400/90 shadow-[0_0_24px_rgba(251,113,133,0.35)]'
                : isSelected
                  ? 'ring-2 ring-amber-300/90 shadow-[0_0_28px_rgba(251,191,36,0.28)]'
                  : 'ring-1 ring-white/30 hover:ring-white/60'
            }`
          : allowPointerEventsInNormal &&
              !(
                isUiHidden &&
                (moduleId === 'controls' ||
                  moduleId === 'progress' ||
                  moduleId === 'queue' ||
                  moduleId === 'nowPlaying' ||
                  moduleId === 'lyrics' ||
                  moduleId === 'sourceSelector' ||
                  moduleId === 'searchPanel')
              )
            ? 'pointer-events-auto'
            : 'pointer-events-none'
      } ${className}`}
    >
      {/* Content container: during Edit Layout, child buttons ignore clicks so whole panel drags cleanly */}
      <div
        className={`w-full h-full flex items-center justify-center ${
          isEditingLayout ? 'pointer-events-none select-none' : ''
        }`}
      >
        {children}
      </div>

      {/* Edit Mode Overlay Badge + Resize Handles */}
      {isEditingLayout && (
        <>
          <div
            className={`absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md border text-[10px] font-medium whitespace-nowrap flex items-center gap-1 shadow-lg pointer-events-none ${
              hasCollision
                ? 'bg-rose-950/90 border-rose-400/60 text-rose-100'
                : 'bg-black/80 border-white/20 text-white'
            }`}
          >
            <GripHorizontal
              className={`w-3 h-3 ${hasCollision ? 'text-rose-300' : 'text-amber-300'}`}
            />
            <span>{localizedLabel}</span>
            {hasCollision && (
              <span className="text-rose-300 font-semibold">
                · {t('layout.overlapsWith', { panel: overlapsWith[0] })}
              </span>
            )}
            {(dragging || resizing || isSelected) && !hasCollision && (
              <span className="text-zinc-400 font-mono-tabular">
                {Math.round(wPct)}%×{Math.round(hPct)}%
              </span>
            )}
          </div>

          {constraint.resizable && (
            <>
              {(
                [
                  {
                    dir: 'nw' as ResizeDir,
                    cls: '-top-2 -left-2 sm:-top-1.5 sm:-left-1.5 cursor-nwse-resize',
                  },
                  {
                    dir: 'ne' as ResizeDir,
                    cls: '-top-2 -right-2 sm:-top-1.5 sm:-right-1.5 cursor-nesw-resize',
                  },
                  {
                    dir: 'sw' as ResizeDir,
                    cls: '-bottom-2 -left-2 sm:-bottom-1.5 sm:-left-1.5 cursor-nesw-resize',
                  },
                  {
                    dir: 'se' as ResizeDir,
                    cls: '-bottom-2 -right-2 sm:-bottom-1.5 sm:-right-1.5 cursor-nwse-resize',
                  },
                ] as const
              ).map((h) => (
                <button
                  key={h.dir}
                  type="button"
                  data-resize-handle="true"
                  aria-label={`${localizedLabel} ${h.dir}`}
                  onPointerDown={(e) => startResize(h.dir, e)}
                  className={`absolute ${h.cls} w-5 h-5 sm:w-3.5 sm:h-3.5 rounded-full bg-white border-2 border-zinc-900 shadow-md hover:scale-125 transition-transform pointer-events-auto`}
                />
              ))}

              {/* Subtle horizontal & vertical edge handles */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize('e', e)}
                className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-9 sm:w-2 sm:h-7 rounded-full bg-white/70 hover:bg-white cursor-ew-resize pointer-events-auto"
              />
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize('w', e)}
                className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-9 sm:w-2 sm:h-7 rounded-full bg-white/70 hover:bg-white cursor-ew-resize pointer-events-auto"
              />
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize('s', e)}
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 h-3 w-9 sm:h-2 sm:w-7 rounded-full bg-white/70 hover:bg-white cursor-ns-resize pointer-events-auto"
              />
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize('n', e)}
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-3 w-9 sm:h-2 sm:w-7 rounded-full bg-white/70 hover:bg-white cursor-ns-resize pointer-events-auto"
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
