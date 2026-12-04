import { Check, ListPlus, Loader2, Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { addTracksToSpotifyPlaylist } from '../services/spotifyProvider';
import { Track } from '../types/music';

interface AddToPlaylistButtonProps {
  trackId: string;
  trackObj?: Track;
  compact?: boolean;
  onOpenFullCreator?: (track?: Track) => void;
}

export function AddToPlaylistButton({
  trackId,
  trackObj,
  compact = false,
  onOpenFullCreator,
}: AddToPlaylistButtonProps) {
  const {
    playlists,
    homeFeed,
    spotifyStatus,
    addTrackToPlaylist,
    createPlaylist,
    refreshHomeFeed,
    setMenuInteracting,
  } = useVybe();
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [busySpotifyId, setBusySpotifyId] = useState<string | null>(null);
  const [spError, setSpError] = useState<string | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMenuInteracting(open);
    return () => setMenuInteracting(false);
  }, [open, setMenuInteracting]);

  const updatePosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 260;
    const estHeight = 290;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estHeight && rect.top > estHeight * 0.65;
    const left = Math.max(
      12,
      Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth)
    );
    const top = openUpward
      ? Math.max(12, rect.top - 8)
      : Math.min(window.innerHeight - 12, rect.bottom + 8);
    setCoords({ top, left, openUpward });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onResizeOrScroll = () => updatePosition();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setCreating(false);
      setSpError(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setCreating(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleAddLocal = (playlistId: string) => {
    addTrackToPlaylist(playlistId, trackId, trackObj);
    setJustAddedId(playlistId);
    window.setTimeout(() => {
      setJustAddedId(null);
      setOpen(false);
    }, 520);
  };

  const spotifyUri =
    trackObj?.spotifyUri ||
    (trackObj?.spotifyId
      ? `spotify:track:${trackObj.spotifyId}`
      : trackId.startsWith('sp-trk-')
        ? `spotify:track:${trackId.replace(/^sp-trk-/, '')}`
        : '');

  const editableSpotifyPlaylists =
    spotifyStatus?.authenticated &&
    spotifyStatus?.canModifyPlaylists &&
    spotifyUri
      ? (homeFeed?.playlists || []).filter((pl) => pl.canEdit)
      : [];

  const handleAddSpotify = async (spotifyPlaylistId: string) => {
    if (!spotifyUri || busySpotifyId) return;
    setBusySpotifyId(spotifyPlaylistId);
    setSpError(null);
    try {
      await addTracksToSpotifyPlaylist(spotifyPlaylistId, [spotifyUri]);
      setJustAddedId(spotifyPlaylistId);
      void refreshHomeFeed(true);
      window.setTimeout(() => {
        setJustAddedId(null);
        setOpen(false);
      }, 650);
    } catch (err) {
      setSpError(
        err instanceof Error
          ? err.message
          : 'Could not add track to Spotify playlist.'
      );
    } finally {
      setBusySpotifyId(null);
    }
  };

  const handleCreateAndAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const pl = createPlaylist(newName, '', trackObj ?? trackId);
    setNewName('');
    setCreating(false);
    setJustAddedId(pl.id);
    window.setTimeout(() => {
      setJustAddedId(null);
      setOpen(false);
    }, 520);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSpError(null);
          setOpen((v) => !v);
        }}
        aria-label={t('common.addToPlaylist')}
        title={t('common.addToPlaylist')}
        className={`flex items-center gap-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors ${
          compact ? 'p-1.5' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <ListPlus className="w-4 h-4" />
        {!compact && <span>{t('playlist.playlistShort')}</span>}
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              transform: coords.openUpward ? 'translateY(-100%)' : 'none',
            }}
            className="w-[260px] max-w-[calc(100vw-24px)] rounded-2xl vybe-glass-strong border border-white/15 p-2 z-[130] shadow-2xl"
          >
            <p className="px-2.5 py-1 text-[11px] font-medium text-zinc-400">
              {t('common.addToPlaylist')}
            </p>

            <div className="max-h-48 overflow-y-auto vybe-scroll space-y-0.5 mt-1">
              {playlists.length === 0 && editableSpotifyPlaylists.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-zinc-500">
                  {t('playlist.noneYetHint')}
                </p>
              )}

              {playlists.map((pl) => {
                const added = justAddedId === pl.id;
                const alreadyIn = pl.trackIds.includes(trackId);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => handleAddLocal(pl.id)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/10 hover:text-white transition-colors text-left"
                  >
                    <span className="truncate">{pl.name}</span>
                    {added ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <span className="text-[11px] text-zinc-400 tabular-nums shrink-0 flex items-center gap-1">
                        {alreadyIn && (
                          <Check className="w-3 h-3 text-emerald-400/80" />
                        )}
                        {pl.trackIds.length}
                      </span>
                    )}
                  </button>
                );
              })}

              {editableSpotifyPlaylists.length > 0 && (
                <div className="pt-1.5 mt-1 border-t border-white/10">
                  <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-emerald-300/80">
                    {t('playlist.yourSpotifyPlaylists')}
                  </p>
                  {editableSpotifyPlaylists.map((pl) => {
                    const added = justAddedId === pl.id;
                    const busy = busySpotifyId === pl.id;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        disabled={Boolean(busySpotifyId)}
                        onClick={() => void handleAddSpotify(pl.id)}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-emerald-500/15 hover:text-white transition-colors text-left"
                      >
                        <span className="truncate">{pl.title}</span>
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300 shrink-0" />
                        ) : added ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                            {pl.trackCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {spError && (
              <p className="px-2.5 py-1.5 mt-1 rounded-lg bg-rose-500/15 text-[11px] text-rose-200 leading-snug">
                {spError}
              </p>
            )}

            <div className="border-t border-white/10 mt-1.5 pt-1.5 space-y-1">
              {!creating ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="flex-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('playlist.newPlaylistBtn')}</span>
                  </button>
                  {onOpenFullCreator && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenFullCreator(trackObj);
                      }}
                      className="px-2 py-1.5 rounded-xl text-[11px] text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      {t('playlist.customBtn')}
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleCreateAndAdd} className="space-y-1.5 p-1">
                  <input
                    type="text"
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t('playlist.nameInputShort')}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCreating(false)}
                      className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/20 text-white hover:bg-white/30"
                    >
                      {t('common.create')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
