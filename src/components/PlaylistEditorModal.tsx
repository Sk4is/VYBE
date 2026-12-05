import {
  AlertCircle,
  ImagePlus,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  createSpotifyPlaylist,
  SpotifyServiceError,
  startSpotifyAuthPopup,
  updateSpotifyPlaylistDetails,
  uploadSpotifyPlaylistCover,
} from '../services/spotifyProvider';
import { Track } from '../types/music';
import {
  drawSquareCroppedImage,
  exportSquareJpegDataUrl,
  loadImageFromFile,
  validateCoverImageFile,
} from '../utils/imageCrop';

export interface PlaylistEditorInitialValues {
  id?: string;
  kind: 'local' | 'spotify';
  name: string;
  description: string;
  artwork?: string | null;
  isPublic?: boolean | null;
}

interface PlaylistEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: PlaylistEditorInitialValues;
  initialTrack?: Track | string;
  onClose: () => void;
  onSaved?: (result: { kind: 'local' | 'spotify'; id: string }) => void;
}

export function PlaylistEditorModal({
  open,
  mode,
  initial,
  initialTrack,
  onClose,
  onSaved,
}: PlaylistEditorModalProps) {
  const {
    spotifyStatus,
    refreshSpotifyStatus,
    refreshHomeFeed,
    createPlaylist,
    updatePlaylistDetails,
    setMenuInteracting,
  } = useVybe();
  const { t } = useTranslation();

  const [destination, setDestination] = useState<'local' | 'spotify'>(
    initial?.kind || 'local'
  );
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [isPublic, setIsPublic] = useState<boolean>(
    initial?.isPublic === true
  );

  // Artwork & cropper state
  const [existingArtwork, setExistingArtwork] = useState<string | null>(
    initial?.artwork || null
  );
  const [cropImageEl, setCropImageEl] = useState<HTMLImageElement | null>(null);
  const [cropZoom, setCropZoom] = useState<number>(1);
  const [cropOffsetX, setCropOffsetX] = useState<number>(0);
  const [cropOffsetY, setCropOffsetY] = useState<number>(0);
  const [removeCoverRequested, setRemoveCoverRequested] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const cleanupCropObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    setMenuInteracting(true);
    setDestination(initial?.kind || 'local');
    setName(initial?.name || '');
    setDescription(initial?.description || '');
    setIsPublic(initial?.isPublic === true);
    setExistingArtwork(initial?.artwork || null);
    setCropImageEl(null);
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
    setRemoveCoverRequested(false);
    setError(null);
    cleanupCropObjectUrl();
    return () => {
      setMenuInteracting(false);
      cleanupCropObjectUrl();
    };
  }, [open, initial?.id, initial?.kind, initial?.name, initial?.description, initial?.artwork, initial?.isPublic, setMenuInteracting]);

  useEffect(() => {
    if (!open || !cropImageEl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawSquareCroppedImage(
      ctx,
      cropImageEl,
      canvas.width,
      cropZoom,
      cropOffsetX,
      cropOffsetY
    );
  }, [open, cropImageEl, cropZoom, cropOffsetX, cropOffsetY]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const canModifySpotify = Boolean(
    spotifyStatus?.authenticated && spotifyStatus?.canModifyPlaylists
  );
  const canUploadSpotifyCover = Boolean(
    spotifyStatus?.authenticated && spotifyStatus?.canUploadPlaylistImage
  );

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const validationErr = validateCoverImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    try {
      cleanupCropObjectUrl();
      const { image, objectUrl } = await loadImageFromFile(file);
      objectUrlRef.current = objectUrl;
      setCropImageEl(image);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);
      setRemoveCoverRequested(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load the selected image.'
      );
    }
  };

  const handleRemoveCover = () => {
    cleanupCropObjectUrl();
    setCropImageEl(null);
    setExistingArtwork(null);
    setRemoveCoverRequested(true);
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
  };

  const handleReconnectSpotify = async () => {
    setReconnecting(true);
    setError(null);
    const res = await startSpotifyAuthPopup();
    setReconnecting(false);
    if (res.ok) {
      await refreshSpotifyStatus();
    } else {
      setError(res.message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t('playlist.enterTitleError'));
      return;
    }

    setError(null);
    setSaving(true);

    let croppedDataUrl: string | undefined;
    try {
      if (cropImageEl) {
        croppedDataUrl = exportSquareJpegDataUrl(cropImageEl, {
          zoom: cropZoom,
          offsetX: cropOffsetX,
          offsetY: cropOffsetY,
        });
      }
    } catch (err) {
      setSaving(false);
      setError(
        err instanceof Error ? err.message : 'Could not process cover artwork.'
      );
      return;
    }

    try {
      if (destination === 'local') {
        if (mode === 'create') {
          const created = createPlaylist(
            trimmedName,
            description.trim(),
            initialTrack,
            croppedDataUrl || null
          );
          setSaving(false);
          onSaved?.({ kind: 'local', id: created.id });
          onClose();
          return;
        }
        if (initial?.id) {
          updatePlaylistDetails(initial.id, {
            name: trimmedName,
            description: description.trim(),
            customArtwork: croppedDataUrl
              ? croppedDataUrl
              : removeCoverRequested
                ? null
                : undefined,
          });
          setSaving(false);
          onSaved?.({ kind: 'local', id: initial.id });
          onClose();
          return;
        }
      }

      // Spotify destination
      if (mode === 'create') {
        const created = await createSpotifyPlaylist({
          name: trimmedName,
          description: description.trim(),
          isPublic,
        });
        if (croppedDataUrl) {
          if (!canUploadSpotifyCover) {
            setSaving(false);
            setError(t('playlist.spotifyCoverScopeErr'));
            await refreshHomeFeed(true);
            onSaved?.({ kind: 'spotify', id: created.id });
            return;
          }
          await uploadSpotifyPlaylistCover(created.spotifyId, croppedDataUrl);
        }
        await refreshHomeFeed(true);
        setSaving(false);
        onSaved?.({ kind: 'spotify', id: created.id });
        onClose();
        return;
      }

      if (mode === 'edit' && initial?.id) {
        await updateSpotifyPlaylistDetails(initial.id, {
          name: trimmedName,
          description: description.trim(),
          isPublic,
        });
        if (croppedDataUrl) {
          await uploadSpotifyPlaylistCover(initial.id, croppedDataUrl);
        }
        await refreshHomeFeed(true);
        setSaving(false);
        onSaved?.({ kind: 'spotify', id: initial.id });
        onClose();
      }
    } catch (err) {
      setSaving(false);
      if (err instanceof SpotifyServiceError) {
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to save playlist changes.'
        );
      }
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 pt-[max(12px,env(safe-area-inset-top,0px))] pb-[max(12px,env(safe-area-inset-bottom,0px))] bg-black/70 backdrop-blur-md"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="playlist-editor-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[95vw] sm:max-w-xl max-h-[90dvh] overflow-y-auto vybe-scroll rounded-3xl vybe-glass-strong border border-white/15 p-4 sm:p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h2
              id="playlist-editor-title"
              className="text-lg font-semibold text-white tracking-tight"
            >
              {mode === 'create'
                ? t('playlist.modalCreateTitle')
                : t('playlist.modalEditTitleFull')}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {destination === 'spotify'
                ? t('playlist.syncsSpotifyNote')
                : t('playlist.storedLocallyNote')}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'create' && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/30 border border-white/10">
              <button
                type="button"
                onClick={() => setDestination('local')}
                className={`py-2 px-3 rounded-xl text-xs font-medium transition-all ${
                  destination === 'local'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('playlist.vybePlaylist')}
              </button>
              <button
                type="button"
                onClick={() => setDestination('spotify')}
                className={`py-2 px-3 rounded-xl text-xs font-medium transition-all ${
                  destination === 'spotify'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/25'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('playlist.spotifyPlaylist')}
              </button>
            </div>
          )}

          {destination === 'spotify' && !canModifySpotify && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-amber-100 leading-relaxed">
                {spotifyStatus?.authenticated
                  ? t('playlist.reconnectForModify')
                  : t('playlist.connectToModify')}
              </p>
              <button
                type="button"
                disabled={reconnecting}
                onClick={handleReconnectSpotify}
                className="px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-xs font-medium text-amber-100 shrink-0 transition-colors"
              >
                {reconnecting
                  ? t('sources.connecting')
                  : spotifyStatus?.authenticated
                    ? t('home.reconnectSpotify')
                    : t('nav.connectSpotify')}
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-5">
            {/* Square Cover Upload & 1:1 Cropper */}
            <div className="shrink-0 flex flex-col items-center sm:items-start gap-2.5">
              <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-zinc-900/90 border border-white/15 shadow-lg select-none">
                {cropImageEl ? (
                  <>
                    <canvas
                      ref={canvasRef}
                      width={384}
                      height={384}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragStateRef.current = {
                          active: true,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: cropOffsetX,
                          origY: cropOffsetY,
                        };
                      }}
                      onPointerMove={(e) => {
                        if (!dragStateRef.current.active) return;
                        const dx = (e.clientX - dragStateRef.current.startX) / 80;
                        const dy = (e.clientY - dragStateRef.current.startY) / 80;
                        setCropOffsetX(
                          Math.max(-1, Math.min(1, dragStateRef.current.origX + dx))
                        );
                        setCropOffsetY(
                          Math.max(-1, Math.min(1, dragStateRef.current.origY + dy))
                        );
                      }}
                      onPointerUp={() => {
                        dragStateRef.current.active = false;
                      }}
                      onPointerCancel={() => {
                        dragStateRef.current.active = false;
                      }}
                      className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
                    />
                    {/* Crisp 1:1 framing guides */}
                    <div className="pointer-events-none absolute inset-0 border border-white/25 rounded-2xl">
                      <div className="absolute inset-x-0 top-1/3 border-t border-white/15" />
                      <div className="absolute inset-x-0 top-2/3 border-t border-white/15" />
                      <div className="absolute inset-y-0 left-1/3 border-l border-white/15" />
                      <div className="absolute inset-y-0 left-2/3 border-l border-white/15" />
                    </div>
                  </>
                ) : existingArtwork && !removeCoverRequested ? (
                  <img
                    src={existingArtwork}
                    alt="Playlist cover"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-full flex flex-col items-center justify-center gap-2 text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <ImagePlus className="w-7 h-7 opacity-75" />
                    <span className="text-xs font-medium">
                      {t('playlist.uploadCover1x1')}
                    </span>
                  </button>
                )}
              </div>

              {cropImageEl && (
                <div className="w-44 sm:w-48 space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                    <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={cropZoom}
                      onChange={(e) => setCropZoom(Number(e.target.value))}
                      aria-label={t('playlist.coverLabel')}
                      className="w-full accent-white h-1"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{t('playlist.dragToCenter')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCropZoom(1);
                        setCropOffsetX(0);
                        setCropOffsetY(0);
                      }}
                      className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t('common.reset')}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    void handleFileSelected(f);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
                >
                  {cropImageEl || (existingArtwork && !removeCoverRequested)
                    ? t('playlist.changeImage')
                    : t('playlist.chooseImage')}
                </button>
                {(cropImageEl ||
                  (destination === 'local' &&
                    existingArtwork &&
                    !removeCoverRequested)) && (
                  <button
                    type="button"
                    onClick={handleRemoveCover}
                    className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-200 transition-colors"
                    title={t('playlist.removeCover')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Metadata Inputs */}
            <div className="flex-1 min-w-0 space-y-4">
              <div>
                <label
                  htmlFor="playlist-name-input"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  {t('playlist.nameLabel')}
                </label>
                <input
                  id="playlist-name-input"
                  type="text"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('playlist.namePlaceholder')}
                  autoFocus
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-white/30"
                />
              </div>

              <div>
                <label
                  htmlFor="playlist-desc-input"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  {t('playlist.descLabel')}
                </label>
                <textarea
                  id="playlist-desc-input"
                  rows={4}
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('playlist.descPlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-white/30 resize-none"
                />
              </div>

              {destination === 'spotify' && (
                <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 cursor-pointer">
                  <div>
                    <span className="text-xs font-medium text-white block">
                      {t('playlist.publicOnSpotify')}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {isPublic
                        ? t('playlist.publicVisible')
                        : t('playlist.publicPrivate')}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="w-4 h-4 accent-emerald-400 rounded"
                  />
                </label>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                !name.trim() ||
                (destination === 'spotify' && !canModifySpotify)
              }
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-45 disabled:pointer-events-none transition-colors"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {saving
                  ? t('playlist.savingBtn')
                  : mode === 'create'
                    ? t('playlist.modalCreateTitle')
                    : t('playlist.saveChangesBtn')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
