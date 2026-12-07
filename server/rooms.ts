import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { getAuthenticatedUser, getReqAuthUser, requireAuth } from './auth.ts';
import { getDb, type DbRoomRow } from './db.ts';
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
  const items = (roomRateBuckets.get(key) || []).filter((ts) => ts > now - windowMs);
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

export function isRoomMember(roomId: string, userId: string): boolean {
  const db = getDb();
  const row = db
    .prepare('SELECT 1 AS ok FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(roomId, userId) as { ok?: number } | undefined;
  return Boolean(row?.ok);
}

export function buildRoomStateForUser(
  roomId: string,
  viewerUserId: string
): RoomStatePayload | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
    | DbRoomRow
    | undefined;
  if (!room) return null;

  const memberRows = db
    .prepare(
      `SELECT m.user_id, m.last_seen_at, u.display_name, u.avatar_color, u.avatar_updated_at
       FROM room_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.room_id = ?
       ORDER BY m.joined_at ASC`
    )
    .all(roomId) as Array<{
    user_id: string;
    last_seen_at: number;
    display_name: string;
    avatar_color: string;
    avatar_updated_at: number;
  }>;

  // Deliberately NEVER include user email in participant objects
  const participants: PublicRoomParticipant[] = memberRows.map((m) => ({
    userId: m.user_id,
    displayName: m.display_name,
    avatarColor: m.avatar_color,
    avatarUpdatedAt: Number(m.avatar_updated_at || 0),
    isHost: m.user_id === room.host_user_id,
    status: getLiveStatusForMember(roomId, m.user_id),
    lastSeenAt: Number(m.last_seen_at || 0),
  }));

  const queueRows = db
    .prepare(
      `SELECT q.id, q.track_id, q.track_json, q.added_by_user_id, q.added_by_name,
              q.mood_id, q.position, q.created_at,
              COUNT(v.user_id) AS vote_count,
              MAX(CASE WHEN v.user_id = ? THEN 1 ELSE 0 END) AS voted_by_me
       FROM room_queue q
       LEFT JOIN room_votes v ON v.queue_item_id = q.id
       WHERE q.room_id = ? AND q.status = 'queued'
       GROUP BY q.id
       ORDER BY q.position ASC, q.created_at ASC`
    )
    .all(viewerUserId, roomId) as Array<{
    id: string;
    track_id: string;
    track_json: string;
    added_by_user_id: string;
    added_by_name: string;
    mood_id: string | null;
    position: number;
    created_at: number;
    vote_count: number;
    voted_by_me: number;
  }>;

  const queue: RoomQueueItemPayload[] = queueRows.map((q) => ({
    id: q.id,
    trackId: q.track_id,
    track: parseJsonSafe<Record<string, unknown>>(q.track_json, {}),
    addedByUserId: q.added_by_user_id,
    addedByName: q.added_by_name,
    moodId: q.mood_id,
    position: Number(q.position || 0),
    votes: Number(q.vote_count || 0),
    votedByMe: Number(q.voted_by_me || 0) > 0,
    createdAt: Number(q.created_at || 0),
  }));

  return {
    id: room.id,
    inviteCode: room.invite_code,
    title: room.title,
    hostUserId: room.host_user_id,
    isHost: room.host_user_id === viewerUserId,
    endedAt: room.ended_at ? Number(room.ended_at) : null,
    createdAt: Number(room.created_at),
    permissions: {
      hostControlsPlayback: Boolean(room.host_controls_playback),
      allowEveryoneSuggest: Boolean(room.allow_everyone_suggest),
      allowEveryoneReorder: Boolean(room.allow_everyone_reorder),
      votingEnabled: Boolean(room.voting_enabled),
    },
    playback: {
      currentTrack: room.current_track_json
        ? parseJsonSafe<Record<string, unknown> | null>(room.current_track_json, null)
        : null,
      positionMs: Number(room.playback_position_ms || 0),
      isPlaying: Boolean(room.is_playing),
      updatedAtServerMs: Number(room.playback_updated_at || 0),
      sequence: Number(room.playback_seq || 0),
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

function broadcastRoomSnapshot(roomId: string): void {
  broadcastToRoom(roomId, (viewerUserId) => ({
    type: 'room:state',
    room: buildRoomStateForUser(roomId, viewerUserId),
  }));
}

export function createRoomForUser(
  hostUserId: string,
  titleRaw: unknown,
  options?: {
    hostControlsPlayback?: boolean;
    allowEveryoneSuggest?: boolean;
    allowEveryoneReorder?: boolean;
    votingEnabled?: boolean;
    initialTrack?: Record<string, unknown> | null;
  }
): RoomStatePayload {
  const db = getDb();
  const now = Date.now();
  const roomId = crypto.randomUUID();
  let inviteCode = generateInviteCode();
  for (let i = 0; i < 6; i++) {
    const exists = db
      .prepare('SELECT id FROM rooms WHERE invite_code = ?')
      .get(inviteCode);
    if (!exists) break;
    inviteCode = generateInviteCode();
  }

  const title = sanitizeRoomTitle(titleRaw);
  const trackJson =
    options?.initialTrack && typeof options.initialTrack === 'object'
      ? JSON.stringify(options.initialTrack).slice(0, 12_000)
      : null;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO rooms (
         id, invite_code, title, host_user_id,
         host_controls_playback, allow_everyone_suggest, allow_everyone_reorder, voting_enabled,
         current_track_json, playback_position_ms, is_playing, playback_updated_at, playback_seq,
         created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1, ?)`
    ).run(
      roomId,
      inviteCode,
      title,
      hostUserId,
      options?.hostControlsPlayback === false ? 0 : 1,
      options?.allowEveryoneSuggest === false ? 0 : 1,
      options?.allowEveryoneReorder === true ? 1 : 0,
      options?.votingEnabled === false ? 0 : 1,
      trackJson,
      now,
      now
    );

    db.prepare(
      `INSERT INTO room_members (room_id, user_id, joined_at, last_seen_at)
       VALUES (?, ?, ?, ?)`
    ).run(roomId, hostUserId, now, now);
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    throw err;
  }

  return buildRoomStateForUser(roomId, hostUserId)!;
}

export function joinRoomByInvite(
  userId: string,
  inviteCodeRaw: string
):
  | { ok: true; room: RoomStatePayload }
  | { ok: false; status: number; code: string; message: string } {
  const code = inviteCodeRaw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!code || code.length < 4) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INVITE',
      message: 'Please enter a valid room invite code.',
    };
  }

  const db = getDb();
  const room = db
    .prepare('SELECT * FROM rooms WHERE invite_code = ?')
    .get(code) as DbRoomRow | undefined;

  if (!room) {
    return {
      ok: false,
      status: 404,
      code: 'ROOM_NOT_FOUND',
      message: 'No listening room matches that invite code.',
    };
  }
  if (room.ended_at) {
    return {
      ok: false,
      status: 410,
      code: 'ROOM_ENDED',
      message: 'This listening room has ended.',
    };
  }

  const now = Date.now();
  db.prepare(
    `INSERT INTO room_members (room_id, user_id, joined_at, last_seen_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(room_id, user_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`
  ).run(room.id, userId, now, now);

  broadcastRoomSnapshot(room.id);
  return { ok: true, room: buildRoomStateForUser(room.id, userId)! };
}

export function registerRoomRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.get('/api/rooms', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT r.id
         FROM rooms r
         JOIN room_members m ON m.room_id = r.id
         WHERE m.user_id = ? AND r.ended_at IS NULL
         ORDER BY m.last_seen_at DESC
         LIMIT 20`
      )
      .all(authUser.id) as Array<{ id: string }>;
    const rooms = rows
      .map((r) => buildRoomStateForUser(r.id, authUser.id))
      .filter((r): r is RoomStatePayload => Boolean(r));
    res.json({ rooms });
  });

  app.post('/api/rooms', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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

    const room = createRoomForUser(authUser.id, body.title, {
      hostControlsPlayback: body.hostControlsPlayback !== false,
      allowEveryoneSuggest: body.allowEveryoneSuggest !== false,
      allowEveryoneReorder: body.allowEveryoneReorder === true,
      votingEnabled: body.votingEnabled !== false,
      initialTrack:
        body.initialTrack && typeof body.initialTrack === 'object' && !Array.isArray(body.initialTrack)
          ? (body.initialTrack as Record<string, unknown>)
          : null,
    });
    res.status(201).json({ room });
  });

  app.post('/api/rooms/join', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as { inviteCode?: unknown };
    const code = typeof body.inviteCode === 'string' ? body.inviteCode : '';
    const joined = joinRoomByInvite(authUser.id, code);
    if (!joined.ok) {
      res.status(joined.status).json({ error: joined.code, message: joined.message });
      return;
    }
    res.json({ room: joined.room });
  });

  app.get('/api/rooms/:id', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    if (!roomId || !isRoomMember(roomId, authUser.id)) {
      res.status(403).json({
        error: 'ROOM_ACCESS_DENIED',
        message: 'Join this private room via invite before viewing it.',
      });
      return;
    }
    const room = buildRoomStateForUser(roomId, authUser.id);
    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    res.json({ room });
  });

  app.patch('/api/rooms/:id/settings', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    if (room.host_user_id !== authUser.id) {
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

    const nextTitle = body.title !== undefined ? sanitizeRoomTitle(body.title) : room.title;
    const hostControlsPlayback =
      typeof body.hostControlsPlayback === 'boolean'
        ? body.hostControlsPlayback
          ? 1
          : 0
        : room.host_controls_playback;
    const allowEveryoneSuggest =
      typeof body.allowEveryoneSuggest === 'boolean'
        ? body.allowEveryoneSuggest
          ? 1
          : 0
        : room.allow_everyone_suggest;
    const allowEveryoneReorder =
      typeof body.allowEveryoneReorder === 'boolean'
        ? body.allowEveryoneReorder
          ? 1
          : 0
        : room.allow_everyone_reorder;
    const votingEnabled =
      typeof body.votingEnabled === 'boolean'
        ? body.votingEnabled
          ? 1
          : 0
        : room.voting_enabled;

    db.prepare(
      `UPDATE rooms
       SET title = ?, host_controls_playback = ?, allow_everyone_suggest = ?,
           allow_everyone_reorder = ?, voting_enabled = ?
       WHERE id = ?`
    ).run(
      nextTitle,
      hostControlsPlayback,
      allowEveryoneSuggest,
      allowEveryoneReorder,
      votingEnabled,
      roomId
    );

    broadcastRoomSnapshot(roomId);
    res.json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.post('/api/rooms/:id/leave', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    const db = getDb();
    db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(
      roomId,
      authUser.id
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
    broadcastRoomSnapshot(roomId);
    res.json({ ok: true });
  });

  app.post('/api/rooms/:id/end', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    if (room.host_user_id !== authUser.id) {
      res.status(403).json({
        error: 'HOST_ONLY',
        message: 'Only the room host can end this room.',
      });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE rooms SET ended_at = ?, is_playing = 0 WHERE id = ?').run(now, roomId);
    broadcastToRoom(roomId, () => ({ type: 'room:ended', roomId, endedAt: now }));
    res.json({ ok: true, endedAt: now });
  });

  app.post('/api/rooms/:id/queue', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    if (!isRoomMember(roomId, authUser.id)) {
      res.status(403).json({ error: 'ROOM_ACCESS_DENIED', message: 'Not a member of this room.' });
      return;
    }
    if (!checkRoomRateLimit(`room-q:${authUser.id}`, 30, 60_000)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many queue additions. Please wait a moment.',
      });
      return;
    }

    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room || room.ended_at) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room unavailable.' });
      return;
    }
    if (!room.allow_everyone_suggest && room.host_user_id !== authUser.id) {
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
    const title = typeof track?.title === 'string' ? track.title.trim() : '';
    if (!track || !trackId || !title) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Valid track object is required.' });
      return;
    }

    const maxPosRow = db
      .prepare("SELECT COALESCE(MAX(position), -1) AS max_pos FROM room_queue WHERE room_id = ? AND status = 'queued'")
      .get(roomId) as { max_pos?: number } | undefined;
    const nextPos = Number(maxPosRow?.max_pos ?? -1) + 1;
    const moodId =
      typeof body.moodId === 'string' && body.moodId.trim()
        ? body.moodId.trim().slice(0, 32)
        : null;

    db.prepare(
      `INSERT INTO room_queue (
         id, room_id, track_id, track_json, added_by_user_id, added_by_name,
         mood_id, position, status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`
    ).run(
      crypto.randomUUID(),
      roomId,
      trackId.slice(0, 160),
      JSON.stringify(track).slice(0, 12_000),
      authUser.id,
      authUser.displayName,
      moodId,
      nextPos,
      Date.now()
    );

    broadcastRoomSnapshot(roomId);
    res.status(201).json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.delete('/api/rooms/:id/queue/:itemId', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    const itemId = String(req.params.itemId || '').trim();
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    const item = db
      .prepare('SELECT * FROM room_queue WHERE id = ? AND room_id = ?')
      .get(itemId, roomId) as { added_by_user_id: string } | undefined;
    if (!item) {
      res.status(404).json({ error: 'ITEM_NOT_FOUND', message: 'Queue item not found.' });
      return;
    }

    const canRemove =
      room.host_user_id === authUser.id ||
      item.added_by_user_id === authUser.id ||
      Boolean(room.allow_everyone_reorder);
    if (!canRemove) {
      res.status(403).json({
        error: 'PERMISSION_DENIED',
        message: 'Only the host or the member who suggested this track can remove it.',
      });
      return;
    }

    db.prepare("UPDATE room_queue SET status = 'removed' WHERE id = ?").run(itemId);
    broadcastRoomSnapshot(roomId);
    res.json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.post('/api/rooms/:id/queue/:itemId/vote', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    const itemId = String(req.params.itemId || '').trim();
    if (!isRoomMember(roomId, authUser.id)) {
      res.status(403).json({ error: 'ROOM_ACCESS_DENIED', message: 'Not a room member.' });
      return;
    }
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room || room.ended_at || !room.voting_enabled) {
      res.status(400).json({ error: 'VOTING_DISABLED', message: 'Voting is disabled in this room.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 AS ok FROM room_votes WHERE queue_item_id = ? AND user_id = ?')
      .get(itemId, authUser.id) as { ok?: number } | undefined;
    if (existing?.ok) {
      db.prepare('DELETE FROM room_votes WHERE queue_item_id = ? AND user_id = ?').run(
        itemId,
        authUser.id
      );
    } else {
      db.prepare(
        'INSERT INTO room_votes (queue_item_id, user_id, created_at) VALUES (?, ?, ?)'
      ).run(itemId, authUser.id, Date.now());
    }

    broadcastRoomSnapshot(roomId);
    res.json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.post('/api/rooms/:id/queue/reorder', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    if (!isRoomMember(roomId, authUser.id)) {
      res.status(403).json({ error: 'ROOM_ACCESS_DENIED', message: 'Not a room member.' });
      return;
    }
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room || (!room.allow_everyone_reorder && room.host_user_id !== authUser.id)) {
      res.status(403).json({
        error: 'PERMISSION_DENIED',
        message: 'Queue reordering is limited to the host.',
      });
      return;
    }
    const body = (req.body || {}) as { orderedIds?: unknown };
    if (!Array.isArray(body.orderedIds)) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'orderedIds array required.' });
      return;
    }
    const stmt = db.prepare(
      "UPDATE room_queue SET position = ? WHERE id = ? AND room_id = ? AND status = 'queued'"
    );
    body.orderedIds.forEach((id, idx) => {
      if (typeof id === 'string') stmt.run(idx, id, roomId);
    });

    broadcastRoomSnapshot(roomId);
    res.json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.post('/api/rooms/:id/playback', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    if (!isRoomMember(roomId, authUser.id)) {
      res.status(403).json({ error: 'ROOM_ACCESS_DENIED', message: 'Not a room member.' });
      return;
    }
    const db = getDb();
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | DbRoomRow
      | undefined;
    if (!room || room.ended_at) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    if (room.host_controls_playback && room.host_user_id !== authUser.id) {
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
        : body.track && typeof body.track === 'object' && !Array.isArray(body.track)
          ? JSON.stringify(body.track).slice(0, 12_000)
          : room.current_track_json;
    const positionMs =
      typeof body.positionMs === 'number' && Number.isFinite(body.positionMs) && body.positionMs >= 0
        ? Math.min(86_400_000, Math.round(body.positionMs))
        : room.playback_position_ms;
    const isPlaying =
      typeof body.isPlaying === 'boolean' ? (body.isPlaying ? 1 : 0) : room.is_playing;
    const now = Date.now();
    const nextSeq = Number(room.playback_seq || 0) + 1;

    db.prepare(
      `UPDATE rooms
       SET current_track_json = ?, playback_position_ms = ?, is_playing = ?,
           playback_updated_at = ?, playback_seq = ?
       WHERE id = ?`
    ).run(nextTrackJson, positionMs, isPlaying, now, nextSeq, roomId);

    if (typeof body.consumeQueueItemId === 'string' && body.consumeQueueItemId.trim()) {
      db.prepare("UPDATE room_queue SET status = 'played' WHERE id = ? AND room_id = ?").run(
        body.consumeQueueItemId.trim(),
        roomId
      );
    }

    broadcastRoomSnapshot(roomId);
    res.json({ room: buildRoomStateForUser(roomId, authUser.id) });
  });

  app.post('/api/rooms/:id/reaction', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const roomId = String(req.params.id || '').trim();
    if (!isRoomMember(roomId, authUser.id)) {
      res.status(403).json({ error: 'ROOM_ACCESS_DENIED', message: 'Not a room member.' });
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
      res.status(400).json({ error: 'INVALID_REACTION', message: 'Unknown reaction.' });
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
  });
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

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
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

    const authUser = getAuthenticatedUser(expressLikeReq);
    const roomId = (parsed.searchParams.get('roomId') || '').trim();
    if (!authUser || !roomId || !isRoomMember(roomId, authUser.id)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const db = getDb();
    const roomRow = db.prepare('SELECT ended_at FROM rooms WHERE id = ?').get(roomId) as
      | { ended_at?: number | null }
      | undefined;
    if (!roomRow || roomRow.ended_at) {
      socket.write('HTTP/1.1 410 Gone\r\n\r\n');
      socket.destroy();
      return;
    }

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
      db.prepare('UPDATE room_members SET last_seen_at = ? WHERE room_id = ? AND user_id = ?').run(
        Date.now(),
        roomId,
        authUser.id
      );

      broadcastRoomSnapshot(roomId);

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
              db.prepare(
                'UPDATE room_members SET last_seen_at = ? WHERE room_id = ? AND user_id = ?'
              ).run(Date.now(), roomId, authUser.id);
              broadcastRoomSnapshot(roomId);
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
        broadcastRoomSnapshot(roomId);
      });
    });
  });

  return wss;
}
