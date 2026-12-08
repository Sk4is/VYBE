import { Track } from '../types/music';

export type PlaylistSortField =
  | 'custom'
  | 'title'
  | 'artist'
  | 'album'
  | 'addedAt'
  | 'duration'
  | 'releaseDate';

export type PlaylistSortDirection = 'asc' | 'desc';

export interface PlaylistSortPreference {
  field: PlaylistSortField;
  direction: PlaylistSortDirection;
}

export interface SortedPlaylistEntry {
  track: Track;
  originalIndex: number;
}

export const DEFAULT_PLAYLIST_SORT: PlaylistSortPreference = {
  field: 'custom',
  direction: 'asc',
};

const PLAYLIST_SORT_STORAGE_KEY = 'vybe_playlist_sort_v1';

const VALID_SORT_FIELDS = new Set<PlaylistSortField>([
  'custom',
  'title',
  'artist',
  'album',
  'addedAt',
  'duration',
  'releaseDate',
]);

export function getDefaultSortDirection(
  field: PlaylistSortField
): PlaylistSortDirection {
  return field === 'addedAt' || field === 'releaseDate' ? 'desc' : 'asc';
}

export function selectPlaylistSortField(
  current: PlaylistSortPreference,
  nextField: PlaylistSortField
): PlaylistSortPreference {
  if (nextField === 'custom') {
    return { field: 'custom', direction: 'asc' };
  }
  if (current.field === nextField) {
    return {
      field: nextField,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    field: nextField,
    direction: getDefaultSortDirection(nextField),
  };
}

export function togglePlaylistSortDirection(
  current: PlaylistSortPreference
): PlaylistSortPreference {
  if (current.field === 'custom') return current;
  return {
    field: current.field,
    direction: current.direction === 'asc' ? 'desc' : 'asc',
  };
}

export function parseReleaseDateMs(dateStr?: string): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  const yearOnly = /^(\d{4})$/.exec(trimmed);
  if (yearOnly) {
    return Date.UTC(Number(yearOnly[1]), 0, 1);
  }
  const yearMonth = /^(\d{4})-(\d{1,2})$/.exec(trimmed);
  if (yearMonth) {
    return Date.UTC(Number(yearMonth[1]), Math.max(0, Number(yearMonth[2]) - 1), 1);
  }
  const fullDate = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (fullDate) {
    return Date.UTC(
      Number(fullDate[1]),
      Math.max(0, Number(fullDate[2]) - 1),
      Math.max(1, Number(fullDate[3]))
    );
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseAddedAtMs(addedAt?: string): number | null {
  if (!addedAt || typeof addedAt !== 'string') return null;
  const parsed = Date.parse(addedAt);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareStrings(a: string, b: string, dir: PlaylistSortDirection): number {
  const cmp = a.localeCompare(b, undefined, {
    sensitivity: 'base',
    numeric: true,
  });
  return dir === 'asc' ? cmp : -cmp;
}

export function sortPlaylistEntries(
  tracks: Track[],
  preference: PlaylistSortPreference
): SortedPlaylistEntry[] {
  const entries: SortedPlaylistEntry[] = tracks.map((track, originalIndex) => ({
    track,
    originalIndex,
  }));

  if (preference.field === 'custom' || entries.length <= 1) {
    return entries;
  }

  const { field, direction } = preference;
  const dirSign = direction === 'asc' ? 1 : -1;

  return entries.sort((a, b) => {
    const trA = a.track;
    const trB = b.track;

    switch (field) {
      case 'title': {
        const cmp = compareStrings(
          (trA.title || '').trim(),
          (trB.title || '').trim(),
          direction
        );
        if (cmp !== 0) return cmp;
        break;
      }
      case 'artist': {
        const cmp = compareStrings(
          (trA.artistName || '').trim(),
          (trB.artistName || '').trim(),
          direction
        );
        if (cmp !== 0) return cmp;
        const titleCmp = compareStrings(
          (trA.title || '').trim(),
          (trB.title || '').trim(),
          'asc'
        );
        if (titleCmp !== 0) return titleCmp;
        break;
      }
      case 'album': {
        const cmp = compareStrings(
          (trA.albumTitle || '').trim(),
          (trB.albumTitle || '').trim(),
          direction
        );
        if (cmp !== 0) return cmp;
        const discDiff = (trA.discNumber || 1) - (trB.discNumber || 1);
        if (discDiff !== 0) return discDiff;
        const trkDiff = (trA.trackNumber || 1) - (trB.trackNumber || 1);
        if (trkDiff !== 0) return trkDiff;
        break;
      }
      case 'duration': {
        const diff = (trA.duration || 0) - (trB.duration || 0);
        if (diff !== 0) return diff * dirSign;
        break;
      }
      case 'addedAt': {
        const msA = parseAddedAtMs(trA.addedAt);
        const msB = parseAddedAtMs(trB.addedAt);
        if (msA !== null && msB !== null) {
          if (msA !== msB) return (msA - msB) * dirSign;
        } else if (msA !== null || msB !== null) {
          return msA !== null ? -1 : 1;
        } else {
          // Local playlists append tracks sequentially, so higher originalIndex = newer addition
          const idxDiff = a.originalIndex - b.originalIndex;
          if (idxDiff !== 0) return idxDiff * dirSign;
        }
        break;
      }
      case 'releaseDate': {
        const msA = parseReleaseDateMs(trA.releaseDate);
        const msB = parseReleaseDateMs(trB.releaseDate);
        if (msA !== null && msB !== null) {
          if (msA !== msB) return (msA - msB) * dirSign;
        } else if (msA !== null || msB !== null) {
          // Keep tracks missing release dates gracefully after dated tracks
          return msA !== null ? -1 : 1;
        }
        break;
      }
    }

    return a.originalIndex - b.originalIndex;
  });
}

export function normalizePlaylistSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesPlaylistTrackSearch(
  track: Track,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const haystack = normalizePlaylistSearchText(
    `${track.title || ''} ${track.artistName || ''} ${
      track.featuredArtists?.join(' ') || ''
    } ${track.albumTitle || ''}`
  );
  return haystack.includes(normalizedQuery);
}

export function loadAllPlaylistSortPreferences(): Record<
  string,
  PlaylistSortPreference
> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PLAYLIST_SORT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<
      string,
      { field?: unknown; direction?: unknown }
    >;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, PlaylistSortPreference> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        k &&
        v &&
        typeof v.field === 'string' &&
        VALID_SORT_FIELDS.has(v.field as PlaylistSortField)
      ) {
        const field = v.field as PlaylistSortField;
        const direction: PlaylistSortDirection =
          v.direction === 'asc' || v.direction === 'desc'
            ? v.direction
            : getDefaultSortDirection(field);
        out[k] = { field, direction };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadPlaylistSortPreference(
  playlistId?: string | null
): PlaylistSortPreference {
  if (!playlistId || typeof localStorage === 'undefined') {
    return DEFAULT_PLAYLIST_SORT;
  }
  const map = loadAllPlaylistSortPreferences();
  return map[playlistId] ?? DEFAULT_PLAYLIST_SORT;
}

export function savePlaylistSortPreference(
  playlistId: string,
  preference: PlaylistSortPreference
): void {
  if (!playlistId || typeof localStorage === 'undefined') return;
  try {
    const map = loadAllPlaylistSortPreferences();
    map[playlistId] = preference;
    localStorage.setItem(PLAYLIST_SORT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}
