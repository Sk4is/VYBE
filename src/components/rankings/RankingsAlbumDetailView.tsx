import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Disc3,
  Loader2,
  MessageSquareText,
  Pause,
  Play,
  Share2,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useQuickPreview } from '../../context/QuickPreviewContext';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime } from '../../services/musicProvider';
import { fetchSpotifyAlbum } from '../../services/spotifyProvider';
import type { ComputedAlbumRanking, Track, TrackRatingRecord } from '../../types/music';
import { buildQuickPreviewKey } from '../../utils/quickPreviewLogic';
import {
  buildShowcaseAlbumFromSources,
  type ShowcaseTrackItem,
} from '../../utils/rankingsExtendedLogic';
import {
  getRatingCategoryLabel,
  resolveCanonicalTrackIdentity,
} from '../../utils/rankingsLogic';
import { getRatingColorSpec } from '../../utils/ratingColors';
import { ArtworkImage } from '../ArtworkImage';
import {
  QuickPreviewButton,
  QuickPreviewPanel,
} from '../QuickPreviewControls';
import { SongRowContextMenu } from '../SongRowContextMenu';
import {
  CircularAlbumScore,
  CompactScorePill,
  RatingScaleBar,
} from './RatingVisuals';

interface RankingsAlbumDetailViewProps {
  album: ComputedAlbumRanking;
  rankIndex?: number | null;
  onBack: () => void;
  onInspectArtist: (target: {
    artistId?: string;
    artistName: string;
    canonicalArtistKey?: string;
    artworkHint?: string;
  }) => void;
}

function buildPlayableTrackFromSources(
  item: ShowcaseTrackItem,
  album: ComputedAlbumRanking,
  fetchedTrack: Track | undefined,
  ratingRec: TrackRatingRecord | undefined,
  getTrackById: (id: string) => Track | undefined
): Track {
  if (fetchedTrack) return fetchedTrack;
  const snap =
    ratingRec?.trackSnapshot && typeof ratingRec.trackSnapshot === 'object'
      ? (ratingRec.trackSnapshot as Partial<Track>)
      : null;
  const fallbackId = ratingRec?.spotifyTrackId
    ? `sp-trk-${ratingRec.spotifyTrackId}`
    : item.canonicalTrackKey;
  const resolvedId =
    typeof snap?.id === 'string' && snap.id ? snap.id : fallbackId;
  const liveTrack = getTrackById(resolvedId);

  return {
    id: resolvedId,
    title: snap?.title || item.title,
    artistId: snap?.artistId ?? album.artistId ?? '',
    artistName: snap?.artistName || item.artistName || album.artistName,
    artists:
      Array.isArray(snap?.artists) && snap.artists.length > 0
        ? snap.artists
        : ratingRec?.artists?.map((a) => ({
            id: a.id,
            spotifyId: a.spotifyId || '',
            name: a.name,
          })) || [
            {
              id: album.artistId || '',
              spotifyId: album.artistId.replace(/^sp-art-/, ''),
              name: album.artistName,
            },
          ],
    albumId:
      snap?.albumId ||
      (album.spotifyAlbumId
        ? `sp-alb-${album.spotifyAlbumId}`
        : album.canonicalAlbumKey),
    albumTitle: snap?.albumTitle || album.title,
    artwork: snap?.artwork || album.artwork,
    duration: snap?.duration || item.durationSec || liveTrack?.duration || 0,
    audioUrl: snap?.audioUrl || liveTrack?.audioUrl || '',
    sourceType: ratingRec?.providerSource === 'local' ? 'local' : 'spotify',
    sourceLabel:
      snap?.sourceLabel ||
      (ratingRec?.providerSource === 'local' ? 'Local MP3' : 'Spotify'),
    spotifyId: snap?.spotifyId || ratingRec?.spotifyTrackId || undefined,
    spotifyUri:
      snap?.spotifyUri ||
      (ratingRec?.spotifyTrackId
        ? `spotify:track:${ratingRec.spotifyTrackId}`
        : undefined),
    isrc: snap?.isrc || ratingRec?.isrc || undefined,
    releaseDate: snap?.releaseDate || album.releaseDate || undefined,
    discNumber: item.discNumber || 1,
    trackNumber: item.trackNumber || 1,
    externalUrl: snap?.externalUrl || liveTrack?.externalUrl,
    previewUrl: snap?.previewUrl || liveTrack?.previewUrl,
    highlightStartSec:
      snap?.highlightStartSec ?? liveTrack?.highlightStartSec ?? null,
    sha256: snap?.sha256 || liveTrack?.sha256 || undefined,
    isPlayable: snap?.isPlayable ?? true,
    genre: snap?.genre ?? '',
    lyrics: snap?.lyrics ?? null,
  };
}

export function RankingsAlbumDetailView({
  album,
  rankIndex,
  onBack,
  onInspectArtist,
}: RankingsAlbumDetailViewProps) {
  const {
    user,
    songRatingsMap,
    spotifyStatus,
    registerTracks,
    registerRankingAlbumMetadata,
    getTrackById,
    playTrackList,
    currentTrack,
    isPlaying,
    togglePlay,
    openRatingModal,
    openShowcase,
    openRankingsShare,
    getRankingReview,
    saveRankingReview,
    deleteRankingReview,
    rankingsSaveStatus,
    retryLastRankingsMutation,
    settings,
  } = useVybe();
  const { isRowExpanded, cleanupScope } = useQuickPreview();
  const { t, language } = useTranslation();

  useEffect(() => {
    const scopePrefix = `rankings-album-detail:${album.canonicalAlbumKey}:`;
    return () => {
      cleanupScope(scopePrefix);
    };
  }, [album.canonicalAlbumKey, cleanupScope]);

  const [fetchedTracks, setFetchedTracks] = useState<Track[] | undefined>(
    undefined
  );
  const [fetchingTracks, setFetchingTracks] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [shortReview, setShortReview] = useState('');
  const [favoriteMoments, setFavoriteMoments] = useState('');
  const [longNotes, setLongNotes] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const existingReview = useMemo(
    () => getRankingReview('album', album.canonicalAlbumKey),
    [album.canonicalAlbumKey, getRankingReview]
  );

  useEffect(() => {
    setShortReview(existingReview?.shortReview || '');
    setFavoriteMoments(existingReview?.favoriteMoments || '');
    setLongNotes(existingReview?.longNotes || '');
    setReviewNotice(null);
    setReviewError(null);
  }, [
    album.canonicalAlbumKey,
    existingReview?.shortReview,
    existingReview?.favoriteMoments,
    existingReview?.longNotes,
  ]);

  useEffect(() => {
    setFetchedTracks(undefined);
    if (!album.spotifyAlbumId || !spotifyStatus?.authenticated) {
      setFetchingTracks(false);
      return;
    }

    const controller = new AbortController();
    setFetchingTracks(true);
    fetchSpotifyAlbum(album.spotifyAlbumId, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        if (Array.isArray(detail?.tracks) && detail.tracks.length > 0) {
          registerTracks(detail.tracks);
          setFetchedTracks(detail.tracks);
          if (user) {
            const seen = new Set<string>();
            const trackKeys: string[] = [];
            for (const tr of detail.tracks) {
              const k = resolveCanonicalTrackIdentity(tr).canonicalTrackKey;
              if (seen.has(k)) continue;
              seen.add(k);
              trackKeys.push(k);
            }
            void registerRankingAlbumMetadata({
              albumId: detail.id,
              spotifyAlbumId: detail.spotifyId,
              title: detail.title,
              artistId: detail.artists[0]?.id || album.artistId,
              artistName: detail.artistName || album.artistName,
              artwork: detail.artwork || album.artwork,
              releaseDate: detail.releaseDate || album.releaseDate,
              totalTracks: Math.max(detail.totalTracks || 0, detail.tracks.length),
              trackKeys,
            });
          }
        }
      })
      .catch(() => {
        // Fallback gracefully to rated tracks
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setFetchingTracks(false);
        }
      });

    return () => controller.abort();
  }, [
    album.canonicalAlbumKey,
    album.spotifyAlbumId,
    album.artistId,
    album.artistName,
    album.artwork,
    album.releaseDate,
    spotifyStatus?.authenticated,
    registerTracks,
    registerRankingAlbumMetadata,
    user,
  ]);

  const showcaseAlbum = useMemo(
    () =>
      buildShowcaseAlbumFromSources({
        computedAlbum: album,
        fullAlbumTracks: fetchedTracks,
        ratingsByKey: songRatingsMap,
      }),
    [album, fetchedTracks, songRatingsMap]
  );

  const fetchedByCanonicalKey = useMemo(() => {
    const map = new Map<string, Track>();
    if (!fetchedTracks) return map;
    for (const tr of fetchedTracks) {
      const k = resolveCanonicalTrackIdentity(tr).canonicalTrackKey;
      if (!map.has(k)) map.set(k, tr);
    }
    return map;
  }, [fetchedTracks]);

  const playableTracks = useMemo(
    () =>
      showcaseAlbum.tracks.map((item) =>
        buildPlayableTrackFromSources(
          item,
          album,
          fetchedByCanonicalKey.get(item.canonicalTrackKey),
          songRatingsMap[item.canonicalTrackKey],
          getTrackById
        )
      ),
    [showcaseAlbum.tracks, album, fetchedByCanonicalKey, songRatingsMap, getTrackById]
  );

  const albumContext = useMemo(
    () => ({
      albumId: album.navigableAlbumId || album.canonicalAlbumKey,
      spotifyAlbumId: album.spotifyAlbumId || undefined,
      title: album.title,
      artistId: album.artistId || undefined,
      artistName: album.artistName,
      artwork: album.artwork,
      releaseDate: album.releaseDate || undefined,
      totalTracks:
        album.totalTracks ?? (playableTracks.length > 0 ? playableTracks.length : undefined),
      trackKeys: showcaseAlbum.tracks.map((tr) => tr.canonicalTrackKey),
    }),
    [album, playableTracks.length, showcaseAlbum.tracks]
  );

  const colorSpec = useMemo(
    () =>
      album.averageScore !== null
        ? getRatingColorSpec(album.averageScore)
        : null,
    [album.averageScore]
  );

  const totalTracksCount = album.totalTracks ?? Math.max(album.ratedTracksCount, playableTracks.length);
  const completionPct =
    totalTracksCount > 0
      ? Math.min(100, Math.round((album.ratedTracksCount / totalTracksCount) * 100))
      : 0;
  const catLabel = album.category
    ? getRatingCategoryLabel(album.category, language)
    : '';
  const statusLabel =
    album.status === 'completed'
      ? t('rankings.statusCompleted')
      : album.status === 'provisional'
        ? t('rankings.statusProvisional')
        : t('rankings.statusBelowThreshold');

  const isMultiDisc = useMemo(() => {
    const discs = new Set(showcaseAlbum.tracks.map((tr) => tr.discNumber || 1));
    return discs.size > 1;
  }, [showcaseAlbum.tracks]);

  const discGroups = useMemo(() => {
    const map = new Map<
      number,
      { disc: number; items: { item: ShowcaseTrackItem; flatIdx: number }[] }
    >();
    showcaseAlbum.tracks.forEach((item, flatIdx) => {
      const disc = item.discNumber || 1;
      const grp = map.get(disc) || { disc, items: [] };
      grp.items.push({ item, flatIdx });
      map.set(disc, grp);
    });
    return Array.from(map.values()).sort((a, b) => a.disc - b.disc);
  }, [showcaseAlbum.tracks]);

  const useTwoColDesktop = !isMultiDisc && showcaseAlbum.tracks.length >= 6;
  const splitIdx = Math.ceil(showcaseAlbum.tracks.length / 2);
  const leftColumnItems = useMemo(
    () =>
      useTwoColDesktop
        ? showcaseAlbum.tracks.slice(0, splitIdx).map((item, i) => ({
            item,
            flatIdx: i,
          }))
        : [],
    [useTwoColDesktop, showcaseAlbum.tracks, splitIdx]
  );
  const rightColumnItems = useMemo(
    () =>
      useTwoColDesktop
        ? showcaseAlbum.tracks.slice(splitIdx).map((item, i) => ({
            item,
            flatIdx: splitIdx + i,
          }))
        : [],
    [useTwoColDesktop, showcaseAlbum.tracks, splitIdx]
  );

  const isAlbumCurrentlyPlaying = useMemo(
    () =>
      isPlaying &&
      Boolean(
        currentTrack &&
          playableTracks.some((tr) => tr.id === currentTrack.id)
      ),
    [isPlaying, currentTrack, playableTracks]
  );

  const renderTrackRow = (item: ShowcaseTrackItem, flatIdx: number) => {
    const track = playableTracks[flatIdx];
    const isActive =
      currentTrack?.id === track.id ||
      (Boolean(track.spotifyId) && currentTrack?.spotifyId === track.spotifyId);
    const previewKey = buildQuickPreviewKey(
      track,
      `rankings-album-detail:${album.canonicalAlbumKey}:${flatIdx}`
    );
    const rowPreviewOpen = isRowExpanded(previewKey);

    return (
      <div
        key={`${item.canonicalTrackKey}-${flatIdx}`}
        data-testid={`rankings-detail-track-${item.trackNumber}`}
        className="border-b border-white/[0.06] last:border-b-0"
      >
        <div
          onClick={() => {
            if (isActive) {
              togglePlay();
            } else {
              playTrackList(playableTracks, flatIdx);
            }
          }}
          className={`group flex items-center justify-between gap-2.5 px-2.5 sm:px-3 py-2 rounded-xl cursor-pointer transition-colors ${
            rowPreviewOpen
              ? 'bg-white/[0.11]'
              : isActive
                ? 'bg-white/[0.13]'
                : 'hover:bg-white/[0.06]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-6 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
              {isActive && isPlaying ? (
                <Pause className="w-3.5 h-3.5 text-white mx-auto" />
              ) : (
                <>
                  <span className="group-hover:hidden">
                    {item.trackNumber || flatIdx + 1}
                  </span>
                  <Play className="w-3.5 h-3.5 text-white fill-white mx-auto hidden group-hover:block" />
                </>
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p
                className={`text-xs sm:text-sm font-medium truncate ${
                  item.rated ? 'text-white' : 'text-zinc-400'
                }`}
              >
                {item.title}
              </p>
              {item.artistName &&
                item.artistName.toLowerCase() !== album.artistName.toLowerCase() && (
                  <p className="text-[11px] text-zinc-500 truncate">
                    {item.artistName}
                  </p>
                )}
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <QuickPreviewButton
              previewKey={previewKey}
              track={track}
              size="xs"
            />

            {item.rated && item.score !== null ? (
              <CompactScorePill
                score={item.score}
                size="sm"
                onClick={() => openRatingModal(track, { albumContext })}
                title={t('rankings.editRating')}
              />
            ) : (
              <button
                type="button"
                onClick={() => openRatingModal(track, { albumContext })}
                title={t('rankings.rateSong')}
                className="min-h-[26px] px-2 py-0.5 rounded-md border border-dashed border-white/18 bg-white/[0.03] hover:bg-white/[0.1] text-[10px] font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1 transition-colors shrink-0"
              >
                <Star className="w-2.5 h-2.5" />
                <span className="hidden sm:inline">{t('rankings.unratedBadge')}</span>
                <span className="sm:hidden">—</span>
              </button>
            )}

            {item.durationSec > 0 && (
              <span className="hidden xl:inline-block text-[11px] font-mono-tabular text-zinc-500 w-9 text-right">
                {formatTime(item.durationSec)}
              </span>
            )}

            <SongRowContextMenu
              track={track}
              onPlay={() => playTrackList(playableTracks, flatIdx)}
            />
          </div>
        </div>

        {rowPreviewOpen && (
          <div className="px-2.5 pb-2.5">
            <QuickPreviewPanel previewKey={previewKey} track={track} />
          </div>
        )}
      </div>
    );
  };

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      data-testid={`rankings-album-detail-${album.canonicalAlbumKey}`}
      className="relative rounded-3xl bg-[rgba(12,11,22,0.42)] backdrop-blur-2xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_28px_72px_-16px_rgba(0,0,0,0.62)]"
      style={{
        backgroundImage: colorSpec
          ? `radial-gradient(circle at 86% 8%, ${colorSpec.softBgRgba} 0%, rgba(255,255,255,0.025) 42%, transparent 74%)`
          : undefined,
      }}
    >
      {/* Section 1: Action Bar + Hero Header + Rating Scale */}
      <div className="p-3.5 sm:p-7 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onBack}
            data-testid="rankings-detail-back-btn"
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('rankings.backToRankings')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {rankingsSaveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-medium text-zinc-300">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{t('rankings.statusSaving')}</span>
              </span>
            )}
            {rankingsSaveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-[11px] font-medium text-emerald-300">
                <Check className="w-3 h-3" />
                <span>{t('rankings.statusSaved')}</span>
              </span>
            )}
            {rankingsSaveStatus === 'error' && (
              <button
                type="button"
                onClick={() => void retryLastRankingsMutation()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/14 hover:bg-rose-500/22 border border-rose-400/30 text-[11px] font-medium text-rose-200 transition-colors"
              >
                <AlertTriangle className="w-3 h-3 text-rose-300" />
                <span>
                  {t('rankings.statusSaveFailed')} — {t('common.retry')}
                </span>
              </button>
            )}
            {playableTracks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (isAlbumCurrentlyPlaying) togglePlay();
                  else playTrackList(playableTracks, 0);
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
              >
                {isAlbumCurrentlyPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>
                  {isAlbumCurrentlyPlaying ? t('common.pause') : t('common.play')}
                </span>
              </button>
            )}

            {album.isEligibleForRankings && (
              <button
                type="button"
                data-testid="rankings-detail-play-animation"
                onClick={() =>
                  openShowcase(album, {
                    fullTracks: fetchedTracks,
                  })
                }
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('rankings.playAnimation')}</span>
              </button>
            )}

            {album.isEligibleForRankings && (
              <button
                type="button"
                onClick={() =>
                  openRankingsShare({
                    template: 'album',
                    album,
                    showcaseTracks: showcaseAlbum.tracks,
                  })
                }
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t('rankings.shareBtn')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Hero Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          {/* Left: Artwork + Title/Artist/Progress */}
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-3.5 sm:gap-5 min-w-0 flex-1 text-center sm:text-left">
            <div className="relative w-28 h-28 sm:w-44 sm:h-44 rounded-2xl overflow-hidden bg-zinc-900 ring-1 ring-white/18 shadow-2xl shrink-0">
              <ArtworkImage
                src={album.artwork}
                alt={album.title}
                className="w-full h-full object-cover"
              />
              {typeof rankIndex === 'number' && rankIndex > 0 && (
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/80 backdrop-blur-md border border-white/15 text-[11px] sm:text-xs font-mono-tabular font-bold text-white">
                  #{rankIndex}
                </span>
              )}
            </div>

            <div className="min-w-0 w-full space-y-2 flex-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border ${
                    album.status === 'completed'
                      ? 'bg-emerald-500/14 border-emerald-400/35 text-emerald-300'
                      : album.status === 'provisional'
                        ? 'bg-cyan-500/14 border-cyan-400/35 text-cyan-200'
                        : 'bg-amber-500/14 border-amber-400/35 text-amber-200'
                  }`}
                >
                  {statusLabel}
                </span>
                {album.editionLabel && (
                  <span className="px-2 py-0.5 rounded-lg bg-white/[0.07] border border-white/12 text-[11px] text-zinc-200">
                    {album.editionLabel}
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-display text-xl sm:text-3xl font-bold text-white tracking-tight leading-tight break-words">
                  {album.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-xs sm:text-sm text-zinc-300">
                  <button
                    type="button"
                    onClick={() =>
                      onInspectArtist({
                        artistId: album.artistId || undefined,
                        artistName: album.artistName,
                        canonicalArtistKey: album.canonicalArtistKey,
                        artworkHint: album.artwork,
                      })
                    }
                    className="font-semibold text-white hover:underline underline-offset-2"
                  >
                    {album.artistName}
                  </button>
                  {album.releaseYear && (
                    <>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="font-mono-tabular text-zinc-400">
                        {album.releaseYear}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 max-w-sm mx-auto sm:mx-0">
                <div className="flex items-center justify-between text-xs font-mono-tabular">
                  <span className="text-zinc-300">
                    {t('rankings.tracksRatedProgress', {
                      rated: album.ratedTracksCount,
                      total: totalTracksCount,
                    })}
                  </span>
                  <span className="text-zinc-400">{completionPct}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${completionPct}%`,
                      backgroundColor: colorSpec?.hex || '#ffffff',
                    }}
                  />
                </div>
                {album.status === 'below_threshold' &&
                  album.remainingToEligibility > 0 && (
                    <p className="text-[11px] text-amber-300">
                      {t('rankings.needMoreForRanking', {
                        count: album.remainingToEligibility,
                      })}
                    </p>
                  )}
              </div>
            </div>
          </div>

          {/* Right: Circular Overall Score + Category */}
          <div className="flex flex-col items-center gap-2 shrink-0 self-center">
            <CircularAlbumScore
              score={album.averageScore}
              formattedScore={album.formattedAverage}
              size="lg"
              responsiveMobileCompact
              animateOnMount
              animationDurationMs={1200}
              replayKey={album.canonicalAlbumKey}
              reducedMotion={Boolean(settings.reducedMotion)}
            />
            {catLabel && colorSpec && (
              <span
                className="px-3 py-1 rounded-xl text-xs font-extrabold tracking-wide"
                style={{
                  backgroundColor: colorSpec.hex,
                  color: colorSpec.solidTextHex,
                  boxShadow: colorSpec.isPerfect
                    ? `0 0 14px ${colorSpec.strongGlowRgba}`
                    : undefined,
                }}
              >
                {catLabel}
              </span>
            )}
          </div>
        </div>

        {/* 0–10 Color Scale Reference Bar */}
        <div className="pt-5 border-t border-white/[0.09] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-zinc-400">
            <span className="uppercase tracking-[0.14em] font-semibold">
              {t('rankings.ratingScaleTitle')}
            </span>
            <span>{t('rankings.autoScoreRule')}</span>
          </div>
          <RatingScaleBar score={album.averageScore} />
        </div>
      </div>

      {/* Section 2: Complete Canonical Tracklist */}
      <div className="px-3.5 sm:px-7 py-5 sm:py-6 border-t border-white/[0.09] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base sm:text-lg font-semibold text-white">
              {t('rankings.albumDetailTracklistTitle')}
            </h3>
            <p className="text-xs text-zinc-300/80">
              {t('rankings.albumDetailTracklistHint')}
            </p>
          </div>
          {fetchingTracks && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('rankings.showcaseFetchingTracks')}</span>
            </span>
          )}
        </div>

        {showcaseAlbum.tracks.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-300">
            {t('album.empty')}
          </p>
        ) : useTwoColDesktop ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-0">
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] overflow-hidden">
              {leftColumnItems.map(({ item, flatIdx }) =>
                renderTrackRow(item, flatIdx)
              )}
            </div>
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] overflow-hidden mt-3 lg:mt-0">
              {rightColumnItems.map(({ item, flatIdx }) =>
                renderTrackRow(item, flatIdx)
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {discGroups.map((grp) => (
              <div key={grp.disc} className="space-y-2">
                {isMultiDisc && (
                  <div className="px-2 text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                    <Disc3 className="w-3.5 h-3.5" />
                    <span>{t('album.disc', { n: grp.disc })}</span>
                  </div>
                )}
                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] overflow-hidden">
                  {grp.items.map(({ item, flatIdx }) =>
                    renderTrackRow(item, flatIdx)
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: Personal Album Review & Notes (Integrated into same continuous glass surface) */}
      {user && (
        <div
          data-testid="rankings-album-review-section"
          className="border-t border-white/[0.09]"
        >
          <button
            type="button"
            onClick={() => setReviewOpen((v) => !v)}
            aria-expanded={reviewOpen}
            className={`w-full px-3.5 sm:px-7 py-4 flex items-center justify-between gap-3 text-left text-xs sm:text-sm font-semibold text-zinc-100 hover:bg-white/[0.035] transition-colors ${
              reviewOpen ? '' : 'rounded-b-3xl'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <MessageSquareText className="w-4 h-4 text-zinc-300/80 shrink-0" />
              <span className="truncate">{t('rankings.reviewsSectionTitle')}</span>
              {existingReview && (
                <span className="text-[11px] font-normal text-emerald-300 shrink-0">
                  · {t('rankings.reviewSavedLabel')}
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
                reviewOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {reviewOpen && (
            <div
              data-testid="rankings-album-review-panel"
              className="px-3.5 sm:px-7 pb-5 sm:pb-6 pt-3 border-t border-white/[0.07] space-y-3"
            >
              <p className="text-[11px] text-zinc-300/80">
                {t('rankings.reviewAlbumDisclaimer')}
              </p>
              <input
                type="text"
                value={shortReview}
                maxLength={240}
                onChange={(e) => setShortReview(e.target.value)}
                placeholder={t('rankings.reviewShortPlaceholder')}
                aria-label={t('rankings.reviewShortLabel')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.045] border border-white/[0.12] text-xs sm:text-sm text-white placeholder:text-zinc-400/75 focus:outline-none focus:border-white/30 transition-colors"
              />
              <input
                type="text"
                value={favoriteMoments}
                maxLength={400}
                onChange={(e) => setFavoriteMoments(e.target.value)}
                placeholder={t('rankings.reviewFavoriteMomentsPlaceholder')}
                aria-label={t('rankings.reviewFavoriteMomentsLabel')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.045] border border-white/[0.12] text-xs sm:text-sm text-white placeholder:text-zinc-400/75 focus:outline-none focus:border-white/30 transition-colors"
              />
              <textarea
                rows={3}
                value={longNotes}
                maxLength={2000}
                onChange={(e) => setLongNotes(e.target.value)}
                placeholder={t('rankings.reviewLongNotesPlaceholder')}
                aria-label={t('rankings.reviewLongNotesLabel')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.045] border border-white/[0.12] text-xs sm:text-sm text-white placeholder:text-zinc-400/75 focus:outline-none focus:border-white/30 transition-colors resize-y min-h-[84px]"
              />
              {reviewError && (
                <p className="text-xs text-rose-300 bg-rose-500/12 border border-rose-400/25 rounded-xl px-3 py-2">
                  {reviewError}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {existingReview ? (
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={async () => {
                      setReviewBusy(true);
                      setReviewError(null);
                      const res = await deleteRankingReview(
                        'album',
                        album.canonicalAlbumKey
                      );
                      setReviewBusy(false);
                      if (res.ok) {
                        setShortReview('');
                        setFavoriteMoments('');
                        setLongNotes('');
                        setReviewNotice(null);
                      } else {
                        setReviewError(res.error || t('rankings.deleteError'));
                      }
                    }}
                    className="min-h-[38px] flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/25 text-xs font-medium text-rose-200 disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('rankings.reviewDelete')}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-emerald-300">
                    {reviewNotice || ''}
                  </span>
                )}

                <button
                  type="button"
                  disabled={
                    reviewBusy ||
                    (!shortReview.trim() &&
                      !longNotes.trim() &&
                      !favoriteMoments.trim())
                  }
                  onClick={async () => {
                    setReviewBusy(true);
                    setReviewNotice(null);
                    setReviewError(null);
                    const res = await saveRankingReview({
                      entityType: 'album',
                      canonicalEntityKey: album.canonicalAlbumKey,
                      title: album.title,
                      artistName: album.artistName,
                      artwork: album.artwork,
                      shortReview:
                        shortReview.trim() ||
                        longNotes.trim().slice(0, 120) ||
                        favoriteMoments.trim().slice(0, 120),
                      longNotes: longNotes.trim(),
                      favoriteMoments: favoriteMoments.trim(),
                    });
                    setReviewBusy(false);
                    if (res.ok) {
                      setReviewNotice(t('rankings.reviewSavedLabel'));
                    } else {
                      setReviewError(res.error || t('rankings.saveError'));
                    }
                  }}
                  className="min-h-[38px] ml-auto px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold disabled:opacity-45 transition-colors"
                >
                  {reviewBusy ? t('rankings.statusSaving') : t('rankings.reviewSave')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
