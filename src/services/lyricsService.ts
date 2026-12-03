import { LyricsCandidate, LyricsState, Track } from '../types/music';

const clientLyricsCache = new Map<string, LyricsState>();

export async function fetchLyricsForTrack(
  track: Track,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<LyricsState> {
  // Local demo tracks already carry curated demo synchronized lyrics (or null for instrumental)
  if (track.sourceType === 'demo') {
    if (!track.lyrics || track.lyrics.length === 0) {
      return {
        status: 'missing',
        synced: false,
        instrumental: true,
        lines: null,
        plainLyrics: null,
        source: 'Demo Catalog',
      };
    }
    return {
      status: 'loaded',
      synced: true,
      instrumental: false,
      lines: track.lyrics,
      plainLyrics: track.lyrics.map((l) => l.text).join('\n'),
      source: 'Demo Catalog',
    };
  }

  const cacheKey = `${track.id}:${track.title}:${track.artistName}:${track.albumTitle}`;
  if (!forceRefresh) {
    const cached = clientLyricsCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const params = new URLSearchParams({
    title: track.title,
    artist: track.artistName,
    channel: track.originalChannel || '',
    album: track.albumTitle || '',
    duration: String(Math.round(track.duration || 0)),
  });

  const res = await fetch(`/api/lyrics?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error('Failed to fetch lyrics from LRCLIB');
  }

  const data = (await res.json()) as {
    found: boolean;
    synced: boolean;
    instrumental: boolean;
    lines: { time: number; text: string }[] | null;
    plainLyrics: string | null;
    matchedTrack?: string;
    matchedArtist?: string;
    matchedAlbum?: string;
    candidates?: LyricsCandidate[];
    source?: string;
  };

  let state: LyricsState;
  if (!data.found) {
    state = {
      status: 'missing',
      synced: false,
      instrumental: false,
      lines: null,
      plainLyrics: null,
      source: data.source || 'LRCLIB',
      candidates: data.candidates || [],
    };
  } else if (data.instrumental && !data.lines && !data.plainLyrics) {
    state = {
      status: 'missing',
      synced: false,
      instrumental: true,
      lines: null,
      plainLyrics: null,
      source: data.source || 'LRCLIB',
      candidates: data.candidates || [],
    };
  } else {
    state = {
      status: 'loaded',
      synced: Boolean(data.synced && data.lines && data.lines.length > 0),
      instrumental: Boolean(data.instrumental),
      lines: data.lines,
      plainLyrics: data.plainLyrics,
      matchedTrack: data.matchedTrack,
      matchedArtist: data.matchedArtist,
      matchedAlbum: data.matchedAlbum,
      candidates: data.candidates || [],
      source: data.source || 'LRCLIB',
    };
  }

  clientLyricsCache.set(cacheKey, state);
  return state;
}

export async function searchManualLyrics(
  query: { q?: string; trackName?: string; artistName?: string },
  signal?: AbortSignal
): Promise<LyricsCandidate[]> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.trackName) params.set('trackName', query.trackName);
  if (query.artistName) params.set('artistName', query.artistName);

  const res = await fetch(`/api/lyrics/search?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error('Failed to search LRCLIB');
  }
  const data = (await res.json()) as { candidates: LyricsCandidate[] };
  return data.candidates || [];
}
