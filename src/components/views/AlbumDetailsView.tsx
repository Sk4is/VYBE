import {
  AlertTriangle,
  Award,
  Bookmark,
  ChevronDown,
  Disc3,
  Heart,
  ListPlus,
  Loader2,
  MessageSquareText,
  Pause,
  Play,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useQuickPreview } from '../../context/QuickPreviewContext';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { formatTime, formatTotalDuration } from '../../services/musicProvider';
import {
  fetchSpotifyAlbum,
  setSpotifyAlbumSaved,
  SpotifyServiceError,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import { SpotifyAlbumDetailData, Track } from '../../types/music';
import { buildQuickPreviewKey } from '../../utils/quickPreviewLogic';
import {
  computeExactAlbumAverage,
  computeMinimumRatedTracks,
  getRatingCategoryForScore,
  getRatingCategoryLabel,
  resolveCanonicalAlbumKey,
  resolveCanonicalTrackIdentity,
} from '../../utils/rankingsLogic';
import { ArtworkImage } from '../ArtworkImage';
import {
  QuickPreviewButton,
  QuickPreviewPanel,
} from '../QuickPreviewControls';
import { RatingBadge } from '../RatingBadge';
import { SongRowContextMenu } from '../SongRowContextMenu';

export function AlbumDetailsView() {
  const {
    selectedAlbumId,
    currentAlbum,
    homeFeed,
    spotifyStatus,
    refreshSpotifyStatus,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlay,
    addTracksToQueue,
    isAlbumSaved,
    toggleSaveAlbum,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    settings,
    getTrackRating,
    getAlbumRatingSummary,
    registerRankingAlbumMetadata,
    openRatingModal,
    openShowcase,
    getRankingReview,
    saveRankingReview,
    deleteRankingReview,
    user,
  } = useVybe();
  const { isRowExpanded } = useQuickPreview();
  const { t, language } = useTranslation();

  const targetAlbumId =
    selectedAlbumId ||
    currentAlbum?.id ||
    homeFeed?.savedAlbums[0]?.id ||
    homeFeed?.newReleases[0]?.id ||
    '';

  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  const [loading, setLoading] = useState(
    Boolean(spAuthenticated && targetAlbumId.startsWith('sp-alb-'))
  );
  const [error, setError] = useState<{
    message: string;
    needsReconnect: boolean;
  } | null>(null);
  const [album, setAlbum] = useState<SpotifyAlbumDetailData | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [albumReviewOpen, setAlbumReviewOpen] = useState(false);
  const [albumShortReview, setAlbumShortReview] = useState('');
  const [albumFavoriteMoments, setAlbumFavoriteMoments] = useState('');
  const [albumLongNotes, setAlbumLongNotes] = useState('');
  const [albumReviewBusy, setAlbumReviewBusy] = useState(false);
  const [albumReviewNotice, setAlbumReviewNotice] = useState<string | null>(null);

  const translateAlbumType = (rawType?: string) => {
    const normalized = (rawType || '').toLowerCase();
    if (normalized === 'single') return t('common.single');
    if (normalized === 'ep') return t('common.ep');
    if (normalized === 'compilation') return t('common.compilation');
    return t('common.album');
  };

  useEffect(() => {
    if (
      !spAuthenticated ||
      !targetAlbumId ||
      !targetAlbumId.startsWith('sp-alb-')
    ) {
      setLoading(false);
      setError(null);
      setAlbum(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setSaveNotice(null);

    fetchSpotifyAlbum(targetAlbumId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.tracks.length > 0) {
          registerTracks(data.tracks);
        }
        setAlbum(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof SpotifyServiceError) {
          if (err.code === 'SPOTIFY_UNAUTHENTICATED') {
            void refreshSpotifyStatus();
          }
          setError({
            message: err.message,
            needsReconnect:
              err.needsScopeReconnect ||
              err.code === 'SPOTIFY_UNAUTHENTICATED',
          });
        } else {
          setError({
            message: err instanceof Error ? err.message : t('album.error'),
            needsReconnect: false,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    spAuthenticated,
    targetAlbumId,
    registerTracks,
    refreshSpotifyStatus,
    retryCounter,
    t,
  ]);

  const albumTrackKeys = useMemo(() => {
    if (!album) return [];
    const seen = new Set<string>();
    const keys: string[] = [];
    for (const tr of album.tracks) {
      const k = resolveCanonicalTrackIdentity(tr).canonicalTrackKey;
      if (seen.has(k)) continue;
      seen.add(k);
      keys.push(k);
    }
    return keys;
  }, [album]);

  const albumRankingContext = useMemo(() => {
    if (!album) return undefined;
    return {
      albumId: album.id,
      spotifyAlbumId: album.spotifyId,
      title: album.title,
      artistId: album.artists[0]?.id || '',
      artistName: album.artistName,
      artwork: album.artwork,
      releaseDate: album.releaseDate,
      totalTracks: Math.max(album.totalTracks || 0, album.tracks.length),
      trackKeys: albumTrackKeys,
    };
  }, [album, albumTrackKeys]);

  // Sync canonical album edition metadata to backend for accurate 50% threshold tracking
  useEffect(() => {
    if (!user || !album || !albumRankingContext) return;
    if (albumRankingContext.totalTracks <= 0) return;
    void registerRankingAlbumMetadata({
      albumId: album.id,
      spotifyAlbumId: album.spotifyId,
      title: album.title,
      artistId: album.artists[0]?.id || '',
      artistName: album.artistName,
      artwork: album.artwork,
      releaseDate: album.releaseDate,
      totalTracks: albumRankingContext.totalTracks,
      trackKeys: albumRankingContext.trackKeys,
    });
  }, [user, album, albumRankingContext, registerRankingAlbumMetadata]);

  const liveAlbumRatingSummary = useMemo(() => {
    if (!album) return null;
    const totalTracks = Math.max(album.totalTracks || 0, album.tracks.length);
    const minimumRatedTracks = computeMinimumRatedTracks(totalTracks);
    const seenKeys = new Set<string>();
    let sumTenths = 0;
    let ratedCount = 0;
    let nextUnrated: Track | null = null;

    for (const tr of album.tracks) {
      const { canonicalTrackKey } = resolveCanonicalTrackIdentity(tr);
      if (seenKeys.has(canonicalTrackKey)) continue;
      seenKeys.add(canonicalTrackKey);
      const existing = getTrackRating(tr);
      if (existing) {
        sumTenths += existing.ratingTenths;
        ratedCount += 1;
      } else if (!nextUnrated) {
        nextUnrated = tr;
      }
    }

    const { averageScore, formatted } = computeExactAlbumAverage(
      sumTenths,
      ratedCount
    );
    const category =
      averageScore !== null ? getRatingCategoryForScore(averageScore) : null;
    const status =
      totalTracks > 0 && ratedCount >= totalTracks
        ? 'completed'
        : totalTracks > 0 && ratedCount >= minimumRatedTracks
          ? 'provisional'
          : 'below_threshold';
    const remainingToEligibility = Math.max(0, minimumRatedTracks - ratedCount);
    const completionPct =
      totalTracks > 0 ? Math.min(100, Math.round((ratedCount / totalTracks) * 100)) : 0;

    return {
      totalTracks,
      minimumRatedTracks,
      ratedCount,
      averageScore,
      formattedAverage: formatted,
      category,
      status,
      remainingToEligibility,
      completionPct,
      nextUnrated,
    };
  }, [album, getTrackRating]);

  const canonicalAlbumKey = useMemo(() => {
    if (!album) return null;
    return resolveCanonicalAlbumKey({
      albumId: album.id,
      spotifyAlbumId: album.spotifyId,
      albumTitle: album.title,
      artistName: album.artistName,
    }).canonicalAlbumKey;
  }, [album]);

  const existingAlbumReview = useMemo(
    () => (canonicalAlbumKey ? getRankingReview('album', canonicalAlbumKey) : null),
    [canonicalAlbumKey, getRankingReview]
  );

  useEffect(() => {
    setAlbumShortReview(existingAlbumReview?.shortReview || '');
    setAlbumFavoriteMoments(existingAlbumReview?.favoriteMoments || '');
    setAlbumLongNotes(existingAlbumReview?.longNotes || '');
    setAlbumReviewNotice(null);
  }, [
    canonicalAlbumKey,
    existingAlbumReview?.shortReview,
    existingAlbumReview?.favoriteMoments,
    existingAlbumReview?.longNotes,
  ]);

  const computedAlbumForShowcase = useMemo(
    () => (album ? getAlbumRatingSummary(album.id) : null),
    [album, getAlbumRatingSummary]
  );

  const saved = album
    ? (album.isSaved ?? isAlbumSaved(album.id))
    : isAlbumSaved(targetAlbumId);

  const discGroups = useMemo(() => {
    if (!album) return [];
    const map = new Map<
      number,
      { disc: number; items: { track: Track; flatIdx: number }[] }
    >();
    album.tracks.forEach((track, flatIdx) => {
      const disc = track.discNumber || 1;
      const group = map.get(disc) || { disc, items: [] };
      group.items.push({ track, flatIdx });
      map.set(disc, group);
    });
    return Array.from(map.values()).sort((a, b) => a.disc - b.disc);
  }, [album]);

  const handleConnectSpotify = async () => {
    await startSpotifyAuthPopup();
    await refreshSpotifyStatus();
  };

  const handleToggleSaveAlbum = async () => {
    if (!album || saveBusy) return;
    const nextSaved = !saved;

    if (!album.saveSupported) {
      toggleSaveAlbum(album.id);
      setSaveNotice(t('album.pinnedLocally'));
      return;
    }

    setSaveBusy(true);
    setSaveNotice(null);
    try {
      const res = await setSpotifyAlbumSaved(album.id, nextSaved);
      setAlbum((prev) => (prev ? { ...prev, isSaved: res.isSaved } : prev));
      if (isAlbumSaved(album.id) !== res.isSaved) {
        toggleSaveAlbum(album.id);
      }
    } catch (err) {
      if (err instanceof SpotifyServiceError && err.needsScopeReconnect) {
        setSaveNotice(t('album.reconnectToSave'));
      } else {
        setSaveNotice(t('album.saveStatusError'));
      }
    } finally {
      setSaveBusy(false);
    }
  };

  const handleAddAllToQueue = async () => {
    if (!album) return;
    const res = await addTracksToQueue(album.tracks);
    if (res.ok) {
      setSaveNotice(res.message || t('album.addedAllQueue'));
    } else if (res.message) {
      setSaveNotice(res.message);
    }
  };

  const renderArtists = (
    list: { id: string; spotifyId: string; name: string }[]
  ) => (
    <span>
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

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(5.5rem,calc(env(safe-area-inset-top,0px)+5.25rem))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(7.25rem,calc(env(safe-area-inset-bottom,0px)+6.75rem))] sm:pb-[max(10.5rem,calc(env(safe-area-inset-bottom,0px)+10rem))]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6">

        {!spAuthenticated ? (
          <div className="py-14 flex flex-col items-center text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-emerald-500/15 border border-emerald-400/25">
              <Sparkles className="w-6 h-6 text-emerald-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold text-white">
                {t('album.connectTitle')}
              </h2>
              <p className="text-sm text-zinc-300 max-w-md">
                {t('album.connectBody')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleConnectSpotify()}
              className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition-colors"
            >
              {t('nav.connectSpotify')}
            </button>
          </div>
        ) : !targetAlbumId || !targetAlbumId.startsWith('sp-alb-') ? (
          <div className="py-14 flex flex-col items-center text-center space-y-3 text-zinc-300">
            <Disc3 className="w-8 h-8 text-zinc-400" />
            <p className="text-sm">{t('album.selectPrompt')}</p>
            <button
              type="button"
              onClick={() => navigateTo('search')}
              className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white transition-colors"
            >
              {t('album.exploreAlbums')}
            </button>
          </div>
        ) : loading ? (
          <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">{t('album.loading')}</p>
          </div>
        ) : error || !album ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm max-w-md">
              {error?.message || t('album.error')}
            </p>
            <div className="flex items-center gap-2">
              {error?.needsReconnect && (
                <button
                  type="button"
                  onClick={() => void handleConnectSpotify()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  {t('home.reconnectSpotify')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setRetryCounter((c) => c + 1)}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium text-white"
              >
                {t('common.retry')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Album Header */}
            <div className="flex flex-col md:flex-row gap-5 sm:gap-7 items-start md:items-end">
              <div
                className="w-36 h-36 sm:w-56 sm:h-56 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 bg-zinc-900"
                style={{
                  boxShadow:
                    '0 24px 60px -12px rgba(0,0,0,0.75), 0 0 50px -12px rgba(var(--vybe-glow), 0.35)',
                }}
              >
                <ArtworkImage
                  src={album.artwork}
                  alt={album.title}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0 w-full">
                <p className="text-xs font-medium text-zinc-400">
                  {translateAlbumType(album.albumType)}
                </p>
                <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                  {album.title}
                </h1>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
                  <span className="font-semibold text-white">
                    {album.artists.length > 0
                      ? renderArtists(album.artists)
                      : album.artistName}
                  </span>
                  {album.releaseDate && (
                    <>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="tabular-nums text-zinc-400">
                        {album.releaseDate.slice(0, 4)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-zinc-500">
                    ·
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    {t('album.tracksCount', { count: album.tracks.length })},{' '}
                    {formatTotalDuration(album.totalDurationSec)}
                  </span>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={album.tracks.length === 0}
                    onClick={() => playTrackList(album.tracks, 0, false)}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-[transform,background-color,color,box-shadow] duration-300 active:scale-95 whitespace-nowrap disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--music-accent)',
                      color: 'var(--music-accent-contrast)',
                      boxShadow:
                        '0 8px 24px -4px rgba(var(--music-accent-rgb), 0.42)',
                    }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{t('album.playAlbum')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={album.tracks.length === 0}
                    onClick={() => playTrackList(album.tracks, 0, true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-zinc-100 vybe-glass-subtle hover:bg-white/15 transition-colors whitespace-nowrap disabled:opacity-40"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>{t('common.shuffle')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleSaveAlbum()}
                    disabled={saveBusy}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
                      saved
                        ? 'bg-white/20 text-white'
                        : 'vybe-glass-subtle text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    <Bookmark
                      className={`w-4 h-4 ${saved ? 'fill-white' : ''}`}
                    />
                    <span>
                      {saved
                        ? t('album.savedInLibrary')
                        : t('common.saveAlbum')}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={album.tracks.length === 0}
                    onClick={handleAddAllToQueue}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors whitespace-nowrap disabled:opacity-40"
                  >
                    <ListPlus className="w-4 h-4" />
                    <span>{t('album.queueButton')}</span>
                  </button>
                </div>

                {saveNotice && (
                  <p className="mt-2 text-xs text-zinc-300">{saveNotice}</p>
                )}
              </div>
            </div>

            {/* Automatic Album Ranking Summary (Strictly derived from song ratings) */}
            {liveAlbumRatingSummary && (
              <div
                data-testid="album-ranking-summary"
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="shrink-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                      {t('rankings.albumAvgLabel')}
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span
                        className="font-display font-mono-tabular text-2xl sm:text-3xl font-semibold"
                        style={{
                          color:
                            liveAlbumRatingSummary.category?.accentHex ||
                            '#a1a1aa',
                        }}
                      >
                        {liveAlbumRatingSummary.formattedAverage ?? '—'}
                      </span>
                      <span className="text-xs font-mono-tabular text-zinc-500">
                        / 10
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {liveAlbumRatingSummary.category && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${liveAlbumRatingSummary.category.badgeBgClass} ${liveAlbumRatingSummary.category.badgeBorderClass} ${liveAlbumRatingSummary.category.badgeTextClass}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${liveAlbumRatingSummary.category.dotClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            {getRatingCategoryLabel(
                              liveAlbumRatingSummary.category,
                              language
                            )}
                          </span>
                        </span>
                      )}

                      <span className="text-xs font-mono-tabular text-zinc-300">
                        {t('rankings.tracksRatedProgress', {
                          rated: liveAlbumRatingSummary.ratedCount,
                          total: liveAlbumRatingSummary.totalTracks,
                        })}
                      </span>

                      <span
                        className={`text-[11px] font-medium ${
                          liveAlbumRatingSummary.status === 'completed'
                            ? 'text-emerald-300'
                            : liveAlbumRatingSummary.status === 'provisional'
                              ? 'text-sky-300'
                              : 'text-zinc-400'
                        }`}
                      >
                        ·{' '}
                        {liveAlbumRatingSummary.status === 'completed'
                          ? t('rankings.statusCompleted')
                          : liveAlbumRatingSummary.status === 'provisional'
                            ? t('rankings.statusProvisional')
                            : t('rankings.statusBelowThreshold')}
                      </span>
                    </div>

                    <div className="w-full max-w-xs h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ${
                          liveAlbumRatingSummary.category?.barClass ||
                          'bg-white/40'
                        }`}
                        style={{
                          width: `${liveAlbumRatingSummary.completionPct}%`,
                        }}
                      />
                    </div>

                    <p className="text-[11px] text-zinc-400">
                      {liveAlbumRatingSummary.status === 'below_threshold' &&
                      liveAlbumRatingSummary.remainingToEligibility > 0
                        ? t('rankings.needMoreForRanking', {
                            count: liveAlbumRatingSummary.remainingToEligibility,
                          })
                        : t('rankings.autoScoreRule')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {computedAlbumForShowcase?.isEligibleForRankings && (
                    <button
                      type="button"
                      data-testid="album-play-showcase-btn"
                      onClick={() =>
                        openShowcase(computedAlbumForShowcase, {
                          fullTracks: album.tracks,
                        })
                      }
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>{t('rankings.playAnimation')}</span>
                    </button>
                  )}

                  {liveAlbumRatingSummary.nextUnrated ? (
                    <button
                      type="button"
                      data-testid="album-continue-rating-btn"
                      onClick={() =>
                        openRatingModal(liveAlbumRatingSummary.nextUnrated!, {
                          albumContext: albumRankingContext,
                        })
                      }
                      className="min-h-[42px] px-4 py-2 rounded-xl vybe-glass-subtle hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Award className="w-4 h-4 vybe-adaptive-text shrink-0" />
                      <span>{t('rankings.continueRating')}</span>
                    </button>
                  ) : (
                    <span className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-xs font-medium text-emerald-300 inline-flex items-center gap-1.5 whitespace-nowrap">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('rankings.allTracksRated')}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Personal Album Review & Notes (Written Opinions Only — Never Alters Numeric Average) */}
            {user && canonicalAlbumKey && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAlbumReviewOpen((v) => !v)}
                  aria-expanded={albumReviewOpen}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-zinc-200 hover:bg-white/[0.04] transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <MessageSquareText className="w-4 h-4 text-zinc-400" />
                    <span>{t('rankings.reviewsSectionTitle')}</span>
                    {existingAlbumReview && (
                      <span className="text-[11px] font-normal text-emerald-300">
                        · {t('rankings.reviewSavedLabel')}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 transition-transform ${
                      albumReviewOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {albumReviewOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-3">
                    <p className="text-[11px] text-zinc-400">
                      {t('rankings.reviewAlbumDisclaimer')}
                    </p>
                    <input
                      type="text"
                      value={albumShortReview}
                      maxLength={240}
                      onChange={(e) => setAlbumShortReview(e.target.value)}
                      placeholder={t('rankings.reviewShortPlaceholder')}
                      aria-label={t('rankings.reviewShortLabel')}
                      className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/12 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <input
                      type="text"
                      value={albumFavoriteMoments}
                      maxLength={400}
                      onChange={(e) => setAlbumFavoriteMoments(e.target.value)}
                      placeholder={t('rankings.reviewFavoriteMomentsPlaceholder')}
                      aria-label={t('rankings.reviewFavoriteMomentsLabel')}
                      className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/12 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <textarea
                      rows={3}
                      value={albumLongNotes}
                      maxLength={2000}
                      onChange={(e) => setAlbumLongNotes(e.target.value)}
                      placeholder={t('rankings.reviewLongNotesPlaceholder')}
                      aria-label={t('rankings.reviewLongNotesLabel')}
                      className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/12 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {existingAlbumReview ? (
                        <button
                          type="button"
                          disabled={albumReviewBusy}
                          onClick={async () => {
                            setAlbumReviewBusy(true);
                            const res = await deleteRankingReview(
                              'album',
                              canonicalAlbumKey
                            );
                            setAlbumReviewBusy(false);
                            if (res.ok) {
                              setAlbumShortReview('');
                              setAlbumFavoriteMoments('');
                              setAlbumLongNotes('');
                              setAlbumReviewNotice(null);
                            }
                          }}
                          className="min-h-[36px] flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/25 text-xs font-medium text-rose-200 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t('rankings.reviewDelete')}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-emerald-300">
                          {albumReviewNotice || ''}
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={
                          albumReviewBusy ||
                          (!albumShortReview.trim() &&
                            !albumLongNotes.trim() &&
                            !albumFavoriteMoments.trim())
                        }
                        onClick={async () => {
                          setAlbumReviewBusy(true);
                          setAlbumReviewNotice(null);
                          const res = await saveRankingReview({
                            entityType: 'album',
                            canonicalEntityKey: canonicalAlbumKey,
                            title: album.title,
                            artistName: album.artistName,
                            artwork: album.artwork,
                            shortReview:
                              albumShortReview.trim() ||
                              albumLongNotes.trim().slice(0, 120) ||
                              albumFavoriteMoments.trim().slice(0, 120),
                            longNotes: albumLongNotes.trim(),
                            favoriteMoments: albumFavoriteMoments.trim(),
                          });
                          setAlbumReviewBusy(false);
                          if (res.ok) {
                            setAlbumReviewNotice(t('rankings.reviewSavedLabel'));
                          }
                        }}
                        className="min-h-[36px] ml-auto px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold disabled:opacity-45"
                      >
                        {t('rankings.reviewSave')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Complete Tracklist (with multi-disc support) */}
            <div className="mt-8 border-t border-white/10 pt-5 space-y-5">
              <div className="grid grid-cols-[24px_1fr_auto] sm:grid-cols-[32px_1fr_auto] gap-2.5 sm:gap-4 px-2 sm:px-3 pb-1 text-xs text-zinc-400 font-medium">
                <span className="text-center">#</span>
                <span>{t('album.colTitle')}</span>
                <span className="hidden sm:inline pr-2">{t('album.colDuration')}</span>
              </div>

              {album.tracks.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  {t('album.empty')}
                </div>
              ) : (
                discGroups.map((group) => (
                  <div key={group.disc} className="space-y-1">
                    {discGroups.length > 1 && (
                      <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                        <Disc3 className="w-3.5 h-3.5" />
                        <span>{t('album.disc', { n: group.disc })}</span>
                      </div>
                    )}

                    {group.items.map(({ track, flatIdx }) => {
                      const isActive = currentTrack?.id === track.id;
                      const liked = isFavoriteTrack(track.id);
                      const playable = track.isPlayable !== false;
                      const previewKey = buildQuickPreviewKey(
                        track,
                        `album-details:${album.id}:${flatIdx}`
                      );
                      const rowPreviewOpen = isRowExpanded(previewKey);

                      return (
                        <div key={`${track.id}-${flatIdx}`}>
                          <div
                            onClick={() => {
                              if (!playable) return;
                              if (isActive) {
                                togglePlay();
                              } else {
                                playTrackList(album.tracks, flatIdx);
                              }
                            }}
                            className={`group grid grid-cols-[24px_1fr_auto] sm:grid-cols-[32px_1fr_auto] items-center gap-2.5 sm:gap-4 px-2 sm:px-3 py-2.5 rounded-xl transition-colors touch-manipulation ${
                              playable
                                ? 'cursor-pointer'
                                : 'opacity-50 cursor-not-allowed'
                            } ${
                              rowPreviewOpen
                                ? 'bg-white/[0.1] border border-white/15'
                                : isActive
                                  ? 'border border-white/15'
                                  : 'border border-transparent hover:bg-white/[0.06]'
                            }`}
                            style={
                              isActive && !rowPreviewOpen
                                ? {
                                    backgroundColor: 'var(--music-accent-soft)',
                                    borderColor: 'var(--music-border)',
                                  }
                                : undefined
                            }
                          >
                            <div className="flex items-center justify-center text-xs font-mono-tabular text-zinc-400">
                              {isActive && isPlaying ? (
                                <Pause className="w-3.5 h-3.5 text-white fill-white" />
                              ) : isActive ? (
                                <Play className="w-3.5 h-3.5 text-white fill-white" />
                              ) : (
                                <>
                                  <span className="group-hover:hidden">
                                    {track.trackNumber || flatIdx + 1}
                                  </span>
                                  <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                                </>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p
                                  className={`text-sm font-medium truncate ${
                                    isActive ? 'text-white' : 'text-zinc-100'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                {track.explicit && (
                                  <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-semibold text-zinc-300 shrink-0">
                                    E
                                  </span>
                                )}
                                {!playable && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] text-zinc-400 shrink-0">
                                    {t('common.unplayable')}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-zinc-400 truncate">
                                {track.artists && track.artists.length > 0
                                  ? track.artists.map((a) => a.name).join(', ')
                                  : track.artistName}
                              </p>
                            </div>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <QuickPreviewButton
                                previewKey={previewKey}
                                track={track}
                              />

                              <RatingBadge
                                track={track}
                                showWhenUnrated
                                compact
                                albumContext={albumRankingContext}
                              />

                              <button
                                type="button"
                                onClick={() => toggleFavoriteTrack(track.id, track)}
                                aria-label={
                                  liked
                                    ? t('common.removeFavorite')
                                    : t('common.favorite')
                                }
                                className={`p-2 sm:p-1.5 rounded-lg transition-colors ${
                                  liked
                                    ? 'text-rose-400'
                                    : 'text-zinc-400 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`}
                                />
                              </button>

                              <SongRowContextMenu
                                track={track}
                                onPlay={() => {
                                  if (!playable) return;
                                  playTrackList(album.tracks, flatIdx);
                                }}
                              />

                              <span className="text-xs font-mono-tabular text-zinc-400 w-10 sm:w-11 text-right hidden sm:inline-block">
                                {formatTime(track.duration)}
                              </span>
                            </div>
                          </div>

                          <QuickPreviewPanel
                            previewKey={previewKey}
                            track={track}
                          />
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Label & Copyright Footer */}
            {(album.releaseDate ||
              album.label ||
              album.copyrights.length > 0) && (
              <div className="pt-4 border-t border-white/10 space-y-1 text-[11px] text-zinc-400">
                {album.releaseDate && (
                  <p>
                    {t('album.releasedDate', { date: album.releaseDate })}
                  </p>
                )}
                {album.label && <p>{album.label}</p>}
                {album.copyrights.map((copy, idx) => (
                  <p key={idx}>{copy}</p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}
