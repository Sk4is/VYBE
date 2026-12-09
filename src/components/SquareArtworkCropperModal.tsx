import {
  AlertTriangle,
  Check,
  ImagePlus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n/useTranslation';

const ALLOWED_FILE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const CROP_VIEW_PX = 256;
const EXPORT_PX = 512;

interface SquareArtworkCropperModalProps {
  open: boolean;
  onClose: () => void;
  initialSourceUrl?: string | null;
  hasCustomArtwork?: boolean;
  onSaveBlob: (blob: Blob) => Promise<{ ok: boolean; error?: string }>;
  onRemoveArtwork?: () => Promise<{ ok: boolean; error?: string }>;
}

export function SquareArtworkCropperModal({
  open,
  onClose,
  initialSourceUrl,
  hasCustomArtwork = false,
  onSaveBlob,
  onRemoveArtwork,
}: SquareArtworkCropperModalProps) {
  const { t } = useTranslation();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);

  const revokeCurrentObjectUrl = useCallback(() => {
    setObjectUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prev);
        } catch {
          // Ignore revoke errors
        }
      }
      return null;
    });
  }, []);

  const loadImageFromUrl = useCallback(
    (src: string, isBlobUrl: boolean) => {
      setLoadingSource(true);
      setErrorMsg(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        setLoadedImg(img);
        setZoom(1);
        setRotation(0);
        setOffset({ x: 0, y: 0 });
        setLoadingSource(false);
      };
      img.onerror = () => {
        if (isBlobUrl) {
          try {
            URL.revokeObjectURL(src);
          } catch {
            // Ignore
          }
        }
        setLoadingSource(false);
        setErrorMsg(t('localLib.artworkErrLoad'));
      };
      img.src = src;
    },
    [t]
  );

  useEffect(() => {
    if (!open) {
      setLoadedImg(null);
      setErrorMsg(null);
      setExportPreviewUrl(null);
      revokeCurrentObjectUrl();
      return;
    }
    if (initialSourceUrl) {
      loadImageFromUrl(initialSourceUrl, false);
    }
  }, [initialSourceUrl, loadImageFromUrl, open, revokeCurrentObjectUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose, open]);

  const clampOffsets = useCallback(
    (
      img: HTMLImageElement,
      nextZoom: number,
      nextRot: number,
      candX: number,
      candY: number
    ) => {
      const rotatedSideways = Math.abs(nextRot % 180) === 90;
      const rw = rotatedSideways ? img.naturalHeight : img.naturalWidth;
      const rh = rotatedSideways ? img.naturalWidth : img.naturalHeight;
      if (!rw || !rh) return { x: 0, y: 0 };
      const baseScale = Math.max(CROP_VIEW_PX / rw, CROP_VIEW_PX / rh);
      const drawScale = baseScale * nextZoom;
      const maxX = Math.max(0, (rw * drawScale - CROP_VIEW_PX) / 2);
      const maxY = Math.max(0, (rh * drawScale - CROP_VIEW_PX) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, candX)),
        y: Math.max(-maxY, Math.min(maxY, candY)),
      };
    },
    []
  );

  const renderCropToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      outSize: number,
      img: HTMLImageElement,
      curZoom: number,
      curRot: number,
      curOffset: { x: number; y: number }
    ) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = outSize;
      canvas.height = outSize;

      const ratio = outSize / CROP_VIEW_PX;
      const rotatedSideways = Math.abs(curRot % 180) === 90;
      const rw = rotatedSideways ? img.naturalHeight : img.naturalWidth;
      const rh = rotatedSideways ? img.naturalWidth : img.naturalHeight;
      if (!rw || !rh) return;

      const baseScale = Math.max(CROP_VIEW_PX / rw, CROP_VIEW_PX / rh);
      const drawScale = baseScale * curZoom * ratio;

      ctx.clearRect(0, 0, outSize, outSize);
      ctx.fillStyle = '#08070D';
      ctx.fillRect(0, 0, outSize, outSize);

      ctx.save();
      ctx.translate(
        outSize / 2 + curOffset.x * ratio,
        outSize / 2 + curOffset.y * ratio
      );
      ctx.rotate((curRot * Math.PI) / 180);
      ctx.scale(drawScale, drawScale);
      ctx.drawImage(
        img,
        -img.naturalWidth / 2,
        -img.naturalHeight / 2,
        img.naturalWidth,
        img.naturalHeight
      );
      ctx.restore();
    },
    []
  );

  useEffect(() => {
    if (!open || !loadedImg || !previewCanvasRef.current) return;
    renderCropToCanvas(
      previewCanvasRef.current,
      CROP_VIEW_PX * 2,
      loadedImg,
      zoom,
      rotation,
      offset
    );
    try {
      const thumbCanvas = document.createElement('canvas');
      renderCropToCanvas(thumbCanvas, 128, loadedImg, zoom, rotation, offset);
      setExportPreviewUrl(thumbCanvas.toDataURL('image/jpeg', 0.85));
    } catch {
      setExportPreviewUrl(null);
    }
  }, [loadedImg, offset, open, renderCropToCanvas, rotation, zoom]);

  if (!open) return null;

  void objectUrl;

  const handleSelectFile = (file: File) => {
    setErrorMsg(null);
    const mime = (file.type || '').toLowerCase();
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const validExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
    if (!ALLOWED_FILE_TYPES.has(mime) && !validExt) {
      setErrorMsg(t('account.avatarErrFormat'));
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setErrorMsg(t('account.avatarErrTooLarge'));
      return;
    }
    revokeCurrentObjectUrl();
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    loadImageFromUrl(url, true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loadedImg || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !loadedImg || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset(
      clampOffsets(
        loadedImg,
        zoom,
        rotation,
        drag.origOffsetX + dx,
        drag.origOffsetY + dy
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleZoomChange = (nextZoomRaw: number) => {
    const nextZoom = Math.max(1, Math.min(3, nextZoomRaw));
    setZoom(nextZoom);
    if (loadedImg) {
      setOffset((prev) =>
        clampOffsets(loadedImg, nextZoom, rotation, prev.x, prev.y)
      );
    }
  };

  const handleRotate = (delta: number) => {
    const nextRot = (rotation + delta + 360) % 360;
    setRotation(nextRot);
    if (loadedImg) {
      setOffset((prev) =>
        clampOffsets(loadedImg, zoom, nextRot, prev.x, prev.y)
      );
    }
  };

  const handleSave = async () => {
    if (!loadedImg || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const outCanvas = document.createElement('canvas');
      renderCropToCanvas(
        outCanvas,
        EXPORT_PX,
        loadedImg,
        zoom,
        rotation,
        offset
      );

      const blob = await new Promise<Blob | null>((resolve) => {
        outCanvas.toBlob(
          (webpBlob) => {
            if (
              webpBlob &&
              webpBlob.type === 'image/webp' &&
              webpBlob.size > 0 &&
              webpBlob.size <= 1_900_000
            ) {
              resolve(webpBlob);
              return;
            }
            outCanvas.toBlob((jpegBlob) => resolve(jpegBlob), 'image/jpeg', 0.9);
          },
          'image/webp',
          0.9
        );
      });

      if (!blob) {
        setErrorMsg(t('localLib.artworkErrLoad'));
        return;
      }

      const res = await onSaveBlob(blob);
      if (!res.ok) {
        setErrorMsg(res.error || t('localLib.artworkErrLoad'));
        return;
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (busy || !onRemoveArtwork) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await onRemoveArtwork();
      if (!res.ok) {
        setErrorMsg(res.error || t('localLib.artworkErrLoad'));
        return;
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('localLib.artworkCropTitle')}
      onClick={() => {
        if (!busy) onClose();
      }}
      className="fixed inset-0 z-[230] flex items-end sm:items-center justify-center sm:p-4 bg-[#08070D]/88 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleSelectFile(f);
        }}
        className="w-full sm:max-w-lg max-h-[96dvh] flex flex-col sm:rounded-3xl rounded-t-3xl vybe-glass-strong border border-white/18 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        <header className="px-5 py-4 border-b border-white/12 bg-black/25 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-white truncate">
              {t('localLib.artworkCropTitle')}
            </h3>
            <p className="text-xs text-zinc-300 truncate">
              {t('localLib.artworkCropSubtitle')}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t('common.close')}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-zinc-300 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll p-5 space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleSelectFile(f);
              e.target.value = '';
            }}
          />

          {loadedImg ? (
            <div className="flex flex-col items-center gap-4">
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={(e) => {
                  e.preventDefault();
                  const step = e.deltaY < 0 ? 0.1 : -0.1;
                  handleZoomChange(zoom + step);
                }}
                style={{ width: CROP_VIEW_PX, height: CROP_VIEW_PX }}
                className="relative rounded-2xl overflow-hidden bg-black/70 border border-white/25 shadow-2xl cursor-grab active:cursor-grabbing touch-none select-none"
              >
                <canvas
                  ref={previewCanvasRef}
                  style={{ width: CROP_VIEW_PX, height: CROP_VIEW_PX }}
                  className="block pointer-events-none"
                />
                {/* Square 1:1 rule-of-thirds overlay */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-white/75"
                >
                  <div className="absolute inset-x-0 top-1/3 border-t border-white/20" />
                  <div className="absolute inset-x-0 top-2/3 border-t border-white/20" />
                  <div className="absolute inset-y-0 left-1/3 border-l border-white/20" />
                  <div className="absolute inset-y-0 left-2/3 border-l border-white/20" />
                </div>
              </div>

              <div className="w-full rounded-2xl bg-white/[0.05] border border-white/12 p-3.5 space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.15)}
                    aria-label={t('account.avatarZoom')}
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/[0.08] hover:bg-white/[0.16] text-white transition-colors shrink-0"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => handleZoomChange(Number(e.target.value))}
                    aria-label={t('account.avatarZoom')}
                    style={{ accentColor: 'var(--vybe-accent-text)' }}
                    className="flex-1 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.15)}
                    aria-label={t('account.avatarZoom')}
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/[0.08] hover:bg-white/[0.16] text-white transition-colors shrink-0"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRotate(-90)}
                      aria-label={t('account.avatarRotateLeft')}
                      className="min-h-[38px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.16] text-white transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>-90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotate(90)}
                      aria-label={t('account.avatarRotateRight')}
                      className="min-h-[38px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.16] text-white transition-colors whitespace-nowrap"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>+90°</span>
                    </button>
                  </div>

                  {exportPreviewUrl && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-zinc-300">
                        {t('account.avatarPreviewLabel')}
                      </span>
                      <img
                        src={exportPreviewUrl}
                        alt={t('account.avatarPreviewLabel')}
                        className="w-10 h-10 rounded-xl object-cover border border-white/30"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={loadingSource}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[200px] rounded-2xl border-2 border-dashed border-white/25 hover:border-white/50 bg-white/[0.04] hover:bg-white/[0.08] p-6 flex flex-col items-center justify-center gap-3 text-center transition-colors"
            >
              <div className="w-12 h-12 rounded-2xl vybe-adaptive-subtle border flex items-center justify-center">
                <ImagePlus className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {loadingSource
                    ? t('common.loading')
                    : t('localLib.artworkChooseFile')}
                </p>
                <p className="text-xs text-zinc-300 max-w-xs">
                  {t('localLib.artworkHint')}
                </p>
              </div>
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || loadingSource}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-white transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-zinc-300" />
              <span>{t('localLib.artworkChooseFile')}</span>
            </button>

            {hasCustomArtwork && onRemoveArtwork && (
              <button
                type="button"
                disabled={busy || loadingSource}
                onClick={() => void handleRemove()}
                className="min-h-[42px] flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-rose-200 transition-colors whitespace-nowrap ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('localLib.artworkRemoveBtn')}</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-500/12 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <footer className="px-5 py-4 border-t border-white/12 bg-black/25 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={!loadedImg || busy || loadingSource}
            onClick={() => void handleSave()}
            className="min-h-[44px] flex items-center gap-2 px-5 py-2 rounded-2xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{busy ? t('common.loading') : t('common.save')}</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
