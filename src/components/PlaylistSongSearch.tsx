import {
  AlertCircle,
  AlertTriangle,
  Check,
  Disc3,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  searchSpotifyCatalog,
  SpotifyServiceError,
} from '../services/spotifyProvider';
import { Track } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

type SearchSourceTab = 'all' | 'local' | 'spotify';

interface PlaylistSongSearchProps {
  existingTrackIds: string[];
  onAddTrack: (track: Track) => Promise<void> | void;
  onClose?: () => void;
  allowLocalTracks?: boolean;
}

export function PlaylistSongSearch({
  existingTrackIds,
  onAddTrack,
  onClose,
  allowLocalTracks = true,
}: PlaylistSongSearchProps) {
  const { spotifyStatus, localAudioTracks, setMenuInteracting } = useVybe();
  const { t } = useTranslation();
  const [sourceTab, setSourceTab] = useState<SearchSourceTab>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingTrackId, setAddingTrackId] = useState<string | null>(null);
  const [justAddedIds, setJustAddedIds] = useState<Record<string, boolean>>({});
  const abortRef = useRef<AbortController | null>(null);

  const effectiveTab: SearchSourceTab = allowLocalTracks ? sourceTab : 'spotify';

  const trackCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of existingTrackIds) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  }, [existingTrackIds]);

  const persistentLocalTracks = useMemo(() => {
    if (!allowLocalTracks) return [];
    return localAudioTracks.filter(
      (tr) =>
        tr.sourceType === 'local' &&
        tr.mediaKind !== 'video' &&
        (tr.id.startsWith('local-trk-') || Boolean(tr.audioUrl))
    );
  }, [allowLocalTracks, localAudioTracks]);

  const matchingLocalTracks = useMemo(() => {
    if (!allowLocalTracks || effectiveTab === 'spotify') return [];
    const q = query.trim().toLowerCase();
    if (!q) return persistentLocalTracks;
    return persistentLocalTracks.filter((tr) =>
      [tr.title, tr.artistName, tr.albumTitle, tr.genre, tr.notes, tr.originalFilename]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .some((v) => v.toLowerCase().includes(q))
    );
  }, [allowLocalTracks, effectiveTab, persistentLocalTracks, query]);

  useEffect(() => {
    if (effectiveTab === 'local') {
      abortRef.current?.abort();
      setResults([]);
      setHasMore(false);
      setNextOffset(null);
      setError(null);
      setLoading(false);
      return;
    }

    const q = query.trim();
    if (!q) {
      setResults([]);
      setHasMore(false);
      setNextOffset(null);
      setError(null);
      setLoading(false);
      return;
    }

    if (!spotifyStatus?.authenticated) {
      setResults([]);
      setHasMore(false);
      setNextOffset(null);
      setLoading(false);
      if (effectiveTab === 'spotify' || matchingLocalTracks.length === 0) {
        setError(t('playlist.connectInSettings'));
      } else {
        setError(null);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);

      searchSpotifyCatalog(q, 'songs', 0, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setResults(res.tracks);
          setHasMore(res.hasMore);
          setNextOffset(res.nextOffset);
        })
        .catch((err) => {
          if (ctrl.signal.aborted) return;
          setError(
            err instanceof SpotifyServiceError || err instanceof Error
              ? err.message
              : 'Spotify song search failed.'
          );
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [
    effectiveTab,
    matchingLocalTracks.length,
    query,
    spotifyStatus?.authenticated,
    t,
  ]);

  const handleLoadMore = async () => {
    if (!query.trim() || nextOffset === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await searchSpotifyCatalog(query.trim(), 'songs', nextOffset);
      setResults((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const extra = res.tracks.filter((t) => !seen.has(t.id));
        return [...prev, ...extra];
      });
      setHasMore(res.hasMore);
      setNextOffset(res.nextOffset);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load additional songs.'
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAdd = async (track: Track) => {
    if (addingTrackId) return;
    setAddingTrackId(track.id);
    setError(null);
    try {
      await onAddTrack(track);
      setJustAddedIds((prev) => ({ ...prev, [track.id]: true }));
      window.setTimeout(() => {
        setJustAddedIds((prev) => {
          if (!prev[track.id]) return prev;
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
      }, 1200);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to add song to this playlist.'
      );
    } finally {
      setAddingTrackId(null);
    }
  };

  const renderTrackRow = (track: Track) => {
    const count = trackCounts.get(track.id) || 0;
    const adding = addingTrackId === track.id;
    const justAdded = Boolean(justAddedIds[track.id]);
    const isLocalTrack = track.sourceType === 'local';
    const mediaMissing =
      isLocalTrack && (track.isPlayable === false || track.mediaAvailable === false);

    return (
      <div
        key={track.id}
        className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-white/8 transition-colors"
      >
        <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0 flex items-center justify-center">
          {track.artwork ? (
            <ArtworkImage
              src={track.artwork}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <Disc3 className="w-4 h-4 text-zinc-400" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-sm font-medium text-white truncate">
              {track.title}
            </p>
            {isLocalTrack && (
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-medium text-zinc-300 shrink-0">
                {t('common.local')}
              </span>
            )}
            {mediaMissing && (
              <span
                title={t('localLib.mediaMissingBadge')}
                className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 shrink-0"
              >
                <AlertTriangle className="w-3 h-3" />
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 truncate">
            {track.artistName}
            {track.albumTitle ? ` · ${track.albumTitle}` : ''}
          </p>
        </div>
        <span className="hidden sm:inline text-xs text-zinc-500 tabular-nums shrink-0">
          {formatTime(track.duration)}
        </span>
        {count > 0 && (
          <span className="text-[11px] font-medium text-emerald-300/90 shrink-0 tabular-nums">
            {count > 1
              ? t('playlist.inPlaylistCount', { count })
              : t('playlist.inPlaylist')}
          </span>
        )}
        <button
          type="button"
          disabled={adding}
          onClick={() => void handleAdd(track)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 transition-colors ${
            justAdded
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'
          }`}
        >
          {adding ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : justAdded ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          <span>
            {justAdded ? t('playlist.addedBadge') : t('playlist.addBtn')}
          </span>
        </button>
      </div>
    );
  };

  const showLocalSection =
    allowLocalTracks &&
    (effectiveTab === 'local' || effectiveTab === 'all') &&
    matchingLocalTracks.length > 0;
  const showSpotifySection =
    effectiveTab !== 'local' && results.length > 0;

  return (
    <section className="rounded-3xl vybe-glass border border-white/15 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {t('playlist.addSongsHeading')}
          </h3>
          <p className="text-xs text-zinc-400">
            {allowLocalTracks
              ? t('playlist.addSongsSub')
              : t('playlist.addSongsSubSpotifyOnly')}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {allowLocalTracks && (
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/10">
          {(
            [
              { id: 'all', label: t('playlist.sourceAll') },
              {
                id: 'local',
                label: t('playlist.sourceLocal', {
                  count: persistentLocalTracks.length,
                }),
              },
              { id: 'spotify', label: t('playlist.sourceSpotify') },
            ] as const
          ).map((item) => {
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSourceTab(item.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setMenuInteracting(true)}
          onBlur={() => setMenuInteracting(false)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            allowLocalTracks
              ? t('playlist.searchLocalSongsInput')
              : t('playlist.searchSongsInput')
          }
          className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-black/35 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-white/25"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('search.clearQuery')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-center gap-2 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{t('search.searching')}</span>
        </div>
      ) : showLocalSection || showSpotifySection ? (
        <div className="max-h-80 overflow-y-auto vybe-scroll space-y-2 pr-1">
          {showLocalSection && (
            <div className="space-y-1">
              {effectiveTab === 'all' && (
                <p className="px-2 pt-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  {t('playlist.localFilesSection')}
                </p>
              )}
              {matchingLocalTracks.map(renderTrackRow)}
            </div>
          )}

          {showSpotifySection && (
            <div className="space-y-1">
              {effectiveTab === 'all' && showLocalSection && (
                <p className="px-2 pt-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400 border-t border-white/10">
                  {t('playlist.sourceSpotify')}
                </p>
              )}
              {results.map(renderTrackRow)}

              {hasMore && nextOffset !== null && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 transition-colors"
                  >
                    {loadingMore ? t('search.loadingMore') : t('search.loadMore')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : effectiveTab === 'local' && persistentLocalTracks.length === 0 ? (
        <p className="py-6 text-center text-xs text-zinc-400">
          {t('playlist.noLocalFilesYet')}
        </p>
      ) : query.trim() ? (
        <p className="py-6 text-center text-xs text-zinc-500">
          {t('playlist.noTracksMatching', { query: query.trim() })}
        </p>
      ) : null}
    </section>
  );
}
