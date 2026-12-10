import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { WebSocket } from 'ws';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vybe-e2e-'));
process.env.VYBE_DB_PATH = path.join(tempRoot, 'vybe-test.db');
process.env.VYBE_LOCAL_STORAGE_DIR = path.join(tempRoot, 'storage');
delete process.env.DATABASE_URL;
delete process.env.SQL_HOST;
delete process.env.SQL_DB_NAME;
delete process.env.SQL_USER;
delete process.env.SQL_PASSWORD;

function createTinyPngBuffer(): Buffer {
  // Valid 1x1 transparent PNG
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );
}

function buildTextId3Frame(frameId: string, text: string): Buffer {
  const payload = Buffer.concat([Buffer.from([0x03]), Buffer.from(text, 'utf8')]); // 0x03 = UTF-8
  const header = Buffer.alloc(10);
  header.write(frameId, 0, 4, 'ascii');
  header.writeUInt32BE(payload.length, 4);
  header.writeUInt16BE(0, 8);
  return Buffer.concat([header, payload]);
}

function buildApicFrame(png: Buffer): Buffer {
  const mime = Buffer.from('image/png\0', 'ascii');
  const head = Buffer.concat([
    Buffer.from([0x00]), // ISO-8859-1
    mime,
    Buffer.from([0x03]), // Front cover
    Buffer.from([0x00]), // Empty description null-terminated
    png,
  ]);
  const frameHeader = Buffer.alloc(10);
  frameHeader.write('APIC', 0, 4, 'ascii');
  frameHeader.writeUInt32BE(head.length, 4);
  frameHeader.writeUInt16BE(0, 8);
  return Buffer.concat([frameHeader, head]);
}

function encodeSyncsafe32(n: number): Buffer {
  return Buffer.from([
    (n >> 21) & 0x7f,
    (n >> 14) & 0x7f,
    (n >> 7) & 0x7f,
    n & 0x7f,
  ]);
}

function createValidMp3WithId3Fixture(): Buffer {
  const frames = Buffer.concat([
    buildTextId3Frame('TIT2', 'Neon Test Signal'),
    buildTextId3Frame('TPE1', 'Studio Fixture'),
    buildTextId3Frame('TALB', 'E2E Sessions'),
    buildTextId3Frame('TRCK', '3'),
    buildTextId3Frame('TYER', '2025'),
    buildTextId3Frame('TCON', 'Synthwave'),
    buildApicFrame(createTinyPngBuffer()),
  ]);
  const id3Header = Buffer.concat([
    Buffer.from('ID3', 'ascii'),
    Buffer.from([0x03, 0x00, 0x00]), // v2.3.0
    encodeSyncsafe32(frames.length),
  ]);

  // MPEG1 Layer III, 128 kbps (0x9), 44100 Hz (0x0), no padding => 417 bytes/frame
  const mpegFrame = Buffer.alloc(417, 0);
  mpegFrame[0] = 0xff;
  mpegFrame[1] = 0xfb;
  mpegFrame[2] = 0x90;
  mpegFrame[3] = 0x00;

  const audioFrames = Buffer.concat(Array.from({ length: 45 }, () => mpegFrame));
  return Buffer.concat([id3Header, frames, audioFrames]);
}

function createTinyWebpBuffer(): Buffer {
  const buf = Buffer.alloc(24, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(16, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(4, 16);
  return buf;
}

class TestClient {
  private cookie = '';
  constructor(private readonly baseUrl: string) {}

  async request(
    urlPath: string,
    opts: {
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
      rawBody?: Buffer;
    } = {}
  ): Promise<{ status: number; headers: Headers; bodyText: string; json: any; buf: Buffer }> {
    const headers: Record<string, string> = {
      Origin: this.baseUrl,
      ...(opts.headers || {}),
    };
    if (this.cookie) {
      headers.Cookie = this.cookie;
    }
    let fetchBody: any = undefined;
    if (opts.rawBody !== undefined) {
      fetchBody = opts.rawBody;
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(opts.body);
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method: opts.method || 'GET',
      headers,
      body: fetchBody,
    });
    const setCookies =
      typeof (res.headers as any).getSetCookie === 'function'
        ? ((res.headers as any).getSetCookie() as string[])
        : [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      if (pair.startsWith('vybe_sid=')) {
        this.cookie = pair;
      }
    }
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    const bodyText = buf.toString('utf8');
    let json: any = null;
    try {
      json = JSON.parse(bodyText);
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, bodyText, json, buf };
  }

  getCookieHeader(): string {
    return this.cookie;
  }
}

const originalKService = process.env.K_SERVICE;
const originalNodeEnv = process.env.NODE_ENV;
delete process.env.K_SERVICE;
if (process.env.NODE_ENV === 'production') {
  process.env.NODE_ENV = 'test';
}

delete process.env.S3_ACCESS_KEY_ID;
delete process.env.S3_SECRET_ACCESS_KEY;
delete process.env.S3_BUCKET;
delete process.env.S3_ENDPOINT;
delete process.env.S3_REGION;
delete process.env.S3_BUCKET_QUOTA_BYTES;
delete process.env.VYBE_STORAGE_ACCESS_KEY_ID;
delete process.env.VYBE_STORAGE_SECRET_ACCESS_KEY;
delete process.env.VYBE_STORAGE_BUCKET;
delete process.env.VYBE_STORAGE_ENDPOINT;
delete process.env.VYBE_STORAGE_REGION;

async function main() {
  const { ensureDatabaseReady } = await import('../server/db.ts');
  await ensureDatabaseReady();

  const { registerAuthAndAccountRoutes } = await import('../server/auth.ts');
  const { registerUserDataRoutes } = await import('../server/userData.ts');
  const { registerReplayRoutes } = await import('../server/replay.ts');
  const {
    attachRoomWebSocketServer,
    registerRoomRoutes,
    sanitizeTrackForRoom,
  } = await import('../server/rooms.ts');
  const {
    isValidMp3Buffer,
    registerLocalTrackRoutes,
  } = await import('../server/localAudio.ts');
  const {
    B2_FREE_TIER_BYTES,
    createPresignedS3GetUrl,
    getBucketQuotaBytes,
    getStorageDiagnostics,
    invalidateStorageUsageCache,
    signS3Request,
  } = await import('../server/storage.ts');

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  const allowAllOrigins = () => true;

  registerAuthAndAccountRoutes(app, {
    assertAllowedPostOrigin: allowAllOrigins,
    clearSpotifyCachesForUser: () => {},
    clearLegacySpotifyCookie: () => {},
  });
  registerUserDataRoutes(app, allowAllOrigins);
  registerReplayRoutes(app, allowAllOrigins);
  registerRoomRoutes(app, allowAllOrigins);
  registerLocalTrackRoutes(app, allowAllOrigins);

  const server = http.createServer(app);
  const wss = attachRoomWebSocketServer(server, allowAllOrigins);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}`;

  try {
    // 1. Register 3 standard VYBE users without Spotify
    const hostClient = new TestClient(baseUrl);
    const guestClient = new TestClient(baseUrl);
    const thirdClient = new TestClient(baseUrl);

    const regA = await hostClient.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'host@vybe.test',
        password: 'Password123!',
        displayName: 'Host User',
      },
    });
    assert.equal(regA.status, 201, regA.bodyText);
    const userAId = regA.json.user.id as string;

    const regB = await guestClient.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'guest@vybe.test',
        password: 'Password123!',
        displayName: 'Guest User',
      },
    });
    assert.equal(regB.status, 201, regB.bodyText);
    const userBId = regB.json.user.id as string;

    const regC = await thirdClient.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'third@vybe.test',
        password: 'Password123!',
        displayName: 'Third User',
      },
    });
    assert.equal(regC.status, 201, regC.bodyText);
    const userCId = regC.json.user.id as string;

    // 2. Collaborative Rooms Lifecycle, Permissions, Revision Concurrency, Voting, History, Kick & WS
    const createRoomRes = await hostClient.request('/api/rooms', {
      method: 'POST',
      body: {
        title: 'Studio Collaboration Test',
        hostControlsPlayback: true,
        allowEveryoneSuggest: true,
        allowEveryoneReorder: false,
        votingEnabled: true,
        fullyCollaborative: false,
      },
    });
    assert.equal(createRoomRes.status, 201, createRoomRes.bodyText);
    const roomId = createRoomRes.json.room.id as string;
    const inviteCode = createRoomRes.json.room.inviteCode as string;
    assert.equal(createRoomRes.json.room.revision, 1);

    const joinB = await guestClient.request('/api/rooms/join', {
      method: 'POST',
      body: { inviteCode },
    });
    assert.equal(joinB.status, 200, joinB.bodyText);
    const joinC = await thirdClient.request('/api/rooms/join', {
      method: 'POST',
      body: { inviteCode },
    });
    assert.equal(joinC.status, 200, joinC.bodyText);

    // Connect WebSockets for guest & third user and confirm immediate room:state snapshot on connect
    const guestWsMessages: any[] = [];
    const thirdWsMessages: any[] = [];

    const openWs = (client: TestClient, bucket: any[]) =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(
          `${wsBaseUrl}/ws/rooms?roomId=${encodeURIComponent(roomId)}`,
          {
            headers: {
              Origin: baseUrl,
              Cookie: client.getCookieHeader(),
            },
          }
        );
        ws.on('message', (data) => {
          try {
            bucket.push(JSON.parse(data.toString('utf8')));
          } catch {
            // ignore
          }
        });
        ws.once('open', () => resolve(ws));
        ws.once('error', reject);
      });

    const guestWs = await openWs(guestClient, guestWsMessages);
    const thirdWs = await openWs(thirdClient, thirdWsMessages);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(
      guestWsMessages.some((m) => m.type === 'room:state' && m.room?.id === roomId),
      'WS must push initial room:state immediately on connect'
    );

    const track1 = {
      id: 'sp-trk-1111111111111111111111',
      sourceType: 'spotify',
      title: 'Midnight Drift',
      artistName: 'Echo Lane',
      albumTitle: 'Horizon',
      duration: 210,
      artwork: 'https://i.scdn.co/image/ab67616d0000b273000000000000000000000001',
    };
    const track2 = {
      id: 'sp-trk-2222222222222222222222',
      sourceType: 'spotify',
      title: 'Solar Echoes',
      artistName: 'Lumen',
      albumTitle: 'Orbit',
      duration: 185,
      artwork: 'https://i.scdn.co/image/ab67616d0000b273000000000000000000000002',
    };
    const track3 = {
      id: 'sp-trk-3333333333333333333333',
      sourceType: 'spotify',
      title: 'Suggestion Song',
      artistName: 'Velvet Sky',
      albumTitle: 'Demos',
      duration: 200,
      artwork: 'https://i.scdn.co/image/ab67616d0000b273000000000000000000000003',
    };

    // Guest cannot Play Next when reorder is host-only
    const deniedNext = await guestClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track1, insertMode: 'next', expectedRevision: 1 },
    });
    assert.equal(deniedNext.status, 403);

    // Host enables Fully Collaborative mode
    const patchCollab = await hostClient.request(`/api/rooms/${roomId}/settings`, {
      method: 'PATCH',
      body: { fullyCollaborative: true, expectedRevision: 1 },
    });
    assert.equal(patchCollab.status, 200, patchCollab.bodyText);
    let currentRev = patchCollab.json.room.revision as number;
    assert.equal(patchCollab.json.room.permissions.fullyCollaborative, true);

    // Guest adds track1 at end; then stale revision check triggers 409 REVISION_CONFLICT
    const add1 = await guestClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track1, insertMode: 'end', expectedRevision: currentRev },
    });
    assert.equal(add1.status, 201, add1.bodyText);
    const staleRev = currentRev;
    currentRev = add1.json.room.revision as number;

    const conflictAdd = await hostClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track2, insertMode: 'end', expectedRevision: staleRev },
    });
    assert.equal(conflictAdd.status, 409);
    assert.equal(conflictAdd.json.error, 'REVISION_CONFLICT');
    assert.equal(conflictAdd.json.room.revision, currentRev);

    // Guest inserts track2 at front ('next')
    const add2Next = await guestClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track2, insertMode: 'next', expectedRevision: currentRev },
    });
    assert.equal(add2Next.status, 201, add2Next.bodyText);
    currentRev = add2Next.json.room.revision as number;
    assert.equal(add2Next.json.room.queue[0].trackId, track2.id);
    assert.equal(add2Next.json.room.queue[1].trackId, track1.id);

    // Duplicate warning & allowDuplicate override
    const dupRes = await hostClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track2, insertMode: 'end', expectedRevision: currentRev },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.json.error, 'DUPLICATE_TRACK');

    const dupOverrideRes = await hostClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: {
        track: track2,
        insertMode: 'end',
        allowDuplicate: true,
        expectedRevision: currentRev,
      },
    });
    assert.equal(dupOverrideRes.status, 201);
    currentRev = dupOverrideRes.json.room.revision as number;
    assert.equal(dupOverrideRes.json.room.queue.length, 3);

    // Suggestions workflow + approval
    const suggestRes = await guestClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: {
        track: track3,
        insertMode: 'suggest',
        expectedRevision: currentRev,
      },
    });
    assert.equal(suggestRes.status, 201);
    currentRev = suggestRes.json.room.revision as number;
    assert.equal(suggestRes.json.room.suggestions.length, 1);
    const sugItemId = suggestRes.json.room.suggestions[0].id as string;

    const approveRes = await hostClient.request(
      `/api/rooms/${roomId}/queue/${sugItemId}/approve`,
      {
        method: 'POST',
        body: { insertMode: 'next', expectedRevision: currentRev },
      }
    );
    assert.equal(approveRes.status, 200);
    currentRev = approveRes.json.room.revision as number;
    assert.equal(approveRes.json.room.suggestions.length, 0);
    assert.equal(approveRes.json.room.queue[0].id, sugItemId);

    // Upvote / Downvote net scoring
    const vHost = await hostClient.request(
      `/api/rooms/${roomId}/queue/${sugItemId}/vote`,
      {
        method: 'POST',
        body: { vote: 1, expectedRevision: currentRev },
      }
    );
    assert.equal(vHost.status, 200);
    currentRev = vHost.json.room.revision as number;

    const vGuestDown = await guestClient.request(
      `/api/rooms/${roomId}/queue/${sugItemId}/vote`,
      {
        method: 'POST',
        body: { vote: -1, expectedRevision: currentRev },
      }
    );
    assert.equal(vGuestDown.status, 200);
    currentRev = vGuestDown.json.room.revision as number;
    const votedItem = vGuestDown.json.room.queue.find((q: any) => q.id === sugItemId);
    assert.equal(votedItem.votes, 0);
    assert.equal(votedItem.upvotes, 1);
    assert.equal(votedItem.downvotes, 1);

    // Reorder queue
    const reversedIds = [...vGuestDown.json.room.queue].reverse().map((q: any) => q.id);
    const reorderRes = await guestClient.request(`/api/rooms/${roomId}/queue/reorder`, {
      method: 'POST',
      body: { orderedIds: reversedIds, expectedRevision: currentRev },
    });
    assert.equal(reorderRes.status, 200);
    currentRev = reorderRes.json.room.revision as number;
    assert.deepEqual(
      reorderRes.json.room.queue.map((q: any) => q.id),
      reversedIds
    );

    // Playback consumption into history
    const firstItem = reorderRes.json.room.queue[0];
    const playConsumeRes = await hostClient.request(`/api/rooms/${roomId}/playback`, {
      method: 'POST',
      body: {
        track: firstItem.track,
        positionMs: 0,
        isPlaying: true,
        consumeQueueItemId: firstItem.id,
        expectedRevision: currentRev,
      },
    });
    assert.equal(playConsumeRes.status, 200);
    currentRev = playConsumeRes.json.room.revision as number;
    assert.ok(playConsumeRes.json.room.history.some((h: any) => h.id === firstItem.id));

    // Queue Lock blocks guest edits, Host Unlock restores, Clear queue removes upcoming
    const lockRes = await hostClient.request(`/api/rooms/${roomId}/settings`, {
      method: 'PATCH',
      body: { queueLocked: true, expectedRevision: currentRev },
    });
    assert.equal(lockRes.status, 200);
    currentRev = lockRes.json.room.revision as number;

    const lockedGuestEdit = await guestClient.request(`/api/rooms/${roomId}/queue`, {
      method: 'POST',
      body: { track: track3, allowDuplicate: true, expectedRevision: currentRev },
    });
    assert.equal(lockedGuestEdit.status, 403);
    assert.equal(lockedGuestEdit.json.error, 'QUEUE_LOCKED');

    const clearRes = await hostClient.request(`/api/rooms/${roomId}/queue/clear`, {
      method: 'POST',
      body: { scope: 'queued', expectedRevision: currentRev },
    });
    assert.equal(clearRes.status, 200);
    currentRev = clearRes.json.room.revision as number;
    assert.equal(clearRes.json.room.queue.length, 0);

    // Host transfer (A -> B) & Kick (B kicks C -> room:kicked WS)
    const transferRes = await hostClient.request(`/api/rooms/${roomId}/transfer-host`, {
      method: 'POST',
      body: { targetUserId: userBId, expectedRevision: currentRev },
    });
    assert.equal(transferRes.status, 200);
    currentRev = transferRes.json.room.revision as number;
    assert.equal(transferRes.json.room.hostUserId, userBId);

    const kickRes = await guestClient.request(
      `/api/rooms/${roomId}/participants/${userCId}/kick`,
      {
        method: 'POST',
        body: { expectedRevision: currentRev },
      }
    );
    assert.equal(kickRes.status, 200);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(
      thirdWsMessages.some((m) => m.type === 'room:kicked' && m.roomId === roomId),
      'Kicked participant must receive WS room:kicked'
    );
    const kickedFetch = await thirdClient.request(`/api/rooms/${roomId}`);
    assert.equal(kickedFetch.status, 403);

    guestWs.close();
    thirdWs.close();

    // 3. Personal Local Audio Library, Magic-Byte Security, Private Range Streaming & Privacy
    assert.equal(isValidMp3Buffer(Buffer.from('<html>not mp3</html>')), false);
    assert.equal(isValidMp3Buffer(createTinyPngBuffer()), false);

    const spoofUpload = await hostClient.request('/api/local-tracks', {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Vybe-Filename': 'fake.mp3',
      },
      rawBody: Buffer.from('NOT_A_REAL_MP3_FILE_JUST_PLAIN_TEXT_SPOOFING_EXTENSION_SIZE_OVER_128_BYTES_'.repeat(3)),
    });
    assert.equal(spoofUpload.status, 415);
    assert.equal(spoofUpload.json.error, 'UNSUPPORTED_AUDIO_FORMAT');

    const mp3Buf = createValidMp3WithId3Fixture();
    const expectedSha = crypto.createHash('sha256').update(mp3Buf).digest('hex');

    const validUpload = await hostClient.request('/api/local-tracks', {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Vybe-Filename': 'Fallback Artist - Fallback Title.mp3',
      },
      rawBody: mp3Buf,
    });
    assert.equal(validUpload.status, 201, validUpload.bodyText);
    const localTrk = validUpload.json.track;
    assert.ok(localTrk.id.startsWith('local-trk-'));
    assert.equal(localTrk.sourceType, 'local');
    assert.equal(localTrk.title, 'Neon Test Signal');
    assert.equal(localTrk.artistName, 'Studio Fixture');
    assert.equal(localTrk.albumTitle, 'E2E Sessions');
    assert.equal(localTrk.trackNumber, 3);
    assert.equal(localTrk.releaseYear, 2025);
    assert.equal(localTrk.genre, 'Synthwave');
    assert.equal(localTrk.sha256, expectedSha);
    assert.equal(localTrk.hasCustomArtwork, true);
    assert.ok(localTrk.duration >= 1);

    // Signed media URL (?mt=) works without cookies (for mobile Safari <audio> & MediaSession artwork)
    // and enforces strict signature/purpose/tampering checks.
    const noCookieClient = new TestClient(baseUrl);
    assert.ok(new URL(localTrk.audioUrl as string, baseUrl).searchParams.get('mt'));
    assert.ok(new URL(localTrk.artwork as string, baseUrl).searchParams.get('mt'));

    const tokenRangeRes = await noCookieClient.request(localTrk.audioUrl as string, {
      headers: { Range: 'bytes=0-127' },
    });
    assert.equal(tokenRangeRes.status, 206);
    assert.equal(tokenRangeRes.buf.length, 128);
    assert.equal(Buffer.compare(tokenRangeRes.buf, mp3Buf.subarray(0, 128)), 0);

    const tokenHeadRes = await noCookieClient.request(localTrk.audioUrl as string, {
      method: 'HEAD',
    });
    assert.equal(tokenHeadRes.status, 200);
    assert.equal(tokenHeadRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(tokenHeadRes.headers.get('content-length'), String(mp3Buf.length));

    const tokenArtRes = await noCookieClient.request(localTrk.artwork as string);
    assert.equal(tokenArtRes.status, 200);
    assert.equal(tokenArtRes.headers.get('content-type'), 'image/png');

    const unauthNoToken = await noCookieClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/stream`
    );
    assert.equal(unauthNoToken.status, 401);

    const forgedTokenRes = await noCookieClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/stream?mt=Zm9yZ2Vk.aW52YWxpZA`
    );
    assert.equal(forgedTokenRes.status, 401);

    const streamTokenOnly = new URL(localTrk.audioUrl as string, baseUrl).searchParams.get('mt');
    const wrongPurposeArt = await noCookieClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/artwork?mt=${encodeURIComponent(streamTokenOnly || '')}`
    );
    assert.equal(wrongPurposeArt.status, 401);

    // Owner single-track hydration endpoint + non-owner isolation
    const singleTrackOwner = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}`
    );
    assert.equal(singleTrackOwner.status, 200);
    assert.equal(singleTrackOwner.json.track.mediaAvailable, true);
    assert.equal(singleTrackOwner.json.track.isPlayable, true);

    const singleTrackGuest = await guestClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}`
    );
    assert.equal(singleTrackGuest.status, 403);

    // Owner HTTP Range 206 stream succeeds; Non-owner receives 403 FORBIDDEN
    const ownerRange = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/stream`,
      {
        headers: { Range: 'bytes=0-127' },
      }
    );
    assert.equal(ownerRange.status, 206);
    assert.equal(ownerRange.buf.length, 128);
    assert.equal(
      ownerRange.headers.get('content-range'),
      `bytes 0-127/${mp3Buf.length}`
    );
    assert.equal(Buffer.compare(ownerRange.buf, mp3Buf.subarray(0, 128)), 0);

    const nonOwnerStream = await guestClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/stream`
    );
    assert.equal(nonOwnerStream.status, 403);

    const nonOwnerArt = await guestClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/artwork`
    );
    assert.equal(nonOwnerArt.status, 403);

    // Duplicate SHA-256 detection returns 200 duplicate:true without creating a second track
    const dupMp3Res = await hostClient.request('/api/local-tracks', {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Vybe-Filename': 'Duplicate Copy.mp3',
      },
      rawBody: mp3Buf,
    });
    assert.equal(dupMp3Res.status, 200, dupMp3Res.bodyText);
    assert.equal(dupMp3Res.json.duplicate, true);
    assert.equal(dupMp3Res.json.track.id, localTrk.id);

    // Sanitizer strips private local URLs when added to a room
    const sanitizedForRoom = sanitizeTrackForRoom(localTrk)!;
    assert.equal(sanitizedForRoom.sourceType, 'local');
    assert.equal(sanitizedForRoom.audioUrl, undefined);
    assert.equal(sanitizedForRoom.artwork, '');
    assert.equal(sanitizedForRoom.isPlayable, false);

    // Patch metadata + Spotify Artist Association + Custom Artwork PUT/DELETE
    const patchMeta = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}`,
      {
        method: 'PATCH',
        body: {
          title: 'Neon Test Signal (Mastered)',
          notes: 'Live analog synth session',
          spotifyArtistId: '1dfeR4HaWDbWqFHLkxsg1d',
          spotifyArtistName: 'Queen',
          spotifyArtistImageUrl: 'https://i.scdn.co/image/ab6761610000e5eb000000000000000000000001',
        },
      }
    );
    assert.equal(patchMeta.status, 200, patchMeta.bodyText);
    assert.equal(patchMeta.json.track.title, 'Neon Test Signal (Mastered)');
    assert.equal(patchMeta.json.track.notes, 'Live analog synth session');
    assert.equal(patchMeta.json.track.spotifyArtistId, '1dfeR4HaWDbWqFHLkxsg1d');

    const putArt = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/artwork`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/webp' },
        rawBody: createTinyWebpBuffer(),
      }
    );
    assert.equal(putArt.status, 200, putArt.bodyText);

    const delArt = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}/artwork`,
      { method: 'DELETE' }
    );
    assert.equal(delArt.status, 200);
    assert.equal(delArt.json.track.hasCustomArtwork, false);

    // 4. Persist playlist & playbackQueue containing local track, verify second-device login hydration
    const savePlRes = await hostClient.request('/api/user/data', {
      method: 'PUT',
      body: {
        playlists: [
          {
            id: 'pl-local-mix',
            name: 'Local + Spotify Mix',
            description: 'Mixed library playlist',
            trackIds: [localTrk.id, track1.id],
            createdAt: Date.now(),
          },
        ],
        favorites: [localTrk.id],
        playbackQueue: {
          manualQueue: [],
          queue: [localTrk.id, track1.id],
          queueIndex: 0,
          activeManualUid: null,
          currentTrackId: localTrk.id,
          queueContextLabel: 'Local + Spotify Mix',
          playbackPositionSec: 12.5,
          shuffle: false,
          repeat: 'off',
        },
      },
    });
    assert.equal(savePlRes.status, 200, savePlRes.bodyText);

    // Second device logs in as the same VYBE user and hydrates local track + mixed playlist + queue
    const secondDeviceClient = new TestClient(baseUrl);
    const secondLogin = await secondDeviceClient.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'host@vybe.test', password: 'Password123!' },
    });
    assert.equal(secondLogin.status, 200, secondLogin.bodyText);

    const secondLocalList = await secondDeviceClient.request('/api/local-tracks');
    assert.equal(secondLocalList.status, 200);
    assert.equal(secondLocalList.json.tracks.length, 1);
    assert.equal(secondLocalList.json.tracks[0].id, localTrk.id);
    assert.equal(secondLocalList.json.tracks[0].mediaAvailable, true);
    assert.equal(secondLocalList.json.tracks[0].isPlayable, true);
    assert.equal(secondLocalList.json.tracks[0].title, 'Neon Test Signal (Mastered)');

    const secondDeviceStream = await secondDeviceClient.request(
      secondLocalList.json.tracks[0].audioUrl,
      { headers: { Range: 'bytes=0-63' } }
    );
    assert.equal(secondDeviceStream.status, 206);
    assert.equal(Buffer.compare(secondDeviceStream.buf, mp3Buf.subarray(0, 64)), 0);

    const reloadData = await secondDeviceClient.request('/api/user/data');
    assert.equal(reloadData.status, 200);
    assert.ok(reloadData.json.playlists[0].trackIds.includes(localTrk.id));
    assert.ok(reloadData.json.favorites.includes(localTrk.id));
    assert.equal(reloadData.json.playbackQueue.currentTrackId, localTrk.id);
    assert.ok(reloadData.json.playbackQueue.queue.includes(localTrk.id));

    // Missing binary repair: remove stored file directly -> list reports mediaAvailable:false
    // without deleting row; re-uploading with X-Replace-Track-Id repairs track in place
    const storedAudioFiles: string[] = [];
    const walkDir = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkDir(full);
        else if (entry.name.endsWith('.mp3')) storedAudioFiles.push(full);
      }
    };
    walkDir(process.env.VYBE_LOCAL_STORAGE_DIR!);
    assert.equal(storedAudioFiles.length, 1);
    fs.unlinkSync(storedAudioFiles[0]);

    const afterLostBinary = await secondDeviceClient.request('/api/local-tracks');
    assert.equal(afterLostBinary.status, 200);
    assert.equal(afterLostBinary.json.tracks.length, 1);
    assert.equal(afterLostBinary.json.tracks[0].mediaAvailable, false);
    assert.equal(afterLostBinary.json.tracks[0].isPlayable, false);

    const repairRes = await secondDeviceClient.request('/api/local-tracks', {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Vybe-Filename': 'Repaired Track.mp3',
        'X-Replace-Track-Id': localTrk.id,
      },
      rawBody: mp3Buf,
    });
    assert.equal(repairRes.status, 200, repairRes.bodyText);
    assert.equal(repairRes.json.repaired, true);
    assert.equal(repairRes.json.track.id, localTrk.id);
    assert.equal(repairRes.json.track.mediaAvailable, true);
    assert.equal(repairRes.json.track.isPlayable, true);
    assert.equal(repairRes.json.track.title, 'Neon Test Signal (Mastered)');

    // Cloud runtime enforcement: when K_SERVICE is set without S3 env vars,
    // ephemeral fallback is blocked cleanly (503 CLOUD_STORAGE_NOT_CONFIGURED)
    const prevKService = process.env.K_SERVICE;
    process.env.K_SERVICE = 'vybe-cloud-run-verify';
    try {
      const blockedList = await hostClient.request('/api/local-tracks');
      assert.equal(blockedList.status, 200);
      assert.equal(blockedList.json.storage.ephemeralFallbackBlocked, true);
      assert.equal(blockedList.json.storage.uploadReady, false);
      assert.ok(blockedList.json.storage.missingS3EnvVars.includes('S3_BUCKET'));
      assert.ok(blockedList.json.storage.missingS3EnvVars.includes('S3_ACCESS_KEY_ID'));
      assert.ok(blockedList.json.storage.missingS3EnvVars.includes('S3_SECRET_ACCESS_KEY'));
      assert.ok(blockedList.json.storage.missingS3EnvVars.includes('S3_ENDPOINT'));
      assert.ok(blockedList.json.storage.missingS3EnvVars.includes('S3_REGION'));

      const modifiedMp3 = Buffer.from(mp3Buf);
      modifiedMp3[modifiedMp3.length - 1] ^= 0xff;
      const blockedUpload = await hostClient.request('/api/local-tracks', {
        method: 'POST',
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Vybe-Filename': 'ShouldFailInCloudWithoutS3.mp3',
        },
        rawBody: modifiedMp3,
      });
      assert.equal(blockedUpload.status, 503, blockedUpload.bodyText);
      assert.equal(blockedUpload.json.error, 'CLOUD_STORAGE_NOT_CONFIGURED');
      assert.ok(blockedUpload.json.missingEnvVars.includes('S3_BUCKET'));

      const blockedArt = await hostClient.request(
        `/api/local-tracks/${encodeURIComponent(localTrk.id)}/artwork`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'image/webp' },
          rawBody: createTinyWebpBuffer(),
        }
      );
      assert.equal(blockedArt.status, 503);
      assert.equal(blockedArt.json.error, 'CLOUD_STORAGE_NOT_CONFIGURED');
    } finally {
      if (prevKService === undefined) delete process.env.K_SERVICE;
      else process.env.K_SERVICE = prevKService;
    }

    // Verify SigV4 request builder preserves custom path prefixes, query params & emits valid auth headers
    const signedS3 = signS3Request({
      method: 'PUT',
      key: 'local-audio/user-1/track.mp3',
      payloadHash: expectedSha,
      extraHeaders: { 'content-type': 'audio/mpeg' },
      cfg: {
        bucket: 'vybe-user-audio',
        region: 'eu-central-003',
        accessKeyId: 'test-ak',
        secretAccessKey: 'test-sk',
        endpointUrl: 'https://storage.example.com/s3-prefix',
        forcePathStyle: true,
      },
    });
    assert.ok(
      signedS3.url.startsWith('https://storage.example.com/s3-prefix/vybe-user-audio/local-audio/user-1/track.mp3'),
      `Unexpected signed S3 URL: ${signedS3.url}`
    );
    assert.ok(signedS3.headers.Authorization.startsWith('AWS4-HMAC-SHA256 '));
    assert.ok(signedS3.headers.Authorization.includes('/eu-central-003/s3/aws4_request'));
    assert.equal(signedS3.headers['x-amz-content-sha256'], expectedSha);

    const signedVersions = signS3Request({
      method: 'GET',
      key: '',
      payloadHash: crypto.createHash('sha256').update('').digest('hex'),
      query: { versions: '', 'max-keys': '1000' },
      cfg: {
        bucket: 'vybe-user-audio',
        region: 'eu-central-003',
        accessKeyId: 'test-ak',
        secretAccessKey: 'test-sk',
        endpointUrl: 'https://s3.eu-central-003.backblazeb2.com',
        forcePathStyle: true,
      },
    });
    assert.equal(
      signedVersions.url,
      'https://s3.eu-central-003.backblazeb2.com/vybe-user-audio?max-keys=1000&versions='
    );

    const presignedB2 = createPresignedS3GetUrl({
      key: 'users/u1/tracks/t1/audio.mp3',
      expiresInSeconds: 300,
      cfg: {
        bucket: 'vybe-user-audio',
        region: 'eu-central-003',
        accessKeyId: 'test-ak',
        secretAccessKey: 'test-sk',
        endpointUrl: 'https://s3.eu-central-003.backblazeb2.com',
        forcePathStyle: true,
      },
    });
    const presignedParsed = new URL(presignedB2);
    assert.equal(presignedParsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
    assert.equal(presignedParsed.searchParams.get('X-Amz-Expires'), '300');
    assert.ok(presignedParsed.searchParams.get('X-Amz-Signature'));

    // Record Replay listening heartbeats for both Spotify and Local track
    const now = Date.now();
    const ev1 = await hostClient.request('/api/replay/heartbeat', {
      method: 'POST',
      body: {
        sessionNonce: 'session-nonce-local-1',
        trackId: localTrk.id,
        trackTitle: 'Neon Test Signal (Mastered)',
        artistName: 'Studio Fixture',
        albumTitle: 'E2E Sessions',
        sourceType: 'local',
        listenedMs: 45_000,
        trackDurationMs: 180_000,
        startedAt: now - 45_000,
        endedAt: now,
        dayKey: new Date(now).toISOString().slice(0, 10),
        hourOfDay: 15,
        isNewPlay: true,
      },
    });
    assert.equal(ev1.status, 200, ev1.bodyText);

    const ev2 = await hostClient.request('/api/replay/heartbeat', {
      method: 'POST',
      body: {
        sessionNonce: 'session-nonce-sp-1',
        trackId: track1.id,
        trackTitle: track1.title,
        artistName: track1.artistName,
        albumTitle: track1.albumTitle,
        sourceType: 'spotify',
        listenedMs: 60_000,
        trackDurationMs: 210_000,
        startedAt: now - 105_000,
        endedAt: now - 45_000,
        dayKey: new Date(now).toISOString().slice(0, 10),
        hourOfDay: 14,
        isNewPlay: true,
      },
    });
    assert.equal(ev2.status, 200, ev2.bodyText);

    const replaySummary = await hostClient.request('/api/replay/summary?range=all');
    assert.equal(replaySummary.status, 200, replaySummary.bodyText);
    assert.equal(replaySummary.json.sourceBreakdown.localMs, 45_000);
    assert.equal(replaySummary.json.sourceBreakdown.localPlays, 1);
    assert.equal(replaySummary.json.sourceBreakdown.spotifyMs, 60_000);
    assert.equal(replaySummary.json.sourceBreakdown.spotifyPlays, 1);

    // 5. Delete local track & verify quota returns to 0
    const delTrack = await hostClient.request(
      `/api/local-tracks/${encodeURIComponent(localTrk.id)}`,
      { method: 'DELETE' }
    );
    assert.equal(delTrack.status, 200);
    assert.equal(delTrack.json.usedBytes, 0);

    const listAfterDel = await hostClient.request('/api/local-tracks');
    assert.equal(listAfterDel.status, 200);
    assert.equal(listAfterDel.json.tracks.length, 0);
    assert.equal(listAfterDel.json.usedBytes, 0);

    // 6. Backblaze B2 S3-compatible integration tests (mock S3 HTTP server with object versions,
    // DeleteMarkers, Range 206 streaming, conservative <10 GB quota, and network error resilience)
    assert.ok(
      getBucketQuotaBytes() < B2_FREE_TIER_BYTES,
      'Default conservative bucket quota must be strictly below 10 GB Backblaze B2 free tier'
    );

    type StoredVersion = {
      key: string;
      versionId: string;
      isLatest: boolean;
      body: Buffer;
      contentType: string;
    };
    const b2Versions: StoredVersion[] = [];
    let b2ForceError = false;

    const escapeXml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const b2MockServer = http.createServer((req, res) => {
      if (b2ForceError) {
        res.statusCode = 503;
        res.end('Simulated B2 outage');
        return;
      }
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathParts = reqUrl.pathname.replace(/^\/+/, '').split('/');
      const bucketPart = pathParts[0] || '';
      const keyPart = decodeURIComponent(pathParts.slice(1).join('/'));

      if (bucketPart !== 'vybe-user-audio') {
        res.statusCode = 404;
        res.end('NoSuchBucket');
        return;
      }
      const authHeader = String(req.headers.authorization || '');
      assert.ok(
        authHeader.includes('Credential=b2_test_key_id/') &&
          authHeader.includes('/eu-central-003/s3/aws4_request'),
        `Invalid SigV4 header on mock B2: ${authHeader}`
      );

      if (req.method === 'GET' && !keyPart && reqUrl.searchParams.has('versions')) {
        const versionsXml = b2Versions
          .map(
            (v) =>
              `<Version><Key>${escapeXml(v.key)}</Key><VersionId>${escapeXml(v.versionId)}</VersionId><IsLatest>${v.isLatest ? 'true' : 'false'}</IsLatest><Size>${v.body.length}</Size></Version>`
          )
          .join('');
        res.setHeader('Content-Type', 'application/xml');
        res.statusCode = 200;
        res.end(
          `<?xml version="1.0" encoding="UTF-8"?><ListVersionsResult><Name>vybe-user-audio</Name><IsTruncated>false</IsTruncated>${versionsXml}</ListVersionsResult>`
        );
        return;
      }

      if (req.method === 'PUT' && keyPart) {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        req.on('end', () => {
          const body = Buffer.concat(chunks);
          for (const existing of b2Versions) {
            if (existing.key === keyPart && existing.isLatest) {
              existing.isLatest = false;
            }
          }
          b2Versions.push({
            key: keyPart,
            versionId: `v_${crypto.randomBytes(6).toString('hex')}`,
            isLatest: true,
            body,
            contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          });
          res.statusCode = 200;
          res.end();
        });
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && keyPart) {
        const latest = [...b2Versions]
          .reverse()
          .find((v) => v.key === keyPart && v.isLatest);
        if (!latest) {
          res.statusCode = 404;
          res.end('NoSuchKey');
          return;
        }
        const total = latest.body.length;
        const range = String(req.headers.range || '');
        if (range.startsWith('bytes=')) {
          const [sStr, eStr] = range.slice(6).split('-');
          const start = Number(sStr || 0);
          const end = eStr ? Math.min(total - 1, Number(eStr)) : total - 1;
          const slice = latest.body.subarray(start, end + 1);
          res.statusCode = 206;
          res.setHeader('Content-Type', latest.contentType);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(slice.length));
          res.end(req.method === 'HEAD' ? undefined : slice);
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', latest.contentType);
        res.setHeader('Content-Length', String(total));
        res.end(req.method === 'HEAD' ? undefined : latest.body);
        return;
      }

      if (req.method === 'DELETE' && keyPart) {
        // Simulate Backblaze B2 default DeleteMarker: mark existing version non-latest while retaining its bytes
        for (const existing of b2Versions) {
          if (existing.key === keyPart && existing.isLatest) {
            existing.isLatest = false;
          }
        }
        res.statusCode = 204;
        res.end();
        return;
      }

      res.statusCode = 400;
      res.end('Unsupported mock B2 op');
    });

    await new Promise<void>((resolve) => b2MockServer.listen(0, '127.0.0.1', resolve));
    const b2Addr = b2MockServer.address();
    assert.ok(b2Addr && typeof b2Addr === 'object');
    process.env.S3_ACCESS_KEY_ID = 'b2_test_key_id';
    process.env.S3_SECRET_ACCESS_KEY = 'b2_test_secret_never_expose';
    process.env.S3_BUCKET = 'vybe-user-audio';
    process.env.S3_ENDPOINT = `http://127.0.0.1:${b2Addr.port}`;
    process.env.S3_REGION = 'eu-central-003';
    invalidateStorageUsageCache();

    try {
      const diagB2 = getStorageDiagnostics();
      assert.equal(diagB2.provider, 's3');
      assert.equal(diagB2.configuredS3, true);
      assert.equal(diagB2.persistentAcrossRedeploys, true);
      assert.equal(diagB2.persistent, true);
      assert.equal(diagB2.bucketName, 'vybe-user-audio');
      assert.equal(diagB2.region, 'eu-central-003');

      const b2Mp3 = createValidMp3WithId3Fixture();
      const b2Upload = await hostClient.request('/api/local-tracks', {
        method: 'POST',
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Vybe-Filename': 'B2 Private Track.mp3',
        },
        rawBody: b2Mp3,
      });
      assert.equal(b2Upload.status, 201, b2Upload.bodyText);
      const b2Track = b2Upload.json.track;
      assert.equal(b2Track.storageProvider, 's3');

      // Never expose B2 credentials in API JSON responses
      assert.equal(b2Upload.bodyText.includes('b2_test_key_id'), false);
      assert.equal(b2Upload.bodyText.includes('b2_test_secret_never_expose'), false);

      // Stream private B2 object via authenticated VYBE Range 206 endpoint + verify non-owner blocked
      const b2StreamRange = await hostClient.request(b2Track.audioUrl as string, {
        headers: { Range: 'bytes=0-127' },
      });
      assert.equal(b2StreamRange.status, 206);
      assert.equal(Buffer.compare(b2StreamRange.buf, b2Mp3.subarray(0, 128)), 0);

      const guestB2Blocked = await guestClient.request(
        `/api/local-tracks/${encodeURIComponent(b2Track.id)}/stream`
      );
      assert.equal(guestB2Blocked.status, 403);

      const guestB2DelBlocked = await guestClient.request(
        `/api/local-tracks/${encodeURIComponent(b2Track.id)}`,
        { method: 'DELETE' }
      );
      assert.equal(guestB2DelBlocked.status, 404);

      // Simulate transient B2 outage on a second upload: must return 503 and preserve existing track/metadata!
      const b2Mp3Alt = Buffer.from(b2Mp3);
      b2Mp3Alt[b2Mp3Alt.length - 1] ^= 0x0f;
      b2ForceError = true;
      invalidateStorageUsageCache();
      const failedUploadDuringOutage = await hostClient.request('/api/local-tracks', {
        method: 'POST',
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Vybe-Filename': 'Outage Fail.mp3',
        },
        rawBody: b2Mp3Alt,
      });
      assert.equal(failedUploadDuringOutage.status, 503);
      assert.equal(failedUploadDuringOutage.json.error, 'STORAGE_UNAVAILABLE');

      // Metadata list still works gracefully during outage without deleting or losing tracks
      const listDuringOutage = await hostClient.request('/api/local-tracks');
      assert.equal(listDuringOutage.status, 200);
      assert.equal(listDuringOutage.json.tracks.length, 1);
      assert.equal(listDuringOutage.json.tracks[0].id, b2Track.id);
      assert.equal(listDuringOutage.json.usageVerified, false);
      b2ForceError = false;
      invalidateStorageUsageCache();

      // Verify conservative bucket quota enforcement (< 10 GB)
      process.env.S3_BUCKET_QUOTA_BYTES = String(50 * 1024 * 1024);
      // Add a retained deleted-file version pushing usage near the 50 MB quota
      b2Versions.push({
        key: `users/${userAId}/tracks/old-deleted/audio.mp3`,
        versionId: 'v_deleted_retained',
        isLatest: false,
        body: Buffer.alloc(50 * 1024 * 1024),
        contentType: 'audio/mpeg',
      });
      invalidateStorageUsageCache();

      const quotaList = await hostClient.request('/api/local-tracks');
      assert.equal(quotaList.status, 200);
      assert.ok(
        quotaList.json.retainedVersionBytes >= 50 * 1024 * 1024,
        'Usage calculation must account for retained object versions / deleted files'
      );
      assert.ok(quotaList.json.usedBytes >= 50 * 1024 * 1024);
      assert.ok(quotaList.json.bucketUsedBytes >= 50 * 1024 * 1024);

      const quotaRejectUpload = await hostClient.request('/api/local-tracks', {
        method: 'POST',
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Vybe-Filename': 'Over Quota.mp3',
        },
        rawBody: b2Mp3Alt,
      });
      assert.equal(quotaRejectUpload.status, 413);
      assert.equal(quotaRejectUpload.json.error, 'QUOTA_EXCEEDED');

      // Delete B2 track: DB row removed; B2 retained version still counted in bucket usage
      const delB2 = await hostClient.request(
        `/api/local-tracks/${encodeURIComponent(b2Track.id)}`,
        { method: 'DELETE' }
      );
      assert.equal(delB2.status, 200);
      assert.ok(delB2.json.usedBytes > 0, 'Retained deleted B2 versions still count toward usage');
    } finally {
      delete process.env.S3_ACCESS_KEY_ID;
      delete process.env.S3_SECRET_ACCESS_KEY;
      delete process.env.S3_BUCKET;
      delete process.env.S3_ENDPOINT;
      delete process.env.S3_REGION;
      delete process.env.S3_BUCKET_QUOTA_BYTES;
      invalidateStorageUsageCache();
      b2MockServer.close();
    }

    assert.ok(userAId && userBId && userCId);
    console.log(
      'ALL COLLABORATIVE ROOMS, CONCURRENCY, WS SYNC, PRIVATE LOCAL AUDIO, BACKBLAZE B2 S3, SANITIZATION & REPLAY CHECKS PASSED'
    );
  } finally {
    wss.close();
    server.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
