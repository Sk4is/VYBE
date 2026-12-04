export type PersistentCacheCategory =
  | 'home'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'search'
  | 'lyrics'
  | 'metadata';

export const CACHE_TTLS: Record<PersistentCacheCategory, number> = {
  home: 2 * 60 * 1000, // 2 minutes
  album: 10 * 60 * 1000, // 10 minutes
  artist: 5 * 60 * 1000, // 5 minutes
  playlist: 3 * 60 * 1000, // 3 minutes
  search: 90 * 1000, // 90 seconds
  lyrics: 20 * 60 * 1000, // 20 minutes
  metadata: 60 * 60 * 1000, // 1 hour
};

interface StoredCacheEntry<T = unknown> {
  key: string;
  category: PersistentCacheCategory;
  value: T;
  cachedAt: number;
  expiresAt: number;
}

const DB_NAME = 'vybe_persistent_cache_v2';
const STORE_NAME = 'entries';

const memoryL1 = new Map<string, StoredCacheEntry>();
const clientStats = {
  cacheHits: 0,
  cacheMisses: 0,
  duplicatesPrevented: 0,
  totalRequests: 0,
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

export function recordClientError(msg: string | null): void {
  clientStats.lastError = msg;
}

export function getClientStatsSnapshot() {
  return {
    ...clientStats,
    indexedDbEntries: memoryL1.size,
  };
}

export function getMemoryCache<T>(key: string, allowStale = false): T | null {
  const entry = memoryL1.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now <= entry.expiresAt) {
    clientStats.cacheHits += 1;
    return entry.value as T;
  }
  if (allowStale && now - entry.cachedAt < 24 * 60 * 60 * 1000) {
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
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as StoredCacheEntry<T> | undefined;
        if (!entry) {
          clientStats.cacheMisses += 1;
          resolve(null);
          return;
        }
        const now = Date.now();
        if (
          now <= entry.expiresAt ||
          (allowStale && now - entry.cachedAt < 24 * 60 * 60 * 1000)
        ) {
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

  if (memoryL1.size > 400) {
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

export async function deletePersistentCacheByPrefix(prefix: string): Promise<void> {
  for (const k of Array.from(memoryL1.keys())) {
    if (k.startsWith(prefix)) memoryL1.delete(k);
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result || []) as string[];
        for (const k of keys) {
          if (typeof k === 'string' && k.startsWith(prefix)) {
            store.delete(k);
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
