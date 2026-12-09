import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { getAuthenticatedUser, getReqAuthUser, requireAuth } from './auth.ts';
import {
  db,
  formatSafeDbError,
  roomActivity,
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
  status: 'queued' | 'suggested' | 'played' | 'removed';
  votes: number;
  upvotes: number;
  downvotes: number;
  votedByMe: boolean;
  myVote: -1 | 0 | 1;
  approvedByUserId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface RoomActivityPayload {
  id: string;
  roomId: string;
  actorUserId: string;
  actorName: string;
  actionType: string;
  summary: string;
  targetTrackTitle: string | null;
  revision: number;
  createdAt: number;
}

export interface RoomStatePayload {
  id: string;
  inviteCode: string;
  title: string;
  hostUserId: string;
  isHost: boolean;
  revision: number;
  endedAt: number | null;
  createdAt: number;
  permissions: {
    hostControlsPlayback: boolean;
    allowEveryoneSuggest: boolean;
    allowEveryoneReorder: boolean;
    votingEnabled: boolean;
    fullyCollaborative: boolean;
    queueLocked: boolean;
    allowParticipantRemoveOwn: boolean;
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
  suggestions: RoomQueueItemPayload[];
  history: RoomQueueItemPayload[];
  activity: RoomActivityPayload[];
}

class RevisionConflictError extends Error {
  readonly currentRevision: number;
  constructor(currentRevision: number) {
    super('REVISION_CONFLICT');
    this.currentRevision = currentRevision;
  }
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

function parseExpectedRevision(raw: unknown): number | null {
  if (
    typeof raw === 'number' &&
    Number.isInteger(raw) &&
    raw >= 0 &&
    raw < 1_000_000_000
  ) {
    return raw;
  }
  return null;
}

/**
 * Strictly sanitizes track metadata before persisting or broadcasting in rooms.
 * Never retains uploader-private local audio URLs (`/api/local-tracks/...`), `blob:` URLs,
 * or private storage keys so unauthorized redistribution never occurs.
 */
export function sanitizeTrackForRoom(
  rawTrack: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!rawTrack || typeof rawTrack !== 'object' || Array.isArray(rawTrack)) {
    return null;
  }
  const id = typeof rawTrack.id === 'string' ? rawTrack.id.trim().slice(0, 160) : '';
  const title =
    typeof rawTrack.title === 'string' ? rawTrack.title.trim().slice(0, 200) : '';
  if (!id || !title) return null;

  const isLocal =
    rawTrack.sourceType === 'local' ||
    id.startsWith('local-');

  const artistName =
    typeof rawTrack.artistName === 'string' && rawTrack.artistName.trim()
      ? rawTrack.artistName.trim().slice(0, 180)
      : 'Unknown Artist';
  const albumTitle =
    typeof rawTrack.albumTitle === 'string'
      ? rawTrack.albumTitle.trim().slice(0, 200)
      : '';
  const duration =
    typeof rawTrack.duration === 'number' && Number.isFinite(rawTrack.duration)
      ? Math.max(0, Math.min(86400, Math.round(rawTrack.duration)))
      : 0;
  const trackNumber =
    typeof rawTrack.trackNumber === 'number' && Number.isFinite(rawTrack.trackNumber)
      ? Math.max(1, Math.min(999, Math.round(rawTrack.trackNumber)))
      : 1;
  const genre =
    typeof rawTrack.genre === 'string'
      ? rawTrack.genre.trim().slice(0, 80)
      : isLocal
        ? 'Local Audio'
        : 'Spotify';

  if (isLocal) {
    const sha256 =
      typeof rawTrack.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(rawTrack.sha256)
        ? rawTrack.sha256.toLowerCase()
        : undefined;
    const spotifyArtistId =
      typeof rawTrack.spotifyArtistId === 'string' &&
      /^[A-Za-z0-9]{22}$/.test(rawTrack.spotifyArtistId.replace(/^sp-art-/, ''))
        ? rawTrack.spotifyArtistId.replace(/^sp-art-/, '')
        : undefined;
    const spotifyArtistName =
      typeof rawTrack.spotifyArtistName === 'string' && rawTrack.spotifyArtistName.trim()
        ? rawTrack.spotifyArtistName.trim().slice(0, 160)
        : undefined;
    const spArtImg =
      typeof rawTrack.spotifyArtistImageUrl === 'string' &&
      rawTrack.spotifyArtistImageUrl.startsWith('https://')
        ? rawTrack.spotifyArtistImageUrl.slice(0, 480)
        : undefined;

    return {
      id,
      sourceType: 'local',
      title,
      artistId: spotifyArtistId
        ? `sp-art-${spotifyArtistId}`
        : typeof rawTrack.artistId === 'string'
          ? rawTrack.artistId.slice(0, 160)
          : '',
      artistName,
      albumId: '',
      albumTitle: albumTitle || 'Personal Library',
      trackNumber,
      duration,
      artwork: spArtImg || '',
      genre,
      sourceLabel: 'Local Audio',
      lyrics: null,
      mediaKind: 'audio',
      isPlayable: false,
      ...(sha256 ? { sha256 } : {}),
      ...(spotifyArtistId ? { spotifyArtistId } : {}),
      ...(spotifyArtistName ? { spotifyArtistName } : {}),
      ...(spArtImg ? { spotifyArtistImageUrl: spArtImg } : {}),
    };
  }

  // Spotify track
  const artworkRaw =
    typeof rawTrack.artwork === 'string' && rawTrack.artwork.startsWith('https://')
      ? rawTrack.artwork.slice(0, 480)
      : '';

  return {
    id,
    sourceType: 'spotify',
    ...(typeof rawTrack.spotifyId === 'string'
      ? { spotifyId: rawTrack.spotifyId.slice(0, 64) }
      : {}),
    ...(typeof rawTrack.spotifyUri === 'string'
      ? { spotifyUri: rawTrack.spotifyUri.slice(0, 96) }
      : {}),
    isPlayable: rawTrack.isPlayable !== false,
    explicit: Boolean(rawTrack.explicit),
    ...(typeof rawTrack.previewUrl === 'string' &&
    rawTrack.previewUrl.startsWith('https://')
      ? { previewUrl: rawTrack.previewUrl.slice(0, 480) }
      : {}),
    ...(typeof rawTrack.externalUrl === 'string' &&
    rawTrack.externalUrl.startsWith('https://')
      ? { externalUrl: rawTrack.externalUrl.slice(0, 480) }
      : {}),
    title,
    artistId:
      typeof rawTrack.artistId === 'string' ? rawTrack.artistId.slice(0, 160) : '',
    artistName,
    ...(Array.isArray(rawTrack.artists)
      ? { artists: rawTrack.artists.slice(0, 8) }
      : {}),
    albumId:
      typeof rawTrack.albumId === 'string' ? rawTrack.albumId.slice(0, 160) : '',
    albumTitle,
    trackNumber,
    duration,
    artwork: artworkRaw,
    genre,
    sourceLabel: 'Spotify',
    lyrics: null,
  };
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

async function logRoomActivityTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    roomId: string;
    actorUserId: string;
    actorName: string;
    actionType: string;
    summary: string;
    targetTrackTitle?: string | null;
    revision: number;
    createdAt?: number;
  }
): Promise<void> {
  await tx.insert(roomActivity).values({
    id: crypto.randomUUID(),
    roomId: params.roomId,
    actorUserId: params.actorUserId,
    actorName: params.actorName.slice(0, 80),
    actionType: params.actionType.slice(0, 48),
    summary: params.summary.slice(0, 220),
    targetTrackTitle: params.targetTrackTitle
      ? params.targetTrackTitle.slice(0, 180)
      : null,
    revision: params.revision,
    createdAt: params.createdAt ?? Date.now(),
  });
}

async function bumpRevisionOrThrowTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  roomId: string,
  currentRevision: number,
  expectedRevision: number | null,
  extraSet?: Record<string, unknown>
): Promise<number> {
  if (expectedRevision !== null && expectedRevision !== currentRevision) {
    throw new RevisionConflictError(currentRevision);
  }
  const nextRevision = currentRevision + 1;
  const updated = await tx
    .update(rooms)
    .set({
      ...(extraSet || {}),
      revision: nextRevision,
    })
    .where(and(eq(rooms.id, roomId), eq(rooms.revision, currentRevision)))
    .returning({ revision: rooms.revision });

  if (!updated[0]) {
    throw new RevisionConflictError(currentRevision);
  }
  return nextRevision;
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

  const [memberRows, activeQueueRows, historyRows, voteRows, activityRows] =
    await Promise.all([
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
        .where(
          and(
            eq(roomQueue.roomId, roomId),
            inArray(roomQueue.status, ['queued', 'suggested'])
          )
        )
        .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt)),
      db
        .select()
        .from(roomQueue)
        .where(
          and(
            eq(roomQueue.roomId, roomId),
            inArray(roomQueue.status, ['played', 'removed'])
          )
        )
        .orderBy(desc(roomQueue.updatedAt), desc(roomQueue.createdAt))
        .limit(25),
      db
        .select({
          queueItemId: roomVotes.queueItemId,
          userId: roomVotes.userId,
          vote: roomVotes.vote,
        })
        .from(roomVotes)
        .innerJoin(roomQueue, eq(roomQueue.id, roomVotes.queueItemId))
        .where(
          and(
            eq(roomQueue.roomId, roomId),
            inArray(roomQueue.status, ['queued', 'suggested'])
          )
        ),
      db
        .select()
        .from(roomActivity)
        .where(eq(roomActivity.roomId, roomId))
        .orderBy(desc(roomActivity.createdAt))
        .limit(35),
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

  const voteStats = new Map<
    string,
    { score: number; upvotes: number; downvotes: number; myVote: -1 | 0 | 1 }
  >();
  for (const v of voteRows) {
    const val: -1 | 1 = Number(v.vote ?? 1) < 0 ? -1 : 1;
    const cur = voteStats.get(v.queueItemId) || {
      score: 0,
      upvotes: 0,
      downvotes: 0,
      myVote: 0 as -1 | 0 | 1,
    };
    cur.score += val;
    if (val > 0) cur.upvotes += 1;
    else cur.downvotes += 1;
    if (v.userId === viewerUserId) cur.myVote = val;
    voteStats.set(v.queueItemId, cur);
  }

  const mapQueueRow = (q: (typeof activeQueueRows)[number]): RoomQueueItemPayload => {
    const vs = voteStats.get(q.id);
    const parsedTrack = parseJsonSafe<Record<string, unknown>>(q.trackJson, {});
    const safeTrack = sanitizeTrackForRoom(parsedTrack) || parsedTrack;
    return {
      id: q.id,
      trackId: q.trackId,
      track: safeTrack,
      addedByUserId: q.addedByUserId,
      addedByName: q.addedByName,
      moodId: q.moodId,
      position: Number(q.position || 0),
      status:
        q.status === 'suggested' || q.status === 'played' || q.status === 'removed'
          ? q.status
          : 'queued',
      votes: vs?.score ?? 0,
      upvotes: vs?.upvotes ?? 0,
      downvotes: vs?.downvotes ?? 0,
      votedByMe: vs?.myVote === 1,
      myVote: vs?.myVote ?? 0,
      approvedByUserId: q.approvedByUserId ?? null,
      createdAt: Number(q.createdAt || 0),
      updatedAt: Number(q.updatedAt || q.createdAt || 0),
    };
  };

  const queue = activeQueueRows
    .filter((q) => q.status === 'queued')
    .map(mapQueueRow);
  const suggestions = activeQueueRows
    .filter((q) => q.status === 'suggested')
    .map(mapQueueRow);
  const history = historyRows.map(mapQueueRow);

  const parsedCurrentTrack = room.currentTrackJson
    ? parseJsonSafe<Record<string, unknown> | null>(room.currentTrackJson, null)
    : null;
  const safeCurrentTrack = parsedCurrentTrack
    ? sanitizeTrackForRoom(parsedCurrentTrack) || parsedCurrentTrack
    : null;

  return {
    id: room.id,
    inviteCode: room.inviteCode,
    title: room.title,
    hostUserId: room.hostUserId,
    isHost: room.hostUserId === viewerUserId,
    revision: Number(room.revision || 1),
    endedAt: room.endedAt ? Number(room.endedAt) : null,
    createdAt: Number(room.createdAt),
    permissions: {
      hostControlsPlayback: Boolean(room.hostControlsPlayback),
      allowEveryoneSuggest: Boolean(room.allowEveryoneSuggest),
      allowEveryoneReorder: Boolean(room.allowEveryoneReorder),
      votingEnabled: Boolean(room.votingEnabled),
      fullyCollaborative: Boolean(room.fullyCollaborative),
      queueLocked: Boolean(room.queueLocked),
      allowParticipantRemoveOwn: room.allowParticipantRemoveOwn !== 0,
    },
    playback: {
      currentTrack: safeCurrentTrack,
      positionMs: Number(room.playbackPositionMs || 0),
      isPlaying: Boolean(room.isPlaying),
      updatedAtServerMs: Number(room.playbackUpdatedAt || 0),
      sequence: Number(room.playbackSeq || 0),
    },
    participants,
    queue,
    suggestions,
    history,
    activity: activityRows.map((a) => ({
      id: a.id,
      roomId: a.roomId,
      actorUserId: a.actorUserId,
      actorName: a.actorName,
      actionType: a.actionType,
      summary: a.summary,
      targetTrackTitle: a.targetTrackTitle ?? null,
      revision: Number(a.revision || 1),
      createdAt: Number(a.createdAt || 0),
    })),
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
        if (client.ws.readyState === 1 && roomState) {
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
    fullyCollaborative?: boolean;
    allowParticipantRemoveOwn?: boolean;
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

  const hostRows = await db
    .select({ displayName: users.displayName })
    .from(users)
    .where(eq(users.id, hostUserId))
    .limit(1);
  const hostName = hostRows[0]?.displayName || 'Host';

  const title = sanitizeRoomTitle(titleRaw);
  const safeInitial = sanitizeTrackForRoom(options?.initialTrack);
  const trackJson = safeInitial
    ? JSON.stringify(safeInitial).slice(0, 12_000)
    : null;
  const fullyCollab = options?.fullyCollaborative === true ? 1 : 0;

  await db.transaction(async (tx) => {
    await tx.insert(rooms).values({
      id: roomId,
      inviteCode,
      title,
      hostUserId,
      hostControlsPlayback: options?.hostControlsPlayback === false ? 0 : 1,
      allowEveryoneSuggest:
        fullyCollab || options?.allowEveryoneSuggest !== false ? 1 : 0,
      allowEveryoneReorder:
        fullyCollab || options?.allowEveryoneReorder === true ? 1 : 0,
      votingEnabled: options?.votingEnabled === false ? 0 : 1,
      fullyCollaborative: fullyCollab,
      queueLocked: 0,
      allowParticipantRemoveOwn:
        options?.allowParticipantRemoveOwn === false ? 0 : 1,
      revision: 1,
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

    await logRoomActivityTx(tx, {
      roomId,
      actorUserId: hostUserId,
      actorName: hostName,
      actionType: 'room_created',
      summary: `Created room "${title}"`,
      revision: 1,
      createdAt: now,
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

  const userRows = await db
    .select({ displayName: users.displayName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const displayName = userRows[0]?.displayName || 'Participant';

  const now = Date.now();
  const alreadyMember = await isRoomMember(room.id, userId);

  await db.transaction(async (tx) => {
    await tx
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

    if (!alreadyMember) {
      await logRoomActivityTx(tx, {
        roomId: room.id,
        actorUserId: userId,
        actorName: displayName,
        actionType: 'member_joined',
        summary: `${displayName} joined the room`,
        revision: Number(room.revision || 1),
        createdAt: now,
      });
    }
  });

  await broadcastRoomSnapshot(room.id);
  return { ok: true, room: (await buildRoomStateForUser(room.id, userId))! };
}

export function registerRoomRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  const sendRevisionConflict = async (
    res: Response,
    roomId: string,
    viewerUserId: string
  ) => {
    const latest = await buildRoomStateForUser(roomId, viewerUserId);
    res.status(409).json({
      error: 'REVISION_CONFLICT',
      message: 'The shared queue changed in another session. Synced the latest state.',
      room: latest,
    });
  };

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
        formatSafeDbError(err)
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
      fullyCollaborative?: unknown;
      allowParticipantRemoveOwn?: unknown;
      initialTrack?: unknown;
    };

    try {
      const room = await createRoomForUser(authUser.id, body.title, {
        hostControlsPlayback: body.hostControlsPlayback !== false,
        allowEveryoneSuggest: body.allowEveryoneSuggest !== false,
        allowEveryoneReorder: body.allowEveryoneReorder === true,
        votingEnabled: body.votingEnabled !== false,
        fullyCollaborative: body.fullyCollaborative === true,
        allowParticipantRemoveOwn: body.allowParticipantRemoveOwn !== false,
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
        formatSafeDbError(err)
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
        formatSafeDbError(err)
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
        formatSafeDbError(err)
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
        const body = (req.body || {}) as {
          title?: unknown;
          hostControlsPlayback?: unknown;
          allowEveryoneSuggest?: unknown;
          allowEveryoneReorder?: unknown;
          votingEnabled?: unknown;
          fullyCollaborative?: unknown;
          queueLocked?: unknown;
          allowParticipantRemoveOwn?: unknown;
          expectedRevision?: unknown;
        };
        const expectedRevision = parseExpectedRevision(body.expectedRevision);

        await db.transaction(async (tx) => {
          const found = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = found[0];
          if (!room) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          if (room.hostUserId !== authUser.id) {
            throw new Error('HTTP_403:HOST_ONLY');
          }

          const nextTitle =
            body.title !== undefined ? sanitizeRoomTitle(body.title) : room.title;
          const fullyCollaborative =
            typeof body.fullyCollaborative === 'boolean'
              ? body.fullyCollaborative
                ? 1
                : 0
              : room.fullyCollaborative;
          const hostControlsPlayback =
            typeof body.hostControlsPlayback === 'boolean'
              ? body.hostControlsPlayback
                ? 1
                : 0
              : room.hostControlsPlayback;
          const allowEveryoneSuggest =
            fullyCollaborative === 1
              ? 1
              : typeof body.allowEveryoneSuggest === 'boolean'
                ? body.allowEveryoneSuggest
                  ? 1
                  : 0
                : room.allowEveryoneSuggest;
          const allowEveryoneReorder =
            fullyCollaborative === 1
              ? 1
              : typeof body.allowEveryoneReorder === 'boolean'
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
          const queueLocked =
            typeof body.queueLocked === 'boolean'
              ? body.queueLocked
                ? 1
                : 0
              : room.queueLocked;
          const allowParticipantRemoveOwn =
            typeof body.allowParticipantRemoveOwn === 'boolean'
              ? body.allowParticipantRemoveOwn
                ? 1
                : 0
              : room.allowParticipantRemoveOwn;

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision,
            {
              title: nextTitle,
              hostControlsPlayback,
              allowEveryoneSuggest,
              allowEveryoneReorder,
              votingEnabled,
              fullyCollaborative,
              queueLocked,
              allowParticipantRemoveOwn,
            }
          );

          let summary = 'Updated room permissions';
          if (typeof body.queueLocked === 'boolean') {
            summary = body.queueLocked ? 'Locked the shared queue' : 'Unlocked the shared queue';
          } else if (typeof body.fullyCollaborative === 'boolean') {
            summary = body.fullyCollaborative
              ? 'Enabled fully collaborative mode'
              : 'Switched back to host-curated permissions';
          }

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'settings_updated',
            summary,
            revision: nextRev,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Only the room host can update room permissions.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] PATCH /api/rooms/${roomId}/settings failed:`,
          formatSafeDbError(err)
        );
        res
          .status(500)
          .json({ error: 'DATABASE_ERROR', message: 'Failed to update settings.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/transfer-host',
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
      const body = (req.body || {}) as {
        targetUserId?: unknown;
        expectedRevision?: unknown;
      };
      const targetUserId =
        typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      const expectedRevision = parseExpectedRevision(body.expectedRevision);

      if (!targetUserId || targetUserId === authUser.id) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Choose another active participant to transfer host control.',
        });
        return;
      }

      try {
        await db.transaction(async (tx) => {
          const found = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = found[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          if (room.hostUserId !== authUser.id) {
            throw new Error('HTTP_403:HOST_ONLY');
          }
          const memberRows = await tx
            .select({
              userId: roomMembers.userId,
              displayName: users.displayName,
            })
            .from(roomMembers)
            .innerJoin(users, eq(users.id, roomMembers.userId))
            .where(
              and(
                eq(roomMembers.roomId, roomId),
                eq(roomMembers.userId, targetUserId)
              )
            )
            .limit(1);
          if (!memberRows[0]) {
            throw new Error('HTTP_404:MEMBER_NOT_FOUND');
          }

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision,
            { hostUserId: targetUserId }
          );

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'host_transferred',
            summary: `Transferred host role to ${memberRows[0].displayName}`,
            revision: nextRev,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_404:MEMBER_NOT_FOUND') {
          res.status(404).json({
            error: 'MEMBER_NOT_FOUND',
            message: 'Participant is no longer in this room.',
          });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Only the current host can transfer ownership.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/transfer-host failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to transfer host.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/participants/:userId/kick',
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
      const targetUserId = String(req.params.userId || '').trim();
      const body = (req.body || {}) as { expectedRevision?: unknown };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);

      if (!targetUserId || targetUserId === authUser.id) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Cannot remove yourself using kick. Use leave room instead.',
        });
        return;
      }

      try {
        await db.transaction(async (tx) => {
          const found = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = found[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          if (room.hostUserId !== authUser.id) {
            throw new Error('HTTP_403:HOST_ONLY');
          }

          const targetRows = await tx
            .select({ displayName: users.displayName })
            .from(users)
            .where(eq(users.id, targetUserId))
            .limit(1);

          await tx
            .delete(roomMembers)
            .where(
              and(
                eq(roomMembers.roomId, roomId),
                eq(roomMembers.userId, targetUserId)
              )
            );

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'participant_removed',
            summary: `Removed ${targetRows[0]?.displayName || 'a participant'} from the room`,
            revision: nextRev,
          });
        });

        const set = roomClients.get(roomId);
        if (set) {
          for (const client of Array.from(set)) {
            if (client.userId === targetUserId) {
              set.delete(client);
              try {
                client.ws.send(JSON.stringify({ type: 'room:kicked', roomId }));
                client.ws.close(1000, 'Removed from room');
              } catch {
                // Ignore
              }
            }
          }
        }

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Only the host can remove participants.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/participants/${targetUserId}/kick failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to remove participant.' });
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
        await db.transaction(async (tx) => {
          await tx
            .delete(roomMembers)
            .where(
              and(
                eq(roomMembers.roomId, roomId),
                eq(roomMembers.userId, authUser.id)
              )
            );
          const roomRows = await tx
            .select({ revision: rooms.revision })
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          if (roomRows[0]) {
            await logRoomActivityTx(tx, {
              roomId,
              actorUserId: authUser.id,
              actorName: authUser.displayName,
              actionType: 'member_left',
              summary: `${authUser.displayName} left the room`,
              revision: Number(roomRows[0].revision || 1),
            });
          }
        });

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
          formatSafeDbError(err)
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
      await db.transaction(async (tx) => {
        await tx
          .update(rooms)
          .set({ endedAt: now, isPlaying: 0, revision: Number(room.revision || 1) + 1 })
          .where(eq(rooms.id, roomId));
        await logRoomActivityTx(tx, {
          roomId,
          actorUserId: authUser.id,
          actorName: authUser.displayName,
          actionType: 'room_ended',
          summary: `${authUser.displayName} ended the room`,
          revision: Number(room.revision || 1) + 1,
          createdAt: now,
        });
      });

      broadcastToRoom(roomId, () => ({
        type: 'room:ended',
        roomId,
        endedAt: now,
      }));
      res.json({ ok: true, endedAt: now });
    } catch (err) {
      console.error(
        `[VYBE Rooms] POST /api/rooms/${roomId}/end failed:`,
        formatSafeDbError(err)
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
        if (!checkRoomRateLimit(`room-q:${authUser.id}`, 35, 60_000)) {
          res.status(429).json({
            error: 'RATE_LIMITED',
            message: 'Too many queue additions. Please wait a moment.',
          });
          return;
        }

        const body = (req.body || {}) as {
          track?: Record<string, unknown>;
          moodId?: unknown;
          insertMode?: unknown; // 'end' | 'next' | 'suggest'
          allowDuplicate?: unknown;
          expectedRevision?: unknown;
        };
        const safeTrack = sanitizeTrackForRoom(body.track);
        if (!safeTrack) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'Valid track object is required.',
          });
          return;
        }
        const trackId = String(safeTrack.id);
        const title = String(safeTrack.title);
        const insertMode =
          body.insertMode === 'next'
            ? 'next'
            : body.insertMode === 'suggest'
              ? 'suggest'
              : 'end';
        const allowDuplicate = body.allowDuplicate === true;
        const expectedRevision = parseExpectedRevision(body.expectedRevision);
        const moodId =
          typeof body.moodId === 'string' && body.moodId.trim()
            ? body.moodId.trim().slice(0, 32)
            : null;

        await db.transaction(async (tx) => {
          const found = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = found[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }

          const isHost = room.hostUserId === authUser.id;
          const isFullyCollab = Boolean(room.fullyCollaborative);
          if (room.queueLocked && !isHost) {
            throw new Error('HTTP_403:QUEUE_LOCKED');
          }
          if (!room.allowEveryoneSuggest && !isFullyCollab && !isHost) {
            throw new Error('HTTP_403:QUEUE_PERMISSION_DENIED');
          }
          if (
            insertMode === 'next' &&
            !isHost &&
            !room.allowEveryoneReorder &&
            !isFullyCollab
          ) {
            throw new Error('HTTP_403:REORDER_PERMISSION_DENIED');
          }

          const existingActive = await tx
            .select({
              id: roomQueue.id,
              trackId: roomQueue.trackId,
              status: roomQueue.status,
              position: roomQueue.position,
            })
            .from(roomQueue)
            .where(
              and(
                eq(roomQueue.roomId, roomId),
                inArray(roomQueue.status, ['queued', 'suggested'])
              )
            )
            .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt));

          if (!allowDuplicate) {
            const currentParsed = room.currentTrackJson
              ? parseJsonSafe<{ id?: string } | null>(room.currentTrackJson, null)
              : null;
            const dupActive = existingActive.some((q) => q.trackId === trackId);
            if (dupActive || currentParsed?.id === trackId) {
              throw new Error('HTTP_409:DUPLICATE_TRACK');
            }
          }

          const now = Date.now();
          const queuedItems = existingActive.filter((q) => q.status === 'queued');
          const statusToInsert = insertMode === 'suggest' ? 'suggested' : 'queued';

          let insertPosition = queuedItems.length;
          if (statusToInsert === 'suggested') {
            const suggestedItems = existingActive.filter(
              (q) => q.status === 'suggested'
            );
            insertPosition = suggestedItems.length;
          } else if (insertMode === 'next') {
            insertPosition = 0;
            for (let i = 0; i < queuedItems.length; i += 1) {
              await tx
                .update(roomQueue)
                .set({ position: i + 1, updatedAt: now })
                .where(eq(roomQueue.id, queuedItems[i].id));
            }
          }

          await tx.insert(roomQueue).values({
            id: crypto.randomUUID(),
            roomId,
            trackId: trackId.slice(0, 160),
            trackJson: JSON.stringify(safeTrack).slice(0, 12_000),
            addedByUserId: authUser.id,
            addedByName: authUser.displayName,
            moodId,
            position: insertPosition,
            status: statusToInsert,
            approvedByUserId: statusToInsert === 'queued' ? authUser.id : null,
            createdAt: now,
            updatedAt: now,
          });

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType:
              statusToInsert === 'suggested'
                ? 'track_suggested'
                : insertMode === 'next'
                  ? 'track_added_next'
                  : 'track_added',
            summary:
              statusToInsert === 'suggested'
                ? `Suggested "${title}"`
                : insertMode === 'next'
                  ? `Queued "${title}" to play next`
                  : `Added "${title}" to queue`,
            targetTrackTitle: title,
            revision: nextRev,
            createdAt: now,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res
          .status(201)
          .json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room unavailable.' });
          return;
        }
        if (msg === 'HTTP_403:QUEUE_LOCKED') {
          res.status(403).json({
            error: 'QUEUE_LOCKED',
            message: 'The host temporarily locked queue edits.',
          });
          return;
        }
        if (msg === 'HTTP_403:QUEUE_PERMISSION_DENIED') {
          res.status(403).json({
            error: 'QUEUE_PERMISSION_DENIED',
            message: 'Only the host can add tracks right now.',
          });
          return;
        }
        if (msg === 'HTTP_403:REORDER_PERMISSION_DENIED') {
          res.status(403).json({
            error: 'PERMISSION_DENIED',
            message: 'Inserting tracks at the top requires reorder permission.',
          });
          return;
        }
        if (msg === 'HTTP_409:DUPLICATE_TRACK') {
          const latest = await buildRoomStateForUser(roomId, authUser.id);
          res.status(409).json({
            error: 'DUPLICATE_TRACK',
            message: 'This track is already in the room queue.',
            room: latest,
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to queue track.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/queue/:itemId/approve',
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
      const body = (req.body || {}) as {
        insertMode?: unknown;
        expectedRevision?: unknown;
      };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);
      const insertNext = body.insertMode === 'next';

      try {
        await db.transaction(async (tx) => {
          const [roomRows, itemRows] = await Promise.all([
            tx.select().from(rooms).where(eq(rooms.id, roomId)).limit(1),
            tx
              .select()
              .from(roomQueue)
              .where(and(eq(roomQueue.id, itemId), eq(roomQueue.roomId, roomId)))
              .limit(1),
          ]);
          const room = roomRows[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          if (room.hostUserId !== authUser.id && !room.fullyCollaborative) {
            throw new Error('HTTP_403:HOST_ONLY');
          }
          const item = itemRows[0];
          if (!item || item.status !== 'suggested') {
            throw new Error('HTTP_404:ITEM_NOT_FOUND');
          }

          const now = Date.now();
          const queuedItems = await tx
            .select({ id: roomQueue.id })
            .from(roomQueue)
            .where(and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued')))
            .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt));

          let nextPosition = queuedItems.length;
          if (insertNext) {
            nextPosition = 0;
            for (let i = 0; i < queuedItems.length; i += 1) {
              await tx
                .update(roomQueue)
                .set({ position: i + 1, updatedAt: now })
                .where(eq(roomQueue.id, queuedItems[i].id));
            }
          }

          await tx
            .update(roomQueue)
            .set({
              status: 'queued',
              position: nextPosition,
              approvedByUserId: authUser.id,
              updatedAt: now,
            })
            .where(eq(roomQueue.id, itemId));

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );

          const parsedTrack = parseJsonSafe<{ title?: string }>(item.trackJson, {});
          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'suggestion_approved',
            summary: `Approved "${parsedTrack.title || 'track'}" into the queue`,
            targetTrackTitle: parsedTrack.title || null,
            revision: nextRev,
            createdAt: now,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_404:ITEM_NOT_FOUND') {
          res.status(404).json({ error: 'ITEM_NOT_FOUND', message: 'Suggestion not found.' });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({ error: 'HOST_ONLY', message: 'Only the host can approve suggestions.' });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/${itemId}/approve failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to approve suggestion.' });
      }
    }
  );

  app.post(
    '/api/rooms/:id/queue/clear',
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
      const body = (req.body || {}) as {
        scope?: unknown;
        expectedRevision?: unknown;
      };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);
      const scope =
        body.scope === 'suggested'
          ? 'suggested'
          : body.scope === 'all'
            ? 'all'
            : 'queued';

      try {
        await db.transaction(async (tx) => {
          const found = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = found[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          const isHost = room.hostUserId === authUser.id;
          if (!isHost && (!room.fullyCollaborative || room.queueLocked)) {
            throw new Error('HTTP_403:HOST_ONLY');
          }

          const now = Date.now();
          const targetStatuses =
            scope === 'all'
              ? ['queued', 'suggested']
              : [scope];

          await tx
            .update(roomQueue)
            .set({ status: 'removed', updatedAt: now })
            .where(
              and(
                eq(roomQueue.roomId, roomId),
                inArray(roomQueue.status, targetStatuses)
              )
            );

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'queue_cleared',
            summary:
              scope === 'suggested'
                ? 'Cleared pending suggestions'
                : 'Cleared upcoming queue',
            revision: nextRev,
            createdAt: now,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Only the host can clear the shared queue.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/clear failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to clear queue.' });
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
      const expectedRevision = parseExpectedRevision(
        (req.body as { expectedRevision?: unknown } | undefined)?.expectedRevision ??
          (req.query.expectedRevision !== undefined
            ? Number(req.query.expectedRevision)
            : undefined)
      );

      try {
        await db.transaction(async (tx) => {
          const [roomRows, itemRows] = await Promise.all([
            tx.select().from(rooms).where(eq(rooms.id, roomId)).limit(1),
            tx
              .select()
              .from(roomQueue)
              .where(and(eq(roomQueue.id, itemId), eq(roomQueue.roomId, roomId)))
              .limit(1),
          ]);
          const room = roomRows[0];
          if (!room) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          const item = itemRows[0];
          if (!item) {
            throw new Error('HTTP_404:ITEM_NOT_FOUND');
          }

          const isHost = room.hostUserId === authUser.id;
          const isOwn = item.addedByUserId === authUser.id;
          if (room.queueLocked && !isHost) {
            throw new Error('HTTP_403:QUEUE_LOCKED');
          }
          const canRemove =
            isHost ||
            (isOwn && room.allowParticipantRemoveOwn !== 0) ||
            Boolean(room.allowEveryoneReorder) ||
            Boolean(room.fullyCollaborative);
          if (!canRemove) {
            throw new Error('HTTP_403:PERMISSION_DENIED');
          }

          const now = Date.now();
          await tx
            .update(roomQueue)
            .set({ status: 'removed', updatedAt: now })
            .where(eq(roomQueue.id, itemId));

          // Re-index remaining queued items deterministically
          const remaining = await tx
            .select({ id: roomQueue.id })
            .from(roomQueue)
            .where(and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued')))
            .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt));
          for (let idx = 0; idx < remaining.length; idx += 1) {
            await tx
              .update(roomQueue)
              .set({ position: idx })
              .where(eq(roomQueue.id, remaining[idx].id));
          }

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );
          const parsedTrack = parseJsonSafe<{ title?: string }>(item.trackJson, {});
          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'track_removed',
            summary: `Removed "${parsedTrack.title || 'track'}"`,
            targetTrackTitle: parsedTrack.title || null,
            revision: nextRev,
            createdAt: now,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_404:ITEM_NOT_FOUND') {
          res.status(404).json({ error: 'ITEM_NOT_FOUND', message: 'Queue item not found.' });
          return;
        }
        if (msg === 'HTTP_403:QUEUE_LOCKED') {
          res.status(403).json({
            error: 'QUEUE_LOCKED',
            message: 'The host temporarily locked queue edits.',
          });
          return;
        }
        if (msg === 'HTTP_403:PERMISSION_DENIED') {
          res.status(403).json({
            error: 'PERMISSION_DENIED',
            message:
              'Only the host or the member who added this track can remove it.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] DELETE /api/rooms/${roomId}/queue/${itemId} failed:`,
          formatSafeDbError(err)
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
      const body = (req.body || {}) as {
        vote?: unknown;
        expectedRevision?: unknown;
      };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);

      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }

        await db.transaction(async (tx) => {
          const [roomRows, itemRows] = await Promise.all([
            tx.select().from(rooms).where(eq(rooms.id, roomId)).limit(1),
            tx
              .select({ id: roomQueue.id })
              .from(roomQueue)
              .where(and(eq(roomQueue.id, itemId), eq(roomQueue.roomId, roomId)))
              .limit(1),
          ]);
          const room = roomRows[0];
          if (!room || room.endedAt || !room.votingEnabled) {
            throw new Error('HTTP_400:VOTING_DISABLED');
          }
          if (!itemRows[0]) {
            throw new Error('HTTP_404:ITEM_NOT_FOUND');
          }

          const existing = await tx
            .select({ vote: roomVotes.vote })
            .from(roomVotes)
            .where(
              and(
                eq(roomVotes.queueItemId, itemId),
                eq(roomVotes.userId, authUser.id)
              )
            )
            .limit(1);

          const curVote = existing[0] ? Number(existing[0].vote ?? 1) : 0;
          let targetVote: -1 | 0 | 1;
          if (body.vote === 1 || body.vote === -1 || body.vote === 0) {
            targetVote = curVote === body.vote ? 0 : (body.vote as -1 | 0 | 1);
          } else {
            targetVote = curVote > 0 ? 0 : 1;
          }

          if (targetVote === 0) {
            await tx
              .delete(roomVotes)
              .where(
                and(
                  eq(roomVotes.queueItemId, itemId),
                  eq(roomVotes.userId, authUser.id)
                )
              );
          } else {
            await tx
              .insert(roomVotes)
              .values({
                queueItemId: itemId,
                userId: authUser.id,
                vote: targetVote,
                createdAt: Date.now(),
              })
              .onConflictDoUpdate({
                target: [roomVotes.queueItemId, roomVotes.userId],
                set: { vote: targetVote, createdAt: Date.now() },
              });
          }

          await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_400:VOTING_DISABLED') {
          res.status(400).json({
            error: 'VOTING_DISABLED',
            message: 'Voting is disabled in this room.',
          });
          return;
        }
        if (msg === 'HTTP_404:ITEM_NOT_FOUND') {
          res.status(404).json({
            error: 'ITEM_NOT_FOUND',
            message: 'Queue item not found.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/${itemId}/vote failed:`,
          formatSafeDbError(err)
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
      const body = (req.body || {}) as {
        orderedIds?: unknown;
        expectedRevision?: unknown;
      };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);

      if (!Array.isArray(body.orderedIds)) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'orderedIds array required.',
        });
        return;
      }
      const orderedIds = body.orderedIds.filter(
        (id): id is string => typeof id === 'string' && Boolean(id.trim())
      );

      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }

        await db.transaction(async (tx) => {
          const roomRows = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = roomRows[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          const isHost = room.hostUserId === authUser.id;
          if (room.queueLocked && !isHost) {
            throw new Error('HTTP_403:QUEUE_LOCKED');
          }
          if (
            !isHost &&
            !room.allowEveryoneReorder &&
            !room.fullyCollaborative
          ) {
            throw new Error('HTTP_403:PERMISSION_DENIED');
          }

          const currentQueued = await tx
            .select({ id: roomQueue.id })
            .from(roomQueue)
            .where(and(eq(roomQueue.roomId, roomId), eq(roomQueue.status, 'queued')))
            .orderBy(asc(roomQueue.position), asc(roomQueue.createdAt));

          const existingSet = new Set(currentQueued.map((q) => q.id));
          const finalOrder: string[] = [];
          const seen = new Set<string>();
          for (const id of orderedIds) {
            if (existingSet.has(id) && !seen.has(id)) {
              seen.add(id);
              finalOrder.push(id);
            }
          }
          for (const q of currentQueued) {
            if (!seen.has(q.id)) {
              finalOrder.push(q.id);
            }
          }

          const now = Date.now();
          for (let idx = 0; idx < finalOrder.length; idx++) {
            await tx
              .update(roomQueue)
              .set({ position: idx, updatedAt: now })
              .where(
                and(
                  eq(roomQueue.id, finalOrder[idx]),
                  eq(roomQueue.roomId, roomId),
                  eq(roomQueue.status, 'queued')
                )
              );
          }

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision
          );

          await logRoomActivityTx(tx, {
            roomId,
            actorUserId: authUser.id,
            actorName: authUser.displayName,
            actionType: 'queue_reordered',
            summary: `${authUser.displayName} reordered the queue`,
            revision: nextRev,
            createdAt: now,
          });
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_403:QUEUE_LOCKED') {
          res.status(403).json({
            error: 'QUEUE_LOCKED',
            message: 'The host temporarily locked queue edits.',
          });
          return;
        }
        if (msg === 'HTTP_403:PERMISSION_DENIED') {
          res.status(403).json({
            error: 'PERMISSION_DENIED',
            message: 'Queue reordering is limited to the host.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/queue/reorder failed:`,
          formatSafeDbError(err)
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
      const body = (req.body || {}) as {
        track?: Record<string, unknown> | null;
        positionMs?: unknown;
        isPlaying?: unknown;
        consumeQueueItemId?: unknown;
        expectedRevision?: unknown;
      };
      const expectedRevision = parseExpectedRevision(body.expectedRevision);

      try {
        if (!(await isRoomMember(roomId, authUser.id))) {
          res.status(403).json({
            error: 'ROOM_ACCESS_DENIED',
            message: 'Not a room member.',
          });
          return;
        }

        await db.transaction(async (tx) => {
          const roomRows = await tx
            .select()
            .from(rooms)
            .where(eq(rooms.id, roomId))
            .limit(1);
          const room = roomRows[0];
          if (!room || room.endedAt) {
            throw new Error('HTTP_404:ROOM_NOT_FOUND');
          }
          if (room.hostControlsPlayback && room.hostUserId !== authUser.id) {
            throw new Error('HTTP_403:HOST_ONLY');
          }

          const safeIncomingTrack =
            body.track === null ? null : sanitizeTrackForRoom(body.track);
          const nextTrackJson =
            body.track === null
              ? null
              : safeIncomingTrack
                ? JSON.stringify(safeIncomingTrack).slice(0, 12_000)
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

          const nextRev = await bumpRevisionOrThrowTx(
            tx,
            roomId,
            Number(room.revision || 1),
            expectedRevision,
            {
              currentTrackJson: nextTrackJson,
              playbackPositionMs: positionMs,
              isPlaying,
              playbackUpdatedAt: now,
              playbackSeq: nextSeq,
            }
          );

          if (
            typeof body.consumeQueueItemId === 'string' &&
            body.consumeQueueItemId.trim()
          ) {
            await tx
              .update(roomQueue)
              .set({ status: 'played', updatedAt: now })
              .where(
                and(
                  eq(roomQueue.id, body.consumeQueueItemId.trim()),
                  eq(roomQueue.roomId, roomId)
                )
              );
          }

          if (safeIncomingTrack) {
            await logRoomActivityTx(tx, {
              roomId,
              actorUserId: authUser.id,
              actorName: authUser.displayName,
              actionType: 'playback_started',
              summary: `Started playing "${String(safeIncomingTrack.title || 'track')}"`,
              targetTrackTitle: String(safeIncomingTrack.title || ''),
              revision: nextRev,
              createdAt: now,
            });
          }
        });

        await broadcastRoomSnapshot(roomId);
        res.json({ room: await buildRoomStateForUser(roomId, authUser.id) });
      } catch (err) {
        if (err instanceof RevisionConflictError) {
          await sendRevisionConflict(res, roomId, authUser.id);
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'HTTP_404:ROOM_NOT_FOUND') {
          res.status(404).json({ error: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }
        if (msg === 'HTTP_403:HOST_ONLY') {
          res.status(403).json({
            error: 'HOST_ONLY',
            message: 'Playback is controlled by the room host.',
          });
          return;
        }
        console.error(
          `[VYBE Rooms] POST /api/rooms/${roomId}/playback failed:`,
          formatSafeDbError(err)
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
          formatSafeDbError(err)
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

          // Send immediate authoritative snapshot on connect/reconnect AND notify room
          void (async () => {
            try {
              await db
                .update(roomMembers)
                .set({ lastSeenAt: Date.now() })
                .where(
                  and(
                    eq(roomMembers.roomId, roomId),
                    eq(roomMembers.userId, authUser.id)
                  )
                );
              const initial = await buildRoomStateForUser(roomId, authUser.id);
              if (ws.readyState === 1 && initial) {
                ws.send(JSON.stringify({ type: 'room:state', room: initial }));
              }
              await broadcastRoomSnapshot(roomId);
            } catch {
              // Non-fatal
            }
          })();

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
