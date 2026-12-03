import {
  Check,
  ChevronDown,
  ChevronUp,
  Disc3,
  Edit3,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime } from '../../services/musicProvider';
import { ArtworkImage } from '../ArtworkImage';

export function PlaylistView() {
  const {
    selectedPlaylistId,
    playlists,
    tracks: allTracks,
    getTrackById,
    currentTrack,
    isPlaying,
    playPlaylist,
    togglePlay,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    navigateTo,
    settings,
  } = useVybe();

  const playlist =
    playlists.find((p) => p.id === selectedPlaylistId) || playlists[0];

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddCatalog, setShowAddCatalog] = useState(false);

  if (!playlist) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="vybe-glass rounded-2xl p-8 text-center">
          <p className="text-zinc-300 mb-3">No playlists found.</p>
          <button
            type="button"
            onClick={() => navigateTo('library')}
            className="px-4 py-2 rounded-xl bg-white/15 text-sm text-white"
          >
            Go to Library
          </button>
        </div>
      </div>
    );
  }

  const playlistTracks = playlist.trackIds
    .map((id) => getTrackById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const coverArt = playlistTracks[0]?.artwork;
  const totalDuration = playlistTracks.reduce((acc, t) => acc + t.duration, 0);

  const startEdit = () => {
    setEditName(playlist.name);
    setEditDesc(playlist.description);
    setEditing(true);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    renamePlaylist(playlist.id, editName, editDesc);
    setEditing(false);
  };

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row gap-6 items-start md:items-end border-b border-white/10 pb-6">
          <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-white/10 flex items-center justify-center shrink-0 ring-1 ring-white/20">
            {coverArt ? (
              <ArtworkImage
                src={coverArt}
                alt={playlist.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-12 h-12 text-zinc-400" />
            )}
          </div>

          <div className="flex-1 min-w-0 w-full">
            <p className="text-xs font-medium text-zinc-400">Playlist</p>

            {editing ? (
              <form onSubmit={saveEdit} className="mt-2 space-y-2.5 max-w-lg">
                <input
                  type="text"
                  autoFocus
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/10 text-lg font-display font-semibold text-white focus:outline-none focus:ring-1 focus:ring-white/35"
                />
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Playlist description..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white/10 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-white/35"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white/20 text-white hover:bg-white/30"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight">
                  {playlist.name}
                </h1>
                {playlist.description && (
                  <p className="text-sm text-zinc-300 mt-1.5">
                    {playlist.description}
                  </p>
                )}
                <p className="text-xs text-zinc-400 mt-2 tabular-nums">
                  {playlistTracks.length} tracks · {formatTime(totalDuration)}
                </p>
              </>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={playlistTracks.length === 0}
                onClick={() => playPlaylist(playlist.id, 0)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white disabled:opacity-40 transition-transform active:scale-95"
                style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Play Playlist</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddCatalog((v) => !v)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15"
              >
                <Plus className="w-4 h-4" />
                <span>{showAddCatalog ? 'Done Adding' : 'Add Songs'}</span>
              </button>

              {!editing && (
                <button
                  type="button"
                  onClick={startEdit}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Rename</span>
                </button>
              )}

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-300 hover:text-rose-300 vybe-glass-subtle hover:bg-white/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/30">
                  <span className="text-xs text-rose-200">Delete playlist?</span>
                  <button
                    type="button"
                    onClick={() => deletePlaylist(playlist.id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500 text-white"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 text-xs text-zinc-300 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Add Songs Drawer */}
        {showAddCatalog && (
          <div className="vybe-glass-subtle rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">
                Add songs from catalog
              </h2>
              <button
                type="button"
                onClick={() => setShowAddCatalog(false)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto vybe-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {allTracks.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/[0.06]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ArtworkImage
                      src={track.artwork}
                      alt={track.title}
                      className="w-9 h-9 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">
                        {track.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {track.artistName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addTrackToPlaylist(playlist.id, track.id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white shrink-0"
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Playlist Tracks */}
        {playlistTracks.length === 0 ? (
          <div className="py-12 text-center text-zinc-400 text-sm">
            This playlist is empty. Select Add Songs above to build your mix.
          </div>
        ) : (
          <div className="space-y-1">
            {playlistTracks.map((track, idx) => {
              const isActive = currentTrack.id === track.id;

              return (
                <div
                  key={`${track.id}-${idx}`}
                  onClick={() =>
                    isActive
                      ? togglePlay()
                      : playPlaylist(playlist.id, idx)
                  }
                  className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                    isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400">
                      {isActive && isPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <ArtworkImage
                      src={track.artwork}
                      alt={track.title}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {track.artistName} · {track.albumTitle}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => movePlaylistTrack(playlist.id, idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label="Move track up"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePlaylistTrack(playlist.id, idx, idx + 1)}
                      disabled={idx === playlistTracks.length - 1}
                      aria-label="Move track down"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTrackFromPlaylist(playlist.id, idx)}
                      aria-label="Remove track from playlist"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/10"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
                      {formatTime(track.duration)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
}
