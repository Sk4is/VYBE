import {
  AlertCircle,
  Disc3,
  ExternalLink,
  Music2,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuickPreview } from '../../context/QuickPreviewContext';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import type { ComputedAlbumRanking, Track, TrackRatingRecord } from '../../types/music';
import { buildQuickPreviewKey } from '../../utils/quickPreviewLogic';
import {
  computeArtistRankings,
  type ArtistSubSortField,
} from '../../utils/rankingsExtendedLogic';
import { getRatingColorSpec } from '../../utils/ratingColors';
import {
  QuickPreviewButton,
  QuickPreviewPanel,
} from '../QuickPreviewControls';
import { CompactScorePill } from './RatingVisuals';

interface ArtistRankingsModalProps {
  target: {
    artistId?: string | null;
    artistName: string;
    canonicalArtistKey?: string | null;
    artworkHint?: string;
  } | null;
  onClose: () => void;
  onSelectAlbum?: (album: ComputedAlbumRanking) => void;
}

function recordToTrack(
  r: TrackRatingRecord,
  getTrackById?: (id: string) => Track | undefined
): Track {
  const snap =
    r.trackSnapshot && typeof r.trackSnapshot === 'object'
      ? (r.trackSnapshot as Partial<Track>)
      : null;
  const resolvedId =
    snap?.id ||
    (r.spotifyTrackId ? `sp-trk-${r.spotifyTrackId}` : r.canonicalTrackKey);
  const liveTrack = getTrackById ? getTrackById(resolvedId) : undefined;
  return {
    id: resolvedId,
    title: snap?.title || r.trackTitle,
    artistId: snap?.artistId || r.artistId || '',
    artistName: snap?.artistName || r.artistName,
    artists: snap?.artists || [],
    albumId: snap?.albumId || r.canonicalAlbumKey || '',
    albumTitle: snap?.albumTitle || r.albumTitle || '',
    duration: snap?.duration || r.durationSec || liveTrack?.duration || 0,
    artwork: snap?.artwork || r.albumArtwork || '',
    audioUrl: snap?.audioUrl || liveTrack?.audioUrl || '',
    sourceLabel: snap?.sourceLabel || (r.providerSource === 'local' ? 'Local MP3' : 'Spotify'),
    genre: snap?.genre || '',
    lyrics: snap?.lyrics || null,
    sourceType: snap?.sourceType || r.providerSource,
    spotifyId: snap?.spotifyId || r.spotifyTrackId || undefined,
    spotifyUri:
      snap?.spotifyUri ||
      (r.spotifyTrackId ? `spotify:track:${r.spotifyTrackId}` : undefined),
    isrc: snap?.isrc || r.isrc || undefined,
    releaseDate: snap?.releaseDate || r.albumReleaseDate || undefined,
    discNumber: snap?.discNumber || r.discNumber,
    trackNumber: snap?.trackNumber || r.trackNumber,
    externalUrl: snap?.externalUrl || liveTrack?.externalUrl,
    previewUrl: snap?.previewUrl || liveTrack?.previewUrl,
    highlightStartSec:
      snap?.highlightStartSec ?? liveTrack?.highlightStartSec ?? null,
    sha256: snap?.sha256 || liveTrack?.sha256 || undefined,
  };
}

export function ArtistRankingsModal({
  target,
  onClose,
  onSelectAlbum,
}: ArtistRankingsModalProps) {
  const {
    songRatingsList,
    computedAlbums,
    getTrackById,
    openRatingModal,
    openShowcase,
    navigateTo,
  } = useVybe();
  const { isRowExpanded, cleanupScope } = useQuickPreview();
  const { t, language } = useTranslation();

  useEffect(() => {
    if (!target) {
      cleanupScope('artist-modal::');
    }
    return () => {
      cleanupScope('artist-modal::');
    };
  }, [target, cleanupScope]);

  const [sortField, setSortField] = useState<ArtistSubSortField>('rating');

  const summary = useMemo(() => {
    if (!target) return null;
    return computeArtistRankings({
      artistId: target.artistId,
      artistName: target.artistName,
      canonicalArtistKey: target.canonicalArtistKey,
      songRatings: songRatingsList,
      eligibleAlbums: computedAlbums.eligibleAlbums,
      songSort: sortField,
      albumSort: sortField,
    });
  }, [target, songRatingsList, computedAlbums.eligibleAlbums, sortField]);

  if (!target || !summary) return null;

  const portrait = target.artworkHint || summary.artwork;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t('rankings.artistModalTitle')} — ${summary.artistName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-3xl max-h-[88dvh] rounded-3xl vybe-glass-strong border border-white/15 bg-[#0a0c14]/95 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 p-5 sm:p-6 border-b border-white/10 flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 flex items-center justify-center">
              {portrait ? (
                <img
                  src={portrait}
                  alt={summary.artistName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-8 h-8 text-zinc-500" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                {t('rankings.artistModalTitle')}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate font-[family-name:var(--font-display)]">
                {summary.artistName}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300 font-mono-tabular">
                <span>
                  {t('rankings.songsCountLabel', {
                    count: summary.ratedSongsCount,
                  })}
                </span>
                <span>·</span>
                <span>
                  {t('rankings.albumsCountLabel', {
                    count: summary.eligibleAlbumsCount,
                  })}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {summary.formattedAverageSongScore && summary.averageSongScore !== null && (
              <div className="text-right mr-1">
                <p
                  className="text-2xl sm:text-3xl font-extrabold font-mono-tabular"
                  style={{
                    color: getRatingColorSpec(summary.averageSongScore).onDarkTextHex,
                  }}
                >
                  {summary.formattedAverageSongScore}
                </p>
                {summary.category && (
                  <p className="text-[11px] text-zinc-400">
                    {language === 'es'
                      ? summary.category.labelEs
                      : summary.category.labelEn}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sort & Profile Controls */}
        <div className="shrink-0 px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['rating', 'rankings.artistSortRating'],
                ['releaseDate', 'rankings.artistSortDate'],
                ['name', 'rankings.artistSortName'],
              ] as const
            ).map(([field, labelKey]) => (
              <button
                key={field}
                type="button"
                onClick={() => setSortField(field)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  sortField === field
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                }`}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          {summary.artistId && (
            <button
              type="button"
              onClick={() => {
                onClose();
                navigateTo('artist', {
                  artistId: summary.artistId,
                  artistName: summary.artistName,
                });
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-zinc-200 transition-colors"
            >
              <span>{t('replay.openArtistProfile')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {summary.isLowSample && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/25 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-300" />
              <span>
                {t('rankings.artistLowSample', {
                  count: summary.ratedSongsCount,
                })}
              </span>
            </div>
          )}

          {/* Eligible Albums */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 flex items-center gap-1.5">
              <Disc3 className="w-3.5 h-3.5" />
              <span>{t('rankings.artistAlbumsSection')}</span>
            </h3>
            {summary.albums.length === 0 ? (
              <p className="text-xs text-zinc-500">{t('rankings.emptyAlbumsTitle')}</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {summary.albums.map((alb) => (
                  <div
                    key={alb.canonicalAlbumKey}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectAlbum) {
                          onSelectAlbum(alb);
                        } else if (alb.navigableAlbumId) {
                          onClose();
                          navigateTo('album', { albumId: alb.navigableAlbumId });
                        }
                      }}
                      className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                    >
                      <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        {alb.artwork && (
                          <img
                            src={alb.artwork}
                            alt={alb.title}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {alb.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono-tabular">
                          {alb.ratedTracksCount}/{alb.totalTracks ?? alb.ratedTracksCount}
                          {alb.releaseYear ? ` · ${alb.releaseYear}` : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {alb.averageScore !== null && (
                        <CompactScorePill
                          score={alb.averageScore}
                          formattedScore={alb.formattedAverage ?? undefined}
                          size="sm"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => openShowcase(alb)}
                        title={t('rankings.playAnimation')}
                        className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.16] text-zinc-300 hover:text-white"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Deduplicated Rated Songs */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 flex items-center gap-1.5">
              <Music2 className="w-3.5 h-3.5" />
              <span>{t('rankings.artistSongsSection')}</span>
            </h3>
            {summary.songs.length === 0 ? (
              <p className="text-xs text-zinc-500">{t('rankings.emptySongsTitle')}</p>
            ) : (
              <div className="space-y-1.5">
                {summary.songs.map((s) => {
                  const track = recordToTrack(s, getTrackById);
                  const previewKey = buildQuickPreviewKey(
                    track,
                    'artist-modal'
                  );
                  const rowPreviewOpen = isRowExpanded(previewKey);
                  return (
                    <div key={s.canonicalTrackKey}>
                      <div
                        className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-colors ${
                          rowPreviewOpen
                            ? 'bg-white/[0.09] border-white/20'
                            : 'bg-white/[0.03] border-white/8'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                            {s.albumArtwork && (
                              <img
                                src={s.albumArtwork}
                                alt={s.albumTitle}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-white truncate">
                              {s.trackTitle}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {s.albumTitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <QuickPreviewButton
                            previewKey={previewKey}
                            track={track}
                            size="xs"
                          />
                          <CompactScorePill
                            score={s.score}
                            size="sm"
                            onClick={() => openRatingModal(track)}
                            title={t('rankings.editRating')}
                          />
                        </div>
                      </div>
                      <QuickPreviewPanel previewKey={previewKey} track={track} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
