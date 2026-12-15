import type { IncomingMessage } from 'node:http';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import type { Request } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { eq } from 'drizzle-orm';
import { db, userState } from './db.ts';
import { parseJsonSafe } from './userData.ts';

export type PlaybackSyncPlatform = 'desktop' | 'mobile' | 'tablet';

export interface ConnectedPlaybackDeviceInfo {
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackSyncPlatform;
  isPlayingHere: boolean;
  lastSeenAt: number;
}

interface PlaybackAccountStateSnapshot {
  currentTrackId: string | null;
  queue: string[];
  queueIndex: number;
  manualQueue: Array<{ uid: string; trackId: string; addedAt: number }>;
  activeManualUid: string | null;
  activeManualIdxFallback: number;
  queueContextLabel: string | null;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  playbackPositionSec: number;
  lastPlaylistContext?: Record<string, unknown> | null;
  updatedAt: number;
}

interface PlaybackClientMeta {
  ws: WebSocket;
  userId: string;
  deviceId: string;
  deviceLabel: string;
  platform: PlaybackSyncPlatform;
  isPlayingHere: boolean;
  lastSeenAt: number;
}

interface UserPlaybackHub {
  userId: string;
  ownerDeviceId: string | null;
  ownerDeviceLabel: string | null;
  ownerPlatform: PlaybackSyncPlatform | null;
  remoteIsPlaying: boolean;
  syncVersion: number;
  accountState: PlaybackAccountStateSnapshot | null;
  updatedAt: number;
  clients: Set<PlaybackClientMeta>;
}

const userPlaybackHubs = new Map<string, UserPlaybackHub>();

function sanitizePlatform(raw: unknown): PlaybackSyncPlatform {
  if (raw === 'mobile' || raw === 'tablet') return raw;
  return 'desktop';
}

function sanitizeDeviceId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 120);
}

function sanitizeDeviceLabel(raw: unknown, fallbackPlatform: PlaybackSyncPlatform): string {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().slice(0, 80);
  }
  if (fallbackPlatform === 'mobile') return 'Mobile device';
  if (fallbackPlatform === 'tablet') return 'Tablet device';
  return 'Desktop browser';
}

function sanitizeAccountStateSnapshot(raw: unknown): PlaybackAccountStateSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const now = Date.now();

  const rawManual = Array.isArray(obj.manualQueue) ? obj.manualQueue : [];
  const manualQueue: Array<{ uid: string; trackId: string; addedAt: number }> = [];
  const seenUids = new Set<string>();
  for (const item of rawManual) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (rec.syncedRemote === true) continue;
    const uid = typeof rec.uid === 'string' ? rec.uid.trim() : '';
    const trackId = typeof rec.trackId === 'string' ? rec.trackId.trim() : '';
    if (!uid || uid.length > 160 || !trackId || trackId.length > 160) continue;
    if (seenUids.has(uid)) continue;
    seenUids.add(uid);
    const addedAt =
      typeof rec.addedAt === 'number' && Number.isFinite(rec.addedAt) && rec.addedAt >= 0
        ? Math.floor(rec.addedAt)
        : now;
    manualQueue.push({ uid, trackId, addedAt });
    if (manualQueue.length >= 500) break;
  }

  const rawQueue = Array.isArray(obj.queue) ? obj.queue : [];
  const queue: string[] = [];
  for (const id of rawQueue) {
    if (typeof id === 'string') {
      const clean = id.trim();
      if (clean && clean.length <= 160) {
        queue.push(clean);
        if (queue.length >= 1000) break;
      }
    }
  }

  const rawQueueIdx =
    typeof obj.queueIndex === 'number' && Number.isFinite(obj.queueIndex)
      ? Math.trunc(obj.queueIndex)
      : -1;
  const queueIndex =
    queue.length === 0 ? -1 : Math.max(-1, Math.min(rawQueueIdx, queue.length - 1));

  const activeManualUid =
    typeof obj.activeManualUid === 'string' &&
    obj.activeManualUid.trim() &&
    seenUids.has(obj.activeManualUid.trim())
      ? obj.activeManualUid.trim()
      : null;

  const activeManualIdxFallback =
    typeof obj.activeManualIdxFallback === 'number' &&
    Number.isFinite(obj.activeManualIdxFallback)
      ? Math.max(
          0,
          Math.min(
            Math.trunc(obj.activeManualIdxFallback),
            Math.max(0, manualQueue.length - 1)
          )
        )
      : 0;

  const currentTrackId =
    typeof obj.currentTrackId === 'string' &&
    obj.currentTrackId.trim() &&
    obj.currentTrackId.trim().length <= 160
      ? obj.currentTrackId.trim()
      : null;

  const queueContextLabel =
    typeof obj.queueContextLabel === 'string' && obj.queueContextLabel.trim()
      ? obj.queueContextLabel.trim().slice(0, 240)
      : null;

  const playbackPositionSec =
    typeof obj.playbackPositionSec === 'number' &&
    Number.isFinite(obj.playbackPositionSec) &&
    obj.playbackPositionSec >= 0
      ? Math.min(86400, Number(obj.playbackPositionSec.toFixed(2)))
      : 0;

  const repeat: 'off' | 'all' | 'one' =
    obj.repeat === 'all' || obj.repeat === 'one' ? obj.repeat : 'off';

  let lastPlaylistContext: Record<string, unknown> | null | undefined = undefined;
  if (obj.lastPlaylistContext === null) {
    lastPlaylistContext = null;
  } else if (
    obj.lastPlaylistContext &&
    typeof obj.lastPlaylistContext === 'object' &&
    !Array.isArray(obj.lastPlaylistContext)
  ) {
    const rawCtx = obj.lastPlaylistContext as Record<string, unknown>;
    const ctxId = typeof rawCtx.id === 'string' ? rawCtx.id.trim() : '';
    const ctxKind =
      rawCtx.kind === 'local' ? 'local' : rawCtx.kind === 'spotify' ? 'spotify' : null;
    if (ctxId && ctxId.length <= 160 && ctxKind) {
      lastPlaylistContext = {
        kind: ctxKind,
        id: ctxId,
        ...(typeof rawCtx.title === 'string' && rawCtx.title.trim()
          ? { title: rawCtx.title.trim().slice(0, 200) }
          : {}),
      };
    }
  }

  return {
    currentTrackId,
    queue,
    queueIndex,
    manualQueue,
    activeManualUid,
    activeManualIdxFallback,
    queueContextLabel,
    shuffle: obj.shuffle === true,
    repeat,
    playbackPositionSec,
    ...(lastPlaylistContext !== undefined ? { lastPlaylistContext } : {}),
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.floor(obj.updatedAt)
        : now,
  };
}

function buildHubDevicesList(hub: UserPlaybackHub): ConnectedPlaybackDeviceInfo[] {
  const byDevice = new Map<string, ConnectedPlaybackDeviceInfo>();
  for (const client of hub.clients) {
    if (!client.deviceId) continue;
    byDevice.set(client.deviceId, {
      deviceId: client.deviceId,
      deviceLabel: client.deviceLabel,
      platform: client.platform,
      isPlayingHere: client.isPlayingHere,
      lastSeenAt: client.lastSeenAt,
    });
  }
  return Array.from(byDevice.values());
}

function buildSnapshotPayload(hub: UserPlaybackHub) {
  return {
    ownerDeviceId: hub.ownerDeviceId,
    ownerDeviceLabel: hub.ownerDeviceLabel,
    ownerPlatform: hub.ownerPlatform,
    remoteIsPlaying: hub.remoteIsPlaying,
    syncVersion: hub.syncVersion,
    accountState: hub.accountState,
    devices: buildHubDevicesList(hub),
    updatedAt: hub.updatedAt,
  };
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient closed socket write
  }
}

function broadcastHub(
  hub: UserPlaybackHub,
  payload: Record<string, unknown>,
  excludeClient?: PlaybackClientMeta
): void {
  const encoded = JSON.stringify(payload);
  for (const client of hub.clients) {
    if (excludeClient && client === excludeClient) continue;
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    try {
      client.ws.send(encoded);
    } catch {
      // Ignore individual client write failure
    }
  }
}

async function getOrInitUserHub(userId: string): Promise<UserPlaybackHub> {
  const existing = userPlaybackHubs.get(userId);
  if (existing) return existing;

  let persistedSnapshot: PlaybackAccountStateSnapshot | null = null;
  let initialVersion = 0;
  try {
    const rows = await db
      .select({
        playbackQueueJson: userState.playbackQueueJson,
        stateVersion: userState.stateVersion,
        updatedAt: userState.updatedAt,
      })
      .from(userState)
      .where(eq(userState.userId, userId))
      .limit(1);
    const row = rows[0];
    if (row) {
      initialVersion = Math.max(0, Number(row.stateVersion ?? 0));
      const parsed = parseJsonSafe<Record<string, unknown> | null>(
        row.playbackQueueJson,
        null
      );
      persistedSnapshot = sanitizeAccountStateSnapshot(parsed);
    }
  } catch {
    // Keep memory hub clean even if DB bootstrap read temporarily fails
  }

  const recheck = userPlaybackHubs.get(userId);
  if (recheck) return recheck;

  const created: UserPlaybackHub = {
    userId,
    ownerDeviceId: null,
    ownerDeviceLabel: null,
    ownerPlatform: null,
    remoteIsPlaying: false,
    syncVersion: initialVersion,
    accountState: persistedSnapshot,
    updatedAt: persistedSnapshot?.updatedAt ?? Date.now(),
    clients: new Set(),
  };
  userPlaybackHubs.set(userId, created);
  return created;
}

export function attachPlaybackSyncWebSocketServer(
  httpServer: http.Server,
  getAuthenticatedUser: (req: Request) => Promise<{
    id: string;
    displayName: string;
  } | null>,
  isAllowedOriginFn: (origin: string, req: Request) => boolean
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  httpServer.on(
    'upgrade',
    async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const rawUrl = req.url || '/';
      let parsed: URL;
      try {
        parsed = new URL(rawUrl, 'http://localhost');
      } catch {
        socket.destroy();
        return;
      }

      if (parsed.pathname !== '/ws/playback') {
        return;
      }

      const expressLikeReq = req as unknown as Request;
      const origin = String(req.headers.origin || '').trim();
      if (origin && !isAllowedOriginFn(origin, expressLikeReq)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      try {
        const authUser = await getAuthenticatedUser(expressLikeReq);
        if (!authUser) {
          if (!socket.destroyed) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
          }
          return;
        }
        if (socket.destroyed) return;

        const hub = await getOrInitUserHub(authUser.id);
        if (socket.destroyed) return;

        wss.handleUpgrade(req, socket, head, (ws) => {
          const initialPlatform = sanitizePlatform(
            parsed.searchParams.get('platform')
          );
          const meta: PlaybackClientMeta = {
            ws,
            userId: authUser.id,
            deviceId: sanitizeDeviceId(parsed.searchParams.get('deviceId')),
            deviceLabel: sanitizeDeviceLabel(
              parsed.searchParams.get('deviceLabel'),
              initialPlatform
            ),
            platform: initialPlatform,
            isPlayingHere: false,
            lastSeenAt: Date.now(),
          };
          hub.clients.add(meta);

          sendJson(ws, {
            type: 'playback:snapshot',
            ...buildSnapshotPayload(hub),
          });

          ws.on('message', (rawData) => {
            try {
              const msg = JSON.parse(rawData.toString('utf8')) as {
                type?: unknown;
                deviceId?: unknown;
                deviceLabel?: unknown;
                platform?: unknown;
                baseSyncVersion?: unknown;
                isPlayingHere?: unknown;
                accountState?: unknown;
                reason?: unknown;
              };
              const now = Date.now();
              meta.lastSeenAt = now;

              if (msg.type === 'ping') {
                sendJson(ws, { type: 'pong', serverMs: now });
                return;
              }

              if (msg.type === 'playback:hello') {
                const devId = sanitizeDeviceId(msg.deviceId) || meta.deviceId;
                const plat = sanitizePlatform(msg.platform ?? meta.platform);
                const label = sanitizeDeviceLabel(msg.deviceLabel, plat);
                const prevId = meta.deviceId;
                meta.deviceId = devId;
                meta.platform = plat;
                meta.deviceLabel = label;
                if (typeof msg.isPlayingHere === 'boolean') {
                  meta.isPlayingHere = msg.isPlayingHere;
                  if (msg.isPlayingHere && !hub.ownerDeviceId && devId) {
                    hub.ownerDeviceId = devId;
                    hub.ownerDeviceLabel = label;
                    hub.ownerPlatform = plat;
                    hub.remoteIsPlaying = true;
                  }
                }
                const incState = sanitizeAccountStateSnapshot(msg.accountState);
                if (!hub.accountState && incState && (incState.currentTrackId || incState.queue.length > 0)) {
                  hub.accountState = incState;
                  hub.syncVersion = Math.max(1, hub.syncVersion + 1);
                  hub.updatedAt = now;
                }
                sendJson(ws, {
                  type: 'playback:snapshot',
                  ...buildSnapshotPayload(hub),
                });
                if (devId && devId !== prevId) {
                  broadcastHub(
                    hub,
                    {
                      type: 'playback:devices',
                      ...buildSnapshotPayload(hub),
                    },
                    meta
                  );
                }
                return;
              }

              const devId = sanitizeDeviceId(msg.deviceId) || meta.deviceId;
              if (!devId) return;
              meta.deviceId = devId;
              if (msg.platform !== undefined) {
                meta.platform = sanitizePlatform(msg.platform);
              }
              if (msg.deviceLabel !== undefined) {
                meta.deviceLabel = sanitizeDeviceLabel(
                  msg.deviceLabel,
                  meta.platform
                );
              }

              if (msg.type === 'playback:takeover') {
                const previousOwnerId = hub.ownerDeviceId;
                const incState = sanitizeAccountStateSnapshot(msg.accountState);
                if (incState) {
                  hub.accountState = incState;
                }
                hub.ownerDeviceId = devId;
                hub.ownerDeviceLabel = meta.deviceLabel;
                hub.ownerPlatform = meta.platform;
                hub.remoteIsPlaying =
                  typeof msg.isPlayingHere === 'boolean' ? msg.isPlayingHere : true;
                for (const c of hub.clients) {
                  c.isPlayingHere = c.deviceId === devId && hub.remoteIsPlaying;
                }
                hub.syncVersion += 1;
                hub.updatedAt = now;

                sendJson(ws, {
                  type: 'playback:ack',
                  ...buildSnapshotPayload(hub),
                });
                broadcastHub(
                  hub,
                  {
                    type: 'playback:ownership_changed',
                    previousOwnerDeviceId: previousOwnerId,
                    ...buildSnapshotPayload(hub),
                  },
                  meta
                );
                return;
              }

              if (msg.type === 'playback:release') {
                if (hub.ownerDeviceId === devId) {
                  hub.ownerDeviceId = null;
                  hub.ownerDeviceLabel = null;
                  hub.ownerPlatform = null;
                  hub.remoteIsPlaying = false;
                  meta.isPlayingHere = false;
                  hub.updatedAt = now;
                  broadcastHub(hub, {
                    type: 'playback:ownership_changed',
                    ...buildSnapshotPayload(hub),
                  });
                }
                return;
              }

              if (msg.type === 'playback:update') {
                const baseSyncVersion =
                  typeof msg.baseSyncVersion === 'number' &&
                  Number.isFinite(msg.baseSyncVersion)
                    ? Math.trunc(msg.baseSyncVersion)
                    : hub.syncVersion;

                // Prevent stale writes from non-owner or out-of-date clients
                if (
                  baseSyncVersion < hub.syncVersion &&
                  hub.ownerDeviceId &&
                  hub.ownerDeviceId !== devId
                ) {
                  sendJson(ws, {
                    type: 'playback:conflict',
                    ...buildSnapshotPayload(hub),
                  });
                  return;
                }

                // If another device actively owns playback and is playing, block silent takeover
                const playingHere =
                  typeof msg.isPlayingHere === 'boolean' ? msg.isPlayingHere : undefined;
                if (
                  hub.ownerDeviceId &&
                  hub.ownerDeviceId !== devId &&
                  hub.remoteIsPlaying &&
                  playingHere !== true &&
                  msg.reason !== 'queue_edit'
                ) {
                  sendJson(ws, {
                    type: 'playback:conflict',
                    ...buildSnapshotPayload(hub),
                  });
                  return;
                }

                const incState = sanitizeAccountStateSnapshot(msg.accountState);
                if (incState) {
                  hub.accountState = incState;
                }

                if (playingHere === true || !hub.ownerDeviceId || hub.ownerDeviceId === devId) {
                  if (playingHere === true || !hub.ownerDeviceId) {
                    hub.ownerDeviceId = devId;
                    hub.ownerDeviceLabel = meta.deviceLabel;
                    hub.ownerPlatform = meta.platform;
                  }
                  if (playingHere !== undefined) {
                    meta.isPlayingHere = playingHere;
                    hub.remoteIsPlaying = playingHere;
                  }
                }

                hub.syncVersion += 1;
                hub.updatedAt = now;

                sendJson(ws, {
                  type: 'playback:ack',
                  ...buildSnapshotPayload(hub),
                });
                broadcastHub(
                  hub,
                  {
                    type: 'playback:remote_state',
                    fromDeviceId: devId,
                    reason: typeof msg.reason === 'string' ? msg.reason : 'update',
                    ...buildSnapshotPayload(hub),
                  },
                  meta
                );
              }
            } catch {
              // Ignore malformed client WS messages
            }
          });

          ws.on('close', () => {
            hub.clients.delete(meta);
            const disconnectedId = meta.deviceId;
            const stillHasSameDevice = Array.from(hub.clients).some(
              (c) => c.deviceId === disconnectedId
            );
            if (!stillHasSameDevice && hub.ownerDeviceId === disconnectedId) {
              // Preserve last known accountState so another device can resume,
              // but mark active playing false when owner disconnects cleanly.
              hub.remoteIsPlaying = false;
              hub.ownerDeviceId = null;
              hub.ownerDeviceLabel = null;
              hub.ownerPlatform = null;
              hub.updatedAt = Date.now();
              broadcastHub(hub, {
                type: 'playback:ownership_changed',
                ...buildSnapshotPayload(hub),
              });
            } else {
              broadcastHub(hub, {
                type: 'playback:devices',
                ...buildSnapshotPayload(hub),
              });
            }
          });
        });
      } catch {
        if (!socket.destroyed) {
          socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
          socket.destroy();
        }
      }
    }
  );

  return wss;
}

export function notifyUserRankingsChanged(
  userId: string,
  event: {
    reason:
      | 'song_saved'
      | 'song_deleted'
      | 'album_metadata'
      | 'preferences'
      | 'review_saved'
      | 'review_deleted';
    updatedAt: number;
    canonicalTrackKey?: string | null;
    canonicalAlbumKey?: string | null;
  }
): void {
  if (!userId) return;
  const hub = userPlaybackHubs.get(userId);
  if (!hub || hub.clients.size === 0) return;
  broadcastHub(hub, {
    type: 'rankings:updated',
    reason: event.reason,
    updatedAt: event.updatedAt,
    canonicalTrackKey: event.canonicalTrackKey ?? null,
    canonicalAlbumKey: event.canonicalAlbumKey ?? null,
  });
}
