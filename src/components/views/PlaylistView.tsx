import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Disc3,
  Edit3,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import {
  fetchSpotifyPlaylist,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import { SpotifyPlaylistDetailData, Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

export function PlaylistView() {
  const {
    selectedPlaylistId,
    playlists,
    tracks: allTracks,
    getTrackById,
    spotifyStatus,
    refreshSpotifyStatus,
    registerTracks,
    currentTrack,
    isPlaying,
    playPlaylist,
    playTrackList,
    togglePlay,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    navigateTo,
    goBack,
    settings,
  } = useVybe();

  const isSpotifyPlaylist = Boolean(selectedPlaylistId?.startsWith('sp-pl-'));
  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  // Spotify Playlist State
  const [spLoading, setSpLoading] = useState(isSpotifyPlaylist);
  const [spError, setSpError] = useState<{
    message: string;
    needsReconnect: boolean;
  } | null>(null);
  const [spPlaylist, setSpPlaylist] =
    useState<SpotifyPlaylistDetailData | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Local Playlist State
  const playlist =
    !isSpotifyPlaylist
      ? playlists.find((p) => p.id === selectedPlaylistId) || playlists[0]
      : undefined;

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddCatalog, setShowAddCatalog] = useState(false);

  useEffect(() => {
    if (!isSpotifyPlaylist || !selectedPlaylistId || !spAuthenticated) {
      setSpLoading(false);
      setSpError(null);
      setSpPlaylist(null);
      return;
    }

    const controller = new AbortController();
    setSpLoading(true);
    setSpError(null);
    setCopiedNotice(false);

    fetchSpotifyPlaylist(selectedPlaylistId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.tracks.length > 0) {
          registerTracks(data.tracks);
        }
        setSpPlaylist(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setSpError({
            message: err.message,
            needsReconnect:
              err.needsScopeReconnect || err.code === 'SPOTIFY_UNAUTHENTICATED',
          });
        } else {
          setSpError({
            message:
              err instanceof Error
                ? err.message
                : 'Unable to load Spotify playlist right now.',
            needsReconnect: false,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSpLoading(false);
      });

    return () => controller.abort();
  }, [
    isSpotifyPlaylist,
    selectedPlaylistId,
    spAuthenticated,
    registerTracks,
    refreshSpotifyStatus,
  ]);

  const renderTrackArtists = (track: Track) => {
    const list =
      track.artists && track.artists.length > 0
        ? track.artists
        : [
            {
              id: track.artistId,
              spotifyId: track.artistId.replace(/^sp-art-/, ''),
              name: track.artistName,
            },
          ];

    return (
      <span className="truncate">
        {list.map((a, idx) => (
          <span key={`${a.id}-${idx}`}>
            {idx > 0 && ', '}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigateTo('artist', {
                  artistId: a.id || undefined,
                  artistName: a.name,
                });
              }}
              className="hover:text-white hover:underline underline-offset-2 text-left"
            >
              {a.name}
            </button>
          </span>
        ))}
      </span>
    );
  };

  // Spotify Playlist View
  if (isSpotifyPlaylist) {
    const handleCopyToLocal = () => {
      if (!spPlaylist || spPlaylist.tracks.length === 0) return;
      const created = createPlaylist(
        spPlaylist.title,
        spPlaylist.description || `Copied from ${spPlaylist.ownerName}`
      );
      for (const tr of spPlaylist.tracks) {
        addTrackToPlaylist(created.id, tr.id, tr);
      }
      setCopiedNotice(true);
    };

    return (
      <motion.div
        initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
      >
        <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>

          {!spAuthenticated ? (
            <div className="py-14 text-center space-y-4">
              <p className="text-sm text-zinc-300">
                Connect your Spotify account to view and play this playlist.
              </p>
              <button
                type="button"
                onClick={() =>
                  void startSpotifyAuthPopup().then(() => refreshSpotifyStatus())
                }
                className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold"
              >
                Connect Spotify
              </button>
            </div>
          ) : spLoading ? (
            <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
              <Loader2 className="w-6 h-6 animate-spin" />
              <p className="text-sm">Loading Spotify playlist...</p>
            </div>
          ) : spError || !spPlaylist ? (
            <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
              <AlertTriangle className="w-6 h-6 text-amber-300" />
              <p className="text-sm">
                {spError?.message || 'Unable to load this Spotify playlist.'}
              </p>
              {spError?.needsReconnect && (
                <button
                  type="button"
                  onClick={() =>
                    void startSpotifyAuthPopup().then(() =>
                      refreshSpotifyStatus()
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  Reconnect Spotify
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row gap-6 items-start md:items-end border-b border-white/10 pb-6">
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-white/10 flex items-center justify-center shrink-0 ring-1 ring-white/20">
                  {spPlaylist.artwork ? (
                    <ArtworkImage
                      src={spPlaylist.artwork}
                      alt={spPlaylist.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-12 h-12 text-zinc-400" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-zinc-400">
                    Spotify Playlist
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                    {spPlaylist.title}
                  </h1>
                  {spPlaylist.description && (
                    <p className="text-sm text-zinc-300 mt-1.5 line-clamp-2">
                      {spPlaylist.description}
                    </p>
                  )}
                  <p className="text-xs text-zinc-400 mt-2 tabular-nums">
                    By {spPlaylist.ownerName} · {spPlaylist.tracks.length} tracks ·{' '}
                    {formatTotalDuration(spPlaylist.totalDurationSec)}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={spPlaylist.tracks.length === 0}
                      onClick={() => playTrackList(spPlaylist.tracks, 0, false)}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white disabled:opacity-40 transition-transform active:scale-95"
                      style={{ backgroundColor: 'rgb(var(--vybe-primary))' }}
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>Play Playlist</span>
                    </button>

                    <button
                      type="button"
                      disabled={spPlaylist.tracks.length === 0}
                      onClick={() => playTrackList(spPlaylist.tracks, 0, true)}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Shuffle</span>
                    </button>

                    <button
                      type="button"
                      disabled={spPlaylist.tracks.length === 0}
                      onClick={() => {
                        for (const tr of spPlaylist.tracks) {
                          if (tr.isPlayable !== false) addToQueue(tr.id, tr);
                        }
                      }}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>Queue All</span>
                    </button>

                    <button
                      type="button"
                      disabled={spPlaylist.tracks.length === 0}
                      onClick={handleCopyToLocal}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 disabled:opacity-40"
                    >
                      {copiedNotice ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Saved to Local Playlists</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Save Local Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {spPlaylist.tracks.length === 0 ? (
                <div className="py-12 text-center text-zinc-400 text-sm">
                  No tracks available in this Spotify playlist.
                </div>
              ) : (
                <div className="space-y-1">
                  {spPlaylist.tracks.map((track, idx) => {
                    const isActive = currentTrack?.id === track.id;
                    const liked = isFavoriteTrack(track.id);
                    const playable = track.isPlayable !== false;

                    return (
                      <div
                        key={`${track.id}-${idx}`}
                        onClick={() => {
                          if (!playable) return;
                          if (isActive) togglePlay();
                          else playTrackList(spPlaylist.tracks, idx);
                        }}
                        className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl transition-colors ${
                          playable
                            ? 'cursor-pointer'
                            : 'opacity-50 cursor-not-allowed'
                        } ${isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'}`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                            {isActive && isPlaying ? (
                              <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                            <ArtworkImage
                              src={track.artwork}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-white truncate">
                              {track.title}
                            </p>
                            <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                              {renderTrackArtists(track)}
                              {track.albumTitle &&
                                track.albumId.startsWith('sp-alb-') && (
                                  <>
                                    <span>·</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigateTo('album', {
                                          albumId: track.albumId,
                                        });
                                      }}
                                      className="hover:text-white hover:underline underline-offset-2 truncate"
                                    >
                                      {track.albumTitle}
                                    </button>
                                  </>
                                )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
                            aria-label="Favorite track"
                            className={`p-1.5 rounded-lg ${
                              liked
                                ? 'text-rose-400'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            aria-label={`Add ${track.title} to queue`}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>
                          <AddToPlaylistButton
                            trackId={track.id}
                            trackObj={track}
                            compact
                          />
                          <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    );
  }

  // Local Playlist View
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
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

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
            <p className="text-xs font-medium text-zinc-400">Local Playlist</p>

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
                  {playlistTracks.length} tracks · {formatTotalDuration(totalDuration)}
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
                <Search className="w-3.5 h-3.5" />
                <span>{showAddCatalog ? 'Done Adding' : 'Add Tracks'}</span>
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

        {/* Add Recent / Loaded Tracks Drawer */}
        {showAddCatalog && (
          <div className="vybe-glass-subtle rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-white">
                Add from loaded Spotify &amp; local tracks
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="text-xs text-emerald-300 hover:text-emerald-200"
                >
                  Search Spotify
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddCatalog(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
            </div>
            {allTracks.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4 text-center">
                No tracks loaded yet. Search Spotify or browse Home to add
                songs.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto vybe-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {allTracks.slice(0, 40).map((track) => (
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
                      onClick={() =>
                        addTrackToPlaylist(playlist.id, track.id, track)
                      }
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white shrink-0"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Playlist Tracks */}
        {playlistTracks.length === 0 ? (
          <div className="py-12 text-center text-zinc-400 text-sm">
            This playlist is empty. Search Spotify or use Add Tracks above to
            build your mix.
          </div>
        ) : (
          <div className="space-y-1">
            {playlistTracks.map((track, idx) => {
              const isActive = currentTrack?.id === track.id;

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
                  <div className="flex items-center gap-3 min-w-0 flex-1">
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
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">
                        {track.title}
                      </p>
                      <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                        {renderTrackArtists(track)}
                        {track.albumTitle && (
                          <>
                            <span>·</span>
                            {track.albumId.startsWith('sp-alb-') ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateTo('album', {
                                    albumId: track.albumId,
                                  });
                                }}
                                className="hover:text-white hover:underline underline-offset-2 truncate"
                              >
                                {track.albumTitle}
                              </button>
                            ) : (
                              <span className="truncate">{track.albumTitle}</span>
                            )}
                          </>
                        )}
                      </div>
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
