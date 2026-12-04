import {
  AlertCircle,
  Check,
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

interface PlaylistSongSearchProps {
  existingTrackIds: string[];
  onAddTrack: (track: Track) => Promise<void> | void;
  onClose?: () => void;
}

export function PlaylistSongSearch({
  existingTrackIds,
  onAddTrack,
  onClose,
}: PlaylistSongSearchProps) {
  const { spotifyStatus, setMenuInteracting } = useVybe();
  const { t } = useTranslation();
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

  const trackCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of existingTrackIds) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  }, [existingTrackIds]);

  useEffect(() => {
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
      setError(t('playlist.connectInSettings'));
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
  }, [query, spotifyStatus?.authenticated]);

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

  return (
    <section className="rounded-3xl vybe-glass border border-white/15 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {t('playlist.addSongsHeading')}
          </h3>
          <p className="text-xs text-zinc-400">
            {t('playlist.addSongsSub')}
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

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setMenuInteracting(true)}
          onBlur={() => setMenuInteracting(false)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('playlist.searchSongsInput')}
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
      ) : results.length > 0 ? (
        <div className="max-h-80 overflow-y-auto vybe-scroll space-y-1 pr-1">
          {results.map((track) => {
            const count = trackCounts.get(track.id) || 0;
            const adding = addingTrackId === track.id;
            const justAdded = Boolean(justAddedIds[track.id]);
            return (
              <div
                key={track.id}
                className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-white/8 transition-colors"
              >
                <ArtworkImage
                  src={track.artwork}
                  alt={track.title}
                  className="w-10 h-10 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white truncate">
                    {track.title}
                  </p>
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
          })}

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
      ) : query.trim() ? (
        <p className="py-6 text-center text-xs text-zinc-500">
          {t('playlist.noTracksMatching', { query: query.trim() })}
        </p>
      ) : null}
    </section>
  );
}
