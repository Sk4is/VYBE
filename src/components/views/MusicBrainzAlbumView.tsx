import { AlertTriangle, ArrowLeft, ExternalLink, Loader2, Play } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { fetchReleaseTracks } from '../../services/metadataService';
import { formatTime } from '../../services/musicProvider';
import {
  matchYouTubeRecording,
  YouTubeServiceError,
} from '../../services/youtubeService';
import { MusicBrainzReleaseTrack } from '../../types/music';
import { ArtworkImage } from '../ArtworkImage';

function extractFeaturedForTrack(
  trackArtist: string,
  albumArtist: string,
  trackTitle: string
): string[] {
  const candidates: string[] = [];
  const featMatch = `${trackTitle} ${trackArtist}`.match(
    /(?:feat\.?|ft\.?|featuring)\s+([^)\]]+)/i
  );
  if (featMatch?.[1]) {
    for (const part of featMatch[1].split(/,|&|\band\b/i)) {
      const clean = part.trim();
      if (clean && clean.toLowerCase() !== albumArtist.toLowerCase()) {
        candidates.push(clean);
      }
    }
  }
  return Array.from(new Set(candidates));
}

export function MusicBrainzAlbumView() {
  const {
    selectedMbReleaseId,
    currentTrack,
    playTrack,
    navigateTo,
    settings,
  } = useVybe();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [matchingTrackId, setMatchingTrackId] = useState<string | null>(null);
  const [matchError, setMatchError] = useState<{
    message: string;
    searchUrl: string;
  } | null>(null);
  const [releaseData, setReleaseData] = useState<{
    releaseGroupId: string;
    title: string;
    artistName: string;
    primaryType: string;
    releaseDate: string;
    artwork: string | null;
    tracks: MusicBrainzReleaseTrack[];
  } | null>(null);

  useEffect(() => {
    if (!selectedMbReleaseId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setMatchError(null);

    fetchReleaseTracks(selectedMbReleaseId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setReleaseData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load verified tracklist from MusicBrainz.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [selectedMbReleaseId]);

  const handlePlayReleaseTrack = async (tr: MusicBrainzReleaseTrack) => {
    if (!releaseData) return;
    setMatchingTrackId(tr.id);
    setMatchError(null);

    const trackArtist = tr.artistName || releaseData.artistName;
    const featured = extractFeaturedForTrack(
      trackArtist,
      releaseData.artistName,
      tr.title
    );
    const fallbackSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${trackArtist} ${tr.title}`
    )}`;

    try {
      const matched = await matchYouTubeRecording(
        tr.title,
        trackArtist,
        tr.duration,
        undefined,
        {
          album: releaseData.title,
          featured,
        }
      );
      if (!matched) {
        setMatchError({
          message: `No embeddable YouTube playback found for "${tr.title}".`,
          searchUrl: fallbackSearchUrl,
        });
        return;
      }

      // Preserve MusicBrainz & Cover Art Archive official release artwork and metadata cleanly
      const enriched = {
        ...matched,
        title: tr.title,
        artistName: trackArtist,
        featuredArtists:
          featured.length > 0 ? featured : matched.featuredArtists,
        albumTitle: releaseData.title,
        releaseType: releaseData.primaryType,
        releaseDate: releaseData.releaseDate,
        officialArtwork: releaseData.artwork,
        artwork: releaseData.artwork || matched.artwork,
        musicBrainz: {
          recordingId: tr.recordingId,
          releaseGroupId: releaseData.releaseGroupId,
          confidence: 'high' as const,
        },
        metadataStatus: 'verified' as const,
      };

      playTrack(enriched.id, undefined, enriched);
    } catch (err) {
      if (err instanceof YouTubeServiceError) {
        setMatchError({
          message: err.message,
          searchUrl: err.externalSearchUrl || fallbackSearchUrl,
        });
      } else {
        setMatchError({
          message:
            err instanceof Error
              ? err.message
              : `Unable to match "${tr.title}" on YouTube.`,
          searchUrl: fallbackSearchUrl,
        });
      }
    } finally {
      setMatchingTrackId(null);
    }
  };

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-16 pb-28"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Carousel</span>
          </button>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Loading verified tracklist...</p>
          </div>
        ) : error || !releaseData ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm">{error || 'Release details unavailable.'}</p>
          </div>
        ) : (
          <div className="space-y-7">
            <div className="flex flex-col md:flex-row gap-7 items-start md:items-end border-b border-white/10 pb-6">
              <div
                className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20"
                style={{
                  boxShadow:
                    '0 24px 60px -12px rgba(0,0,0,0.75), 0 0 50px -12px rgba(var(--vybe-glow), 0.35)',
                }}
              >
                <ArtworkImage
                  src={releaseData.artwork || ''}
                  alt={`${releaseData.title} artwork`}
                  fallbackLabel={releaseData.title}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-zinc-400">
                  {releaseData.primaryType}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                  {releaseData.title}
                </h1>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('artist', { artistName: releaseData.artistName })
                    }
                    className="font-semibold text-white hover:underline underline-offset-4 text-left"
                  >
                    {releaseData.artistName}
                  </button>
                  {releaseData.releaseDate && (
                    <>
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                      <span className="tabular-nums text-zinc-400">
                        {releaseData.releaseDate}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-zinc-500">
                    ·
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    {releaseData.tracks.length} tracks
                  </span>
                </div>

                {releaseData.tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handlePlayReleaseTrack(releaseData.tracks[0])}
                    disabled={matchingTrackId !== null}
                    className="mt-5 flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95 disabled:opacity-50"
                    style={{
                      backgroundColor: 'rgb(var(--vybe-primary))',
                      boxShadow: '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                    }}
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Play Release</span>
                  </button>
                )}
              </div>
            </div>

            {matchError && (
              <div className="rounded-2xl p-3.5 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{matchError.message}</span>
                </div>
                <a
                  href={matchError.searchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium transition-colors shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Search on YouTube</span>
                </a>
              </div>
            )}

            {releaseData.tracks.length === 0 ? (
              <div className="py-10 text-center text-sm text-zinc-400">
                No tracklist entries available on MusicBrainz for this release.
              </div>
            ) : (
              <div className="space-y-1">
                {releaseData.tracks.map((tr) => {
                  const isMatching = matchingTrackId === tr.id;
                  const isActive =
                    currentTrack.title.toLowerCase() === tr.title.toLowerCase();

                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => handlePlayReleaseTrack(tr)}
                      disabled={matchingTrackId !== null}
                      className={`group w-full text-left grid grid-cols-[32px_1fr_auto] items-center gap-4 px-3 py-2.5 rounded-xl transition-colors disabled:opacity-60 ${
                        isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <span className="text-center text-xs font-mono-tabular text-zinc-400 flex items-center justify-center">
                        {isMatching ? (
                          <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
                        ) : (
                          <>
                            <span className="group-hover:hidden">
                              {tr.trackNumber}
                            </span>
                            <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                          </>
                        )}
                      </span>

                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {tr.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {tr.artistName || releaseData.artistName}
                        </p>
                      </div>

                      <span className="text-xs font-mono-tabular text-zinc-400 w-12 text-right">
                        {tr.duration > 0 ? formatTime(tr.duration) : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
