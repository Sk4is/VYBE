import crypto from 'node:crypto';
import { desc, eq, and } from 'drizzle-orm';
import express, { type Express, type Request, type Response } from 'express';
import { parseBuffer } from 'music-metadata';
import { getAuthenticatedUser, getReqAuthUser, requireAuth } from './auth.ts';
import { getMediaSigningSecretKey } from './crypto.ts';
import { db, formatSafeDbError, localTracks, type DbLocalTrackRow } from './db.ts';
import {
  checkStorageObjectExists,
  deleteStorageObject,
  getBucketQuotaBytes,
  getStorageDiagnostics,
  getStorageObjectRange,
  getStorageUsageSnapshot,
  putStorageObject,
  StorageConfigurationError,
  StorageServiceError,
} from './storage.ts';

export const MAX_LOCAL_AUDIO_FILE_BYTES = Math.min(
  50 * 1024 * 1024,
  Math.max(
    5 * 1024 * 1024,
    Number(process.env.VYBE_LOCAL_MAX_FILE_BYTES || 30 * 1024 * 1024)
  )
);

export const LOCAL_AUDIO_QUOTA_BYTES_PER_USER = Math.min(
  2 * 1024 * 1024 * 1024,
  Math.max(
    50 * 1024 * 1024,
    Number(process.env.VYBE_LOCAL_USER_QUOTA_BYTES || 250 * 1024 * 1024)
  )
);

export const MAX_TRACK_ARTWORK_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_ARTWORK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function sanitizeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\0/g, '').trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function sanitizeUploadedFilename(raw: unknown): string {
  const base = sanitizeString(raw, 220)
    .split(/[/\\]/)
    .pop() || 'track.mp3';
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 180) || 'track.mp3';
}

export function detectImageMimeFromMagicBytes(
  buf: Buffer
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function hasValidMpegFrameSync(buf: Buffer, startOffset = 0): boolean {
  const limit = Math.min(buf.length - 4, startOffset + 8192);
  for (let i = Math.max(0, startOffset); i <= limit; i += 1) {
    const b0 = buf[i];
    const b1 = buf[i + 1];
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) continue;
    const versionBits = (b1 >> 3) & 0x03; // 01 reserved
    const layerBits = (b1 >> 1) & 0x03; // 00 reserved, 01 = Layer III (MP3)
    const b2 = buf[i + 2];
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    if (
      versionBits !== 1 &&
      layerBits === 1 &&
      bitrateIdx !== 0x0f &&
      bitrateIdx !== 0 &&
      sampleRateIdx !== 0x03
    ) {
      return true;
    }
  }
  return false;
}

export function isValidMp3Buffer(buf: Buffer): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 128) return false;

  // Check ID3v2 header ("ID3" + major < 0xFF, minor < 0xFF, valid syncsafe size)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const major = buf[3];
    const minor = buf[4];
    if (major < 0xff && minor < 0xff && (buf[6] & 0x80) === 0 && (buf[7] & 0x80) === 0 && (buf[8] & 0x80) === 0 && (buf[9] & 0x80) === 0) {
      const tagSize =
        ((buf[6] & 0x7f) << 21) |
        ((buf[7] & 0x7f) << 14) |
        ((buf[8] & 0x7f) << 7) |
        (buf[9] & 0x7f);
      const audioStart = 10 + tagSize;
      if (audioStart < buf.length - 4) {
        return hasValidMpegFrameSync(buf, audioStart) || true;
      }
      return tagSize > 0 && buf.length >= 128;
    }
  }

  return hasValidMpegFrameSync(buf, 0);
}

function deriveFallbackTitleAndArtist(filename: string): {
  title: string;
  artistName: string;
} {
  const stem = filename.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const split = stem.split(/\s+-\s+/);
  if (split.length >= 2 && split[0].trim() && split[1].trim()) {
    return {
      artistName: split[0].trim().slice(0, 140),
      title: split.slice(1).join(' - ').trim().slice(0, 180),
    };
  }
  return {
    title: (stem || 'Untitled Track').slice(0, 180),
    artistName: 'Unknown Artist',
  };
}

function sanitizeSpotifyArtistImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (
      host === 'i.scdn.co' ||
      host.endsWith('.scdn.co') ||
      host.endsWith('.spotifycdn.com')
    ) {
      return u.toString().slice(0, 480);
    }
    return null;
  } catch {
    return null;
  }
}

const MEDIA_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2-hour short-lived signed stream token

function createLocalMediaToken(params: {
  trackId: string;
  userId: string;
  purpose: 'stream' | 'artwork';
  ttlMs?: number;
}): string {
  const payloadObj = {
    t: params.trackId,
    u: params.userId,
    p: params.purpose,
    e: Date.now() + (params.ttlMs ?? MEDIA_TOKEN_TTL_MS),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getMediaSigningSecretKey())
    .update(payloadB64, 'utf8')
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyLocalMediaToken(
  rawToken: unknown,
  expected: { trackId: string; purpose: 'stream' | 'artwork' }
): { userId: string } | null {
  if (typeof rawToken !== 'string' || !rawToken.includes('.')) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getMediaSigningSecretKey())
      .update(payloadB64, 'utf8')
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { t?: unknown; u?: unknown; p?: unknown; e?: unknown };
    if (
      decoded.t !== expected.trackId ||
      decoded.p !== expected.purpose ||
      typeof decoded.u !== 'string' ||
      !decoded.u ||
      typeof decoded.e !== 'number' ||
      !Number.isFinite(decoded.e) ||
      decoded.e < Date.now()
    ) {
      return null;
    }
    return { userId: decoded.u };
  } catch {
    return null;
  }
}

async function authorizeLocalMediaRequest(
  req: Request,
  track: DbLocalTrackRow,
  purpose: 'stream' | 'artwork'
): Promise<'ok' | 'unauthorized' | 'forbidden'> {
  const cookieUser = await getAuthenticatedUser(req);
  if (cookieUser) {
    return cookieUser.id === track.userId ? 'ok' : 'forbidden';
  }
  const token = verifyLocalMediaToken(req.query.mt, {
    trackId: track.id,
    purpose,
  });
  if (token && token.userId === track.userId) {
    return 'ok';
  }
  return 'unauthorized';
}

export interface SerializedLocalTrack {
  id: string;
  sourceType: 'local';
  sourceLabel: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  trackNumber: number;
  releaseYear: number | null;
  genre: string;
  notes: string;
  duration: number;
  artwork: string;
  hasCustomArtwork: boolean;
  artworkUpdatedAt: number;
  audioUrl: string;
  mediaKind: 'audio';
  isPlayable: boolean;
  mediaAvailable: boolean;
  storageProvider: string;
  fileSizeBytes: number;
  sha256: string;
  originalFilename: string;
  spotifyArtistId: string | null;
  spotifyArtistName: string | null;
  spotifyArtistImageUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

export function serializeLocalTrackRow(
  row: DbLocalTrackRow,
  mediaAvailable = true
): SerializedLocalTrack {
  const hasCustomArtwork = Boolean(row.artworkStorageKey);
  const v = Number(row.artworkUpdatedAt || row.updatedAt || 1);
  const streamToken = createLocalMediaToken({
    trackId: row.id,
    userId: row.userId,
    purpose: 'stream',
  });
  const artworkToken = hasCustomArtwork
    ? createLocalMediaToken({
        trackId: row.id,
        userId: row.userId,
        purpose: 'artwork',
      })
    : '';
  return {
    id: row.id,
    sourceType: 'local',
    sourceLabel: 'Local Library',
    title: row.title,
    artistId: row.spotifyArtistId
      ? `sp-art-${row.spotifyArtistId}`
      : `local-art-${encodeURIComponent(row.artistName.toLowerCase().slice(0, 64))}`,
    artistName: row.artistName,
    albumId: `local-alb-${row.id}`,
    albumTitle: row.albumTitle || 'Personal Library',
    trackNumber: row.trackNumber ?? 1,
    releaseYear: row.releaseYear ?? null,
    genre: row.genre || 'Personal Audio',
    notes: row.notes || '',
    duration: Math.max(0, Number(row.durationSec || 0)),
    artwork: hasCustomArtwork
      ? `/api/local-tracks/${encodeURIComponent(row.id)}/artwork?v=${v}&mt=${encodeURIComponent(artworkToken)}`
      : '',
    hasCustomArtwork,
    artworkUpdatedAt: v,
    audioUrl: `/api/local-tracks/${encodeURIComponent(row.id)}/stream?mt=${encodeURIComponent(streamToken)}`,
    mediaKind: 'audio',
    isPlayable: mediaAvailable,
    mediaAvailable,
    storageProvider: row.storageProvider || 'local-fs',
    fileSizeBytes: Number(row.fileSizeBytes || 0),
    sha256: row.sha256,
    originalFilename: row.originalFilename,
    spotifyArtistId: row.spotifyArtistId ?? null,
    spotifyArtistName: row.spotifyArtistName ?? null,
    spotifyArtistImageUrl: row.spotifyArtistImageUrl ?? null,
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  };
}

export async function listUserLocalTracksWithQuota(userId: string): Promise<{
  tracks: SerializedLocalTrack[];
  usedBytes: number;
  quotaBytes: number;
  maxFileBytes: number;
  bucketUsedBytes: number;
  bucketQuotaBytes: number;
  retainedVersionBytes: number;
  usageVerified: boolean;
  storage: ReturnType<typeof getStorageDiagnostics> & {
    bucketUsedBytes: number;
    bucketQuotaBytes: number;
    retainedVersionBytes: number;
    bucketVersionAndDeletedBytes: number;
    usageVerified: boolean;
  };
}> {
  const rows = await db
    .select()
    .from(localTracks)
    .where(eq(localTracks.userId, userId))
    .orderBy(desc(localTracks.createdAt));

  let dbUsedBytes = 0;
  for (const r of rows) {
    dbUsedBytes += Math.max(0, Number(r.fileSizeBytes || 0));
  }

  const diag = getStorageDiagnostics();
  const usage = await getStorageUsageSnapshot(userId, { failSoft: true });
  const bucketQuotaBytes = getBucketQuotaBytes();
  const usedBytes =
    diag.configuredS3 && usage.verified
      ? Math.max(dbUsedBytes, usage.userTotalBytes)
      : dbUsedBytes;
  const bucketUsedBytes = usage.verified ? usage.bucketTotalBytes : dbUsedBytes;
  const retainedVersionBytes = usage.verified ? usage.userVersionAndDeletedBytes : 0;

  const tracks = await Promise.all(
    rows.map(async (r) => {
      const available =
        r.storageProvider === 's3'
          ? diag.configuredS3
          : await checkStorageObjectExists({
              provider: r.storageProvider,
              key: r.storageKey,
            });
      return serializeLocalTrackRow(r, available);
    })
  );

  return {
    tracks,
    usedBytes,
    quotaBytes: LOCAL_AUDIO_QUOTA_BYTES_PER_USER,
    maxFileBytes: MAX_LOCAL_AUDIO_FILE_BYTES,
    bucketUsedBytes,
    bucketQuotaBytes,
    retainedVersionBytes,
    usageVerified: usage.verified,
    storage: {
      ...diag,
      bucketUsedBytes,
      bucketQuotaBytes,
      retainedVersionBytes,
      bucketVersionAndDeletedBytes: usage.verified
        ? usage.bucketVersionAndDeletedBytes
        : 0,
      usageVerified: usage.verified,
    },
  };
}

export async function deleteAllLocalTracksForUser(userId: string): Promise<void> {
  const rows = await db
    .select({
      storageProvider: localTracks.storageProvider,
      storageKey: localTracks.storageKey,
      artworkStorageProvider: localTracks.artworkStorageProvider,
      artworkStorageKey: localTracks.artworkStorageKey,
    })
    .from(localTracks)
    .where(eq(localTracks.userId, userId));

  for (const r of rows) {
    await Promise.allSettled([
      deleteStorageObject({ provider: r.storageProvider, key: r.storageKey }),
      r.artworkStorageKey
        ? deleteStorageObject({
            provider: r.artworkStorageProvider,
            key: r.artworkStorageKey,
          })
        : Promise.resolve(),
    ]);
  }
}

export function registerLocalTrackRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  const rawAudioParser = express.raw({
    type: ['audio/mpeg', 'audio/mp3', 'application/octet-stream'],
    limit: `${Math.ceil(MAX_LOCAL_AUDIO_FILE_BYTES / (1024 * 1024)) + 2}mb`,
  });

  const rawArtworkParser = express.raw({
    type: ALLOWED_ARTWORK_TYPES,
    limit: '2560kb',
  });

  const handleRawBodyErr = (
    err: unknown,
    _req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj.type === 'entity.too.large' || errObj.status === 413) {
      res.status(413).json({
        error: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the maximum allowed size limit.',
      });
      return;
    }
    res.status(400).json({
      error: 'INVALID_UPLOAD_BODY',
      message: 'Malformed upload stream.',
    });
  };

  app.get('/api/local-tracks', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const result = await listUserLocalTracksWithQuota(authUser.id);
      res.json(result);
    } catch (err) {
      console.error(
        `[VYBE LocalAudio] GET /api/local-tracks failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load your local audio library.',
      });
    }
  });

  app.get('/api/local-tracks/:id', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const trackId = String(req.params.id || '').trim();
    if (!trackId) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid track ID.' });
      return;
    }
    try {
      const rows = await db
        .select()
        .from(localTracks)
        .where(eq(localTracks.id, trackId))
        .limit(1);
      const row = rows[0];
      if (!row) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Local track not found.' });
        return;
      }
      if (row.userId !== authUser.id) {
        res.status(403).json({
          error: 'FORBIDDEN',
          message: 'Private local audio files belong exclusively to their uploader.',
        });
        return;
      }
      const diag = getStorageDiagnostics();
      const available =
        row.storageProvider === 's3' && !diag.configuredS3
          ? false
          : await checkStorageObjectExists({
              provider: row.storageProvider,
              key: row.storageKey,
            });
      res.json({
        track: serializeLocalTrackRow(row, available),
        storage: diag,
      });
    } catch (err) {
      console.error(
        `[VYBE LocalAudio] GET /api/local-tracks/${trackId} failed:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load local track.',
      });
    }
  });

  app.post(
    '/api/local-tracks',
    requireAuth,
    rawAudioParser,
    handleRawBodyErr,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Origin not allowed for upload.',
        });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const storageDiag = getStorageDiagnostics();
      if (!storageDiag.uploadReady) {
        res.status(503).json({
          error: 'CLOUD_STORAGE_NOT_CONFIGURED',
          message: `Permanent cloud audio storage is not configured on this server. Missing environment variables: ${storageDiag.missingS3EnvVars.join(', ')}. Configure a private Backblaze B2 (S3-compatible) bucket before uploading persistent MP3 files.`,
          missingEnvVars: storageDiag.missingS3EnvVars,
          optionalEnvVars: storageDiag.optionalS3EnvVars,
          storage: storageDiag,
        });
        return;
      }

      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({
          error: 'EMPTY_FILE',
          message: 'Please choose a valid MP3 audio file to upload.',
        });
        return;
      }
      if (buf.length > MAX_LOCAL_AUDIO_FILE_BYTES) {
        res.status(413).json({
          error: 'FILE_TOO_LARGE',
          message: `MP3 files must be ${Math.round(
            MAX_LOCAL_AUDIO_FILE_BYTES / (1024 * 1024)
          )} MB or smaller.`,
        });
        return;
      }

      const rawHeaderName = req.header('x-file-name') || 'track.mp3';
      let decodedHeaderName = rawHeaderName;
      try {
        decodedHeaderName = decodeURIComponent(rawHeaderName);
      } catch {
        // Use raw header if not URI-encoded
      }
      const originalFilename = sanitizeUploadedFilename(decodedHeaderName);
      const ext = originalFilename.split('.').pop()?.toLowerCase() || '';
      const rawMime = (req.header('x-file-mime') || req.header('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();

      const allowedMimeOrExt =
        ext === 'mp3' ||
        rawMime === 'audio/mpeg' ||
        rawMime === 'audio/mp3' ||
        rawMime === 'application/octet-stream';

      if (!allowedMimeOrExt || !isValidMp3Buffer(buf)) {
        res.status(415).json({
          error: 'UNSUPPORTED_AUDIO_FORMAT',
          message:
            'Only valid MP3 audio files are supported. Check the file format and try again.',
        });
        return;
      }

      const replaceTrackId = sanitizeString(req.header('x-replace-track-id'), 160);

      try {
        const existingRows = await db
          .select()
          .from(localTracks)
          .where(eq(localTracks.userId, authUser.id));

        const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

        const replaceTarget = replaceTrackId
          ? existingRows.find((r) => r.id === replaceTrackId) || null
          : null;
        if (replaceTrackId && !replaceTarget) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Target track to restore was not found in your account.',
          });
          return;
        }

        const currentUsed = existingRows.reduce((sum, r) => {
          if (replaceTarget && r.id === replaceTarget.id) return sum;
          return sum + Math.max(0, Number(r.fileSizeBytes || 0));
        }, 0);

        // Deduplicate identical uploads unless restoring a broken track or explicit replace
        const duplicateRow = !replaceTarget
          ? existingRows.find((r) => r.sha256 === sha256)
          : undefined;
        if (duplicateRow) {
          const dupBinaryPresent = await checkStorageObjectExists({
            provider: duplicateRow.storageProvider,
            key: duplicateRow.storageKey,
          });
          if (dupBinaryPresent) {
            res.status(200).json({
              duplicate: true,
              track: serializeLocalTrackRow(duplicateRow, true),
              usedBytes: existingRows.reduce(
                (sum, r) => sum + Math.max(0, Number(r.fileSizeBytes || 0)),
                0
              ),
              quotaBytes: LOCAL_AUDIO_QUOTA_BYTES_PER_USER,
              maxFileBytes: MAX_LOCAL_AUDIO_FILE_BYTES,
              storage: getStorageDiagnostics(),
            });
            return;
          }
        }

        const usage = await getStorageUsageSnapshot(authUser.id, { failSoft: false });
        const effectiveUserUsed =
          usage.provider === 's3'
            ? Math.max(currentUsed, usage.userTotalBytes)
            : currentUsed;

        if (effectiveUserUsed + buf.length > LOCAL_AUDIO_QUOTA_BYTES_PER_USER) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: `Personal local storage quota (${Math.round(
              LOCAL_AUDIO_QUOTA_BYTES_PER_USER / (1024 * 1024)
            )} MB, including retained object versions) reached. Delete unused tracks before uploading.`,
          });
          return;
        }
        if (
          usage.provider === 's3' &&
          usage.bucketTotalBytes + buf.length > usage.bucketQuotaBytes
        ) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: `Bucket storage safety limit (${(
              usage.bucketQuotaBytes /
              1_000_000_000
            ).toFixed(1)} GB below the 10 GB free tier, including versions and deleted-file retention) reached.`,
          });
          return;
        }

        // Parse ID3 metadata and verify actual container
        let parsedTitle = '';
        let parsedArtist = '';
        let parsedAlbum = '';
        let parsedYear: number | null = null;
        let parsedTrackNo: number | null = null;
        let parsedGenre = '';
        let parsedDuration = 0;
        let embeddedPicture: { buf: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' } | null =
          null;

        try {
          const meta = await parseBuffer(
            buf,
            { mimeType: 'audio/mpeg', size: buf.length },
            { duration: true }
          );
          if (meta.format?.container && meta.format.container !== 'MPEG') {
            res.status(415).json({
              error: 'UNSUPPORTED_AUDIO_FORMAT',
              message: 'Only valid MP3 audio files are supported.',
            });
            return;
          }
          parsedTitle = sanitizeString(meta.common?.title, 180);
          parsedArtist = sanitizeString(
            meta.common?.artist ||
              (Array.isArray(meta.common?.artists)
                ? meta.common.artists.join(', ')
                : ''),
            160
          );
          parsedAlbum = sanitizeString(meta.common?.album, 180);
          if (
            typeof meta.common?.year === 'number' &&
            meta.common.year >= 1900 &&
            meta.common.year <= 2100
          ) {
            parsedYear = meta.common.year;
          }
          if (
            typeof meta.common?.trackNumber === 'number' &&
            meta.common.trackNumber >= 1 &&
            meta.common.trackNumber <= 999
          ) {
            parsedTrackNo = meta.common.trackNumber;
          }
          if (Array.isArray(meta.common?.genres) && meta.common.genres[0]) {
            parsedGenre = sanitizeString(meta.common.genres[0], 64);
          }
          if (
            typeof meta.format?.duration === 'number' &&
            Number.isFinite(meta.format.duration) &&
            meta.format.duration > 0
          ) {
            parsedDuration = Math.round(meta.format.duration);
          }
          const pic = meta.common?.picture?.[0];
          if (pic?.data && pic.data.length > 0 && pic.data.length <= MAX_TRACK_ARTWORK_BYTES) {
            const picBuf = Buffer.from(pic.data);
            const picMime = detectImageMimeFromMagicBytes(picBuf);
            if (picMime) {
              embeddedPicture = { buf: picBuf, mime: picMime };
            }
          }
        } catch {
          // Proceed with filename-derived metadata when ID3 block is absent/malformed, provided MP3 sync passed
        }

        const fallback = deriveFallbackTitleAndArtist(originalFilename);
        const title = parsedTitle || fallback.title;
        const artistName = parsedArtist || fallback.artistName;
        const albumTitle = parsedAlbum || 'Personal Library';
        const genre = parsedGenre || 'Personal Audio';

        const repairRow = replaceTarget || duplicateRow || null;
        const trackId = repairRow ? repairRow.id : `local-trk-${crypto.randomUUID()}`;
        const now = Date.now();
        const audioKey = repairRow
          ? `users/${authUser.id}/tracks/${trackId}/audio-${now}.mp3`
          : `users/${authUser.id}/tracks/${trackId}/audio.mp3`;

        const projectedTotalWithArtwork =
          buf.length +
          (embeddedPicture && (!repairRow || !repairRow.artworkStorageKey)
            ? embeddedPicture.buf.length
            : 0);
        if (effectiveUserUsed + projectedTotalWithArtwork > LOCAL_AUDIO_QUOTA_BYTES_PER_USER) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: `Personal local storage quota (${Math.round(
              LOCAL_AUDIO_QUOTA_BYTES_PER_USER / (1024 * 1024)
            )} MB) would be exceeded by this upload and its embedded artwork.`,
          });
          return;
        }
        if (
          usage.provider === 's3' &&
          usage.bucketTotalBytes + projectedTotalWithArtwork > usage.bucketQuotaBytes
        ) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: `Bucket storage safety limit (${(
              usage.bucketQuotaBytes /
              1_000_000_000
            ).toFixed(1)} GB below the 10 GB free tier) would be exceeded.`,
          });
          return;
        }

        const storedAudio = await putStorageObject({
          key: audioKey,
          body: buf,
          contentType: 'audio/mpeg',
        });

        let storedArtwork: { provider: string; key: string; mime: string } | null = null;
        if (embeddedPicture && (!repairRow || !repairRow.artworkStorageKey)) {
          try {
            const extArt =
              embeddedPicture.mime === 'image/png'
                ? 'png'
                : embeddedPicture.mime === 'image/webp'
                  ? 'webp'
                  : 'jpg';
            const artKey = `users/${authUser.id}/tracks/${trackId}/cover.${extArt}`;
            const putArt = await putStorageObject({
              key: artKey,
              body: embeddedPicture.buf,
              contentType: embeddedPicture.mime,
            });
            storedArtwork = {
              provider: putArt.provider,
              key: putArt.key,
              mime: embeddedPicture.mime,
            };
          } catch {
            storedArtwork = null;
          }
        }

        if (repairRow) {
          try {
            const [updated] = await db
              .update(localTracks)
              .set({
                storageProvider: storedAudio.provider,
                storageKey: storedAudio.key,
                audioMimeType: 'audio/mpeg',
                fileSizeBytes: buf.length,
                sha256,
                originalFilename,
                durationSec: parsedDuration || repairRow.durationSec,
                ...(storedArtwork
                  ? {
                      artworkStorageProvider: storedArtwork.provider,
                      artworkStorageKey: storedArtwork.key,
                      artworkMimeType: storedArtwork.mime,
                      artworkUpdatedAt: now,
                    }
                  : {}),
                updatedAt: now,
              })
              .where(and(eq(localTracks.id, repairRow.id), eq(localTracks.userId, authUser.id)))
              .returning();

            // Preserve existing MP3 files across storage provider migrations (only prune superseded object on the same provider)
            if (
              repairRow.storageKey &&
              repairRow.storageProvider === storedAudio.provider &&
              repairRow.storageKey !== storedAudio.key
            ) {
              void deleteStorageObject({
                provider: repairRow.storageProvider,
                key: repairRow.storageKey,
              });
            }

            res.status(200).json({
              repaired: true,
              track: serializeLocalTrackRow(updated, true),
              usedBytes: effectiveUserUsed + buf.length,
              quotaBytes: LOCAL_AUDIO_QUOTA_BYTES_PER_USER,
              maxFileBytes: MAX_LOCAL_AUDIO_FILE_BYTES,
              bucketUsedBytes: usage.bucketTotalBytes + buf.length,
              bucketQuotaBytes: usage.bucketQuotaBytes,
              storage: getStorageDiagnostics(),
            });
            return;
          } catch (dbErr) {
            await Promise.allSettled([
              deleteStorageObject({ provider: storedAudio.provider, key: storedAudio.key }),
              storedArtwork
                ? deleteStorageObject({ provider: storedArtwork.provider, key: storedArtwork.key })
                : Promise.resolve(),
            ]);
            throw dbErr;
          }
        }

        try {
          const [inserted] = await db
            .insert(localTracks)
            .values({
              id: trackId,
              userId: authUser.id,
              storageProvider: storedAudio.provider,
              storageKey: storedAudio.key,
              audioMimeType: 'audio/mpeg',
              fileSizeBytes: buf.length,
              sha256,
              originalFilename,
              durationSec: parsedDuration,
              title,
              artistName,
              albumTitle,
              releaseYear: parsedYear,
              trackNumber: parsedTrackNo,
              genre,
              notes: '',
              artworkStorageProvider: storedArtwork?.provider ?? null,
              artworkStorageKey: storedArtwork?.key ?? null,
              artworkMimeType: storedArtwork?.mime ?? null,
              artworkUpdatedAt: storedArtwork ? now : 0,
              spotifyArtistId: null,
              spotifyArtistName: null,
              spotifyArtistImageUrl: null,
              createdAt: now,
              updatedAt: now,
            })
            .returning();

          res.status(201).json({
            track: serializeLocalTrackRow(inserted, true),
            usedBytes:
              effectiveUserUsed +
              buf.length +
              (storedArtwork && embeddedPicture ? embeddedPicture.buf.length : 0),
            quotaBytes: LOCAL_AUDIO_QUOTA_BYTES_PER_USER,
            maxFileBytes: MAX_LOCAL_AUDIO_FILE_BYTES,
            bucketUsedBytes:
              usage.bucketTotalBytes +
              buf.length +
              (storedArtwork && embeddedPicture ? embeddedPicture.buf.length : 0),
            bucketQuotaBytes: usage.bucketQuotaBytes,
            storage: getStorageDiagnostics(),
          });
        } catch (dbErr) {
          // Atomic rollback of stored binary objects if SQL insert failed
          await Promise.allSettled([
            deleteStorageObject({
              provider: storedAudio.provider,
              key: storedAudio.key,
            }),
            storedArtwork
              ? deleteStorageObject({
                  provider: storedArtwork.provider,
                  key: storedArtwork.key,
                })
              : Promise.resolve(),
          ]);
          throw dbErr;
        }
      } catch (err) {
        if (err instanceof StorageConfigurationError) {
          res.status(503).json({
            error: err.code,
            message: err.message,
            missingEnvVars: err.missingEnvVars,
            storage: getStorageDiagnostics(),
          });
          return;
        }
        if (err instanceof StorageServiceError) {
          res.status(err.statusCode).json({
            error: err.code,
            message: err.message,
            storage: getStorageDiagnostics(),
          });
          return;
        }
        console.error(
          `[VYBE LocalAudio] POST /api/local-tracks failed for user=${authUser.id}:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'UPLOAD_FAILED',
          message: 'Failed to store uploaded audio track right now.',
        });
      }
    }
  );

  app.patch(
    '/api/local-tracks/:id',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Invalid origin.',
        });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const trackId = String(req.params.id || '').trim();
      try {
        const rows = await db
          .select()
          .from(localTracks)
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Local track not found in your account.',
          });
          return;
        }

        const body = (req.body || {}) as {
          title?: unknown;
          artistName?: unknown;
          albumTitle?: unknown;
          releaseYear?: unknown;
          trackNumber?: unknown;
          genre?: unknown;
          notes?: unknown;
          spotifyArtistId?: unknown;
          spotifyArtistName?: unknown;
          spotifyArtistImageUrl?: unknown;
        };

        const title =
          body.title !== undefined
            ? sanitizeString(body.title, 180)
            : existing.title;
        const artistName =
          body.artistName !== undefined
            ? sanitizeString(body.artistName, 160)
            : existing.artistName;
        if (!title || !artistName) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'Track title and artist name cannot be empty.',
          });
          return;
        }

        const albumTitle =
          body.albumTitle !== undefined
            ? sanitizeString(body.albumTitle, 180) || 'Personal Library'
            : existing.albumTitle;

        let releaseYear = existing.releaseYear;
        if (body.releaseYear === null || body.releaseYear === '') {
          releaseYear = null;
        } else if (body.releaseYear !== undefined) {
          const yr = Number(body.releaseYear);
          if (Number.isInteger(yr) && yr >= 1900 && yr <= 2100) {
            releaseYear = yr;
          }
        }

        let trackNumber = existing.trackNumber;
        if (body.trackNumber === null || body.trackNumber === '') {
          trackNumber = null;
        } else if (body.trackNumber !== undefined) {
          const tn = Number(body.trackNumber);
          if (Number.isInteger(tn) && tn >= 1 && tn <= 999) {
            trackNumber = tn;
          }
        }

        const genre =
          body.genre !== undefined
            ? sanitizeString(body.genre, 64) || 'Personal Audio'
            : existing.genre;
        const notes =
          body.notes !== undefined
            ? typeof body.notes === 'string'
              ? body.notes.replace(/\0/g, '').trim().slice(0, 600)
              : ''
            : existing.notes;

        let spotifyArtistId = existing.spotifyArtistId;
        let spotifyArtistName = existing.spotifyArtistName;
        let spotifyArtistImageUrl = existing.spotifyArtistImageUrl;

        if (body.spotifyArtistId === null || body.spotifyArtistId === '') {
          spotifyArtistId = null;
          spotifyArtistName = null;
          spotifyArtistImageUrl = null;
        } else if (typeof body.spotifyArtistId === 'string') {
          const cleanSpId = body.spotifyArtistId
            .replace(/^sp-art-/, '')
            .trim();
          if (!/^[A-Za-z0-9]{22}$/.test(cleanSpId)) {
            res.status(400).json({
              error: 'INVALID_SPOTIFY_ARTIST',
              message: 'Invalid Spotify Artist ID format.',
            });
            return;
          }
          spotifyArtistId = cleanSpId;
          spotifyArtistName =
            sanitizeString(body.spotifyArtistName, 160) || artistName;
          spotifyArtistImageUrl = sanitizeSpotifyArtistImageUrl(
            body.spotifyArtistImageUrl
          );
        }

        const now = Date.now();
        const [updated] = await db
          .update(localTracks)
          .set({
            title,
            artistName,
            albumTitle,
            releaseYear,
            trackNumber,
            genre,
            notes,
            spotifyArtistId,
            spotifyArtistName,
            spotifyArtistImageUrl,
            updatedAt: now,
          })
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .returning();

        const diag = getStorageDiagnostics();
        const available =
          updated.storageProvider === 's3'
            ? diag.configuredS3
            : await checkStorageObjectExists({
                provider: updated.storageProvider,
                key: updated.storageKey,
              });
        res.json({ track: serializeLocalTrackRow(updated, available) });
      } catch (err) {
        console.error(
          `[VYBE LocalAudio] PATCH /api/local-tracks/${trackId} failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to update track metadata.',
        });
      }
    }
  );

  app.put(
    '/api/local-tracks/:id/artwork',
    requireAuth,
    rawArtworkParser,
    handleRawBodyErr,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Invalid origin.',
        });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const storageDiag = getStorageDiagnostics();
      if (!storageDiag.uploadReady) {
        res.status(503).json({
          error: 'CLOUD_STORAGE_NOT_CONFIGURED',
          message: `Permanent cloud storage is not configured on this server. Missing environment variables: ${storageDiag.missingS3EnvVars.join(', ')}.`,
          missingEnvVars: storageDiag.missingS3EnvVars,
          storage: storageDiag,
        });
        return;
      }

      const trackId = String(req.params.id || '').trim();
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({
          error: 'INVALID_IMAGE',
          message: 'Please provide a valid cropped JPEG, PNG, or WebP image.',
        });
        return;
      }
      if (buf.length > MAX_TRACK_ARTWORK_BYTES) {
        res.status(413).json({
          error: 'IMAGE_TOO_LARGE',
          message: 'Cover artwork must be 2 MB or smaller.',
        });
        return;
      }
      const mime = detectImageMimeFromMagicBytes(buf);
      if (!mime) {
        res.status(415).json({
          error: 'UNSUPPORTED_IMAGE_FORMAT',
          message: 'Only JPEG, PNG, and WebP artwork images are supported.',
        });
        return;
      }

      try {
        const rows = await db
          .select()
          .from(localTracks)
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Local track not found.',
          });
          return;
        }

        const usage = await getStorageUsageSnapshot(authUser.id, { failSoft: false });
        if (
          usage.provider === 's3' &&
          usage.userTotalBytes + buf.length > LOCAL_AUDIO_QUOTA_BYTES_PER_USER
        ) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: 'Personal storage quota reached. Delete unused tracks before uploading artwork.',
          });
          return;
        }
        if (
          usage.provider === 's3' &&
          usage.bucketTotalBytes + buf.length > usage.bucketQuotaBytes
        ) {
          res.status(413).json({
            error: 'QUOTA_EXCEEDED',
            message: 'Bucket storage safety limit below the 10 GB free tier reached.',
          });
          return;
        }

        const extArt =
          mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        const now = Date.now();
        const newKey = `users/${authUser.id}/tracks/${trackId}/cover-${now}.${extArt}`;
        const putArt = await putStorageObject({
          key: newKey,
          body: buf,
          contentType: mime,
        });

        let updated: DbLocalTrackRow;
        try {
          const [row] = await db
            .update(localTracks)
            .set({
              artworkStorageProvider: putArt.provider,
              artworkStorageKey: putArt.key,
              artworkMimeType: mime,
              artworkUpdatedAt: now,
              updatedAt: now,
            })
            .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
            .returning();
          updated = row;
        } catch (dbErr) {
          await deleteStorageObject({ provider: putArt.provider, key: putArt.key });
          throw dbErr;
        }

        if (
          existing.artworkStorageKey &&
          existing.artworkStorageProvider === putArt.provider &&
          existing.artworkStorageKey !== putArt.key
        ) {
          void deleteStorageObject({
            provider: existing.artworkStorageProvider,
            key: existing.artworkStorageKey,
          });
        }

        const available =
          updated.storageProvider === 's3'
            ? storageDiag.configuredS3
            : await checkStorageObjectExists({
                provider: updated.storageProvider,
                key: updated.storageKey,
              });
        res.json({ track: serializeLocalTrackRow(updated, available) });
      } catch (err) {
        if (err instanceof StorageConfigurationError) {
          res.status(503).json({
            error: err.code,
            message: err.message,
            missingEnvVars: err.missingEnvVars,
            storage: getStorageDiagnostics(),
          });
          return;
        }
        if (err instanceof StorageServiceError) {
          res.status(err.statusCode).json({
            error: err.code,
            message: err.message,
            storage: getStorageDiagnostics(),
          });
          return;
        }
        console.error(
          `[VYBE LocalAudio] PUT /api/local-tracks/${trackId}/artwork failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'ARTWORK_UPLOAD_FAILED',
          message: 'Failed to save track artwork right now.',
        });
      }
    }
  );

  app.delete(
    '/api/local-tracks/:id/artwork',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Invalid origin.',
        });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      const trackId = String(req.params.id || '').trim();
      try {
        const rows = await db
          .select()
          .from(localTracks)
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Local track not found.',
          });
          return;
        }

        const now = Date.now();
        const [updated] = await db
          .update(localTracks)
          .set({
            artworkStorageProvider: null,
            artworkStorageKey: null,
            artworkMimeType: null,
            artworkUpdatedAt: 0,
            updatedAt: now,
          })
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .returning();

        if (existing.artworkStorageKey) {
          void deleteStorageObject({
            provider: existing.artworkStorageProvider,
            key: existing.artworkStorageKey,
          });
        }

        const diag = getStorageDiagnostics();
        const available =
          updated.storageProvider === 's3'
            ? diag.configuredS3
            : await checkStorageObjectExists({
                provider: updated.storageProvider,
                key: updated.storageKey,
              });
        res.json({ track: serializeLocalTrackRow(updated, available) });
      } catch (err) {
        console.error(
          `[VYBE LocalAudio] DELETE /api/local-tracks/${trackId}/artwork failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to remove track artwork.',
        });
      }
    }
  );

  const handleStreamRequest = async (req: Request, res: Response) => {
    const trackId = String(req.params.id || '').trim();
    try {
      const rows = await db
        .select()
        .from(localTracks)
        .where(eq(localTracks.id, trackId))
        .limit(1);
      const track = rows[0];
      if (!track) {
        res.status(404).end();
        return;
      }

      const authOutcome = await authorizeLocalMediaRequest(req, track, 'stream');
      if (authOutcome === 'unauthorized') {
        res.status(401).json({
          error: 'UNAUTHENTICATED',
          message: 'Authentication required to stream private local audio.',
        });
        return;
      }
      if (authOutcome === 'forbidden') {
        res.status(403).json({
          error: 'FORBIDDEN',
          message: 'Private local audio files belong exclusively to their uploader.',
        });
        return;
      }

      const readRes = await getStorageObjectRange({
        provider: track.storageProvider,
        key: track.storageKey,
        knownTotalBytes: track.fileSizeBytes,
        rangeHeader: req.headers.range,
      });

      if (readRes === 'not-found') {
        res.status(404).json({
          error: 'MEDIA_MISSING',
          message: 'Audio file is unavailable in storage.',
        });
        return;
      }
      if (readRes === 'unsatisfiable') {
        res.setHeader('Content-Range', `bytes */${track.fileSizeBytes}`);
        res.status(416).end();
        return;
      }

      const contentLen = Math.max(0, readRes.end - readRes.start + 1);
      res.setHeader('Content-Type', track.audioMimeType || 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Length', String(contentLen));

      if (readRes.isPartial) {
        res.setHeader(
          'Content-Range',
          `bytes ${readRes.start}-${readRes.end}/${readRes.totalBytes}`
        );
        res.status(206);
      } else {
        res.status(200);
      }

      if (req.method === 'HEAD') {
        readRes.stream.destroy();
        res.end();
        return;
      }

      readRes.stream.on('error', () => {
        if (!res.headersSent) res.status(500);
        res.end();
      });
      req.on('close', () => {
        readRes.stream.destroy();
      });
      readRes.stream.pipe(res);
    } catch (err) {
      if (err instanceof StorageConfigurationError) {
        if (!res.headersSent) {
          res.status(503).json({
            error: err.code,
            message: err.message,
            missingEnvVars: err.missingEnvVars,
          });
        }
        return;
      }
      if (err instanceof StorageServiceError) {
        if (!res.headersSent) {
          res.status(err.statusCode).json({
            error: err.code,
            message: err.message,
          });
        }
        return;
      }
      console.error(
        `[VYBE LocalAudio] ${req.method} /api/local-tracks/${trackId}/stream failed:`,
        formatSafeDbError(err)
      );
      if (!res.headersSent) {
        res.status(500).end();
      }
    }
  };

  app.head('/api/local-tracks/:id/stream', handleStreamRequest);
  app.get('/api/local-tracks/:id/stream', handleStreamRequest);

  app.get(
    '/api/local-tracks/:id/artwork',
    async (req: Request, res: Response) => {
      const trackId = String(req.params.id || '').trim();
      try {
        const rows = await db
          .select()
          .from(localTracks)
          .where(eq(localTracks.id, trackId))
          .limit(1);
        const track = rows[0];
        if (!track || !track.artworkStorageKey) {
          res.status(404).end();
          return;
        }

        const authOutcome = await authorizeLocalMediaRequest(req, track, 'artwork');
        if (authOutcome === 'unauthorized') {
          res.status(401).json({
            error: 'UNAUTHENTICATED',
            message: 'Authentication required to view private local artwork.',
          });
          return;
        }
        if (authOutcome === 'forbidden') {
          res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Private track artwork belongs exclusively to its uploader.',
          });
          return;
        }

        const readRes = await getStorageObjectRange({
          provider: track.artworkStorageProvider || track.storageProvider,
          key: track.artworkStorageKey,
        });
        if (readRes === 'not-found' || readRes === 'unsatisfiable') {
          res.status(404).end();
          return;
        }

        res.setHeader('Content-Type', track.artworkMimeType || 'image/jpeg');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader(
          'Cache-Control',
          req.query.v ? 'private, max-age=3600' : 'no-store'
        );
        if (readRes.totalBytes > 0) {
          res.setHeader('Content-Length', String(readRes.totalBytes));
        }
        readRes.stream.on('error', () => {
          if (!res.headersSent) res.status(500);
          res.end();
        });
        req.on('close', () => {
          readRes.stream.destroy();
        });
        readRes.stream.pipe(res);
      } catch (err) {
        if (err instanceof StorageConfigurationError) {
          if (!res.headersSent) {
            res.status(503).json({
              error: err.code,
              message: err.message,
              missingEnvVars: err.missingEnvVars,
            });
          }
          return;
        }
        if (err instanceof StorageServiceError) {
          if (!res.headersSent) {
            res.status(err.statusCode).json({
              error: err.code,
              message: err.message,
            });
          }
          return;
        }
        if (!res.headersSent) res.status(500).end();
      }
    }
  );

  app.delete(
    '/api/local-tracks/:id',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Invalid origin.',
        });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const trackId = String(req.params.id || '').trim();
      try {
        const deleted = await db
          .delete(localTracks)
          .where(and(eq(localTracks.id, trackId), eq(localTracks.userId, authUser.id)))
          .returning();
        const row = deleted[0];
        if (!row) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Local track not found.',
          });
          return;
        }

        await Promise.allSettled([
          deleteStorageObject({
            provider: row.storageProvider,
            key: row.storageKey,
          }),
          row.artworkStorageKey
            ? deleteStorageObject({
                provider: row.artworkStorageProvider,
                key: row.artworkStorageKey,
              })
            : Promise.resolve(),
        ]);

        const remaining = await listUserLocalTracksWithQuota(authUser.id);
        res.json({
          ok: true,
          deletedId: trackId,
          usedBytes: remaining.usedBytes,
          quotaBytes: remaining.quotaBytes,
          bucketUsedBytes: remaining.bucketUsedBytes,
          bucketQuotaBytes: remaining.bucketQuotaBytes,
          retainedVersionBytes: remaining.retainedVersionBytes,
          storage: remaining.storage,
        });
      } catch (err) {
        console.error(
          `[VYBE LocalAudio] DELETE /api/local-tracks/${trackId} failed:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to delete local track.',
        });
      }
    }
  );
}
