import {
  MusicBrainzReleaseGroup,
  SpotifyStatusInfo,
  Track,
  VybeDiagnosticsSnapshot,
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
} from '../types/music';
import {
  MusicEntityArtistHit,
  searchMusicEntities,
} from './metadataService';
import {
  clearYouTubeClientGate,
  getClientStatsSnapshot,
  getPersistentCache,
  getYouTubeClientGateStatus,
  noteYouTubeApiError,
  recordClientDuplicatePrevented,
  recordClientError,
  recordClientNegativeHit,
  recordClientQuotaBlockedSkip,
  recordClientRequest,
  searchCachedTracks,
  setPersistentCache,
} from './persistentCache';
import {
  searchSpotifyCatalog,
  SpotifyAlbumHit,
  SpotifyArtistHit,
  SpotifyPlaylistHit,
  SpotifyServiceError,
} from './spotifyProvider';
import {
  searchYouTubeMusic,
  YouTubeServiceError,
} from './youtubeService';

export { clearYouTubeClientGate, getYouTubeClientGateStatus, noteYouTubeApiError };

export const SEARCH_DEBOUNCE_MS = 600;

const NOISE_SUFFIX_REGEX =
  /[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|official\s*lyric\s*video|official\s*visualizer|lyric\s*video|lyrics?|audio|visualizer|music\s*video|mv|hd|4k|uhd|explicit|clean|prod\.?[^)\]]*)\s*[\)\]]/gi;

export function stripVideoSuffixes(rawTitle: string): string {
  return rawTitle
    .normalize('NFKC')
    .replace(/\|.*$/g, '')
    .replace(NOISE_SUFFIX_REGEX, '')
    .replace(
      /\s+(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|visualizer)\s*$/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCompareKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTrackQuery(
  rawTitle: string,
  rawArtist: string
): {
  cleanTitle: string;
  cleanArtist: string;
  featuredArtists: string[];
} {
  const featured: string[] = [];
  let cleanTitle = stripVideoSuffixes(rawTitle);

  cleanTitle = cleanTitle.replace(
    /\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)\s*[\)\]]/gi,
    (_m, names: string) => {
      for (const p of names.split(/,|&|\band\b/i)) {
        const clean = p.trim();
        if (clean && !featured.includes(clean)) featured.push(clean);
      }
      return '';
    }
  );

  const inline = cleanTitle.match(/\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i);
  if (inline && typeof inline.index === 'number') {
    for (const p of inline[1].split(/,|&|\band\b/i)) {
      const clean = p.trim();
      if (clean && !featured.includes(clean)) featured.push(clean);
    }
    cleanTitle = cleanTitle.slice(0, inline.index).trim();
  }

  const cleanArtist = rawArtist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    cleanTitle: cleanTitle || rawTitle.trim(),
    cleanArtist: cleanArtist || rawArtist.trim(),
    featuredArtists: featured,
  };
}

export interface UnifiedSearchInput {
  query: string;
  filter: 'all' | 'songs' | 'playlists' | 'channels';
  pageToken?: string | null;
  includeYouTube: boolean;
  includeSpotify?: boolean;
  signal?: AbortSignal;
}

export interface UnifiedSearchResult {
  videos: Track[];
  playlists: YouTubePlaylistSummary[];
  channels: YouTubeChannelSummary[];
  nextPageToken: string | null;
  mbArtists: MusicEntityArtistHit[];
  mbReleases: MusicBrainzReleaseGroup[];
  spotifyTracks: Track[];
  spotifyArtists: SpotifyArtistHit[];
  spotifyAlbums: SpotifyAlbumHit[];
  spotifyPlaylists: SpotifyPlaylistHit[];
  spotifyError: { code: string; message: string } | null;
  ytError: { code: string; message: string; retryable: boolean } | null;
  usedCachedFallback: boolean;
}

const inflightUnifiedSearches = new Map<string, Promise<UnifiedSearchResult>>();

export async function unifiedMusicSearch(
  input: UnifiedSearchInput
): Promise<UnifiedSearchResult> {
  const q = input.query.trim();
  if (!q) {
    return {
      videos: [],
      playlists: [],
      channels: [],
      nextPageToken: null,
      mbArtists: [],
      mbReleases: [],
      spotifyTracks: [],
      spotifyArtists: [],
      spotifyAlbums: [],
      spotifyPlaylists: [],
      spotifyError: null,
      ytError: null,
      usedCachedFallback: false,
    };
  }

  const normQ = normalizeCompareKey(q) || q.toLowerCase();
  const dedupKey = `search:${input.filter}:${normQ}:${input.pageToken || ''}:${input.includeYouTube ? 'yt' : 'no'}:${input.includeSpotify ? 'sp' : 'no'}`;

  const existing = inflightUnifiedSearches.get(dedupKey);
  if (existing) {
    recordClientDuplicatePrevented();
    return existing;
  }

  recordClientRequest();

  const runPromise = (async (): Promise<UnifiedSearchResult> => {
    const gate = getYouTubeClientGateStatus();
    const ytCacheKey = `yt:search:${input.filter}:${normQ}:${input.pageToken || ''}`;
    const ytNegKey = `yt:neg:search:${input.filter}:${normQ}:${input.pageToken || ''}`;

    const cachedYt = await getPersistentCache<{
      videos: Track[];
      playlists: YouTubePlaylistSummary[];
      channels: YouTubeChannelSummary[];
      nextPageToken: string | null;
    }>(ytCacheKey, gate.quotaBlocked || gate.rateLimited);

    const negYt = !cachedYt ? await getPersistentCache<boolean>(ytNegKey) : null;
    if (negYt) {
      recordClientNegativeHit();
    }

    let ytError: { code: string; message: string; retryable: boolean } | null = null;
    let usedCachedFallback = false;

    const ytPromise = (async () => {
      if (!input.includeYouTube) return null;
      if (cachedYt) return cachedYt;
      if (negYt) {
        return {
          videos: [] as Track[],
          playlists: [] as YouTubePlaylistSummary[],
          channels: [] as YouTubeChannelSummary[],
          nextPageToken: null,
        };
      }

      if (gate.quotaBlocked || gate.rateLimited) {
        recordClientQuotaBlockedSkip();
        const fallbackTracks = await searchCachedTracks(q);
        usedCachedFallback = fallbackTracks.length > 0;
        ytError = {
          code: gate.quotaBlocked ? 'YOUTUBE_QUOTA_EXCEEDED' : 'YOUTUBE_RATE_LIMITED',
          message:
            gate.message ||
            'YouTube search paused during quota cooldown. Showing cached matches.',
          retryable: !gate.quotaBlocked,
        };
        return {
          videos: fallbackTracks,
          playlists: [] as YouTubePlaylistSummary[],
          channels: [] as YouTubeChannelSummary[],
          nextPageToken: null,
        };
      }

      try {
        const res = await searchYouTubeMusic(
          q,
          input.filter,
          input.pageToken || null,
          input.signal
        );
        if (
          res.videos.length === 0 &&
          res.playlists.length === 0 &&
          res.channels.length === 0
        ) {
          await setPersistentCache(ytNegKey, 'negative', true);
        } else {
          await setPersistentCache(ytCacheKey, 'search', res);
        }
        return res;
      } catch (err) {
        if (input.signal?.aborted) return null;
        if (err instanceof YouTubeServiceError) {
          noteYouTubeApiError(err.code, err.message);
          ytError = {
            code: err.code,
            message: err.message,
            retryable: err.retryable,
          };
        } else {
          ytError = {
            code: 'YOUTUBE_ERROR',
            message: 'Unable to search YouTube right now.',
            retryable: true,
          };
        }
        const staleOrCached = await searchCachedTracks(q);
        if (staleOrCached.length > 0) {
          usedCachedFallback = true;
          return {
            videos: staleOrCached,
            playlists: [] as YouTubePlaylistSummary[],
            channels: [] as YouTubeChannelSummary[],
            nextPageToken: null,
          };
        }
        return null;
      }
    })();

    const mbPromise = searchMusicEntities(q, input.signal).catch(() => ({
      artists: [],
      releases: [],
    }));

    let spotifyError: { code: string; message: string } | null = null;
    const spPromise = input.includeSpotify
      ? searchSpotifyCatalog(q, input.filter, input.signal).catch((err) => {
          if (input.signal?.aborted) return null;
          if (err instanceof SpotifyServiceError) {
            spotifyError = { code: err.code, message: err.message };
          } else {
            spotifyError = {
              code: 'SPOTIFY_ERROR',
              message: 'Spotify catalog search unavailable.',
            };
          }
          return null;
        })
      : Promise.resolve(null);

    const [ytRes, mbRes, spRes] = await Promise.all([
      ytPromise,
      mbPromise,
      spPromise,
    ]);

    return {
      videos: ytRes?.videos ?? [],
      playlists: ytRes?.playlists ?? [],
      channels: ytRes?.channels ?? [],
      nextPageToken: ytRes?.nextPageToken ?? null,
      mbArtists: mbRes?.artists ?? [],
      mbReleases: mbRes?.releases ?? [],
      spotifyTracks: spRes?.tracks ?? [],
      spotifyArtists: spRes?.artists ?? [],
      spotifyAlbums: spRes?.albums ?? [],
      spotifyPlaylists: spRes?.playlists ?? [],
      spotifyError,
      ytError,
      usedCachedFallback,
    };
  })();

  inflightUnifiedSearches.set(dedupKey, runPromise);
  runPromise.finally(() => {
    inflightUnifiedSearches.delete(dedupKey);
  });

  return runPromise;
}

export interface ResolvePlayableTrackInput {
  title: string;
  artistName: string;
  albumTitle?: string;
  duration?: number;
  artwork?: string | null;
  recordingId?: string;
  releaseGroupId?: string;
  releaseType?: string;
  releaseDate?: string;
  featuredArtists?: string[];
  excludeIds?: string[];
  signal?: AbortSignal;
}

export interface TrackResolutionResult {
  ok: boolean;
  status: 'matched' | 'not_found' | 'quota_exhausted' | 'rate_limited' | 'error';
  track: Track | null;
  externalSearchUrl: string;
  message?: string;
  retryable?: boolean;
}

const inflightTrackMatches = new Map<string, Promise<TrackResolutionResult>>();

function enrichResolvedTrack(
  matched: Track,
  input: ResolvePlayableTrackInput,
  cleanFeatured: string[]
): Track {
  const mergedFeatured =
    input.featuredArtists && input.featuredArtists.length > 0
      ? input.featuredArtists
      : cleanFeatured.length > 0
        ? cleanFeatured
        : matched.featuredArtists;

  return {
    ...matched,
    title: input.title || matched.title,
    artistName: input.artistName || matched.artistName,
    featuredArtists: mergedFeatured,
    albumTitle: input.albumTitle || matched.albumTitle,
    releaseType: input.releaseType || matched.releaseType,
    releaseDate: input.releaseDate || matched.releaseDate,
    officialArtwork: input.artwork ?? matched.officialArtwork,
    artwork: input.artwork || matched.artwork,
    recordingId: input.recordingId || matched.recordingId,
    resolutionStatus: 'resolved',
    musicBrainz:
      input.recordingId || input.releaseGroupId
        ? {
            recordingId: input.recordingId,
            releaseGroupId: input.releaseGroupId,
            confidence: 'high',
          }
        : matched.musicBrainz,
    metadataStatus:
      input.recordingId || input.releaseGroupId ? 'verified' : matched.metadataStatus,
  };
}

export async function resolvePlayableTrack(
  input: ResolvePlayableTrackInput
): Promise<TrackResolutionResult> {
  const { cleanTitle, cleanArtist, featuredArtists } = normalizeTrackQuery(
    input.title,
    input.artistName
  );
  const excludeSet = new Set(input.excludeIds || []);
  const externalSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${cleanArtist} ${cleanTitle}`
  )}`;

  const recCacheKey = input.recordingId
    ? `video-match:rec:${input.recordingId}`
    : '';
  const trackCacheKey = `video-match:track:${normalizeCompareKey(cleanArtist)}::${normalizeCompareKey(cleanTitle)}`;
  const negCacheKey = `neg:match:${normalizeCompareKey(cleanArtist)}::${normalizeCompareKey(cleanTitle)}:${Array.from(excludeSet).sort().join(',')}`;

  // 1. Check IndexedDB / L1 persistent video match cache first (0 API cost)
  if (recCacheKey) {
    const hitByRec = await getPersistentCache<Track>(recCacheKey);
    if (
      hitByRec &&
      hitByRec.youtubeVideoId &&
      !excludeSet.has(hitByRec.youtubeVideoId)
    ) {
      return {
        ok: true,
        status: 'matched',
        track: enrichResolvedTrack(hitByRec, input, featuredArtists),
        externalSearchUrl,
      };
    }
  }

  const hitByTrack = await getPersistentCache<Track>(trackCacheKey);
  if (
    hitByTrack &&
    hitByTrack.youtubeVideoId &&
    !excludeSet.has(hitByTrack.youtubeVideoId)
  ) {
    return {
      ok: true,
      status: 'matched',
      track: enrichResolvedTrack(hitByTrack, input, featuredArtists),
      externalSearchUrl,
    };
  }

  // 2. Short negative cache check for genuine non-quota misses
  const negHit = await getPersistentCache<boolean>(negCacheKey);
  if (negHit) {
    recordClientNegativeHit();
    return {
      ok: false,
      status: 'not_found',
      track: null,
      externalSearchUrl,
      message: `No embeddable YouTube recording found for "${input.title}".`,
      retryable: false,
    };
  }

  // 3. Quota / rate-limit circuit breaker (never mark track permanently dead!)
  const gate = getYouTubeClientGateStatus();
  if (gate.quotaBlocked || gate.rateLimited) {
    recordClientQuotaBlockedSkip();
    return {
      ok: false,
      status: gate.quotaBlocked ? 'quota_exhausted' : 'rate_limited',
      track: null,
      externalSearchUrl,
      message:
        gate.message ||
        'YouTube lookup temporarily paused due to quota or rate limits.',
      retryable: !gate.quotaBlocked,
    };
  }

  // 4. Deduplicate inflight match requests
  const dedupKey = `${recCacheKey || trackCacheKey}:${Array.from(excludeSet).sort().join(',')}`;
  const inflight = inflightTrackMatches.get(dedupKey);
  if (inflight) {
    recordClientDuplicatePrevented();
    return inflight;
  }

  recordClientRequest();

  const promise = (async (): Promise<TrackResolutionResult> => {
    try {
      const params = new URLSearchParams({
        title: input.title,
        artist: input.artistName,
        duration: String(Math.round(input.duration || 0)),
        soft: '1',
      });
      if (input.albumTitle) params.set('album', input.albumTitle);
      if (input.recordingId) params.set('recordingId', input.recordingId);
      const mergedFeat =
        input.featuredArtists && input.featuredArtists.length > 0
          ? input.featuredArtists
          : featuredArtists;
      if (mergedFeat.length > 0) params.set('featured', mergedFeat.join(', '));
      if (excludeSet.size > 0) {
        params.set('excludeIds', Array.from(excludeSet).join(','));
      }

      const res = await fetch(`/api/youtube/match-track?${params.toString()}`, {
        signal: input.signal,
      });

      const body = (await res.json().catch(() => null)) as {
        matched?: boolean;
        status?: string;
        error?: string;
        message?: string;
        retryable?: boolean;
        externalSearchUrl?: string;
        track?: {
          id: string;
          youtubeVideoId: string;
          title: string;
          originalTitle?: string;
          originalChannel?: string;
          featuredArtists?: string[];
          artistId: string;
          artistName: string;
          channelTitle: string;
          duration: number;
          artwork: string;
          youtubeArtwork?: string;
          publishedAt: string;
          embeddable: boolean;
          isOfficialHint: boolean;
        } | null;
      } | null;

      if (!res.ok || !body?.track) {
        const errCode = body?.error || '';
        const errStatus =
          errCode === 'YOUTUBE_QUOTA_EXCEEDED' || body?.status === 'quota_exhausted'
            ? 'quota_exhausted'
            : errCode === 'YOUTUBE_RATE_LIMITED' || body?.status === 'rate_limited'
              ? 'rate_limited'
              : res.status === 404 || body?.status === 'not_found'
                ? 'not_found'
                : 'error';

        if (errCode === 'YOUTUBE_QUOTA_EXCEEDED' || errCode === 'YOUTUBE_RATE_LIMITED') {
          noteYouTubeApiError(errCode, body?.message);
        } else if (errStatus === 'not_found') {
          await setPersistentCache(negCacheKey, 'negative', true);
        }

        return {
          ok: false,
          status: errStatus,
          track: null,
          externalSearchUrl: body?.externalSearchUrl || externalSearchUrl,
          message:
            body?.message ||
            `No embeddable YouTube playback found for "${input.title}".`,
          retryable: Boolean(body?.retryable),
        };
      }

      const dto = body.track;
      const mapped: Track = {
        id: dto.id,
        sourceType: 'youtube',
        youtubeVideoId: dto.youtubeVideoId,
        embeddable: dto.embeddable,
        isOfficialHint: dto.isOfficialHint,
        title: dto.title,
        originalTitle: dto.originalTitle || dto.title,
        originalChannel: dto.originalChannel || dto.channelTitle,
        featuredArtists: dto.featuredArtists || [],
        artistId: dto.artistId,
        channelId: dto.artistId,
        artistName: dto.artistName,
        albumId: dto.id,
        albumTitle: dto.isOfficialHint
          ? `${dto.artistName} · Single`
          : dto.channelTitle,
        trackNumber: 1,
        duration: dto.duration || input.duration || 180,
        artwork: dto.artwork,
        youtubeArtwork: dto.youtubeArtwork || dto.artwork,
        officialArtwork: input.artwork ?? null,
        metadataStatus: 'pending',
        resolutionStatus: 'resolved',
        genre: dto.publishedAt?.slice(0, 4)
          ? `YouTube · ${dto.publishedAt.slice(0, 4)}`
          : 'YouTube Music',
        sourceLabel: 'YouTube',
        lyrics: null,
      };

      const enriched = enrichResolvedTrack(mapped, input, featuredArtists);
      await setPersistentCache(trackCacheKey, 'video-match', enriched);
      if (recCacheKey) {
        await setPersistentCache(recCacheKey, 'video-match', enriched);
      }

      return {
        ok: true,
        status: 'matched',
        track: enriched,
        externalSearchUrl,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Unable to match "${input.title}" right now.`;
      recordClientError(msg);
      return {
        ok: false,
        status: 'error',
        track: null,
        externalSearchUrl,
        message: msg,
        retryable: true,
      };
    }
  })();

  inflightTrackMatches.set(dedupKey, promise);
  promise.finally(() => {
    inflightTrackMatches.delete(dedupKey);
  });

  return promise;
}

export async function fetchDiagnosticsSnapshot(
  activeProviderLabel: string
): Promise<VybeDiagnosticsSnapshot | null> {
  try {
    const res = await fetch('/api/diagnostics');
    if (!res.ok) return null;
    const server = (await res.json()) as {
      youtube: VybeDiagnosticsSnapshot['youtube'];
      spotify: SpotifyStatusInfo;
      cache: VybeDiagnosticsSnapshot['cache'];
      timestamp: number;
    };
    const client = getClientStatsSnapshot();
    return {
      ...server,
      client: {
        ...client,
        activeProvider: activeProviderLabel,
      },
    };
  } catch {
    return null;
  }
}
