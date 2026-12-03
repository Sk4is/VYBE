import { Check, ListPlus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { Track } from '../types/music';

interface AddToPlaylistButtonProps {
  trackId: string;
  trackObj?: Track;
  compact?: boolean;
}

export function AddToPlaylistButton({
  trackId,
  trackObj,
  compact = false,
}: AddToPlaylistButtonProps) {
  const {
    playlists,
    addTrackToPlaylist,
    createPlaylist,
    setMenuInteracting,
  } = useVybe();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMenuInteracting(open);
    return () => setMenuInteracting(false);
  }, [open, setMenuInteracting]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setCreating(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleAdd = (playlistId: string) => {
    addTrackToPlaylist(playlistId, trackId, trackObj);
    setJustAddedId(playlistId);
    window.setTimeout(() => {
      setJustAddedId(null);
      setOpen(false);
    }, 550);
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
    }, 550);
  };

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label="Add to playlist"
        title="Add to playlist"
        className={`flex items-center gap-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors ${
          compact ? 'p-1.5' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <ListPlus className="w-4 h-4" />
        {!compact && <span>Playlist</span>}
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 mt-1.5 w-60 rounded-xl vybe-glass p-2 z-50 shadow-2xl"
        >
          <p className="px-2 py-1 text-[11px] font-medium text-zinc-400">
            Add to playlist
          </p>

          <div className="max-h-44 overflow-y-auto vybe-scroll space-y-0.5 mt-1">
            {playlists.map((pl) => {
              const added = justAddedId === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => handleAdd(pl.id)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/10 hover:text-white transition-colors text-left"
                >
                  <span className="truncate">{pl.name}</span>
                  {added ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                      {pl.trackIds.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/10 mt-1.5 pt-1.5">
            {!creating ? (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New playlist</span>
              </button>
            ) : (
              <form onSubmit={handleCreateAndAdd} className="space-y-1.5 p-1">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Playlist name..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/30"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/20 text-white hover:bg-white/30"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
