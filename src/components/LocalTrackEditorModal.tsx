import {
  AlertTriangle,
  Check,
  Disc3,
  ImagePlus,
  Link2,
  Loader2,
  Search,
  Trash2,
  Unlink,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import { searchSpotifyCatalog } from '../services/spotifyProvider';
import { SpotifyArtistSummary } from '../types/music';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { ArtworkImage } from './ArtworkImage';
import { SquareArtworkCropperModal } from './SquareArtworkCropperModal';

function formatBytesMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LocalTrackEditorModal() {
  const {
    editingLocalTrack,
    openLocalTrackEditor,
    updateLocalTrackMetadata,
    uploadLocalTrackArtwork,
    deleteLocalTrackArtwork,
    deleteLocalTrack,
    navigateTo,
  } = useVybe();
  const { t } = useTranslation();

  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState('');
  const [albumTitle, setAlbumTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [genre, setGenre] = useState('');
  const [notes, setNotes] = useState('');

  const [spotifyArtistId, setSpotifyArtistId] = useState<string | null>(null);
  const [spotifyArtistName, setSpotifyArtistName] = useState<string | null>(null);
  const [spotifyArtistImageUrl, setSpotifyArtistImageUrl] = useState<string | null>(null);

  const [artistSearchQuery, setArtistSearchQuery] = useState('');
  const [artistResults, setArtistResults] = useState<SpotifyArtistSummary[]>([]);
  const [artistSearching, setArtistSearching] = useState(false);
  const [artistSearchError, setArtistSearchError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cropperOpen, setCropperOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!editingLocalTrack) return;
    setTitle(editingLocalTrack.title || '');
    setArtistName(editingLocalTrack.artistName || '');
    setAlbumTitle(editingLocalTrack.albumTitle || '');
    setReleaseYear(
      typeof editingLocalTrack.releaseYear === 'number'
        ? String(editingLocalTrack.releaseYear)
        : ''
    );
    setTrackNumber(
      typeof editingLocalTrack.trackNumber === 'number' &&
        editingLocalTrack.trackNumber > 0
        ? String(editingLocalTrack.trackNumber)
        : ''
    );
    setGenre(editingLocalTrack.genre || '');
    setNotes(editingLocalTrack.notes || '');
    setSpotifyArtistId(editingLocalTrack.spotifyArtistId ?? null);
    setSpotifyArtistName(editingLocalTrack.spotifyArtistName ?? null);
    setSpotifyArtistImageUrl(editingLocalTrack.spotifyArtistImageUrl ?? null);
    setArtistSearchQuery('');
    setArtistResults([]);
    setArtistSearchError(null);
    setConfirmDelete(false);
    setErrorMsg(null);
  }, [editingLocalTrack]);

  useEffect(() => {
    if (!editingLocalTrack || cropperOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !deleting) {
        openLocalTrackEditor(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropperOpen, deleting, editingLocalTrack, openLocalTrackEditor, saving]);

  if (!editingLocalTrack) return null;

  const handleSearchArtists = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = artistSearchQuery.trim();
    if (!q) {
      setArtistResults([]);
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setArtistSearching(true);
    setArtistSearchError(null);
    try {
      const res = await searchSpotifyCatalog(q, 'artists', 0, ac.signal);
      setArtistResults(res.artists.slice(0, 6));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setArtistSearchError(
        err instanceof Error ? err.message : t('playback.errSpotifyFailed')
      );
    } finally {
      setArtistSearching(false);
    }
  };

  const handleLinkArtist = (artist: SpotifyArtistSummary) => {
    setSpotifyArtistId(artist.spotifyId);
    setSpotifyArtistName(artist.name);
    setSpotifyArtistImageUrl(artist.artwork || null);
    if (
      !artistName.trim() ||
      artistName.trim().toLowerCase() === 'unknown artist' ||
      artistName.trim().toLowerCase() === 'local audio'
    ) {
      setArtistName(artist.name);
    }
    setArtistResults([]);
    setArtistSearchQuery('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || deleting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg(t('localLib.errTitleRequired'));
      return;
    }

    const parsedYear = releaseYear.trim()
      ? Number.parseInt(releaseYear.trim(), 10)
      : null;
    const validYear =
      parsedYear !== null &&
      Number.isFinite(parsedYear) &&
      parsedYear >= 1900 &&
      parsedYear <= 2100
        ? parsedYear
        : null;

    const parsedTrackNum = trackNumber.trim()
      ? Number.parseInt(trackNumber.trim(), 10)
      : null;
    const validTrackNum =
      parsedTrackNum !== null &&
      Number.isFinite(parsedTrackNum) &&
      parsedTrackNum >= 1 &&
      parsedTrackNum <= 999
        ? parsedTrackNum
        : null;

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await updateLocalTrackMetadata(editingLocalTrack.id, {
        title: cleanTitle,
        artistName: artistName.trim() || 'Unknown Artist',
        albumTitle: albumTitle.trim() || 'Personal Library',
        releaseYear: validYear,
        trackNumber: validTrackNum,
        genre: genre.trim() || 'Personal Audio',
        notes: notes.trim(),
        spotifyArtistId,
        spotifyArtistName,
        spotifyArtistImageUrl,
      });
      if (!res.ok) {
        setErrorMsg(res.error || t('localLib.errSaveFailed'));
        return;
      }
      openLocalTrackEditor(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTrack = async () => {
    if (saving || deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await deleteLocalTrack(editingLocalTrack.id);
      if (!res.ok) {
        setErrorMsg(res.error || t('localLib.errDeleteFailed'));
        return;
      }
      openLocalTrackEditor(null);
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('localLib.editorTitle')}
        onClick={() => {
          if (!saving && !deleting) openLocalTrackEditor(null);
        }}
        className="fixed inset-0 z-[210] flex items-end sm:items-center justify-center sm:p-4 bg-[#08070D]/85 backdrop-blur-md"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-2xl max-h-[94dvh] flex flex-col sm:rounded-3xl rounded-t-3xl vybe-glass-strong border border-white/18 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
        >
          <header className="px-5 py-4 border-b border-white/12 bg-black/25 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {t('localLib.editorTitle')}
              </h3>
              <p className="text-xs text-zinc-400 truncate font-mono-tabular">
                {editingLocalTrack.originalFilename || editingLocalTrack.title} ·{' '}
                {formatTime(editingLocalTrack.duration)}
                {editingLocalTrack.fileSizeBytes
                  ? ` · ${formatBytesMb(editingLocalTrack.fileSizeBytes)}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <AddToPlaylistButton
                trackId={editingLocalTrack.id}
                trackObj={editingLocalTrack}
              />
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => openLocalTrackEditor(null)}
                aria-label={t('common.close')}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-zinc-300 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          <form
            onSubmit={(e) => void handleSave(e)}
            className="flex-1 min-h-0 flex flex-col"
          >
            <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll p-5 space-y-5">
              {/* Cover Artwork + Core Identity */}
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="shrink-0 flex sm:flex-col items-center gap-3 w-full sm:w-auto">
                  <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-white/[0.06] border border-white/15 shadow-lg flex items-center justify-center shrink-0">
                    {editingLocalTrack.artwork ? (
                      <ArtworkImage
                        src={editingLocalTrack.artwork}
                        alt={editingLocalTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-9 h-9 text-zinc-500" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCropperOpen(true)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ImagePlus className="w-3.5 h-3.5 vybe-adaptive-text" />
                    <span>
                      {editingLocalTrack.artwork
                        ? t('localLib.changeArtwork')
                        : t('localLib.addArtwork')}
                    </span>
                  </button>
                </div>

                <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {t('localLib.fieldTitle')}
                    </span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={180}
                      required
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {t('localLib.fieldArtist')}
                    </span>
                    <input
                      type="text"
                      value={artistName}
                      onChange={(e) => setArtistName(e.target.value)}
                      maxLength={140}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {t('localLib.fieldAlbum')}
                    </span>
                    <input
                      type="text"
                      value={albumTitle}
                      onChange={(e) => setAlbumTitle(e.target.value)}
                      maxLength={160}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {t('localLib.fieldGenre')}
                    </span>
                    <input
                      type="text"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      maxLength={80}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-zinc-300">
                        {t('localLib.fieldYear')}
                      </span>
                      <input
                        type="number"
                        min={1900}
                        max={2100}
                        placeholder="2025"
                        value={releaseYear}
                        onChange={(e) => setReleaseYear(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white font-mono-tabular focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-zinc-300">
                        {t('localLib.fieldTrackNum')}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        placeholder="1"
                        value={trackNumber}
                        onChange={(e) => setTrackNumber(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-sm text-white font-mono-tabular focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                      />
                    </label>
                  </div>

                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {t('localLib.fieldNotes')}
                    </span>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t('localLib.notesPlaceholder')}
                      className="w-full px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring resize-y"
                    />
                  </label>
                </div>
              </div>

              {/* Optional Spotify Artist Association */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 vybe-adaptive-text" />
                      <span>{t('localLib.spotifyArtistTitle')}</span>
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {t('localLib.spotifyArtistDesc')}
                    </p>
                  </div>
                </div>

                {spotifyArtistId && spotifyArtistName ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl vybe-adaptive-subtle border px-3 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {spotifyArtistImageUrl ? (
                        <ArtworkImage
                          src={spotifyArtistImageUrl}
                          alt={spotifyArtistName}
                          className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/20"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                          <UserRound className="w-4 h-4 vybe-adaptive-text" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {spotifyArtistName}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            openLocalTrackEditor(null);
                            navigateTo('artist', {
                              artistId: `sp-art-${spotifyArtistId}`,
                              artistName: spotifyArtistName,
                            });
                          }}
                          className="text-[11px] vybe-adaptive-text hover:underline"
                        >
                          {t('songMenu.viewArtist')}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSpotifyArtistId(null);
                        setSpotifyArtistName(null);
                        setSpotifyArtistImageUrl(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>{t('localLib.unlinkArtist')}</span>
                    </button>
                  </div>
                ) : null}

                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={artistSearchQuery}
                      onChange={(e) => setArtistSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSearchArtists();
                        }
                      }}
                      placeholder={t('localLib.searchArtistPlaceholder')}
                      className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-black/45 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={artistSearching || !artistSearchQuery.trim()}
                    onClick={() => void handleSearchArtists()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white disabled:opacity-45 shrink-0 whitespace-nowrap"
                  >
                    {artistSearching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      t('nav.search')
                    )}
                  </button>
                </div>

                {artistSearchError && (
                  <p className="text-[11px] text-rose-300">{artistSearchError}</p>
                )}

                {artistResults.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {artistResults.map((art) => (
                      <button
                        key={art.spotifyId}
                        type="button"
                        onClick={() => handleLinkArtist(art)}
                        className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-left transition-colors"
                      >
                        {art.artwork ? (
                          <ArtworkImage
                            src={art.artwork}
                            alt={art.name}
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                            <UserRound className="w-4 h-4 text-zinc-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {art.name}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate font-mono-tabular">
                            {typeof art.followers === 'number'
                              ? t('common.followersCount', {
                                  count: art.followers.toLocaleString(),
                                })
                              : 'Spotify Artist'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-500/12 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            <footer className="px-5 py-4 border-t border-white/12 bg-black/25 flex flex-wrap items-center justify-between gap-3 shrink-0">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteTrack()}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-400 text-white transition-colors whitespace-nowrap"
                  >
                    {deleting ? t('common.loading') : t('localLib.confirmDeleteBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 whitespace-nowrap"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-rose-200 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('common.delete')}</span>
                </button>
              )}

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => openLocalTrackEditor(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || deleting}
                  className="min-h-[44px] flex items-center gap-2 px-5 py-2 rounded-2xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-45 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? t('common.loading') : t('common.save')}</span>
                </button>
              </div>
            </footer>
          </form>
        </div>
      </div>

      <SquareArtworkCropperModal
        open={cropperOpen}
        onClose={() => setCropperOpen(false)}
        initialSourceUrl={editingLocalTrack.artwork || null}
        hasCustomArtwork={Boolean(editingLocalTrack.hasCustomArtwork)}
        onSaveBlob={(blob) => uploadLocalTrackArtwork(editingLocalTrack.id, blob)}
        onRemoveArtwork={() => deleteLocalTrackArtwork(editingLocalTrack.id)}
      />
    </>,
    document.body
  );
}
