import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

export type StorageProviderKind = 's3' | 'local-fs';

export interface StorageDiagnostics {
  provider: StorageProviderKind;
  configuredS3: boolean;
  persistentAcrossRedeploys: boolean;
  uploadReady: boolean;
  ephemeralFallbackBlocked: boolean;
  missingS3EnvVars: string[];
  optionalS3EnvVars: string[];
  bucketName: string | null;
  region: string | null;
  endpointHost: string | null;
}

export class StorageConfigurationError extends Error {
  readonly code = 'CLOUD_STORAGE_NOT_CONFIGURED';
  readonly missingEnvVars: string[];

  constructor(message: string, missingEnvVars: string[]) {
    super(message);
    this.name = 'StorageConfigurationError';
    this.missingEnvVars = missingEnvVars;
  }
}

export interface StorageRangeReadResult {
  stream: Readable;
  totalBytes: number;
  start: number;
  end: number;
  isPartial: boolean;
  contentType?: string;
}

const REQUIRED_S3_ENV_VARS = [
  'VYBE_STORAGE_BUCKET',
  'VYBE_STORAGE_ACCESS_KEY_ID',
  'VYBE_STORAGE_SECRET_ACCESS_KEY',
] as const;

const OPTIONAL_S3_ENV_VARS = [
  'VYBE_STORAGE_ENDPOINT',
  'VYBE_STORAGE_REGION',
  'VYBE_STORAGE_FORCE_PATH_STYLE',
] as const;

export function isCloudRuntimeEnvironment(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
}

export interface S3StorageConfig {
  bucket: string;
  region: string;
  endpointUrl: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export function resolveLocalStorageDir(): string {
  const configured = (process.env.VYBE_LOCAL_STORAGE_DIR || '').trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), '.vybe-storage');
}

function resolveS3Config(): {
  config: S3StorageConfig | null;
  missingEnvVars: string[];
} {
  const bucket = (process.env.VYBE_STORAGE_BUCKET || '').trim();
  const accessKeyId = (process.env.VYBE_STORAGE_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.VYBE_STORAGE_SECRET_ACCESS_KEY || '').trim();
  const missingEnvVars: string[] = [];
  if (!bucket) missingEnvVars.push('VYBE_STORAGE_BUCKET');
  if (!accessKeyId) missingEnvVars.push('VYBE_STORAGE_ACCESS_KEY_ID');
  if (!secretAccessKey) missingEnvVars.push('VYBE_STORAGE_SECRET_ACCESS_KEY');

  if (missingEnvVars.length > 0) {
    return { config: null, missingEnvVars };
  }

  const region = (process.env.VYBE_STORAGE_REGION || 'us-east-1').trim() || 'us-east-1';
  const rawEndpoint = (process.env.VYBE_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const endpointUrl = rawEndpoint || `https://s3.${region}.amazonaws.com`;
  const forcePathStyleEnv = (process.env.VYBE_STORAGE_FORCE_PATH_STYLE || '').trim().toLowerCase();
  const forcePathStyle =
    forcePathStyleEnv === 'true' ||
    (forcePathStyleEnv !== 'false' && Boolean(rawEndpoint));

  return {
    config: {
      bucket,
      region,
      endpointUrl,
      accessKeyId,
      secretAccessKey,
      forcePathStyle,
    },
    missingEnvVars: [],
  };
}

export function getStorageDiagnostics(): StorageDiagnostics {
  const { config, missingEnvVars } = resolveS3Config();
  if (config) {
    let endpointHost: string | null = null;
    try {
      endpointHost = new URL(config.endpointUrl).host;
    } catch {
      endpointHost = null;
    }
    return {
      provider: 's3',
      configuredS3: true,
      persistentAcrossRedeploys: true,
      uploadReady: true,
      ephemeralFallbackBlocked: false,
      missingS3EnvVars: [],
      optionalS3EnvVars: [...OPTIONAL_S3_ENV_VARS],
      bucketName: config.bucket,
      region: config.region,
      endpointHost,
    };
  }

  const runningOnCloudRunOrProd = isCloudRuntimeEnvironment();
  const missingList = missingEnvVars.length ? missingEnvVars : [...REQUIRED_S3_ENV_VARS];

  return {
    provider: 'local-fs',
    configuredS3: false,
    persistentAcrossRedeploys: false,
    uploadReady: !runningOnCloudRunOrProd,
    ephemeralFallbackBlocked: runningOnCloudRunOrProd,
    missingS3EnvVars: missingList,
    optionalS3EnvVars: [...OPTIONAL_S3_ENV_VARS],
    bucketName: null,
    region: null,
    endpointHost: null,
  };
}

export function sanitizeStorageKey(rawKey: string): string {
  const cleaned = rawKey
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, '_'))
    .join('/');
  if (!cleaned) {
    throw new Error('Invalid empty storage key.');
  }
  return cleaned;
}

function encodeS3UriPath(p: string): string {
  return p
    .split('/')
    .map((seg) =>
      encodeURIComponent(seg).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
      )
    )
    .join('/');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256HexBuf(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function buildS3RequestTarget(cfg: S3StorageConfig, key: string): {
  url: string;
  host: string;
  canonicalUri: string;
} {
  const cleanKey = sanitizeStorageKey(key);
  const base = new URL(cfg.endpointUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  if (cfg.forcePathStyle) {
    const fullPath = `${basePath}/${encodeS3UriPath(cfg.bucket)}/${encodeS3UriPath(cleanKey)}`;
    const url = `${base.protocol}//${base.host}${fullPath}`;
    return { url, host: base.host, canonicalUri: fullPath };
  }
  const host = `${cfg.bucket}.${base.host}`;
  const fullPath = `${basePath}/${encodeS3UriPath(cleanKey)}`;
  const url = `${base.protocol}//${host}${fullPath}`;
  return { url, host, canonicalUri: fullPath };
}

export function signS3Request(params: {
  cfg: S3StorageConfig;
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  key: string;
  payloadHash: string;
  extraHeaders?: Record<string, string>;
}): { url: string; headers: Record<string, string> } {
  const { cfg, method, key, payloadHash, extraHeaders = {} } = params;
  const target = buildS3RequestTarget(cfg, key);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const normalizedHeaders: Record<string, string> = {
    host: target.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(extraHeaders)) {
    const lk = k.toLowerCase();
    if (v !== undefined && v !== '') {
      normalizedHeaders[lk] = String(v).trim();
    }
  }

  const sortedHeaderKeys = Object.keys(normalizedHeaders).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${normalizedHeaders[k]}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    target.canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256HexBuf(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {};
  for (const k of sortedHeaderKeys) {
    if (k !== 'host') outHeaders[k] = normalizedHeaders[k];
  }
  outHeaders.Authorization = authorization;

  return { url: target.url, headers: outHeaders };
}

function resolveLocalFilePath(key: string): string {
  const root = path.resolve(resolveLocalStorageDir());
  const cleanKey = sanitizeStorageKey(key);
  const target = path.resolve(root, cleanKey);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Unsafe storage path detected.');
  }
  return target;
}

export function parseHttpRangeHeader(
  rangeHeader: string | undefined,
  totalBytes: number
): { start: number; end: number; isPartial: boolean } | 'unsatisfiable' {
  if (!rangeHeader || !rangeHeader.trim()) {
    return { start: 0, end: Math.max(0, totalBytes - 1), isPartial: false };
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return 'unsatisfiable';
  if (totalBytes <= 0) return 'unsatisfiable';

  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return 'unsatisfiable';

  let start = 0;
  let end = totalBytes - 1;

  if (rawStart === '') {
    const suffixLen = Number(rawEnd);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return 'unsatisfiable';
    start = Math.max(0, totalBytes - suffixLen);
  } else {
    start = Number(rawStart);
    if (!Number.isFinite(start) || start < 0 || start >= totalBytes) {
      return 'unsatisfiable';
    }
    if (rawEnd !== '') {
      const requestedEnd = Number(rawEnd);
      if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
        return 'unsatisfiable';
      }
      end = Math.min(totalBytes - 1, requestedEnd);
    }
  }

  return { start, end, isPartial: true };
}

export async function putStorageObject(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ provider: StorageProviderKind; key: string }> {
  const cleanKey = sanitizeStorageKey(params.key);
  const { config: s3, missingEnvVars } = resolveS3Config();

  if (s3) {
    const payloadHash = sha256HexBuf(params.body);
    const signed = signS3Request({
      cfg: s3,
      method: 'PUT',
      key: cleanKey,
      payloadHash,
      extraHeaders: {
        'content-type': params.contentType,
        'content-length': String(params.body.length),
      },
    });
    const resp = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(params.body),
      signal: AbortSignal.timeout(45_000),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(
        `Object storage PUT failed (${resp.status}): ${text.slice(0, 180)}`
      );
    }
    return { provider: 's3', key: cleanKey };
  }

  if (isCloudRuntimeEnvironment()) {
    throw new StorageConfigurationError(
      'Permanent cloud audio storage is not configured on this server. Configure S3-compatible object storage before uploading persistent MP3 files.',
      missingEnvVars
    );
  }

  const filePath = resolveLocalFilePath(cleanKey);
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fsp.writeFile(tempPath, params.body);
  await fsp.rename(tempPath, filePath);
  return { provider: 'local-fs', key: cleanKey };
}

export async function checkStorageObjectExists(params: {
  provider: string;
  key: string;
}): Promise<boolean> {
  let cleanKey: string;
  try {
    cleanKey = sanitizeStorageKey(params.key);
  } catch {
    return false;
  }

  if (params.provider === 's3') {
    const { config: s3 } = resolveS3Config();
    if (!s3) return false;
    try {
      const emptyHash = sha256HexBuf('');
      const signed = signS3Request({
        cfg: s3,
        method: 'HEAD',
        key: cleanKey,
        payloadHash: emptyHash,
      });
      const resp = await fetch(signed.url, {
        method: 'HEAD',
        headers: signed.headers,
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.status === 404 || resp.status === 403) return false;
      return resp.ok;
    } catch {
      // Transient upstream timeout should not falsely flag S3-backed tracks as deleted
      return true;
    }
  }

  const filePath = resolveLocalFilePath(cleanKey);
  try {
    await fsp.access(filePath, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export async function getStorageObjectRange(params: {
  provider: string;
  key: string;
  knownTotalBytes?: number;
  rangeHeader?: string;
}): Promise<StorageRangeReadResult | 'not-found' | 'unsatisfiable'> {
  const cleanKey = sanitizeStorageKey(params.key);
  const { config: s3 } = resolveS3Config();

  if (params.provider === 's3') {
    if (!s3) {
      throw new StorageConfigurationError(
        'Object storage credentials missing for S3-stored media object.',
        ['VYBE_STORAGE_BUCKET', 'VYBE_STORAGE_ACCESS_KEY_ID', 'VYBE_STORAGE_SECRET_ACCESS_KEY']
      );
    }
    const emptyHash = sha256HexBuf('');
    const totalHint =
      typeof params.knownTotalBytes === 'number' && params.knownTotalBytes > 0
        ? params.knownTotalBytes
        : undefined;

    let parsedRange: { start: number; end: number; isPartial: boolean } | null =
      null;
    if (params.rangeHeader && totalHint !== undefined) {
      const check = parseHttpRangeHeader(params.rangeHeader, totalHint);
      if (check === 'unsatisfiable') return 'unsatisfiable';
      parsedRange = check;
    }

    const rangeHeaderToSend = parsedRange?.isPartial
      ? `bytes=${parsedRange.start}-${parsedRange.end}`
      : params.rangeHeader && params.rangeHeader.trim()
        ? params.rangeHeader.trim()
        : undefined;

    const signed = signS3Request({
      cfg: s3,
      method: 'GET',
      key: cleanKey,
      payloadHash: emptyHash,
      extraHeaders: rangeHeaderToSend ? { range: rangeHeaderToSend } : {},
    });
    const resp = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: AbortSignal.timeout(45_000),
    });

    if (resp.status === 404) return 'not-found';
    if (resp.status === 416) return 'unsatisfiable';
    if (!resp.ok || !resp.body) {
      throw new Error(`Object storage GET failed (${resp.status}).`);
    }

    const contentRange = resp.headers.get('content-range') || '';
    let start = parsedRange?.start ?? 0;
    let end = parsedRange?.end ?? Math.max(0, (totalHint ?? 1) - 1);
    let totalBytes = totalHint ?? Number(resp.headers.get('content-length') || 0);
    const crMatch = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange);
    if (crMatch) {
      start = Number(crMatch[1]);
      end = Number(crMatch[2]);
      if (crMatch[3] !== '*') totalBytes = Number(crMatch[3]);
    } else if (resp.status === 200) {
      totalBytes = Number(resp.headers.get('content-length') || totalBytes || 0);
      start = 0;
      end = Math.max(0, totalBytes - 1);
    }

    const nodeStream = Readable.fromWeb(
      resp.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>
    );
    return {
      stream: nodeStream,
      totalBytes,
      start,
      end,
      isPartial: resp.status === 206,
      contentType: resp.headers.get('content-type') || undefined,
    };
  }

  // Default: local-fs
  const filePath = resolveLocalFilePath(cleanKey);
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch (err) {
    if ((err as { code?: string })?.code === 'ENOENT') return 'not-found';
    throw err;
  }
  const totalBytes = stat.size;
  const parsed = parseHttpRangeHeader(params.rangeHeader, totalBytes);
  if (parsed === 'unsatisfiable') return 'unsatisfiable';
  if (totalBytes === 0) {
    return {
      stream: Readable.from([]),
      totalBytes: 0,
      start: 0,
      end: 0,
      isPartial: false,
    };
  }

  const stream = fs.createReadStream(filePath, {
    start: parsed.start,
    end: parsed.end,
  });
  return {
    stream,
    totalBytes,
    start: parsed.start,
    end: parsed.end,
    isPartial: parsed.isPartial,
  };
}

export async function getStorageObjectBuffer(params: {
  provider: string;
  key: string;
}): Promise<Buffer | null> {
  const res = await getStorageObjectRange({
    provider: params.provider,
    key: params.key,
  });
  if (res === 'not-found' || res === 'unsatisfiable') return null;
  const chunks: Buffer[] = [];
  for await (const chunk of res.stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function deleteStorageObject(params: {
  provider?: string | null;
  key?: string | null;
}): Promise<void> {
  if (!params.key) return;
  const cleanKey = sanitizeStorageKey(params.key);
  const { config: s3 } = resolveS3Config();

  if (params.provider === 's3' && s3) {
    const emptyHash = sha256HexBuf('');
    const signed = signS3Request({
      cfg: s3,
      method: 'DELETE',
      key: cleanKey,
      payloadHash: emptyHash,
    });
    const resp = await fetch(signed.url, {
      method: 'DELETE',
      headers: signed.headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok && resp.status !== 404) {
      console.warn(
        `[VYBE Storage] Failed to delete S3 object ${cleanKey} (${resp.status})`
      );
    }
    return;
  }

  try {
    const filePath = resolveLocalFilePath(cleanKey);
    await fsp.unlink(filePath);
  } catch (err) {
    if ((err as { code?: string })?.code !== 'ENOENT') {
      console.warn(`[VYBE Storage] Failed to unlink local object ${cleanKey}`);
    }
  }
}
