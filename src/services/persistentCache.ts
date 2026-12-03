import { Track } from '../types/music';

export type PersistentCacheCategory =
  | 'metadata'
  | 'album'
  | 'artist'
  | 'video-match'
  | 'search'
  | 'negative';

export const CACHE_TTLS: Record<PersistentCacheCategory, number> = {
  metadata: 7 * 24 * 60 * 60 * 1000, // 7 days
  album: 7 * 24 * 60 * 60 * 1000, // 7 days
  artist: 24 * 60 * 60 * 1000, // 24 hours
  'video-match': 30 * 24 * 60 * 60 * 1000, // 30 days (invalidated on video error)
  search: 15 * 60 * 1000, // 15 minutes
  negative: 10 * 60 * 1000, // 10 minutes negative cache
};

interface StoredCacheEntry<T = unknown> {
  key: string;
  category: PersistentCacheCategory;
  value: T;
  cachedAt: number;
  expiresAt: number;
}

const DB_NAME = 'vybe_persistent_cache_v1';
const STORE_NAME = 'entries';

const memoryL1 = new Map<string, StoredCacheEntry>();
const clientStats = {
  cacheHits: 0,
  cacheMisses: 0,
  negativeHits: 0,
  duplicatesPrevented: 0,
  totalRequests: 0,
  quotaBlockedSkips: 0,
  lastError: null as string | null,
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function recordClientDuplicatePrevented(): void {
  clientStats.duplicatesPrevented += 1;
}

export function recordClientRequest(): void {
  clientStats.totalRequests += 1;
}

export function recordClientQuotaBlockedSkip(): void {
  clientStats.quotaBlockedSkips += 1;
}

export function recordClientNegativeHit(): void {
  clientStats.negativeHits += 1;
}

export function recordClientError(msg: string | null): void {
  clientStats.lastError = msg;
}

export function getClientStatsSnapshot() {
  return {
    ...clientStats,
    indexedDbEntries: memoryL1.size,
  };
}

let clientQuotaExhaustedUntil = 0;
let clientRateCooldownUntil = 0;
let clientQuotaMessage: string | null = null;

export function getYouTubeClientGateStatus(): {
  quotaBlocked: boolean;
  rateLimited: boolean;
  message: string | null;
} {
  const now = Date.now();
  if (now < clientQuotaExhaustedUntil) {
    return {
      quotaBlocked: true,
      rateLimited: false,
      message:
        clientQuotaMessage ||
        'YouTube Data API daily quota reached. Showing cached, MusicBrainz, and local results.',
    };
  }
  if (now < clientRateCooldownUntil) {
    return {
      quotaBlocked: false,
      rateLimited: true,
      message:
        clientQuotaMessage ||
        'YouTube API is in a short cooldown. Showing cached and MusicBrainz results.',
    };
  }
  return { quotaBlocked: false, rateLimited: false, message: null };
}

export function noteYouTubeApiError(code: string, message?: string): void {
  const now = Date.now();
  recordClientError(message || code);
  if (code === 'YOUTUBE_QUOTA_EXCEEDED') {
    clientQuotaExhaustedUntil = now + 15 * 60 * 1000;
    clientQuotaMessage =
      message ||
      'YouTube Data API daily quota reached (resets at midnight Pacific Time). Cached and local tracks remain playable.';
  } else if (code === 'YOUTUBE_RATE_LIMITED') {
    clientRateCooldownUntil = now + 12 * 1000;
    clientQuotaMessage =
      message || 'YouTube API is temporarily rate-limiting requests.';
  }
}

export function clearYouTubeClientGate(): void {
  clientQuotaExhaustedUntil = 0;
  clientRateCooldownUntil = 0;
  clientQuotaMessage = null;
}

export function getMemoryCache<T>(key: string, allowStale = false): T | null {
  const entry = memoryL1.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now <= entry.expiresAt) {
    clientStats.cacheHits += 1;
    return entry.value as T;
  }
  if (allowStale && now - entry.cachedAt < 14 * 24 * 60 * 60 * 1000) {
    clientStats.cacheHits += 1;
    return entry.value as T;
  }
  if (!allowStale) {
    memoryL1.delete(key);
  }
  return null;
}

export async function getPersistentCache<T>(
  key: string,
  allowStale = false
): Promise<T | null> {
  const mem = getMemoryCache<T>(key, allowStale);
  if (mem !== null) return mem;

  const db = await openDb();
  if (!db) {
    clientStats.cacheMisses += 1;
    return null;
  }

  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const entry = req.result as StoredCacheEntry<T> | undefined;
        if (!entry) {
          clientStats.cacheMisses += 1;
          resolve(null);
          return;
        }
        const now = Date.now();
        if (now <= entry.expiresAt || (allowStale && now - entry.cachedAt < 14 * 24 * 60 * 60 * 1000)) {
          memoryL1.set(key, entry);
          clientStats.cacheHits += 1;
          resolve(entry.value);
          return;
        }
        clientStats.cacheMisses += 1;
        resolve(null);
      };
      req.onerror = () => {
        clientStats.cacheMisses += 1;
        resolve(null);
      };
    } catch {
      clientStats.cacheMisses += 1;
      resolve(null);
    }
  });
}

export async function setPersistentCache<T>(
  key: string,
  category: PersistentCacheCategory,
  value: T,
  customTtlMs?: number
): Promise<void> {
  const now = Date.now();
  const ttl = customTtlMs ?? CACHE_TTLS[category];
  const entry: StoredCacheEntry<T> = {
    key,
    category,
    value,
    cachedAt: now,
    expiresAt: now + ttl,
  };

  if (memoryL1.size > 600) {
    const oldest = memoryL1.keys().next().value;
    if (oldest) memoryL1.delete(oldest);
  }
  memoryL1.set(key, entry);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deletePersistentCache(key: string): Promise<void> {
  memoryL1.delete(key);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Search previously cached YouTube tracks in L1 + IndexedDB when offline or quota-blocked.
 */
export async function searchCachedTracks(query: string): Promise<Track[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results = new Map<string, Track>();

  const collectFromValue = (val: unknown) => {
    if (!val || typeof val !== 'object') return;
    const obj = val as Record<string, unknown>;
    if (typeof obj.youtubeVideoId === 'string' && typeof obj.title === 'string') {
      const tr = val as Track;
      const hay = `${tr.title} ${tr.artistName} ${tr.albumTitle || ''}`.toLowerCase();
      if (hay.includes(q)) results.set(tr.id, tr);
      return;
    }
    if (Array.isArray(obj.videos)) {
      for (const v of obj.videos) collectFromValue(v);
    }
    if (Array.isArray(obj.popularTracks)) {
      for (const v of obj.popularTracks) collectFromValue(v);
    }
  };

  for (const entry of memoryL1.values()) {
    collectFromValue(entry.value);
  }

  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const all = (req.result || []) as StoredCacheEntry[];
          for (const e of all) collectFromValue(e.value);
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return Array.from(results.values()).slice(0, 12);
}

/**
 * Invalidate a broken/private/unembeddable YouTube video ID from BOTH client IndexedDB and server disk cache.
 */
export async function invalidateVideoMatch(videoId: string): Promise<void> {
  if (!videoId) return;

  for (const [k, entry] of memoryL1.entries()) {
    if (
      entry.category === 'video-match' &&
      (entry.value as Track | null)?.youtubeVideoId === videoId
    ) {
      memoryL1.delete(k);
    }
  }

  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const entries = (req.result || []) as StoredCacheEntry[];
          for (const e of entries) {
            if (
              e.category === 'video-match' &&
              (e.value as Track | null)?.youtubeVideoId === videoId
            ) {
              store.delete(e.key);
            }
          }
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  try {
    await fetch('/api/youtube/invalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId }),
    });
  } catch {
    // Non-fatal
  }
}

export async function clearAllPersistentCache(): Promise<void> {
  memoryL1.clear();
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
