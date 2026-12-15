import {
  Check,
  ChevronRight,
  Disc3,
  Heart,
  ListMusic,
  ListPlus,
  ListStart,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Share2,
  Star,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { addTracksToSpotifyPlaylist } from '../services/spotifyProvider';
import { Track } from '../types/music';
import {
  formatSongScoreFromTenths,
  getRatingCategoryForTenths,
} from '../utils/rankingsLogic';

interface SongRowContextMenuProps {
  track: Track;
  onPlay?: () => void;
  onRemoveFromPlaylist?: () => void;
  buttonClassName?: string;
}

export function SongRowContextMenu({
  track,
  onPlay,
  onRemoveFromPlaylist,
  buttonClassName,
}: SongRowContextMenuProps) {
  const {
    playlists,
    homeFeed,
    spotifyStatus,
    isFavoriteTrack,
    toggleFavoriteTrack,
    playTrack,
    playNext,
    addToQueue,
    addTrackToPlaylist,
    createPlaylist,
    navigateTo,
    showQueueNotice,
    setMenuInteracting,
    openShareTrack,
    openLocalTrackEditor,
    getTrackRating,
    openRatingModal,
  } = useVybe();
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [creatingName, setCreatingName] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 100,
    left: 100,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const fav = isFavoriteTrack(track.id);
  const existingRating =
    track.sourceType !== 'podcast' ? getTrackRating(track) : null;
  const ratingCategory = existingRating
    ? getRatingCategoryForTenths(existingRating.ratingTenths)
    : null;
  const canOpenAlbum = Boolean(track.albumId && track.albumId.startsWith('sp-alb-'));
  const canOpenArtist = Boolean(track.artistId || track.artistName);

  const editableSpotifyPlaylists = useMemo(() => {
    if (
      track.sourceType === 'local' ||
      !spotifyStatus?.authenticated ||
      !spotifyStatus.canModifyPlaylists
    ) {
      return [];
    }
    return (homeFeed?.playlists ?? []).filter((p) => p.canEdit);
  }, [
    track.sourceType,
    homeFeed?.playlists,
    spotifyStatus?.authenticated,
    spotifyStatus?.canModifyPlaylists,
  ]);
  const isEditableLocalTrack =
    track.sourceType === 'local' && track.id.startsWith('local-trk-');

  useEffect(() => {
    if (!open) return;
    setMenuInteracting(true);
    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn || typeof window === 'undefined') return;
      const rect = btn.getBoundingClientRect();
      const menuW = 248;
      const menuH = 340;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(12, Math.min(vw - menuW - 12, rect.right - menuW));
      const openAbove = rect.bottom + menuH > vh - 16 && rect.top > menuH * 0.6;
      const top = openAbove
        ? Math.max(12, rect.top - menuH - 6)
        : Math.min(vh - 200, rect.bottom + 6);
      setCoords({ top, left });
    };

    updatePosition();

    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setPlaylistPickerOpen(false);
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPlaylistPickerOpen(false);
      }
    };

    window.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', updatePosition);
    return () => {
      setMenuInteracting(false);
      window.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, setMenuInteracting]);

  const closeMenu = () => {
    setOpen(false);
    setPlaylistPickerOpen(false);
    setCreatingName('');
  };

  const handlePlayNow = () => {
    closeMenu();
    if (onPlay) {
      onPlay();
    } else {
      playTrack(track.id, undefined, track);
    }
  };

  const handleAddToLocalPlaylist = (plId: string, plName: string) => {
    addTrackToPlaylist(plId, track.id, track);
    setAddedId(plId);
    showQueueNotice('success', `${track.title} → ${plName}`);
    window.setTimeout(() => {
      closeMenu();
    }, 320);
  };

  const handleAddToSpotifyPlaylist = async (plId: string, spId: string, plName: string) => {
    const uri =
      track.spotifyUri ||
      (track.spotifyId ? `spotify:track:${track.spotifyId}` : null);
    if (!uri) {
      showQueueNotice('error', t('playback.errTrackUnplayable', { title: track.title }));
      return;
    }
    setAddingId(plId);
    try {
      await addTracksToSpotifyPlaylist(spId, [uri]);
      setAddedId(plId);
      showQueueNotice('success', `${track.title} → ${plName}`);
      window.setTimeout(() => {
        closeMenu();
      }, 320);
    } catch (err) {
      showQueueNotice(
        'error',
        err instanceof Error ? err.message : t('playback.errSpotifyFailed')
      );
    } finally {
      setAddingId(null);
    }
  };

  const handleCreatePlaylistAndAdd = () => {
    const trimmed = creatingName.trim();
    if (!trimmed) return;
    const created = createPlaylist(trimmed, '', track);
    showQueueNotice('success', `${track.title} → ${created.name}`);
    closeMenu();
  };

  const menuBody = (
    <div className="space-y-1">
      {/* Track Mini Header */}
      <div className="flex items-center gap-2.5 px-2.5 py-2 border-b border-white/12 mb-1">
        {track.artwork ? (
          <img
            src={track.artwork}
            alt=""
            className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10"
          />
        ) : (
          <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <ListMusic className="w-4 h-4 vybe-adaptive-text" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-white truncate">
            {track.title}
          </p>
          <p className="text-[11px] text-zinc-300 truncate">
            {track.artistName}
          </p>
        </div>
        <button
          type="button"
          onClick={closeMenu}
          aria-label={t('common.close')}
          className="md:hidden min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!playlistPickerOpen ? (
        <>
          <button
            type="button"
            onClick={handlePlayNow}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <Play className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
            <span>{t('songMenu.playNow')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeMenu();
              void playNext(track.id, track);
            }}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <ListStart className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
            <span>{t('songMenu.playNext')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeMenu();
              void addToQueue(track.id, track);
            }}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <ListPlus className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
            <span>{t('songMenu.addToQueue')}</span>
          </button>

          <button
            type="button"
            onClick={() => setPlaylistPickerOpen(true)}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center justify-between gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <Plus className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
              <span>{t('songMenu.addToPlaylist')}</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              toggleFavoriteTrack(track.id, track);
              closeMenu();
            }}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <Heart
              className={`w-3.5 h-3.5 shrink-0 ${
                fav ? 'fill-rose-400 text-rose-400' : 'vybe-adaptive-text'
              }`}
            />
            <span>
              {fav ? t('songMenu.removeFavorite') : t('songMenu.toggleFavorite')}
            </span>
          </button>

          {track.sourceType !== 'podcast' && (
            <button
              type="button"
              onClick={() => {
                closeMenu();
                openRatingModal(track);
              }}
              className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center justify-between gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
            >
              <span className="flex items-center gap-2.5">
                <Star className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
                <span>
                  {existingRating
                    ? t('rankings.editRating')
                    : t('rankings.rateSong')}
                </span>
              </span>
              {existingRating && ratingCategory && (
                <span
                  className={`px-1.5 py-0.5 rounded-md border text-[11px] font-mono-tabular font-semibold ${ratingCategory.badgeBgClass} ${ratingCategory.badgeBorderClass} ${ratingCategory.badgeTextClass}`}
                >
                  {formatSongScoreFromTenths(existingRating.ratingTenths)}
                </span>
              )}
            </button>
          )}

          {canOpenAlbum && (
            <button
              type="button"
              onClick={() => {
                closeMenu();
                navigateTo('album', { albumId: track.albumId });
              }}
              className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
            >
              <Disc3 className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
              <span>{t('songMenu.viewAlbum')}</span>
            </button>
          )}

          {canOpenArtist && (
            <button
              type="button"
              onClick={() => {
                closeMenu();
                navigateTo('artist', {
                  artistId: track.artistId,
                  artistName: track.artistName,
                });
              }}
              className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
            >
              <UserRound className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
              <span>{t('songMenu.viewArtist')}</span>
            </button>
          )}

          {isEditableLocalTrack && (
            <button
              type="button"
              onClick={() => {
                closeMenu();
                openLocalTrackEditor(track);
              }}
              className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
            >
              <Pencil className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
              <span>{t('localLib.editDetails')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              closeMenu();
              openShareTrack(track);
            }}
            className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-white hover:bg-white/12 transition-colors text-left"
          >
            <Share2 className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
            <span>{t('songMenu.shareTrack')}</span>
          </button>

          {onRemoveFromPlaylist && (
            <div className="pt-1 mt-1 border-t border-white/12">
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  onRemoveFromPlaylist();
                }}
                className="w-full min-h-[42px] md:min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/18 transition-colors text-left"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span>{t('songMenu.removeFromPlaylist')}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setPlaylistPickerOpen(false)}
            className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold vybe-adaptive-text hover:bg-white/10 flex items-center gap-1.5"
          >
            <span>← {t('nav.back')}</span>
            <span className="text-zinc-400">· {t('songMenu.addToPlaylist')}</span>
          </button>

          <div className="max-h-52 overflow-y-auto no-scrollbar space-y-1">
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => handleAddToLocalPlaylist(pl.id, pl.name)}
                className="w-full min-h-[38px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs text-white hover:bg-white/12 transition-colors text-left"
              >
                <span className="truncate">{pl.name}</span>
                {addedId === pl.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <span className="text-[10px] vybe-adaptive-text opacity-80 shrink-0">
                    VYBE
                  </span>
                )}
              </button>
            ))}

            {editableSpotifyPlaylists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                disabled={addingId === pl.id}
                onClick={() =>
                  void handleAddToSpotifyPlaylist(pl.id, pl.spotifyId, pl.title)
                }
                className="w-full min-h-[38px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs text-white hover:bg-white/12 transition-colors text-left disabled:opacity-50"
              >
                <span className="truncate">{pl.title}</span>
                {addedId === pl.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <span className="text-[10px] text-emerald-300/80 shrink-0">
                    Spotify
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="pt-1.5 border-t border-white/12 flex items-center gap-1.5">
            <input
              type="text"
              value={creatingName}
              onChange={(e) => setCreatingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreatePlaylistAndAdd();
              }}
              placeholder={t('library.createFirstPlaylist')}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/18 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 vybe-adaptive-ring"
            />
            <button
              type="button"
              onClick={handleCreatePlaylistAndAdd}
              disabled={!creatingName.trim()}
              className="px-2.5 py-1.5 rounded-lg vybe-adaptive-accent disabled:opacity-40 text-xs font-semibold shrink-0"
            >
              {t('common.create')}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const portalContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[190] pointer-events-auto">
            {/* Mobile backdrop + bottom sheet */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                closeMenu();
              }}
              className="fixed inset-0 bg-black/65 backdrop-blur-[2px] md:bg-transparent md:backdrop-blur-none"
            />
            <div
              ref={menuRef}
              onClick={(e) => e.stopPropagation()}
              role="menu"
              style={{
                ['--menu-top' as string]: `${coords.top}px`,
                ['--menu-left' as string]: `${coords.left}px`,
              }}
              className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] md:inset-auto md:top-[var(--menu-top)] md:left-[var(--menu-left)] md:w-[248px] rounded-2xl vybe-glass-strong border border-white/18 shadow-2xl p-2 z-[195]"
            >
              {menuBody}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
          setPlaylistPickerOpen(false);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('songMenu.moreActions')}
        title={t('songMenu.moreActions')}
        className={
          buttonClassName ||
          'min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/12 transition-colors shrink-0'
        }
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      {portalContent}
    </>
  );
}
