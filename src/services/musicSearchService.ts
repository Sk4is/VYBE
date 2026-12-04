import {
  SpotifySearchFilter,
  SpotifySearchResponse,
  SpotifyStatusInfo,
  VybeDiagnosticsSnapshot,
} from '../types/music';
import { getClientStatsSnapshot } from './persistentCache';
import { searchSpotifyCatalog } from './spotifyProvider';

export const SEARCH_DEBOUNCE_MS = 300;
const RECENT_SEARCHES_KEY = 'vybe_recent_spotify_searches_v1';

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
  let cleanTitle = rawTitle.normalize('NFKC').trim();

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
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    cleanTitle: cleanTitle || rawTitle.trim(),
    cleanArtist: cleanArtist || rawArtist.trim(),
    featuredArtists: featured,
  };
}

export function getRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const q = query.trim();
  if (!q || q.length < 2) return getRecentSearches();
  const prev = getRecentSearches().filter(
    (item) => item.toLowerCase() !== q.toLowerCase()
  );
  const next = [q, ...prev].slice(0, 8);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearRecentSearches(): string[] {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore
  }
  return [];
}

export async function searchSpotifyOnly(
  query: string,
  filter: SpotifySearchFilter = 'all',
  offset = 0,
  signal?: AbortSignal
): Promise<SpotifySearchResponse> {
  return searchSpotifyCatalog(query, filter, offset, signal);
}

export async function fetchDiagnosticsSnapshot(
  activeProviderLabel: string
): Promise<VybeDiagnosticsSnapshot | null> {
  try {
    const res = await fetch('/api/diagnostics', { credentials: 'include' });
    if (!res.ok) return null;
    const server = (await res.json()) as {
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
