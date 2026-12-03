import { LyricsState, Track } from '../types/music';

const clientLyricsCache = new Map<string, LyricsState>();

export async function fetchLyricsForTrack(
  track: Track,
  signal?: AbortSignal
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

  const cached = clientLyricsCache.get(track.id);
  if (cached) {
    return cached;
  }

  const params = new URLSearchParams({
    title: track.title,
    artist: track.artistName,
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
    };
  } else if (data.instrumental && !data.lines && !data.plainLyrics) {
    state = {
      status: 'missing',
      synced: false,
      instrumental: true,
      lines: null,
      plainLyrics: null,
      source: data.source || 'LRCLIB',
    };
  } else {
    state = {
      status: 'loaded',
      synced: Boolean(data.synced && data.lines && data.lines.length > 0),
      instrumental: Boolean(data.instrumental),
      lines: data.lines,
      plainLyrics: data.plainLyrics,
      source: data.source || 'LRCLIB',
    };
  }

  clientLyricsCache.set(track.id, state);
  return state;
}
