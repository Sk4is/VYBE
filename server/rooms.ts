import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { getAuthenticatedUser, getReqAuthUser, requireAuth } from './auth.ts';
import {
  db,
  roomMembers,
  roomQueue,
  rooms,
  roomVotes,
  users,
} from './db.ts';
import { parseJsonSafe } from './userData.ts';

export type RoomPresenceStatus =
  | 'connected'
  | 'waiting_playback'
  | 'playback_unavailable'
  | 'disconnected';

export interface PublicRoomParticipant {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUpdatedAt: number;
  isHost: boolean;
  status: RoomPresenceStatus;
  lastSeenAt: number;
}

export interface RoomQueueItemPayload {
  id: string;
  trackId: string;
  track: Record<string, unknown>;
  addedByUserId: string;
  addedByName: string;
  moodId: string | null;
  position: number;
  votes: number;
  votedByMe: boolean;
  createdAt: number;
}

export interface RoomStatePayload {
  id: string;
  inviteCode: string;
  title: string;
  hostUserId: string;
  isHost: boolean;
  endedAt: number | null;
  createdAt: number;
  permissions: {
    hostControlsPlayback: boolean;
    allowEveryoneSuggest: boolean;
    allowEveryoneReorder: boolean;
    votingEnabled: boolean;
  };
  playback: {
    currentTrack: Record<string, unknown> | null;
    positionMs: number;
    isPlaying: boolean;
    updatedAtServerMs: number;
    sequence: number;
  };
  participants: PublicRoomParticipant[];
  queue: RoomQueueItemPayload[];
}

const ALLOWED_REACTIONS = new Set(['heart', 'fire', 'star', 'music', 'glow']);
const roomRateBuckets = new Map<string, number[]>();

function checkRoomRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const items = (roomRateBuckets.get(key) || []).filter(
    (ts) => ts > now - windowMs
  );
  if (items.length >= maxRequests) {
    roomRateBuckets.set(key, items);
    return false;
  }
  items.push(now);
  roomRateBuckets.set(key, items);
  return true;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4, 8)}`;
}

function sanitizeRoomTitle(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return clean.slice(0, 64) || 'Sala VYBE';
}

interface WsClientMeta {
  ws: WebSocket;
  roomId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUpdatedAt: number;
  status: RoomPresenceStatus;
}

const roomClients = new Map<string, Set<WsClientMeta>>();

function getLiveStatusForMember(
  roomId: string,
  userId: string
): RoomPresenceStatus {
  const set = roomClients.get(roomId);
  if (!set) return 'disconnected';
  for (const client of set) {
    if (client.userId === userId && client.ws.readyState === 1) {
      return client.status;
    }
  }
  return 'disconnected';
}

export async function isRoomMember(
  roomId: string,
  userId: string
): Promise<boolean> {
  const rows = await db
    .select({ userId: roomMembers.userId })
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
    .limit(1);
  return Boolean(rows[0]);
}

export async function buildRoomStateForUser(
  roomId: string,
  viewerUserId: string
): Promise<RoomStatePayload | null> {
  const roomRows = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1);
  const room = roomRows[0];
  if (!room) return null;

  const [memberRows, queueRows, voteRows] = await Promise.all([
    db
      .select({
        userId: roomMembers.userId,
        lastSeenAt: roomMembers.lastSeenAt,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUpdatedAt: users.avatarUpdatedAt,
      })
      .from(roomMembers)
      .innerJoin(users, eq(users.id, roomMembers.userId))
      .where(eq(roomMembers.roomId, roomId))
      .orderBy(asc(roomMembers.joinedAt)),
    db
      .select()
      .from(roomQueue)
      .where(and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued')))
      .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt)),
    db
      .select({
        queueItemId: roomVotes.queueItemId,
        userId: roomVotes.userId,
      })
      .from(roomVotes)
      .innerJoin(roomQueue, eq(roomQueue.id, roomVotes.queueItemId))
      .where(and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued'))),
  ]);

  const participants: PublicRoomParticipant[] = memberRows.map((m) => ({
    userId: m.userId,
    displayName: m.displayName,
    avatarColor: m.avatarColor,
    avatarUpdatedAt: Number(m.avatarUpdatedAt || 0),
    isHost: m.userId === room.hostUserId,
    status: getLiveStatusForMember(roomId, m.userId),
    lastSeenAt: Number(m.lastSeenAt || 0),
  }));

  const voteStats = new Map<string, { count: number; byMe: boolean }>();
  for (const v of voteRows) {
    const cur = voteStats.get(v.queueItemId) || { count: 0, byMe: false };
    cur.count += 1;
    if (v.userId === viewerUserId) cur.byMe = true;
    voteStats.set(v.queueItemId, cur);
  }

  const queue: RoomQueueItemPayload[] = queueRows.map((q) => {
    const vs = voteStats.get(q.id);
    return {
      id: q.id,
      trackId: q.trackId,
      track: parseJsonSafe<Record<string, unknown>>(q.trackJson, {}),
      addedByUserId: q.addedByUserId,
      addedByName: q.addedByName,
      moodId: q.moodId,
      position: Number(q.position || 0),
      votes: vs?.count ?? 0,
      votedByMe: Boolean(vs?.byMe),
      createdAt: Number(q.createdAt || 0),
    };
  });

  return {
    id: room.id,
    inviteCode: room.inviteCode,
    title: room.title,
    hostUserId: room.hostUserId,
    isHost: room.hostUserId === viewerUserId,
    endedAt: room.endedAt ? Number(room.endedAt) : null,
    createdAt: Number(room.createdAt),
    permissions: {
      hostControlsPlayback: Boolean(room.hostControlsPlayback),
      allowEveryoneSuggest: Boolean(room.allowEveryoneSuggest),
      allowEveryoneReorder: Boolean(room.allowEveryoneReorder),
      votingEnabled: Boolean(room.votingEnabled),
    },
    playback: {
      currentTrack: room.currentTrackJson
        ? parseJsonSafe<Record<string, unknown> | null>(room.currentTrackJson, null)
        : null,
      positionMs: Number(room.playbackPositionMs || 0),
      isPlaying: Boolean(room.isPlaying),
      updatedAtServerMs: Number(room.playbackUpdatedAt || 0),
      sequence: Number(room.playbackSeq || 0),
    },
    participants,
    queue,
  };
}

function broadcastToRoom(
  roomId: string,
  payloadBuilder: (viewerUserId: string) => unknown
): void {
  const clients = roomClients.get(roomId);
  if (!clients || clients.size === 0) return;
  for (const client of clients) {
    if (client.ws.readyState !== 1) continue;
    try {
      const msg = JSON.stringify(payloadBuilder(client.userId));
      client.ws.send(msg);
    } catch {
      // Ignore individual broken socket sends
    }
  }
}

async function broadcastRoomSnapshot(roomId: string): Promise<void> {
  const clients = roomClients.get(roomId);
  if (!clients || clients.size === 0) return;
  await Promise.all(
    Array.from(clients).map(async (client) => {
      if (client.ws.readyState !== 1) return;
      try {
        const roomState = await buildRoomStateForUser(roomId, client.userId);
        if (client.ws.readyState === 1) {
          client.ws.send(JSON.stringify({ type: 'room:state', room: roomState }));
        }
      } catch {
        // Ignore individual broken socket sends
      }
    })
  );
}

export async function createRoomForUser(
  hostUserId: string,
  titleRaw: unknown,
  options?: {
    hostControlsPlayback?: boolean;
    allowEveryoneSuggest?: boolean;
    allowEveryoneReorder?: boolean;
    votingEnabled?: boolean;
    initialTrack?: Record<string, unknown> | null;
  }
): Promise<RoomStatePayload> {
  const now = Date.now();
  const roomId = crypto.randomUUID();
  let inviteCode = generateInviteCode();
  for (let i = 0; i < 6; i++) {
    const exists = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(eq(rooms.inviteCode, inviteCode))
      .limit(1);
    if (!exists[0]) break;
    inviteCode = generateInviteCode();
  }

  const title = sanitizeRoomTitle(titleRaw);
  const trackJson =
    options?.initialTrack && typeof options.initialTrack === 'object'
      ? JSON.stringify(options.initialTrack).slice(0, 12_000)
      : null;

  await db.transaction(async (tx) => {
    await tx.insert(rooms).values({
      id: roomId,
      inviteCode,
      title,
      hostUserId,
      hostControlsPlayback: options?.hostControlsPlayback === false ? 0 : 1,
      allowEveryoneSuggest: options?.allowEveryoneSuggest === false ? 0 : 1,
      allowEveryoneReorder: options?.allowEveryoneReorder === true ? 1 : 0,
      votingEnabled: options?.votingEnabled === false ? 0 : 1,
      currentTrackJson: trackJson,
      playbackPositionMs: 0,
      isPlaying: 0,
      playbackUpdatedAt: now,
      playbackSeq: 1,
      createdAt: now,
    });

    await tx.insert(roomMembers).values({
      roomId,
      userId: hostUserId,
      joinedAt: now,
      lastSeenAt: now,
    });
  });

  return (await buildRoomStateForUser(roomId, hostUserId))!;
}

export async function joinRoomByInvite(
  userId: string,
  inviteCodeRaw: string
): Promise<
  | { ok: true; room: RoomStatePayload }
  | { ok: false; status: number; code: string; message: string }
> {
  const code = inviteCodeRaw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!code || code.length < 4) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INVITE',
      message: 'Please enter a valid room invite code.',
    };
  }

  const found = await db
    .select()
    .from(rooms)
    .where(eq(rooms.inviteCode, code))
    .limit(1);
  const room = found[0];

  if (!room) {
    return {
      ok: false,
      status: 404,
      code: 'ROOM_NOT_FOUND',
      message: 'No listening room matches that invite code.',
    };
  }
  if (room.endedAt) {
    return {
      ok: false,
      status: 410,
      code: 'ROOM_ENDED',
      message: 'This listening room has ended.',
    };
  }

  const now = Date.now();
  await db
    .insert(roomMembers)
    .values({
      roomId: room.id,
      userId,
      joinedAt: now,
      lastSeenAt: now,
    })
    .onConflictDoUpdate({
      target: [roomMembers.roomId, roomMembers.userId],
      set: { lastSeenAt: now },
    });

  await broadcastRoomSnapshot(room.id);
  return { ok: true, room: (await buildRoomStateForUser(room.id, userId))! };
}

export function registerRoomRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.get('/api/rooms', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const rows = await db
        .select({ id: rooms.id })
        .from(rooms)
        .innerJoin(roomMembers, eq(roomMembers.roomId, rooms.id))
        .where(
          and(eq(roomMembers.userId, authUser.id), isNull(rooms.endedAt))
        )
        .orderBy(desc(roomMembers.lastSeenAt))
        .limit(20);

      const states = await Promise.all(
        rows.map((r) => buildRoomStateForUser(r.id, authUser.id))
      );
      res.json({
        rooms: states.filter((r): r is RoomStatePayload => Boolean(r)),
      });
    } catch (err) {
      console.error(
        `[VYBE Rooms] GET /api/rooms failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to load rooms.' });
    }
  });

  app.post('/api/rooms', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    if (!checkRoomRateLimit(`room-create:${authUser.id}`, 10, 60_000)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many rooms created recently. Please wait a moment.',
      });
      return;
    }

    const body = (req.body || {}) as {
      title?: unknown;
      hostControlsPlayback?: unknown;
      allowEveryoneSuggest?: unknown;
      allowEveryoneReorder?: unknown;
      votingEnabled?: unknown;
      initialTrack?: unknown;
    };

    try {
      const room = await createRoomForUser(authUser.id, body.title, {
        hostControlsPlayback: body.hostControlsPlayback !== false,
        allowEveryoneSuggest: body.allowEveryoneSuggest !== false,
        allowEveryoneReorder: body.allowEveryoneReorder === true,
        votingEnabled: body.votingEnabled !== false,
        initialTrack:
          body.initialTrack &&
          typeof body.initialTrack === 'object' &&
          !Array.isArray(body.initialTrack)
            ? (body.initialTrack as Record<string, unknown>)
            : null,
      });
      res.status(201).json({ room });
    } catch (err) {
      console.error(
        `[VYBE Rooms] POST /api/rooms failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to create room.' });
    }
  });

  app.post('/api/rooms/join', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as { inviteCode?: unknown };
    const code = typeof body.inviteCode === 'string' ? body.inviteCode : '';
    try {
      const joined = await joinRoomByInvite(authUser.id, code);
      if (!joined.ok) {
        res
          .status(joined.status)
          .json({ error: joined.code, message: joined.message });
        return;
      }
      res.json({ room: joined.room });
    } catch (err) {
      console.error(
        `[VYBE Rooms] POST /api/rooms/join failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to join room.' });
    }
  });

  app.get('/api/rooms/:id', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    try {
      if (!roomId || !(await isRoomMember(roomId, authUser.id))) {
        res.status(403).json({
          error: 'ROOM_ACCESS_DENIED',
          message: 'Join this private room via invite before viewing it.',
        });
        return;
      }
      const room = await buildRoomStateForUser(roomId, authUser.id);
      if (!room) {
        res
          .status(404)
          .json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
        return;
      }
      res.json({ room });
    } catch (err) {
      console.error(
        `[VYBE Rooms] GET /api/rooms/${roomId} failed:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to load room.' });
    }
  });

  app.patch(
    '/api/rooms/:id/settings',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        const found = await db
          .select()
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const room = found[0];
        if (!room) {
          res
            .status(404)
            .json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (room.hostUserId !== authUser.id) {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Only the room host can update room permissions.',
          });
          return;
        }

        const body = (req.body || {}) as {
          title?: unknown;
          hostControlsPlayback?: unknown;
          allowEveryoneSuggest?: unknown;
          allowEveryoneReorder?: unknown;
          votingEnabled?: unknown;
        };

        const nextTitle =
          body.title !== undefined ? sanitizeRoomTitle(body.title) : room.title;
        const hostControlsPlayback =
          typeof body.hostControlsPlayback === 'boolean'
            ? body.hostControlsPlayback
              ? 1
              : 0
            : room.hostControlsPlayback;
        const allowEveryoneSuggest =
          typeof body.allowEveryoneSuggest === 'boolean'
            ? body.allowEveryoneSuggest
              ? 1
              : 0
            : room.allowEveryoneSuggest;
        const allowEveryoneReorder =
          typeof body.allowEveryoneReorder === 'boolean'
            ? body.allowEveryoneReorder
              ? 1
              : 0
            : room.allowEveryoneReorder;
        const votingEnabled =
          typeof body.votingEnabled === 'boolean'
            ? body.votingEnabled
              ? 1
              : 0
            : room.votingEnabled;

        await db
          .update(rooms)
          .set({
            title: nextTitle,
            hostControlsPlayback,
            allowEveryoneSuggest,
            allowEveryoneReorder,
            votingEnabled,
          })
          .where(eq(rooms.id, roomId));

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] PATCH /api/rooms/${roomId}/settings failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res
          .status(500)
          .json({ error: 'DATABASE_ERROR', message: 'Failed to update settings.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/leave',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        await db
          .delete(roomMembers)
          .where(
            and(
              eq(roomMembers.roomId, roomId),
              eq(roomMembers.userId, authUser.id)
            )
          );
        const set = roomClients.get(roomId);
        if (set) {
          for (const client of Array.from(set)) {
            if (client.userId === authUser.id) {
              set.delete(client);
              try {
                client.ws.close(1000, 'Left room');
              } catch {
                // Ignore close failure
              }
            }
          }
        }
        await broadcastRoomSnapshot(roomId);
        res.json({ ok: true });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/leave failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to leave room.' });
      }
    }
  );

  app.post('/api/rooms/:id/end', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    try {
      const found = await db
        .select()
        .from(rooms)
        .where(eq(rooms.id, roomId))
        .limit(1);
      const room = found[0];
      if (!room) {
        res
          .status(404)
          .json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
        return;
      }
      if (room.hostUserId !== authUser.id) {
        res.status(403).json({
          error: 'HOST_ONLY',
          message: 'Only the room host can end this room.',
        });
        return;
      }

      const now = Date.now();
      await db
        .update(rooms)
        .set({ endedAt: now, isPlaying: 0 })
        .where(eq(rooms.id, roomId));
      broadcastToRoom(roomId, () => ({
        type: 'room:ended',
        roomId,
        endedAt: now,
      }));
      res.json({ ok: true, endedAt: now });
    } catch (err) {
      console.error(
        `[VYBE Rooms] POST /api/rooms/${roomId}/end failed:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to end room.' });
    }
  });

  app.post(
    '/api/rooms/:id/queue',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a member of this room.',
          });
          return;
        }
        if (!checkRoomRateLimit(`room-q:${authUser.id}`, 30, 60_000)) {
          res.status(429).json({
            error: 'RATE_LIMITED',
            message: 'Too many queue additions. Please wait a moment.',
          });
          return;
        }

        const found = await db
          .select()
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const room = found[0];
        if (!room || room.endedAt) {
          res
            .status(404)
            .json({ error: 'ROOM_NOT_FOUND', message: 'Room unavailable.' });
          return;
        }
        if (!room.allowEveryoneSuggest && room.hostUserId !== authUser.id) {
          res.status(403).json({
            error: 'QUEUE_PERMISSION_DENIED',
            message: 'Only the host can add tracks in this room.',
          });
          return;
        }

        const body = (req.body || {}) as {
          track?: Record<string, unknown>;
          moodId?: unknown;
        };
        const track = body.track;
        const trackId = typeof track?.id === 'string' ? track.id.trim() : '';
        const title =
          typeof track?.title === 'string' ? track.title.trim() : '';
        if (!track || !trackId || !title) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'Valid track object is required.',
          });
          return;
        }

        const maxPosRows = await db
          .select({
            maxPos: sql<number>`COALESCE(MAX(${roomQueue.position}), -1)::int`,
          })
          .from(roomQueue)
          .where(
            and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued'))
          );
        const nextPos = Number(maxPosRows[0]?.maxPos ?? -1) + 1;
        const moodId =
          typeof body.moodId === 'string' && body.moodId.trim()
            ? body.moodId.trim().slice(0, 32)
            : null;

        await db.insert(roomQueue).values({
          id: crypto.randomUUID(),
          roomId,
          trackId: trackId.slice(0, 160),
          trackJson: JSON.stringify(track).slice(0, 12_000),
          addedByUserId: authUser.id,
          addedByName: authUser.displayName,
          moodId,
          position: nextPos,
          status: 'queued',
          createdAt: Date.now(),
        });

        await broadcastRoomSnapshot(roomId);
        res
          .status(201)
          .json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to queue track.' });
      }
    }
  );

  app.delete(
    '/api/rooms/:id/queue/:itemId',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      const itemId = String(req.params.itemId || '').trim();
      try {
        const [roomRows, itemRows] = await Promise.all([
          db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1),
          db
            .select({ addedByUserId: roomQueue.addedByUserId })
            .from(roomQueue)
            .where(
              and(eq(roomQueue.id, itemId), eq(roomQueue.roomId, roomId))
            )
            .limit(1),
        ]);
        const room = roomRows[0];
        if (!room) {
          res
            .status(404)
            .json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        const item = itemRows[0];
        if (!item) {
          res
            .status(404)
            .json({ error: 'ITEM_NOT_FOUND', message: 'Queue item not found.' });
          return;
        }

        const canRemove =
          room.hostUserId === authUser.id ||
          item.addedByUserId === authUser.id ||
          Boolean(room.allowEveryoneReorder);
        if (!canRemove) {
          res.status(403).json({
            error: 'PERMISSION_DENIED',
            message:
              'Only the host or the member who suggested this track can remove it.',
          });
          return;
        }

        await db
          .update(roomQueue)
          .set({ status: 'removed' })
          .where(eq(roomQueue.id, itemId));
        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] DELETE /api/rooms/${roomId}/queue/${itemId} failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to remove item.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/queue/:itemId/vote',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      const itemId = String(req.params.itemId || '').trim();
      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }
        const roomRows = await db
          .select()
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const room = roomRows[0];
        if (!room || room.endedAt || !room.votingEnabled) {
          res.status(400).json({
            error: 'VOTING_DISABLED',
            message: 'Voting is disabled in this room.',
          });
          return;
        }

        const existing = await db
          .select({ queueItemId: roomVotes.queueItemId })
          .from(roomVotes)
          .where(
            and(
              eq(roomVotes.queueItemId, itemId),
              eq(roomVotes.userId, authUser.id)
            )
          )
          .limit(1);

        if (existing[0]) {
          await db
            .delete(roomVotes)
            .where(
              and(
                eq(roomVotes.queueItemId, itemId),
                eq(roomVotes.userId, authUser.id)
              )
            );
        } else {
          await db
            .insert(roomVotes)
            .values({
              queueItemId: itemId,
              userId: authUser.id,
              createdAt: Date.now(),
            })
            .onConflictDoNothing();
        }

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/${itemId}/vote failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to vote.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/queue/reorder',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }
        const roomRows = await db
          .select()
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const room = roomRows[0];
        if (
          !room ||
          (!room.allowEveryoneReorder && room.hostUserId !== authUser.id)
        ) {
          res.status(403).json({
            error: 'PERMISSION_DENIED',
            message: 'Queue reordering is limited to the host.',
          });
          return;
        }
        const body = (req.body || {}) as { orderedIds?: unknown };
        if (!Array.isArray(body.orderedIds)) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'orderedIds array required.',
          });
          return;
        }
        const orderedIds: unknown[] = body.orderedIds;
        await db.transaction(async (tx) => {
          for (let idx = 0; idx < orderedIds.length; idx++) {
            const id = orderedIds[idx];
            if (typeof id === 'string') {
              await tx
                .update(roomQueue)
                .set({ position: idx })
                .where(
                  and(
                    eq(roomQueue.id, id),
                    eq(roomQueue.roomId, roomId),
                    eq(roomQueue.status, 'queued')
                  )
                );
            }
          }
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/reorder failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to reorder queue.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/playback',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }
        const roomRows = await db
          .select()
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const room = roomRows[0];
        if (!room || room.endedAt) {
          res
            .status(404)
            .json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (room.hostControlsPlayback && room.hostUserId !== authUser.id) {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Playback is controlled by the room host.',
          });
          return;
        }

        const body = (req.body || {}) as {
          track?: Record<string, unknown> | null;
          positionMs?: unknown;
          isPlaying?: unknown;
          consumeQueueItemId?: unknown;
        };

        const nextTrackJson =
          body.track === null
            ? null
            : body.track &&
                typeof body.track === 'object' &&
                !Array.isArray(body.track)
              ? JSON.stringify(body.track).slice(0, 12_000)
              : room.currentTrackJson;
        const positionMs =
          typeof body.positionMs === 'number' &&
          Number.isFinite(body.positionMs) &&
          body.positionMs >= 0
            ? Math.min(86_400_000, Math.round(body.positionMs))
            : room.playbackPositionMs;
        const isPlaying =
          typeof body.isPlaying === 'boolean'
            ? body.isPlaying
              ? 1
              : 0
            : room.isPlaying;
        const now = Date.now();
        const nextSeq = Number(room.playbackSeq || 0) + 1;

        await db
          .update(rooms)
          .set({
            currentTrackJson: nextTrackJson,
            playbackPositionMs: positionMs,
            isPlaying,
            playbackUpdatedAt: now,
            playbackSeq: nextSeq,
          })
          .where(eq(rooms.id, roomId));

        if (
          typeof body.consumeQueueItemId === 'string' &&
          body.consumeQueueItemId.trim()
        ) {
          await db
            .update(roomQueue)
            .set({ status: 'played' })
            .where(
              and(
                eq(roomQueue.id, body.consumeQueueItemId.trim()),
                eq(roomQueue.roomId, roomId)
              )
            );
        }

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/playback failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to sync playback.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/reaction',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const roomId = String(req.params.id || '').trim();
      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }
        if (!checkRoomRateLimit(`room-react:${roomId}:${authUser.id}`, 8, 5000)) {
          res.status(429).json({
            error: 'RATE_LIMITED',
            message: 'Slow down reactions slightly.',
          });
          return;
        }
        const body = (req.body || {}) as { kind?: unknown };
        const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
        if (!ALLOWED_REACTIONS.has(kind)) {
          res
            .status(400)
            .json({ error: 'INVALID_REACTION', message: 'Unknown reaction.' });
          return;
        }

        const reaction = {
          id: crypto.randomUUID(),
          kind,
          userId: authUser.id,
          displayName: authUser.displayName,
          createdAt: Date.now(),
        };
        broadcastToRoom(roomId, () => ({ type: 'room:reaction', reaction }));
        res.json({ ok: true, reaction });
      } catch (err) {
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/reaction failed:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to send reaction.' });
      }
    }
  );
}

export function attachRoomWebSocketServer(
  httpServer: {
    on: (
      event: 'upgrade',
      listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
    ) => unknown;
  },
  isAllowedOriginFn: (origin: string, req: Request) => boolean
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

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

      if (parsed.pathname !== '/ws/rooms') {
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
        const roomId = (parsed.searchParams.get('roomId') || '').trim();
        if (
          !authUser ||
          !roomId ||
          !(await isRoomMember(roomId, authUser.id))
        ) {
          if (!socket.destroyed) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
          }
          return;
        }

        const roomRows = await db
          .select({ endedAt: rooms.endedAt })
          .from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1);
        const roomRow = roomRows[0];
        if (!roomRow || roomRow.endedAt) {
          if (!socket.destroyed) {
            socket.write('HTTP/1.1 410 Gone\r\n\r\n');
            socket.destroy();
          }
          return;
        }

        if (socket.destroyed) return;

        wss.handleUpgrade(req, socket, head, (ws) => {
          const meta: WsClientMeta = {
            ws,
            roomId,
            userId: authUser.id,
            displayName: authUser.displayName,
            avatarColor: authUser.avatarColor,
            avatarUpdatedAt: authUser.avatarUpdatedAt,
            status: 'connected',
          };

          let set = roomClients.get(roomId);
          if (!set) {
            set = new Set();
            roomClients.set(roomId, set);
          }
          set.add(meta);

          void db
            .update(roomMembers)
            .set({ lastSeenAt: Date.now() })
            .where(
              and(
                eq(roomMembers.roomId, roomId),
                eq(roomMembers.userId, authUser.id)
              )
            )
            .then(() => broadcastRoomSnapshot(roomId))
            .catch(() => {});

          ws.on('message', (rawData) => {
            try {
              const msg = JSON.parse(rawData.toString('utf8')) as {
                type?: unknown;
                status?: unknown;
              };
              if (msg.type === 'presence') {
                const st = msg.status;
                if (
                  st === 'connected' ||
                  st === 'waiting_playback' ||
                  st === 'playback_unavailable'
                ) {
                  meta.status = st;
                  void db
                    .update(roomMembers)
                    .set({ lastSeenAt: Date.now() })
                    .where(
                      and(
                        eq(roomMembers.roomId, roomId),
                        eq(roomMembers.userId, authUser.id)
                      )
                    )
                    .then(() => broadcastRoomSnapshot(roomId))
                    .catch(() => {});
                }
              } else if (msg.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong', serverMs: Date.now() }));
              }
            } catch {
              // Ignore malformed client WS messages
            }
          });

          ws.on('close', () => {
            const curSet = roomClients.get(roomId);
            if (curSet) {
              curSet.delete(meta);
              if (curSet.size === 0) roomClients.delete(roomId);
            }
            void broadcastRoomSnapshot(roomId);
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
